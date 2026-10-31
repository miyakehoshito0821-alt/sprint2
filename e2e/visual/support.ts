// The visual match (07 §4b, TC-V-*): each test drives the agreed mock (:4174, visual/serve-mock.sh)
// and the implementation (:4173) to the same screen and state, and `compare` saves both
// screenshots side by side for the two people who judge them. Nothing here passes or fails on pixels: the judgement is theirs.
// The implementation runs on the mock's own data (tests.e2e_seed --mock, dates moved to today).
// https://playwright.dev/docs/test-fixtures https://playwright.dev/docs/screenshots
// https://playwright.dev/docs/network#modify-responses
import { test as base, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FRONTEND_URL, PASSWORD } from '../support';

export const MOCK_URL = 'http://localhost:4174';
export const OUT = path.join(import.meta.dirname, 'out');

// The mock's users (frontend/src/mock/fixtures.ts at 78ae841, backend/tests/mock_fixtures.py).
export const users = {
  u1: 'tanaka@example.com', // PM 田中 大輔
  u2: 'sato.kenta@example.com', // 佐藤 健太 (two ToDo in progress, one overdue)
  u3: 'sato.megumi@example.com', // メンバー 佐藤 めぐみ (no open ToDo)
  u6: 'ito@example.com', // システム管理者 伊藤 翔 (not in 通知告知打ち合わせ)
  u7: 'nakamura@example.com', // 中村 美咲, before the first login
  u8: 'takahashi@example.com', // 議事録の担当 高橋 彩
} as const;
export type UserKey = keyof typeof users;

export const test = base.extend<{ mock: Page; impl: Page }>({
  mock: async ({ browser }, use) => {
    const context = await browser.newContext({ baseURL: MOCK_URL, viewport: { width: 1280, height: 800 } });
    await use(await context.newPage());
    await context.close();
  },
  impl: async ({ browser }, use) => {
    const context = await browser.newContext({ baseURL: FRONTEND_URL, viewport: { width: 1280, height: 800 } });
    await use(await context.newPage());
    await context.close();
  },
});
export { expect };

/** S-01 on both sides with the same user. The mock accepts any password but 「wrong」. */
export async function logInBoth(mock: Page, impl: Page, user: UserKey, landing = /\/todos$/) {
  for (const [page, password] of [
    [mock, 'mock-password-123'],
    [impl, PASSWORD],
  ] as const) {
    await page.goto('/login');
    await page.getByLabel('メールアドレス').fill(users[user]);
    await page.getByLabel('パスワード').fill(password);
    await page.getByRole('button', { name: 'ログイン', exact: true }).click();
    await expect(page).toHaveURL(landing);
  }
}

/** The same steps on both sides (navigation, typing, clicks that both screens have). */
export async function both(mock: Page, impl: Page, steps: (page: Page) => Promise<void>) {
  await steps(mock);
  await steps(impl);
}

/** The mock's 確認用メニュー: put the current screen in one of its states (初期・読込中・空・エラー・成功・権限なし). */
export async function mockState(mock: Page, label: '初期' | '読込中' | '空' | 'エラー' | '成功' | '権限なし') {
  await mock.getByRole('button', { name: /^確認用メニュー/ }).click();
  await mock.getByRole('dialog', { name: '確認用メニュー' }).getByRole('button', { name: label, exact: true }).click();
  await mock.getByRole('button', { name: /^確認用メニュー/ }).click();
}

/** How the implementation's GET of one API answers, to reach a state the real data does not have. */
export type Answer =
  | 'loading' // never answers: the screen stays 読込中
  | 'error' // E-INTERNAL (05 §0.4)
  | 'forbidden' // E-FORBIDDEN (05 §0.4)
  | ((body: any) => unknown); // the real answer, edited (e.g. emptied)

