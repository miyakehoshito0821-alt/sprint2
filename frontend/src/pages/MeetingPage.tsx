// S-05 会議体: tabs 次回会議前の確認 (F-15, F-16) / タスク状況 (F-14, F-25) / 開催回 (F-06, F-19)
// API-07 for the frame, API-22 for 確認 and タスク状況 (API-25 for changes), API-12 for 開催回.
import { Alert, Box, Button, Chip, IconButton, List, ListItem, ListItemText, MenuItem, Paper, Stack, Tab, Tabs, TextField, Tooltip, Typography } from '@mui/material';
import AddOutlined from '@mui/icons-material/AddOutlined';
import DeleteOutline from '@mui/icons-material/DeleteOutlined';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { isForbidden, stateErrorMessage } from '../api/errors';
import { ApiError } from '../api/fetcher';
import { getListSessionsQueryKey, useDeleteDraft, useGetMeeting, useListMeetingItems, useListSessions, useUpdateItem } from '../api/generated/endpoints';
import type { Item, MeetingItemsResponse, UserRef } from '../api/generated/model';
import { formatDateTime } from '../lib/datetime';
import { isAdmin, isPm, useMe } from '../api/session';
import { PageHeader } from '../components/AppLayout';
import { EmptyNote, StateFrame } from '../components/StateFrame';
import { TodoTable } from '../components/TodoTable';
import { formatDate, progressLabel } from '../components/labels';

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

/** The 確認 and タスク状況 tabs read API-22; a change (API-25) reloads it and says so (03 S-05 成功). */
function ItemsTab({ meetingId, children }: { meetingId: string; children: (data: MeetingItemsResponse, onSaved: (ok: boolean) => void) => ReactNode }) {
  const query = useListMeetingItems(meetingId, { query: { retry: false } });
  const [saved, setSaved] = useState<boolean | null>(null);
  return (
    <>
      {saved === true && (
        <Alert data-id="S-05.E-STATE-SUCCESS" severity="success" sx={{ mb: 2 }}>
          保存しました。
        </Alert>
      )}
      {saved === false && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {stateErrorMessage}
        </Alert>
      )}
      <StateFrame screen="S-05" loading={query.isLoading} error={query.error} empty={null}>
        {query.data && children(query.data, setSaved)}
      </StateFrame>
    </>
  );
}

/** S-05.TAB-REVIEW (F-15, F-16, F-26): the figures, with E-13 うち持ち越し中, and the open items. */
function ReviewTab({ data, onSaved }: { data: MeetingItemsResponse; onSaved: (ok: boolean) => void }) {
  const queryClient = useQueryClient();
  const resolve = useUpdateItem();
  const todos = data.todos.filter((t) => t.progress !== 'done');
  const opens = data.opens.filter((o) => !o.resolved);
  const last = data.latestConfirmedSession;
  const markResolved = (itemId: string) =>
    resolve.mutate(
      { itemId, data: { resolved: true } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries();
          onSaved(true);
        },
        onError: () => onSaved(false),
      },
    );

  if (todos.length === 0 && opens.length === 0) {
    return <EmptyNote title="次の会議で確認することはありません" body="これまでの開催回で確定した ToDo はすべて完了し、未決事項もすべて解決済みです。" />;
  }
  return (
    <Stack spacing={3} data-f="F-15">
      <Paper data-id="S-05.E-10" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, p: 1, bgcolor: 'primary.light', borderColor: 'primary.light' }}>
        <Figure dataId="S-05.E-11" label="未完了の ToDo" value={todos.length} />
        <Figure dataId="S-05.E-12" label="うち期限切れ" value={todos.filter((t) => t.isOverdue).length} tone="danger" />
        <Figure dataId="S-05.E-13" label="うち持ち越し中" value={todos.filter((t) => t.carryoverCount > 0).length} tone="amber" />
        <Figure dataId="S-05.E-14" label="未解決の未決事項" value={opens.length} />
        <Typography data-id="S-05.E-19" variant="body2" sx={{ alignSelf: 'center', color: 'text.secondary', ml: 'auto', px: 1 }}>
          前回: {last ? formatDate(last.heldOn) : '—'} の開催回まで
        </Typography>
      </Paper>
      <Box>
        <Typography data-id="S-05.E-15" variant="h2" sx={{ mb: 1 }}>
          未完了の ToDo
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
          これまでの開催回すべてから集めています。期限の近い順（期限なしは最後）。
        </Typography>
        <TodoTable screen="S-05.TAB-REVIEW" items={todos} showOrigin onProgressSaved={onSaved} />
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
                  <Button data-id="S-05.E-18" data-f="F-16" size="small" variant="outlined" disabled={resolve.isPending} onClick={() => markResolved(o.id)}>
                    解決済みにする
                  </Button>
                }
              >
                <ListItemText primary={o.content} secondary={`${formatDate(o.originHeldOn)} の開催回から`} sx={{ pr: 16 }} />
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

type Progress = NonNullable<Item['progress']>;

/** S-05.TAB-STATUS (F-14): every ToDo, done included (R-14-2), narrowed in the screen by
 *  assignee and progress (E-20〜E-22, F-25, R-25-1; API-22 is not called again). */
