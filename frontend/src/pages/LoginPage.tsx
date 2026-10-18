// S-01 ログイン (F-01)
import { Alert, Box, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, login } from '../mock/adapter';
import { useAuth } from '../mock/session';

export function LoginPage() {
  const [email, setEmail] = useState('suzuki@example.com');
  const [password, setPassword] = useState('mock-password-123');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { setUser } = useAuth();
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await login(email, password);
      setUser(u);
      navigate(u.mustChangePassword ? '/password' : '/todos');
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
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
          <Button data-id="S-01.E-06" data-f="F-01" type="submit" variant="contained" size="large" disabled={busy}>
            ログイン
          </Button>
          <Typography data-id="S-01.E-07" variant="body2" sx={{ color: 'text.secondary' }}>
            パスワードを忘れたときは、システム管理者に仮パスワードの再発行を依頼してください。
          </Typography>
        </Stack>
      </Paper>
      <Box data-review-aid sx={{ mt: 2, p: 1.5, width: '100%', maxWidth: 400, bgcolor: '#26282B', color: '#F2F2F2', border: '2px dashed #9AA0A6', borderRadius: 1, fontSize: 13, fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>確認用（本番には出ません）: この利用者で入る</div>
        {[
          ['suzuki@example.com', 'メンバー 鈴木'],
          ['takahashi@example.com', '議事録の担当 高橋'],
          ['tanaka@example.com', 'PM 田中'],
          ['sato@example.com', 'システム管理者 佐藤'],
          ['yamamoto@example.com', '初回ログイン 山本'],
          ['nakamura@example.com', '無効の利用者 中村'],
        ].map(([mail, label]) => (
          <button key={mail} type="button" onClick={() => setEmail(mail)} style={{ marginRight: 6, marginBottom: 6, background: email === mail ? '#7FD1AE' : 'transparent', color: email === mail ? '#111' : '#F2F2F2', border: '1px solid #5A5F64', borderRadius: 999, padding: '3px 10px', cursor: 'pointer', fontSize: 12 }}>
            {label}
          </button>
        ))}
        <div style={{ color: '#A9AEB3' }}>パスワードは入力済み。「wrong」と入れると失敗を確かめられます（5回で15分ロック）。</div>
      </Box>
    </Box>
  );
}
