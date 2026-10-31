// TC-E2E-01: J-01-2 → J-01-3 → J-01-5 → J-01-6. U2 sees their ToDo items, moves one on, opens the
// meeting's review and resolves an open item.
import { expect, test } from '@playwright/test';
import { checkA11y, goTo, logIn, meetingCard, reseed } from './support';

test.beforeAll(() => reseed());

test('a member works through their ToDo items before the meeting (TC-E2E-01)', async ({ page }) => {
  await logIn(page, 'U2');

  // J-01-2: S-03 lists U2's open ToDo items, the overdue one marked
  const overdue = page.getByRole('row', { name: /リリースノートの下書き/ });
  await expect(overdue).toContainText('期限切れ');
  await expect(page.getByRole('row', { name: /告知文の確認/ })).toContainText('プロダクト定例');
  await expect(page.getByText('未完了 2 件')).toBeVisible();
  await checkA11y(page, 'S-03');

  // J-01-3: the progress changes in place
  await page.getByRole('row', { name: /告知文の確認/ }).getByRole('combobox', { name: '進捗' }).click();
  await page.getByRole('option', { name: '進行中' }).click();
  await expect(page.getByText('進捗を更新しました。')).toBeVisible();

  // J-01-5: the meeting's review before the next meeting
  await goTo(page, '会議');
  await meetingCard(page, 'プロダクト定例').click();
  await expect(page.getByRole('tab', { name: '次回会議前の確認' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(/前回: .+ の開催回まで/)).toBeVisible();
  await checkA11y(page, 'S-05 次回会議前の確認');

  // J-01-6: an open item reported as settled
  const openItem = page.getByRole('listitem').filter({ hasText: '通知の文面をだれが決めるか' });
  await openItem.getByRole('button', { name: '解決済みにする' }).click();
  await expect(page.getByText('保存しました。')).toBeVisible();
  await expect(page.getByText('通知の文面をだれが決めるか')).toHaveCount(0);
});
