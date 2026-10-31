// S-11 管理：利用者 (F-17, F-02) / S-12 管理：会議体の設定 (F-05, F-04) / S-13 管理：AI 抽出 (F-08)
import { Alert, Box, Button, Chip, DialogContentText, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Paper, Stack, Switch, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import LockOutlined from '@mui/icons-material/LockOutlined';
import { useState } from 'react';
import { isAdmin, useMe } from '../api/session';
import { useQueryClient } from '@tanstack/react-query';
import { stateErrorMessage } from '../api/errors';
import { ApiError } from '../api/fetcher';
import { useAdminListMeetings, useAdminListUsers, useGetAiEnabled, useSetAiEnabled, useSetUserActive } from '../api/generated/endpoints';
import type { AdminMeeting, AdminUser } from '../api/generated/model';
import { PageHeader } from '../components/AppLayout';
import { ParticipantEditor } from '../components/ParticipantEditor';
import { EmptyNote, StateFrame } from '../components/StateFrame';

const forbidden = new ApiError(403, 'E-FORBIDDEN', 'system administrator only');

// S-11.E-02 for an API-28 failure (03 S-11 エラー表; 05 API-28)
function activeError(error: unknown): string {
  if (error instanceof ApiError && error.code === 'E-LAST-ADMIN') return '有効なシステム管理者が0名になるため、無効にできません。';
  return stateErrorMessage;
}

const status = (u: AdminUser) => {
  if (!u.isActive) return <Box component="span" sx={{ color: 'error.main' }}>無効</Box>;
  return u.mustChangePassword ? '有効（初回ログイン前）' : '有効';
};

/** S-11 in Scope 1: the list, and 無効にする／有効に戻す (F-17). Adding users, roles, call names and
 *  reissuing passwords are Scope 2: E-01, E-08〜E-15, E-20〜E-32 are not shown (03 S-11, TC-SC-02). */
export function AdminUsersPage() {
  const me = useMe();
  const queryClient = useQueryClient();
  const users = useAdminListUsers({ query: { enabled: isAdmin(me), retry: false } });
  const active = useSetUserActive();
  const toggle = (u: AdminUser) =>
    active.mutate(
      { userId: u.id, data: { active: !u.isActive } },
      // E-NOT-FOUND: the list is out of date, so it is read again (05 API-28)
      { onSettled: () => void queryClient.invalidateQueries() },
    );

  return (
    <>
      <PageHeader screen="S-11" title="利用者" sub="利用者は削除せず、無効にします。" />
      <StateFrame screen="S-11" loading={isAdmin(me) && users.isLoading} error={isAdmin(me) ? users.error : forbidden} empty={null}>
        {active.error && (
          <Alert data-id="S-11.E-02" severity="error" sx={{ mb: 2 }}>
            {activeError(active.error)}
          </Alert>
        )}
        <Paper data-id="S-11.E-03" data-f="F-02" sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>氏名</TableCell>
                <TableCell>メールアドレス</TableCell>
                <TableCell>役割</TableCell>
                <TableCell>状態</TableCell>
                <TableCell>操作</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {users.data?.users.map((u) => (
                <TableRow key={u.id} data-id="S-11.E-04" sx={{ opacity: u.isActive ? 1 : 0.6 }}>
                  <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{u.name}</TableCell>
                  <TableCell>{u.email}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5}>
                      <Chip data-id="S-11.E-05" data-f="F-17" size="small" label="PM" color={u.isPm ? 'primary' : 'default'} variant={u.isPm ? 'filled' : 'outlined'} />
                      <Chip data-id="S-11.E-06" data-f="F-17" size="small" label="システム管理者" color={u.isAdmin ? 'primary' : 'default'} variant={u.isAdmin ? 'filled' : 'outlined'} />
                    </Stack>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{status(u)}</TableCell>
                  <TableCell>
                    <Button data-id="S-11.E-07" data-f="F-17" size="small" variant="outlined" color={u.isActive ? 'error' : 'primary'} disabled={active.isPending} onClick={() => toggle(u)}>
                      {u.isActive ? '無効にする' : '有効に戻す'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
          無効にしても、その人が担当する ToDo は残り、担当者に「無効」と表示されます。担当の付け替えは各会議の参加者が行ないます。有効なシステム管理者を0名にする操作はできません。
        </Typography>
      </StateFrame>
    </>
  );
}

export function AdminMeetingsPage() {
  const me = useMe();
  const meetings = useAdminListMeetings({ query: { enabled: isAdmin(me), retry: false } });
  const [editing, setEditing] = useState<AdminMeeting | null>(null);
  const [saved, setSaved] = useState(false);
  const edit = (meeting: AdminMeeting | null) => {
    setSaved(false);
    setEditing(meeting);
  };

  return (
    <>
      <PageHeader screen="S-12" title="会議の設定（管理）" sub="ここで扱うのは会議の名前・参加者・状態だけです。議事録・ToDo・原文は、参加者でない会議については表示されません。" />
      {/* 03 S-12 成功: API-09 の成功 → 「参加者を保存しました。」, on the page because the dialog closes */}
      {saved && (
        <Alert data-id="S-12.E-STATE-SUCCESS" severity="success" sx={{ mb: 2 }}>
          参加者を保存しました。
        </Alert>
      )}
      <StateFrame
        screen="S-12"
        loading={isAdmin(me) && meetings.isLoading}
        error={isAdmin(me) ? meetings.error : forbidden}
        isEmpty={meetings.data?.meetings.length === 0}
        empty={<EmptyNote title="会議はまだありません" body="会議は「会議」メニューの「新しい会議」から作れます。" />}
      >
        <Paper data-id="S-12.E-02" data-f="F-04" sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>会議</TableCell>
                <TableCell>参加者</TableCell>
                <TableCell>状態</TableCell>
                <TableCell>あなた</TableCell>
                <TableCell>操作</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {meetings.data?.meetings.map((m) => (
                <TableRow key={m.id} data-id="S-12.E-03">
                  <TableCell sx={{ fontWeight: 600 }}>{m.name}</TableCell>
                  <TableCell>{m.participants.map((p) => (p.isActive ? p.name : `${p.name}（無効）`)).join('、')}</TableCell>
                  <TableCell>{m.endedAt ? '終了' : '開催中'}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {m.isParticipant ? '参加者' : <Chip data-id="S-12.E-04" data-f="F-04" size="small" icon={<LockOutlined />} label="非参加・中身は非表示" />}
                  </TableCell>
                  <TableCell>
                    <Button data-id="S-12.E-05" data-f="F-05" size="small" variant="outlined" onClick={() => edit(m)}>
                      参加者を設定
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      </StateFrame>
      <Dialog open={!!editing} onClose={() => edit(null)} fullWidth maxWidth="sm" data-id="S-12.E-10">
        <DialogTitle>{editing?.name} の参加者</DialogTitle>
        <DialogContent>
          {editing && (
            <ParticipantEditor
              screen="S-12"
              meeting={editing}
              onSaved={() => {
                setEditing(null);
                setSaved(true);
              }}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => edit(null)}>閉じる</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export function AdminAiPage() {
  const me = useMe();
  const queryClient = useQueryClient();
  const setting = useGetAiEnabled({ query: { enabled: isAdmin(me), retry: false } });
  const enabled = setting.data?.enabled;
  const [asking, setAsking] = useState(false);
  const save = useSetAiEnabled();
  const set = (on: boolean) =>
    save.mutate(
      { data: { enabled: on } },
      {
        onSuccess: (data) => {
          queryClient.setQueryData(setting.queryKey, data);
          setAsking(false);
        },
      },
    );

  return (
    <>
      <PageHeader screen="S-13" title="AI 抽出" />
      <StateFrame screen="S-13" loading={isAdmin(me) && setting.isLoading} error={isAdmin(me) ? setting.error : forbidden} empty={null}>
        {save.isSuccess && (
          <Alert data-id="S-13.E-STATE-SUCCESS" severity="success" sx={{ mb: 2, maxWidth: 640 }}>
            設定を保存しました。
          </Alert>
        )}
        {save.isError && (
          <Alert data-id="S-13.E-STATE-ERROR" severity="error" sx={{ mb: 2, maxWidth: 640 }}>
            {stateErrorMessage}
          </Alert>
        )}
        <Paper sx={{ p: 3, maxWidth: 640 }}>
          <FormControlLabel
            data-id="S-13.E-01"
            data-f="F-08"
            control={<Switch checked={!!enabled} disabled={save.isPending} onChange={(e) => (e.target.checked ? setAsking(true) : set(false))} />}
            label={<Typography sx={{ fontWeight: 700 }}>{enabled ? 'AI 抽出は有効です' : 'AI 抽出は無効です（初期状態）'}</Typography>}
          />
          <Typography data-id="S-13.E-02" variant="body2" sx={{ color: 'text.secondary', mt: 1.5 }}>
            有効にすると、取り込みのときに原文が抽出のために外部の AI サービスへ送信されます。無効の間は外部へ送信せず、候補は手で入力します。
          </Typography>
          <Alert data-id="S-13.E-03" severity="warning" sx={{ mt: 2 }}>
            外部 AI サービスへの原文送信の許可と取り扱い条件が確認されるまで、有効にしないでください。開発・検証は架空のテストデータで行ないます。
          </Alert>
        </Paper>
      </StateFrame>
      <Dialog open={asking} onClose={() => setAsking(false)} data-id="S-13.E-04">
        <DialogTitle>AI 抽出を有効にしますか</DialogTitle>
        <DialogContent>
          <DialogContentText>以後、原文は抽出のために外部の AI サービスへ送信されます。送信の許可と取り扱い条件が確認済みであることを確かめてください。</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAsking(false)}>やめる</Button>
          <Button data-id="S-13.E-05" data-f="F-08" variant="contained" color="secondary" disabled={save.isPending} onClick={() => set(true)}>
            許可を確認済み・有効にする
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
