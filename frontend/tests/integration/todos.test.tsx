// S-03 自分の ToDo, S-05's 確認 and タスク状況 tabs, S-09's ToDo list and S-14 on the generated
// client (07 FE rows of TC-12-01・03・05・06, TC-13-04, TC-14-03・04, TC-15-02・06, TC-16-01,
// TC-25-01・02, and F-26's badge and E-13).
// The API is MSW; people and meetings are SEED-BASE; today is 2026-10-19.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import type { Item, ItemUpdate, Meeting, MeetingItemsResponse, MyTodo, UserRef } from '../../src/api/generated/model';
import { MeetingPage } from '../../src/pages/MeetingPage';
import { MyTodosPage } from '../../src/pages/MyTodosPage';
import { SessionDetailPage } from '../../src/pages/SessionDetailPage';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';


const id = (n: number) => `0193a000-0000-7000-8000-00000000000${n}`;
const kentaRef: UserRef = { id: kenta.id, name: kenta.name, isActive: true };
const megumi: UserRef = { id: id(3), name: '佐藤 めぐみ', isActive: true };
const misaki: UserRef = { id: id(7), name: '中村 美咲', isActive: false };
const m1: Meeting = { id: '0193b000-0000-7000-8000-000000000001', name: 'プロダクト定例', endedAt: null, participants: [megumi, kentaRef, misaki] };
const A = '5f0c0000-0000-4000-8000-00000000000a';

const item = (n: number, patch: Partial<Item>): Item => ({
  id: `0193d000-0000-7000-8000-00000000000${n}`,
  meetingId: m1.id,
  sessionId: A,
  originHeldOn: '2026-10-06',
  kind: 'todo',
  content: '',
  assignee: kentaRef,
  dueOn: null,
  progress: 'todo',
  resolved: null,
  isOverdue: false,
  carryoverCount: 0,
  position: n,
  updatedBy: megumi,
  updatedAt: '2026-10-06T05:00:00Z',
  ...patch,
});

/** Records the API-25 calls; each answers 200 with the item. */
function patches() {
  const sent: { itemId: string; body: ItemUpdate }[] = [];
  server.use(
    http.patch('*/api/v1/items/:itemId', async ({ params, request }) => {
      const body = (await request.json()) as ItemUpdate;
      sent.push({ itemId: String(params.itemId), body });
      return HttpResponse.json({ item: item(0, { id: String(params.itemId) }) });
    }),
  );
  return sent;
}

function givenMe() {
  server.use(http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })));
}

describe('S-03', () => {
  const overdue: MyTodo = { ...item(1, { content: '見積もり', dueOn: '2026-10-18', isOverdue: true }), meetingName: 'プロダクト定例' };
  const today: MyTodo = { ...item(2, { content: '告知文', dueOn: '2026-10-19' }), meetingName: '通知告知打ち合わせ' };

  function given(todos: MyTodo[][]) {
    givenMe();
    let call = 0;
    server.use(
      http.get('*/api/v1/me/todos', () => HttpResponse.json({ todos: todos[Math.min(call++, todos.length - 1)], today: '2026-10-19' })),
      http.get(`*/api/v1/meetings/${m1.id}`, () => HttpResponse.json({ meeting: m1 })),
    );
  }

  it('shows 持ち越し n 回 on a carried-over ToDo only (F-26, 03 E-TASK-CARRYOVER)', async () => {
    given([[{ ...overdue, carryoverCount: 1 }, today]]);
    renderApp('/todos', { s03: <MyTodosPage /> });

    await screen.findByText('見積もり');
    const rows = [...document.querySelectorAll<HTMLElement>('[data-id="S-03.E-TASK-ROW"]')];
    expect(rows[0].querySelector('[data-id="S-03.E-TASK-CARRYOVER"]')?.textContent).toBe('持ち越し 1 回');
    expect(rows[1].querySelector('[data-id="S-03.E-TASK-CARRYOVER"]')).toBeNull();
  });

  it('lists my open ToDo items with the meeting and counts the overdue ones (TC-13-04 FE)', async () => {
    given([[overdue, today]]);
    renderApp('/todos', { s03: <MyTodosPage /> });

    await screen.findByText('見積もり');
    expect(document.querySelector('[data-id="S-03.E-01"]')?.textContent).toBe('未完了 2 件期限切れ 1 件');
    const rows = [...document.querySelectorAll<HTMLElement>('[data-id="S-03.E-TASK-ROW"]')];
    expect(within(rows[0]).getByText('期限切れ')).toBeInTheDocument();
    expect(within(rows[1]).queryByText('期限切れ')).not.toBeInTheDocument();
    expect(within(rows[1]).getByText('通知告知打ち合わせ')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '担当者' })).not.toBeInTheDocument();
  });

  it('changes the progress in place; a done ToDo leaves on reload (TC-12-01 FE)', async () => {
    given([[overdue, today], [today]]);
    const sent = patches();
    renderApp('/todos', { s03: <MyTodosPage /> });
    const user = userEvent.setup();
    const row = (await screen.findByText('見積もり')).closest('tr')!;

    await user.click(within(row).getByRole('combobox', { name: '進捗' }));
    await user.click(await screen.findByRole('option', { name: '完了' }));

    expect(await screen.findByText('進捗を更新しました。')).toBeInTheDocument();
    expect(sent).toEqual([{ itemId: overdue.id, body: { progress: 'done' } }]);
    await waitFor(() => expect(screen.queryByText('見積もり')).not.toBeInTheDocument());
  });

  it('shows the error wording above the list when the progress is not saved', async () => {
    given([[today]]);
    server.use(http.patch('*/api/v1/items/:itemId', () => apiError(500, 'E-INTERNAL')));
    renderApp('/todos', { s03: <MyTodosPage /> });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('combobox', { name: '進捗' }));
    await user.click(await screen.findByRole('option', { name: '進行中' }));

    expect(await screen.findByText('読み込めませんでした。通信状態を確かめて、もう一度お試しください。')).toBeInTheDocument();
  });

  it('says when there is nothing to do', async () => {
    given([[]]);
    renderApp('/todos', { s03: <MyTodosPage /> });

    expect(await screen.findByText('未完了の ToDo はありません')).toBeInTheDocument();
  });
});

