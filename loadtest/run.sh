#!/usr/bin/env bash
# Runs api-capacity.js with k6 2.3.0 in Docker (loadtest/README.md).
#   loadtest/run.sh <base URL> <e-mail>          e.g. http://<ALB DNS name> pm@example.com
# Asks for the password without echoing it and passes it to k6 through the environment only.
# STEPS / HOLD override the stages (see api-capacity.js).
set -euo pipefail

if [ $# -ne 2 ]; then
    echo "usage: $0 <base URL> <e-mail>" >&2
    exit 2
fi
here="$(cd "$(dirname "$0")" && pwd)"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$here/results"

read -rsp "password for $2: " K6_PASSWORD
echo
export K6_PASSWORD K6_EMAIL="$2" BASE_URL="$1"

echo "start (UTC): $stamp" | tee "$here/results/$stamp.txt"
status=0
docker run --rm -u "$(id -u):$(id -g)" \
    -e BASE_URL -e K6_EMAIL -e K6_PASSWORD -e STEPS -e HOLD \
    -v "$here:/work" -w /work grafana/k6:2.3.0 \
    run --out "csv=results/$stamp.csv" api-capacity.js 2>&1 | tee -a "$here/results/$stamp.txt" || status=$?
unset K6_PASSWORD
echo "end (UTC): $(date -u +%Y%m%dT%H%M%SZ)" | tee -a "$here/results/$stamp.txt"
echo "results: loadtest/results/$stamp.csv / .txt"
exit "$status"
