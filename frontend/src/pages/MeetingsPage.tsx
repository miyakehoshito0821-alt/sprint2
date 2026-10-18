// S-04 会議体一覧 (+ 新しい会議体 dialog, F-05)
import { Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, FormGroup, Paper, Stack, TextField, Typography } from '@mui/material';
import AddOutlined from '@mui/icons-material/AddOutlined';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, createMeeting, listMeetingItems, listMyMeetings, listUsers } from '../mock/adapter';
import { isAdmin, isPm, useMe, useMockMutation, useMockQuery } from '../mock/session';
import type { Meeting } from '../mock/types';
import { PageHeader } from '../components/AppLayout';
import { EmptyNote, StateFrame } from '../components/StateFrame';
import { isOverdue } from '../components/labels';

function MeetingCard({ m }: { m: Meeting }) {
  const me = useMe();
  const navigate = useNavigate();
  const items = useMockQuery(['meeting-items', m.id], () => listMeetingItems(m.id, me.id)).data ?? [];
  const unfinished = items.filter((i) => i.kind === 'todo' && i.progress !== 'done');
  const open = items.filter((i) => i.kind === 'open' && !i.resolved);
  return (
    <Paper data-id="S-04.E-02" sx={{ p: 2, cursor: 'pointer', '&:hover': { borderColor: 'primary.main' } }} onClick={() => navigate(`/meetings/${m.id}`)}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Typography variant="h3" sx={{ flexGrow: 1 }}>
          {m.name}
        </Typography>
        {m.status === 'ended' && <Chip data-id="S-04.E-03" size="small" label="終了" />}
      </Stack>
      <Stack direction="row" spacing={2} sx={{ mt: 1, color: 'text.secondary', flexWrap: 'wrap' }}>
        <span>参加者 {m.participantIds.length} 名</span>
        <span>未完了の ToDo {unfinished.length} 件</span>
        {unfinished.filter(isOverdue).length > 0 && <Box component="span" sx={{ color: 'error.main', fontWeight: 700 }}>期限切れ {unfinished.filter(isOverdue).length} 件</Box>}
        <span>未解決の未決事項 {open.length} 件</span>
      </Stack>
    </Paper>
  );
}

function NewMeetingDialog({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const navigate = useNavigate();
  const users = useMockQuery(['users'], listUsers).data ?? [];
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([me.id]);
  const create = useMockMutation(() => createMeeting(me.id, name, selected));
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" data-id="S-04.E-05" aria-labelledby="new-meeting-title">
      <DialogTitle id="new-meeting-title">新しい会議体</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField data-id="S-04.E-06" data-f="F-05" label="会議体の名前" placeholder="例: 案件C：南海フーズ 打ち合わせ" value={name} onChange={(e) => setName(e.target.value)} required />
          <Box>
            <Typography sx={{ fontWeight: 700, mb: 0.5 }}>参加者（1名以上）</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
              参加者だけが、この会議体の議事録・ToDo・原文を見られます。
            </Typography>
            <FormGroup data-id="S-04.E-07" data-f="F-05">
              {users.map((u) => (
                <FormControlLabel key={u.id} control={<Checkbox checked={selected.includes(u.id)} onChange={() => toggle(u.id)} disabled={!u.active} />} label={u.active ? u.name : `${u.name}（無効のため追加できません）`} />
              ))}
            </FormGroup>
          </Box>
          {create.error && <Alert data-id="S-04.E-08" severity="error">{(create.error as ApiError).message}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button data-id="S-04.E-09" onClick={onClose}>
          やめる
        </Button>
        <Button data-id="S-04.E-10" data-f="F-05" variant="contained" onClick={() => create.mutate(undefined, { onSuccess: (m) => navigate(`/meetings/${m.id}`) })}>
          作成する
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function MeetingsPage() {
  const me = useMe();
  const meetings = useMockQuery(['my-meetings'], () => listMyMeetings(me.id));
  const [creating, setCreating] = useState(false);
  const canCreate = isPm(me) || isAdmin(me);
  const active = meetings.data?.filter((m) => m.status === 'active') ?? [];
  const ended = meetings.data?.filter((m) => m.status === 'ended') ?? [];

  return (
    <>
      <PageHeader
        screen="S-04"
        title="会議体"
        sub="参加している会議体だけが表示されます。"
        actions={
          canCreate && (
            <Button data-id="S-04.E-04" data-f="F-05" variant="contained" startIcon={<AddOutlined />} onClick={() => setCreating(true)}>
              新しい会議体
            </Button>
          )
        }
      />
      <StateFrame
        screen="S-04"
        loading={meetings.isLoading}
        error={meetings.error}
        isEmpty={meetings.data?.length === 0}
        empty={<EmptyNote title="参加している会議体はありません" body="PM かシステム管理者に、会議体の参加者への追加を依頼してください。" />}
      >
        <Stack data-id="S-04.E-01" spacing={1.5}>
          {active.map((m) => (
            <MeetingCard key={m.id} m={m} />
          ))}
        </Stack>
        {ended.length > 0 && (
          <>
            <Typography data-id="S-04.E-11" variant="h3" sx={{ mt: 4, mb: 1.5, color: 'text.secondary' }}>
              終了した会議体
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
