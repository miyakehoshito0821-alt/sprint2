// S-09 開催回の詳細（確定済み） (F-20, F-22)
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, IconButton, List, ListItem, ListItemText, Paper, Stack, TextField, Tooltip, Typography } from '@mui/material';
import ArrowBackOutlined from '@mui/icons-material/ArrowBackOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import ExpandMoreOutlined from '@mui/icons-material/ExpandMoreOutlined';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError, getMeeting, getSession, listExclusions, listSessionItems, listUsers, updateItem } from '../mock/adapter';
import { useMe, useMockMutation, useMockQuery } from '../mock/session';
import type { Item } from '../mock/types';
import { PageHeader } from '../components/AppLayout';
import { StateFrame } from '../components/StateFrame';
import { TodoTable } from '../components/TodoTable';
import { formatDate, userName } from '../components/labels';

function EditableItem({ item }: { item: Item }) {
  const me = useMe();
  const users = useMockQuery(['users'], listUsers).data;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.content);
  const save = useMockMutation(() => updateItem(me.id, item.id, { content: text }));
  if (editing) {
    return (
      <ListItem divider data-id="S-09.E-12">
        <Stack spacing={1} sx={{ width: '100%', py: 1 }}>
          <TextField data-f="F-20" value={text} onChange={(e) => setText(e.target.value)} multiline autoFocus error={!text.trim()} helperText={!text.trim() ? '内容は空にできません。' : ' '} slotProps={{ htmlInput: { 'aria-label': '内容' } }} />
          {save.error && <Alert severity="error">{(save.error as ApiError).message}</Alert>}
          <Stack direction="row" spacing={1}>
            <Button size="small" variant="contained" disabled={!text.trim()} onClick={() => save.mutate(undefined, { onSuccess: () => setEditing(false) })}>
              保存する
            </Button>
            <Button size="small" onClick={() => setEditing(false)}>
              やめる
            </Button>
          </Stack>
        </Stack>
      </ListItem>
    );
  }
  return (
    <ListItem
      divider
      data-id="S-09.E-11"
      secondaryAction={
        <Tooltip title="内容を修正">
          <IconButton data-id="S-09.E-13" data-f="F-20" aria-label="内容を修正" onClick={() => setEditing(true)}>
            <EditOutlined />
          </IconButton>
        </Tooltip>
      }
    >
      <ListItemText
        primary={
          <>
            {item.content}
            {item.kind === 'open' && item.resolved && <Box component="span" sx={{ ml: 1, color: 'success.main', fontWeight: 700 }}>解決済み</Box>}
          </>
        }
        secondary={<span data-id="S-09.E-14" data-f="F-20">最終更新: {userName(users, item.updatedBy)}・{item.updatedAt}</span>}
        sx={{ pr: 6 }}
      />
    </ListItem>
  );
}

export function SessionDetailPage() {
  const { meetingId = '', sessionId = '' } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const session = useMockQuery(['session', sessionId], () => getSession(sessionId, me.id));
  const meeting = useMockQuery(['meeting', meetingId], () => getMeeting(meetingId, me.id)).data;
  const items = useMockQuery(['session-items', sessionId], () => listSessionItems(sessionId, me.id)).data ?? [];
  const exclusions = useMockQuery(['exclusions', sessionId], () => listExclusions(sessionId)).data ?? [];
  const users = useMockQuery(['users'], listUsers).data;

  const decisions = items.filter((i) => i.kind === 'decision');
  const todos = items.filter((i) => i.kind === 'todo');
  const opens = items.filter((i) => i.kind === 'open');

  return (
    <>
      <Button data-id="S-09.E-01" startIcon={<ArrowBackOutlined />} onClick={() => navigate(`/meetings/${meetingId}?tab=sessions`)} sx={{ mb: 1 }}>
        会議体に戻る
      </Button>
      <StateFrame screen="S-09" loading={session.isLoading} error={session.error} empty={null} successMessage="内容を修正しました。">
        {session.data && (
          <>
            <PageHeader
              screen="S-09"
              title={`${formatDate(session.data.date)} の開催回`}
              sub={
                <span data-id="S-09.E-02">
                  {meeting?.name} ・ 確定: {userName(users, session.data.confirmedBy)}（{session.data.confirmedAt}）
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
                      <EditableItem key={d.id} item={d} />
                    ))}
                  </List>
                </Paper>
              </Box>
              <Box>
                <Typography data-id="S-09.E-20" variant="h2" sx={{ mb: 1 }}>
                  ToDo
                </Typography>
                {todos.length === 0 ? <Typography sx={{ color: 'text.secondary' }}>この回の ToDo はありません。</Typography> : <TodoTable screen="S-09" items={todos} />}
              </Box>
              <Box>
                <Typography data-id="S-09.E-30" variant="h2" sx={{ mb: 1 }}>
                  未決事項
                </Typography>
                <Paper>
                  <List disablePadding>
                    {opens.length === 0 && <ListItem>この回の未決事項はありません。</ListItem>}
                    {opens.map((o) => (
                      <EditableItem key={o.id} item={o} />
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
                    <Typography key={e.at + e.content} variant="body2" sx={{ color: 'text.secondary' }}>
                      ・{e.content}（{userName(users, e.by)}・{e.at}）
                    </Typography>
                  ))}
                </Box>
              )}
              <Accordion data-id="S-09.E-40" data-f="F-22" disableGutters>
                <AccordionSummary expandIcon={<ExpandMoreOutlined />}>
                  <Typography variant="h3">原文</Typography>
                  <Typography variant="body2" sx={{ color: 'text.secondary', ml: 2, alignSelf: 'center' }}>
                    この会議体の参加者だけが読めます
                  </Typography>
                </AccordionSummary>
                <AccordionDetails>
                  <Box data-id="S-09.E-41" sx={{ whiteSpace: 'pre-wrap', lineHeight: 1.8, bgcolor: 'background.default', p: 2, borderRadius: 1 }}>
                    {session.data.rawText}
                  </Box>
                </AccordionDetails>
              </Accordion>
            </Stack>
          </>
        )}
      </StateFrame>
    </>
  );
}
