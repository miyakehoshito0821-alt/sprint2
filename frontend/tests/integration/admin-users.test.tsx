// S-11 管理：利用者 on the generated client (07 FE rows of TC-17-03・04・05・06・10, TC-23-03, F-17's
// adding, roles and call names, F-23's reissue). The API is MSW; people are SEED-BASE (U6 is the
// system administrator).
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import type { AdminUser, Me } from '../../src/api/generated/model';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';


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
  callNames: [],
  ...patch,
});
const misaki: AdminUser = { id: id(7), name: '中村 美咲', email: 'nakamura@example.com', isPm: false, isAdmin: false, isActive: false, mustChangePassword: false, callNames: ['中村さん'] };
const aya: AdminUser = { id: id(8), name: '高橋 彩', email: 'takahashi@example.com', isPm: false, isAdmin: false, isActive: true, mustChangePassword: true, callNames: [] };

const kentaRow = () => user(kenta, { callNames: ['佐藤さん', '健太くん'] });

function given(me: Me, lists: AdminUser[][] = [[user(ito), aya, kentaRow(), misaki, user(tanaka)]]) {
  let call = 0;
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json({ user: me })),
    http.get('*/api/v1/admin/users', () => HttpResponse.json({ users: lists[Math.min(call++, lists.length - 1)] })),
  );
}

const row = (name: string) => screen.getByText(name).closest('tr')!;

/** Typing key by key is slow when every file runs in parallel; the text is pasted instead. */
async function fill(u: ReturnType<typeof userEvent.setup>, field: HTMLElement, text: string) {
  await u.click(field);
  await u.paste(text);
}

