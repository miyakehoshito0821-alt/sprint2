// S-09 開催回の詳細 and the S-05 開催回 tab on the generated client (07 FE rows of TC-04-03,
// TC-06-06, TC-11-02, TC-11-06; J-03-3〜J-03-5 from S-05 to S-09). The API is MSW; people and
// meetings are SEED-BASE.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import type { Exclusion, Item, Meeting, SessionDetail, SessionSummary, UserRef } from '../../src/api/generated/model';
import { MeetingPage } from '../../src/pages/MeetingPage';
import { SessionDetailPage } from '../../src/pages/SessionDetailPage';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';

/** Typing a whole text key by key is slow; the content is pasted into the focused field. */
async function fill(user: ReturnType<typeof userEvent.setup>, field: HTMLElement, text: string) {
  await user.click(field);
  await user.paste(text);
}


const id = (n: number) => `0193a000-0000-7000-8000-00000000000${n}`;
const takahashi: UserRef = { id: id(8), name: '高橋 彩', isActive: true };
const tanaka: UserRef = { id: id(1), name: '田中 大輔', isActive: true };
const misaki: UserRef = { id: id(7), name: '中村 美咲', isActive: false };
const m1: Meeting = {
  id: '0193b000-0000-7000-8000-000000000001',
  name: 'プロダクト定例',
  endedAt: null,
  participants: [takahashi, { id: kenta.id, name: kenta.name, isActive: true }, misaki, tanaka],
};
const A = '5f0c0000-0000-4000-8000-00000000000a';
const session: SessionDetail = {
  id: A,
  meetingId: m1.id,
  heldOn: '2026-10-20',
  status: 'confirmed',
  participants: [takahashi, tanaka],
  confirmedBy: takahashi,
  confirmedAt: '2026-10-20T05:00:00Z',
  rawText: '田中: 今日の議題は…',
  candidates: [],
};

const item = (n: number, patch: Partial<Item>): Item => ({
  id: `0193d000-0000-7000-8000-00000000000${n}`,
  meetingId: m1.id,
  sessionId: A,
  originHeldOn: '2026-10-20',
  kind: 'decision',
  content: '',
  assignee: null,
  dueOn: null,
  progress: null,
  resolved: null,
  isOverdue: false,
  carryoverCount: 0,
  position: n,
  updatedBy: takahashi,
  updatedAt: '2026-10-20T05:00:00Z',
  ...patch,
});
const items: Item[] = [
  item(0, { content: 'リリース日は11月1日' }),
  item(1, { kind: 'todo', content: 'リリースノートの下書き', assignee: takahashi, dueOn: '2026-10-30', progress: 'todo' }),
  item(2, { kind: 'todo', content: '告知文の確認', assignee: misaki, dueOn: '2026-10-18', progress: 'doing', isOverdue: true }),
  item(3, { kind: 'open', content: '通知の文面は未定', resolved: false }),
  item(4, { kind: 'open', content: '配信の時間帯', resolved: true }),
];
const excluded: Exclusion[] = [{ id: 'e1', kind: 'todo', content: '重複した ToDo', excludedBy: takahashi, excludedAt: '2026-10-20T04:55:00Z' }];

function given({ meeting = m1, sessions = [] as SessionSummary[] } = {}) {
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })),
    http.get(`*/api/v1/meetings/${m1.id}`, () => HttpResponse.json({ meeting })),
    http.get(`*/api/v1/meetings/${m1.id}/sessions`, () => HttpResponse.json({ sessions })),
    http.get(`*/api/v1/sessions/${A}`, () => HttpResponse.json({ session })),
    http.get(`*/api/v1/sessions/${A}/items`, () => HttpResponse.json({ items })),
    http.get(`*/api/v1/sessions/${A}/excluded-candidates`, () => HttpResponse.json({ excluded })),
  );
}

const real = { s05: <MeetingPage />, s09: <SessionDetailPage /> };
const text = (dataId: string) => document.querySelector(`[data-id="${dataId}"]`)?.textContent ?? '';

