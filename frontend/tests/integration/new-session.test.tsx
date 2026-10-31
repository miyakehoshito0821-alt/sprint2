// S-07 開催回の作成 on the generated client (07 TC-06-02・03・04・12, TC-07-09・10 FE). Scope 1 saves
// nothing here: 取り込む goes to S-08 with the input. The API is MSW; people are SEED-BASE.
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import type { Meeting } from '../../src/api/generated/model';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';

// See login.test.tsx.
vi.mock('../../src/mock/samples', () => ({ rawText: {}, pasteSamples: [] }));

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

function given({ ai = false } = {}) {
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })),
    http.get(`*/api/v1/meetings/${m3.id}`, () => HttpResponse.json({ meeting: m3 })),
    http.get('*/api/v1/settings/ai-extraction', () => HttpResponse.json({ enabled: ai, updatedBy: null, updatedAt: null })),
  );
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

  it('takes the input to S-08 without calling the API (03 S-07 Scope 1)', async () => {
    given();
    const router = open();
    const user = userEvent.setup();
    fireEvent.change(await screen.findByLabelText(/開催日/), { target: { value: '2026-10-20' } });
    await user.click(screen.getByLabelText('高橋 彩'));
    await user.click(screen.getByLabelText('原文'));
    await user.paste('田中: 今日の議題は…');

    await user.click(importButton());

    expect(await screen.findByRole('heading', { name: '候補の確認・確定' })).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(new RegExp(`^/meetings/${m3.id}/sessions/[0-9a-f-]{36}/review$`));
    expect(router.state.location.state).toEqual({
      heldOn: '2026-10-20',
      participantIds: [id(3), kenta.id, id(1)],
      rawText: '田中: 今日の議題は…',
    });
    expect(screen.getByText('参加者: 佐藤 めぐみ、佐藤 健太、田中 大輔')).toBeInTheDocument();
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
});
