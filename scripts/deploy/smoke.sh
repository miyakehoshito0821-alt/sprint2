#!/bin/sh
# Post-deploy smoke checks (06 §8, 07 §2.28 TC-SMOKE). Any failure fails the workflow.
# Check 4 (API-01 answers 401 to an unknown fictional address) is added together with API-01 in
# task 11; until then this runs checks 1–3.
#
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
