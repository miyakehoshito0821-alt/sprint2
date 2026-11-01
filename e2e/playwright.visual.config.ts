// The visual match (07 §4b, TC-V-*), run by hand before a release and judged by two people:
//   npx playwright test -c playwright.visual.config.ts
// then open visual/out/index.html. Three servers: the agreed mock (:4174, visual/serve-mock.sh),
// and the implementation as in playwright.config.ts (`vite preview` :4173, uvicorn :8001), whose
// database holds the mock's data (tests.e2e_seed --mock). Not part of CI.
// https://playwright.dev/docs/test-webserver https://playwright.dev/docs/test-global-setup-teardown
import { defineConfig, devices } from '@playwright/test';
import { BACKEND_URL, backendEnv, FRONTEND_URL } from './support';
import { MOCK_URL } from './visual/support';

const env = (extra: Record<string, string>) => ({
  ...Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined)),
  ...extra,
});

export default defineConfig({
  testDir: './visual',
  testMatch: '*.spec.ts',
  // Each spec puts the database back (tests.e2e_seed --mock), so they run one by one.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // A screen's error state waits out TanStack Query's three retries (about 7 s) each time.
  timeout: 180_000,
  reporter: [['list']],
  // The screenshots of the last run are removed first, so the page shows only this run's.
  globalSetup: './visual/clean.ts',
  globalTeardown: './visual/report.ts',
  use: {
    ...devices['Desktop Chrome'],
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      name: 'backend',
      command: 'uv run python -m tests.e2e_seed --fresh --mock && uv run uvicorn app.main:app --host 127.0.0.1 --port 8001',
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
    {
      name: 'mock',
      command: 'bash visual/serve-mock.sh',
      url: MOCK_URL,
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
});