describe('S-14', () => {
  function openDialogOn(todo: MyTodo) {
    givenMe();
    server.use(
      http.get('*/api/v1/me/todos', () => HttpResponse.json({ todos: [todo], today: '2026-10-19' })),
      http.get(`*/api/v1/meetings/${m1.id}`, () => HttpResponse.json({ meeting: m1 })),
    );
    renderApp('/todos', { s03: <MyTodosPage /> });
  }

  it('asks for a new assignee when the current one is inactive, offering only active participants (TC-12-05 FE, TC-12-03 FE)', async () => {
    openDialogOn({ ...item(1, { content: '見積もり', assignee: misaki }), meetingName: 'プロダクト定例' });
    const sent = patches();
    const user = userEvent.setup();

    await user.click(await screen.findByText('見積もり'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('担当者（中村 美咲（無効））は無効になっています。会議の参加者から担当者を選び直してください。')).toBeInTheDocument();
    expect(within(dialog).getByText('担当者は空にできません。')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '保存する' })).toBeDisabled();

    await user.click(within(dialog).getByRole('combobox', { name: /担当者/ }));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['佐藤 めぐみ', '佐藤 健太']);
    await user.click(screen.getByRole('option', { name: '佐藤 めぐみ' }));
    await user.click(within(dialog).getByRole('button', { name: '保存する' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sent).toEqual([{ itemId: item(1, {}).id, body: { assigneeId: megumi.id } }]);
  });

  it('sends only what changed, and shows the last update (S-14.E-06)', async () => {
    openDialogOn({ ...item(1, { content: '見積もり', dueOn: '2026-10-30' }), meetingName: 'プロダクト定例' });
    const sent = patches();
    const user = userEvent.setup();

    await user.click(await screen.findByText('見積もり'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('[data-id="S-14.E-06"]')?.textContent).toBe('最終更新: 佐藤 めぐみ・2026-10-06 14:00');
    await user.clear(within(dialog).getByLabelText(/期限/));
    await user.click(within(dialog).getByRole('button', { name: '保存する' }));

    await waitFor(() => expect(sent).toEqual([{ itemId: item(1, {}).id, body: { dueOn: null } }]));
  });

  it('edits the content and cannot save it blank (TC-20-01・03 FE, S-14.E-02)', async () => {
    openDialogOn({ ...item(1, { content: '見積もり' }), meetingName: 'プロダクト定例' });
    const sent = patches();
    const user = userEvent.setup();

    await user.click(await screen.findByText('見積もり'));
    const dialog = await screen.findByRole('dialog');
    const content = within(dialog).getByRole('textbox', { name: '内容' });
    await user.clear(content);
    expect(within(dialog).getByText('内容は空にできません。')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '保存する' })).toBeDisabled();
    await user.type(content, '見積もりを出す');
    await user.click(within(dialog).getByRole('button', { name: '保存する' }));

    await waitFor(() => expect(sent).toEqual([{ itemId: item(1, {}).id, body: { content: '見積もりを出す' } }]));
  });

  it.each([
    ['not_participant', '担当者は有効な会議の参加者から選んでください。'], // TC-12-06 FE
    ['inactive_user', '担当者は有効な会議の参加者から選んでください。'],
  ])('shows E-07 for assigneeId %s', async (rule, text) => {
    openDialogOn({ ...item(1, { content: '見積もり' }), meetingName: 'プロダクト定例' });
    server.use(http.patch('*/api/v1/items/:itemId', () => apiError(400, 'E-VALIDATION', [{ field: 'assigneeId', rule }])));
    const user = userEvent.setup();

    await user.click(await screen.findByText('見積もり'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: /担当者/ }));
    await user.click(await screen.findByRole('option', { name: '佐藤 めぐみ' }));
    await user.click(within(dialog).getByRole('button', { name: '保存する' }));

    expect(await within(dialog).findByText(text)).toBeInTheDocument();
  });
});

