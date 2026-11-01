// S-09 開催回の詳細（確定済み） (F-11, F-10, F-12, F-20, F-22). A decision or open item's content is
// edited in its row (E-13 → E-12, API-25) and every row shows its last update (E-14); the raw text
// is in a closed panel (E-40, E-41). The ToDo list changes the progress in place and opens S-14.
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, IconButton, List, ListItem, ListItemText, Paper, Stack, TextField, Tooltip, Typography } from '@mui/material';
import ArrowBackOutlined from '@mui/icons-material/ArrowBackOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import ExpandMoreOutlined from '@mui/icons-material/ExpandMoreOutlined';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { isForbidden, stateErrorMessage } from '../api/errors';
import { ApiError } from '../api/fetcher';
import { getListSessionItemsQueryKey, useGetMeeting, useGetSession, useListExclusions, useListSessionItems, useUpdateItem } from '../api/generated/endpoints';
import type { Item } from '../api/generated/model';
import { formatDateTime } from '../lib/datetime';
import { PageHeader } from '../components/AppLayout';
import { StateFrame } from '../components/StateFrame';
import { TodoTable } from '../components/TodoTable';
import { formatDate } from '../components/labels';

const emptyContent = '内容は空にできません。';

/** S-09.E-11 a decision or open item, with E-13 内容を修正 opening E-12 in its place (F-20). */
function ItemRow({ item, onSaved, onForbidden }: { item: Item; onSaved: () => void; onForbidden: (e: unknown) => void }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.content);
  const save = useUpdateItem();
  const close = () => {
    save.reset();
    setEditing(false);
  };
  const submit = () => {
    // The same content once trimmed changes nothing (05 §0.8): close without calling API-25.
    if (text.trim() === item.content) return close();
    save.mutate(
      { itemId: item.id, data: { content: text } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getListSessionItemsQueryKey(item.sessionId) });
          setEditing(false);
          onSaved();
        },
        onError: (e) => (isForbidden(e) ? onForbidden(e) : undefined),
      },
    );
  };
  if (editing) {
    const blankSent = save.error instanceof ApiError && save.error.details.some((d) => d.field === 'content' && d.rule === 'required');
    const blank = !text.trim() || blankSent;
    return (
      <ListItem divider data-id="S-09.E-12">
        <Stack spacing={1} sx={{ width: '100%', py: 1 }}>
          <TextField data-f="F-20" value={text} onChange={(e) => setText(e.target.value)} multiline autoFocus error={blank} helperText={blank ? emptyContent : ' '} slotProps={{ htmlInput: { 'aria-label': '内容' } }} />
          {save.error && !blankSent && !isForbidden(save.error) && <Alert severity="error">{stateErrorMessage}</Alert>}
          <Stack direction="row" spacing={1}>
            <Button size="small" variant="contained" disabled={!text.trim() || save.isPending} onClick={submit}>
              保存する
            </Button>
            <Button size="small" onClick={close}>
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
          <IconButton
            data-id="S-09.E-13"
            data-f="F-20"
            aria-label="内容を修正"
            onClick={() => {
              setText(item.content);
              setEditing(true);
            }}
          >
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
        secondary={
          <span data-id="S-09.E-14" data-f="F-20">
            最終更新: {item.updatedBy.name}・{formatDateTime(item.updatedAt)}
          </span>
        }
        sx={{ pr: 6 }}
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
  const [edited, setEdited] = useState(false);
  const [forbidden, setForbidden] = useState<unknown>(null);
  const rowProps = { onSaved: () => setEdited(true), onForbidden: setForbidden };

  return (
    <>
      <Button data-id="S-09.E-01" startIcon={<ArrowBackOutlined />} onClick={() => navigate(`/meetings/${meetingId}?tab=sessions`)} sx={{ mb: 1 }}>
        会議に戻る
      </Button>
      <StateFrame screen="S-09" loading={session.isLoading || items.isLoading} error={forbidden ?? session.error ?? items.error} empty={null}>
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
              {edited && (
                <Alert severity="success" onClose={() => setEdited(false)}>
                  内容を修正しました。
                </Alert>
              )}
              <Box>
                <Typography data-id="S-09.E-10" variant="h2" sx={{ mb: 1 }}>
                  決定事項
                </Typography>
                <Paper>
                  <List disablePadding>
                    {decisions.length === 0 && <ListItem>この回の決定事項はありません。</ListItem>}
                    {decisions.map((d) => (
                      <ItemRow key={d.id} item={d} {...rowProps} />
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
                      <ItemRow key={o.id} item={o} {...rowProps} />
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
              <Accordion data-id="S-09.E-40" data-f="F-22" disableGutters>
                <AccordionSummary expandIcon={<ExpandMoreOutlined />}>
                  <Typography variant="h3">原文</Typography>
                  <Typography variant="body2" sx={{ color: 'text.secondary', ml: 2, alignSelf: 'center' }}>
                    この会議の参加者だけが読めます
                  </Typography>
                </AccordionSummary>
                <AccordionDetails>
                  <Box data-id="S-09.E-41" sx={{ whiteSpace: 'pre-wrap', lineHeight: 1.8, bgcolor: 'background.default', p: 2, borderRadius: 1 }}>
                    {s.rawText}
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
