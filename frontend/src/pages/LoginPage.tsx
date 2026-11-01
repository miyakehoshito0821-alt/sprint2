// S-01 ログイン (F-01). E-07 points to the reissue of a temporary password (F-23, Scope 2).
import { Alert, Box, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { stateErrorMessage } from '../api/errors';
import { ApiError } from '../api/fetcher';
import { useLogin } from '../api/generated/endpoints';
import { useSignedIn } from '../api/session';

// S-01 エラー表 (03); anything else is the E-STATE-ERROR wording.
const messages: Record<string, string> = {
  'E-LOGIN-FAILED': 'メールアドレスまたはパスワードが正しくありません。',
  'E-LOGIN-LOCKED': 'ログインに続けて失敗したため、15分間ログインできません。',
};

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const signedIn = useSignedIn();
  const navigate = useNavigate();
  const login = useLogin();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    login.mutate(
      { data: { email, password } },
      {
        onSuccess: (data) => {
          signedIn(data);
          navigate(data.user.mustChangePassword ? '/password' : '/todos');
        },
        onError: (err) => {
          setError((err instanceof ApiError && messages[err.code]) || stateErrorMessage);
        },
      },
    );
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', px: 2, bgcolor: 'background.default' }}>
      <Paper data-id="S-01" component="form" onSubmit={submit} sx={{ p: 4, width: '100%', maxWidth: 400 }}>
        <Typography data-id="S-01.E-01" variant="h1" sx={{ color: 'primary.main' }}>
          議事録タスク
        </Typography>
        <Typography data-id="S-01.E-02" sx={{ color: 'text.secondary', mt: 0.5, mb: 3 }}>
          会議で決まった ToDo を、次の会議まで追いかける
        </Typography>
        <Stack spacing={2}>
          <TextField data-id="S-01.E-03" data-f="F-01" label="メールアドレス" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <TextField data-id="S-01.E-04" data-f="F-01" label="パスワード" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {error && (
            <Alert data-id="S-01.E-05" severity="error">
              {error}
            </Alert>
          )}
          <Button data-id="S-01.E-06" data-f="F-01" type="submit" variant="contained" size="large" disabled={login.isPending}>
            ログイン
          </Button>
          <Typography data-id="S-01.E-07" variant="body2" sx={{ color: 'text.secondary' }}>
            パスワードを忘れたときは、システム管理者に仮パスワードの再発行を依頼してください。
          </Typography>
        </Stack>
      </Paper>
    </Box>
  );
}