/** Only GET is changed; saving still goes to the backend. Cleared with `impl.unrouteAll()`. */
export async function implGet(impl: Page, url: string | RegExp, answer: Answer) {
  await impl.route(url, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    if (answer === 'loading') return;
    if (answer === 'error' || answer === 'forbidden') {
      const [status, code] = answer === 'error' ? [500, 'E-INTERNAL'] : [403, 'E-FORBIDDEN'];
      return route.fulfill({ status, json: { error: { code, message: code, details: [] } } });
    }
    const response = await route.fetch();
    return route.fulfill({ response, json: answer(await response.json()) });
  });
}

type StateLabel = '読込中' | '空' | 'エラー' | '権限なし';
const answers: Record<StateLabel, Exclude<Answer, (body: any) => unknown> | undefined> = {
  読込中: 'loading',
  エラー: 'error',
  権限なし: 'forbidden',
  空: undefined,
};
const stateIds: Record<StateLabel, string> = {
  読込中: 'E-STATE-LOADING',
  エラー: 'E-STATE-ERROR',
  権限なし: 'E-STATE-FORBIDDEN',
  空: 'E-STATE-EMPTY',
};

/**
 * The screen-wide states of one screen (03 E-STATE-*): the mock is put in each by its 確認用メニュー,
 * the implementation by answering the screen's GET `url` that way and reloading. `empty` empties
 * the real answer when the screen has a 空 state. Both sides are back in 初期 afterwards.
 */
export async function walkStates(
  mock: Page,
  impl: Page,
  tc: string,
  url: string | RegExp,
  states: StateLabel[],
  empty?: (body: any) => unknown,
  prefix = '',
) {
  for (const state of states) {
    await mockState(mock, state);
    await implGet(impl, url, state === '空' ? empty! : answers[state]!);
    await impl.reload();
    if (state === '空') {
      // Some lists show their own empty note rather than E-STATE-EMPTY (S-05 確認タブ).
      await impl.waitForLoadState('networkidle');
      await expect(impl.locator('[aria-busy="true"]')).toHaveCount(0);
    } else {
      // TanStack Query retries a failed GET three times (about 7 s) unless the screen turned it off.
      await impl.locator(`[data-id$="${stateIds[state]}"]`).first().waitFor({ timeout: 20_000 });
    }
    await compare(mock, impl, tc, `${prefix}${state}`);
    await impl.unrouteAll({ behavior: 'ignoreErrors' });
  }
  await mockState(mock, '初期');
  await impl.reload();
  await impl.waitForLoadState('networkidle');
}

async function settle(page: Page) {
  // A full-page screenshot of a scrolled page draws the sticky header and action bar in the
  // middle of it (S-08), so both sides are taken from the top.
  await page.evaluate(() => window.scrollTo(0, 0));
  // Fades and dialogs finish first; endless animations (progress bars) are not waited for.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
}

// The mock's review aids carry data-id too (S-07.E-05's sample buttons); they are not the design.
const dataIds = (page: Page) =>
  page.evaluate(() => [
    ...new Set([...document.querySelectorAll('[data-id]')].filter((e) => !e.closest('[data-review-aid]')).map((e) => e.getAttribute('data-id')!)),
  ]);

/** Elements 03 leaves out of Scope 1 (each screen's 「Scope による違い」): not a mismatch. */
const scope1Omitted: [RegExp, string][] = [
  [/^NAV\.E-03$/, '03 NAV: 検索は Scope 2'],
  [/E-TASK-CARRYOVER$/, '03 S-05: 持ち越しバッジは Scope 2（F-26）'],
  [/^S-05\.E-13$/, '03 S-05: うち持ち越し中は Scope 2（F-26）'],
  [/^S-05\.E-2[0-2]$/, '03 S-05: タスク状況の絞り込みは Scope 2（F-25）'],
  [/^S-06\.E-0[3-7]$/, '03 S-06: 会議の終了は Scope 2（F-24）'],
  [/^S-08\.E-(07|41|43|50|51)$/, '03 S-08: 再抽出・下書きは Scope 2（F-18・F-19）'],
  [/^S-09\.E-(1[2-4]|4[01])$/, '03 S-09: 内容の修正・原文は Scope 2（F-20・F-22）'],
  [/^S-11\.E-(0[189]|1[0-5]|2[01]|3[0-2])$/, '03 S-11: 追加・呼ばれ方・再発行は Scope 2'],
  [/^S-14\.E-06$/, '03 S-14: 最終更新は Scope 2'],
];

