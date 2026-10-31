// TC-E2E-04: J-04-2 → J-04-3 → J-04-4. U6 (system administrator) creates a meeting, is refused
// when removing a participant with open ToDo items, and switches a user off; that user's browser
// goes back to S-01.
import { expect, test } from '@playwright/test';
import { checkA11y, goTo, logIn, reseed } from './support';

test.beforeAll(() => reseed());

test('the administrator keeps the users and meetings in order (TC-E2E-04)', async ({ page, browser }) => {
  // U7 is logged in in a browser of their own
  const theirs = await browser.newContext();
  const u7 = await theirs.newPage();
  await logIn(u7, 'U7');

  await logIn(page, 'U6');

  // J-04-2: a new meeting from S-04
  await goTo(page, '会議');
  await page.getByRole('button', { name: '新しい会議' }).click();
  await page.getByLabel('会議の名前').fill('E2E: 新機能打ち合わせ');
  await page.getByLabel('伊藤 翔').check();
  await page.getByLabel('中村 美咲').check();
  await checkA11y(page, 'S-04 新しい会議');
  await page.getByRole('button', { name: '作成する' }).click();
  await expect(page.getByRole('heading', { name: 'E2E: 新機能打ち合わせ' })).toBeVisible();

  // J-04-4: S-12 refuses to remove a participant who has open ToDo items (R-04-3)
  await goTo(page, '会議の設定');
  await checkA11y(page, 'S-12');
  await page.getByRole('row', { name: /プロダクト定例/ }).getByRole('button', { name: '参加者を設定' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('佐藤 健太').uncheck();
  await dialog.getByRole('button', { name: '参加者を保存する' }).click();
  await expect(dialog.getByText('佐藤 健太さんが担当する未完了の ToDo が 2 件あります。先に会議の参加者が担当を変更してください。')).toBeVisible();
  await dialog.getByRole('button', { name: '閉じる' }).click();

  // J-04-3: S-11 switches U7 off; their browser is sent to S-01 on its next request (AC-17-8)
  await goTo(page, '利用者');
  const row = page.getByRole('row', { name: /中村 美咲/ });
  await checkA11y(page, 'S-11');
  await row.getByRole('button', { name: '無効にする' }).click();
  await expect(row.getByRole('button', { name: '有効に戻す' })).toBeVisible();

  await goTo(u7, '会議');
  await expect(u7).toHaveURL(/\/login$/);
  await theirs.close();
});
