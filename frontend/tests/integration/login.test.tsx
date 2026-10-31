// F-01 ログイン・ログアウト on the generated client (07 TC-01-03, TC-01-04, TC-01-06, TC-01-09 FE,
// TC-SC-06). The API is MSW; addresses and passwords are fictional.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';

// The mock fixtures (still used by the screens not yet on the API) import docs/samples/, which the
// test server does not serve. The minutes are not needed here.
vi.mock('../../src/mock/samples', () => ({ rawText: {} }));

async function submit(email = 'sato.kenta@example.com', password = 'test-only-password') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/メールアドレス/), email);
  await user.type(screen.getByLabelText('パスワード', { exact: false }), password);
  await user.click(screen.getByRole('button', { name: 'ログイン' }));
}

describe('S-01', () => {
  it('starts empty and shows the Scope 1 guidance (03 S-01, TC-SC-06)', () => {
    renderApp('/login');

    expect(screen.getByLabelText(/メールアドレス/)).toHaveValue('');
    expect(screen.getByLabelText(/パスワード/)).toHaveValue('');
    expect(screen.getByText('パスワードを忘れたときは、システム管理者に相談してください。')).toBeInTheDocument();
    expect(screen.queryByText(/再発行/)).not.toBeInTheDocument();
  });

  it('logs in with API-01 and opens S-03 as the mock user with the same address', async () => {
    let body: unknown = null;
    server.use(
      http.post('*/api/v1/auth/login', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: kenta });
      }),
      http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })),
    );
    renderApp('/login');

    await submit();

    expect(await screen.findByText('S-03 佐藤 健太 u2')).toBeInTheDocument();
    expect(body).toEqual({ email: 'sato.kenta@example.com', password: 'test-only-password' });
  });

  it('opens S-02 when the password must be changed', async () => {
    const first = { ...kenta, mustChangePassword: true };
    server.use(
      http.post('*/api/v1/auth/login', () => HttpResponse.json({ user: first })),
      http.get('*/api/v1/me', () => HttpResponse.json({ user: first })),
    );
    renderApp('/login');

    await submit();

    expect(await screen.findByRole('heading', { name: 'パスワードの変更' })).toBeInTheDocument();
  });

  it('shows E-05 for E-LOGIN-FAILED (TC-01-03)', async () => {
    server.use(http.post('*/api/v1/auth/login', () => apiError(401, 'E-LOGIN-FAILED')));
    const router = renderApp('/login');

    await submit();

    expect(await screen.findByText('メールアドレスまたはパスワードが正しくありません。')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('shows E-05 for E-LOGIN-LOCKED (TC-01-04)', async () => {
    server.use(http.post('*/api/v1/auth/login', () => apiError(429, 'E-LOGIN-LOCKED')));
    renderApp('/login');

    await submit();

    expect(await screen.findByText('ログインに続けて失敗したため、15分間ログインできません。')).toBeInTheDocument();
  });
});

describe('the login state', () => {
  it('sends a signed-out user to S-01 (TC-01-09)', async () => {
    server.use(http.get('*/api/v1/me', () => apiError(401, 'E-UNAUTHORIZED')));
    const router = renderApp('/todos');

    expect(await screen.findByRole('button', { name: 'ログイン' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('sends the user to S-01 when any API call answers 401 (TC-01-06)', async () => {
    server.use(
      http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })),
      http.get('*/api/v1/protected', () => apiError(401, 'E-UNAUTHORIZED')),
    );
    const router = renderApp('/protected');

    expect(await screen.findByRole('button', { name: 'ログイン' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('shows E-STATE-ERROR when API-03 fails for another reason', async () => {
    server.use(http.get('*/api/v1/me', () => apiError(500, 'E-INTERNAL')));
    renderApp('/todos');

    expect(await screen.findByText('読み込めませんでした。通信状態を確かめて、もう一度お試しください。')).toBeInTheDocument();
  });

  it('logs out with API-02 and returns to S-01 (TC-01-08 FE)', async () => {
    let header: string | null = null;
    server.use(
      http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })),
      http.post('*/api/v1/auth/logout', ({ request }) => {
        header = request.headers.get('X-Requested-With');
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const router = renderApp('/todos');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'アカウントメニュー' }));
    await user.click(screen.getByRole('menuitem', { name: 'ログアウト' }));

    expect(await screen.findByRole('button', { name: 'ログイン' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(header).toBe('fetch');
  });

  it('returns to S-01 even if API-02 fails (05 API-02)', async () => {
    server.use(
      http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })),
      http.post('*/api/v1/auth/logout', () => apiError(500, 'E-INTERNAL')),
    );
    const router = renderApp('/todos');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'アカウントメニュー' }));
    await user.click(screen.getByRole('menuitem', { name: 'ログアウト' }));

    expect(await screen.findByRole('button', { name: 'ログイン' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });
});
