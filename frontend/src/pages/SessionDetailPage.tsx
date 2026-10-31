// S-09 開催回の詳細（確定済み） (F-11, F-10, F-12). Scope 1 shows neither the content edit and last
// update (E-12〜E-14, F-20) nor the raw text (E-40, E-41, F-22) (03 S-09 Scope による違い).
// The ToDo list changes the progress in place and opens S-14 (API-25, F-12).
import { Alert, Box, Button, List, ListItem, ListItemText, Paper, Stack, Typography } from '@mui/material';
import ArrowBackOutlined from '@mui/icons-material/ArrowBackOutlined';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { stateErrorMessage } from '../api/errors';
import { useGetMeeting, useGetSession, useListExclusions, useListSessionItems } from '../api/generated/endpoints';
import type { Item } from '../api/generated/model';
import { formatDateTime } from '../lib/datetime';
import { PageHeader } from '../components/AppLayout';
import { StateFrame } from '../components/StateFrame';
import { TodoTable } from '../components/TodoTable';
import { formatDate } from '../components/labels';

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
  const [failed, setFailed] = useState(false);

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
                {failed && (
                  <Alert severity="error" sx={{ mb: 1 }}>
                    {stateErrorMessage}
                  </Alert>
                )}
                {todos.length === 0 ? <Typography sx={{ color: 'text.secondary' }}>この回の ToDo はありません。</Typography> : <TodoTable screen="S-09" items={todos} onProgressSaved={(ok) => setFailed(!ok)} />}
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
