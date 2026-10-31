// The fetch wrapper every generated API call goes through (orval mutator, see orval.config.ts).
// - adds X-Requested-With: fetch, which the API requires on writes (05 §0.4)
// - sends the session cookie (same origin; nginx / the Vite dev server forward /api, 06 §1–§2)
// - turns an error response into ApiError carrying the code and details of the common error
//   shape (05 §0.5); screens choose their message from the code (03)

export type ErrorDetail = { field?: string; rule?: string; index?: number; [key: string]: unknown };

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetail[];

  constructor(status: number, code: string, message: string, details: ErrorDetail[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function readError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null);
  const error = (body as { error?: { code?: unknown; message?: unknown; details?: unknown } } | null)
    ?.error;
  if (error && typeof error.code === 'string') {
    return new ApiError(
      response.status,
      error.code,
      typeof error.message === 'string' ? error.message : '',
      Array.isArray(error.details) ? (error.details as ErrorDetail[]) : [],
    );
  }
  // Not from our API (e.g. the load balancer's own error page): treat as an unexpected failure.
  return new ApiError(response.status, 'E-INTERNAL', `unexpected ${response.status} response`);
}

export async function customFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'fetch');
  const response = await fetch(new URL(url, window.location.href), {
    ...options,
    headers,
    credentials: 'same-origin',
  });
  if (!response.ok) {
    throw await readError(response);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export type ErrorType<_Error> = ApiError;
