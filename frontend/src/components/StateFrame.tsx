// Renders a screen's content, or its loading / error / empty / forbidden state (03 E-STATE-*).
import { Alert, Box, Button, Paper, Skeleton, Stack, Typography } from '@mui/material';
import LockOutlined from '@mui/icons-material/LockOutlined';
import type { ReactNode } from 'react';
import { isForbidden, stateErrorMessage } from '../api/errors';

interface Props {
  screen: string;
  loading?: boolean;
  error?: unknown;
  isEmpty?: boolean;
  empty: ReactNode;
  children: ReactNode;
}

export function StateFrame({ screen, loading, error, isEmpty, empty, children }: Props) {
  const forbidden = isForbidden(error);

  if (forbidden) {
    return (
      <Paper data-id={`${screen}.E-STATE-FORBIDDEN`} data-f="F-04" sx={{ p: 4, textAlign: 'center' }}>
        <LockOutlined sx={{ fontSize: 40, color: 'text.secondary' }} />
        <Typography variant="h2" sx={{ mt: 1 }}>表示できません</Typography>
        <Typography sx={{ mt: 1, color: 'text.secondary' }}>
          この会議の参加者ではないため、議事録・ToDo・原文は表示できません。参加が必要な場合は、会議の PM に参加者への追加を依頼してください。
        </Typography>
      </Paper>
    );
  }
  if (loading) {
    return (
      <Stack data-id={`${screen}.E-STATE-LOADING`} spacing={1.5} aria-busy="true" aria-label="読み込み中">
        <Skeleton variant="rounded" height={40} />
        <Skeleton variant="rounded" height={56} />
        <Skeleton variant="rounded" height={56} />
        <Skeleton variant="rounded" height={56} />
      </Stack>
    );
  }
  if (error) {
    return (
      <Alert data-id={`${screen}.E-STATE-ERROR`} severity="error" action={<Button color="inherit" onClick={() => window.location.reload()}>再読み込み</Button>}>
        {stateErrorMessage}
      </Alert>
    );
  }
  if (isEmpty) {
    return <Box data-id={`${screen}.E-STATE-EMPTY`}>{empty}</Box>;
  }
  return <>{children}</>;
}

export function EmptyNote({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <Paper sx={{ p: 4, textAlign: 'center' }}>
      <Typography variant="h3">{title}</Typography>
      <Typography sx={{ mt: 1, color: 'text.secondary' }}>{body}</Typography>
      {action && <Box sx={{ mt: 2 }}>{action}</Box>}
    </Paper>
  );
}
