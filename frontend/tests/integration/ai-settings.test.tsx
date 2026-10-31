// F-08 AI 抽出の設定 on the generated client: S-13 (07 TC-08-05). The API is MSW.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import type { Me } from '../../src/api/generated/model';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';

// See login.test.tsx.
vi.mock('../../src/mock/samples', () => ({ rawText: {} }));

const ito: Me = { ...kenta, name: '伊藤 翔', email: 'ito@example.com', isAdmin: true };
const URL = '*/api/v1/settings/ai-extraction';

function given(me: Me, enabled: boolean) {
  const sent: unknown[] = [];
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json({ user: me })),
    http.get(URL, () => HttpResponse.json({ enabled, updatedAt: '2026-10-19T01:00:00Z' })),
    http.put(URL, async ({ request }) => {
      const body = (await request.json()) as { enabled: boolean };
      sent.push(body);
      return HttpResponse.json({ enabled: body.enabled, updatedAt: '2026-10-19T01:05:00Z' });
    }),
  );
  return sent;
}

describe('S-13', () => {
  it('enables only after the confirmation (TC-08-05)', async () => {
    const sent = given(ito, false);
    renderApp('/admin/ai');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('switch', { name: 'AI 抽出は無効です（初期状態）' }));
    expect(screen.getByText('AI 抽出を有効にしますか')).toBeInTheDocument();
    expect(sent).toEqual([]);
    await user.click(screen.getByRole('button', { name: '許可を確認済み・有効にする' }));

    expect(await screen.findByText('設定を保存しました。')).toBeInTheDocument();
    // the dialog hides the page from assistive tech until it has closed
    expect(await screen.findByRole('switch', { name: 'AI 抽出は有効です' })).toBeChecked();
    expect(sent).toEqual([{ enabled: true }]);
  });

  it('does not call API-16 when the confirmation is cancelled (TC-08-05)', async () => {
    const sent = given(ito, false);
    renderApp('/admin/ai');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('switch'));
    await user.click(screen.getByRole('button', { name: 'やめる' }));

    expect(await screen.findByRole('switch', { name: 'AI 抽出は無効です（初期状態）' })).not.toBeChecked();
    expect(sent).toEqual([]);
  });

  it('disables without a confirmation', async () => {
    const sent = given(ito, true);
    renderApp('/admin/ai');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('switch', { name: 'AI 抽出は有効です' }));

    expect(await screen.findByText('設定を保存しました。')).toBeInTheDocument();
    expect(sent).toEqual([{ enabled: false }]);
  });

  it('shows E-STATE-ERROR when API-16 fails', async () => {
    given(ito, true);
    server.use(http.put(URL, () => apiError(500, 'E-INTERNAL')));
    renderApp('/admin/ai');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('switch'));

    expect(await screen.findByText('読み込めませんでした。通信状態を確かめて、もう一度お試しください。')).toBeInTheDocument();
  });

  it('is 権限なし for a user who is not a system administrator', async () => {
    given(kenta, false);
    renderApp('/admin/ai');

    expect(await screen.findByText('表示できません')).toBeInTheDocument();
  });
});
