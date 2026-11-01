// Participant settings shared by S-06 (meeting settings) and S-12 (admin). Shows no item contents (R-00-2, R-04-4).
import { Alert, Box, Button, Checkbox, FormControlLabel, FormGroup, Stack, Typography } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { isForbidden, stateErrorMessage } from '../api/errors';
import { ApiError } from '../api/fetcher';
import { useListUsers, useUpdateParticipants } from '../api/generated/endpoints';
import type { UserRef } from '../api/generated/model';

interface OpenTodos {
  name: string;
  openTodoCount: number;
}

// E-PARTICIPANTS-ERROR (03 S-06 エラー表): one line per person for E-PARTICIPANT-HAS-OPEN-TODOS.
function participantErrors(error: unknown): string[] {
  if (error instanceof ApiError && error.code === 'E-PARTICIPANT-HAS-OPEN-TODOS') {
    return (error.details as unknown as OpenTodos[]).map(
      (d) => `${d.name}さんが担当する未完了の ToDo が ${d.openTodoCount} 件あります。先に会議の参加者が担当を変更してください。`,
    );
  }
  if (error instanceof ApiError && error.details.some((d) => d.rule === 'inactive_user')) {
    return ['無効の利用者は参加者に追加できません。'];
  }
  return [stateErrorMessage];
}

/** `onForbidden`: API-09 answered E-FORBIDDEN, so the page shows its 権限なし state (05 §0.6). */
export function ParticipantEditor({
  screen,
  meeting,
  onSaved,
  onForbidden,
}: {
  screen: string;
  meeting: { id: string; participants: UserRef[] };
  onSaved?: () => void;
  onForbidden?: (error: unknown) => void;
}) {
  const queryClient = useQueryClient();
  const users = useListUsers().data?.users ?? [];
  const current = meeting.participants.map((p) => p.id);
  const [selected, setSelected] = useState<string[]>(current);
  const save = useUpdateParticipants();
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const changed = selected.length !== current.length || selected.some((id) => !current.includes(id));
  const submit = () =>
    save.mutate(
      { meetingId: meeting.id, data: { participantIds: selected } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries();
          onSaved?.();
        },
        onError: (error) => {
          if (isForbidden(error)) onForbidden?.(error);
        },
      },
    );

  return (
    <Stack spacing={1.5}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        参加者だけが、この会議の議事録・ToDo・原文を見られます。未完了の ToDo を担当している人は、担当を変えるまで外せません。
      </Typography>
      <FormGroup data-id={`${screen}.E-PARTICIPANTS`} data-f="F-05">
        {users.map((u) => {
          const inMeeting = current.includes(u.id);
          const disabled = !u.isActive && !inMeeting;
          return (
            <FormControlLabel
              key={u.id}
              control={<Checkbox checked={selected.includes(u.id)} onChange={() => toggle(u.id)} disabled={disabled} />}
              label={
                <Box component="span">
                  {u.name}
                  {!u.isActive && <Box component="span" sx={{ color: 'error.main', ml: 1 }}>（無効{disabled ? '・追加できません' : ''}）</Box>}
                </Box>
              }
            />
          );
        })}
      </FormGroup>
      {selected.length === 0 && (
        <Alert data-id={`${screen}.E-PARTICIPANTS-EMPTY`} severity="warning">
          参加者を0名にはできません。
        </Alert>
      )}
      {save.error && (
        <Alert data-id={`${screen}.E-PARTICIPANTS-ERROR`} severity="error">
          {participantErrors(save.error).map((line) => (
            <div key={line}>{line}</div>
          ))}
        </Alert>
      )}
      {save.isSuccess && !changed && (
        <Alert data-id={`${screen}.E-PARTICIPANTS-DONE`} severity="success">
          参加者を保存しました。
        </Alert>
      )}
      <Box>
        <Button data-id={`${screen}.E-PARTICIPANTS-SAVE`} data-f="F-05" variant="contained" disabled={!changed || selected.length === 0 || save.isPending} onClick={submit}>
          参加者を保存する
        </Button>
      </Box>
    </Stack>
  );
}
