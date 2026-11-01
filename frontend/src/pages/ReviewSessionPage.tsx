// S-08 候補の確認・確定 — step 2 of 2 (F-07, F-09, F-10, F-11, F-19). The session is a draft that
// S-07 created (API-14): it is read with API-13, 下書き保存 saves the candidates (API-18) and
// 確定する confirms it (API-33). もう一度抽出する (F-18) replaces the AI's candidates only.
import { Alert, AlertTitle, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Divider, LinearProgress, MenuItem, Paper, Stack, Step, StepLabel, Stepper, TextField, Tooltip, Typography } from '@mui/material';
import AddOutlined from '@mui/icons-material/AddOutlined';
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined';
import ReplayOutlined from '@mui/icons-material/ReplayOutlined';
import CheckOutlined from '@mui/icons-material/CheckOutlined';
import UndoOutlined from '@mui/icons-material/UndoOutlined';
import ArrowBackOutlined from '@mui/icons-material/ArrowBackOutlined';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { isForbidden, stateErrorMessage } from '../api/errors';
import { ApiError } from '../api/fetcher';
import { extract, getGetSessionQueryKey, getListSessionsQueryKey, useConfirmDraft, useGetAiEnabled, useGetMeeting, useGetSession, useSaveCandidates } from '../api/generated/endpoints';
import type { SessionDetail, UserRef } from '../api/generated/model';
import { blankCandidate, type Candidate, confirmErrors, confirmFailure, extractFailure, fromExtracted, fromSaved, inScreenOrder, type Kind, kinds, needsAssignee } from '../lib/candidates';
import { formatTime } from '../lib/datetime';
import { PageHeader } from '../components/AppLayout';
import { StateFrame } from '../components/StateFrame';
import { formatDate, kindLabel } from '../components/labels';
import { SendNotice } from './NewSessionPage';

/** 05 API-17: the screen gives up after 125 seconds (backend 115 s < screen 125 s < ALB 130 s). */
const EXTRACT_TIMEOUT_MS = 125_000;

function AiMark({ dataId }: { dataId: string }) {
  return <Chip data-id={dataId} size="small" icon={<AutoAwesomeOutlined />} label="AI の推定・未確認" color="secondary" variant="outlined" sx={{ fontWeight: 700 }} />;
}

