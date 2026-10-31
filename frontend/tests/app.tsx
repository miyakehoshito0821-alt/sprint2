// The app frame for screen integration tests: S-01, AppLayout (NAV) and the screens already on the
// generated client (S-02, S-04, S-06, S-07, S-08, S-11, S-12, S-13), on a memory router with the app's query client (401 → S-01, 403 E-PASSWORD-CHANGE-REQUIRED → S-02).
// Test files that use it mock '../../src/mock/samples' (see login.test.tsx).
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { HttpResponse } from 'msw/http';
import type { ReactElement } from 'react';
import { createMemoryRouter, Outlet, RouterProvider, useParams } from 'react-router-dom';
import { createQueryClient } from '../src/api/errors';
import { customFetch } from '../src/api/fetcher';
import type { Me } from '../src/api/generated/model';
import { AppLayout } from '../src/components/AppLayout';
import { useMe } from '../src/mock/session';
import { LoginPage } from '../src/pages/LoginPage';
import { AdminAiPage, AdminMeetingsPage, AdminUsersPage } from '../src/pages/AdminPages';
import { MeetingSettingsPage } from '../src/pages/MeetingSettingsPage';
import { MeetingsPage } from '../src/pages/MeetingsPage';
import { NewSessionPage } from '../src/pages/NewSessionPage';
import { PasswordPage } from '../src/pages/PasswordPage';
import { ReviewSessionPage } from '../src/pages/ReviewSessionPage';
import { ReviewProvider } from '../src/review/ReviewContext';

export const kenta: Me = {
  id: '0193a000-0000-7000-8000-000000000002',
  name: '佐藤 健太',
  email: 'sato.kenta@example.com',
  isPm: false,
  isAdmin: false,
  mustChangePassword: false,
};

export const apiError = (status: number, code: string, details: object[] = []) =>
  HttpResponse.json({ error: { code, message: code, details } }, { status });

/** S-03, S-05 and S-09 are stand-ins unless a test passes the real screens. */
export function renderApp(path: string, screens: { s03?: ReactElement; s05?: ReactElement; s09?: ReactElement } = {}) {
  // Stand-ins for screens, defined here so this module exports no components.
  function Todos() {
    const me = useMe();
    return <p>S-03 {me.name} {me.id}</p>;
  }

  function Session() {
    return <p>S-09 {useParams().sessionId}</p>;
  }

  // A screen already on the generated client; MSW decides what GET /api/v1/protected answers.
  function Protected() {
    const query = useQuery({
      queryKey: ['protected'],
      queryFn: () => customFetch('/api/v1/protected'),
      retry: false,
    });
    return <p>{query.isError ? 'failed' : 'S-protected'}</p>;
  }

  const router = createMemoryRouter(
    [
      {
        // as in App.tsx: the review context lives inside the router
        element: (
          <ReviewProvider>
            <Outlet />
          </ReviewProvider>
        ),
        children: [
          { path: '/login', element: <LoginPage /> },
          {
            element: <AppLayout />,
            children: [
              { path: '/todos', element: screens.s03 ?? <Todos /> },
              { path: '/password', element: <PasswordPage /> },
              { path: '/protected', element: <Protected /> },
              { path: '/meetings', element: <MeetingsPage /> },
              { path: '/meetings/:meetingId', element: screens.s05 ?? <p>S-05</p> },
              { path: '/meetings/:meetingId/settings', element: <MeetingSettingsPage /> },
              { path: '/meetings/:meetingId/sessions/new', element: <NewSessionPage /> },
              { path: '/meetings/:meetingId/sessions/:sessionId/review', element: <ReviewSessionPage /> },
              { path: '/meetings/:meetingId/sessions/:sessionId', element: screens.s09 ?? <Session /> },
              { path: '/admin/users', element: <AdminUsersPage /> },
              { path: '/admin/meetings', element: <AdminMeetingsPage /> },
              { path: '/admin/ai', element: <AdminAiPage /> },
            ],
          },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  const queryClient = createQueryClient(
    () => void router.navigate('/login', { replace: true }),
    () => void router.navigate('/password', { replace: true }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