describe('S-05 確認・タスク状況', () => {
  const x = item(1, { content: 'X（10-06 の回から）', dueOn: '2026-10-18', isOverdue: true, carryoverCount: 2 });
  const y = item(2, { content: '済んだ ToDo', progress: 'done', originHeldOn: '2026-10-13' });
  const z = item(3, { content: 'Z', assignee: misaki, originHeldOn: '2026-10-13' });
  const open = item(4, { kind: 'open', content: '通知の文面', assignee: null, progress: null, resolved: false, originHeldOn: '2026-10-13' });
  const closed = item(5, { kind: 'open', content: '解決済みの未決', assignee: null, progress: null, resolved: true });
  const base: MeetingItemsResponse = { todos: [x, z, y], opens: [closed, open], latestConfirmedSession: { id: A, heldOn: '2026-10-13' }, today: '2026-10-19' };

  function given(responses: MeetingItemsResponse[] = [base]) {
    givenMe();
    let call = 0;
    server.use(
      http.get(`*/api/v1/meetings/${m1.id}`, () => HttpResponse.json({ meeting: m1 })),
      http.get(`*/api/v1/meetings/${m1.id}/items`, () => HttpResponse.json(responses[Math.min(call++, responses.length - 1)])),
    );
  }

  it('lists only open ToDo items and unresolved open items, with their origin and carry-over (TC-15-02, TC-15-06 FE, F-26)', async () => {
    given();
    renderApp(`/meetings/${m1.id}`, { s05: <MeetingPage /> });

    await screen.findByText('X（10-06 の回から）');
    const figures = document.querySelector('[data-id="S-05.E-10"]')!;
    expect(figures.textContent).toBe('2未完了の ToDo1うち期限切れ1うち持ち越し中1未解決の未決事項前回: 10/13（火） の開催回まで');
    expect(screen.queryByText('済んだ ToDo')).not.toBeInTheDocument();
    expect(screen.queryByText('解決済みの未決')).not.toBeInTheDocument();
    expect(screen.getAllByText('10/6（火） の開催回から')[0]).toBeInTheDocument();
    expect(screen.getByText('中村 美咲（無効）')).toBeInTheDocument();
    // E-TASK-CARRYOVER only from 1 up: X has it, Z (0) does not
    const badges = [...document.querySelectorAll('[data-id="S-05.TAB-REVIEW.E-TASK-CARRYOVER"]')].map((b) => b.textContent);
    expect(badges).toEqual(['持ち越し 2 回']);
    const opens = document.querySelector<HTMLElement>('[data-id="S-05.E-17"]')!;
    expect(within(opens).getByText('10/13（火） の開催回から')).toBeInTheDocument();
  });

  it('marks an open item resolved; it leaves the list (TC-16-01 FE)', async () => {
    given([base, { ...base, opens: [closed, { ...open, resolved: true }] }]);
    const sent = patches();
    renderApp(`/meetings/${m1.id}`, { s05: <MeetingPage /> });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: '解決済みにする' }));

    expect(await screen.findByText('保存しました。')).toBeInTheDocument();
    expect(sent).toEqual([{ itemId: open.id, body: { resolved: true } }]);
    await waitFor(() => expect(screen.queryByText('通知の文面')).not.toBeInTheDocument());
    expect(document.querySelector('[data-id="S-05.E-14"]')?.textContent).toBe('0未解決の未決事項');
  });

  it('says there is nothing to review', async () => {
    given([{ ...base, todos: [y], opens: [closed] }]);
    renderApp(`/meetings/${m1.id}`, { s05: <MeetingPage /> });

    expect(await screen.findByText('次の会議で確認することはありません')).toBeInTheDocument();
  });

  const statusRows = () => [...document.querySelectorAll<HTMLElement>('[data-id="S-05.TAB-STATUS.E-TASK-ROW"]')].map((r) => r.querySelector('div')?.textContent);

  it('shows every ToDo in タスク状況, done included, before any filter (TC-14-03, TC-14-04 FE)', async () => {
    given();
    renderApp(`/meetings/${m1.id}?tab=status`, { s05: <MeetingPage /> });

    await screen.findByText('済んだ ToDo');
    const rows = [...document.querySelectorAll<HTMLElement>('[data-id="S-05.TAB-STATUS.E-TASK-ROW"]')];
    expect(statusRows()).toEqual(['X（10-06 の回から）', 'Z', '済んだ ToDo']);
    expect(within(rows[0]).getByText('期限切れ')).toBeInTheDocument();
    // E-20 with its two filters, nothing chosen yet (as in the mock, 「すべて」 is the empty choice)
    const filters = document.querySelector<HTMLElement>('[data-id="S-05.E-20"]')!;
    expect(within(filters).getByRole('combobox', { name: '担当者' })).toBeInTheDocument();
    expect(within(filters).getByRole('combobox', { name: '進捗' })).toBeInTheDocument();
  });

  it('narrows タスク状況 to one assignee (TC-25-01, R-25-1), the inactive one marked', async () => {
    given();
    renderApp(`/meetings/${m1.id}?tab=status`, { s05: <MeetingPage /> });
    const user = userEvent.setup();
    await screen.findByText('済んだ ToDo');

    await user.click(screen.getByRole('combobox', { name: '担当者' }));
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(options).toEqual(['すべて', ...m1.participants.map((u) => (u.isActive ? u.name : `${u.name}（無効）`))]);
    await user.click(screen.getByRole('option', { name: '中村 美咲（無効）' }));

    expect(statusRows()).toEqual(['Z']);
  });

  it('narrows タスク状況 to 完了 (TC-25-02), and says when nothing is left', async () => {
    given();
    renderApp(`/meetings/${m1.id}?tab=status`, { s05: <MeetingPage /> });
    const user = userEvent.setup();
    await screen.findByText('済んだ ToDo');

    const filters = document.querySelector<HTMLElement>('[data-id="S-05.E-20"]')!;
    await user.click(within(filters).getByRole('combobox', { name: '進捗' }));
    await user.click(await screen.findByRole('option', { name: '完了' }));
    expect(statusRows()).toEqual(['済んだ ToDo']);

    await user.click(screen.getByRole('combobox', { name: '担当者' }));
    await user.click(await screen.findByRole('option', { name: '中村 美咲（無効）' }));
    expect(screen.getByText('条件に合う ToDo はありません')).toBeInTheDocument();
  });
});

it('changes a ToDo progress from S-09 (F-12)', async () => {
  givenMe();
  const sent = patches();
  server.use(
    http.get(`*/api/v1/meetings/${m1.id}`, () => HttpResponse.json({ meeting: m1 })),
    http.get(`*/api/v1/sessions/${A}`, () =>
      HttpResponse.json({ session: { id: A, meetingId: m1.id, heldOn: '2026-10-06', status: 'confirmed', participants: [], confirmedBy: megumi, confirmedAt: '2026-10-06T05:00:00Z' } }),
    ),
    http.get(`*/api/v1/sessions/${A}/items`, () => HttpResponse.json({ items: [item(1, { content: 'X' })] })),
    http.get(`*/api/v1/sessions/${A}/excluded-candidates`, () => HttpResponse.json({ excluded: [] })),
  );
  renderApp(`/meetings/${m1.id}/sessions/${A}`, { s09: <SessionDetailPage /> });
  const user = userEvent.setup();

  await user.click(await screen.findByRole('combobox', { name: '進捗' }));
  await user.click(await screen.findByRole('option', { name: '進行中' }));

  await waitFor(() => expect(sent).toEqual([{ itemId: item(1, {}).id, body: { progress: 'doing' } }]));
});
