// TC-V-05 S-05 会議 (3 tabs: 初期・空・読込中・エラー・権限なし・成功; 375 is Scope 3, dropped: ADR-009).
// 03 S-05: 成功 is API-25 (確認・タスク状況); the 開催回 tab has no 成功. 権限なし is the whole screen.
import { reseed } from '../support';
import { changeFirstProgress, compare, expect, logInBoth, mockState, openMeeting, openTab, test, walkStates } from './support';

const items = '**/api/v1/meetings/*/items';
const emptyItems = (body: any) => ({ ...body, todos: [], opens: [] });

test.beforeEach(() => reseed('--mock'));

test('TC-V-05 S-05 確認タブ', async ({ mock, impl }) => {
  // PM 田中 大輔, プロダクト定例 (4 sessions, overdue ToDo, open items).
  await logInBoth(mock, impl, 'u1');
  await openMeeting(mock, impl, 'プロダクト定例');
  await compare(mock, impl, 'TC-V-05', '確認-初期', 'PM 田中 大輔、プロダクト定例');
  await walkStates(mock, impl, 'TC-V-05', items, ['空', '読込中', 'エラー'], emptyItems, '確認-');

  await mockState(mock, '成功');
  await impl.locator('[data-id="S-05.E-18"]').first().click();
  await expect(impl.locator('[data-id="S-05.E-STATE-SUCCESS"]')).toBeVisible();
  await compare(mock, impl, 'TC-V-05', '確認-成功', '実装は最初の未決事項を「解決済みにする」したあと');

  await mockState(mock, '初期');
  await walkStates(mock, impl, 'TC-V-05', '**/api/v1/meetings/*', ['権限なし'], undefined, '画面全体-');
});

test('TC-V-05 S-05 タスク状況タブ', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u1');
  await openMeeting(mock, impl, 'プロダクト定例');
  await openTab(mock, impl, 'タスク状況');
  await compare(mock, impl, 'TC-V-05', 'タスク状況-初期');
  await walkStates(mock, impl, 'TC-V-05', items, ['空', '読込中', 'エラー'], emptyItems, 'タスク状況-');

  await mockState(mock, '成功');
  await changeFirstProgress(impl);
  await expect(impl.locator('[data-id="S-05.E-STATE-SUCCESS"]')).toBeVisible();
  await compare(mock, impl, 'TC-V-05', 'タスク状況-成功', '実装は1行目の進捗を変えたあと');
});

test('TC-V-05 S-05 開催回タブ', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u1');
  await openMeeting(mock, impl, 'プロダクト定例');
  await openTab(mock, impl, '開催回');
  await compare(mock, impl, 'TC-V-05', '開催回-初期');
  await walkStates(mock, impl, 'TC-V-05', '**/api/v1/meetings/*/sessions', ['空', '読込中', 'エラー'], (body) => ({ ...body, sessions: [] }), '開催回-');
});
