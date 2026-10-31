// S-11 管理：利用者 in Scope 1 on the generated client (07 FE rows of TC-17-04 and TC-17-06,
// TC-SC-02). The API is MSW; people are SEED-BASE (U6 is the system administrator).
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import type { AdminUser, Me } from '../../src/api/generated/model';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';

// See login.test.tsx.
vi.mock('../../src/mock/samples', () => ({ rawText: {}, pasteSamples: [] }));

const id = (n: number) => `0193a000-0000-7000-8000-00000000000${n}`;
const ito: Me = { ...kenta, id: id(6), name: '伊藤 翔', email: 'ito@example.com', isAdmin: true };
const tanaka: Me = { ...kenta, id: id(1), name: '田中 大輔', email: 'tanaka@example.com', isPm: true };
const user = (me: Me, patch: Partial<AdminUser> = {}): AdminUser => ({
  id: me.id,
  name: me.name,
  email: me.email,
  isPm: me.isPm,
  isAdmin: me.isAdmin,
  isActive: true,
  mustChangePassword: false,
  ...patch,
});
const misaki: AdminUser = { id: id(7), name: '中村 美咲', email: 'nakamura@example.com', isPm: false, isAdmin: false, isActive: false, mustChangePassword: false };
const aya: AdminUser = { id: id(8), name: '高橋 彩', email: 'takahashi@example.com', isPm: false, isAdmin: false, isActive: true, mustChangePassword: true };

function given(me: Me, lists: AdminUser[][] = [[user(ito), aya, user(kenta), misaki, user(tanaka)]]) {
  let call = 0;
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json({ user: me })),
    http.get('*/api/v1/admin/users', () => HttpResponse.json({ users: lists[Math.min(call++, lists.length - 1)] })),
  );
}

const row = (name: string) => screen.getByText(name).closest('tr')!;

describe('S-11', () => {
  it('lists the users with their roles and state, and nothing of Scope 2 (TC-SC-02)', async () => {
    given(ito);
    renderApp('/admin/users');

    await screen.findByText('中村 美咲');
    expect(screen.getByText('利用者は削除せず、無効にします。')).toBeInTheDocument();
    expect(within(row('高橋 彩')).getByText('有効（初回ログイン前）')).toBeInTheDocument();
    expect(within(row('佐藤 健太')).getByText('有効')).toBeInTheDocument();
    expect(within(row('中村 美咲')).getByText('無効')).toBeInTheDocument();
    expect(within(row('中村 美咲')).getByRole('button', { name: '有効に戻す' })).toBeInTheDocument();
    expect(within(row('佐藤 健太')).getByRole('button', { name: '無効にする' })).toBeInTheDocument();
    // Scope 2: adding, call names, role switching, reissuing
    expect(screen.queryByRole('button', { name: '利用者を追加' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '会議での呼ばれ方' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '呼ばれ方を変更' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '仮パスワードを再発行' })).not.toBeInTheDocument();
    expect(within(row('田中 大輔')).getByText('PM').closest('[role="button"]')).toBeNull();
  });

  it('switches a user off with API-28 and reads the list again', async () => {
    given(ito, [[user(ito), user(kenta)], [user(ito), user(kenta, { isActive: false })]]);
    let sent: unknown = null;
    server.use(
      http.put(`*/api/v1/admin/users/${kenta.id}/active`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ user: user(kenta, { isActive: false }) });
      }),
    );
    renderApp('/admin/users');
    const u = userEvent.setup();

    await u.click(within(await screen.findByText('佐藤 健太').then((e) => e.closest('tr')!)).getByRole('button', { name: '無効にする' }));

    expect(sent).toEqual({ active: false });
    await waitFor(() => expect(within(row('佐藤 健太')).getByText('無効')).toBeInTheDocument());
  });

  it.each([
    [409, 'E-LAST-ADMIN', '有効なシステム管理者が0名になるため、無効にできません。'], // TC-17-04 FE
    [404, 'E-NOT-FOUND', '読み込めませんでした。通信状態を確かめて、もう一度お試しください。'],
  ])('shows E-02 for %i %s', async (status, code, text) => {
    given(ito);
    server.use(http.put('*/api/v1/admin/users/:userId/active', () => apiError(status, code)));
    renderApp('/admin/users');
    const u = userEvent.setup();

    await u.click(within(await screen.findByText('伊藤 翔').then((e) => e.closest('tr')!)).getByRole('button', { name: '無効にする' }));

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('is for system administrators only (TC-17-06 FE)', async () => {
    given(tanaka);
    renderApp('/admin/users');

    expect(await screen.findByText('表示できません')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '利用者' })).not.toBeInTheDocument();
  });

  it('shows 権限なし when API-32 says so', async () => {
    given(ito);
    server.use(http.get('*/api/v1/admin/users', () => apiError(403, 'E-FORBIDDEN')));
    renderApp('/admin/users');

    expect(await screen.findByText('表示できません')).toBeInTheDocument();
  });
});
