import { Box, MenuItem, Paper, Select, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography, useMediaQuery, useTheme } from '@mui/material';
import { useState } from 'react';
import { listUsers, updateItem } from '../mock/adapter';
import { useMe, useMockMutation, useMockQuery } from '../mock/session';
import type { Item, Meeting, Progress } from '../mock/types';
import { CarryoverBadge, formatDate, OverdueBadge, progressLabel, userName } from './labels';
import { TodoDialog } from './TodoDialog';

interface Props {
  screen: string;
  items: Item[];
  meetings?: Meeting[];
  showMeeting?: boolean;
  showAssignee?: boolean;
  /** S-05.TAB-REVIEW only: the date of the session the ToDo was first confirmed in (E-TASK-ORIGIN, F-15) */
  originDate?: (item: Item) => string | undefined;
}

export function ProgressSelect({ item, dataId }: { item: Item; dataId: string }) {
  const me = useMe();
  const m = useMockMutation((p: Progress) => updateItem(me.id, item.id, { progress: p }));
  return (
    <Select
      data-id={dataId}
      data-f="F-12"
      value={item.progress ?? 'todo'}
      onChange={(e) => m.mutate(e.target.value as Progress)}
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

export function TodoTable({ screen, items, meetings, showMeeting, showAssignee = true, originDate }: Props) {
  const users = useMockQuery(['users'], listUsers).data;
  const [open, setOpen] = useState<Item | null>(null);
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down('md'));
  const meetingName = (id: string) => meetings?.find((m) => m.id === id)?.name ?? '';

  return (
    <>
      {narrow ? (
        <Stack data-id={`${screen}.E-TASK-LIST`} spacing={1}>
          {items.map((i) => (
            <Paper key={i.id} data-id={`${screen}.E-TASK-ROW`} sx={{ p: 1.5, cursor: 'pointer' }} onClick={() => setOpen(i)}>
              <Typography sx={{ fontWeight: 600 }}>{i.content}</Typography>
              {originDate && (
                <Typography data-id={`${screen}.E-TASK-ORIGIN`} data-f="F-15" variant="body2" sx={{ color: 'text.secondary' }}>
                  {formatDate(originDate(i))} の開催回から
                </Typography>
              )}
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
                {showMeeting && `${meetingName(i.meetingId)} ・ `}
                {showAssignee && `${userName(users, i.assigneeId)} ・ `}
                {formatDate(i.due)}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                <ProgressSelect item={i} dataId={`${screen}.E-TASK-PROGRESS`} />
                <OverdueBadge item={i} dataId={`${screen}.E-TASK-OVERDUE`} />
                <CarryoverBadge count={i.carryover} dataId={`${screen}.E-TASK-CARRYOVER`} />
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
                    {originDate && (
                      <Typography data-id={`${screen}.E-TASK-ORIGIN`} data-f="F-15" variant="body2" sx={{ color: 'text.secondary' }}>
                        {formatDate(originDate(i))} の開催回から
                      </Typography>
                    )}
                    <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                      <OverdueBadge item={i} dataId={`${screen}.E-TASK-OVERDUE`} />
                      <CarryoverBadge count={i.carryover} dataId={`${screen}.E-TASK-CARRYOVER`} />
                    </Stack>
                  </TableCell>
                  {showMeeting && <TableCell>{meetingName(i.meetingId)}</TableCell>}
                  {showAssignee && (
                    <TableCell sx={{ whiteSpace: 'nowrap', color: users?.find((u) => u.id === i.assigneeId)?.active === false ? 'error.main' : undefined }}>
                      {userName(users, i.assigneeId)}
                    </TableCell>
                  )}
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(i.due)}</TableCell>
                  <TableCell>
                    <ProgressSelect item={i} dataId={`${screen}.E-TASK-PROGRESS`} />
                  </TableCell>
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
