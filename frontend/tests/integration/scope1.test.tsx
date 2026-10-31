// Scope 1 shows nothing of Scope 2 in the frame (07 TC-SC-01): no 検索 in NAV, and /search is a
// path that does not exist. The other TC-SC- rows are with their screens' tests.
import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { expect, it } from 'vitest';
import { kenta, renderApp } from '../app';
import { server } from '../server';

it('has no search in NAV, and /search goes to S-03 like any unknown path (TC-SC-01)', async () => {
  server.use(http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })));
  const router = renderApp('/search');

  expect(await screen.findByText(`S-03 ${kenta.name} ${kenta.id}`)).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/todos');
  const nav = screen.getByRole('navigation', { name: 'メインメニュー' });
  expect(within(nav).queryByText('検索')).not.toBeInTheDocument();
  expect(within(nav).getByText('自分の ToDo')).toBeInTheDocument();
});
