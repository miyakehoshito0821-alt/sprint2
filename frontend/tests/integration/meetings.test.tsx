// F-04・F-05 会議体と参加者 and F-24 会議体の終了 on the generated client: S-04, S-06, S-12 (07
// TC-04-07, TC-05-01〜04, TC-05-07 FE, and F-24's E-03〜E-07 and E-11). The API is MSW; people and meetings are the fictional SEED-BASE.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import type { Me, Meeting, UserRef } from '../../src/api/generated/model';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';


const id = (n: number) => `0193a000-0000-7000-8000-00000000000${n}`;
const tanaka: Me = { ...kenta, id: id(1), name: '田中 大輔', email: 'tanaka@example.com', isPm: true };
const ito: Me = { ...kenta, id: id(6), name: '伊藤 翔', email: 'ito@example.com', isAdmin: true };
const ref = (me: Me, isActive = true): UserRef => ({ id: me.id, name: me.name, isActive });
const megumi: UserRef = { id: id(3), name: '佐藤 めぐみ', isActive: true };
const misaki: UserRef = { id: id(7), name: '中村 美咲', isActive: false };
const users = [ref(ito), megumi, ref(kenta), misaki, ref(tanaka)];
const m3: Meeting = {
  id: '0193b000-0000-7000-8000-000000000003',
  name: '通知告知打ち合わせ',
  endedAt: null,
  participants: [megumi, ref(kenta), ref(tanaka)],
};

function given(me: Me) {
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json({ user: me })),
    http.get('*/api/v1/users', () => HttpResponse.json({ users })),
  );
}

