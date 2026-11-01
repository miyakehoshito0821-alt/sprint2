// TC-V-03 S-03 自分の ToDo (初期・空・読込中・エラー・成功; 375 is Scope 3, dropped: ADR-009) and
// TC-V-04 S-04 会議 (初期・読込中・エラー, 作成のダイアログ).
import { reseed } from '../support';
import { compare, expect, logInBoth, mockState, test, walkStates } from './support';

test.beforeEach(() => reseed('--mock'));

test('TC-V-03 S-03', async ({ mock, impl }) => {
  // 佐藤 健太 has two ToDo in progress, one of them overdue.
  await logInBoth(mock, impl, 'u2');
  await compare(mock, impl, 'TC-V-03', '初期', '佐藤 健太（期限切れ 1 件を含む）');
  await walkStates(mock, impl, 'TC-V-03', '**/api/v1/me/todos', ['空', '読込中', 'エラー'], (body) => ({ ...body, todos: [] }));

  // 成功: the mock shows it from its menu; the implementation after a real progress change (F-12).
  await mockState(mock, '成功');
  await impl.getByRole('combobox', { name: '進捗' }).first().click();
  await impl.getByRole('option', { name: '未着手' }).click();
  await expect(impl.locator('[data-id="S-03.E-STATE-SUCCESS"]')).toBeVisible();
  await compare(mock, impl, 'TC-V-03', '成功', '実装は1行目の進捗を「未着手」にしたあと');
});

test('TC-V-04 S-04', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u1');
  for (const page of [mock, impl]) {
    await page.getByRole('navigation', { name: 'メインメニュー' }).getByRole('button', { name: '会議', exact: true }).click();
    await expect(page).toHaveURL(/\/meetings$/);
    await expect(page.locator('[data-id="S-04.E-02"]').first()).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-04', '初期', 'PM 田中 大輔');
  await walkStates(mock, impl, 'TC-V-04', '**/api/v1/meetings', ['読込中', 'エラー']);

  for (const page of [mock, impl]) {
    await page.getByRole('button', { name: '新しい会議' }).click();
    await expect(page.getByRole('dialog', { name: '新しい会議' })).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-04', '作成のダイアログ');
});
