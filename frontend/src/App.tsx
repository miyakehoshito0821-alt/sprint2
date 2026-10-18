import { CssBaseline, ThemeProvider } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { AuthProvider } from './mock/session';
import { AdminAiPage, AdminMeetingsPage, AdminUsersPage } from './pages/AdminPages';
import { LoginPage } from './pages/LoginPage';
import { MeetingPage } from './pages/MeetingPage';
import { MeetingSettingsPage } from './pages/MeetingSettingsPage';
import { MeetingsPage } from './pages/MeetingsPage';
import { MyTodosPage } from './pages/MyTodosPage';
import { NewSessionPage } from './pages/NewSessionPage';
import { PasswordPage } from './pages/PasswordPage';
import { ReviewSessionPage } from './pages/ReviewSessionPage';
import { SearchPage } from './pages/SearchPage';
import { SessionDetailPage } from './pages/SessionDetailPage';
import { ReviewProvider } from './review/ReviewContext';
import { ReviewMenu } from './review/ReviewMenu';
import { theme } from './theme/theme';

const queryClient = new QueryClient();

function Root() {
  return (
    <ReviewProvider>
      <Outlet />
      <ReviewMenu />
    </ReviewProvider>
  );
}

// Screen IDs (S-xx) follow docs/design/03-screens.md.
const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/login', element: <LoginPage /> }, // S-01
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: <Navigate to="/todos" replace /> },
          { path: '/password', element: <PasswordPage /> }, // S-02
          { path: '/todos', element: <MyTodosPage /> }, // S-03
          { path: '/meetings', element: <MeetingsPage /> }, // S-04
          { path: '/meetings/:meetingId', element: <MeetingPage /> }, // S-05
          { path: '/meetings/:meetingId/settings', element: <MeetingSettingsPage /> }, // S-06
          { path: '/meetings/:meetingId/sessions/new', element: <NewSessionPage /> }, // S-07
          { path: '/meetings/:meetingId/sessions/:sessionId/review', element: <ReviewSessionPage /> }, // S-08
          { path: '/meetings/:meetingId/sessions/:sessionId', element: <SessionDetailPage /> }, // S-09
          { path: '/search', element: <SearchPage /> }, // S-10
          { path: '/admin/users', element: <AdminUsersPage /> }, // S-11
          { path: '/admin/meetings', element: <AdminMeetingsPage /> }, // S-12
          { path: '/admin/ai', element: <AdminAiPage /> }, // S-13
          { path: '*', element: <Navigate to="/todos" replace /> },
        ],
      },
    ],
  },
]);

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
