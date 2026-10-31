#!/bin/sh
# Post-deploy smoke checks (06 §8, 07 §2.28 TC-SMOKE). Any failure fails the workflow.
# Usage: smoke.sh <ALB DNS name>
set -eu
host=$1

fail() { echo "SMOKE FAIL: $1" >&2; exit 1; }

# 1: /api/health answers 200, so the API reaches the database (TC-SMOKE-1)
status=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://$host/api/health") || true
[ "$status" = 200 ] || fail "1 GET /api/health returned $status"
echo "SMOKE 1 ok: /api/health 200"

# 2: / answers 200 with the SPA's HTML (TC-SMOKE-2)
body=$(curl -s --max-time 10 "http://$host/") || fail "2 GET / failed"
printf '%s' "$body" | grep -q '<div id="root"></div>' || fail "2 GET / did not return the SPA"
echo "SMOKE 2 ok: / serves the SPA"

# 3: HTTPS fails within 5 seconds: port 443 is open but has no listener (06 §3, TC-SMOKE-3)
start=$(date +%s)
if curl -s -o /dev/null --max-time 5 "https://$host/"; then
    fail "3 https:// unexpectedly answered"
fi
elapsed=$(( $(date +%s) - start ))
[ "$elapsed" -le 5 ] || fail "3 https:// took ${elapsed}s to fail"
echo "SMOKE 3 ok: https:// failed in ${elapsed}s"

# 4: API-01 answers 401 E-LOGIN-FAILED to an unregistered fictional address (TC-SMOKE-4). No real
# account is used, so no login lock is touched (N-06). The header is required (05 §0.4).
body=$(curl -s --max-time 10 -w '\n%{http_code}' -X POST "http://$host/api/v1/auth/login" \
    -H 'Content-Type: application/json' -H 'X-Requested-With: fetch' \
    -d '{"email":"smoke-check@example.invalid","password":"smoke-check-not-a-password"}') \
    || fail "4 POST /api/v1/auth/login failed"
status=$(printf '%s' "$body" | tail -n 1)
[ "$status" = 401 ] || fail "4 POST /api/v1/auth/login returned $status"
printf '%s' "$body" | grep -q '"E-LOGIN-FAILED"' || fail "4 POST /api/v1/auth/login did not return E-LOGIN-FAILED"
echo "SMOKE 4 ok: login with an unknown address is 401"
