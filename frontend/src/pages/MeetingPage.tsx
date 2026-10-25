// S-05 会議体: tabs 次回会議前の確認 (F-15, F-16) / タスク状況 (F-14, F-25) / 開催回 (F-06, F-19)
import { Box, Button, Chip, IconButton, List, ListItem, ListItemText, MenuItem, Paper, Stack, Tab, Tabs, TextField, Tooltip, Typography } from '@mui/material';
import AddOutlined from '@mui/icons-material/AddOutlined';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import DeleteOutline from '@mui/icons-material/DeleteOutlined';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { deleteDraft, getMeeting, isUnfinished, listMeetingItems, listSessions, listUsers, updateItem } from '../mock/adapter';
import { isAdmin, isPm, useMe, useMockMutation, useMockQuery } from '../mock/session';
import type { Item, Meeting, Progress } from '../mock/types';
import { PageHeader } from '../components/AppLayout';
import { EmptyNote, StateFrame } from '../components/StateFrame';
import { TodoTable } from '../components/TodoTable';
import { formatDate, isOverdue, progressLabel, userName } from '../components/labels';

type TabKey = 'review' | 'status' | 'sessions';

function Figure({ dataId, label, value, tone }: { dataId: string; label: string; value: number; tone?: 'amber' | 'danger' }) {
  return (
    <Box data-id={dataId} sx={{ px: 2.5, py: 1.5, borderLeft: 4, borderColor: tone === 'danger' ? 'error.main' : tone === 'amber' ? 'secondary.main' : 'primary.main' }}>
      <Typography sx={{ fontSize: '2.2rem', fontWeight: 800, lineHeight: 1.1, color: tone === 'danger' ? 'error.main' : tone === 'amber' ? 'secondary.main' : 'text.primary' }}>{value}</Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600 }}>
        {label}
      </Typography>
    </Box>
  );
}

function ReviewTab({ meeting, items }: { meeting: Meeting; items: Item[] }) {
  const me = useMe();
  const sessions = useMockQuery(['sessions', meeting.id], () => listSessions(meeting.id, me.id)).data ?? [];
  const resolve = useMockMutation((id: string) => updateItem(me.id, id, { resolved: true }));
  const todos = items.filter(isUnfinished).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || b.carryover - a.carryover);
  const opens = items.filter((i) => i.kind === 'open' && !i.resolved);
  const last = sessions.find((s) => s.status === 'confirmed');
  const sessionDate = (id: string) => sessions.find((s) => s.id === id)?.date;

  if (todos.length === 0 && opens.length === 0) {
    return <EmptyNote title="次の会議で確認することはありません" body="これまでの開催回で確定した ToDo はすべて完了し、未決事項もすべて解決済みです。" />;
  }
  return (
    <Stack spacing={3} data-f="F-15">
      <Paper data-id="S-05.E-10" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, p: 1, bgcolor: 'primary.light', borderColor: 'primary.light' }}>
        <Figure dataId="S-05.E-11" label="未完了の ToDo" value={todos.length} />
        <Figure dataId="S-05.E-12" label="うち期限切れ" value={todos.filter(isOverdue).length} tone="danger" />
        <Figure dataId="S-05.E-13" label="うち持ち越し中" value={todos.filter((t) => t.carryover > 0).length} tone="amber" />
        <Figure dataId="S-05.E-14" label="未解決の未決事項" value={opens.length} />
        <Typography data-id="S-05.E-19" variant="body2" sx={{ alignSelf: 'center', color: 'text.secondary', ml: 'auto', px: 1 }}>
          前回: {last ? formatDate(last.date) : '—'} の開催回まで
        </Typography>
      </Paper>
      <Box>
        <Typography data-id="S-05.E-15" variant="h2" sx={{ mb: 1 }}>
          未完了の ToDo
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
          これまでの開催回すべてから集めています。期限の近い順（期限なしは最後）。
        </Typography>
        <TodoTable screen="S-05.TAB-REVIEW" items={todos} originDate={(t) => sessionDate(t.sessionId)} />
      </Box>
      <Box>
        <Typography data-id="S-05.E-16" variant="h2" sx={{ mb: 1 }}>
          未解決の未決事項
        </Typography>
        <Paper>
          <List data-id="S-05.E-17" disablePadding>
            {opens.map((o) => (
              <ListItem
                key={o.id}
                divider
                secondaryAction={
                  <Button data-id="S-05.E-18" data-f="F-16" size="small" variant="outlined" onClick={() => resolve.mutate(o.id)}>
                    解決済みにする
                  </Button>
                }
              >
                <ListItemText primary={o.content} secondary={`${formatDate(sessionDate(o.sessionId))} の開催回から`} sx={{ pr: 16 }} />
              </ListItem>
            ))}
          </List>
        </Paper>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
          解決した内容を決定事項として残すときは、次の開催回の取り込みで決定事項として入れてください（自動では移りません）。
        </Typography>
      </Box>
    </Stack>
  );
}

