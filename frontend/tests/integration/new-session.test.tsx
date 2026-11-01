// S-07 開催回の作成 on the generated client (07 TC-06-02・03・04・05・06・12, TC-07-09・10 FE). 取り込む
// creates the draft with API-14 and opens it in S-08 (F-19). The API is MSW; people are SEED-BASE.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import type { CreateSession, Meeting } from '../../src/api/generated/model';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';


const id = (n: number) => `0193a000-0000-7000-8000-00000000000${n}`;
const m3: Meeting = {
  id: '0193b000-0000-7000-8000-000000000003',
  name: '通知告知打ち合わせ',
  endedAt: null,
  participants: [
    { id: id(8), name: '高橋 彩', isActive: true },
    { id: id(3), name: '佐藤 めぐみ', isActive: true },
    { id: kenta.id, name: kenta.name, isActive: true },
    { id: id(1), name: '田中 大輔', isActive: true },
  ],
};

/** Records the API-14 bodies; answers 201 unless told otherwise. API-13 gives the draft back. */
function given({ ai = false, create }: { ai?: boolean; create?: () => Response } = {}) {
  const created: CreateSession[] = [];
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })),
    http.get(`*/api/v1/meetings/${m3.id}`, () => HttpResponse.json({ meeting: m3 })),
    http.get('*/api/v1/settings/ai-extraction', () => HttpResponse.json({ enabled: ai, updatedBy: null, updatedAt: null })),
    http.post(`*/api/v1/meetings/${m3.id}/sessions`, async ({ request }) => {
      const body = (await request.json()) as CreateSession;
      created.push(body);
      return create ? create() : HttpResponse.json({ sessionId: body.sessionId }, { status: 201 });
    }),
    http.get('*/api/v1/sessions/:sessionId', ({ params }) => {
      const body = created[created.length - 1];
      return HttpResponse.json({
        session: {
          id: params.sessionId,
          meetingId: m3.id,
          heldOn: body.heldOn,
          status: 'draft',
          participants: m3.participants.filter((p) => body.participantIds.includes(p.id)),
          confirmedBy: null,
          confirmedAt: null,
          rawText: body.rawText,
          candidates: [],
        },
      });
    }),
  );
  return created;
}

/** 開催日 and 原文 filled in, ready to import. */
async function fillIn(user: ReturnType<typeof userEvent.setup>) {
  fireEvent.change(await screen.findByLabelText(/開催日/), { target: { value: '2026-10-20' } });
  await user.click(screen.getByLabelText('原文'));
  await user.paste('田中: 今日の議題は…');
}

const open = () => renderApp(`/meetings/${m3.id}/sessions/new`);
const importButton = () => screen.getByRole('button', { name: '取り込んで候補の確認へ' });

