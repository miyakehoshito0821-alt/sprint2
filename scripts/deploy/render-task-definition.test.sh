#!/bin/sh
# Checks render-task-definition.sh against a task definition shaped like the ECS API's output.
# Run: sh scripts/deploy/render-task-definition.test.sh
set -eu
here=$(dirname "$0")
render="$here/render-task-definition.sh"

input='{
  "taskDefinitionArn": "arn:aws:ecs:ap-northeast-1:111122223333:task-definition/salt-sprint2-prod-app:7",
  "family": "salt-sprint2-prod-app",
  "revision": 7,
  "status": "ACTIVE",
  "requiresAttributes": [{"name": "ecs.capability.secrets.ssm.environment-variables"}],
  "compatibilities": ["EC2", "FARGATE"],
  "registeredAt": "2026-10-30T00:00:00Z",
  "registeredBy": "arn:aws:iam::111122223333:user/sprint2",
  "cpu": "512",
  "memory": "1024",
  "executionRoleArn": "arn:aws:iam::111122223333:role/salt-sprint2-prod-app-task-exec",
  "containerDefinitions": [
    {"name": "nginx", "image": "repo/frontend:old", "stopTimeout": 120},
    {"name": "backend", "image": "repo/backend:old",
     "secrets": [{"name": "JWT_SECRET_KEY", "valueFrom": "arn:aws:ssm:x"}]}
  ]
}'

fail() { echo "FAIL: $1" >&2; exit 1; }

out=$(printf '%s' "$input" | sh "$render" nginx=repo/frontend:new backend=repo/backend:new)

[ "$(printf '%s' "$out" | jq -r '.containerDefinitions[0].image')" = repo/frontend:new ] || fail "nginx image"
[ "$(printf '%s' "$out" | jq -r '.containerDefinitions[1].image')" = repo/backend:new ] || fail "backend image"
[ "$(printf '%s' "$out" | jq -r '.containerDefinitions[0].stopTimeout')" = 120 ] || fail "other fields kept"
[ "$(printf '%s' "$out" | jq -r '.containerDefinitions[1].secrets[0].name')" = JWT_SECRET_KEY ] || fail "secrets kept"
[ "$(printf '%s' "$out" | jq -r '.executionRoleArn')" != null ] || fail "execution role kept"
for field in taskDefinitionArn revision status requiresAttributes compatibilities registeredAt registeredBy; do
    [ "$(printf '%s' "$out" | jq "has(\"$field\")")" = false ] || fail "$field removed"
done

# Only the named container changes (the migration task has just "backend").
one=$(printf '%s' "$input" | sh "$render" backend=repo/backend:new)
[ "$(printf '%s' "$one" | jq -r '.containerDefinitions[0].image')" = repo/frontend:old ] || fail "untouched container"

# A container name that does not exist is an error, not a silent no-op.
if printf '%s' "$input" | sh "$render" frontend=repo/frontend:new >/dev/null 2>&1; then
    fail "unknown container accepted"
fi

echo "render-task-definition: ok"
