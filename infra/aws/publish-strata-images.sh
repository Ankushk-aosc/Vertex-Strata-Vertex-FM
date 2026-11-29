#!/usr/bin/env bash
set -euo pipefail

registry="${AWS_ACCOUNT_ID:?}.dkr.ecr.${AWS_REGION:?}.amazonaws.com"
[[ $(aws sts get-caller-identity --query Account --output text) == "$AWS_ACCOUNT_ID" ]]
aws ecr get-login-password | docker login --username AWS --password-stdin "$registry"

publish() {
  local output=$1 repository=$2
  shift 2
  local image="$registry/$repository:$GITHUB_SHA" lookup digest
  lookup=$(aws ecr batch-get-image --repository-name "$repository" --image-ids "imageTag=$GITHUB_SHA")
  if jq -e '.images | length == 0' <<< "$lookup" >/dev/null; then
    jq -e '.failures | length == 1 and .[0].failureCode == "ImageNotFound"' <<< "$lookup" >/dev/null
    docker build --platform linux/amd64 -t "$image" "$@" .
    if [[ $repository == vertex-api ]]; then
      docker run --rm --entrypoint node "$image" -e "require.resolve('node-pg-migrate')"
    fi
    docker push "$image"
  fi

  digest=$(aws ecr describe-images --repository-name "$repository" --image-ids "imageTag=$GITHUB_SHA" --query 'imageDetails[0].imageDigest' --output text)
  [[ $digest =~ ^sha256:[a-f0-9]{64}$ ]]
  printf '%s=%s/%s@%s\n' "$output" "$registry" "$repository" "$digest" >> "$GITHUB_OUTPUT"
}

publish api_image vertex-api -f apps/api/Dockerfile
publish web_image vertex-strata-web -f infra/web/Dockerfile --build-arg APP=vertex-strata --build-arg PKG=@vertex/strata-app
