// The Scope 2 states of 07 §4b (tasks 28b–35): the states that only Scope 2 can reach. What Scope 2
// adds to a state Scope 1 already had (NAV.E-03, the carry-over badges, S-05's filters, S-06's
// 会議の終了, S-07's draft, S-11's call names and buttons, S-14's content, S-01.E-07's wording) is
// on the screenshots of v01–v14.
//   TC-V-04 S-04 終了した会議 · TC-V-05 S-05 開催回タブの下書き・絞り込み・終了した会議 ·
//   TC-V-06 S-06 終了の確認・終了済み · TC-V-08 S-08 下書きの再開・下書き保存・再抽出の確認 ·
//   TC-V-09 S-09 内容の修正・原文 · TC-V-10 S-10 検索 (初期・空・読込中・エラー・件数の上限) ·
//   TC-V-11 S-11 追加・仮パスワードの表示 (追加・再発行)・呼ばれ方 · TC-V-12 S-12 終了
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { reseed } from '../support';
import { type Answer, compare, expect, implGet, implOnly, logInBoth, mockState, navBoth, openMeeting, openTab, test } from './support';

const raw = readFileSync('../docs/samples/プロダクト定例_2026-10-20.txt', 'utf8');

test.beforeEach(() => reseed('--mock'));

/** The mock's 確認用メニュー floats over S-08's bottom bar; tests that do not use it hide it. */
const hideReviewAids = (mock: Page) => mock.addStyleTag({ content: '[data-review-aid] { display: none !important; }' });

test('TC-V-04・05・06・12 会議の終了', async ({ mock, impl }) => {
  // システム管理者 伊藤 翔 ends 全体会 (he takes part in it) from S-06.
  await logInBoth(mock, impl, 'u6');
  await openMeeting(mock, impl, '全体会');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-05.E-02"]').click();
    await expect(page.locator('[data-id="S-06.E-05"]')).toBeVisible();
    await page.locator('[data-id="S-06.E-05"]').click();
    await expect(page.locator('[data-id="S-06.E-06"]').getByRole('dialog')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-06', '終了の確認', 'システム管理者 伊藤 翔、全体会');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-06.E-07"]').click();
    await expect(page.locator('[data-id="S-06.E-04"]')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await compare(mock, impl, 'TC-V-06', '終了済み', '「終了する」のあと。実装は 03 S-06 の「成功」（設定を保存しました。）も出す');

  await navBoth(mock, impl, '会議');
  for (const page of [mock, impl]) await expect(page.locator('[data-id="S-04.E-11"]')).toBeVisible();
  await compare(mock, impl, 'TC-V-04', '終了した会議', '全体会が「終了した会議」に移る');

  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-04.E-02"]').filter({ hasText: '全体会' }).click();
    await expect(page.getByRole('tab', { name: '開催回' })).toBeVisible();
    await page.getByRole('tab', { name: '開催回' }).click();
  }
  await impl.waitForLoadState('networkidle');
  await compare(mock, impl, 'TC-V-05', '開催回-終了した会議', '全体会。新しい開催回は作れない');

  await navBoth(mock, impl, '会議の設定');
  for (const page of [mock, impl]) await expect(page.locator('[data-id="S-12.E-03"]').first()).toBeVisible();
  await compare(mock, impl, 'TC-V-12', '終了', '全体会の状態が「終了」');
});

test('TC-V-05・08 下書き', async ({ mock, impl }) => {
  // 通知告知打ち合わせ has the draft of 10/15 (made by 佐藤 健太); PM 田中 大輔 takes part.
  await logInBoth(mock, impl, 'u1');
  await openMeeting(mock, impl, '通知告知打ち合わせ');
  await openTab(mock, impl, '開催回');
  for (const page of [mock, impl]) await expect(page.locator('[data-id="S-05.E-32"]')).toBeVisible();
  await compare(mock, impl, 'TC-V-05', '開催回-下書き', '通知告知打ち合わせ。10/15 が下書き（確定前）');

  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-05.E-32"]').click();
    await expect(page.locator('[data-id="S-08.E-05"]')).toBeVisible();
  }
  await impl.waitForLoadState('networkidle');
  await compare(mock, impl, 'TC-V-08', '下書きの再開', '保存した候補4件（AI の推定の印つき）で開く');

  await hideReviewAids(mock);
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-08.E-43"]').click();
    await expect(page.locator('[data-id="S-08.E-41"]')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-08', '下書き保存', '「下書き保存」のあと');
});

