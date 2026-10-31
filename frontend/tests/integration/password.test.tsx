// F-03 パスワード変更と初回の強制 on the generated client (07 TC-03-02, TC-03-04, TC-03-05,
// TC-03-06 FE). The API is MSW; passwords are fictional.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';

// See login.test.tsx.
vi.mock('../../src/mock/samples', () => ({ rawText: {} }));

const firstLogin = { ...kenta, mustChangePassword: true };

async function change(current: string, next: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(/仮パスワード|現在のパスワード/), current);
  await user.type(screen.getByLabelText(/新しいパスワード/), next);
  await user.click(screen.getByRole('button', { name: '変更する' }));
}

describe('S-02', () => {
  it('keeps a first-login user on S-02 (TC-03-04)', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ user: firstLogin })));
    const router = renderApp('/todos');

    expect(await screen.findByText('変更が終わるまで、他の画面は開けません。')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/password');
    expect(screen.getByLabelText(/仮パスワード/)).toHaveValue('');
  });

  it('changes the temporary password with API-04 and opens S-03', async () => {
    let request: { body: unknown; header: string | null } | null = null;
    server.use(
      http.get('*/api/v1/me', () => HttpResponse.json({ user: firstLogin })),
      http.put('*/api/v1/me/password', async ({ request: r }) => {
        request = { body: await r.json(), header: r.headers.get('X-Requested-With') };
        return HttpResponse.json({ user: kenta });
      }),
    );
    const router = renderApp('/password');

    await change('test-only-temporary', 'test-only-new-password');

    expect(await screen.findByText(/^S-03 佐藤 健太/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/todos');
    expect(request).toEqual({
      body: { currentPassword: 'test-only-temporary', newPassword: 'test-only-new-password' },
      header: 'fetch',
    });
  });

  it('stays on S-02 with E-05 after a later change', async () => {
    server.use(
      http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })),
      http.put('*/api/v1/me/password', () => HttpResponse.json({ user: kenta })),
    );
    renderApp('/password');

    await change('test-only-password', 'test-only-new-password');

    expect(await screen.findByText('パスワードを変更しました。')).toBeInTheDocument();
  });

  it.each([
    ['newPassword', 'min_length', 'パスワードは12文字以上にしてください。'], // TC-03-02
    ['currentPassword', 'mismatch', '現在のパスワードが正しくありません。'], // TC-03-05
    ['newPassword', 'same_as_temporary', '仮パスワードとは異なるパスワードにしてください。'], // TC-03-06
  ])('shows E-04 for %s %s', async (field, rule, message) => {
    server.use(
      http.get('*/api/v1/me', () => HttpResponse.json({ user: firstLogin })),
      http.put('*/api/v1/me/password', () => apiError(400, 'E-VALIDATION', [{ field, rule }])),
    );
    const router = renderApp('/password');

    await change('test-only-temporary', 'test-only-new-password');

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/password');
  });

  it('shows the E-STATE-ERROR wording in E-04 for another failure', async () => {
    server.use(
      http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })),
      http.put('*/api/v1/me/password', () => apiError(500, 'E-INTERNAL')),
    );
    renderApp('/password');

    await change('test-only-password', 'test-only-new-password');

    expect(await screen.findByText('読み込めませんでした。通信状態を確かめて、もう一度お試しください。')).toBeInTheDocument();
  });
});

it('goes to S-02 when an API answers E-PASSWORD-CHANGE-REQUIRED (R-03-3)', async () => {
  // The cached user still says the password was changed (e.g. a reissue happened meanwhile);
  // API-03 is asked again and now says it must be changed.
  let me = kenta;
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json({ user: me })),
    http.get('*/api/v1/protected', () => {
      me = firstLogin;
      return apiError(403, 'E-PASSWORD-CHANGE-REQUIRED');
    }),
  );
  const router = renderApp('/protected');

  expect(await screen.findByText('変更が終わるまで、他の画面は開けません。')).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/password');
});
