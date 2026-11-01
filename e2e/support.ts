// What every spec shares: the users of SEED-BASE (07 §0.4), logging in, putting the data back, and
// the axe check (TC-N-10).
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';

export const FRONTEND_URL = 'http://localhost:4173';
export const BACKEND_URL = 'http://localhost:8001';

// A fictional password for the e2e users only. N-08: test passwords live in the test code, never in
// the repository's configuration or documents; tests.e2e_seed stores only its hash.
export const PASSWORD = 'e2e-only-fictional-password';

/** The backend runs on its own database; tests.e2e_seed refuses any name not ending in _e2e. */
export const backendEnv = () => ({ DATABASE_NAME: 'minutes_todo_e2e', E2E_PASSWORD: PASSWORD });

// 07 §0.4 SEED-BASE (backend/tests/seed.py)
export const users = {
  U1: { name: '田中 大輔', email: 'tanaka@example.com' },
  U2: { name: '佐藤 健太', email: 'sato.kenta@example.com' },
  U3: { name: '佐藤 めぐみ', email: 'sato.megumi@example.com' },
  U4: { name: '鈴木 一郎', email: 'suzuki@example.com' },
  U6: { name: '伊藤 翔', email: 'ito@example.com' },
  U7: { name: '中村 美咲', email: 'nakamura@example.com' },
  U8: { name: '高橋 彩', email: 'takahashi@example.com' },
} as const;

/** Empty the database and insert SEED-BASE and the journeys' items again (07 §0.2). */
export function reseed(...flags: string[]) {
  execFileSync('uv', ['run', 'python', '-m', 'tests.e2e_seed', ...flags], {
    cwd: '../backend',
    env: { ...process.env, ...backendEnv() },
    stdio: 'inherit',
  });
}

/** Rows in the e2e database (backend/tests/e2e_rows.py): sessions by status, other tables as a count. */
export function rows(...tables: string[]): Record<string, unknown> {
  const out = execFileSync('uv', ['run', 'python', '-m', 'tests.e2e_rows', ...tables], {
    cwd: '../backend',
    env: { ...process.env, ...backendEnv() },
    encoding: 'utf-8',
  });
  return JSON.parse(out) as Record<string, unknown>;
}

/** S-01 → S-03 (J-01-2 #1). */
export async function logIn(page: Page, user: keyof typeof users) {
  await page.goto('/login');
  await page.getByLabel('メールアドレス').fill(users[user].email);
  await page.getByLabel('パスワード').fill(PASSWORD);
  await page.getByRole('button', { name: 'ログイン' }).click();
  await expect(page).toHaveURL(/\/todos$/);
}

/** A NAV entry by its exact label (「会議」 is not 「会議の設定」). */
export async function goTo(page: Page, label: string) {
  await page.getByRole('navigation', { name: 'メインメニュー' }).getByRole('button', { name: label, exact: true }).click();
}

/** A meeting's card on S-04 (05 API-06). */
export const meetingCard = (page: Page, name: string) => page.locator('[data-id="S-04.E-02"]').filter({ hasText: name });

/** TC-N-10: no color-contrast or label violation on the screen as it is now. */
export async function checkA11y(page: Page, screen: string) {
  // Dialogs and other parts fade in; colours read halfway through a transition are not the real ones.
  // Endless animations (progress bars) are not waited for, and a cancelled one counts as done.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const results = await new AxeBuilder({ page }).withRules(['color-contrast', 'label']).analyze();
  const found = results.violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} "${n.html.slice(0, 80)}" ${n.any.map((c) => c.message).join(' ')}`),
  );
  expect(found, `axe on ${screen}`).toEqual([]);
}
