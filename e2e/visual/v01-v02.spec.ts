// TC-V-01 S-01 ログイン (初期・エラー2種) and TC-V-02 S-02 パスワードの変更 (初期・エラー・成功).
import { PASSWORD, reseed } from '../support';
import { both, compare, expect, logInBoth, test, users } from './support';

test.beforeAll(() => reseed('--mock'));

test('TC-V-01 S-01', async ({ mock, impl }) => {
  await both(mock, impl, (page) => page.goto('/login').then(() => undefined));
  // The mock fills in a user and password for the reviewers; the real screen starts empty.
  await mock.getByLabel('メールアドレス').fill('');
  await mock.getByLabel('パスワード').fill('');
  await compare(mock, impl, 'TC-V-01', '初期');

  const fail = async (page: typeof mock, email: string) => {
    await page.getByLabel('メールアドレス').fill(email);
    await page.getByLabel('パスワード').fill('wrong');
    await page.getByRole('button', { name: 'ログイン', exact: true }).click();
    await expect(page.locator('[data-id="S-01.E-05"]')).toBeVisible();
  };
  await both(mock, impl, (page) => fail(page, users.u3));
  await compare(mock, impl, 'TC-V-01', 'エラー-認証', 'メールアドレスかパスワードが違う（E-AUTH）');

  // R-01-3: the fifth failure in a row locks the account for 15 minutes.
  await both(mock, impl, async (page) => {
    for (let n = 0; n < 5; n += 1) await fail(page, 'suzuki@example.com');
    await page.getByLabel('パスワード').fill('wrong');
    await page.getByRole('button', { name: 'ログイン', exact: true }).click();
    await expect(page.locator('[data-id="S-01.E-05"]')).toContainText('15分');
  });
  await compare(mock, impl, 'TC-V-01', 'エラー-ロック', '5回続けて失敗したあと（E-LOCKED）');
});

test('TC-V-02 S-02', async ({ mock, impl }) => {
  // 中村 美咲 has not logged in yet: S-01 → S-02 with 仮パスワード (R-03-1).
  await logInBoth(mock, impl, 'u7', /\/password$/);
  await compare(mock, impl, 'TC-V-02', '初期', '初回ログイン（仮パスワード）');

  await both(mock, impl, async (page) => {
    await page.getByLabel('仮パスワード').fill('anything-long');
    await page.getByLabel('新しいパスワード').fill('short');
    await page.getByRole('button', { name: /変更/ }).click();
    await expect(page.locator('[data-id="S-02.E-04"]')).toBeVisible();
  });
  await compare(mock, impl, 'TC-V-02', 'エラー', '新しいパスワードが短い');
});

test('TC-V-02 S-02 成功', async ({ mock, impl }) => {
  // A user who has logged in before opens S-02 from the menu and changes the password.
  await logInBoth(mock, impl, 'u3');
  await both(mock, impl, async (page) => {
    await page.goto('/password');
    await page.getByLabel('現在のパスワード').fill(page === mock ? 'mock-password-123' : PASSWORD);
    await page.getByLabel('新しいパスワード').fill('visual-match-new-password');
    await page.getByRole('button', { name: '変更する' }).click();
    await expect(page.locator('[data-id="S-02.E-05"]')).toBeVisible();
  });
  await compare(mock, impl, 'TC-V-02', '成功', 'ログイン済みの利用者がメニューから変更');
});
