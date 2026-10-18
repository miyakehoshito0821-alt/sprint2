// S-02 パスワード変更 (F-03)
import { Alert, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, changePassword } from '../mock/adapter';
import { useAuth, useMe } from '../mock/session';
import { PageHeader } from '../components/AppLayout';
import { StateFrame } from '../components/StateFrame';

export function PasswordPage() {
  const me = useMe();
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const first = me.mustChangePassword;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await changePassword(me.id, current, next);
      setUser({ ...me, mustChangePassword: false });
      if (first) navigate('/todos');
      else setDone(true);
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  return (
    <>
      <PageHeader screen="S-02" title="パスワードの変更" />
      <StateFrame screen="S-02" empty={null} successMessage="パスワードを変更しました。">
        <Paper data-id="S-02" component="form" onSubmit={submit} sx={{ p: 3, maxWidth: 480 }}>
          {first && (
            <Alert data-id="S-02.E-01" severity="info" sx={{ mb: 2 }}>
              初めてのログインです。仮パスワードを、自分だけが知るパスワードに変えてから使い始めてください。
            </Alert>
          )}
          <Stack spacing={2}>
            <TextField data-id="S-02.E-02" data-f="F-03" label={first ? '仮パスワード' : '現在のパスワード'} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            <TextField
              data-id="S-02.E-03"
              data-f="F-03"
              label="新しいパスワード"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              required
              error={next.length > 0 && next.length < 12}
              helperText={`12文字以上（文字の種類の組み合わせは自由）。いま ${next.length} 文字`}
            />
            {error && (
              <Alert data-id="S-02.E-04" severity="error">
                {error}
              </Alert>
            )}
            {done && (
              <Alert data-id="S-02.E-05" severity="success">
                パスワードを変更しました。
              </Alert>
            )}
            <Button data-id="S-02.E-06" data-f="F-03" type="submit" variant="contained">
              変更する
            </Button>
            {first && (
              <Typography data-id="S-02.E-07" variant="body2" sx={{ color: 'text.secondary' }}>
                変更が終わるまで、他の画面は開けません。
              </Typography>
            )}
          </Stack>
        </Paper>
      </StateFrame>
    </>
  );
}
