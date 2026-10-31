# infrastructure

Terraform for `docs/design/06-infrastructure.md` (ENV-02). State is local: run
everything from this directory on the operator's machine, and back up
`terraform.tfstate` (it holds the generated passwords and is git-ignored).

## Commands

```sh
export AWS_PROFILE=bootcamp
export TF_VAR_notification_email=<operator e-mail>

terraform init
terraform plan  -var-file=environments/dev/terraform.tfvars
terraform apply -var-file=environments/dev/terraform.tfvars
```

## First build

1. `apply` with `desired_count = 0` (the images do not exist yet).
2. Confirm the SNS subscription from the e-mail.
3. Build the frontend and backend images for x86_64, tag them with the commit
   SHA and push them to the repositories in `terraform output ecr_repository_urls`.
4. Set `frontend_image_tag` / `backend_image_tag` to that SHA and `apply`.
5. Run FN-01 (`salt-sprint2-prod-migrate`) with `aws ecs run-task`, using
   `terraform output oneoff_network_configuration`.
6. Set `desired_count = 1` and `apply`.

## Stop / start

Set `desired_count` to `0` or `1` and `apply`. The no-healthy-host alarm fires
while the service is stopped.

## Before every apply

Set the image tags in `terraform.tfvars` to the SHA that is running now.
Another tag rolls the service to that image.

## Notes

- The ECS service is a plain `aws_ecs_service`: the official module always
  ignores `desired_count`. The task definitions, the task execution role
  (`ssm:GetParameters` on the parameters below) and the cluster come from the
  official module.
- Secrets: `/salt-sprint2/prod/database-password` and `jwt-secret-key` are
  generated here. `openai-api-key` (after 02 §6 #5 is approved, then set
  `openai_api_key_registered = true`) and `oneoff/*` (FN-02 / FN-03) are put by
  hand as SecureString.
- RDS keeps automated backups for 1 day: the Free Plan account refuses more
  (ADR-007).
- The monthly budget (06 §9) is not managed here: the `sprint2` user is denied
  `budgets:ModifyBudget`; the course operators manage the budgets of the
  accounts centrally (ADR-007).
- RDS has deletion protection; `terraform destroy` is run by hand by the
  operator only (06 §9).

## GitHub Actions (CD)

`.github/workflows/deploy.yml` deploys every merge into `main`; `rollback.yml`
redeploys an earlier SHA (run it from `main`). After `apply`, set two
repository variables (Settings → Secrets and variables → Actions → Variables):

| Variable | Value |
|---|---|
| `AWS_DEPLOY_ROLE_ARN` | `terraform output -raw github_deploy_role_arn` |
| `ALB_DNS_NAME` | `terraform output -raw alb_dns_name` |

The roles trust the repository's immutable OIDC `sub`
(`github_oidc_subject_prefix` in `terraform.tfvars`); read it with
`gh api repos/mitsushin71-sudo/SALT_Sprint2/actions/oidc/customization/sub`.
CD registers new task definition revisions outside Terraform, so set the
image tags in `terraform.tfvars` to the running SHA before every `apply`
(see "Before every apply").

## One-off tasks FN-02 / FN-03

Run them with the "One-off task" workflow (`.github/workflows/oneoff.yml`)
from `main`. Only the GitHub login in the repository variable
`OPERATOR_GITHUB_LOGIN` may start it. Steps (06 §11):

1. Put the input JSON as a SecureString:
   `aws ssm put-parameter --type SecureString --name /salt-sprint2/prod/oneoff/initial-users --value file://input.json`
   (or `.../user-admin` for FN-03). Keep `input.json` out of the repository.
2. Run the workflow and choose `initial-users` or `user-admin`.
3. Delete the parameter right after:
   `aws ssm delete-parameter --name /salt-sprint2/prod/oneoff/initial-users`

The task runs the backend image the service runs now. Without the parameter
the task cannot start, so nothing is written.
