# AppSync Events (real-time)

One Event API, `fuel-events`, in `us-west-2` with one namespace, `fuel`.

- Browsers connect and subscribe with their Firebase ID token (OpenID Connect). The `onSubscribe`
  handler only allows `/fuel/users/{uid}/...` where `{uid}` is the token's `sub`.
- Only the API publishes, over HTTP, signed with the `fuel-api-publisher` IAM user's key. That user
  can only call `appsync:EventPublish` on the `fuel` namespace.

| File | What it is | Deployed by |
|---|---|---|
| `bootstrap.yaml` | GitHub OIDC provider, role `fuel-github-deploy` (main branch only), CloudFormation execution role `fuel-cfn-exec` | You, once, with the CLI |
| `template.yaml` | Event API, namespace and handlers, publisher user | `.github/workflows/deploy-appsync.yml` on merge to `main` (or by hand) |
| `spike.mjs` | End-to-end check of auth and channel rules | You or Claude, after a deploy |

Every command uses the personal account: always pass `--profile fuel`. The default CLI credentials on
this machine belong to another account.

## One-time setup

Run from the repo root in PowerShell.

1. Sign in: `aws login --profile fuel --region us-west-2`, then check the account:
   `aws sts get-caller-identity --profile fuel`.
2. If `aws iam list-open-id-connect-providers --profile fuel` already lists
   `token.actions.githubusercontent.com`, add `--parameter-overrides CreateGitHubOidcProvider=false` below.
3. Bootstrap:

   ```powershell
   aws cloudformation deploy --stack-name fuel-bootstrap --template-file infra/appsync/bootstrap.yaml `
     --capabilities CAPABILITY_NAMED_IAM --profile fuel --region us-west-2
   ```

4. First deploy of the Event API (later deploys come from CI, which uses the same execution role):

   ```powershell
   $account = aws sts get-caller-identity --profile fuel --query Account --output text
   aws cloudformation deploy --stack-name fuel-events --template-file infra/appsync/template.yaml `
     --role-arn "arn:aws:iam::${account}:role/fuel-cfn-exec" `
     --capabilities CAPABILITY_NAMED_IAM --profile fuel --region us-west-2
   aws cloudformation describe-stacks --stack-name fuel-events --profile fuel --region us-west-2 `
     --query "Stacks[0].Outputs" --output table
   ```

5. Create the publisher key and store it in the API's user-secrets. Nothing secret is printed:

   ```powershell
   $id, $secret = (aws iam create-access-key --user-name fuel-api-publisher --profile fuel `
     --query "AccessKey.[AccessKeyId,SecretAccessKey]" --output text) -split "`t"
   dotnet user-secrets set AppSync:AccessKeyId $id --project api/src/FuelTracker.Api
   dotnet user-secrets set AppSync:SecretAccessKey $secret --project api/src/FuelTracker.Api
   Remove-Variable id, secret
   ```

   Production gets the same key in Google Secret Manager (`appsync-publisher-key`,
   `appsync-publisher-secret`) in Phase 3.

6. GitHub repo variables for the workflow (no secrets; GitHub signs in to AWS through OIDC):

   ```powershell
   gh variable set AWS_REGION --body us-west-2
   gh variable set AWS_DEPLOY_ROLE_ARN --body "arn:aws:iam::${account}:role/fuel-github-deploy"
   gh variable set AWS_CFN_EXEC_ROLE_ARN --body "arn:aws:iam::${account}:role/fuel-cfn-exec"
   ```

## Check it

`node infra/appsync/spike.mjs` creates two throwaway anonymous Firebase users, checks connect,
subscribe and publish rules, and deletes the users again. It reads the stack outputs (profile `fuel`),
the publisher key from user-secrets and the Firebase API key from `web/.env.local`. Set
`FUEL_ID_TOKEN` to a signed-in user's ID token to check a real account as well.

## Rotate the publisher key

Create a second key (step 5, which overwrites user-secrets), update Secret Manager and redeploy the
API, then delete the old one:
`aws iam delete-access-key --user-name fuel-api-publisher --access-key-id <old id> --profile fuel`.
An IAM user can hold two keys at a time.

## Tear down

Delete the publisher's access keys first (CloudFormation cannot delete a user that has keys), then
`aws cloudformation delete-stack --stack-name fuel-events --profile fuel --region us-west-2`, then the
same for `fuel-bootstrap`.
