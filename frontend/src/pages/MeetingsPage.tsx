// S-04 会議体一覧 (+ 新しい会議体 dialog, F-05); ended meetings carry E-03 and are listed under E-11 (F-24).
import { Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, FormGroup, Paper, Stack, TextField, Typography } from '@mui/material';
import AddOutlined from '@mui/icons-material/AddOutlined';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { stateErrorMessage } from '../api/errors';
import { ApiError } from '../api/fetcher';
import { useCreateMeeting, useListMyMeetings, useListUsers } from '../api/generated/endpoints';
import type { MeetingSummary } from '../api/generated/model';
import { isAdmin, isPm, useMe } from '../api/session';
import { PageHeader } from '../components/AppLayout';
import { EmptyNote, StateFrame } from '../components/StateFrame';

// S-04 エラー表 (03), chosen by field and rule (05 API-08)
const messages: Record<string, string> = {
  'name:required': '会議の名前を入力してください。',
  'participantIds:min_items': '参加者を1名以上選んでください。',
  'participantIds:inactive_user': '無効の利用者は参加者に追加できません。',
};

function messageFor(err: unknown) {
  const detail = err instanceof ApiError && err.code === 'E-VALIDATION' ? err.details[0] : undefined;
  return (detail && messages[`${detail.field}:${detail.rule}`]) || stateErrorMessage;
}

function MeetingCard({ m }: { m: MeetingSummary }) {
  const navigate = useNavigate();
  return (
    <Paper data-id="S-04.E-02" sx={{ p: 2, cursor: 'pointer', '&:hover': { borderColor: 'primary.main' } }} onClick={() => navigate(`/meetings/${m.id}`)}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Typography variant="h3" sx={{ flexGrow: 1 }}>
          {m.name}
        </Typography>
        {m.endedAt && <Chip data-id="S-04.E-03" data-f="F-24" size="small" label="終了" />}
      </Stack>
      <Stack direction="row" spacing={2} sx={{ mt: 1, color: 'text.secondary', flexWrap: 'wrap' }}>
        <span>参加者 {m.participantCount} 名</span>
        <span>未完了の ToDo {m.openTodoCount} 件</span>
        {m.overdueTodoCount > 0 && <Box component="span" sx={{ color: 'error.main', fontWeight: 700 }}>期限切れ {m.overdueTodoCount} 件</Box>}
        <span>未解決の未決事項 {m.unresolvedOpenCount} 件</span>
      </Stack>
    </Paper>
  );
}

function NewMeetingDialog({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const users = useListUsers().data?.users ?? [];
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([me.id]);
  const create = useCreateMeeting();
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const submit = () =>
    create.mutate(
      { data: { name, participantIds: selected } },
      {
        onSuccess: (data) => {
          void queryClient.invalidateQueries();
          navigate(`/meetings/${data.meeting.id}`);
        },
      },
    );
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" data-id="S-04.E-05" aria-labelledby="new-meeting-title">
      <DialogTitle id="new-meeting-title">新しい会議</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField data-id="S-04.E-06" data-f="F-05" label="会議の名前" placeholder="例: 通知告知打ち合わせ" value={name} onChange={(e) => setName(e.target.value)} required slotProps={{ htmlInput: { maxLength: 100 } }} />
          <Box>
            <Typography sx={{ fontWeight: 700, mb: 0.5 }}>参加者（1名以上）</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
              参加者だけが、この会議の議事録・ToDo・原文を見られます。
            </Typography>
            <FormGroup data-id="S-04.E-07" data-f="F-05">
              {users.map((u) => (
                <FormControlLabel key={u.id} control={<Checkbox checked={selected.includes(u.id)} onChange={() => toggle(u.id)} disabled={!u.isActive} />} label={u.isActive ? u.name : `${u.name}（無効のため追加できません）`} />
              ))}
            </FormGroup>
          </Box>
          {create.error && <Alert data-id="S-04.E-08" severity="error">{messageFor(create.error)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button data-id="S-04.E-09" onClick={onClose}>
          やめる
        </Button>
        <Button data-id="S-04.E-10" data-f="F-05" variant="contained" disabled={create.isPending} onClick={submit}>
          作成する
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function MeetingsPage() {
  const me = useMe();
  const meetings = useListMyMeetings();
  const [creating, setCreating] = useState(false);
  const canCreate = isPm(me) || isAdmin(me);
  const all = meetings.data?.meetings ?? [];
  const active = all.filter((m) => !m.endedAt);
  const ended = all.filter((m) => m.endedAt);

  return (
    <>
      <PageHeader
        screen="S-04"
        title="会議"
        sub="参加している会議だけが表示されます。"
        actions={
          canCreate && (
            <Button data-id="S-04.E-04" data-f="F-05" variant="contained" startIcon={<AddOutlined />} onClick={() => setCreating(true)}>
              新しい会議
            </Button>
          )
        }
      />
      <StateFrame
        screen="S-04"
        loading={meetings.isLoading}
        error={meetings.error}
        isEmpty={meetings.data?.meetings.length === 0}
        empty={<EmptyNote title="参加している会議はありません" body="PM かシステム管理者に、会議の参加者への追加を依頼してください。" />}
      >
        <Stack data-id="S-04.E-01" spacing={1.5}>
          {active.map((m) => (
            <MeetingCard key={m.id} m={m} />
          ))}
        </Stack>
        {ended.length > 0 && (
          <>
            <Typography data-id="S-04.E-11" data-f="F-24" variant="h3" sx={{ mt: 4, mb: 1.5, color: 'text.secondary' }}>
              終了した会議
            </Typography>
            <Stack spacing={1.5}>
              {ended.map((m) => (
                <MeetingCard key={m.id} m={m} />
              ))}
            </Stack>
          </>
        )}
      </StateFrame>
      {creating && <NewMeetingDialog onClose={() => setCreating(false)} />}
    </>
  );
}