describe('S-04', () => {
  it('lists the meetings with the counts from API-06, without 新しい会議 for a member (TC-05-02)', async () => {
    given(kenta);
    server.use(
      http.get('*/api/v1/meetings', () =>
        HttpResponse.json({
          meetings: [
            { id: m3.id, name: m3.name, endedAt: null, participantCount: 4, openTodoCount: 3, overdueTodoCount: 1, unresolvedOpenCount: 2 },
          ],
        }),
      ),
    );
    renderApp('/meetings');

    const card = await screen.findByText('通知告知打ち合わせ');
    const text = card.closest('[data-id="S-04.E-02"]')?.textContent;
    expect(text).toContain('参加者 4 名');
    expect(text).toContain('未完了の ToDo 3 件');
    expect(text).toContain('期限切れ 1 件');
    expect(text).toContain('未解決の未決事項 2 件');
    expect(screen.queryByRole('button', { name: '新しい会議' })).not.toBeInTheDocument();
    expect(document.querySelector('[data-id="S-04.E-03"]')).toBeNull();
    expect(screen.queryByText('終了した会議')).not.toBeInTheDocument();
  });

  it('lists an ended meeting under 終了した会議 with the 終了 badge (F-24, S-04.E-03, E-11)', async () => {
    given(kenta);
    const card = (mid: string, name: string, endedAt: string | null) => ({ id: mid, name, endedAt, participantCount: 8, openTodoCount: 1, overdueTodoCount: 0, unresolvedOpenCount: 0 });
    server.use(
      http.get('*/api/v1/meetings', () =>
        HttpResponse.json({
          meetings: [card(m3.id, m3.name, '2026-10-19T01:00:00Z'), card(id(9), 'プロダクト定例', null)],
        }),
      ),
    );
    renderApp('/meetings');

    const active = await screen.findByText('プロダクト定例');
    expect(active.closest('[data-id="S-04.E-01"]')).not.toBeNull();
    expect(active.closest('[data-id="S-04.E-02"]')?.querySelector('[data-id="S-04.E-03"]')).toBeNull();
    const heading = screen.getByText('終了した会議');
    expect(heading).toHaveAttribute('data-id', 'S-04.E-11');
    const ended = screen.getByText('通知告知打ち合わせ').closest<HTMLElement>('[data-id="S-04.E-02"]')!;
    expect(ended.closest('[data-id="S-04.E-01"]')).toBeNull();
    expect(within(ended).getByText('終了').closest('[data-id="S-04.E-03"]')).not.toBeNull();
  });

  it('creates a meeting with API-08 and opens it (TC-05-01)', async () => {
    given(tanaka);
    let body: unknown = null;
    server.use(
      http.get('*/api/v1/meetings', () => HttpResponse.json({ meetings: [] })),
      http.post('*/api/v1/meetings', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ meeting: { ...m3, name: '新機能打ち合わせ' } }, { status: 201 });
      }),
    );
    const router = renderApp('/meetings');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: '新しい会議' }));
    await user.type(screen.getByLabelText(/会議の名前/), '新機能打ち合わせ');
    await user.click(await screen.findByLabelText('佐藤 めぐみ'));
    expect(screen.getByLabelText('中村 美咲（無効のため追加できません）')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '作成する' }));

    expect(await screen.findByText('S-05')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/meetings/${m3.id}`);
    expect(body).toEqual({ name: '新機能打ち合わせ', participantIds: [tanaka.id, megumi.id] });
  });

  it.each([
    ['name', 'required', '会議の名前を入力してください。'], // TC-05-03 (a)
    ['participantIds', 'min_items', '参加者を1名以上選んでください。'], // TC-05-03 (b)
    ['participantIds', 'inactive_user', '無効の利用者は参加者に追加できません。'], // TC-05-07
    ['participantIds', 'unknown_user', '読み込めませんでした。通信状態を確かめて、もう一度お試しください。'],
  ])('shows E-08 for %s %s', async (field, rule, message) => {
    given(tanaka);
    server.use(
      http.get('*/api/v1/meetings', () => HttpResponse.json({ meetings: [] })),
      http.post('*/api/v1/meetings', () => apiError(400, 'E-VALIDATION', [{ field, rule }])),
    );
    renderApp('/meetings');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: '新しい会議' }));
    await user.type(screen.getByLabelText(/会議の名前/), '定例');
    await user.click(screen.getByRole('button', { name: '作成する' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

describe('S-06', () => {
  function givenMeeting(me: Me) {
    given(me);
    server.use(http.get(`*/api/v1/meetings/${m3.id}`, () => HttpResponse.json({ meeting: m3 })));
  }

  it('saves the participants with API-09', async () => {
    givenMeeting(tanaka);
    let sent: unknown = null;
    server.use(
      http.put(`*/api/v1/meetings/${m3.id}/participants`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ meeting: m3 });
      }),
    );
    renderApp(`/meetings/${m3.id}/settings`);
    const user = userEvent.setup();

    expect(await screen.findByText('通知告知打ち合わせ の設定')).toBeInTheDocument();
    await user.click(await screen.findByLabelText('伊藤 翔'));
    await user.click(screen.getByRole('button', { name: '参加者を保存する' }));

    await vi.waitFor(() => expect(sent).toEqual({ participantIds: [megumi.id, kenta.id, tanaka.id, ito.id] }));
  });

  it('shows one line per person for E-PARTICIPANT-HAS-OPEN-TODOS (TC-04-07)', async () => {
    givenMeeting(tanaka);
    server.use(
      http.put(`*/api/v1/meetings/${m3.id}/participants`, () =>
        apiError(409, 'E-PARTICIPANT-HAS-OPEN-TODOS', [
          { userId: kenta.id, name: '佐藤 健太', openTodoCount: 2 },
          { userId: megumi.id, name: '佐藤 めぐみ', openTodoCount: 1 },
        ]),
      ),
    );
    renderApp(`/meetings/${m3.id}/settings`);
    const user = userEvent.setup();

    await user.click(await screen.findByLabelText('佐藤 健太'));
    await user.click(screen.getByLabelText('佐藤 めぐみ'));
    await user.click(screen.getByRole('button', { name: '参加者を保存する' }));

    expect(await screen.findByText('佐藤 健太さんが担当する未完了の ToDo が 2 件あります。先に会議の参加者が担当を変更してください。')).toBeInTheDocument();
    expect(screen.getByText('佐藤 めぐみさんが担当する未完了の ToDo が 1 件あります。先に会議の参加者が担当を変更してください。')).toBeInTheDocument();
  });

  it('cannot save zero participants (TC-05-04)', async () => {
    givenMeeting(tanaka);
    renderApp(`/meetings/${m3.id}/settings`);
    const user = userEvent.setup();

    for (const name of ['佐藤 めぐみ', '佐藤 健太', '田中 大輔']) {
      await user.click(await screen.findByLabelText(name));
    }

    expect(screen.getByText('参加者を0名にはできません。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '参加者を保存する' })).toBeDisabled();
  });

  it('shows the inactive-user message (TC-05-07)', async () => {
    givenMeeting(tanaka);
    server.use(
      http.put(`*/api/v1/meetings/${m3.id}/participants`, () =>
        apiError(400, 'E-VALIDATION', [{ field: 'participantIds', rule: 'inactive_user' }]),
      ),
    );
    renderApp(`/meetings/${m3.id}/settings`);
    const user = userEvent.setup();

    await user.click(await screen.findByLabelText('伊藤 翔'));
    await user.click(screen.getByRole('button', { name: '参加者を保存する' }));

    expect(await screen.findByText('無効の利用者は参加者に追加できません。')).toBeInTheDocument();
  });

  it('is 権限なし for a member, without asking API-07', async () => {
    givenMeeting(kenta);
    let asked = false;
    server.use(
      http.get(`*/api/v1/meetings/${m3.id}`, () => {
        asked = true;
        return HttpResponse.json({ meeting: m3 });
      }),
    );
    renderApp(`/meetings/${m3.id}/settings`);

    expect(await screen.findByText('表示できません')).toBeInTheDocument();
    expect(asked).toBe(false);
  });

  it('is 権限なし when API-07 answers E-FORBIDDEN', async () => {
    given(ito);
    server.use(http.get(`*/api/v1/meetings/${m3.id}`, () => apiError(403, 'E-FORBIDDEN')));
    renderApp(`/meetings/${m3.id}/settings`);

    expect(await screen.findByText('表示できません')).toBeInTheDocument();
  });

  it('ends the meeting with API-10 after the confirmation (F-24, S-06.E-03〜E-07)', async () => {
    given(tanaka);
    let ended = 0;
    const now = () => ({ ...m3, endedAt: ended ? '2026-10-19T01:00:00Z' : null });
    server.use(
      http.get(`*/api/v1/meetings/${m3.id}`, () => HttpResponse.json({ meeting: now() })),
      http.post(`*/api/v1/meetings/${m3.id}/end`, () => {
        ended += 1;
        return HttpResponse.json({ meeting: now() });
      }),
    );
    renderApp(`/meetings/${m3.id}/settings`);
    const user = userEvent.setup();

    expect(await screen.findByText('会議の終了')).toHaveAttribute('data-id', 'S-06.E-03');
    expect(screen.queryByText(/この会議は終了しています/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'この会議を終了する' }));
    const dialog = await screen.findByRole('dialog', { name: '会議を終了しますか' });
    expect(within(dialog).getByText('「通知告知打ち合わせ」を終了します。新しい開催回は作れなくなります。')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'やめる' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(ended).toBe(0);

    await user.click(screen.getByRole('button', { name: 'この会議を終了する' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '終了する' }));

    const info = await screen.findByText('この会議は終了しています。新しい開催回は作れませんが、閲覧と、残っている ToDo の更新はできます。');
    expect(info.closest('[data-id="S-06.E-04"]')).not.toBeNull();
    expect(ended).toBe(1);
    expect(screen.getByText('設定を保存しました。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'この会議を終了する' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows E-04 without E-05 for an ended meeting', async () => {
    given(ito);
    server.use(http.get(`*/api/v1/meetings/${m3.id}`, () => HttpResponse.json({ meeting: { ...m3, endedAt: '2026-10-19T01:00:00Z' } })));
    renderApp(`/meetings/${m3.id}/settings`);

    expect(await screen.findByText(/この会議は終了しています/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'この会議を終了する' })).not.toBeInTheDocument();
  });

  it.each([
    [403, 'E-FORBIDDEN', '表示できません'],
    [500, 'E-INTERNAL', '読み込めませんでした。通信状態を確かめて、もう一度お試しください。'],
  ])('shows the state for API-10 answering %i %s (05 API-10)', async (status, code, shown) => {
    givenMeeting(tanaka);
    server.use(http.post(`*/api/v1/meetings/${m3.id}/end`, () => apiError(status, code)));
    renderApp(`/meetings/${m3.id}/settings`);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'この会議を終了する' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '終了する' }));

    expect(await screen.findByText(shown)).toBeInTheDocument();
    expect(screen.queryByText('設定を保存しました。')).not.toBeInTheDocument();
  });
});

describe('S-12', () => {
  it('lists every meeting without contents and edits the participants (TC-05-05 FE)', async () => {
    given(ito);
    let sent: unknown = null;
    server.use(
      http.get('*/api/v1/admin/meetings', () =>
        HttpResponse.json({
          meetings: [{ ...m3, participants: [...m3.participants, misaki], isParticipant: false }],
        }),
      ),
      http.put(`*/api/v1/meetings/${m3.id}/participants`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ meeting: m3 });
      }),
    );
    renderApp('/admin/meetings');
    const user = userEvent.setup();

    const row = (await screen.findByText('通知告知打ち合わせ')).closest('tr')!;
    expect(within(row).getByText('佐藤 めぐみ、佐藤 健太、田中 大輔、中村 美咲（無効）')).toBeInTheDocument();
    expect(within(row).getByText('開催中')).toBeInTheDocument();
    expect(within(row).getByText('非参加・中身は非表示')).toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: '参加者を設定' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(/中村 美咲/)).not.toBeDisabled(); // inactive but already in
    await user.click(within(dialog).getByLabelText(/中村 美咲/));
    await user.click(within(dialog).getByRole('button', { name: '参加者を保存する' }));

    await vi.waitFor(() => expect(sent).toEqual({ participantIds: [megumi.id, kenta.id, tanaka.id] }));
    // 03 S-12 成功: the dialog closes and the page says so above the table (TC-V-12).
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('参加者を保存しました。')).toBeInTheDocument();
  });

  it('shows 終了 for an ended meeting (03 S-12.E-02, F-24)', async () => {
    given(ito);
    server.use(
      http.get('*/api/v1/admin/meetings', () =>
        HttpResponse.json({ meetings: [{ ...m3, endedAt: '2026-10-19T01:00:00Z', isParticipant: false }] }),
      ),
    );
    renderApp('/admin/meetings');

    const row = (await screen.findByText('通知告知打ち合わせ')).closest('tr')!;
    expect(within(row).getByText('終了')).toBeInTheDocument();
    expect(within(row).queryByText('開催中')).not.toBeInTheDocument();
  });

  it('is 権限なし for a PM', async () => {
    given(tanaka);
    renderApp('/admin/meetings');

    expect(await screen.findByText('表示できません')).toBeInTheDocument();
  });
});