function CandidateCard({ c, people, onChange }: { c: Candidate; people: UserRef[]; onChange: (next: Candidate) => void }) {
  const set = (patch: Partial<Candidate>) => onChange({ ...c, ...patch });
  const exclude = () => set({ excludedAt: new Date().toISOString() });
  if (c.excludedAt) {
    return (
      <Paper data-id="S-08.E-30" sx={{ p: 1.5, bgcolor: 'background.default', borderStyle: 'dashed' }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Typography variant="body2" sx={{ flexGrow: 1, color: 'text.secondary', textDecoration: 'line-through' }}>
            {c.content || '（内容なし）'}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            不要として外す（確定時に記録）
          </Typography>
          <Button data-id="S-08.E-31" size="small" startIcon={<UndoOutlined />} onClick={() => set({ excludedAt: null })}>
            元に戻す
          </Button>
        </Stack>
      </Paper>
    );
  }
  const unknown = needsAssignee(c);
  // A kind other than ToDo carries no assignee, due date or AI estimate (05 API-20 not_applicable).
  const changeKind = (kind: Kind) => set(kind === 'todo' ? { kind } : { kind, assigneeId: null, dueOn: null, aiAssigneeUnconfirmed: false, aiDueUnconfirmed: false });
  return (
    <Paper data-id="S-08.E-20" data-f="F-10" sx={{ p: 2, borderColor: unknown ? 'secondary.main' : 'divider', borderWidth: unknown ? 2 : 1 }}>
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <TextField data-id="S-08.E-21" data-f="F-10" select label="種類" value={c.kind} onChange={(e) => changeKind(e.target.value as Kind)} sx={{ width: 140 }}>
            {kinds.map((k) => (
              <MenuItem key={k} value={k}>
                {kindLabel[k]}
              </MenuItem>
            ))}
          </TextField>
          <Box sx={{ flexGrow: 1 }} />
          <Chip data-id="S-08.E-34" size="small" label={c.source === 'ai' ? 'AI 抽出' : '手で追加'} variant="outlined" />
        </Stack>
        <TextField data-id="S-08.E-22" data-f="F-10" label="内容" multiline value={c.content} onChange={(e) => set({ content: e.target.value })} required error={!c.content.trim()} helperText={!c.content.trim() ? '内容を入力してください。' : ' '} />
        {c.kind === 'todo' && (
          <>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <Box sx={{ flex: 1 }}>
                <TextField
                  data-id="S-08.E-23"
                  data-f="F-10"
                  select
                  fullWidth
                  label="担当者（必須）"
                  value={c.assigneeId ?? ''}
                  onChange={(e) => set({ assigneeId: e.target.value, aiAssigneeUnconfirmed: false })}
                  error={unknown}
                  helperText={unknown ? '担当者が決まっていません。下の3つから選んでください。' : '有効な会議の参加者（欠席者も選べます）'}
                >
                  {people.map((u) => (
                    <MenuItem key={u.id} value={u.id}>
                      {u.name}
                    </MenuItem>
                  ))}
                </TextField>
                {c.aiAssigneeUnconfirmed && (
                  <Stack direction="row" spacing={1} sx={{ mt: 0.5, alignItems: 'center' }}>
                    <AiMark dataId="S-08.E-24" />
                    <Button data-id="S-08.E-25" size="small" startIcon={<CheckOutlined />} onClick={() => set({ aiAssigneeUnconfirmed: false })}>
                      この担当者で確認
                    </Button>
                  </Stack>
                )}
              </Box>
              <Box sx={{ flex: 1 }}>
                <TextField data-id="S-08.E-26" data-f="F-10" type="date" fullWidth label="期限（任意）" value={c.dueOn ?? ''} onChange={(e) => set({ dueOn: e.target.value || null, aiDueUnconfirmed: false })} slotProps={{ inputLabel: { shrink: true } }} helperText={c.aiDueUnconfirmed ? `開催日から読み取った日付: ${formatDate(c.dueOn)}` : ' '} />
                {c.aiDueUnconfirmed && (
                  <Stack direction="row" spacing={1} sx={{ mt: 0.5, alignItems: 'center' }}>
                    <AiMark dataId="S-08.E-27" />
                    <Button size="small" startIcon={<CheckOutlined />} onClick={() => set({ aiDueUnconfirmed: false })}>
                      この期限で確認
                    </Button>
                  </Stack>
                )}
              </Box>
            </Stack>
            {unknown && (
              <Alert data-id="S-08.E-28" severity="warning" icon={false} sx={{ bgcolor: 'secondary.light' }}>
                <AlertTitle sx={{ fontSize: '0.9rem' }}>担当者不明 — どれかを選ぶまで確定できません</AlertTitle>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <Typography variant="body2" sx={{ alignSelf: 'center' }}>
                    ① 上の「担当者」で選ぶ
                  </Typography>
                  <Button data-id="S-08.E-29" data-f="F-10" size="small" variant="outlined" onClick={() => set({ kind: 'open', assigneeId: null, dueOn: null, aiAssigneeUnconfirmed: false, aiDueUnconfirmed: false, content: `担当者不明：${c.content}` })}>
                    ② 未決事項に移す
                  </Button>
                  <Button data-id="S-08.E-32" data-f="F-10" size="small" variant="outlined" color="inherit" onClick={exclude}>
                    ③ 不要として外す
                  </Button>
                </Stack>
              </Alert>
            )}
          </>
        )}
        {c.kind !== 'todo' && (
          <Box>
            <Button data-id="S-08.E-33" size="small" color="inherit" onClick={exclude}>
              不要として外す
            </Button>
          </Box>
        )}
      </Stack>
    </Paper>
  );
}

export function ReviewSessionPage() {
  const { meetingId = '', sessionId = '' } = useParams();
  // API-13 on every opening, never from the cache: a draft may have been saved since (by anyone,
  // R-19-1). What is on screen is the user's from then on, until it is saved or confirmed.
  const draft = useGetSession(sessionId, { query: { retry: false, refetchOnMount: 'always', refetchOnWindowFocus: false } });
  const detail = draft.isFetchedAfterMount ? draft.data?.session : undefined;
  // A confirmed session is not edited here any more (AC-18-3, R-11-7): show it in S-09.
  if (detail?.status === 'confirmed') return <Navigate to={`/meetings/${meetingId}/sessions/${sessionId}`} replace />;
  if (!detail) {
    return (
      <StateFrame screen="S-08" loading={!draft.error} error={draft.error} empty={null}>
        {null}
      </StateFrame>
    );
  }
  return <Review key={sessionId} meetingId={meetingId} draft={detail} />;
}

function Review({ meetingId, draft }: { meetingId: string; draft: SessionDetail }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sessionId = draft.id;
  const meeting = useGetMeeting(meetingId, { query: { retry: false } });
  const aiEnabled = useGetAiEnabled().data?.enabled ?? false;
  const [cands, setCands] = useState<Candidate[]>(() => draft.candidates.map(fromSaved));
  const [errors, setErrors] = useState<string[]>([]);
  const [zeroConfirm, setZeroConfirm] = useState(false);
  const [reextract, setReextract] = useState(false);
  const [forbidden, setForbidden] = useState<unknown>(null);
  // E-42: changes not yet saved by 下書き保存 or 確定する; E-41: when the last save was made.
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const leaving = useRef(false);

  const doExtract = useMutation({
    mutationFn: async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), EXTRACT_TIMEOUT_MS);
      try {
        return await extract(meetingId, { heldOn: draft.heldOn, rawText: draft.rawText }, { signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    },
    // R-18-1: the AI's earlier candidates, with any edits made to them, give way to the new ones;
    // the ones added by hand stay. On the first extraction there are no AI candidates yet.
    onSuccess: (r) => {
      setCands((now) => [...now.filter((c) => c.source !== 'ai'), ...r.candidates.map(fromExtracted)]);
      setDirty(true);
    },
    onError: (e) => {
      if (isForbidden(e)) setForbidden(e);
      else if (e instanceof ApiError && e.code === 'E-MEETING-ENDED') setErrors(['終了した会議には開催回を作れません。']);
    },
  });
  const confirm = useConfirmDraft();
  const save = useSaveCandidates();

  // R-11-8: warn before leaving with changes that are neither saved nor confirmed, within the app
  // (E-60) and before closing or reloading the tab.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const update = (next: Candidate[]) => {
    setCands(next);
    setErrors([]);
    setDirty(true);
  };
  const toSession = () => {
    leaving.current = true;
    // The session is confirmed now: S-09 and S-05 read it again.
    void queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(sessionId) });
    void queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey(meetingId) });
    navigate(`/meetings/${meetingId}/sessions/${sessionId}`, { replace: true });
  };
  // 05 API-18, API-33: someone else confirmed it first → S-09; not a participant → 権限なし.
  const otherwise = (e: unknown, lines: () => string[]) => {
    if (e instanceof ApiError && e.code === 'E-SESSION-CONFIRMED') toSession();
    else if (isForbidden(e)) setForbidden(e);
    else setErrors(lines());
  };
  const doSave = () => {
    const sent = inScreenOrder(cands);
    save.mutate(
      { sessionId, data: { candidates: sent } },
      {
        onSuccess: (r) => {
          void queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey(meetingId) });
          setDirty(false);
          setErrors([]);
          setSavedAt(formatTime(r.savedAt));
        },
        onError: (e) => otherwise(e, () => [stateErrorMessage]),
      },
    );
  };
  const doConfirm = () => {
    const sent = inScreenOrder(cands);
    confirm.mutate({ sessionId, data: { candidates: sent } }, { onSuccess: toSession, onError: (e) => otherwise(e, () => confirmFailure(e, sent)) });
  };
  const onConfirm = () => {
    const errs = confirmErrors(cands);
    setErrors(errs);
    if (errs.length) return;
    // R-11-9: with nothing left to confirm, ask first (E-52)
    if (cands.every((c) => c.excludedAt)) setZeroConfirm(true);
    else doConfirm();
  };
  const hasAi = cands.some((c) => c.source === 'ai');
  const members = meeting.data?.meeting.participants ?? [];
  const people = members.filter((u) => u.isActive);
  const attendees = draft.participants.map((u) => u.name);
  const extractError = doExtract.error && !isForbidden(doExtract.error) && !(doExtract.error instanceof ApiError && doExtract.error.code === 'E-MEETING-ENDED');

  return (
    <>
      <Button data-id="S-08.E-01" startIcon={<ArrowBackOutlined />} onClick={() => navigate(`/meetings/${meetingId}?tab=sessions`)} sx={{ mb: 1 }}>
        会議に戻る
      </Button>
      <StateFrame screen="S-08" loading={meeting.isLoading} error={forbidden ?? meeting.error} empty={null}>
        {meeting.data && (
          <>
            <PageHeader screen="S-08" title="候補の確認・確定" sub={`${meeting.data.meeting.name} ・ ${formatDate(draft.heldOn)} の開催回`} />
            <Stepper data-id="S-08.E-02" activeStep={1} sx={{ mb: 2, maxWidth: 520 }}>
              <Step completed>
                <StepLabel>開催回の作成と原文の貼り付け</StepLabel>
              </Step>
              <Step>
                <StepLabel>候補の確認・確定</StepLabel>
              </Step>
            </Stepper>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 5fr) minmax(0, 7fr)' }, gap: 2.5, alignItems: 'start' }}>
              {/* left: raw text */}
              <Paper data-id="S-08.E-03" sx={{ p: 2, position: { md: 'sticky' }, top: { md: 80 } }}>
                <Typography variant="h3" sx={{ mb: 1 }}>
                  原文
                </Typography>
                <Box data-id="S-08.E-04" sx={{ whiteSpace: 'pre-wrap', fontSize: '0.92rem', lineHeight: 1.8, maxHeight: { md: '62vh' }, overflowY: 'auto', bgcolor: 'background.default', p: 1.5, borderRadius: 1 }}>
                  {draft.rawText}
                </Box>
                <Typography data-id="S-08.E-36" variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
                  参加者: {attendees.join('、')}
                </Typography>
              </Paper>

              {/* right: candidates */}
              <Stack spacing={2}>
                <SendNotice screen="S-08" aiEnabled={aiEnabled} />
                <Paper data-id="S-08.E-05" sx={{ p: 2 }}>
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' } }}>
                    {!hasAi ? (
                      <Tooltip title={aiEnabled ? '' : 'AI 抽出は無効です（管理 → AI 抽出）。候補を手で追加してください。'}>
                        <span>
                          <Button data-id="S-08.E-06" data-f="F-07" variant="contained" startIcon={<AutoAwesomeOutlined />} disabled={!aiEnabled || doExtract.isPending} onClick={() => doExtract.mutate()}>
                            AI で抽出する
                          </Button>
                        </span>
                      </Tooltip>
                    ) : (
                      <Button data-id="S-08.E-07" data-f="F-18" variant="outlined" startIcon={<ReplayOutlined />} disabled={!aiEnabled || doExtract.isPending} onClick={() => setReextract(true)}>
                        もう一度抽出する
                      </Button>
                    )}
                    <Typography variant="body2" sx={{ color: 'text.secondary', flex: 1 }}>
                      AI の結果は下書きです。担当者・期限の推定は、確認するまで確定されません。
                    </Typography>
                  </Stack>
                  {doExtract.isPending && (
                    <Box data-id="S-08.E-08" sx={{ mt: 2 }}>
                      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
                        <CircularProgress size={18} />
                        <Typography variant="body2">抽出しています。最大120秒かかります。このまま待つか、候補を手で追加して進められます。</Typography>
                      </Stack>
                      <LinearProgress />
                    </Box>
                  )}
                  {extractError && (
                    <Alert data-id="S-08.E-09" data-f="F-07" severity="error" sx={{ mt: 2 }}>
                      {extractFailure(doExtract.error)}
                    </Alert>
                  )}
                </Paper>
                <Alert data-id="S-08.E-14" data-f="F-10" severity="info">
                  前回までの ToDo で、この回に完了・期限の変更・担当者の変更が報告されたものは、確定の前に会議の「次回会議前の確認」で更新してください。AI は既存の ToDo を変えません。既存の ToDo と重なる候補は、確かめて「不要として外す」を選んでください。
                </Alert>

                {kinds.map((k) => {
                  const list = cands.filter((c) => c.kind === k);
                  return (
                    <Box key={k} data-id={`S-08.E-1${kinds.indexOf(k)}`}>
                      <Stack direction="row" sx={{ alignItems: 'center', mb: 1 }}>
                        <Typography variant="h2" sx={{ flexGrow: 1 }}>
                          {kindLabel[k]} <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>{list.filter((c) => !c.excludedAt).length} 件</Box>
                        </Typography>
                        <Button data-id="S-08.E-13" data-f="F-09" size="small" startIcon={<AddOutlined />} aria-label={`${kindLabel[k]}の候補を追加`} onClick={() => update([...cands, blankCandidate(k)])}>
                          候補を追加
                        </Button>
                      </Stack>
                      <Stack spacing={1.5}>
                        {list.length === 0 && (
                          <Typography variant="body2" sx={{ color: 'text.secondary', pl: 0.5 }}>
                            まだありません。
                          </Typography>
                        )}
                        {list.map((c) => (
                          <CandidateCard key={c.id} c={c} people={people} onChange={(n) => update(cands.map((x) => (x.id === c.id ? n : x)))} />
                        ))}
                      </Stack>
                    </Box>
                  );
                })}

                <Divider />
                {errors.length > 0 && (
                  <Alert data-id="S-08.E-40" severity="error">
                    <AlertTitle>確定できません</AlertTitle>
                    {errors.map((e) => (
                      <div key={e}>{e}</div>
                    ))}
                  </Alert>
                )}
                {savedAt && !dirty && (
                  <Alert data-id="S-08.E-41" data-f="F-19" severity="success">
                    下書きを保存しました（{savedAt}）。会議の「開催回」から続きを再開できます。
                  </Alert>
                )}
                <Stack direction="row" spacing={1.5} sx={{ justifyContent: 'flex-end', position: 'sticky', bottom: 0, bgcolor: 'background.default', py: 1.5 }}>
                  {dirty && (
                    <Typography data-id="S-08.E-42" variant="body2" sx={{ color: 'secondary.main', alignSelf: 'center', mr: 'auto', fontWeight: 700 }}>
                      未保存の変更があります
                    </Typography>
                  )}
                  <Button data-id="S-08.E-43" data-f="F-19" variant="outlined" disabled={save.isPending || confirm.isPending} onClick={doSave}>
                    下書き保存
                  </Button>
                  <Button data-id="S-08.E-44" data-f="F-11" variant="contained" size="large" disabled={confirm.isPending || save.isPending} onClick={onConfirm}>
                    確定する
                  </Button>
                </Stack>
              </Stack>
            </Box>
          </>
        )}
      </StateFrame>

      <Dialog open={zeroConfirm} onClose={() => setZeroConfirm(false)} data-id="S-08.E-52">
        <DialogTitle>決定事項・ToDo・未決事項なしで確定しますか</DialogTitle>
        <DialogContent>
          <DialogContentText>この回は決定事項・ToDo・未決事項なしで確定します。確定すると、この回が「前回」になり、未完了の ToDo の持ち越しが数えられます。確定は取り消せません。</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button data-id="S-08.E-54" onClick={() => setZeroConfirm(false)}>
            戻って確認する
          </Button>
          <Button
            data-id="S-08.E-53"
            data-f="F-11"
            variant="contained"
            onClick={() => {
              setZeroConfirm(false);
              doConfirm();
            }}
          >
            なしで確定する
          </Button>
        </DialogActions>
      </Dialog>

      {/* R-18-2: ask before the AI's candidates and the edits to them are replaced */}
      <Dialog open={reextract} onClose={() => setReextract(false)} data-id="S-08.E-50">
        <DialogTitle>もう一度抽出しますか</DialogTitle>
        <DialogContent>
          <DialogContentText>AI が出した候補が新しい結果に置き換わり、それらに加えた修正は失われます。手で追加した候補は残ります。</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReextract(false)}>やめる</Button>
          <Button
            data-id="S-08.E-51"
            data-f="F-18"
            variant="contained"
            onClick={() => {
              // Closed at once: the extraction can take up to 120 seconds, shown by E-08.
              setReextract(false);
              doExtract.mutate();
            }}
          >
            抽出し直す
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} data-id="S-08.E-60">
        <DialogTitle>入力した内容が失われます</DialogTitle>
        <DialogContent>
          <DialogContentText>確定も下書き保存もしていない変更があります。このまま移動すると、変更は失われます。</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button data-id="S-08.E-61" variant="contained" onClick={() => blocker.reset?.()}>
            この画面に留まる
          </Button>
          <Button data-id="S-08.E-62" color="error" onClick={() => blocker.proceed?.()}>
            破棄して移動する
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