describe('S-09', () => {
  it('shows who confirmed it and when (TC-11-02 FE)', async () => {
    given();
    renderApp(`/meetings/${m1.id}/sessions/${A}`, real);

    expect(await screen.findByRole('heading', { name: '10/20（火） の開催回' })).toBeInTheDocument();
    await waitFor(() => expect(text('S-09.E-02')).toBe('プロダクト定例 ・ 確定: 高橋 彩（2026-10-20 14:00）'));
  });

  it('lists the decisions, ToDo items and open items, and the excluded candidates (AC-11-8, R-10-4)', async () => {
    given();
    renderApp(`/meetings/${m1.id}/sessions/${A}`, real);
    await screen.findByText('リリース日は11月1日');

    const rows = [...document.querySelectorAll('[data-id="S-09.E-TASK-ROW"]')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent?.replace('\u200b', '')));
    expect(rows).toEqual([
      // 内容 (with the 期限切れ badge) / 担当者 / 期限 / 進捗 (the select shows its value)
      ['リリースノートの下書き', '高橋 彩', '10/30（金）', '未着手'],
      ['告知文の確認期限切れ', '中村 美咲（無効）', '10/18（日）', '進行中'],
    ]);
    expect(screen.getByText('通知の文面は未定')).toBeInTheDocument();
    expect(within(screen.getByText('配信の時間帯').closest('li')!).getByText('解決済み')).toBeInTheDocument();
    expect(text('S-09.E-35')).toContain('・重複した ToDo（高橋 彩・2026-10-20 13:55）');
  });

  it('has no delete on a confirmed session (TC-11-06 FE)', async () => {
    given();
    renderApp(`/meetings/${m1.id}/sessions/${A}`, real);
    await screen.findByText('リリース日は11月1日');

    expect(screen.queryByText(/削除/)).not.toBeInTheDocument();
  });

  it('shows the last update on each row and edits a decision content (TC-20-01 FE, S-09.E-12〜E-14)', async () => {
    given();
    const sent: unknown[] = [];
    server.use(
      http.patch('*/api/v1/items/:itemId', async ({ request, params }) => {
        const body = await request.json();
        sent.push({ itemId: params.itemId, body });
        return HttpResponse.json({ item: { ...items[0], content: '直した決定', updatedBy: takahashi, updatedAt: '2026-10-21T01:00:00Z' } });
      }),
    );
    renderApp(`/meetings/${m1.id}/sessions/${A}`, real);
    const user = userEvent.setup();
    await screen.findByText('リリース日は11月1日');
    const row = document.querySelector<HTMLElement>('[data-id="S-09.E-10"] + * [data-id="S-09.E-11"]')!;
    expect(row.querySelector('[data-id="S-09.E-14"]')?.textContent).toMatch(/^最終更新: .+・\d{4}-\d\d-\d\d \d\d:\d\d$/);

    await user.click(within(row).getByRole('button', { name: '内容を修正' }));
    const editor = document.querySelector<HTMLElement>('[data-id="S-09.E-12"]')!;
    const box = within(editor).getByRole('textbox', { name: '内容' });
    await user.clear(box);
    expect(within(editor).getByText('内容は空にできません。')).toBeInTheDocument(); // TC-20-03 FE
    expect(within(editor).getByRole('button', { name: '保存する' })).toBeDisabled();
    await user.type(box, '直した決定');
    await user.click(within(editor).getByRole('button', { name: '保存する' }));

    expect(await screen.findByText('内容を修正しました。')).toBeInTheDocument();
    expect(sent).toEqual([{ itemId: items[0].id, body: { content: '直した決定' } }]);
  });

  it('keeps the edit open and says why when the save fails', async () => {
    given();
    server.use(http.patch('*/api/v1/items/:itemId', () => apiError(500, 'E-INTERNAL')));
    renderApp(`/meetings/${m1.id}/sessions/${A}`, real);
    const user = userEvent.setup();
    await screen.findByText('リリース日は11月1日');

    await user.click(screen.getAllByRole('button', { name: '内容を修正' })[0]);
    const editor = document.querySelector<HTMLElement>('[data-id="S-09.E-12"]')!;
    await user.type(within(editor).getByRole('textbox', { name: '内容' }), '追記');
    await user.click(within(editor).getByRole('button', { name: '保存する' }));

    expect(await within(editor).findByText('読み込めませんでした。通信状態を確かめて、もう一度お試しください。')).toBeInTheDocument();
    expect(screen.queryByText('内容を修正しました。')).not.toBeInTheDocument();
  });

  it('shows the raw text as pasted in a closed panel (TC-22-01 FE, S-09.E-40・E-41)', async () => {
    given();
    renderApp(`/meetings/${m1.id}/sessions/${A}`, real);
    const user = userEvent.setup();
    await screen.findByText('リリース日は11月1日');

    const panel = document.querySelector<HTMLElement>('[data-id="S-09.E-40"]')!;
    expect(within(panel).getByText('この会議の参加者だけが読めます')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /原文/ })).toHaveAttribute('aria-expanded', 'false');
    await user.click(within(panel).getByRole('button', { name: /原文/ }));

    expect(within(panel).getByRole('button', { name: /原文/ })).toHaveAttribute('aria-expanded', 'true');
    expect(panel.querySelector('[data-id="S-09.E-41"]')?.textContent).toBe(session.rawText);
  });

  it('offers no extraction on a confirmed session (TC-18-03, AC-18-3)', async () => {
    given();
    renderApp(`/meetings/${m1.id}/sessions/${A}`, real);
    await screen.findByText('リリース日は11月1日');

    expect(screen.queryByRole('button', { name: 'もう一度抽出する' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'AI で抽出する' })).not.toBeInTheDocument();
  });

  it('says so for each empty kind, and shows no excluded section without exclusions', async () => {
    given();
    server.use(
      http.get(`*/api/v1/sessions/${A}/items`, () => HttpResponse.json({ items: [] })),
      http.get(`*/api/v1/sessions/${A}/excluded-candidates`, () => HttpResponse.json({ excluded: [] })),
    );
    renderApp(`/meetings/${m1.id}/sessions/${A}`, real);

    expect(await screen.findByText('この回の決定事項はありません。')).toBeInTheDocument();
    expect(screen.getByText('この回の ToDo はありません。')).toBeInTheDocument();
    expect(screen.getByText('この回の未決事項はありません。')).toBeInTheDocument();
    expect(document.querySelector('[data-id="S-09.E-35"]')).toBeNull();
  });

  it('shows 権限なし to a non-participant', async () => {
    given();
    server.use(http.get(`*/api/v1/sessions/${A}`, () => apiError(403, 'E-FORBIDDEN')));
    renderApp(`/meetings/${m1.id}/sessions/${A}`, real);

    expect(await screen.findByText('表示できません')).toBeInTheDocument();
  });
});

