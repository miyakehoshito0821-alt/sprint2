// S-14 ToDo の編集（ダイアログ）: the content (F-20), assignee, due date and progress (F-12), and the
// last update (E-06). Saves the changed fields with API-25.
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { stateErrorMessage } from '../api/errors';
import { ApiError } from '../api/fetcher';
import { useGetMeeting, useUpdateItem } from '../api/generated/endpoints';
import type { Item, ItemUpdate } from '../api/generated/model';
import { formatDateTime } from '../lib/datetime';
import { progressLabel } from './labels';

type Progress = NonNullable<Item['progress']>;

const emptyAssignee = '担当者は空にできません。';
const emptyContent = '内容は空にできません。';

// 03 S-14 バリデーション表 (E-07) for an API-25 failure
function saveError(error: unknown): string {
  const details = error instanceof ApiError && error.code === 'E-VALIDATION' ? error.details : [];
  if (details.some((d) => d.field === 'content' && d.rule === 'required')) return emptyContent;
  const assignee = details.find((d) => d.field === 'assigneeId');
  if (assignee?.rule === 'required') return emptyAssignee;
  if (assignee) return '担当者は有効な会議の参加者から選んでください。';
  return stateErrorMessage;
}

export function TodoDialog({ item, onClose }: { item: Item; onClose: () => void }) {
  const queryClient = useQueryClient();
  const meeting = useGetMeeting(item.meetingId).data?.meeting;
  const inactive = item.assignee !== null && !item.assignee.isActive;
  const [content, setContent] = useState(item.content);
  const [assigneeId, setAssigneeId] = useState(inactive ? '' : (item.assignee?.id ?? ''));
  const [due, setDue] = useState(item.dueOn ?? '');
  const [progress, setProgress] = useState<Progress>(item.progress ?? 'todo');
  const save = useUpdateItem();
  const candidates = meeting?.participants.filter((u) => u.isActive) ?? [];

  const submit = () => {
    // Only what changed is sent (05 API-25); nothing changed closes the dialog as it is.
    const data: ItemUpdate = {};
    if (content.trim() !== item.content) data.content = content;
    if (assigneeId !== item.assignee?.id) data.assigneeId = assigneeId;
    if ((due || null) !== item.dueOn) data.dueOn = due || null;
    if (progress !== item.progress) data.progress = progress;
    if (Object.keys(data).length === 0) return onClose();
    save.mutate(
      { itemId: item.id, data },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries();
          onClose();
        },
      },
    );
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" data-id="S-14" aria-labelledby="todo-dialog-title">
      <DialogTitle id="todo-dialog-title">ToDo の編集</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {inactive && (
            <Alert data-id="S-14.E-01" severity="warning">
              担当者（{item.assignee?.name}（無効））は無効になっています。会議の参加者から担当者を選び直してください。
            </Alert>
          )}
          <TextField data-id="S-14.E-02" data-f="F-20" label="内容" value={content} onChange={(e) => setContent(e.target.value)} multiline required error={!content.trim()} helperText={!content.trim() ? emptyContent : ' '} />
          <TextField data-id="S-14.E-03" data-f="F-12" select label="担当者" value={candidates.some((u) => u.id === assigneeId) ? assigneeId : ''} onChange={(e) => setAssigneeId(e.target.value)} required helperText="有効な会議の参加者から選びます。">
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
            最終更新: {item.updatedBy.name}・{formatDateTime(item.updatedAt)}
          </Typography>
          {(!assigneeId || save.error) && (
            <Alert data-id="S-14.E-07" severity="error">
              {assigneeId ? saveError(save.error) : emptyAssignee}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button data-id="S-14.E-08" onClick={onClose}>
          閉じる
        </Button>
        <Button data-id="S-14.E-09" data-f="F-12" variant="contained" disabled={!content.trim() || !assigneeId || save.isPending} onClick={submit}>
          保存する
        </Button>
      </DialogActions>
    </Dialog>
  );
}
