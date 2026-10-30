#!/bin/sh
# Reads a task definition (the "taskDefinition" object of `aws ecs describe-task-definition`) on
# stdin and writes register-task-definition input with only the container images changed
# (06 §5 step 4: "いまのタスク定義をもとに、イメージタグだけを新しい SHA に変えた新しい版").
# Everything else stays as Terraform defined it.
#
# Usage: render-task-definition.sh <container>=<image> [<container>=<image> ...] < in.json > out.json
set -eu

images='{}'
for pair in "$@"; do
    name=${pair%%=*}
    image=${pair#*=}
    images=$(printf '%s' "$images" | jq --arg n "$name" --arg i "$image" '. + {($n): $i}')
done

jq --argjson images "$images" '
    # Every container named on the command line must exist, so a typo cannot deploy nothing.
    ([.containerDefinitions[].name] as $names
        | $images | keys | map(select(. as $k | $names | index($k) | not))) as $missing
    | if ($missing | length) > 0 then error("no such container: \($missing | join(", "))") else . end
    | .containerDefinitions |= map(if $images[.name] then .image = $images[.name] else . end)
    # Fields describe-task-definition returns but register-task-definition does not accept.
    | del(.taskDefinitionArn, .revision, .status, .requiresAttributes, .compatibilities,
          .registeredAt, .registeredBy, .deregisteredAt)
'