describe('S-07', () => {
  it('starts with every participant checked and an empty date (TC-06-04)', async () => {
    given();
    open();

    for (const p of m3.participants) expect(await screen.findByLabelText(p.name)).toBeChecked();
    expect(screen.getByLabelText(/開催日/)).toHaveValue('');
    expect(screen.getByText('開催日を入力してください。')).toBeInTheDocument();
    expect(importButton()).toBeDisabled();
  });

  it('needs a date before importing (TC-06-02)', async () => {
    given();
    open();
    const user = userEvent.setup();

    await user.click(await screen.findByLabelText('原文'));
    await user.paste('田中: 今日の議題は…');

    expect(screen.getByText('開催日を入力してください。')).toBeInTheDocument();
    expect(importButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/開催日/), { target: { value: '2026-10-20' } });
    expect(importButton()).toBeEnabled();
  });

  it('counts the raw text in code points and stops at 50,000 (TC-06-03, N-02)', async () => {
    given();
    open();
    const user = userEvent.setup();
    fireEvent.change(await screen.findByLabelText(/開催日/), { target: { value: '2026-10-20' } });

    await user.click(screen.getByLabelText('原文'));
    await user.paste('😀'.repeat(50000));
    expect(screen.getByText('50,000 / 50,000 文字')).toBeInTheDocument();
    expect(importButton()).toBeEnabled();

    await user.paste('😀');
    expect(screen.getByText('原文は50,000文字までです（いま 50001 文字）。')).toBeInTheDocument();
    expect(importButton()).toBeDisabled();
  });

  it('creates the draft with API-14 and opens it in S-08 (F-19, 03 S-07 E-08)', async () => {
    const created = given();
    const router = open();
    const user = userEvent.setup();
    await fillIn(user);
    await user.click(screen.getByLabelText('高橋 彩'));

    await user.click(importButton());

    expect(await screen.findByRole('heading', { name: '候補の確認・確定' })).toBeInTheDocument();
    expect(created).toHaveLength(1);
    const { sessionId, ...body } = created[0];
    expect(router.state.location.pathname).toBe(`/meetings/${m3.id}/sessions/${sessionId}/review`);
    expect(sessionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(body).toEqual({ heldOn: '2026-10-20', participantIds: [id(3), kenta.id, id(1)], rawText: '田中: 今日の議題は…' });
    expect(screen.getByText('参加者: 佐藤 めぐみ、佐藤 健太、田中 大輔')).toBeInTheDocument();
  });

  it.each([
    [() => apiError(409, 'E-MEETING-ENDED'), '終了した会議には開催回を作れません。'], // TC-06-06 FE (S-07.E-07)
    [() => apiError(400, 'E-VALIDATION', [{ field: 'participantIds', rule: 'not_participant' }]), '会議の参加者以外は追加できません。'], // TC-06-05 FE
    [() => apiError(400, 'E-VALIDATION', [{ field: 'heldOn', rule: 'required' }]), '開催日を入力してください。'],
    [() => apiError(400, 'E-VALIDATION', [{ field: 'rawText', rule: 'required' }]), '原文を貼り付けてください。'],
    [() => apiError(500, 'E-INTERNAL'), '読み込めませんでした。通信状態を確かめて、もう一度お試しください。'],
  ])('shows E-07 for a failed API-14 and keeps the input', async (create, text) => {
    given({ create });
    const router = open();
    const user = userEvent.setup();
    await fillIn(user);

    await user.click(importButton());

    await waitFor(() => expect(document.querySelector('[data-id="S-07.E-07"]')?.textContent).toBe(text));
    expect(router.state.location.pathname).toBe(`/meetings/${m3.id}/sessions/new`);
    expect(screen.getByLabelText('原文')).toHaveValue('田中: 今日の議題は…');
  });

  it('sends the same session ID again on a retry and opens it when it was created (05 §0.8)', async () => {
    let calls = 0;
    const created = given({
      create: () => (++calls === 1 ? apiError(500, 'E-INTERNAL') : apiError(409, 'E-ALREADY-CREATED', [{ field: 'sessionId', rule: 'exists' }])),
    });
    const router = open();
    const user = userEvent.setup();
    await fillIn(user);

    await user.click(importButton());
    await screen.findByText('読み込めませんでした。通信状態を確かめて、もう一度お試しください。');
    await user.click(importButton());

    expect(await screen.findByRole('heading', { name: '候補の確認・確定' })).toBeInTheDocument();
    expect(created.map((b) => b.sessionId)).toEqual([created[0].sessionId, created[0].sessionId]);
    expect(router.state.location.pathname).toBe(`/meetings/${m3.id}/sessions/${created[0].sessionId}/review`);
  });

  it('has only the paste box for the raw text, no file input (TC-06-12)', async () => {
    given();
    open();

    await screen.findByLabelText('原文');
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it.each([
    [false, '原文は外部へは送信しません'], // TC-07-09 (S-07.E-SEND)
    [true, '外部の AI サービスへ送信されます'], // TC-07-10
  ])('tells whether the raw text leaves (AI enabled: %s)', async (ai, text) => {
    given({ ai });
    open();

    await screen.findByLabelText('原文');
    expect(document.querySelector('[data-id="S-07.E-SEND"]')?.textContent).toContain(text);
  });

  it('shows 権限なし to a non-participant', async () => {
    given();
    server.use(http.get(`*/api/v1/meetings/${m3.id}`, () => apiError(403, 'E-FORBIDDEN')));
    open();

    expect(await screen.findByText('表示できません')).toBeInTheDocument();
  });

  it('shows 権限なし when API-14 says the user is not a participant', async () => {
    given({ create: () => apiError(403, 'E-FORBIDDEN') });
    open();
    await fillIn(userEvent.setup());

    await userEvent.setup().click(importButton());

    expect(await screen.findByText('表示できません')).toBeInTheDocument();
  });
});
