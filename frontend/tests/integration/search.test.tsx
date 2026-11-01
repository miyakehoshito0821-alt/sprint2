// S-10 検索 and NAV.E-03 on the generated client (07 FE rows of TC-21-03・04, F-21, F-25). NAV shows
// 検索 and /search is S-10 (TC-SC-01 is gone with Scope 2, 07 §0.5). The API is MSW.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { expect, it } from 'vitest';
import type { SearchResult } from '../../src/api/generated/model';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';

const m1 = { id: '0193b000-0000-7000-8000-000000000001', name: 'プロダクト定例' };
const m3 = { id: '0193b000-0000-7000-8000-000000000003', name: '通知告知打ち合わせ' };
const result = (n: number, patch: Partial<SearchResult> = {}): SearchResult => ({
  itemId: `0193d000-0000-7000-8000-${String(n).padStart(12, '0')}`,
  kind: 'decision',
  content: `結果 ${n}`,
  meeting: m1,
  session: { id: '5f0c0000-0000-4000-8000-00000000000a', heldOn: '2026-10-20' },
  ...patch,
});

/** Records the API-26 queries; answers `answer` (all results unless told otherwise). */
function given(answer: (url: URL) => Response = () => HttpResponse.json({ results: [result(1)], truncated: false })) {
  const asked: Record<string, string>[] = [];
  const summary = (m: typeof m1) => ({ ...m, endedAt: null, participantCount: 3, openTodoCount: 0, overdueTodoCount: 0, unresolvedOpenCount: 0 });
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })),
    http.get('*/api/v1/meetings', () => HttpResponse.json({ meetings: [summary(m1), summary(m3)] })),
    http.get('*/api/v1/search', ({ request }) => {
      const url = new URL(request.url);
      asked.push(Object.fromEntries(url.searchParams));
      return answer(url);
    }),
  );
  return asked;
}

it('shows 検索 in NAV, which opens S-10 (NAV.E-03, F-21)', async () => {
  given();
  const router = renderApp('/todos');
  const user = userEvent.setup();

  const nav = await screen.findByRole('navigation', { name: 'メインメニュー' });
  expect(within(nav).getByText('自分の ToDo')).toBeInTheDocument();
  await user.click(within(nav).getByText('検索'));

  expect(await screen.findByRole('heading', { name: '検索' })).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/search');
});

it('starts with an empty keyword and lists every item (03 S-10 初期, TC-21-05 FE)', async () => {
  const asked = given();
  renderApp('/search');

  expect(await screen.findByText('結果 1')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'キーワード' })).toHaveValue('');
  expect(asked[0]).toEqual({});
  expect(document.querySelector('[data-id="S-10.E-05"]')?.textContent).toBe('1 件');
  expect(document.querySelector('[data-id="S-10.E-08"]')).toBeNull();
});

it('searches as the conditions change, sending only those that are set (F-25)', async () => {
  const asked = given();
  renderApp('/search');
  const user = userEvent.setup();
  await screen.findByText('結果 1');

  await user.type(screen.getByRole('textbox', { name: 'キーワード' }), '告知');
  await user.click(screen.getByRole('combobox', { name: '会議' }));
  await user.click(await screen.findByRole('option', { name: '通知告知打ち合わせ' }));

  await waitFor(() => expect(asked[asked.length - 1]).toEqual({ q: '告知', meetingId: m3.id }));
});

it('opens the session of a result (TC-21-03 FE, AC-21-3)', async () => {
  given(() => HttpResponse.json({ results: [result(1, { kind: 'todo', content: '告知文', meeting: m3 })], truncated: false }));
  const router = renderApp('/search');
  const user = userEvent.setup();

  const row = await screen.findByText('告知文');
  expect(screen.getByText('通知告知打ち合わせ ・ 開催回を開く')).toBeInTheDocument();
  await user.click(row);

  expect(router.state.location.pathname).toBe(`/meetings/${m3.id}/sessions/5f0c0000-0000-4000-8000-00000000000a`);
});

it('says 200 were shown when there were more (TC-21-04 FE, S-10.E-08)', async () => {
  given(() => HttpResponse.json({ results: Array.from({ length: 200 }, (_, n) => result(n)), truncated: true }));
  renderApp('/search');

  expect(await screen.findByText('200件を超えたため、新しい順に200件を表示しています。キーワードや期間で絞り込んでください。')).toBeInTheDocument();
  expect(document.querySelector('[data-id="S-10.E-05"]')?.textContent).toBe('200 件');
});

it('says nothing was found (03 S-10 空)', async () => {
  given(() => HttpResponse.json({ results: [], truncated: false }));
  renderApp('/search');

  expect(await screen.findByText('見つかりませんでした')).toBeInTheDocument();
  expect(screen.getByText('キーワードを短くするか、会議・期間の条件を外してみてください。')).toBeInTheDocument();
});

it('shows E-STATE-ERROR when API-26 fails', async () => {
  given(() => apiError(500, 'E-INTERNAL'));
  renderApp('/search');

  expect(await screen.findByText('読み込めませんでした。通信状態を確かめて、もう一度お試しください。')).toBeInTheDocument();
});
