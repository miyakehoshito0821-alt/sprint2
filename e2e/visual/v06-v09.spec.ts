// TC-V-06 S-06 会議の設定 (初期・読込中・エラー・成功, 参加者の拒否), TC-V-07 S-07 新しい開催回
// (初期・読込中・エラー, AI 有効・無効の E-SEND), TC-V-08 S-08 候補の確認・確定 (初期・空・抽出中・
// 失敗3種・確定できない理由・0件の確認・離脱の警告) and TC-V-09 S-09 開催回の詳細 (初期・読込中・
// エラー・権限なし, 外した候補).
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { reseed } from '../support';
import { compare, expect, implOnly, logInBoth, navBoth, openMeeting, openTab, test, walkStates } from './support';

const meeting = '**/api/v1/meetings/*';
const extractions = '**/api/v1/meetings/*/extractions';
// The 10/20 定例 of the samples: the next session the mock's 「今日」 waits for.
const raw = readFileSync('../docs/samples/プロダクト定例_2026-10-20.txt', 'utf8');

test.beforeEach(() => reseed('--mock'));

/** S-05 開催回 → 新しい開催回 (S-07), then 取り込んで候補の確認へ (S-08) when `to08`. */
async function newSession(mock: Page, impl: Page, to08: boolean) {
  await openMeeting(mock, impl, 'プロダクト定例');
  await openTab(mock, impl, '開催回');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-05.E-30"]').click();
    await expect(page.locator('[data-id="S-07.E-06"]')).toBeVisible();
  }
  if (!to08) return;
  for (const page of [mock, impl]) {
    await page.getByLabel('開催日').fill('2026-10-20');
    await page.getByRole('textbox', { name: '原文' }).fill(raw);
    await page.locator('[data-id="S-07.E-08"]').click();
    await expect(page.locator('[data-id="S-08.E-05"]')).toBeVisible();
  }
}

