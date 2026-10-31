#!/usr/bin/env bash
# The agreed mock built and served on :4174 for the visual match (07 §4b).
# 07 §4b: the truth is the tag mock-agreed plus the post-freeze changes of the design index §5
# (ADR-002). Those changes were made to the mock itself after the tag; the last of them is commit
# 78ae841, after which frontend/ became the implementation. So that commit is what is served.
# It is taken out of git into e2e/.mock-agreed/ (ignored) on every run, never the working tree.
# The mock needs no backend: its data lives in the browser.
set -euo pipefail
MOCK_REF=78ae841e38875c9c9f7fd2f0d171e6851602b965
cd "$(dirname "$0")/.."
rm -rf .mock-agreed
mkdir .mock-agreed
(cd .. && git archive "$MOCK_REF" frontend docs/samples) | tar -x -C .mock-agreed
cd .mock-agreed/frontend
npm ci --no-audit --no-fund
# vite build only: the mock's own tsc settings are not what is being checked here.
npx vite build
exec npx vite preview --port 4174 --strictPort
