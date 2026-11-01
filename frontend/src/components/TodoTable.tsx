// E-TASK-LIST (03 共通部品): ToDo items as a table from md up, as cards below. The progress is
// changed in place with API-25 (E-TASK-PROGRESS); a row opens S-14. The carry-over badge
// (E-TASK-CARRYOVER, F-26) shows from one carry-over up.
import { Box, Chip, MenuItem, Paper, Select, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography, useMediaQuery, useTheme } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useUpdateItem } from '../api/generated/endpoints';
import type { Item } from '../api/generated/model';
import { formatDate, progressLabel } from './labels';
import { TodoDialog } from './TodoDialog';

type Progress = NonNullable<Item['progress']>;
/** A row of the list; S-03's rows also carry the meeting's name (API-24). */
type Row = Item & { meetingName?: string };

interface Props {
  screen: string;
  items: Row[];
  showMeeting?: boolean;
  showAssignee?: boolean;
  /** S-05.TAB-REVIEW only: 「{開催日} の開催回から」 (E-TASK-ORIGIN, F-15) */
  showOrigin?: boolean;
  /** Told whether a progress change was saved, for the screen's message (03 S-03 成功／エラー). */
  onProgressSaved?: (ok: boolean) => void;
}

function ProgressSelect({ item, dataId, onSaved }: { item: Item; dataId: string; onSaved?: (ok: boolean) => void }) {
  const queryClient = useQueryClient();
  const update = useUpdateItem();
  const change = (progress: Progress) =>
    update.mutate(
      { itemId: item.id, data: { progress } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries();
          onSaved?.(true);
        },
        onError: () => onSaved?.(false),
      },
    );
  return (
    <Select
      data-id={dataId}
      data-f="F-12"
      value={item.progress ?? 'todo'}
      disabled={update.isPending}
      onChange={(e) => change(e.target.value as Progress)}
      onClick={(e) => e.stopPropagation()}
      MenuProps={{ onClick: (e) => e.stopPropagation() }}
      inputProps={{ 'aria-label': '進捗' }}
      sx={{ minWidth: 108, bgcolor: item.progress === 'done' ? 'success.light' : item.progress === 'doing' ? 'primary.light' : 'background.paper' }}
    >
      {(Object.keys(progressLabel) as Progress[]).map((p) => (
        <MenuItem key={p} value={p}>
          {progressLabel[p]}
        </MenuItem>
      ))}
    </Select>
  );
}

function OverdueBadge({ item, dataId }: { item: Item; dataId: string }) {
  if (!item.isOverdue) return null;
  return <Chip data-id={dataId} size="small" color="error" label="期限切れ" sx={{ fontWeight: 700 }} />;
}

/** 03 E-TASK-CARRYOVER: 「持ち越し n 回」 in the amber outline, when n is 1 or more (F-26). */
function CarryoverBadge({ item, dataId }: { item: Item; dataId: string }) {
  if (item.carryoverCount === 0) return null;
  return <Chip data-id={dataId} data-f="F-26" size="small" color="secondary" variant="outlined" label={`持ち越し ${item.carryoverCount} 回`} sx={{ fontWeight: 700 }} />;
}

/** 「氏名（無効）」 in the error colour for an inactive assignee (R-00-4). */
function Assignee({ item }: { item: Item }) {
  const a = item.assignee;
  if (!a) return <>—</>;
  return a.isActive ? <>{a.name}</> : <Box component="span" sx={{ color: 'error.main' }}>{`${a.name}（無効）`}</Box>;
}

export function TodoTable({ screen, items, showMeeting, showAssignee = true, showOrigin, onProgressSaved }: Props) {
  const [open, setOpen] = useState<Item | null>(null);
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down('md'));
  const origin = (i: Item) =>
    showOrigin && (
      <Typography data-id={`${screen}.E-TASK-ORIGIN`} data-f="F-15" variant="body2" sx={{ color: 'text.secondary' }}>
        {formatDate(i.originHeldOn)} の開催回から
      </Typography>
    );
  const progress = (i: Item) => <ProgressSelect item={i} dataId={`${screen}.E-TASK-PROGRESS`} onSaved={onProgressSaved} />;

  return (
    <>
      {narrow ? (
        <Stack data-id={`${screen}.E-TASK-LIST`} spacing={1}>
          {items.map((i) => (
            <Paper key={i.id} data-id={`${screen}.E-TASK-ROW`} sx={{ p: 1.5, cursor: 'pointer' }} onClick={() => setOpen(i)}>
              <Typography sx={{ fontWeight: 600 }}>{i.content}</Typography>
              {origin(i)}
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
                {showMeeting && `${i.meetingName ?? ''} ・ `}
                {showAssignee && (
                  <>
                    <Assignee item={i} />
                    {' ・ '}
                  </>
                )}
                {formatDate(i.dueOn)}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                {progress(i)}
                <OverdueBadge item={i} dataId={`${screen}.E-TASK-OVERDUE`} />
                <CarryoverBadge item={i} dataId={`${screen}.E-TASK-CARRYOVER`} />
              </Stack>
            </Paper>
          ))}
        </Stack>
      ) : (
        <Paper data-id={`${screen}.E-TASK-LIST`} sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>内容</TableCell>
                {showMeeting && <TableCell>会議</TableCell>}
                {showAssignee && <TableCell>担当者</TableCell>}
                <TableCell>期限</TableCell>
                <TableCell>進捗</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((i) => (
                <TableRow key={i.id} hover data-id={`${screen}.E-TASK-ROW`} sx={{ cursor: 'pointer' }} onClick={() => setOpen(i)}>
                  <TableCell sx={{ minWidth: 260 }}>
                    <Box sx={{ fontWeight: 600 }}>{i.content}</Box>
                    {origin(i)}
                    <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                      <OverdueBadge item={i} dataId={`${screen}.E-TASK-OVERDUE`} />
                      <CarryoverBadge item={i} dataId={`${screen}.E-TASK-CARRYOVER`} />
                    </Stack>
                  </TableCell>
                  {showMeeting && <TableCell>{i.meetingName}</TableCell>}
                  {showAssignee && (
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Assignee item={i} />
                    </TableCell>
                  )}
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(i.dueOn)}</TableCell>
                  <TableCell>{progress(i)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      )}
      {open && <TodoDialog item={open} onClose={() => setOpen(null)} />}
    </>
  );
}
