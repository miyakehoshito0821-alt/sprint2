// The generated API client (orval, from backend/openapi.json) and its fetch wrapper (05 §0.1, §0.4,
// §0.5). Screens call the API only through these.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { ApiError, customFetch } from '../../src/api/fetcher';
import { getHealth, useGetHealth } from '../../src/api/generated/endpoints';
import { server } from '../server';

describe('customFetch', () => {
  it('sends X-Requested-With: fetch on writes (05 §0.4)', async () => {
    let header: string | null = null;
    server.use(
      http.post('*/api/v1/things', ({ request }) => {
        header = request.headers.get('X-Requested-With');
        return HttpResponse.json({ ok: true });
      }),
    );

    await customFetch('/api/v1/things', { method: 'POST', body: '{}' });

    expect(header).toBe('fetch');
  });

  it('sends JSON with a JSON content type', async () => {
    let contentType: string | null = null;
    server.use(
      http.post('*/api/v1/things', ({ request }) => {
        contentType = request.headers.get('Content-Type');
        return HttpResponse.json({ ok: true });
      }),
    );

    await customFetch('/api/v1/things', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '定例' }),
    });

    expect(contentType).toBe('application/json');
  });

  it('returns the parsed body on success', async () => {
    server.use(http.get('*/api/health', () => HttpResponse.json({ status: 'ok' })));

    await expect(getHealth()).resolves.toEqual({ status: 'ok' });
  });

  it('throws ApiError with the code and details of the common error shape (05 §0.5)', async () => {
    server.use(
      http.post('*/api/v1/things', () =>
        HttpResponse.json(
          {
            error: {
              code: 'E-VALIDATION',
              message: 'request validation failed',
              details: [{ field: 'name', rule: 'required' }],
            },
          },
          { status: 400 },
        ),
      ),
    );

    const error = await customFetch('/api/v1/things', { method: 'POST' }).catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'E-VALIDATION',
      details: [{ field: 'name', rule: 'required' }],
    });
  });

  it('turns a response without the error shape into E-INTERNAL', async () => {
    server.use(http.get('*/api/health', () => new HttpResponse('Bad Gateway', { status: 502 })));

    const error = await getHealth().catch((e) => e);

    expect(error).toMatchObject({ status: 502, code: 'E-INTERNAL' });
  });
});

it('the generated hook works with TanStack Query', async () => {
  server.use(http.get('*/api/health', () => HttpResponse.json({ status: 'ok' })));
  function Health() {
    const { data } = useGetHealth();
    return <p>{data ? `status: ${data.status}` : 'loading'}</p>;
  }

  render(
    <QueryClientProvider client={new QueryClient()}>
      <Health />
    </QueryClientProvider>,
  );

  expect(await screen.findByText('status: ok')).toBeInTheDocument();
});