describe('S-05 開催回', () => {
  const confirmed: SessionSummary = { id: A, heldOn: '2026-10-20', status: 'confirmed', confirmedBy: takahashi, confirmedAt: '2026-10-20T05:00:00Z', createdBy: takahashi };

  it('shows the meeting from API-07 and lists the confirmed sessions; a row opens S-09', async () => {
    given({ sessions: [confirmed, { ...confirmed, id: 'older', heldOn: '2026-10-13', confirmedBy: tanaka, confirmedAt: '2026-10-13T06:30:00Z' }] });
    const router = renderApp(`/meetings/${m1.id}?tab=sessions`, real);
    const user = userEvent.setup();

    expect(await screen.findByRole('heading', { name: 'プロダクト定例' })).toBeInTheDocument();
    expect(screen.getByText('参加者 4 名')).toBeInTheDocument();
    await screen.findByText('10/13（火） の開催回');
    const list = document.querySelector<HTMLElement>('[data-id="S-05.E-31"]')!;
    expect([...list.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      '10/20（火） の開催回確定済み確定: 高橋 彩・2026-10-20 14:00',
      '10/13（火） の開催回確定済み確定: 田中 大輔・2026-10-13 15:30',
    ]);

    await user.click(within(list).getByText('10/20（火） の開催回'));

    expect(router.state.location.pathname).toBe(`/meetings/${m1.id}/sessions/${A}`);
    await waitFor(() => expect(text('S-09.E-02')).toContain('確定: 高橋 彩'));
  });

  const draft: SessionSummary = { id: 'draft-1', heldOn: '2026-10-27', status: 'draft', confirmedBy: null, confirmedAt: null, createdBy: tanaka };

  it('lists a draft with its badge and creator, with no delete on a confirmed row (F-19, TC-11-06 FE)', async () => {
    given({ sessions: [draft, confirmed] });
    renderApp(`/meetings/${m1.id}?tab=sessions`, real);

    await screen.findByText('10/27（火） の開催回');
    const rows = [...document.querySelectorAll<HTMLElement>('[data-id="S-05.E-31"] li')];
    expect(rows.map((li) => li.textContent)).toEqual([
      '10/27（火） の開催回下書き（確定前）作成: 田中 大輔。押すと続きから再開します。',
      '10/20（火） の開催回確定済み確定: 高橋 彩・2026-10-20 14:00',
    ]);
    expect(rows[0].querySelector('[data-id="S-05.E-32"]')).not.toBeNull();
    expect(within(rows[0]).getByRole('button', { name: '下書きを削除' })).toBeEnabled();
    expect(within(rows[1]).queryByRole('button', { name: '下書きを削除' })).not.toBeInTheDocument();
  });

  it('reopens a draft in S-08 (S-05.E-31)', async () => {
    given({ sessions: [draft] });
    const router = renderApp(`/meetings/${m1.id}?tab=sessions`, real);
    const user = userEvent.setup();

    await user.click(await screen.findByText('10/27（火） の開催回'));

    expect(router.state.location.pathname).toBe(`/meetings/${m1.id}/sessions/draft-1/review`);
  });

  it('deletes a draft with API-19 and lists the sessions again (TC-19-03 FE, AC-19-3)', async () => {
    let sessions = [draft, confirmed];
    const deleted: string[] = [];
    given();
    server.use(
      http.get(`*/api/v1/meetings/${m1.id}/sessions`, () => HttpResponse.json({ sessions })),
      http.delete('*/api/v1/sessions/:sessionId', ({ params }) => {
        deleted.push(String(params.sessionId));
        sessions = [confirmed];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const router = renderApp(`/meetings/${m1.id}?tab=sessions`, real);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: '下書きを削除' }));

    await waitFor(() => expect(screen.queryByText('10/27（火） の開催回')).not.toBeInTheDocument());
    expect(deleted).toEqual(['draft-1']);
    expect(router.state.location.pathname).toBe(`/meetings/${m1.id}`); // the row was not opened
    expect(screen.getByText('10/20（火） の開催回')).toBeInTheDocument();
  });

  it.each([
    [403, 'E-FORBIDDEN'],
    [409, 'E-SESSION-CONFIRMED'],
  ])('lists the sessions again when API-19 says %i %s (05 API-19)', async (status, code) => {
    let sessions = [draft];
    given();
    server.use(
      http.get(`*/api/v1/meetings/${m1.id}/sessions`, () => HttpResponse.json({ sessions })),
      http.delete('*/api/v1/sessions/:sessionId', () => {
        sessions = code === 'E-FORBIDDEN' ? [] : [{ ...draft, status: 'confirmed', confirmedBy: tanaka, confirmedAt: '2026-10-27T06:00:00Z' }];
        return apiError(status, code);
      }),
    );
    renderApp(`/meetings/${m1.id}?tab=sessions`, real);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: '下書きを削除' }));

    await waitFor(() => expect(screen.queryByText('下書き（確定前）')).not.toBeInTheDocument());
    expect(text('S-05.E-STATE-ERROR')).toBe('');
  });

  it('shows E-STATE-ERROR when a delete fails otherwise and keeps the draft', async () => {
    given({ sessions: [draft] });
    server.use(http.delete('*/api/v1/sessions/:sessionId', () => apiError(500, 'E-INTERNAL')));
    renderApp(`/meetings/${m1.id}?tab=sessions`, real);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: '下書きを削除' }));

    await waitFor(() => expect(text('S-05.E-STATE-ERROR')).toBe('読み込めませんでした。通信状態を確かめて、もう一度お試しください。'));
    expect(screen.getByText('10/27（火） の開催回')).toBeInTheDocument();
  });

  it('says there are no sessions yet', async () => {
    given();
    renderApp(`/meetings/${m1.id}?tab=sessions`, real);

    expect(await screen.findByText('開催回はまだありません')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '新しい開催回（議事メモを取り込む）' })).toBeEnabled();
  });

  it('cannot start a session in an ended meeting (TC-06-06 FE)', async () => {
    given({ meeting: { ...m1, endedAt: '2026-10-25T00:00:00Z' } });
    renderApp(`/meetings/${m1.id}?tab=sessions`, real);

    expect(await screen.findByRole('button', { name: '新しい開催回（議事メモを取り込む）' })).toBeDisabled();
    expect(screen.getByText('終了した会議には、新しい開催回を作れません。')).toBeInTheDocument();
  });

  // TC-04-03 (AC-04-2): S-05's URL opened directly by a non-participant, API-07 answering 403. The
  // URL with no tab is S-05 as App.tsx routes /meetings/:meetingId; the 開催回 tab is kept too
  it.each([`/meetings/${m1.id}`, `/meetings/${m1.id}?tab=sessions`])(
    'shows 権限なし to a non-participant (API-07 403, TC-04-03): %s',
    async (path) => {
      given();
      server.use(http.get(`*/api/v1/meetings/${m1.id}`, () => apiError(403, 'E-FORBIDDEN')));
      renderApp(path, real);

      expect(await screen.findByText('表示できません')).toBeInTheDocument();
      const frame = document.querySelector('[data-id="S-05.E-STATE-FORBIDDEN"]');
      expect(frame).not.toBeNull();
      // 03 S-05 の状態表「権限なし」
      expect(within(frame as HTMLElement).getByText('表示できません')).toBeInTheDocument();
      expect(
        within(frame as HTMLElement).getByText(
          'この会議の参加者ではないため、議事録・ToDo・原文は表示できません。参加が必要な場合は、会議の PM に参加者への追加を依頼してください。',
        ),
      ).toBeInTheDocument();
    },
  );
});

