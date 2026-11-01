// S-07 開催回の作成 (F-06) — step 1 of 2. 取り込む creates the session as a draft with API-14
// (Scope 2, F-19) and opens it in S-08. The session ID is made here and kept for a retry, so a
// second send of the same session goes on to S-08 (05 §0.8).
import { Alert, Box, Button, Checkbox, FormControlLabel, FormGroup, Paper, Stack, Step, StepLabel, Stepper, TextField, Typography } from '@mui/material';
import ArrowBackOutlined from '@mui/icons-material/ArrowBackOutlined';
import CloudOffOutlined from '@mui/icons-material/CloudOffOutlined';
import CloudUploadOutlined from '@mui/icons-material/CloudUploadOutlined';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { isForbidden, stateErrorMessage } from '../api/errors';
import { ApiError } from '../api/fetcher';
import { useCreateSession, useGetAiEnabled, useGetMeeting } from '../api/generated/endpoints';
import { codePointLength } from '../lib/text';
import { uuidV4 } from '../lib/uuid';
import { PageHeader } from '../components/AppLayout';
import { StateFrame } from '../components/StateFrame';

const MAX = 50000;

/** 03 S-07 バリデーション表・エラー表: the E-07 text for an API-14 failure. */
function createFailure(error: unknown): string {
  if (!(error instanceof ApiError)) return stateErrorMessage;
  if (error.code === 'E-MEETING-ENDED') return '終了した会議には開催回を作れません。';
  if (error.code !== 'E-VALIDATION') return stateErrorMessage;
  const [d] = error.details;
  if (d?.field === 'heldOn' && d.rule === 'required') return '開催日を入力してください。';
  if (d?.field === 'rawText' && d.rule === 'required') return '原文を貼り付けてください。';
  if (d?.field === 'participantIds' && d.rule === 'not_participant') return '会議の参加者以外は追加できません。';
  return stateErrorMessage;
}

export function SendNotice({ screen, aiEnabled }: { screen: string; aiEnabled: boolean }) {
  return aiEnabled ? (
    <Alert data-id={`${screen}.E-SEND`} data-f="F-07" icon={<CloudUploadOutlined />} severity="warning">
      AI 抽出は<strong>有効</strong>です。「AI で抽出する」を押すと、原文は抽出のために<strong>外部の AI サービスへ送信されます</strong>。
    </Alert>
  ) : (
    <Alert data-id={`${screen}.E-SEND`} data-f="F-07" icon={<CloudOffOutlined />} severity="info">
      AI 抽出は<strong>無効</strong>です。原文は<strong>外部へは送信しません</strong>。次の画面で、決定事項・ToDo・未決事項を手で入力して確定します。
    </Alert>
  );
}

export function NewSessionPage() {
  const { meetingId = '' } = useParams();
  const navigate = useNavigate();
  const meeting = useGetMeeting(meetingId, { query: { retry: false } });
  const aiEnabled = useGetAiEnabled().data?.enabled ?? false;
  const [date, setDate] = useState('');
  const [raw, setRaw] = useState('');
  const [excluded, setExcluded] = useState<string[]>([]);
  const [sessionId] = useState(uuidV4);
  const create = useCreateSession();
  const members = meeting.data?.meeting.participants ?? [];
  const length = codePointLength(raw);
  const over = length > MAX;
  const toReview = () => navigate(`/meetings/${meetingId}/sessions/${sessionId}/review`);
  const importText = () => {
    const participantIds = members.map((u) => u.id).filter((id) => !excluded.includes(id));
    create.mutate(
      { meetingId, data: { sessionId, heldOn: date, participantIds, rawText: raw } },
      {
        onSuccess: toReview,
        // 05 §0.8: the draft was created by an earlier send of this screen; open it, no error.
        onError: (e) => (e instanceof ApiError && e.code === 'E-ALREADY-CREATED' ? toReview() : undefined),
      },
    );
  };
  const failed = create.error && !(create.error instanceof ApiError && create.error.code === 'E-ALREADY-CREATED') ? create.error : null;

  return (
    <>
      <Button data-id="S-07.E-01" startIcon={<ArrowBackOutlined />} onClick={() => navigate(`/meetings/${meetingId}?tab=sessions`)} sx={{ mb: 1 }}>
        会議に戻る
      </Button>
      <StateFrame screen="S-07" loading={meeting.isLoading} error={meeting.error ?? (isForbidden(failed) ? failed : null)} empty={null}>
        {meeting.data && (
          <>
            <PageHeader screen="S-07" title="新しい開催回" sub={meeting.data.meeting.name} />
            <Stepper data-id="S-07.E-02" activeStep={0} sx={{ mb: 3, maxWidth: 520 }}>
              <Step>
                <StepLabel>開催回の作成と原文の貼り付け</StepLabel>
              </Step>
              <Step>
                <StepLabel>候補の確認・確定</StepLabel>
              </Step>
            </Stepper>
            <Stack spacing={3}>
              <SendNotice screen="S-07" aiEnabled={aiEnabled} />
              <Paper sx={{ p: 3 }}>
                <Stack spacing={3}>
                  <TextField data-id="S-07.E-03" data-f="F-06" type="date" label="開催日" value={date} onChange={(e) => setDate(e.target.value)} required error={!date} helperText={!date ? '開催日を入力してください。' : '「前回」の判定に使います。'} slotProps={{ inputLabel: { shrink: true } }} sx={{ maxWidth: 220 }} />
                  <Box>
                    <Typography sx={{ fontWeight: 700 }}>この回の参加者</Typography>
                    <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
                      会議の参加者が全員入っています。欠席した人のチェックを外してください。会議の参加者以外は追加できません。
                    </Typography>
                    <FormGroup row data-id="S-07.E-04" data-f="F-06">
                      {members.map((u) => (
                        <FormControlLabel key={u.id} control={<Checkbox checked={!excluded.includes(u.id)} onChange={() => setExcluded((x) => (x.includes(u.id) ? x.filter((y) => y !== u.id) : [...x, u.id]))} />} label={u.isActive ? u.name : `${u.name}（無効）`} />
                      ))}
                    </FormGroup>
                  </Box>
                  <Box>
                    <Stack direction="row" sx={{ alignItems: 'baseline', flexWrap: 'wrap', gap: 1, mb: 1 }}>
                      <Typography sx={{ fontWeight: 700, flexGrow: 1 }}>原文（議事メモ・文字起こし）</Typography>
                    </Stack>
                    <TextField
                      data-id="S-07.E-06"
                      data-f="F-06"
                      multiline
                      minRows={12}
                      fullWidth
                      placeholder="会議のメモや文字起こしのテキストを貼り付けてください。"
                      value={raw}
                      onChange={(e) => setRaw(e.target.value)}
                      error={over}
                      helperText={over ? `原文は50,000文字までです（いま ${length} 文字）。` : `${length.toLocaleString()} / 50,000 文字`}
                      slotProps={{ htmlInput: { 'aria-label': '原文' } }}
                    />
                  </Box>
                  {failed && (
                    <Alert data-id="S-07.E-07" severity="error">
                      {createFailure(failed)}
                    </Alert>
                  )}
                  <Box>
                    <Button data-id="S-07.E-08" data-f="F-06" variant="contained" size="large" disabled={!date || length === 0 || over || create.isPending} onClick={importText}>
                      取り込んで候補の確認へ
                    </Button>
                  </Box>
                </Stack>
              </Paper>
            </Stack>
          </>
        )}
      </StateFrame>
    </>
  );
}
