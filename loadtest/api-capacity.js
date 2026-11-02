// Load test: how many API requests per second one ECS task (0.5 vCPU, 1 GB, Fargate Spot) serves
// before the response time or the error rate breaks down (loadtest/README.md).
//
// Reads only. It logs in once in setup() and sends that session cookie from every VU, so the
// login rate limit, the account lock (R-01-2) and the password hash cost stay out of the numbers.
// Nothing is written and AI extraction (API-17) is never called.
//
// Run (k6 2.3.0 in Docker; the password comes from the environment, never from the command line):
//   see loadtest/README.md
//
// k6 docs (2026-11-02):
//   https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/ramping-arrival-rate/
//   https://grafana.com/docs/k6/latest/using-k6/thresholds/
//   https://grafana.com/docs/k6/latest/results-output/real-time/csv/
import http from 'k6/http';
import { check, fail } from 'k6';

const BASE_URL = __ENV.BASE_URL;
const EMAIL = __ENV.K6_EMAIL;
const PASSWORD = __ENV.K6_PASSWORD;
// Arrival rate per stage (requests/s). Each stage ramps for 30 s and then holds for HOLD.
const STEPS = (__ENV.STEPS || '5,10,20,40,60,80,120,160').split(',').map(Number);
const HOLD = __ENV.HOLD || '1m';

const stages = [];
for (const rate of STEPS) {
  stages.push({ target: rate, duration: '30s' });
  stages.push({ target: rate, duration: HOLD });
}
stages.push({ target: 0, duration: '10s' });

export const options = {
  scenarios: {
    api: {
      executor: 'ramping-arrival-rate',
      startRate: 1,
      timeUnit: '1s',
      preAllocatedVUs: 50,
      maxVUs: 400,
      stages,
    },
  },
  thresholds: {
    // Stop early instead of pushing production over: the ALB health check gives up after 5 s
    // and replaces the only task after 3 failures in a row.
    http_req_failed: [{ threshold: 'rate<0.05', abortOnFail: true, delayAbortEval: '30s' }],
    http_req_duration: [{ threshold: 'p(95)<3000', abortOnFail: true, delayAbortEval: '30s' }],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const JSON_HEADERS = { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' };

export function setup() {
  if (!BASE_URL || !EMAIL || !PASSWORD) {
    fail('set BASE_URL, K6_EMAIL and K6_PASSWORD');
  }
  const login = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: JSON_HEADERS, tags: { name: 'setup-login' } },
  );
  if (login.status !== 200) {
    // Do not retry: 5 failures lock the account for 15 minutes (R-01-2).
    fail(`login returned ${login.status}`);
  }
  const session = login.cookies.session && login.cookies.session[0];
  if (!session) {
    fail('no session cookie in the login response');
  }
  const cookie = `session=${session.value}`;

  const meetings = http.get(`${BASE_URL}/api/v1/meetings`, {
    headers: { Cookie: cookie },
    tags: { name: 'setup-meetings' },
  });
  // 05 API-06: { meetings: [...] }
  const list = meetings.status === 200 ? meetings.json('meetings') : [];
  if (!list || !list.length) {
    fail(`the test user takes part in no meeting (status ${meetings.status})`);
  }
  return { cookie, meetingId: list[0].id };
}

// One iteration is one request, so the arrival rate is the request rate. The mix follows what
// the screens call: the session check on every screen, then lists and details (N-01's screens).
const REQUESTS = [
  { name: 'me', weight: 3, path: () => '/api/v1/me' },
  { name: 'meetings', weight: 2, path: () => '/api/v1/meetings' },
  { name: 'meeting', weight: 2, path: (d) => `/api/v1/meetings/${d.meetingId}` },
  { name: 'items', weight: 2, path: (d) => `/api/v1/meetings/${d.meetingId}/items` },
  { name: 'sessions', weight: 1, path: (d) => `/api/v1/meetings/${d.meetingId}/sessions` },
  { name: 'my-todos', weight: 1, path: () => '/api/v1/me/todos' },
  { name: 'search', weight: 1, path: () => '/api/v1/search?q=%E3%83%AA%E3%83%AA%E3%83%BC%E3%82%B9' },
];
const PICK = REQUESTS.flatMap((r) => Array(r.weight).fill(r));

export default function (data) {
  const r = PICK[Math.floor(Math.random() * PICK.length)];
  const res = http.get(`${BASE_URL}${r.path(data)}`, {
    headers: { Cookie: data.cookie },
    tags: { name: r.name },
    timeout: '10s',
  });
  check(res, { 'status is 200': (x) => x.status === 200 });
}