function StatusTab({ data, participants, onSaved }: { data: MeetingItemsResponse; participants: UserRef[]; onSaved: (ok: boolean) => void }) {
  const [assignee, setAssignee] = useState('');
  const [progress, setProgress] = useState<Progress | ''>('');
  const todos = data.todos.filter((t) => (!assignee || t.assignee?.id === assignee) && (!progress || t.progress === progress));
  return (
    <Stack spacing={2} data-f="F-14">
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} data-id="S-05.E-20" data-f="F-25">
        <TextField data-id="S-05.E-21" select label="担当者" value={assignee} onChange={(e) => setAssignee(e.target.value)} sx={{ minWidth: 200 }}>
          <MenuItem value="">すべて</MenuItem>
          {participants.map((u) => (
            <MenuItem key={u.id} value={u.id}>
              {u.isActive ? u.name : `${u.name}（無効）`}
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
      {todos.length === 0 ? <EmptyNote title="条件に合う ToDo はありません" body="絞り込みの条件を変えてください。" /> : <TodoTable screen="S-05.TAB-STATUS" items={todos} onProgressSaved={onSaved} />}
    </Stack>
  );
}

/** S-05.TAB-SESSIONS: drafts and confirmed sessions (API-12). A draft row reopens it in S-08, a
 *  confirmed one opens S-09; a draft can be deleted (API-19, F-19). */
function SessionsTab({ meetingId, ended }: { meetingId: string; ended: boolean }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useListSessions(meetingId, { query: { retry: false } });
  const del = useDeleteDraft();
  const [failed, setFailed] = useState(false);
  const sessions = query.data?.sessions ?? [];
  const reload = () => queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey(meetingId) });
  const remove = (sessionId: string) => {
    setFailed(false);
    del.mutate(
      { sessionId },
      {
        onSuccess: reload,
        // 05 API-19: already gone or confirmed by someone else — show the list as it is now.
        onError: (e) => (isForbidden(e) || (e instanceof ApiError && e.code === 'E-SESSION-CONFIRMED') ? reload() : setFailed(true)),
      },
    );
  };
  return (
    <Stack spacing={2}>
      <Box>
        <Button data-id="S-05.E-30" data-f="F-06" variant="contained" startIcon={<AddOutlined />} disabled={ended} onClick={() => navigate(`/meetings/${meetingId}/sessions/new`)}>
          新しい開催回（議事メモを取り込む）
        </Button>
        {ended && (
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
            終了した会議には、新しい開催回を作れません。
          </Typography>
        )}
      </Box>
      {failed && (
        <Alert data-id="S-05.E-STATE-ERROR" severity="error">
          {stateErrorMessage}
        </Alert>
      )}
      <StateFrame screen="S-05" loading={query.isLoading} error={query.error} isEmpty={sessions.length === 0} empty={<EmptyNote title="開催回はまだありません" body="会議のあと、議事メモや文字起こしを貼り付けて最初の開催回を作ってください。" />}>
        <Paper>
          <List data-id="S-05.E-31" disablePadding>
            {sessions.map((s) => {
              const draft = s.status === 'draft';
              return (
                <ListItem
                  key={s.id}
                  divider
                  secondaryAction={
                    draft && (
                      <Tooltip title="下書きを削除">
                        <IconButton
                          data-id="S-05.E-33"
                          data-f="F-19"
                          aria-label="下書きを削除"
                          disabled={del.isPending}
                          onClick={(e) => {
                            e.stopPropagation();
                            remove(s.id);
                          }}
                        >
                          <DeleteOutline />
                        </IconButton>
                      </Tooltip>
                    )
                  }
                  sx={{ cursor: 'pointer' }}
                  onClick={() => navigate(draft ? `/meetings/${meetingId}/sessions/${s.id}/review` : `/meetings/${meetingId}/sessions/${s.id}`)}
                >
                  <ListItemText
                    primary={
                      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                        <span style={{ fontWeight: 700 }}>{formatDate(s.heldOn)} の開催回</span>
                        {draft ? <Chip data-id="S-05.E-32" data-f="F-19" size="small" color="secondary" label="下書き（確定前）" /> : <Chip size="small" label="確定済み" variant="outlined" />}
                      </Stack>
                    }
                    secondary={draft ? `作成: ${s.createdBy.name}。押すと続きから再開します。` : `確定: ${s.confirmedBy?.name ?? ''}・${s.confirmedAt ? formatDateTime(s.confirmedAt) : ''}`}
                  />
                </ListItem>
              );
            })}
          </List>
        </Paper>
      </StateFrame>
    </Stack>
  );
}

export function MeetingPage() {
  const { meetingId = '' } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabKey) ?? 'review';
  const query = useGetMeeting(meetingId, { query: { retry: false } });
  const meeting = query.data?.meeting;
  const canSet = isPm(me) || isAdmin(me);

  return (
    <StateFrame screen="S-05" loading={query.isLoading} error={query.error} empty={null}>
      {meeting && (
        <>
          <PageHeader
            screen="S-05"
            title={meeting.name}
            sub={
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <span>参加者 {meeting.participants.length} 名</span>
                {meeting.endedAt && <Chip size="small" label="終了" />}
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
          {tab === 'review' && <ItemsTab meetingId={meeting.id}>{(data, onSaved) => <ReviewTab data={data} onSaved={onSaved} />}</ItemsTab>}
          {tab === 'status' && <ItemsTab meetingId={meeting.id}>{(data, onSaved) => <StatusTab data={data} participants={meeting.participants} onSaved={onSaved} />}</ItemsTab>}
          {tab === 'sessions' && <SessionsTab meetingId={meeting.id} ended={meeting.endedAt !== null} />}
        </>
      )}
    </StateFrame>
  );
}
