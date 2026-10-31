// TC-N-01 (N-01): with V9's volume (8 users, 10 meetings, 300 sessions, 3,000 items of which 1,500
// ToDo), open S-03, S-04 and S-05's three tabs five times each and time it from the navigation to
// the last row of the list being drawn. Each screen's median must be 2 seconds or less. The
// medians are printed and attached to the report, to be recorded in 07 §5.
import { expect, type Page, test } from '@playwright/test';
import { goTo, logIn, meetingCard, reseed } from './support';

const RUNS = 5;
const LIMIT_MS = 2000;

test.beforeAll(() => reseed('--volume'));
test.afterAll(() => reseed());

async function time(page: Page, url: string, lastRow: string): Promise<number> {
  const started = Date.now();
  await page.goto(url);
  await expect(page.locator(lastRow).last()).toBeVisible();
  return Date.now() - started;
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

test('the lists show within 2 seconds with V9 volume (TC-N-01)', async ({ page }) => {
  test.setTimeout(180_000);
  await logIn(page, 'U1');
  await goTo(page, '会議');
  await meetingCard(page, 'プロダクト定例').click();
  const meeting = new URL(page.url()).pathname;

  const screens: [string, string, string][] = [
    ['S-03 自分の ToDo', '/todos', '[data-id="S-03.E-TASK-ROW"]'],
    ['S-04 会議', '/meetings', '[data-id="S-04.E-02"]'],
    ['S-05 次回会議前の確認', `${meeting}?tab=review`, '[data-id="S-05.TAB-REVIEW.E-TASK-ROW"]'],
    ['S-05 タスク状況', `${meeting}?tab=status`, '[data-id="S-05.TAB-STATUS.E-TASK-ROW"]'],
    ['S-05 開催回', `${meeting}?tab=sessions`, '[data-id="S-05.E-31"] li'],
  ];
  const results: string[] = [];
  for (const [name, url, lastRow] of screens) {
    const runs: number[] = [];
    for (let i = 0; i < RUNS; i++) runs.push(await time(page, url, lastRow));
    const m = median(runs);
    results.push(`${name}: median ${m} ms (${runs.join(', ')})`);
    expect.soft(m, `${name} median`).toBeLessThanOrEqual(LIMIT_MS);
  }
  console.log(['TC-N-01', ...results].join('\n'));
  test.info().annotations.push({ type: 'TC-N-01', description: results.join(' / ') });
});
