// S-08 候補の確認・確定 — step 2 of 2 (F-07, F-09, F-10, F-11, F-18, F-19)
import { Alert, AlertTitle, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Divider, LinearProgress, MenuItem, Paper, Stack, Step, StepLabel, Stepper, TextField, Tooltip, Typography } from '@mui/material';
import AddOutlined from '@mui/icons-material/AddOutlined';
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined';
import ReplayOutlined from '@mui/icons-material/ReplayOutlined';
import CheckOutlined from '@mui/icons-material/CheckOutlined';
import UndoOutlined from '@mui/icons-material/UndoOutlined';
import ArrowBackOutlined from '@mui/icons-material/ArrowBackOutlined';
import { useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router-dom';
import { ApiError, confirmSession, extract, getAiEnabled, getMeeting, getSession, listUsers, saveCandidates, setFailNextExtraction, validateForConfirm } from '../mock/adapter';
import { useMe, useMockMutation, useMockQuery } from '../mock/session';
import type { Candidate, ItemKind, User } from '../mock/types';
import { PageHeader } from '../components/AppLayout';
import { StateFrame } from '../components/StateFrame';
import { formatDate, kindLabel } from '../components/labels';
import { SendNotice } from './NewSessionPage';

let localSeq = 0;
const blank = (kind: ItemKind): Candidate => ({ id: `new${++localSeq}`, kind, content: '', assigneeId: null, due: null, aiAssignee: false, aiDue: false, unknownAssignee: false, source: 'manual', excluded: false });

function AiMark({ dataId }: { dataId: string }) {
  return <Chip data-id={dataId} size="small" icon={<AutoAwesomeOutlined />} label="AI の推定・未確認" color="secondary" variant="outlined" sx={{ fontWeight: 700 }} />;
}

function CandidateCard({ c, people, onChange }: { c: Candidate; people: User[]; onChange: (next: Candidate) => void }) {
  const set = (patch: Partial<Candidate>) => onChange({ ...c, ...patch });
  if (c.excluded) {
    return (
      <Paper data-id="S-08.E-30" sx={{ p: 1.5, bgcolor: 'background.default', borderStyle: 'dashed' }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Typography variant="body2" sx={{ flexGrow: 1, color: 'text.secondary', textDecoration: 'line-through' }}>
            {c.content || '（内容なし）'}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            不要として外す（確定時に記録）
          </Typography>
          <Button data-id="S-08.E-31" size="small" startIcon={<UndoOutlined />} onClick={() => set({ excluded: false })}>
            元に戻す
          </Button>
        </Stack>
      </Paper>
    );
  }
  const needsAssignee = c.kind === 'todo' && (c.unknownAssignee || !c.assigneeId);
  return (
    <Paper data-id="S-08.E-20" data-f="F-10" sx={{ p: 2, borderColor: needsAssignee ? 'secondary.main' : 'divider', borderWidth: needsAssignee ? 2 : 1 }}>
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <TextField data-id="S-08.E-21" data-f="F-10" select label="種類" value={c.kind} onChange={(e) => set({ kind: e.target.value as ItemKind, unknownAssignee: e.target.value === 'todo' && !c.assigneeId })} sx={{ width: 140 }}>
            {(Object.keys(kindLabel) as ItemKind[]).map((k) => (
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
                  onChange={(e) => set({ assigneeId: e.target.value, unknownAssignee: false, aiAssignee: false })}
                  error={needsAssignee}
                  helperText={needsAssignee ? '担当者が決まっていません。下の3つから選んでください。' : '有効な会議の参加者（欠席者も選べます）'}
                >
                  {people.map((u) => (
                    <MenuItem key={u.id} value={u.id}>
                      {u.name}
                    </MenuItem>
                  ))}
                </TextField>
                {c.aiAssignee && (
                  <Stack direction="row" spacing={1} sx={{ mt: 0.5, alignItems: 'center' }}>
                    <AiMark dataId="S-08.E-24" />
                    <Button data-id="S-08.E-25" size="small" startIcon={<CheckOutlined />} onClick={() => set({ aiAssignee: false })}>
                      この担当者で確認
                    </Button>
                  </Stack>
                )}
              </Box>
              <Box sx={{ flex: 1 }}>
                <TextField data-id="S-08.E-26" data-f="F-10" type="date" fullWidth label="期限（任意）" value={c.due ?? ''} onChange={(e) => set({ due: e.target.value || null, aiDue: false })} slotProps={{ inputLabel: { shrink: true } }} helperText={c.aiDue ? `開催日から読み取った日付: ${formatDate(c.due)}` : ' '} />
                {c.aiDue && (
                  <Stack direction="row" spacing={1} sx={{ mt: 0.5, alignItems: 'center' }}>
                    <AiMark dataId="S-08.E-27" />
                    <Button size="small" startIcon={<CheckOutlined />} onClick={() => set({ aiDue: false })}>
                      この期限で確認
                    </Button>
                  </Stack>
                )}
              </Box>
            </Stack>
            {needsAssignee && (
              <Alert data-id="S-08.E-28" severity="warning" icon={false} sx={{ bgcolor: 'secondary.light' }}>
                <AlertTitle sx={{ fontSize: '0.9rem' }}>担当者不明 — どれかを選ぶまで確定できません</AlertTitle>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <Typography variant="body2" sx={{ alignSelf: 'center' }}>
                    ① 上の「担当者」で選ぶ
                  </Typography>
                  <Button data-id="S-08.E-29" data-f="F-10" size="small" variant="outlined" onClick={() => set({ kind: 'open', unknownAssignee: false, aiAssignee: false, aiDue: false, content: `担当者不明：${c.content}` })}>
                    ② 未決事項に移す
                  </Button>
                  <Button data-id="S-08.E-32" data-f="F-10" size="small" variant="outlined" color="inherit" onClick={() => set({ excluded: true })}>
                    ③ 不要として外す
                  </Button>
                </Stack>
              </Alert>
            )}
          </>
        )}
        {c.kind !== 'todo' && (
          <Box>
            <Button data-id="S-08.E-33" size="small" color="inherit" onClick={() => set({ excluded: true })}>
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
  const me = useMe();
  const navigate = useNavigate();
  const session = useMockQuery(['session', sessionId], () => getSession(sessionId, me.id));
  const meeting = useMockQuery(['meeting', meetingId], () => getMeeting(meetingId, me.id)).data;
  const users = useMockQuery(['users'], listUsers).data ?? [];
  const aiEnabled = useMockQuery(['ai'], getAiEnabled).data ?? false;
  const [cands, setCands] = useState<Candidate[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [reextract, setReextract] = useState(false);
  const [failNext, setFailNext] = useState<'none' | 'timeout' | 'error'>('none');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const leaving = useRef(false);

  useEffect(() => {
    if (session.data && cands === null) setCands(session.data.candidates);
  }, [session.data, cands]);

  const people = users.filter((u) => meeting?.participantIds.includes(u.id) && u.active);
  const doExtract = useMockMutation(() => extract(me.id, sessionId));
  const save = useMockMutation(() => saveCandidates(me.id, sessionId, cands ?? []));
  const confirm = useMockMutation(() => confirmSession(me.id, sessionId, cands ?? []));

  // R-11-8: warn before leaving with unsaved input (in-app navigation and tab close)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const update = (next: Candidate[]) => {
    setCands(next);
    setDirty(true);
    setErrors([]);
  };
  const runExtract = () => {
    setFailNextExtraction(failNext);
    doExtract.mutate(undefined, {
      onSuccess: (s) => {
        update(s.candidates);
        setReextract(false);
      },
    });
  };
  const [zeroConfirm, setZeroConfirm] = useState(false);
  const doConfirm = () =>
    confirm.mutate(undefined, {
      onSuccess: () => {
        leaving.current = true;
        navigate(`/meetings/${meetingId}/sessions/${sessionId}`, { replace: true });
      },
    });
  const onConfirm = () => {
    const errs = validateForConfirm(cands ?? []);
    setErrors(errs);
    if (errs.length) return;
    // R-11-9: a session with no decisions, ToDos or open items can be confirmed after a confirmation dialog
    if ((cands ?? []).every((c) => c.excluded)) setZeroConfirm(true);
    else doConfirm();
  };
  const hasAi = (cands ?? []).some((c) => c.source === 'ai');

  return (
    <>
      <Button data-id="S-08.E-01" startIcon={<ArrowBackOutlined />} onClick={() => navigate(`/meetings/${meetingId}?tab=sessions`)} sx={{ mb: 1 }}>
        会議に戻る
      </Button>
      <StateFrame screen="S-08" loading={session.isLoading} error={session.error} empty={null} successMessage="下書きを保存しました。">
        {session.data && cands && (
          <>
            <PageHeader screen="S-08" title="候補の確認・確定" sub={`${meeting?.name ?? ''} ・ ${formatDate(session.data.date)} の開催回`} />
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
                  {session.data.rawText}
                </Box>
                <Typography data-id="S-08.E-36" variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
                  参加者: {session.data.participantIds.map((id) => users.find((u) => u.id === id)?.name).join('、')}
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
                          <Button data-id="S-08.E-06" data-f="F-07" variant="contained" startIcon={<AutoAwesomeOutlined />} disabled={!aiEnabled || doExtract.isPending} onClick={runExtract}>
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
                    <label data-review-aid style={{ fontSize: 12, fontFamily: 'system-ui', border: '1px dashed #9AA0A6', borderRadius: 6, padding: '2px 6px', color: '#5B676C' }}>
                      確認用: 次の抽出を{' '}
                      <select value={failNext} onChange={(e) => setFailNext(e.target.value as 'none' | 'timeout' | 'error')}>
                        <option value="none">成功させる</option>
                        <option value="timeout">時間切れにする</option>
                        <option value="error">失敗させる</option>
                      </select>
                    </label>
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
                  {doExtract.error && (
                    <Alert data-id="S-08.E-09" data-f="F-07" severity="error" sx={{ mt: 2 }}>
                      {(doExtract.error as ApiError).message}
                    </Alert>
                  )}
                </Paper>
                <Alert data-id="S-08.E-14" data-f="F-10" severity="info">
                  前回までの ToDo で、この回に完了・期限の変更・担当者の変更が報告されたものは、確定の前に会議の「次回会議前の確認」で更新してください。AI は既存の ToDo を変えません。既存の ToDo と重なる候補は、確かめて「不要として外す」を選んでください。
                </Alert>

                {(['decision', 'todo', 'open'] as ItemKind[]).map((k) => {
                  const list = cands.filter((c) => c.kind === k);
                  return (
                    <Box key={k} data-id={`S-08.E-1${k === 'decision' ? 0 : k === 'todo' ? 1 : 2}`}>
                      <Stack direction="row" sx={{ alignItems: 'center', mb: 1 }}>
                        <Typography variant="h2" sx={{ flexGrow: 1 }}>
                          {kindLabel[k]} <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>{list.filter((c) => !c.excluded).length} 件</Box>
                        </Typography>
                        <Button data-id="S-08.E-13" data-f="F-09" size="small" startIcon={<AddOutlined />} onClick={() => update([...cands, { ...blank(k), unknownAssignee: k === 'todo' }])}>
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
                {confirm.error && <Alert severity="error">{(confirm.error as ApiError).message}</Alert>}
                {savedAt && !dirty && (
                  <Alert data-id="S-08.E-41" severity="success">
                    下書きを保存しました（{savedAt}）。会議の「開催回」から続きを再開できます。
                  </Alert>
                )}
                <Stack direction="row" spacing={1.5} sx={{ justifyContent: 'flex-end', position: 'sticky', bottom: 0, bgcolor: 'background.default', py: 1.5 }}>
                  {dirty && (
                    <Typography data-id="S-08.E-42" variant="body2" sx={{ color: 'secondary.main', alignSelf: 'center', mr: 'auto', fontWeight: 700 }}>
                      未保存の変更があります
                    </Typography>
                  )}
                  <Button data-id="S-08.E-43" data-f="F-19" variant="outlined" disabled={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: () => { setDirty(false); setSavedAt(new Date().toTimeString().slice(0, 5)); } })}>
                    下書き保存
                  </Button>
                  <Button data-id="S-08.E-44" data-f="F-11" variant="contained" size="large" disabled={confirm.isPending} onClick={onConfirm}>
                    確定する
                  </Button>
                </Stack>
              </Stack>
            </Box>
          </>
        )}
      </StateFrame>

      <Dialog open={reextract} onClose={() => setReextract(false)} data-id="S-08.E-50">
        <DialogTitle>もう一度抽出しますか</DialogTitle>
        <DialogContent>
          <DialogContentText>AI が出した候補が新しい結果に置き換わり、それらに加えた修正は失われます。手で追加した候補は残ります。</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReextract(false)}>やめる</Button>
          <Button data-id="S-08.E-51" data-f="F-18" variant="contained" onClick={runExtract}>
            抽出し直す
          </Button>
        </DialogActions>
      </Dialog>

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
