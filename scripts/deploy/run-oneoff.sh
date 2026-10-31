#!/bin/sh
# Runs one of the one-off tasks FN-01..FN-03 (06 §1) once and fails unless it exits 0.
# - FN-01 (salt-sprint2-prod-migrate) from the deploy workflow, with the backend image being deployed
#   (06 §5 step 3); migrations are written so both the old and the new app work with them
# - FN-02 / FN-03 (salt-sprint2-prod-initial-users / -user-admin) from the one-off workflow, with the
#   backend image the service runs now ("current"), so the code matches the database
# The task uses the service's subnets and security group. Its command and secrets come from the
# Terraform-managed task definition; only the image is replaced, because Terraform's image tag can
# be older than what CD deployed.
#
# Usage: run-oneoff.sh <cluster> <service> <task family> <backend image | current>
set -eu
cluster=$1
service=$2
family=$3
backend_image=$4
here=$(dirname "$0")

if [ "$backend_image" = current ]; then
    running=$(aws ecs describe-services --cluster "$cluster" --services "$service" \
        --query 'services[0].taskDefinition' --output text)
    backend_image=$(aws ecs describe-task-definition --task-definition "$running" \
        --query "taskDefinition.containerDefinitions[?name=='backend'].image | [0]" --output text)
fi
echo "image: $backend_image"

aws ecs describe-task-definition --task-definition "$family" --query taskDefinition \
    | sh "$here/render-task-definition.sh" backend="$backend_image" > oneoff-task-definition.json
definition=$(aws ecs register-task-definition --cli-input-json file://oneoff-task-definition.json \
    --query taskDefinition.taskDefinitionArn --output text)

network=$(aws ecs describe-services --cluster "$cluster" --services "$service" \
    --query 'services[0].networkConfiguration' --output json)

task=$(aws ecs run-task --cluster "$cluster" --task-definition "$definition" \
    --network-configuration "$network" --started-by "github-actions-oneoff" \
    --query 'tasks[0].taskArn' --output text)
[ -n "$task" ] && [ "$task" != None ] || { echo "run-task started no task" >&2; exit 1; }
echo "task: $task"

aws ecs wait tasks-stopped --cluster "$cluster" --tasks "$task"
code=$(aws ecs describe-tasks --cluster "$cluster" --tasks "$task" \
    --query "tasks[0].containers[?name=='backend'].exitCode | [0]" --output text)
reason=$(aws ecs describe-tasks --cluster "$cluster" --tasks "$task" \
    --query 'tasks[0].stoppedReason' --output text)
# A missing SSM input (FN-02 / FN-03) stops the task before the container starts: no exit code.
echo "exit code: $code ($reason)"
[ "$code" = 0 ] || exit 1