function StatusTab({ meeting, items }: { meeting: Meeting; items: Item[] }) {
  const users = useMockQuery(['users'], listUsers).data ?? [];
  const [assignee, setAssignee] = useState('');
  const [progress, setProgress] = useState<Progress | ''>('');
  const todos = items.filter((i) => i.kind === 'todo' && (!assignee || i.assigneeId === assignee) && (!progress || i.progress === progress));
  return (
    <Stack spacing={2} data-f="F-14">
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} data-id="S-05.E-20" data-f="F-25">
        <TextField data-id="S-05.E-21" select label="担当者" value={assignee} onChange={(e) => setAssignee(e.target.value)} sx={{ minWidth: 200 }}>
          <MenuItem value="">すべて</MenuItem>
          {users
            .filter((u) => meeting.participantIds.includes(u.id))
            .map((u) => (
              <MenuItem key={u.id} value={u.id}>
                {userName(users, u.id)}
              </MenuItem>
            ))}
        </TextField>
        <TextField data-id="S-05.E-22" select label="進捗" value={progress} onChange={(e) => setProgress(e.target.value as Progress | '')} sx={{ minWidth: 160 }}>
          <MenuItem value="">すべて</MenuItem>
          {(Object.keys(progressLabel) as Progress[]).map((p) => (
            <MenuItem key={p} value={p}>
              {progressLabel[p]}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {todos.length === 0 ? <EmptyNote title="条件に合う ToDo はありません" body="絞り込みの条件を変えてください。" /> : <TodoTable screen="S-05.TAB-STATUS" items={todos} />}
    </Stack>
  );
}

function SessionsTab({ meeting }: { meeting: Meeting }) {
  const me = useMe();
  const navigate = useNavigate();
  const users = useMockQuery(['users'], listUsers).data ?? [];
  const sessions = useMockQuery(['sessions', meeting.id], () => listSessions(meeting.id, me.id)).data ?? [];
  const del = useMockMutation((id: string) => deleteDraft(me.id, id));
  return (
    <Stack spacing={2}>
      <Box>
        <Button
          data-id="S-05.E-30"
          data-f="F-06"
          variant="contained"
          startIcon={<AddOutlined />}
          disabled={meeting.status === 'ended'}
          onClick={() => navigate(`/meetings/${meeting.id}/sessions/new`)}
        >
          新しい開催回（議事メモを取り込む）
        </Button>
        {meeting.status === 'ended' && (
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
            終了した会議には、新しい開催回を作れません。
          </Typography>
        )}
      </Box>
      {sessions.length === 0 ? (
        <EmptyNote title="開催回はまだありません" body="会議のあと、議事メモや文字起こしを貼り付けて最初の開催回を作ってください。" />
      ) : (
        <Paper>
          <List data-id="S-05.E-31" disablePadding>
            {sessions.map((s) => (
              <ListItem
                key={s.id}
                divider
                secondaryAction={
                  s.status === 'draft' && (
                    <Tooltip title="下書きを削除">
                      <IconButton data-id="S-05.E-33" data-f="F-19" aria-label="下書きを削除" onClick={(e) => { e.stopPropagation(); del.mutate(s.id); }}>
                        <DeleteOutline />
                      </IconButton>
                    </Tooltip>
                  )
                }
                sx={{ cursor: 'pointer' }}
                onClick={() => navigate(s.status === 'draft' ? `/meetings/${meeting.id}/sessions/${s.id}/review` : `/meetings/${meeting.id}/sessions/${s.id}`)}
              >
                <ListItemText
                  primary={
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      <span style={{ fontWeight: 700 }}>{formatDate(s.date)} の開催回</span>
                      {s.status === 'draft' ? <Chip data-id="S-05.E-32" data-f="F-19" size="small" color="secondary" label="下書き（確定前）" /> : <Chip size="small" label="確定済み" variant="outlined" />}
                    </Stack>
                  }
                  secondary={s.status === 'confirmed' ? `確定: ${userName(users, s.confirmedBy)}・${s.confirmedAt}` : `作成: ${userName(users, s.createdBy)}。押すと続きから再開します。`}
                />
              </ListItem>
            ))}
          </List>
        </Paper>
      )}
    </Stack>
  );
}

export function MeetingPage() {
  const { meetingId = '' } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabKey) ?? 'review';
  const meeting = useMockQuery(['meeting', meetingId], () => getMeeting(meetingId, me.id));
  const items = useMockQuery(['meeting-items', meetingId], () => listMeetingItems(meetingId, me.id));
  const canSet = isPm(me) || isAdmin(me);

  return (
    <StateFrame screen="S-05" loading={meeting.isLoading || items.isLoading} error={meeting.error ?? items.error} empty={<EmptyNote title="ToDo も未決事項もまだありません" body="「開催回」タブから最初の開催回を取り込んでください。" />}>
      {meeting.data && items.data && (
        <>
          <PageHeader
            screen="S-05"
            title={meeting.data.name}
            sub={
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <span>参加者 {meeting.data.participantIds.length} 名</span>
                {meeting.data.status === 'ended' && <Chip size="small" label="終了" />}
              </Stack>
            }
            actions={
              canSet && (
                <Button data-id="S-05.E-02" data-f="F-05" variant="outlined" startIcon={<SettingsOutlined />} onClick={() => navigate(`/meetings/${meetingId}/settings`)}>
                  設定
                </Button>
              )
            }
          />
          <Tabs data-id="S-05.E-01" value={tab} onChange={(_, v) => setParams({ tab: v })} sx={{ mb: 2.5, borderBottom: 1, borderColor: 'divider' }} variant="scrollable">
            <Tab data-id="S-05.E-03" data-f="F-15" value="review" label="次回会議前の確認" />
            <Tab data-id="S-05.E-04" data-f="F-14" value="status" label="タスク状況" />
            <Tab data-id="S-05.E-05" value="sessions" label="開催回" />
          </Tabs>
          {tab === 'review' && <ReviewTab meeting={meeting.data} items={items.data} />}
          {tab === 'status' && <StatusTab meeting={meeting.data} items={items.data} />}
          {tab === 'sessions' && <SessionsTab meeting={meeting.data} />}
        </>
      )}
    </StateFrame>
  );
}
