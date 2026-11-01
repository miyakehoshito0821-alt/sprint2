#!/usr/bin/env bash
# 07 TC-N-08 / TC-02-03 (N-08, AC-02-3): no credential the app generated during the tests is in
# the repository or in the test output. Run from the repository root:
#   bash scripts/ci/check-n08.sh <dir>
# <dir> holds passwords.txt and tokens.txt (backend/tests/secrets_record.py) and pytest.log (the
# whole pytest output). The values are never printed: the repository search lists file names
# only and the output search only says whether there was a hit. A search that fails to run
# (grep's and git grep's exit codes other than 0 = found and 1 = none) fails the check too.
set -euo pipefail

dir="${1:?usage: check-n08.sh <dir>}"

for file in passwords.txt tokens.txt pytest.log; do
  if [ ! -s "$dir/$file" ]; then
    # Nothing to search for would pass without proving anything.
    echo "::error::TC-N-08: $dir/$file is missing or empty"
    exit 1
  fi
done

values="$dir/values.txt"
sort -u "$dir/passwords.txt" "$dir/tokens.txt" > "$values"
echo "TC-N-08: $(wc -l < "$dir/passwords.txt" | tr -d ' ') temporary passwords and" \
  "$(wc -l < "$dir/tokens.txt" | tr -d ' ') session tokens recorded ($(wc -l < "$values" | tr -d ' ') distinct)"

# The tracked files of the repository (AC-02-3). -l: the names of the files with a hit, never
# the matching lines.
status=0
git grep -l -F -f "$values" -- . || status=$?
case "$status" in
  0) echo "::error::TC-N-08: a generated credential is in the repository files listed above"; exit 1 ;;
  1) echo "TC-N-08: none in the repository" ;;
  *) echo "::error::TC-N-08: git grep failed (exit code $status)"; exit 1 ;;
esac

# The test output, logs included (N-08). -q: whether there is a hit, never the matching lines.
status=0
grep -q -F -f "$values" "$dir/pytest.log" || status=$?
case "$status" in
  0) echo "::error::TC-N-08: a generated credential is in the pytest output"; exit 1 ;;
  1) echo "TC-N-08: none in the pytest output" ;;
  *) echo "::error::TC-N-08: grep failed (exit code $status)"; exit 1 ;;
esac