test('TC-V-08 再抽出の確認', async ({ mock, impl }) => {
  // E-07 needs AI extraction on: システム管理者 伊藤 翔 turns it on (S-13), then makes a session.
  await logInBoth(mock, impl, 'u6');
  await navBoth(mock, impl, 'AI 抽出');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-13.E-01"] input').click();
    await page.locator('[data-id="S-13.E-05"]').click();
    await expect(page.getByText('AI 抽出は有効です', { exact: true })).toBeVisible();
  }
  await openMeeting(mock, impl, 'プロダクト定例');
  await openTab(mock, impl, '開催回');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-05.E-30"]').click();
    await page.getByLabel('開催日').fill('2026-10-20');
    await page.getByRole('textbox', { name: '原文' }).fill(raw);
    await page.locator('[data-id="S-07.E-08"]').click();
    await expect(page.locator('[data-id="S-08.E-05"]')).toBeVisible();
  }
  // E-07 appears once there are AI candidates. The mock's extraction succeeds by default with the
  // candidates it keeps for this sample (samples.ts at 78ae841); the implementation has no API key,
  // so its API-17 answers the same five, the assignees looked up by name (API-05).
  const people: { id: string; name: string }[] = (await (await impl.request.get('/api/v1/users')).json()).users;
  const idOf = (name: string) => people.find((p) => p.name === name)!.id;
  const todo = (content: string, assignee: string | null) => ({
    kind: 'todo',
    content,
    assigneeId: assignee && idOf(assignee),
    dueOn: null,
    aiAssigneeUnconfirmed: assignee !== null,
    aiDueUnconfirmed: false,
    source: 'ai',
  });
  await impl.route('**/api/v1/meetings/*/extractions', (route) =>
    route.fulfill({
      json: {
        candidates: [
          todo('リリースの前日に、みんなで動作確認する時間の段取りをする', '鈴木 一郎'),
          todo('ほかの画面もエラー表示が崩れていないか見る（できたら）', '伊藤 翔'),
          todo('リリース後のお客さん向けの案内を準備する', '中村 美咲'),
          todo('通知の動作テストの計画（画面分）を仕上げる', '鈴木 一郎'),
          todo('法務の木村さんからの回答を受けて、通知の文言を確定する', null),
        ],
      },
    }),
  );
  await hideReviewAids(mock);
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-08.E-06"]').click();
    await page.locator('[data-id="S-08.E-07"]').click();
    await expect(page.locator('[data-id="S-08.E-50"]').getByRole('dialog')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-08', '再抽出の確認', '一度抽出したあとで「もう一度抽出する」を押したとき。実装の抽出の応答はモックの見本と同じ5件を返すように差し替えた（API キーなし）');
});

