#!/bin/sh
# 06 §5 step 3 / FN-01: run `alembic upgrade head` once with the new backend image, in the
# service's subnets and security group, and fail unless it exits 0. Runs before the service is
# updated; migrations are written so both the old and the new app work with them.
#
# Usage: migrate.sh <cluster> <service> <migrate task family> <backend image>
set -eu
cluster=$1
service=$2
family=$3
backend_image=$4
here=$(dirname "$0")

# The Terraform-managed revision points at the image Terraform knows; register one with the new
# image so the migration matches the code being deployed.
aws ecs describe-task-definition --task-definition "$family" --query taskDefinition \
    | sh "$here/render-task-definition.sh" backend="$backend_image" > migrate-task-definition.json
definition=$(aws ecs register-task-definition --cli-input-json file://migrate-task-definition.json \
    --query taskDefinition.taskDefinitionArn --output text)

network=$(aws ecs describe-services --cluster "$cluster" --services "$service" \
    --query 'services[0].networkConfiguration' --output json)

task=$(aws ecs run-task --cluster "$cluster" --task-definition "$definition" \
    --network-configuration "$network" --started-by "github-actions-migrate" \
    --query 'tasks[0].taskArn' --output text)
[ -n "$task" ] && [ "$task" != None ] || { echo "run-task started no task" >&2; exit 1; }
echo "migration task: $task"

aws ecs wait tasks-stopped --cluster "$cluster" --tasks "$task"
code=$(aws ecs describe-tasks --cluster "$cluster" --tasks "$task" \
    --query "tasks[0].containers[?name=='backend'].exitCode | [0]" --output text)
reason=$(aws ecs describe-tasks --cluster "$cluster" --tasks "$task" \
    --query 'tasks[0].stoppedReason' --output text)
echo "migration exit code: $code ($reason)"
[ "$code" = 0 ] || exit 1
