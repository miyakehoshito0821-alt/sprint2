// 07 TC-C-06: every error code 05 §0.6 gives the screens × every screen 05 §0.6「画面での扱い」names,
// one row each, against 03's wording or the screen the user is moved to. The 19 codes are §0.6's 20
// less E-UNAVAILABLE, which no screen calls. Where §0.6 says 各画面 (E-VALIDATION, E-FORBIDDEN,
// E-INTERNAL) the rows are every screen that handles the code. Each row renders the real screen on
// MSW (one world for all of them), makes the one API answer the code and checks what 03 says is
// shown. The screen-by-screen tests stay as they are. People and meetings are the fictional SEED-BASE.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import type { AdminUser, Item, Me, Meeting, MyTodo, SessionDetail, SessionSummary, UserRef } from '../../src/api/generated/model';
import { MeetingPage } from '../../src/pages/MeetingPage';
import { MyTodosPage } from '../../src/pages/MyTodosPage';
import { SessionDetailPage } from '../../src/pages/SessionDetailPage';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';

type User = ReturnType<typeof userEvent.setup>;
type Router = ReturnType<typeof renderApp>;

// 03: E-STATE-ERROR and the 権限なし state
const STATE_ERROR = '読み込めませんでした。通信状態を確かめて、もう一度お試しください。';
const FORBIDDEN = '表示できません';
// Queries that keep TanStack Query's three retries show their error after about 7 seconds.
const READ_WAIT = { timeout: 10_000 };
const ROW_MS = 20_000;

const id = (n: number) => `0193a000-0000-7000-8000-00000000000${n}`;
const tanaka: Me = { ...kenta, id: id(1), name: '田中 大輔', email: 'tanaka@example.com', isPm: true };
const ito: Me = { ...kenta, id: id(6), name: '伊藤 翔', email: 'ito@example.com', isAdmin: true };
const ref = (me: Me): UserRef => ({ id: me.id, name: me.name, isActive: true });
const megumi: UserRef = { id: id(3), name: '佐藤 めぐみ', isActive: true };
const m3: Meeting = { id: '0193b000-0000-7000-8000-000000000003', name: '通知告知打ち合わせ', endedAt: null, participants: [megumi, ref(kenta), ref(tanaka)] };
const A = '5f0c0000-0000-4000-8000-00000000000a'; // confirmed
const D = '5f0c0000-0000-4000-8000-00000000000d'; // draft

const item = (patch: Partial<Item> = {}): Item => ({
  id: '0193d000-0000-7000-8000-000000000001',
  meetingId: m3.id,
  sessionId: A,
  originHeldOn: '2026-10-13',
  kind: 'todo',
  content: '見積もり',
  assignee: ref(kenta),
  dueOn: null,
  progress: 'todo',
  resolved: null,
  isOverdue: false,
  carryoverCount: 0,
  position: 0,
  updatedBy: megumi,
  updatedAt: '2026-10-13T05:00:00Z',
  ...patch,
});
const todo: MyTodo = { ...item(), meetingName: m3.name };
const session = (sessionId: string): SessionDetail => ({
  id: sessionId,
  meetingId: m3.id,
  heldOn: '2026-10-20',
  status: sessionId === D ? 'draft' : 'confirmed',
  participants: m3.participants,
  confirmedBy: sessionId === D ? null : ref(tanaka),
  confirmedAt: sessionId === D ? null : '2026-10-20T05:00:00Z',
  rawText: '田中: 今日の議題は…',
  candidates: [],
});
const draftRow: SessionSummary = { id: D, heldOn: '2026-10-20', status: 'draft', createdBy: ref(kenta), confirmedBy: null, confirmedAt: null } as SessionSummary;
const adminUser = (me: Me): AdminUser => ({ id: me.id, name: me.name, email: me.email, isPm: me.isPm, isAdmin: me.isAdmin, isActive: true, mustChangePassword: false, callNames: [] });
const summary = { id: m3.id, name: m3.name, endedAt: null, participantCount: 3, openTodoCount: 1, overdueTodoCount: 0, unresolvedOpenCount: 0 };

