#!/bin/sh
# 06 §5 steps 4–5: register a new revision of the task definition the service runs now, with only
# the image tags changed, then update the service and wait until it is stable. The deployment
# circuit breaker rolls back by itself when the new task fails its health checks.
#
# Usage: deploy-service.sh <cluster> <service> <frontend image> <backend image>
set -eu
cluster=$1
service=$2
frontend_image=$3
backend_image=$4
here=$(dirname "$0")

current=$(aws ecs describe-services --cluster "$cluster" --services "$service" \
    --query 'services[0].taskDefinition' --output text)
echo "current task definition: $current"

aws ecs describe-task-definition --task-definition "$current" --query taskDefinition \
    | sh "$here/render-task-definition.sh" nginx="$frontend_image" backend="$backend_image" \
    > task-definition.json
next=$(aws ecs register-task-definition --cli-input-json file://task-definition.json \
    --query taskDefinition.taskDefinitionArn --output text)
echo "new task definition: $next"

aws ecs update-service --cluster "$cluster" --service "$service" --task-definition "$next" \
    --query 'service.deployments[0].id' --output text
aws ecs wait services-stable --cluster "$cluster" --services "$service"

running=$(aws ecs describe-services --cluster "$cluster" --services "$service" \
    --query 'services[0].taskDefinition' --output text)
# The circuit breaker may have rolled back to the previous revision: that is a failed deploy.
[ "$running" = "$next" ] || { echo "service runs $running, not $next (rolled back)" >&2; exit 1; }
echo "service is stable on $next"
