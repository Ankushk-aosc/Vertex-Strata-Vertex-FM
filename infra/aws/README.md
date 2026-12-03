# Vertex Strata on AWS

Terraform uses three roots. Each has its own state. Use the same account and region for the shared registry and environment roots. Start with dev.

| Root | Resources | State key |
|---|---|---|
| `state` | Private S3 state bucket, versioning, TLS-only policy, and rotating KMS key | Initially local, then `vertex-strata/bootstrap/terraform.tfstate` |
| `shared` | Immutable ECR repositories for the shared platform and Strata web images, GitHub OIDC provider or an existing provider ARN, and the protected-main publishing role | `vertex-strata/shared/terraform.tfstate` |
| `environment` | VPC, ECS Fargate, HTTPS ALB, RDS PostgreSQL 16, encrypted Valkey, document buckets, CloudWatch logs, secrets, and GitHub deployment role | `vertex-strata/dev/terraform.tfstate`, with separate keys for staging and demo |

The API and worker use the existing shared platform image. Strata uses its existing web Dockerfile and HTTPS hostname. The environment does not create an FM web service. Host routing keeps API and Strata origins separate and preserves the app's runtime configuration and CORS model.

## Validate without AWS

Use Terraform 1.13 or later and run from the repository root.

```sh
terraform fmt -check -recursive infra/aws
for root in state shared environment; do
  terraform -chdir=infra/aws/"$root" init -backend=false
  terraform -chdir=infra/aws/"$root" validate
  terraform -chdir=infra/aws/"$root" test
done
```

Tests plan against a mocked AWS provider. A live plan still needs read access to the selected AWS account, network and domain inputs, and the state backend once bootstrapped.

## Provision only the approved environment

1. Confirm the account ID, region, existing GitHub OIDC provider if present, domain names, issued ACM certificate, and available Keycloak and ClamAV endpoints. The ACM certificate must cover the Strata and API hosts. Use a distinct Keycloak realm instance and client credentials for each deployed environment. Verify the GitHub OIDC subject format for the repository, including immutable owner and repo IDs if enabled. Review the cost of the NAT gateway, public ALB, RDS, Valkey, KMS, and eventual Fargate usage.
2. With approval, initialize and plan the `state` root using an authenticated AWS operator and `TF_VAR_aws_account_id`. Review the plan before apply. Bootstrap in a protected directory on an encrypted volume. Immediately migrate the bootstrap state by adding a temporary `bootstrap-backend.tf` containing `terraform { backend "s3" {} }` and running `terraform init -migrate-state -backend-config=<bootstrap.tfbackend>` from `state`. Keep that backend declaration in the operator's working copy and protect any local state or migration backups.
3. Copy [backend.tfbackend.example](backend.tfbackend.example) for each root and set the bucket, KMS ARN and unique state key. Initialize each root using `terraform init -backend-config=<path>`. Retain `encrypt = true` and `use_lockfile = true`. Give Terraform operators narrowly scoped S3 permissions for their state key and its `.tflock` object and KMS permissions for the state key. GitHub application deploy roles have no Terraform state access.
4. Plan the `shared` root with `github_publish_subject` set to the exact main-branch subject, such as `repo:Ankushk-aosc/Vertex-Strata-Vertex-FM:ref:refs/heads/main`. Existing providers can be reused via `existing_github_oidc_provider_arn`. Review and apply the approved plan, then pass the provider ARN output to the environment root.
5. Plan and apply the approved environment with its own CIDR, certificate and hostnames. Set `github_deploy_subject` to the exact subject for its GitHub environment, such as `repo:Ankushk-aosc/Vertex-Strata-Vertex-FM:environment:dev`. Configure that GitHub environment to allow only its intended branch or release tags before using the role. Review DNS alias changes separately. The deploy role is limited to this environment's services, migration tasks, and runtime roles.

## Handoff to first deployment

- ECS services start scaled to zero. The `bootstrap` image tag is reserved for the Terraform-created task definitions and does not need an image in ECR. CD must register task definitions with immutable digests before scaling services up. Terraform leaves the running task definition and desired count under CD control.
- Prepare PostgreSQL from inside the VPC. Install `vector`, `pg_trgm`, `ltree`, `citext`, and `pgcrypto`; provision the `migrator` and `app_user` roles with independent passwords. Preserve the grants in the existing local init SQL and keep `app_user` unable to bypass RLS. Use trusted RDS TLS certificates. The RDS master credential is managed by AWS and is for bootstrap administration only.
- Write secret values directly to Secrets Manager outside Terraform. The app secret is a JSON object with the keys in `local.app_secrets` in the ECS configuration. The separate migration secret holds the PostgreSQL URL for the migrator as a plain secret string. Use synthetic POC credentials and data. Validate the Keycloak client redirects, SMTP and ClamAV access before enabling the corresponding app flows.
- The deployed Redis URL uses TLS. The app's readiness probe and BullMQ connection must support `rediss://` before the API or worker is scaled up. The migration command and image dependencies also need to be verified against the built image before first rollout.
- Record the ECS outputs, runtime secret ARNs and ECR repository URLs for CD. Enable the initial migration and smoke tests before promoting to staging or demo.
