// TC-V-11 S-11 利用者 (初期・読込中・エラー; 追加・再発行 and their 仮パスワードの表示 are in scope2.spec.ts),
// TC-V-12 S-12 会議の設定（管理）(初期・読込中・エラー・成功), TC-V-13 S-13 AI 抽出 (無効・有効・
// 有効化の確認) and TC-V-14 S-14 ToDo の編集 (初期・無効の担当者・エラー; 375 is Scope 3, dropped: ADR-009).
import type { Page } from '@playwright/test';
import { reseed } from '../support';
import { compare, expect, implOnly, logInBoth, mockState, navBoth, openMeeting, test, walkStates } from './support';

test.beforeEach(() => reseed('--mock'));

test('TC-V-11 S-11', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u6');
  await navBoth(mock, impl, '利用者');
  for (const page of [mock, impl]) await expect(page.locator('[data-id="S-11.E-04"]').first()).toBeVisible();
  await compare(mock, impl, 'TC-V-11', '初期', 'システム管理者 伊藤 翔。中村 美咲は初回ログイン前');
  await walkStates(mock, impl, 'TC-V-11', '**/api/v1/admin/users', ['読込中', 'エラー']);
});

test('TC-V-12 S-12', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u6');
  await navBoth(mock, impl, '会議の設定');
  for (const page of [mock, impl]) await expect(page.locator('[data-id="S-12.E-03"]').first()).toBeVisible();
  await compare(mock, impl, 'TC-V-12', '初期', '伊藤 翔は通知告知打ち合わせの参加者ではない（E-04）');
  await walkStates(mock, impl, 'TC-V-12', '**/api/v1/admin/meetings', ['読込中', 'エラー']);

  // 03 S-12 成功: API-09 の成功 →「参加者を保存しました。」. The mock shows it from its menu; the
  // implementation after 全体会's participants are saved without 佐藤 めぐみ (no open ToDo there).
  await mockState(mock, '成功');
  await impl.locator('[data-id="S-12.E-03"]').filter({ hasText: '全体会' }).locator('[data-id="S-12.E-05"]').click();
  await impl.getByRole('checkbox', { name: '佐藤 めぐみ' }).uncheck();
  await impl.locator('[data-id="S-12.E-PARTICIPANTS-SAVE"]').click();
  await expect(impl.getByRole('dialog')).toHaveCount(0);
  await compare(mock, impl, 'TC-V-12', '成功', '実装は全体会の参加者から佐藤 めぐみを外して保存したあと');
});

test('TC-V-13 S-13', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u6');
  await navBoth(mock, impl, 'AI 抽出');
  for (const page of [mock, impl]) await expect(page.getByText('AI 抽出は無効です（初期状態）')).toBeVisible();
  await compare(mock, impl, 'TC-V-13', '無効');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-13.E-01"] input').click();
    await expect(page.locator('[data-id="S-13.E-04"]').getByRole('dialog')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-13', '有効化の確認');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-13.E-05"]').click();
    await expect(page.getByText('AI 抽出は有効です', { exact: true })).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-13', '有効');
});

/** S-05 確認タブ of プロダクト定例 → the ToDo's row → S-14. */
async function openTodo(mock: Page, impl: Page, content: string) {
  await openMeeting(mock, impl, 'プロダクト定例');
  for (const page of [mock, impl]) {
    await page.getByText(content, { exact: true }).click();
    await expect(page.locator('[data-id="S-14"]').getByRole('dialog')).toBeVisible();
  }
}

test('TC-V-14 S-14', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u1');
  await openTodo(mock, impl, '通知の送信記録ログの設計');
  await compare(mock, impl, 'TC-V-14', '初期', 'PM 田中 大輔が伊藤 翔の ToDo を開く');

  // エラー (E-07): the mock's in-browser save does not fail, so only the implementation is shown.
  await impl.route('**/api/v1/items/*', (route) =>
    route.fulfill({ status: 500, json: { error: { code: 'E-INTERNAL', message: '', details: [] } } }),
  );
  await impl.locator('[data-id="S-14.E-04"] input').fill('2026-12-01');
  await impl.locator('[data-id="S-14.E-09"]').click();
  await expect(impl.locator('[data-id="S-14.E-07"]')).toBeVisible();
  await implOnly(impl, 'TC-V-14', 'エラー', '保存（API-25）がサーバーのエラーで失敗');
});

test('TC-V-14 S-14 無効の担当者', async ({ mock, impl }) => {
  // システム管理者 伊藤 翔 turns 中村 美咲 off (S-11), then opens her ToDo in プロダクト定例.
  await logInBoth(mock, impl, 'u6');
  await navBoth(mock, impl, '利用者');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-11.E-04"]').filter({ hasText: '中村 美咲' }).locator('[data-id="S-11.E-07"]').click();
    await expect(page.locator('[data-id="S-11.E-04"]').filter({ hasText: '中村 美咲' }).locator('[data-id="S-11.E-07"]')).toHaveText('有効に戻す');
  }
  await openTodo(mock, impl, '競合サービスの通知設定画面を調べる');
  for (const page of [mock, impl]) await expect(page.locator('[data-id="S-14.E-01"]')).toBeVisible();
  await compare(mock, impl, 'TC-V-14', '無効の担当者', '担当者の中村 美咲を無効にしたあと');
});
