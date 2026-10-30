#!/bin/sh
# Runs nginx in the foreground and shuts it down gracefully (06 §1): on SIGTERM / SIGQUIT nginx gets
# SIGQUIT, stops accepting connections and exits after in-flight requests finish. ECS sends SIGKILL
# if that takes longer than stopTimeout (120 s).
set -eu

nginx -g 'daemon off;' &
pid=$!
trap 'kill -QUIT "$pid" 2>/dev/null' TERM QUIT INT

# A trapped signal interrupts the first wait while nginx is still finishing requests; then wait
# again for nginx itself to exit, and exit with its status.
status=0
wait "$pid" || status=$?
if kill -0 "$pid" 2>/dev/null; then
    status=0
    wait "$pid" || status=$?
fi
exit "$status"
