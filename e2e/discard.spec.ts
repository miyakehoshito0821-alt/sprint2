// TC-06-08 (AC-06-8, R-11-8, in its Scope 2 form; 07 §2.6): U8 imports a fictional sample on S-07,
// which creates the draft (API-14, F-19), enters a candidate on S-08 and leaves with 破棄して移動する.
// The draft stays as it was saved: S-05's 開催回 tab has it once, it opens with no candidate, and
// the database has one more draft session and no candidate row.
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { goTo, logIn, meetingCard, reseed, rows } from './support';

const RAW_TEXT = readFileSync('../docs/samples/プロダクト定例_2026-10-20.txt', 'utf-8');

test.beforeAll(() => reseed());

test('leaving S-08 with 破棄して移動する keeps the draft as saved (TC-06-08)', async ({ page }) => {
  const before = rows('sessions', 'candidates') as { sessions: Record<string, number>; candidates: number };
  expect(before.sessions.draft ?? 0).toBe(0);

  await logIn(page, 'U8');
  await goTo(page, '会議');
  await meetingCard(page, 'プロダクト定例').click();
  await page.getByRole('tab', { name: '開催回' }).click();
  await page.getByRole('button', { name: '新しい開催回（議事メモを取り込む）' }).click();
  await page.getByLabel('開催日').fill('2026-10-20');
  await page.getByLabel('原文').fill(RAW_TEXT);
  await page.getByRole('button', { name: '取り込んで候補の確認へ' }).click();

  // S-08: a candidate that is never saved, then 破棄して移動する
  await expect(page.getByRole('heading', { name: '候補の確認・確定' })).toBeVisible();
  const cards = page.locator('[data-id="S-08.E-20"]');
  await page.getByRole('button', { name: '決定事項の候補を追加' }).click();
  await cards.nth(0).getByLabel('内容').fill('E2E: 保存しない決定');
  await page.getByRole('button', { name: '会議に戻る' }).click();
  await page.getByRole('button', { name: '破棄して移動する' }).click();

  // S-05 開催回: the draft once; it opens with nothing in it
  await page.getByRole('tab', { name: '開催回' }).click();
  await expect(page.getByText('下書き（確定前）')).toHaveCount(1);
  await page.getByText('10/20（火） の開催回').click();
  await expect(page.getByRole('heading', { name: '候補の確認・確定' })).toBeVisible();
  await expect(cards).toHaveCount(0);

  // T-07: one more draft and the confirmed ones as they were; T-09: no candidate
  const after = rows('sessions', 'candidates') as { sessions: Record<string, number>; candidates: number };
  expect(after.sessions).toEqual({ ...before.sessions, draft: 1 });
  expect(after.candidates).toBe(0);
});
