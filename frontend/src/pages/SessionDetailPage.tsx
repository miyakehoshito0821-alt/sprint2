// S-09 開催回の詳細（確定済み） (F-11, F-10, F-12). Scope 1 shows neither the content edit and last
// update (E-12〜E-14, F-20) nor the raw text (E-40, E-41, F-22) (03 S-09 Scope による違い).
// Until task 23 the ToDo list only reads: changing the progress and S-14 come with API-25.
import { Box, Button, Chip, List, ListItem, ListItemText, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import ArrowBackOutlined from '@mui/icons-material/ArrowBackOutlined';
import { useNavigate, useParams } from 'react-router-dom';
import { useGetMeeting, useGetSession, useListExclusions, useListSessionItems } from '../api/generated/endpoints';
import type { Item } from '../api/generated/model';
import { formatDateTime } from '../lib/datetime';
import { PageHeader } from '../components/AppLayout';
import { StateFrame } from '../components/StateFrame';
import { formatDate, progressLabel } from '../components/labels';

function ItemRow({ item }: { item: Item }) {
  return (
    <ListItem divider data-id="S-09.E-11">
      <ListItemText
        primary={
          <>
            {item.content}
            {item.kind === 'open' && item.resolved && <Box component="span" sx={{ ml: 1, color: 'success.main', fontWeight: 700 }}>解決済み</Box>}
          </>
        }
      />
    </ListItem>
  );
}

/** E-TASK-LIST (列: 内容／担当者／期限／進捗), read only until task 23. */
function TodoList({ todos }: { todos: Item[] }) {
  return (
    <Paper>
      <Table data-id="S-09.E-TASK-LIST" size="small">
        <TableHead>
          <TableRow>
            <TableCell>内容</TableCell>
            <TableCell>担当者</TableCell>
            <TableCell>期限</TableCell>
            <TableCell>進捗</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {todos.map((t) => (
            <TableRow key={t.id} data-id="S-09.E-TASK-ROW">
              <TableCell sx={{ fontWeight: 600 }}>{t.content}</TableCell>
              <TableCell sx={{ color: t.assignee && !t.assignee.isActive ? 'error.main' : undefined }}>{t.assignee ? (t.assignee.isActive ? t.assignee.name : `${t.assignee.name}（無効）`) : '—'}</TableCell>
              <TableCell>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <span>{formatDate(t.dueOn)}</span>
                  {t.isOverdue && <Chip data-id="S-09.E-TASK-OVERDUE" size="small" color="error" label="期限切れ" sx={{ fontWeight: 700 }} />}
                </Stack>
              </TableCell>
              <TableCell>{t.progress ? progressLabel[t.progress] : '—'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Paper>
  );
}

export function SessionDetailPage() {
  const { meetingId = '', sessionId = '' } = useParams();
  const navigate = useNavigate();
  const session = useGetSession(sessionId, { query: { retry: false } });
  const meeting = useGetMeeting(meetingId, { query: { retry: false } }).data?.meeting;
  const items = useListSessionItems(sessionId, { query: { retry: false } });
  const exclusions = useListExclusions(sessionId, { query: { retry: false } }).data?.excluded ?? [];

  const all = items.data?.items ?? [];
  const decisions = all.filter((i) => i.kind === 'decision');
  const todos = all.filter((i) => i.kind === 'todo');
  const opens = all.filter((i) => i.kind === 'open');
  const s = session.data?.session;

  return (
    <>
      <Button data-id="S-09.E-01" startIcon={<ArrowBackOutlined />} onClick={() => navigate(`/meetings/${meetingId}?tab=sessions`)} sx={{ mb: 1 }}>
        会議に戻る
      </Button>
      <StateFrame screen="S-09" loading={session.isLoading || items.isLoading} error={session.error ?? items.error} empty={null}>
        {s && items.data && (
          <>
            <PageHeader
              screen="S-09"
              title={`${formatDate(s.heldOn)} の開催回`}
              sub={
                <span data-id="S-09.E-02">
                  {meeting?.name} ・ 確定: {s.confirmedBy?.name}（{s.confirmedAt ? formatDateTime(s.confirmedAt) : ''}）
                </span>
              }
            />
            <Stack spacing={3}>
              <Box>
                <Typography data-id="S-09.E-10" variant="h2" sx={{ mb: 1 }}>
                  決定事項
                </Typography>
                <Paper>
                  <List disablePadding>
                    {decisions.length === 0 && <ListItem>この回の決定事項はありません。</ListItem>}
                    {decisions.map((d) => (
                      <ItemRow key={d.id} item={d} />
                    ))}
                  </List>
                </Paper>
              </Box>
              <Box>
                <Typography data-id="S-09.E-20" variant="h2" sx={{ mb: 1 }}>
                  ToDo
                </Typography>
                {todos.length === 0 ? <Typography sx={{ color: 'text.secondary' }}>この回の ToDo はありません。</Typography> : <TodoList todos={todos} />}
              </Box>
              <Box>
                <Typography data-id="S-09.E-30" variant="h2" sx={{ mb: 1 }}>
                  未決事項
                </Typography>
                <Paper>
                  <List disablePadding>
                    {opens.length === 0 && <ListItem>この回の未決事項はありません。</ListItem>}
                    {opens.map((o) => (
                      <ItemRow key={o.id} item={o} />
                    ))}
                  </List>
                </Paper>
              </Box>
              {exclusions.length > 0 && (
                <Box data-id="S-09.E-35">
                  <Typography variant="h3" sx={{ mb: 1, color: 'text.secondary' }}>
                    確定時に不要として外した候補
                  </Typography>
                  {exclusions.map((e) => (
                    <Typography key={e.id} variant="body2" sx={{ color: 'text.secondary' }}>
                      ・{e.content}（{e.excludedBy.name}・{formatDateTime(e.excludedAt)}）
                    </Typography>
                  ))}
                </Box>
              )}
            </Stack>
          </>
        )}
      </StateFrame>
    </>
  );
}
