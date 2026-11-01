// TC-E2E-03: J-03-3 → J-03-4 → J-03-5. U8 (no role) pastes a fictional sample, which creates a
// draft, enters three candidates by hand, excludes one, saves the draft and opens it again
// (TC-19-01, AC-19-1), and confirms (AC-06-9, AC-09-1, AC-10-4, AC-11-2).
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { checkA11y, goTo, logIn, meetingCard, reseed } from './support';

const RAW_TEXT = readFileSync('../docs/samples/プロダクト定例_2026-10-20.txt', 'utf-8');

test.beforeAll(() => reseed());

test('the minute taker imports the minutes and confirms the session (TC-E2E-03)', async ({ page }) => {
  await logIn(page, 'U8');

  // J-03-3: S-05 → S-07, paste and import (creates the draft, F-19)
  await goTo(page, '会議');
  await meetingCard(page, 'プロダクト定例').click();
  await page.getByRole('tab', { name: '開催回' }).click();
  await page.getByRole('button', { name: '新しい開催回（議事メモを取り込む）' }).click();
  await expect(page.getByText('AI 抽出は無効です。')).toBeVisible();
  await checkA11y(page, 'S-07');
  await page.getByLabel('開催日').fill('2026-10-20');
  await page.getByLabel('原文').fill(RAW_TEXT);
  await page.getByRole('button', { name: '取り込んで候補の確認へ' }).click();

  // J-03-4: three candidates by hand, one of them excluded
  await expect(page.getByRole('heading', { name: '候補の確認・確定' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'AI で抽出する' })).toBeDisabled();
  const cards = page.locator('[data-id="S-08.E-20"]');
  await page.getByRole('button', { name: '決定事項の候補を追加' }).click();
  await cards.nth(0).getByLabel('内容').fill('E2E: 告知は11月2日に出す');
  await page.getByRole('button', { name: 'ToDoの候補を追加' }).click();
  await cards.nth(1).getByLabel('内容').fill('E2E: 告知文を用意する');
  await cards.nth(1).getByRole('combobox', { name: '担当者（必須）' }).click();
  await page.getByRole('option', { name: '高橋 彩' }).click();
  await page.getByRole('button', { name: '未決事項の候補を追加' }).click();
  await cards.nth(2).getByLabel('内容').fill('E2E: 重複している未決事項');
  await checkA11y(page, 'S-08');
  await cards.nth(2).getByRole('button', { name: '不要として外す' }).click();

  // F-19: save the draft, then open it again from S-05's draft row; what was entered is there
  await page.getByRole('button', { name: '下書き保存' }).click();
  await expect(page.getByText(/下書きを保存しました（\d\d:\d\d）。/)).toBeVisible();
  await page.getByRole('button', { name: '会議に戻る' }).click();
  await page.getByRole('tab', { name: '開催回' }).click();
  await expect(page.getByText('下書き（確定前）')).toBeVisible();
  await page.getByText('10/20（火） の開催回').click();
  await expect(page.getByRole('heading', { name: '候補の確認・確定' })).toBeVisible();
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0).getByLabel('内容')).toHaveValue('E2E: 告知は11月2日に出す');
  await expect(cards.nth(1).getByLabel('内容')).toHaveValue('E2E: 告知文を用意する');
  await expect(page.locator('[data-id="S-08.E-30"]')).toContainText('E2E: 重複している未決事項');

  // J-03-5: confirm, then S-09 shows who confirmed it and what was excluded
  await page.getByRole('button', { name: '確定する' }).click();
  await expect(page.getByRole('heading', { name: '10/20（火） の開催回' })).toBeVisible();
  await expect(page.locator('[data-id="S-09.E-02"]')).toContainText('プロダクト定例 ・ 確定: 高橋 彩（');
  await expect(page.getByText('E2E: 告知は11月2日に出す')).toBeVisible();
  await expect(page.getByRole('row', { name: /E2E: 告知文を用意する/ })).toContainText('高橋 彩');
  await expect(page.locator('[data-id="S-09.E-35"]')).toContainText('・E2E: 重複している未決事項（高橋 彩・');
  await checkA11y(page, 'S-09');
});
