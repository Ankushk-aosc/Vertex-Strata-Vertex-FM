#!/usr/bin/env bash
# Roll one Vertex component out to an AWS environment that was created with docs/13-devops/AWS_DEPLOYMENT.md.
# Used by the deploy jobs in .github/workflows/{platform,strata-app,fm-app}.yml; an operator can run it too.
#
#   infra/aws/deploy.sh platform <image-tag>   migrations (one-off task, must exit 0), then api + worker (+ mocks)
#   infra/aws/deploy.sh strata   <image-tag>   the Vertex Strata web app only
#   infra/aws/deploy.sh fm       <image-tag>   the Vertex FM web app only
#
# Environment: VERTEX_ENV (e.g. staging) and AWS_REGION. It only changes the ImageTag parameter of an existing stack;
# every other parameter keeps its current value. With the CI role (vertex-github-deploy.yaml) CloudFormation can only
# update task definitions and services, so a commit that also changes other infrastructure fails here on purpose:
# an operator applies infrastructure changes (docs/13-devops/AWS_DEPLOYMENT.md).
# Images must already be in ECR with that tag (the workflow builds and pushes them first).
set -euo pipefail

component="${1:?component: platform | strata | fm}"
tag="${2:?image tag (git SHA)}"
env="${VERTEX_ENV:?VERTEX_ENV is required}"
: "${AWS_REGION:?AWS_REGION is required}"
prefix="vertex-${env}"

log() { printf '[deploy %s %s] %s\n' "$env" "$component" "$*"; }
output() { aws cloudformation describe-stacks --stack-name "$1" --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue" --output text; }
roll() {
  log "updating stack $1 to image $tag"
  aws cloudformation deploy --stack-name "$1" --template-file "$2" --parameter-overrides "ImageTag=$tag" \
    --no-fail-on-empty-changeset
}

migrate() {
  local services="$prefix-services" cluster family revision task_arn exit_code
  cluster="$(output "$services" ClusterName)"
  family="$(output "$services" MigrateTaskDefinition)"
  # Same task definition as the stack's, with the new image: migrations run with the code being deployed, before
  # any api or worker task does.
  repo="$(output "$prefix-ecr" ApiRepositoryUri)"
  aws ecs describe-task-definition --task-definition "$family" --query taskDefinition --output json \
    | jq --arg image "$repo:$tag" '.containerDefinitions[0].image = $image
        | {family, taskRoleArn, executionRoleArn, networkMode, containerDefinitions, requiresCompatibilities, cpu, memory}
        | with_entries(select(.value != null))' > "${RUNNER_TEMP:-/tmp}/migrate-task.json"
  revision="$(aws ecs register-task-definition --cli-input-json "file://${RUNNER_TEMP:-/tmp}/migrate-task.json" --query taskDefinition.taskDefinitionArn --output text)"
  log "running migrations: $revision"
  subnets="$(output "$prefix-network" PrivateSubnets)"
  sg="$(output "$prefix-network" ApiSecurityGroup)"
  task_arn="$(aws ecs run-task --cluster "$cluster" --launch-type FARGATE --task-definition "$revision" \
    --network-configuration "awsvpcConfiguration={subnets=[$subnets],securityGroups=[$sg],assignPublicIp=DISABLED}" \
    --started-by "deploy-$tag" --query 'tasks[0].taskArn' --output text)"
  aws ecs wait tasks-stopped --cluster "$cluster" --tasks "$task_arn"
  exit_code="$(aws ecs describe-tasks --cluster "$cluster" --tasks "$task_arn" --query 'tasks[0].containers[0].exitCode' --output text)"
  log "migration task exit code: $exit_code (logs: /vertex/$env/ops, stream migrate/migrate/${task_arn##*/})"
  [ "$exit_code" = "0" ] || { log "migrations failed; api and worker were NOT updated"; exit 1; }
}

here="$(cd "$(dirname "$0")" && pwd)"
case "$component" in
  platform)
    migrate
    roll "$prefix-services" "$here/cloudformation/vertex-services.yaml"
    ;;
  strata|fm)
    roll "$prefix-$component-web" "$here/cloudformation/vertex-web.yaml"
    ;;
  *) echo "unknown component: $component" >&2; exit 2 ;;
esac
log "done"
