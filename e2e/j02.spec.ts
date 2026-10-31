// TC-E2E-02: J-02-2 → J-02-3 → J-02-5. U1 (PM) checks the counts, finds the overdue ToDo,
// reassigns it in S-14 and looks at the meeting's task status.
import { expect, test } from '@playwright/test';
import { checkA11y, goTo, logIn, meetingCard, reseed } from './support';

test.beforeAll(() => reseed());

test('a PM reviews and updates the ToDo items in the meeting (TC-E2E-02)', async ({ page }) => {
  await logIn(page, 'U1');

  // J-02-2: S-04's card counts the open, overdue and unresolved items
  await goTo(page, '会議');
  const card = meetingCard(page, 'プロダクト定例');
  await expect(card).toContainText('未完了の ToDo 3 件');
  await expect(card).toContainText('期限切れ 1 件');
  await expect(card).toContainText('未解決の未決事項 1 件');
  await checkA11y(page, 'S-04');

  // J-02-3: the overdue ToDo in the review, reassigned in S-14
  await card.click();
  const row = page.getByRole('row', { name: /リリースノートの下書き/ });
  await expect(row).toContainText('期限切れ');
  await expect(row).toContainText('佐藤 健太');
  await row.getByText('リリースノートの下書き').click();
  const dialog = page.getByRole('dialog', { name: 'ToDo の編集' });
  await checkA11y(page, 'S-14');
  await dialog.getByRole('combobox', { name: '担当者' }).click();
  await page.getByRole('option', { name: '佐藤 めぐみ' }).click();
  await dialog.getByRole('button', { name: '保存する' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('row', { name: /リリースノートの下書き/ })).toContainText('佐藤 めぐみ');

  // J-02-5: every ToDo of the meeting, in Scope 1 without filters
  await page.getByRole('tab', { name: 'タスク状況' }).click();
  await expect(page.locator('[data-id="S-05.TAB-STATUS.E-TASK-ROW"]')).toHaveCount(3);
  await checkA11y(page, 'S-05 タスク状況');
});