/**
 * Save the pair for one row of 07 §4b: out/<tc>/<name>.mock.png and .impl.png, plus the data-id
 * values the mock shows and the implementation lacks (07 §4b: the data-id must be in the DOM).
 * The mock's review aids are hidden; they are not part of the design.
 */
export async function compare(mock: Page, impl: Page, tc: string, state: string, note = '') {
  const hide = await mock.addStyleTag({ content: '[data-review-aid] { display: none !important; }' });
  await Promise.all([settle(mock), settle(impl)]);
  const width = impl.viewportSize()?.width ?? 1280;
  const name = `${state}-${width}`;
  const dir = path.join(OUT, tc);
  mkdirSync(dir, { recursive: true });
  await mock.screenshot({ path: path.join(dir, `${name}.mock.png`), fullPage: true, animations: 'disabled' });
  await impl.screenshot({ path: path.join(dir, `${name}.impl.png`), fullPage: true, animations: 'disabled' });
  await hide.evaluate((style) => style.remove());
  const implIds = new Set(await dataIds(impl));
  const absent = (await dataIds(mock)).filter((id) => !implIds.has(id));
  const omitted = absent.flatMap((id) => scope1Omitted.filter(([re]) => re.test(id)).map(([, why]) => `${id}（${why}）`));
  const missing = absent.filter((id) => !scope1Omitted.some(([re]) => re.test(id)));
  writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ tc, state, width, note, missing, omitted }, null, 2));
}

/** Both sides at this width (07 §4b: 1280, and 375 for Scope 3). */
export async function setWidth(mock: Page, impl: Page, width: number) {
  await mock.setViewportSize({ width, height: 800 });
  await impl.setViewportSize({ width, height: 800 });
}

/** NAV 会議 → S-04 → the meeting's card → S-05 on both sides. */
export async function openMeeting(mock: Page, impl: Page, name: string) {
  for (const page of [mock, impl]) {
    await page.getByRole('navigation', { name: 'メインメニュー' }).getByRole('button', { name: '会議', exact: true }).click();
    await page.locator('[data-id="S-04.E-02"]').filter({ hasText: name }).click();
    await expect(page.getByRole('tab', { name: '次回会議前の確認' })).toBeVisible();
  }
}

/** One of S-05's tabs on both sides. */
export async function openTab(mock: Page, impl: Page, name: string) {
  for (const page of [mock, impl]) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('tab', { name, selected: true })).toBeVisible();
  }
  await impl.waitForLoadState('networkidle');
}

/** The implementation changes the first ToDo's progress (F-12), to a value it does not have yet. */
export async function changeFirstProgress(impl: Page) {
  const select = impl.getByRole('combobox', { name: '進捗' }).first();
  const now = (await select.textContent())?.trim();
  await select.click();
  await impl.getByRole('option', { name: now === '未着手' ? '進行中' : '未着手' }).click();
}

/** A NAV entry by its exact label, on both sides (「会議」 is not 「会議の設定」). */
export async function navBoth(mock: Page, impl: Page, label: string) {
  for (const page of [mock, impl]) {
    await page.getByRole('navigation', { name: 'メインメニュー' }).getByRole('button', { name: label, exact: true }).click();
  }
}

/**
 * A state the mock cannot be put in (its in-browser data has no way to reach it): only the
 * implementation is saved, and the page says so. The wording is checked against 03 by the judges.
 */
export async function implOnly(impl: Page, tc: string, state: string, note: string) {
  await settle(impl);
  const width = impl.viewportSize()?.width ?? 1280;
  const name = `${state}-${width}`;
  const dir = path.join(OUT, tc);
  mkdirSync(dir, { recursive: true });
  await impl.screenshot({ path: path.join(dir, `${name}.impl.png`), fullPage: true, animations: 'disabled' });
  writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ tc, state, width, note, missing: [], implOnly: true }, null, 2));
}
