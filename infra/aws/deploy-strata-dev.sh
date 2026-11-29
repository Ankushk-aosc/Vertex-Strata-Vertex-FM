#!/usr/bin/env bash
set -euo pipefail

[[ $(aws sts get-caller-identity --query Account --output text) == "${AWS_ACCOUNT_ID:?}" ]]
cluster=$(jq -er '.cluster' <<< "${ECS_CONFIG:?}")
network=$(jq -ec '{awsvpcConfiguration: {subnets: .private_subnets, securityGroups: [.task_security_group], assignPublicIp: "DISABLED"}}' <<< "$ECS_CONFIG")
[[ ${API_IMAGE:?} =~ @sha256:[a-f0-9]{64}$ && ${WEB_IMAGE:?} =~ @sha256:[a-f0-9]{64}$ ]]
[[ ${STRATA_URL:?} == https://* && ${API_URL:?} == https://* ]]

register() {
  local name=$1 image=$2 base definition
  base=$(jq -er --arg name "$name" '.task_definitions[$name]' <<< "$ECS_CONFIG")
  definition=$(aws ecs describe-task-definition --task-definition "$base" --query taskDefinition --output json |
    jq -ec --arg image "$image" --arg name "$name" '
      if ([.containerDefinitions[] | select(.name == $name)] | length) != 1 then error("Expected one named container") else . end |
      del(.taskDefinitionArn, .revision, .status, .requiresAttributes, .compatibilities, .registeredAt, .registeredBy, .deregisteredAt) |
      (.containerDefinitions[] | select(.name == $name) | .image) = $image
    ')
  aws ecs register-task-definition --cli-input-json "$definition" --query 'taskDefinition.taskDefinitionArn' --output text
}

declare -A services old_definitions old_counts new_definitions
components=(api worker web)
for component in "${components[@]}"; do
  service=$(jq -er --arg component "$component" '.services[$component]' <<< "$ECS_CONFIG")
  services[$component]=$service
  previous=$(aws ecs describe-services --cluster "$cluster" --services "$service" --query 'services[0]' --output json)
  old_definitions[$component]=$(jq -er '.taskDefinition' <<< "$previous")
  old_counts[$component]=$(jq -er '.desiredCount' <<< "$previous")
done

new_definitions[api]=$(register api "$API_IMAGE")
new_definitions[worker]=$(register worker "$API_IMAGE")
new_definitions[web]=$(register web "$WEB_IMAGE")
migration=$(register migration "$API_IMAGE")
result=$(aws ecs run-task --cluster "$cluster" --launch-type FARGATE --task-definition "$migration" --network-configuration "$network")
task=$(jq -er 'select(.failures | length == 0) | .tasks[0].taskArn' <<< "$result")
if ! aws ecs wait tasks-stopped --cluster "$cluster" --tasks "$task"; then
  aws ecs stop-task --cluster "$cluster" --task "$task" --reason "CI migration timed out" >/dev/null || true
  exit 1
fi
aws ecs describe-tasks --cluster "$cluster" --tasks "$task" --output json |
  jq -e '.tasks[0].containers[] | select(.name == "migration") | .exitCode == 0' >/dev/null

changed=()
rollback() {
  local status=$? component failed=0
  trap - EXIT
  if (( status == 0 || ${#changed[@]} == 0 )); then return "$status"; fi
  echo "Deployment failed. Restoring prior ECS definitions and counts." >&2
  for component in "${changed[@]}"; do
    aws ecs update-service --cluster "$cluster" --service "${services[$component]}" \
      --task-definition "${old_definitions[$component]}" --desired-count "${old_counts[$component]}" >/dev/null || failed=1
  done
  for component in "${changed[@]}"; do
    aws ecs wait services-stable --cluster "$cluster" --services "${services[$component]}" || failed=1
  done
  if (( failed )); then echo "Rollback needs operator attention." >&2; fi
  exit "$status"
}
trap rollback EXIT

for component in "${components[@]}"; do
  changed+=("$component")
  count=${old_counts[$component]}
  if (( count == 0 )); then count=1; fi
  aws ecs update-service --cluster "$cluster" --service "${services[$component]}" \
    --task-definition "${new_definitions[$component]}" --desired-count "$count" >/dev/null
done

aws ecs wait services-stable --cluster "$cluster" --services "${services[api]}" "${services[worker]}" "${services[web]}"
for component in "${components[@]}"; do
  aws ecs describe-services --cluster "$cluster" --services "${services[$component]}" --output json |
    jq -e --arg revision "${new_definitions[$component]}" '
      .services[0] | .taskDefinition == $revision and .desiredCount > 0 and .runningCount == .desiredCount
    ' >/dev/null
done

curl --fail --silent --show-error --retry 5 --retry-all-errors --max-time 15 "${API_URL%/}/readyz" >/dev/null
curl --fail --silent --show-error --retry 5 --retry-all-errors --max-time 15 "${STRATA_URL%/}/healthz" >/dev/null
