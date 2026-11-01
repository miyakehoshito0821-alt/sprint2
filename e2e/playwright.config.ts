// End-to-end tests (07 §0.1, §0.2, §4.1): the journeys J-01〜J-04 from the screen to the database,
// with the axe check (TC-N-10) and the N-01 measurement (TC-N-01).
// Both servers start here, as on ENV-01: uvicorn on an empty database that is migrated and given
// SEED-BASE (tests.e2e_seed), and `vite preview` of the production build, which forwards /api to
// that backend. ANTHROPIC_API_KEY is never set (AI extraction stays off).
// https://playwright.dev/docs/test-webserver https://playwright.dev/docs/test-use-options
// https://playwright.dev/docs/ci-intro https://playwright.dev/docs/test-retries
import { defineConfig, devices } from '@playwright/test';
import { BACKEND_URL, backendEnv, FRONTEND_URL } from './support';

const env = (extra: Record<string, string>) => ({
  ...Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined)),
  ...extra,
});

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  // The visual match has its own configuration and is run by hand (playwright.visual.config.ts).
  testIgnore: 'visual/**',
  // The specs share one database and each starts by putting its data back, so they run one by one.
  fullyParallel: false,
  workers: 1,
  // 07 §0.2: one retry on CI; the trace kept on failure, a screenshot only on failure.
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: FRONTEND_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      name: 'backend',
      command: 'uv run python -m tests.e2e_seed --fresh && uv run uvicorn app.main:app --host 127.0.0.1 --port 8001',
      cwd: '../backend',
      url: `${BACKEND_URL}/api/health`,
      env: env({ ...backendEnv(), ANTHROPIC_API_KEY: '' }),
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      name: 'frontend',
      command: 'npm run build && npx vite preview --port 4173 --strictPort',
      cwd: '../frontend',
      url: FRONTEND_URL,
      env: env({ API_PROXY_TARGET: BACKEND_URL }),
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