/** Every read the screens make answers as SEED-BASE would; the writes succeed. `calls` counts
 *  the reads, for the rows where 05 says the list is read again. */
function world(me: Me) {
  const calls: Record<string, number> = {};
  const count = (key: string) => (calls[key] = (calls[key] ?? 0) + 1);
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json({ user: me })),
    http.get('*/api/v1/users', () => HttpResponse.json({ users: [ref(ito), megumi, ref(kenta), ref(tanaka)] })),
    http.get('*/api/v1/meetings', () => HttpResponse.json({ meetings: [summary] })),
    http.get(`*/api/v1/meetings/${m3.id}`, () => HttpResponse.json({ meeting: m3 })),
    http.get(`*/api/v1/meetings/${m3.id}/sessions`, () => {
      count('sessions');
      return HttpResponse.json({ sessions: [draftRow] });
    }),
    http.get(`*/api/v1/meetings/${m3.id}/items`, () => HttpResponse.json({ todos: [item()], opens: [], today: '2026-10-19', latestConfirmedSession: null })),
    http.get('*/api/v1/sessions/:sessionId', ({ params }) => HttpResponse.json({ session: session(String(params.sessionId)) })),
    http.get('*/api/v1/sessions/:sessionId/items', () => HttpResponse.json({ items: [item({ kind: 'decision', assignee: null, progress: null, content: '決定' })] })),
    http.get('*/api/v1/sessions/:sessionId/excluded-candidates', () => HttpResponse.json({ excluded: [] })),
    http.get('*/api/v1/me/todos', () => HttpResponse.json({ todos: [todo], today: '2026-10-19' })),
    http.get('*/api/v1/search', () => HttpResponse.json({ results: [], truncated: false })),
    http.get('*/api/v1/admin/users', () => {
      count('adminUsers');
      return HttpResponse.json({ users: [adminUser(ito), adminUser(kenta), adminUser(tanaka)] });
    }),
    http.get('*/api/v1/admin/meetings', () => HttpResponse.json({ meetings: [{ ...m3, isParticipant: false }] })),
    http.get('*/api/v1/settings/ai-extraction', () => HttpResponse.json({ enabled: true, updatedBy: null, updatedAt: '2026-10-19T01:00:00Z' })),
  );
  return calls;
}

async function fill(user: User, field: HTMLElement, text: string) {
  await user.click(field);
  await user.paste(text);
}

// --- the actions that make each screen call the API in the row ---