test('TC-V-06 S-06', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u1');
  await openMeeting(mock, impl, 'プロダクト定例');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-05.E-02"]').click();
    await expect(page.locator('[data-id="S-06.E-PARTICIPANTS"]')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-06', '初期', 'PM 田中 大輔、プロダクト定例');
  await walkStates(mock, impl, 'TC-V-06', meeting, ['読込中', 'エラー']);

  // R-04-3: 中村 美咲 has open ToDo in this meeting.
  for (const page of [mock, impl]) {
    await expect(page.locator('[data-id="S-06.E-PARTICIPANTS"]')).toBeVisible();
    await page.getByRole('checkbox', { name: '中村 美咲' }).uncheck();
    await page.locator('[data-id="S-06.E-PARTICIPANTS-SAVE"]').click();
    await expect(page.locator('[data-id="S-06.E-PARTICIPANTS-ERROR"]')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-06', '参加者の拒否', '未完了の ToDo を担当する中村 美咲を外して保存');

  // 佐藤 めぐみ has none open: she can be taken out.
  for (const page of [mock, impl]) {
    await page.getByRole('checkbox', { name: '中村 美咲' }).check();
    await page.getByRole('checkbox', { name: '佐藤 めぐみ' }).uncheck();
    await page.locator('[data-id="S-06.E-PARTICIPANTS-SAVE"]').click();
    await expect(page.locator('[data-id="S-06.E-PARTICIPANTS-DONE"]')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-06', '成功', '佐藤 めぐみを外して保存');
});

test('TC-V-07 S-07 と TC-V-08 S-08（AI 無効）', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u1');
  await newSession(mock, impl, false);
  await compare(mock, impl, 'TC-V-07', '初期-AI無効', 'E-SEND は AI 無効の文言');
  await walkStates(mock, impl, 'TC-V-07', meeting, ['読込中', 'エラー']);

  for (const page of [mock, impl]) {
    await page.getByLabel('開催日').fill('2026-10-20');
    await page.getByRole('textbox', { name: '原文' }).fill(raw);
    await page.locator('[data-id="S-07.E-08"]').click();
    await expect(page.locator('[data-id="S-08.E-05"]')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-08', '初期・空', '候補0件・AI 無効（「AI で抽出する」は押せない）。03 の「空」と同じ見た目');

  // R-11-9: confirming with nothing asks first (E-52).
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-08.E-44"]').click();
    await expect(page.locator('[data-id="S-08.E-52"]').getByRole('dialog')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-08', '0件の確認');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-08.E-54"]').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }

  // A ToDo with no content and no assignee cannot be confirmed (E-40).
  for (const page of [mock, impl]) {
    // The ToDo column (E-11) and its 候補を追加 (E-13).
    await page.locator('[data-id="S-08.E-11"] [data-id="S-08.E-13"]').click();
    await page.locator('[data-id="S-08.E-44"]').click();
    await expect(page.locator('[data-id="S-08.E-40"]')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-08', '確定できない理由', '内容も担当者も空の ToDo を1件足して「確定する」');

  // R-11-8: leaving with unsaved changes warns (E-60).
  await navBoth(mock, impl, '自分の ToDo');
  for (const page of [mock, impl]) await expect(page.locator('[data-id="S-08.E-60"]').getByRole('dialog')).toBeVisible();
  await compare(mock, impl, 'TC-V-08', '離脱の警告', '未確定のまま NAV の「自分の ToDo」を押す');
});

test('TC-V-07 S-07 と TC-V-08 S-08（AI 有効）', async ({ mock, impl }) => {
  // システム管理者 伊藤 翔 turns AI extraction on (S-13) and makes a session in プロダクト定例.
  await logInBoth(mock, impl, 'u6');
  await navBoth(mock, impl, 'AI 抽出');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-13.E-01"] input').click();
    await page.locator('[data-id="S-13.E-05"]').click();
    await expect(page.getByText('AI 抽出は有効です', { exact: true })).toBeVisible();
  }
  await newSession(mock, impl, false);
  await compare(mock, impl, 'TC-V-07', '初期-AI有効', 'E-SEND は AI 有効の文言（外部へ送信する）');
  await newSessionTo08(mock, impl);

  // 抽出中, then 時間切れ: the implementation's API-17 is held until both are on screen.
  // ANTHROPIC_API_KEY is not set, so the real API would fail at once: every answer here is made up.
  let release: (status: number, code: string) => void = () => undefined;
  await impl.route(extractions, (route) => {
    release = (status, code) => void route.fulfill({ status, json: { error: { code, message: code, details: [] } } });
  });
  await mock.locator('[data-review-aid] select').selectOption('timeout');
  for (const page of [mock, impl]) await page.locator('[data-id="S-08.E-06"]').click();
  for (const page of [mock, impl]) await expect(page.locator('[data-id="S-08.E-08"]')).toBeVisible();
  await compare(mock, impl, 'TC-V-08', '抽出中');
  release(504, 'E-AI-TIMEOUT');
  for (const page of [mock, impl]) await expect(page.locator('[data-id="S-08.E-09"]')).toBeVisible();
  await compare(mock, impl, 'TC-V-08', '失敗-時間切れ');

  await impl.unrouteAll({ behavior: 'ignoreErrors' });
  await impl.route(extractions, (route) => route.fulfill({ status: 502, json: { error: { code: 'E-AI-FAILED', message: '', details: [] } } }));
  await mock.locator('[data-review-aid] select').selectOption('error');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-08.E-06"]').click();
    await expect(page.locator('[data-id="S-08.E-09"]')).toContainText('失敗しました');
  }
  await compare(mock, impl, 'TC-V-08', '失敗-エラー');

  // AI extraction turned off by an administrator while this screen was open (E-AI-DISABLED).
  await impl.unrouteAll({ behavior: 'ignoreErrors' });
  await impl.route(extractions, (route) => route.fulfill({ status: 400, json: { error: { code: 'E-AI-DISABLED', message: '', details: [] } } }));
  await impl.locator('[data-id="S-08.E-06"]').click();
  await expect(impl.locator('[data-id="S-08.E-09"]')).toContainText('無効です');
  await implOnly(impl, 'TC-V-08', '失敗-無効', '開いているあいだに AI 抽出が無効にされた（E-AI-DISABLED）');
});

async function newSessionTo08(mock: Page, impl: Page) {
  for (const page of [mock, impl]) {
    await page.getByLabel('開催日').fill('2026-10-20');
    await page.getByRole('textbox', { name: '原文' }).fill(raw);
    await page.locator('[data-id="S-07.E-08"]').click();
    await expect(page.locator('[data-id="S-08.E-05"]')).toBeVisible();
  }
}

test('TC-V-09 S-09', async ({ mock, impl }) => {
  // The first 定例 (9/22 in the mock): its 外した候補 is 「空調の不具合を総務にもう一度伝える」.
  await logInBoth(mock, impl, 'u1');
  await openMeeting(mock, impl, 'プロダクト定例');
  await openTab(mock, impl, '開催回');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-05.E-31"] > li').last().click();
    await expect(page.locator('[data-id="S-09.E-35"]')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-09', '初期・外した候補', 'プロダクト定例の最初の開催回');
  await walkStates(mock, impl, 'TC-V-09', '**/api/v1/sessions/*', ['読込中', 'エラー', '権限なし']);
});