it('goes from S-05 through S-07 and S-08 to S-09 (J-03-3〜J-03-5)', async () => {
  given();
  let created: string | null = null;
  let confirmed = false;
  server.use(
    http.get('*/api/v1/settings/ai-extraction', () => HttpResponse.json({ enabled: false, updatedBy: null, updatedAt: null })),
    // S-07 creates the draft (API-14), S-08 reads it (API-13) and confirms it (API-33)
    http.post(`*/api/v1/meetings/${m1.id}/sessions`, async ({ request }) => {
      created = ((await request.json()) as { sessionId: string }).sessionId;
      return HttpResponse.json({ sessionId: created }, { status: 201 });
    }),
    http.post('*/api/v1/sessions/:sessionId/confirm', ({ params }) => {
      confirmed = true;
      return HttpResponse.json({ sessionId: params.sessionId });
    }),
    http.get('*/api/v1/sessions/:sessionId', ({ params }) =>
      HttpResponse.json({
        session: confirmed ? { ...session, id: params.sessionId } : { ...session, id: params.sessionId, status: 'draft', confirmedBy: null, confirmedAt: null },
      }),
    ),
    http.get('*/api/v1/sessions/:sessionId/items', () => HttpResponse.json({ items: [items[0]] })),
    http.get('*/api/v1/sessions/:sessionId/excluded-candidates', () => HttpResponse.json({ excluded: [] })),
  );
  const router = renderApp(`/meetings/${m1.id}?tab=sessions`, real);
  const user = userEvent.setup();

  await user.click(await screen.findByRole('button', { name: '新しい開催回（議事メモを取り込む）' }));
  fireEvent.change(await screen.findByLabelText(/開催日/), { target: { value: '2026-10-20' } });
  await user.click(screen.getByLabelText('原文'));
  await user.paste('田中: リリース日は11月1日にします。');
  await user.click(screen.getByRole('button', { name: '取り込んで候補の確認へ' }));
  await user.click(await screen.findByRole('button', { name: '決定事項の候補を追加' }));
  await fill(user, screen.getByLabelText(/内容/), 'リリース日は11月1日');
  await user.click(screen.getByRole('button', { name: '確定する' }));

  expect(await screen.findByRole('heading', { name: '10/20（火） の開催回' })).toBeInTheDocument();
  expect(await screen.findByText('リリース日は11月1日')).toBeInTheDocument();
  expect(router.state.location.pathname).toBe(`/meetings/${m1.id}/sessions/${created}`);
  await waitFor(() => expect(text('S-09.E-02')).toContain('確定: 高橋 彩'));
}, 15_000); // a whole screen flow (see LONG_FLOW_MS in review-session.test.tsx)
