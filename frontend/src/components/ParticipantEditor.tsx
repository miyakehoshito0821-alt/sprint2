// Participant settings shared by S-06 (meeting settings) and S-12 (admin). Shows no item contents (R-00-2, R-04-4).
import { Alert, Box, Button, Checkbox, FormControlLabel, FormGroup, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { ApiError, listUsers, updateParticipants } from '../mock/adapter';
import { useMe, useMockMutation, useMockQuery } from '../mock/session';
import type { Meeting } from '../mock/types';

export function ParticipantEditor({ screen, meeting, onSaved }: { screen: string; meeting: Meeting; onSaved?: () => void }) {
  const me = useMe();
  const users = useMockQuery(['users'], listUsers).data ?? [];
  const [selected, setSelected] = useState<string[]>(meeting.participantIds);
  const save = useMockMutation(() => updateParticipants(me.id, meeting.id, selected));
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const changed = selected.length !== meeting.participantIds.length || selected.some((id) => !meeting.participantIds.includes(id));

  return (
    <Stack spacing={1.5}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        参加者だけが、この会議体の議事録・ToDo・原文を見られます。未完了の ToDo を担当している人は、担当を変えるまで外せません。
      </Typography>
      <FormGroup data-id={`${screen}.E-PARTICIPANTS`} data-f="F-05">
        {users.map((u) => {
          const inMeeting = meeting.participantIds.includes(u.id);
          const disabled = !u.active && !inMeeting;
          return (
            <FormControlLabel
              key={u.id}
              control={<Checkbox checked={selected.includes(u.id)} onChange={() => toggle(u.id)} disabled={disabled} />}
              label={
                <Box component="span">
                  {u.name}
                  {!u.active && <Box component="span" sx={{ color: 'error.main', ml: 1 }}>（無効{disabled ? '・追加できません' : ''}）</Box>}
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
          {(save.error as ApiError).message}
        </Alert>
      )}
      {save.isSuccess && !changed && (
        <Alert data-id={`${screen}.E-PARTICIPANTS-DONE`} severity="success">
          参加者を保存しました。
        </Alert>
      )}
      <Box>
        <Button data-id={`${screen}.E-PARTICIPANTS-SAVE`} data-f="F-05" variant="contained" disabled={!changed || selected.length === 0 || save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onSaved })}>
          参加者を保存する
        </Button>
      </Box>
    </Stack>
  );
}