const login = async (u: User) => {
  await u.type(screen.getByLabelText(/メールアドレス/), 'sato.kenta@example.com');
  await u.type(screen.getByLabelText('パスワード', { exact: false }), 'test-only-password');
  await u.click(screen.getByRole('button', { name: 'ログイン' }));
};
const changePassword = async (u: User) => {
  await u.type(await screen.findByLabelText(/現在のパスワード/), 'test-only-password');
  await u.type(screen.getByLabelText(/新しいパスワード/), 'test-only-new-password');
  await u.click(screen.getByRole('button', { name: '変更する' }));
};
const createMeeting = async (u: User) => {
  await u.click(await screen.findByRole('button', { name: '新しい会議' }));
  await u.type(screen.getByLabelText(/会議の名前/), '定例');
  await u.click(screen.getByRole('button', { name: '作成する' }));
};
const saveParticipants = async (u: User) => {
  await u.click(await screen.findByLabelText('伊藤 翔'));
  await u.click(screen.getByRole('button', { name: '参加者を保存する' }));
};
const removeParticipant = async (u: User) => {
  await u.click(await screen.findByLabelText('佐藤 健太'));
  await u.click(screen.getByRole('button', { name: '参加者を保存する' }));
};
const openS12Participants = async (u: User) => {
  const row = (await screen.findByText(m3.name)).closest('tr')!;
  await u.click(within(row).getByRole('button', { name: '参加者を設定' }));
  await screen.findByRole('dialog');
};
const importMinutes = async (u: User) => {
  fireEvent.change(await screen.findByLabelText(/開催日/), { target: { value: '2026-10-20' } });
  await u.click(screen.getByLabelText('原文'));
  await u.paste('田中: 今日の議題は…');
  await u.click(screen.getByRole('button', { name: '取り込んで候補の確認へ' }));
};
const cards = () => [...document.querySelectorAll<HTMLElement>('[data-id="S-08.E-20"]')];
const addDecisionAndConfirm = async (u: User) => {
  await u.click(await screen.findByRole('button', { name: '決定事項の候補を追加' }));
  await fill(u, within(cards()[0]).getByLabelText(/内容/), '決定');
  await u.click(screen.getByRole('button', { name: '確定する' }));
};
const confirmWithTodo = async (u: User) => {
  await u.click(await screen.findByRole('button', { name: 'ToDoの候補を追加' }));
  await fill(u, within(cards()[0]).getByLabelText(/内容/), '見積もり');
  await u.click(within(cards()[0]).getByRole('combobox', { name: /担当者/ }));
  await u.click(await screen.findByRole('option', { name: '佐藤 健太' }));
  await u.click(screen.getByRole('button', { name: '決定事項の候補を追加' }));
  await fill(u, within(cards()[0]).getByLabelText(/内容/), '決定');
  await u.click(screen.getByRole('button', { name: '確定する' }));
};
const extract = async (u: User) => {
  await u.click(await screen.findByRole('button', { name: 'AI で抽出する' }));
};
const changeProgress = async (u: User) => {
  await u.click(await screen.findByRole('combobox', { name: '進捗' }));
  await u.click(await screen.findByRole('option', { name: '進行中' }));
};
const editTodo = async (u: User) => {
  await u.click(await screen.findByText('見積もり'));
  const dialog = await screen.findByRole('dialog');
  await u.clear(within(dialog).getByLabelText(/期限/));
  await u.type(within(dialog).getByLabelText(/期限/), '2026-10-30');
  await u.click(within(dialog).getByRole('button', { name: '保存する' }));
};
const userRow = (name: string) => screen.getByText(name).closest('tr')!;
const reissue = async (u: User) => {
  await screen.findByText('佐藤 健太');
  await u.click(within(userRow('佐藤 健太')).getByRole('button', { name: '仮パスワードを再発行' }));
};
const addUser = async (u: User) => {
  await u.click(await screen.findByRole('button', { name: '利用者を追加' }));
  const dialog = await screen.findByRole('dialog', { name: '利用者を追加' });
  await fill(u, within(dialog).getByRole('textbox', { name: '氏名' }), '小林 優');
  await fill(u, within(dialog).getByRole('textbox', { name: 'メールアドレス' }), 'kobayashi@example.com');
  await u.click(within(dialog).getByRole('button', { name: '追加する' }));
};
const takeAdminRole = async (u: User) => {
  await screen.findByText('伊藤 翔');
  await u.click(within(userRow('伊藤 翔')).getByText('システム管理者'));
};
const switchOff = async (u: User) => {
  await screen.findByText('伊藤 翔');
  await u.click(within(userRow('伊藤 翔')).getByRole('button', { name: '無効にする' }));
};
const saveCallNames = async (u: User) => {
  await screen.findByText('佐藤 健太');
  await u.click(within(userRow('佐藤 健太')).getByRole('button', { name: '呼ばれ方を変更' }));
  const dialog = await screen.findByRole('dialog', { name: '佐藤 健太 さんの会議での呼ばれ方' });
  await u.click(within(dialog).getByRole('button', { name: '保存する' }));
};
const switchAi = async (u: User) => {
  await u.click(await screen.findByRole('switch', { name: 'AI 抽出は有効です' }));
};
const deleteDraft = async (u: User) => {
  await u.click(await screen.findByRole('button', { name: '下書きを削除' }));
};

// --- what 03 says is shown ---

