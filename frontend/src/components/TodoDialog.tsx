// S-14 ToDo の編集（ダイアログ）
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { ApiError, getMeeting, listUsers, updateItem } from '../mock/adapter';
import { useMe, useMockMutation, useMockQuery } from '../mock/session';
import type { Item, Progress } from '../mock/types';
import { progressLabel, userName } from './labels';

export function TodoDialog({ item, onClose }: { item: Item; onClose: () => void }) {
  const me = useMe();
  const users = useMockQuery(['users'], listUsers).data;
  const meeting = useMockQuery(['meeting', item.meetingId], () => getMeeting(item.meetingId, me.id)).data;
  const [content, setContent] = useState(item.content);
  const [assigneeId, setAssigneeId] = useState(item.assigneeId ?? '');
  const [due, setDue] = useState(item.due ?? '');
  const [progress, setProgress] = useState<Progress>(item.progress ?? 'todo');
  const save = useMockMutation(() => updateItem(me.id, item.id, { content, assigneeId, due: due || undefined, progress }));
  const candidates = users?.filter((u) => meeting?.participantIds.includes(u.id) && u.active) ?? [];
  const assigneeInactive = users?.find((u) => u.id === item.assigneeId)?.active === false;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" data-id="S-14" aria-labelledby="todo-dialog-title">
      <DialogTitle id="todo-dialog-title">ToDo の編集</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {assigneeInactive && (
            <Alert data-id="S-14.E-01" severity="warning">
              担当者（{userName(users, item.assigneeId)}）は無効になっています。会議体の参加者から担当者を選び直してください。
            </Alert>
          )}
          <TextField data-id="S-14.E-02" data-f="F-20" label="内容" value={content} onChange={(e) => setContent(e.target.value)} multiline required error={!content.trim()} helperText={!content.trim() ? '内容は空にできません。' : ' '} />
          <TextField data-id="S-14.E-03" data-f="F-12" select label="担当者" value={candidates.some((u) => u.id === assigneeId) ? assigneeId : ''} onChange={(e) => setAssigneeId(e.target.value)} required helperText="有効な会議体の参加者から選びます。">
            {candidates.map((u) => (
              <MenuItem key={u.id} value={u.id}>
                {u.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField data-id="S-14.E-04" data-f="F-12" type="date" label="期限（任意）" value={due} onChange={(e) => setDue(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField data-id="S-14.E-05" data-f="F-12" select label="進捗" value={progress} onChange={(e) => setProgress(e.target.value as Progress)}>
            {(Object.keys(progressLabel) as Progress[]).map((p) => (
              <MenuItem key={p} value={p}>
                {progressLabel[p]}
              </MenuItem>
            ))}
          </TextField>
          <Typography data-id="S-14.E-06" data-f="F-20" variant="body2" sx={{ color: 'text.secondary' }}>
            最終更新: {userName(users, item.updatedBy)}・{item.updatedAt}
          </Typography>
          {save.error && <Alert data-id="S-14.E-07" severity="error">{(save.error as ApiError).message}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button data-id="S-14.E-08" onClick={onClose}>
          閉じる
        </Button>
        <Button data-id="S-14.E-09" data-f="F-12" variant="contained" disabled={!content.trim() || !assigneeId || save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>
          保存する
        </Button>
      </DialogActions>
    </Dialog>
  );
}