describe('S-11', () => {
  it('lists the users with their call names, roles and state (S-11.E-03〜E-09)', async () => {
    given(ito);
    renderApp('/admin/users');

    await screen.findByText('中村 美咲');
    expect(screen.getByText('利用者は削除せず、無効にします。仮パスワードは画面に表示されたものを本人へ個別に伝えてください（記録に残しません）。')).toBeInTheDocument();
    expect(row('佐藤 健太').querySelector('[data-id="S-11.E-09"]')?.textContent).toBe('佐藤さん、健太くん');
    expect(row('高橋 彩').querySelector('[data-id="S-11.E-09"]')?.textContent).toBe('—');
    expect(within(row('高橋 彩')).getByText('有効（初回ログイン前）')).toBeInTheDocument();
    expect(within(row('佐藤 健太')).getByText('有効')).toBeInTheDocument();
    expect(within(row('中村 美咲')).getByText('無効')).toBeInTheDocument();
    expect(within(row('中村 美咲')).getByRole('button', { name: '有効に戻す' })).toBeInTheDocument();
    expect(within(row('佐藤 健太')).getByRole('button', { name: '無効にする' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '利用者を追加' })).toBeInTheDocument();
    expect(within(row('田中 大輔')).getByText('PM').closest('[role="button"]')).not.toBeNull();
    // TC-23-03 FE (R-23-3): no reissue for an inactive user
    expect(within(row('佐藤 健太')).getByRole('button', { name: '仮パスワードを再発行' })).toBeEnabled();
    expect(within(row('中村 美咲')).getByRole('button', { name: '仮パスワードを再発行' })).toBeDisabled();
  });

  it('reissues a temporary password with API-30 and shows it once (TC-23-01 FE, S-11.E-08, E-20)', async () => {
    given(ito);
    let called = '';
    server.use(
      http.post('*/api/v1/admin/users/:userId/temporary-password', ({ params }) => {
        called = String(params.userId);
        return HttpResponse.json({ temporaryPassword: 'Pq3rS4tU5vW6xY7z' });
      }),
    );
    renderApp('/admin/users');
    const u = userEvent.setup();
    await screen.findByText('佐藤 健太');

    await u.click(within(row('佐藤 健太')).getByRole('button', { name: '仮パスワードを再発行' }));

    const shown = await screen.findByRole('dialog', { name: '仮パスワードを発行しました' });
    expect(called).toBe(kenta.id);
    expect(within(shown).getByText('佐藤 健太 さんの仮パスワードです。この画面を閉じると二度と表示されません。本人へ個別に伝えてください。')).toBeInTheDocument();
    expect(shown.querySelector('[data-id="S-11.E-21"]')?.textContent).toBe('Pq3rS4tU5vW6xY7z');
  });

  it.each([
    [409, 'E-USER-INACTIVE'],
    [404, 'E-NOT-FOUND'],
  ])('shows E-02 and reads the list again when API-30 says %i %s', async (status, code) => {
    given(ito);
    server.use(http.post('*/api/v1/admin/users/:userId/temporary-password', () => apiError(status, code)));
    renderApp('/admin/users');
    const u = userEvent.setup();
    await screen.findByText('佐藤 健太');

    await u.click(within(row('佐藤 健太')).getByRole('button', { name: '仮パスワードを再発行' }));

    expect(await screen.findByText('読み込めませんでした。通信状態を確かめて、もう一度お試しください。')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: '仮パスワードを発行しました' })).not.toBeInTheDocument();
  });

  it('adds a user with API-27 and shows the temporary password once (TC-17-01 FE, S-11.E-20)', async () => {
    given(ito);
    let sent: unknown = null;
    server.use(
      http.post('*/api/v1/admin/users', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ user: { ...aya, id: id(9), name: '渡辺 健', email: 'watanabe@example.com', callNames: ['渡辺さん', 'ナベさん'] }, temporaryPassword: 'Xy7kQ2mN9pRtWb3c' }, { status: 201 });
      }),
    );
    renderApp('/admin/users');
    const u = userEvent.setup();
    await screen.findByText('中村 美咲');

    await u.click(screen.getByRole('button', { name: '利用者を追加' }));
    const dialog = await screen.findByRole('dialog', { name: '利用者を追加' });
    await fill(u, within(dialog).getByRole('textbox', { name: '氏名' }), '渡辺 健');
    await fill(u, within(dialog).getByRole('textbox', { name: 'メールアドレス' }), 'watanabe@example.com');
    await fill(u, within(dialog).getByRole('textbox', { name: '会議での呼ばれ方（任意）' }), '渡辺さん、ナベさん');
    await u.click(within(dialog).getByRole('button', { name: '追加する' }));

    const shown = await screen.findByRole('dialog', { name: '仮パスワードを発行しました' });
    expect(within(shown).getByText('渡辺 健 さんの仮パスワードです。この画面を閉じると二度と表示されません。本人へ個別に伝えてください。')).toBeInTheDocument();
    expect(shown.querySelector('[data-id="S-11.E-21"]')?.textContent).toBe('Xy7kQ2mN9pRtWb3c');
    expect(sent).toEqual({ name: '渡辺 健', email: 'watanabe@example.com', callNames: ['渡辺さん', 'ナベさん'] });
    await u.click(within(shown).getByRole('button', { name: '伝えたので閉じる' }));
    await waitFor(() => expect(screen.queryByText('Xy7kQ2mN9pRtWb3c')).not.toBeInTheDocument());
  });

  it('needs a name and an address before calling API-27 (TC-17-10 FE, AC-17-9)', async () => {
    given(ito);
    let called = false;
    server.use(http.post('*/api/v1/admin/users', () => ((called = true), HttpResponse.json({}, { status: 500 }))));
    renderApp('/admin/users');
    const u = userEvent.setup();
    await screen.findByText('中村 美咲');

    await u.click(screen.getByRole('button', { name: '利用者を追加' }));
    const dialog = await screen.findByRole('dialog', { name: '利用者を追加' });
    await fill(u, within(dialog).getByRole('textbox', { name: 'メールアドレス' }), 'x@example.com');
    await u.click(within(dialog).getByRole('button', { name: '追加する' }));

    expect(within(dialog).getByText('氏名とメールアドレスを入力してください。')).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it.each([
    [409, 'E-EMAIL-TAKEN', [{ field: 'email', rule: 'taken' }], 'このメールアドレスは登録済みです。'], // TC-17-03 FE
    [400, 'E-VALIDATION', [{ field: 'name', rule: 'required' }], '氏名とメールアドレスを入力してください。'],
    [400, 'E-VALIDATION', [{ field: 'email', rule: 'format' }], '読み込めませんでした。通信状態を確かめて、もう一度お試しください。'],
  ])('shows the API-27 %i %s in the dialog', async (status, code, details, text) => {
    given(ito);
    server.use(http.post('*/api/v1/admin/users', () => apiError(status, code, details)));
    renderApp('/admin/users');
    const u = userEvent.setup();
    await screen.findByText('中村 美咲');

    await u.click(screen.getByRole('button', { name: '利用者を追加' }));
    const dialog = await screen.findByRole('dialog', { name: '利用者を追加' });
    await fill(u, within(dialog).getByRole('textbox', { name: '氏名' }), '佐藤 健太');
    await fill(u, within(dialog).getByRole('textbox', { name: 'メールアドレス' }), 'SATO.KENTA@EXAMPLE.COM');
    await u.click(within(dialog).getByRole('button', { name: '追加する' }));

    expect(await within(dialog).findByText(text)).toBeInTheDocument();
  });

  it('turns over only the role pressed with API-29 (S-11.E-05, E-06)', async () => {
    given(ito, [[user(ito), user(tanaka)], [user(ito), user(tanaka, { isAdmin: true })]]);
    const sent: unknown[] = [];
    server.use(
      http.put(`*/api/v1/admin/users/${tanaka.id}/roles`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ user: user(tanaka, { isAdmin: true }) });
      }),
    );
    renderApp('/admin/users');
    const u = userEvent.setup();
    await screen.findByText('田中 大輔');

    await u.click(within(row('田中 大輔')).getByText('システム管理者'));

    await waitFor(() => expect(sent).toEqual([{ isPm: true, isAdmin: true }]));
  });

  it('says the last administrator keeps the role (TC-17-05 FE)', async () => {
    given(ito);
    server.use(http.put('*/api/v1/admin/users/:userId/roles', () => apiError(409, 'E-LAST-ADMIN', [{ field: 'isAdmin', rule: 'last_admin' }])));
    renderApp('/admin/users');
    const u = userEvent.setup();
    await screen.findByText('伊藤 翔');

    await u.click(within(row('伊藤 翔')).getByText('システム管理者'));

    expect(await screen.findByText('有効なシステム管理者が0名になるため、役割を外せません。')).toBeInTheDocument();
  });

  it('replaces the call names with API-31 (S-11.E-15, E-30〜E-32)', async () => {
    given(ito, [[user(ito), kentaRow()], [user(ito), user(kenta, { callNames: ['佐藤さん', 'ケンタ'] })]]);
    let sent: unknown = null;
    server.use(
      http.put(`*/api/v1/admin/users/${kenta.id}/call-names`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ user: user(kenta, { callNames: ['佐藤さん', 'ケンタ'] }) });
      }),
    );
    renderApp('/admin/users');
    const u = userEvent.setup();
    await screen.findByText('佐藤 健太');

    await u.click(within(row('佐藤 健太')).getByRole('button', { name: '呼ばれ方を変更' }));
    const dialog = await screen.findByRole('dialog', { name: '佐藤 健太 さんの会議での呼ばれ方' });
    const box = within(dialog).getByRole('textbox', { name: '会議での呼ばれ方' });
    expect(box).toHaveValue('佐藤さん、健太くん');
    await u.clear(box);
    await fill(u, box, '佐藤さん, ケンタ 、');
    await u.click(within(dialog).getByRole('button', { name: '保存する' }));

    await waitFor(() => expect(row('佐藤 健太').querySelector('[data-id="S-11.E-09"]')?.textContent).toBe('佐藤さん、ケンタ'));
    expect(sent).toEqual({ callNames: ['佐藤さん', 'ケンタ'] });
  });

  it('keeps the call names dialog open and says why when API-31 fails', async () => {
    given(ito);
    server.use(http.put('*/api/v1/admin/users/:userId/call-names', () => apiError(500, 'E-INTERNAL')));
    renderApp('/admin/users');
    const u = userEvent.setup();
    await screen.findByText('佐藤 健太');

    await u.click(within(row('佐藤 健太')).getByRole('button', { name: '呼ばれ方を変更' }));
    const dialog = await screen.findByRole('dialog', { name: '佐藤 健太 さんの会議での呼ばれ方' });
    await u.click(within(dialog).getByRole('button', { name: '保存する' }));

    expect(await within(dialog).findByText('読み込めませんでした。通信状態を確かめて、もう一度お試しください。')).toBeInTheDocument();
  });

  it('switches a user off with API-28 and reads the list again', async () => {
    given(ito, [[user(ito), kentaRow()], [user(ito), user(kenta, { isActive: false })]]);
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
