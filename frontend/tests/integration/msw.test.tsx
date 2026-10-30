// Example of the frontend integration level (07 §0.1): render with React Testing Library and let
// MSW answer the API in the shape of 05. Real screens follow this pattern once they call the API.
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { useEffect, useState } from 'react';
import { expect, it } from 'vitest';
import { server } from '../server';

function HealthStatus() {
  const [status, setStatus] = useState('…');
  useEffect(() => {
    fetch(new URL('/api/health', window.location.href))
      .then(async (response) => {
        const body = await response.json();
        setStatus(response.ok ? body.status : body.error.code);
      })
      .catch(() => setStatus('network error'));
  }, []);
  return <p>status: {status}</p>;
}

it('shows the status MSW returns', async () => {
  server.use(http.get('*/api/health', () => HttpResponse.json({ status: 'ok' })));

  render(<HealthStatus />);

  expect(await screen.findByText('status: ok')).toBeInTheDocument();
});

it('shows the error code from the common error shape (05 §0.5)', async () => {
  server.use(
    http.get('*/api/health', () =>
      HttpResponse.json(
        { error: { code: 'E-UNAVAILABLE', message: 'database is unreachable', details: [] } },
        { status: 503 },
      ),
    ),
  );

  render(<HealthStatus />);

  expect(await screen.findByText('status: E-UNAVAILABLE')).toBeInTheDocument();
});
