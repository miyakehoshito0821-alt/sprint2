// S-11 管理：利用者 (F-17, F-02) / S-12 管理：会議体の設定 (F-05, F-04) / S-13 管理：AI 抽出 (F-08)
import { Alert, Box, Button, Chip, DialogContentText, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Paper, Stack, Switch, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import EditOutlined from '@mui/icons-material/EditOutlined';
import LockOutlined from '@mui/icons-material/LockOutlined';
import PersonAddOutlined from '@mui/icons-material/PersonAddOutlined';
import { useState } from 'react';
import { isAdmin, useMe } from '../api/session';
import { useQueryClient } from '@tanstack/react-query';
import { isForbidden, stateErrorMessage } from '../api/errors';
import { ApiError } from '../api/fetcher';
import { useAddUser, useAdminListMeetings, useAdminListUsers, useGetAiEnabled, useReissuePassword, useSetAiEnabled, useSetUserActive, useToggleRole, useUpdateCallNames } from '../api/generated/endpoints';
import type { AdminMeeting, AdminUser } from '../api/generated/model';
import { PageHeader } from '../components/AppLayout';
import { ParticipantEditor } from '../components/ParticipantEditor';
import { EmptyNote, StateFrame } from '../components/StateFrame';

const forbidden = new ApiError(403, 'E-FORBIDDEN', 'system administrator only');

// S-11.E-02 for an API-28 or API-29 failure (03 S-11 エラー表; 05 API-28, API-29)
function listError(error: unknown, role: boolean): string {
  if (error instanceof ApiError && error.code === 'E-LAST-ADMIN') {
    return role ? '有効なシステム管理者が0名になるため、役割を外せません。' : '有効なシステム管理者が0名になるため、無効にできません。';
  }
  return stateErrorMessage;
}

const emptyNameOrEmail = '氏名とメールアドレスを入力してください。';

// S-11.E-10 内の通知 for an API-27 failure (03 S-11 エラー表; 05 API-27)
function addError(error: unknown): string {
  if (!(error instanceof ApiError)) return stateErrorMessage;
  if (error.code === 'E-EMAIL-TAKEN') return 'このメールアドレスは登録済みです。';
  if (error.code === 'E-VALIDATION' && error.details.some((d) => (d.field === 'name' || d.field === 'email') && d.rule === 'required')) return emptyNameOrEmail;
  return stateErrorMessage;
}

const callHelp = '「、」で区切って複数入力できます。AI が担当者を推定するときに照合します。2人以上に当てはまる呼び方は担当者不明になります。';
/** S-11.E-14 / E-31: the call names typed with 「、」 (or a comma) between them, as API-27 / API-31 take them. */
const splitCallNames = (v: string) => v.split(/[、,]/).map((x) => x.trim()).filter(Boolean);

const status = (u: AdminUser) => {
  if (!u.isActive) return <Box component="span" sx={{ color: 'error.main' }}>無効</Box>;
  return u.mustChangePassword ? '有効（初回ログイン前）' : '有効';
};

/** S-11 (F-17, F-02, F-23): the list; 無効にする／有効に戻す (API-28), the roles (E-05, E-06, API-29),
 *  the call names (E-09, E-15, E-30〜E-32, API-31), 利用者を追加 (E-01, E-10〜E-14, API-27) and
 *  仮パスワードを再発行 (E-08, API-30), each new temporary password shown once (E-20, E-21). */
export function AdminUsersPage() {
  const me = useMe();
  const queryClient = useQueryClient();
  const users = useAdminListUsers({ query: { enabled: isAdmin(me), retry: false } });
  const active = useSetUserActive();
  const role = useToggleRole();
  const add = useAddUser();
  const saveCall = useUpdateCallNames();
  const reissue = useReissuePassword();
  const [failed, setFailed] = useState<{ error: unknown; role: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [callNames, setCallNames] = useState('');
  const [blank, setBlank] = useState(false);
  const [editingCall, setEditingCall] = useState<AdminUser | null>(null);
  const [editCall, setEditCall] = useState('');
  const [issued, setIssued] = useState<{ name: string; password: string } | null>(null);
  // 05 §0.6: a write answered E-FORBIDDEN (the role was taken away since the page opened) shows
  // the page's 権限なし state, and the dialogs close
  const writeDenied = [active.error, role.error, add.error, saveCall.error, reissue.error].find(isForbidden);
  // E-NOT-FOUND and the rest: the list may be out of date, so it is read again (05 API-28〜31)
  const reload = () => void queryClient.invalidateQueries();
  const onListError = (isRole: boolean) => (error: unknown) => setFailed({ error, role: isRole });
  const toggle = (u: AdminUser) => {
    setFailed(null);
    active.mutate({ userId: u.id, data: { active: !u.isActive } }, { onError: onListError(false), onSettled: reload });
  };
  // 05 API-29: the role pressed is turned over, the other is sent as it is
  const toggleRole = (u: AdminUser, which: 'pm' | 'admin') => {
    setFailed(null);
    const data = which === 'pm' ? { isPm: !u.isPm, isAdmin: u.isAdmin } : { isPm: u.isPm, isAdmin: !u.isAdmin };
    role.mutate({ userId: u.id, data }, { onError: onListError(true), onSettled: reload });
  };
  // R-23-3: E-08 cannot be pressed for an inactive user; E-USER-INACTIVE or E-NOT-FOUND means the
  // list was out of date, so it shows E-STATE-ERROR's text and is read again (05 API-30)
  const reissueFor = (u: AdminUser) => {
    setFailed(null);
    reissue.mutate(
      { userId: u.id },
      {
        onSuccess: (r) => setIssued({ name: u.name, password: r.temporaryPassword }),
        onError: (error) => {
          setFailed({ error, role: false });
          reload();
        },
      },
    );
  };
  const openAdd = () => {
    add.reset();
    setBlank(false);
    setAdding(true);
  };
  const submitAdd = () => {
    if (!name.trim() || !email.trim()) return setBlank(true); // AC-17-9
    setBlank(false);
    add.mutate(
      { data: { name, email, callNames: splitCallNames(callNames) } },
      {
        onSuccess: (r) => {
          setAdding(false);
          setIssued({ name: r.user.name, password: r.temporaryPassword });
          setName('');
          setEmail('');
          setCallNames('');
          reload();
        },
        onError: (e) => {
          if (isForbidden(e)) setAdding(false);
        },
      },
    );
  };
  const openCall = (u: AdminUser) => {
    saveCall.reset();
    setEditingCall(u);
    setEditCall(u.callNames.join('、'));
  };
  const submitCall = () => {
    if (!editingCall) return;
    saveCall.mutate(
      { userId: editingCall.id, data: { callNames: splitCallNames(editCall) } },
      {
        onSuccess: () => {
          setEditingCall(null);
          reload();
        },
        onError: (e) => {
          if (isForbidden(e)) setEditingCall(null);
          if (e instanceof ApiError && e.code === 'E-NOT-FOUND') {
            setEditingCall(null);
            setFailed({ error: e, role: false });
            reload();
          }
        },
      },
    );
  };

  return (
    <>
      <PageHeader
        screen="S-11"
        title="利用者"
        sub="利用者は削除せず、無効にします。仮パスワードは画面に表示されたものを本人へ個別に伝えてください（記録に残しません）。"
        actions={
          isAdmin(me) && (
            <Button data-id="S-11.E-01" data-f="F-17" variant="contained" startIcon={<PersonAddOutlined />} onClick={openAdd}>
              利用者を追加
            </Button>
          )
        }
      />
      <StateFrame screen="S-11" loading={isAdmin(me) && users.isLoading} error={isAdmin(me) ? (writeDenied ?? users.error) : forbidden} empty={null}>
        {failed && (
          <Alert data-id="S-11.E-02" severity="error" sx={{ mb: 2 }}>
            {listError(failed.error, failed.role)}
          </Alert>
        )}
        <Paper data-id="S-11.E-03" data-f="F-02" sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>氏名</TableCell>
                <TableCell>メールアドレス</TableCell>
                <TableCell>会議での呼ばれ方</TableCell>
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
                  <TableCell data-id="S-11.E-09" data-f="F-17">
                    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                      <span>{u.callNames.length ? u.callNames.join('、') : '—'}</span>
                      <Tooltip title="呼ばれ方を変更">
                        <IconButton data-id="S-11.E-15" data-f="F-17" size="small" aria-label="呼ばれ方を変更" onClick={() => openCall(u)}>
                          <EditOutlined fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5}>
                      <Chip data-id="S-11.E-05" data-f="F-17" size="small" label="PM" color={u.isPm ? 'primary' : 'default'} variant={u.isPm ? 'filled' : 'outlined'} disabled={role.isPending} onClick={() => toggleRole(u, 'pm')} />
                      <Chip data-id="S-11.E-06" data-f="F-17" size="small" label="システム管理者" color={u.isAdmin ? 'primary' : 'default'} variant={u.isAdmin ? 'filled' : 'outlined'} disabled={role.isPending} onClick={() => toggleRole(u, 'admin')} />
                    </Stack>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{status(u)}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1}>
                      <Button data-id="S-11.E-07" data-f="F-17" size="small" variant="outlined" color={u.isActive ? 'error' : 'primary'} disabled={active.isPending} onClick={() => toggle(u)}>
                        {u.isActive ? '無効にする' : '有効に戻す'}
                      </Button>
                      <Button data-id="S-11.E-08" data-f="F-23" size="small" startIcon={<LockOutlined />} disabled={!u.isActive || reissue.isPending} onClick={() => reissueFor(u)}>
                        仮パスワードを再発行
                      </Button>
                    </Stack>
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

      <Dialog open={adding} onClose={() => setAdding(false)} fullWidth maxWidth="xs" data-id="S-11.E-10">
        <DialogTitle>利用者を追加</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField data-id="S-11.E-11" label="氏名" value={name} onChange={(e) => setName(e.target.value)} required />
            <TextField data-id="S-11.E-12" label="メールアドレス" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <TextField data-id="S-11.E-14" data-f="F-17" label="会議での呼ばれ方（任意）" value={callNames} onChange={(e) => setCallNames(e.target.value)} helperText={callHelp} />
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              追加すると仮パスワードを一度だけ表示します。本人は初回ログインでパスワードを変更します。
            </Typography>
            {(blank || add.error) && <Alert severity="error">{blank ? emptyNameOrEmail : addError(add.error)}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAdding(false)}>やめる</Button>
          <Button data-id="S-11.E-13" data-f="F-17" variant="contained" disabled={add.isPending} onClick={submitAdd}>
            追加する
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!editingCall} onClose={() => setEditingCall(null)} fullWidth maxWidth="xs" data-id="S-11.E-30">
        <DialogTitle>{editingCall?.name} さんの会議での呼ばれ方</DialogTitle>
        <DialogContent>
          <TextField data-id="S-11.E-31" label="会議での呼ばれ方" value={editCall} onChange={(e) => setEditCall(e.target.value)} helperText={callHelp} fullWidth sx={{ mt: 1 }} />
          {saveCall.error && !(saveCall.error instanceof ApiError && saveCall.error.code === 'E-NOT-FOUND') && (
            <Alert severity="error" sx={{ mt: 1 }}>
              {stateErrorMessage}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditingCall(null)}>やめる</Button>
          <Button data-id="S-11.E-32" data-f="F-17" variant="contained" disabled={saveCall.isPending} onClick={submitCall}>
            保存する
          </Button>
        </DialogActions>
      </Dialog>

      {/* E-20: shown once; the temporary password is in no list or log (R-23-2) */}
      <Dialog open={!!issued} onClose={() => setIssued(null)} data-id="S-11.E-20">
        <DialogTitle>仮パスワードを発行しました</DialogTitle>
        <DialogContent>
          <DialogContentText>{issued?.name} さんの仮パスワードです。この画面を閉じると二度と表示されません。本人へ個別に伝えてください。</DialogContentText>
          <Box data-id="S-11.E-21" sx={{ mt: 2, p: 1.5, fontFamily: 'monospace', fontSize: '1.2rem', bgcolor: 'background.default', borderRadius: 1, textAlign: 'center' }}>
            {issued?.password}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setIssued(null)}>
            伝えたので閉じる
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export function AdminMeetingsPage() {
  const me = useMe();
  const meetings = useAdminListMeetings({ query: { enabled: isAdmin(me), retry: false } });
  const [editing, setEditing] = useState<AdminMeeting | null>(null);
  const [saved, setSaved] = useState(false);
  // 05 §0.6: API-09 answered E-FORBIDDEN → the page's 権限なし state
  const [denied, setDenied] = useState<unknown>(null);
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
        error={isAdmin(me) ? (denied ?? meetings.error) : forbidden}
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
              onForbidden={(error) => {
                setEditing(null);
                setDenied(error);
              }}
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
        onError: (e) => {
          if (isForbidden(e)) setAsking(false);
        },
      },
    );

  return (
    <>
      <PageHeader screen="S-13" title="AI 抽出" />
      {/* 05 §0.6: API-16 answered E-FORBIDDEN → 権限なし; any other failure E-STATE-ERROR */}
      <StateFrame screen="S-13" loading={isAdmin(me) && setting.isLoading} error={isAdmin(me) ? ((isForbidden(save.error) ? save.error : null) ?? setting.error) : forbidden} empty={null}>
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