const shows = (text: string, wait = {}) => async () => {
  expect(await screen.findByText(text, {}, wait)).toBeInTheDocument();
};
const showsIn = (dataId: string, text: string, wait = {}) => async () => {
  await waitFor(() => expect(document.querySelector(`[data-id="${dataId}"]`)?.textContent ?? '').toContain(text), wait);
};
const movesTo = (path: RegExp, wait = {}) => async (router: Router) => {
  await waitFor(() => expect(router.state.location.pathname).toMatch(path), wait);
};

interface Row {
  code: string;
  status: number;
  details?: object[];
  screen: string;
  me?: Me;
  path: string;
  screens?: { s03?: ReactElement; s05?: ReactElement; s09?: ReactElement };
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  url: string;
  act?: (u: User) => Promise<void>;
  then: (router: Router, calls: Record<string, number>) => Promise<void>;
}

const s03 = { s03: <MyTodosPage /> };
const s05 = { s05: <MeetingPage /> };
const s09 = { s09: <SessionDetailPage /> };
const settings = `/meetings/${m3.id}/settings`;
const newSession = `/meetings/${m3.id}/sessions/new`;
const review = `/meetings/${m3.id}/sessions/${D}/review`;
const detail = `/meetings/${m3.id}/sessions/${A}`;
const participants = `*/api/v1/meetings/${m3.id}/participants`;
const createUrl = `*/api/v1/meetings/${m3.id}/sessions`;
const confirmUrl = `*/api/v1/sessions/${D}/confirm`;
const extractUrl = `*/api/v1/meetings/${m3.id}/extractions`;
const openTodos = [
  { userId: kenta.id, name: '佐藤 健太', openTodoCount: 2 },
];
const OPEN_TODOS_TEXT = '佐藤 健太さんが担当する未完了の ToDo が 2 件あります。先に会議の参加者が担当を変更してください。';