test('TC-V-09 内容の修正と原文', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u1');
  await openMeeting(mock, impl, 'プロダクト定例');
  await openTab(mock, impl, '開催回');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-05.E-31"] > li').last().click();
    await expect(page.locator('[data-id="S-09.E-35"]')).toBeVisible();
    await page.locator('[data-id="S-09.E-13"]').first().click();
    await expect(page.locator('[data-id="S-09.E-12"]')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-09', '内容の修正', '最初の決定事項の「内容を修正」を押したとき');

  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-09.E-12"]').getByRole('button', { name: 'やめる' }).click();
    await page.locator('[data-id="S-09.E-40"]').getByText('原文', { exact: true }).click();
    await expect(page.locator('[data-id="S-09.E-41"]')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-09', '原文', '「原文」を開いたとき');
});

/** S-10 with the mock's sample keyword 「通知」 typed into the implementation (03: it starts empty). */
async function searchFor(impl: Page) {
  await impl.locator('[data-id="S-10.E-01"] input').fill('通知');
}

test('TC-V-10 S-10', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u1');
  await navBoth(mock, impl, '検索');
  await searchFor(impl);
  for (const page of [mock, impl]) await expect(page.locator('[data-id="S-10.E-06"]')).toBeVisible();
  await impl.waitForLoadState('networkidle');
  await compare(mock, impl, 'TC-V-10', '初期', 'キーワード「通知」（モックの見本の値。実装の初期値は空なので入力した）');

  const states: [label: '空' | '読込中' | 'エラー', answer: Answer, shown: string][] = [
    ['空', (body) => ({ ...body, results: [], truncated: false }), 'S-10.E-STATE-EMPTY'],
    ['読込中', 'loading', 'S-10.E-STATE-LOADING'],
    ['エラー', 'error', 'S-10.E-STATE-ERROR'],
  ];
  for (const [label, answer, shown] of states) {
    await mockState(mock, label);
    await implGet(impl, '**/api/v1/search**', answer);
    await impl.reload();
    await searchFor(impl);
    await impl.locator(`[data-id="${shown}"]`).waitFor({ timeout: 20_000 });
    await compare(mock, impl, 'TC-V-10', label);
    await impl.unrouteAll({ behavior: 'ignoreErrors' });
  }

  // 件数の上限 (E-08): the mock's data never has more than 200 results.
  await mockState(mock, '初期');
  await implGet(impl, '**/api/v1/search**', (body) => ({ ...body, truncated: true }));
  await impl.reload();
  await searchFor(impl);
  await expect(impl.locator('[data-id="S-10.E-08"]')).toBeVisible();
  await implOnly(impl, 'TC-V-10', '件数の上限', '200件を超えたとき（API-26 の truncated を true にした応答）');
});

test('TC-V-11 S-11 追加・再発行・呼ばれ方', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u6');
  await navBoth(mock, impl, '利用者');
  for (const page of [mock, impl]) {
    await expect(page.locator('[data-id="S-11.E-04"]').first()).toBeVisible();
    await page.locator('[data-id="S-11.E-01"]').click();
    await expect(page.locator('[data-id="S-11.E-10"]').getByRole('dialog')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-11', '追加のダイアログ');

  // A fictional person (docs/design/sample-data.md: example.com only).
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-11.E-11"] input').fill('小林 優');
    await page.locator('[data-id="S-11.E-12"] input').fill('kobayashi@example.com');
    await page.locator('[data-id="S-11.E-13"]').click();
    await expect(page.locator('[data-id="S-11.E-21"]')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-11', '仮パスワードの表示-追加', '小林 優を追加したあと。仮パスワードはモックが固定の見本、実装は生成した値');
  for (const page of [mock, impl]) {
    await page.getByRole('button', { name: '伝えたので閉じる' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }

  const kenta = (page: Page) => page.locator('[data-id="S-11.E-04"]').filter({ hasText: '佐藤 健太' });
  for (const page of [mock, impl]) {
    await kenta(page).locator('[data-id="S-11.E-08"]').click();
    await expect(page.locator('[data-id="S-11.E-21"]')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-11', '仮パスワードの表示-再発行', '佐藤 健太の「仮パスワードを再発行」のあと');
  for (const page of [mock, impl]) {
    await page.getByRole('button', { name: '伝えたので閉じる' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await kenta(page).locator('[data-id="S-11.E-15"]').click();
    await expect(page.locator('[data-id="S-11.E-30"]').getByRole('dialog')).toBeVisible();
  }
  await compare(mock, impl, 'TC-V-11', '呼ばれ方の変更', '佐藤 健太の「呼ばれ方を変更」を押したとき');
});

test('TC-V-05 タスク状況の絞り込み', async ({ mock, impl }) => {
  await logInBoth(mock, impl, 'u1');
  await openMeeting(mock, impl, 'プロダクト定例');
  await openTab(mock, impl, 'タスク状況');
  for (const page of [mock, impl]) {
    await page.locator('[data-id="S-05.E-21"]').getByRole('combobox').click();
    await page.getByRole('option', { name: '佐藤 健太', exact: true }).click();
    await expect(page.getByRole('option')).toHaveCount(0);
  }
  await compare(mock, impl, 'TC-V-05', 'タスク状況-絞り込み', '担当者を佐藤 健太に絞ったとき');
});