const ROWS: Row[] = [
  // E-VALIDATION: 各画面のバリデーション表の文言を field と rule で選ぶ (03 of each screen)
  { code: 'E-VALIDATION', status: 400, details: [{ field: 'newPassword', rule: 'min_length' }], screen: 'S-02', path: '/password', method: 'put', url: '*/api/v1/me/password', act: changePassword, then: shows('パスワードは12文字以上にしてください。') },
  { code: 'E-VALIDATION', status: 400, details: [{ field: 'name', rule: 'required' }], screen: 'S-04', me: tanaka, path: '/meetings', method: 'post', url: '*/api/v1/meetings', act: createMeeting, then: shows('会議の名前を入力してください。') },
  { code: 'E-VALIDATION', status: 400, details: [{ field: 'participantIds', rule: 'inactive_user' }], screen: 'S-06', me: tanaka, path: settings, method: 'put', url: participants, act: saveParticipants, then: shows('無効の利用者は参加者に追加できません。') },
  { code: 'E-VALIDATION', status: 400, details: [{ field: 'heldOn', rule: 'required' }], screen: 'S-07', path: newSession, method: 'post', url: createUrl, act: importMinutes, then: showsIn('S-07.E-07', '開催日を入力してください。') },
  { code: 'E-VALIDATION', status: 400, details: [{ field: 'candidates[1].assigneeId', rule: 'not_participant', index: 1 }], screen: 'S-08', path: review, method: 'post', url: confirmUrl, act: confirmWithTodo, then: showsIn('S-08.E-40', '「見積もり」の担当者が決まっていません。') },
  { code: 'E-VALIDATION', status: 400, details: [{ field: 'name', rule: 'required' }], screen: 'S-11', me: ito, path: '/admin/users', method: 'post', url: '*/api/v1/admin/users', act: addUser, then: shows('氏名とメールアドレスを入力してください。') },
  { code: 'E-VALIDATION', status: 400, details: [{ field: 'participantIds', rule: 'inactive_user' }], screen: 'S-12', me: ito, path: '/admin/meetings', method: 'put', url: participants, act: async (u) => { await openS12Participants(u); await saveParticipants(u); }, then: shows('無効の利用者は参加者に追加できません。') },
  { code: 'E-VALIDATION', status: 400, details: [{ field: 'assigneeId', rule: 'not_participant' }], screen: 'S-14', path: '/todos', screens: s03, method: 'patch', url: '*/api/v1/items/:itemId', act: editTodo, then: showsIn('S-14.E-07', '担当者は有効な会議の参加者から選んでください。') },

  // E-UNAUTHORIZED: S-01 へ移す
  { code: 'E-UNAUTHORIZED', status: 401, screen: 'S-03', path: '/todos', screens: s03, method: 'get', url: '*/api/v1/me/todos', then: movesTo(/^\/login$/, READ_WAIT) },
  // E-LOGIN-FAILED, E-LOGIN-LOCKED: S-01.E-05
  { code: 'E-LOGIN-FAILED', status: 401, screen: 'S-01', path: '/login', method: 'post', url: '*/api/v1/auth/login', act: login, then: showsIn('S-01.E-05', 'メールアドレスまたはパスワードが正しくありません。') },
  { code: 'E-LOGIN-LOCKED', status: 429, screen: 'S-01', path: '/login', method: 'post', url: '*/api/v1/auth/login', act: login, then: showsIn('S-01.E-05', 'ログインに続けて失敗したため、15分間ログインできません。') },

  // E-FORBIDDEN: 各画面の「権限なし」（E-STATE-FORBIDDEN）。管理画面は「権限なし」
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-05', path: `/meetings/${m3.id}`, screens: s05, method: 'get', url: `*/api/v1/meetings/${m3.id}`, then: showsIn('S-05.E-STATE-FORBIDDEN', FORBIDDEN) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-06', me: tanaka, path: settings, method: 'get', url: `*/api/v1/meetings/${m3.id}`, then: showsIn('S-06.E-STATE-FORBIDDEN', FORBIDDEN, READ_WAIT) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-07', path: newSession, method: 'get', url: `*/api/v1/meetings/${m3.id}`, then: showsIn('S-07.E-STATE-FORBIDDEN', FORBIDDEN) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-08', path: review, method: 'get', url: '*/api/v1/sessions/:sessionId', then: showsIn('S-08.E-STATE-FORBIDDEN', FORBIDDEN, READ_WAIT) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-09', path: detail, screens: s09, method: 'get', url: '*/api/v1/sessions/:sessionId', then: showsIn('S-09.E-STATE-FORBIDDEN', FORBIDDEN) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-11', me: ito, path: '/admin/users', method: 'get', url: '*/api/v1/admin/users', then: showsIn('S-11.E-STATE-FORBIDDEN', FORBIDDEN, READ_WAIT) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-12', me: ito, path: '/admin/meetings', method: 'get', url: '*/api/v1/admin/meetings', then: showsIn('S-12.E-STATE-FORBIDDEN', FORBIDDEN, READ_WAIT) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-13', me: ito, path: '/admin/ai', method: 'put', url: '*/api/v1/settings/ai-extraction', act: switchAi, then: showsIn('S-13.E-STATE-FORBIDDEN', FORBIDDEN) },
  // ... and a write answered E-FORBIDDEN (the role taken away since the page opened)
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-06', me: tanaka, path: settings, method: 'put', url: participants, act: saveParticipants, then: showsIn('S-06.E-STATE-FORBIDDEN', FORBIDDEN) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-11', me: ito, path: '/admin/users', method: 'post', url: '*/api/v1/admin/users', act: addUser, then: showsIn('S-11.E-STATE-FORBIDDEN', FORBIDDEN) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-11', me: ito, path: '/admin/users', method: 'put', url: '*/api/v1/admin/users/:userId/active', act: switchOff, then: showsIn('S-11.E-STATE-FORBIDDEN', FORBIDDEN) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-11', me: ito, path: '/admin/users', method: 'put', url: '*/api/v1/admin/users/:userId/roles', act: takeAdminRole, then: showsIn('S-11.E-STATE-FORBIDDEN', FORBIDDEN) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-11', me: ito, path: '/admin/users', method: 'post', url: '*/api/v1/admin/users/:userId/temporary-password', act: reissue, then: showsIn('S-11.E-STATE-FORBIDDEN', FORBIDDEN) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-11', me: ito, path: '/admin/users', method: 'put', url: '*/api/v1/admin/users/:userId/call-names', act: saveCallNames, then: showsIn('S-11.E-STATE-FORBIDDEN', FORBIDDEN) },
  { code: 'E-FORBIDDEN', status: 403, screen: 'S-12', me: ito, path: '/admin/meetings', method: 'put', url: participants, act: async (u) => { await openS12Participants(u); await saveParticipants(u); }, then: showsIn('S-12.E-STATE-FORBIDDEN', FORBIDDEN) },

  // E-PASSWORD-CHANGE-REQUIRED: S-02 へ移す
  { code: 'E-PASSWORD-CHANGE-REQUIRED', status: 403, screen: 'S-03', path: '/todos', screens: s03, method: 'get', url: '*/api/v1/me/todos', then: movesTo(/^\/password$/, READ_WAIT) },
  // E-CSRF: E-STATE-ERROR
  { code: 'E-CSRF', status: 403, screen: 'S-03', path: '/todos', screens: s03, method: 'patch', url: '*/api/v1/items/:itemId', act: changeProgress, then: shows(STATE_ERROR) },
  // E-NOT-FOUND, E-USER-INACTIVE: S-11.E-02（E-STATE-ERROR の文言）と一覧の再読込
  ...(['E-NOT-FOUND', 'E-USER-INACTIVE'] as const).map((code): Row => ({
    code,
    status: code === 'E-NOT-FOUND' ? 404 : 409,
    screen: 'S-11',
    me: ito,
    path: '/admin/users',
    method: 'post',
    url: '*/api/v1/admin/users/:userId/temporary-password',
    act: reissue,
    then: async (_router, calls) => {
      await showsIn('S-11.E-02', STATE_ERROR)();
      await waitFor(() => expect(calls.adminUsers).toBeGreaterThanOrEqual(2));
    },
  })),
  // E-LAST-ADMIN: S-11.E-02 に、役割なら／無効化なら
  { code: 'E-LAST-ADMIN', status: 409, details: [{ field: 'isAdmin', rule: 'last_admin' }], screen: 'S-11', me: ito, path: '/admin/users', method: 'put', url: '*/api/v1/admin/users/:userId/roles', act: takeAdminRole, then: showsIn('S-11.E-02', '有効なシステム管理者が0名になるため、役割を外せません。') },
  { code: 'E-LAST-ADMIN', status: 409, details: [{ field: 'active', rule: 'last_admin' }], screen: 'S-11', me: ito, path: '/admin/users', method: 'put', url: '*/api/v1/admin/users/:userId/active', act: switchOff, then: showsIn('S-11.E-02', '有効なシステム管理者が0名になるため、無効にできません。') },
  // E-EMAIL-TAKEN: S-11.E-10 内の通知
  { code: 'E-EMAIL-TAKEN', status: 409, details: [{ field: 'email', rule: 'taken' }], screen: 'S-11', me: ito, path: '/admin/users', method: 'post', url: '*/api/v1/admin/users', act: addUser, then: showsIn('S-11.E-10', 'このメールアドレスは登録済みです。') },
  // E-ALREADY-CREATED: S-08 の再開（Scope 2）へ移す。エラーは出さない
  {
    code: 'E-ALREADY-CREATED', status: 409, details: [{ field: 'sessionId', rule: 'exists' }], screen: 'S-07', path: newSession, method: 'post', url: createUrl, act: importMinutes,
    then: async (router) => {
      await movesTo(/\/sessions\/[^/]+\/review$/)(router);
      expect(screen.queryByText(STATE_ERROR)).not.toBeInTheDocument();
    },
  },
  // E-SESSION-CONFIRMED: S-08: S-09 へ移す。S-05: 一覧を再読込する
  { code: 'E-SESSION-CONFIRMED', status: 409, screen: 'S-08', path: review, method: 'post', url: confirmUrl, act: addDecisionAndConfirm, then: movesTo(new RegExp(`/sessions/${D}$`)) },
  {
    code: 'E-SESSION-CONFIRMED', status: 409, screen: 'S-05', path: `/meetings/${m3.id}?tab=sessions`, screens: s05, method: 'delete', url: `*/api/v1/sessions/${D}`, act: deleteDraft,
    then: async (_router, calls) => {
      await waitFor(() => expect(calls.sessions).toBeGreaterThanOrEqual(2));
      expect(screen.queryByText(STATE_ERROR)).not.toBeInTheDocument();
    },
  },
  // E-MEETING-ENDED: S-07.E-07／S-08.E-40
  { code: 'E-MEETING-ENDED', status: 409, screen: 'S-07', path: newSession, method: 'post', url: createUrl, act: importMinutes, then: showsIn('S-07.E-07', '終了した会議には開催回を作れません。') },
  { code: 'E-MEETING-ENDED', status: 409, screen: 'S-08', path: review, method: 'post', url: confirmUrl, act: addDecisionAndConfirm, then: showsIn('S-08.E-40', '終了した会議には開催回を作れません。') },
  // E-PARTICIPANT-HAS-OPEN-TODOS: S-06／S-12 の E-PARTICIPANTS-ERROR に人ごと
  { code: 'E-PARTICIPANT-HAS-OPEN-TODOS', status: 409, details: openTodos, screen: 'S-06', me: tanaka, path: settings, method: 'put', url: participants, act: removeParticipant, then: shows(OPEN_TODOS_TEXT) },
  { code: 'E-PARTICIPANT-HAS-OPEN-TODOS', status: 409, details: openTodos, screen: 'S-12', me: ito, path: '/admin/meetings', method: 'put', url: participants, act: async (u) => { await openS12Participants(u); await removeParticipant(u); }, then: shows(OPEN_TODOS_TEXT) },
  // E-AI-DISABLED, E-AI-FAILED, E-AI-TIMEOUT: S-08.E-09
  { code: 'E-AI-DISABLED', status: 409, screen: 'S-08', path: review, method: 'post', url: extractUrl, act: extract, then: showsIn('S-08.E-09', 'AI 抽出は無効です。候補を手で追加してください。') },
  { code: 'E-AI-FAILED', status: 502, screen: 'S-08', path: review, method: 'post', url: extractUrl, act: extract, then: showsIn('S-08.E-09', 'AI 抽出に失敗しました。もう一度試すか、候補を手で追加して進められます。') },
  { code: 'E-AI-TIMEOUT', status: 504, screen: 'S-08', path: review, method: 'post', url: extractUrl, act: extract, then: showsIn('S-08.E-09', 'AI 抽出が120秒以内に終わりませんでした（時間切れ）。候補を手で追加して進められます。') },

  // E-INTERNAL: 各画面の E-STATE-ERROR（読み込み）
  { code: 'E-INTERNAL', status: 500, screen: 'S-03', path: '/todos', screens: s03, method: 'get', url: '*/api/v1/me/todos', then: showsIn('S-03.E-STATE-ERROR', STATE_ERROR, READ_WAIT) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-04', path: '/meetings', method: 'get', url: '*/api/v1/meetings', then: showsIn('S-04.E-STATE-ERROR', STATE_ERROR, READ_WAIT) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-05', path: `/meetings/${m3.id}`, screens: s05, method: 'get', url: `*/api/v1/meetings/${m3.id}/items`, then: showsIn('S-05.E-STATE-ERROR', STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-06', me: tanaka, path: settings, method: 'get', url: `*/api/v1/meetings/${m3.id}`, then: showsIn('S-06.E-STATE-ERROR', STATE_ERROR, READ_WAIT) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-07', path: newSession, method: 'get', url: `*/api/v1/meetings/${m3.id}`, then: showsIn('S-07.E-STATE-ERROR', STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-08', path: review, method: 'get', url: '*/api/v1/sessions/:sessionId', then: showsIn('S-08.E-STATE-ERROR', STATE_ERROR, READ_WAIT) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-09', path: detail, screens: s09, method: 'get', url: '*/api/v1/sessions/:sessionId', then: showsIn('S-09.E-STATE-ERROR', STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-10', path: '/search', method: 'get', url: '*/api/v1/search', then: showsIn('S-10.E-STATE-ERROR', STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-11', me: ito, path: '/admin/users', method: 'get', url: '*/api/v1/admin/users', then: showsIn('S-11.E-STATE-ERROR', STATE_ERROR, READ_WAIT) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-12', me: ito, path: '/admin/meetings', method: 'get', url: '*/api/v1/admin/meetings', then: showsIn('S-12.E-STATE-ERROR', STATE_ERROR, READ_WAIT) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-13', me: ito, path: '/admin/ai', method: 'get', url: '*/api/v1/settings/ai-extraction', then: showsIn('S-13.E-STATE-ERROR', STATE_ERROR, READ_WAIT) },
  // E-INTERNAL: 入力中の画面ではその画面のエラー通知
  { code: 'E-INTERNAL', status: 500, screen: 'S-01', path: '/login', method: 'post', url: '*/api/v1/auth/login', act: login, then: showsIn('S-01.E-05', STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-02', path: '/password', method: 'put', url: '*/api/v1/me/password', act: changePassword, then: shows(STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-04', me: tanaka, path: '/meetings', method: 'post', url: '*/api/v1/meetings', act: createMeeting, then: showsIn('S-04.E-08', STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-06', me: tanaka, path: settings, method: 'put', url: participants, act: saveParticipants, then: shows(STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-07', path: newSession, method: 'post', url: createUrl, act: importMinutes, then: showsIn('S-07.E-07', STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-08', path: review, method: 'post', url: confirmUrl, act: addDecisionAndConfirm, then: showsIn('S-08.E-40', STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-11', me: ito, path: '/admin/users', method: 'put', url: '*/api/v1/admin/users/:userId/call-names', act: saveCallNames, then: shows(STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-13', me: ito, path: '/admin/ai', method: 'put', url: '*/api/v1/settings/ai-extraction', act: switchAi, then: shows(STATE_ERROR) },
  { code: 'E-INTERNAL', status: 500, screen: 'S-14', path: '/todos', screens: s03, method: 'patch', url: '*/api/v1/items/:itemId', act: editTodo, then: showsIn('S-14.E-07', STATE_ERROR) },
];

describe('TC-C-06', () => {
  it('covers the 19 codes the screens handle (05 §0.6 less E-UNAVAILABLE)', () => {
    expect(new Set(ROWS.map((r) => r.code))).toEqual(
      new Set([
        'E-VALIDATION', 'E-UNAUTHORIZED', 'E-LOGIN-FAILED', 'E-FORBIDDEN', 'E-PASSWORD-CHANGE-REQUIRED', 'E-CSRF',
        'E-NOT-FOUND', 'E-ALREADY-CREATED', 'E-SESSION-CONFIRMED', 'E-MEETING-ENDED', 'E-PARTICIPANT-HAS-OPEN-TODOS',
        'E-LAST-ADMIN', 'E-EMAIL-TAKEN', 'E-USER-INACTIVE', 'E-AI-DISABLED', 'E-LOGIN-LOCKED', 'E-INTERNAL',
        'E-AI-FAILED', 'E-AI-TIMEOUT',
      ]),
    );
  });

  it.each(ROWS.map((r) => [`${r.code} on ${r.screen} (${r.method.toUpperCase()} ${r.url.replace('*/api/v1', '')})`, r] as const))(
    '%s',
    async (_name, row) => {
      const calls = world(row.me ?? kenta);
      server.use(http[row.method](row.url, () => apiError(row.status, row.code, row.details ?? [])));
      const router = renderApp(row.path, row.screens);
      const user = userEvent.setup();

      if (row.act) await row.act(user);

      await row.then(router, calls);
    },
    ROW_MS,
  );
});
