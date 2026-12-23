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
| `listen.mjs` | Prints one signed-in user's events | You or Claude, while testing |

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

   Production gets the same key in Google Secret Manager; see [Production](#production).

6. GitHub repo variables for the workflow (no secrets; GitHub signs in to AWS through OIDC):

   ```powershell
   gh variable set AWS_REGION --body us-west-2
   gh variable set AWS_DEPLOY_ROLE_ARN --body "arn:aws:iam::${account}:role/fuel-github-deploy"
   gh variable set AWS_CFN_EXEC_ROLE_ARN --body "arn:aws:iam::${account}:role/fuel-cfn-exec"
   ```

## Production

The API on Cloud Run reads the publisher key from Secret Manager and the host from a repo variable;
the web build reads both hosts from repo variables. Real-time stays off in either app while its
variables are blank.

1. Copy the key from user-secrets into Secret Manager (project `fuel-logbook-c5af3`). The values go
   through a temporary file so they carry no trailing newline, which would break the signature, and
   nothing secret is printed:

   ```powershell
   $secrets = dotnet user-secrets list --project api/src/FuelTracker.Api
   $file = New-TemporaryFile
   foreach ($pair in @(('AppSync:AccessKeyId', 'appsync-publisher-key'), ('AppSync:SecretAccessKey', 'appsync-publisher-secret'))) {
     $line = $secrets | Where-Object { $_.StartsWith("$($pair[0]) = ") }
     [IO.File]::WriteAllText($file, $line.Substring($pair[0].Length + 3).Trim())
     gcloud secrets create $pair[1] --data-file=$file --replication-policy=automatic
   }
   Remove-Item $file
   Remove-Variable secrets, line
   ```

   `fuel-runtime` already reads every secret in the project, so no grant is needed. **Deploy API**
   fails while these secrets are missing.

2. Repo variables (no secrets):

   ```powershell
   gh variable set APPSYNC_HTTP_HOST --body htoij6wlfvhvjbzd7egfjepmma.appsync-api.us-west-2.amazonaws.com
   gh variable set VITE_APPSYNC_HTTP_HOST --body htoij6wlfvhvjbzd7egfjepmma.appsync-api.us-west-2.amazonaws.com
   gh variable set VITE_APPSYNC_REALTIME_HOST --body htoij6wlfvhvjbzd7egfjepmma.appsync-realtime-api.us-west-2.amazonaws.com
   ```

   The hosts are the `fuel-events` stack outputs `HttpHost` and `RealtimeHost`.

## Check it

`node infra/appsync/spike.mjs` creates two throwaway anonymous Firebase users, checks connect,
subscribe and publish rules, and deletes the users again. It reads the stack outputs (profile `fuel`),
the publisher key from user-secrets and the Firebase API key from `web/.env.local`. Set
`FUEL_ID_TOKEN` to a signed-in user's ID token to check a real account as well.

`node infra/appsync/listen.mjs` subscribes as the user whose ID token is in `FUEL_ID_TOKEN` and prints
each event until Ctrl+C (or for `FUEL_LISTEN_SECONDS`). Make changes in the app, or through the
requests in `api/requests/`, and watch them arrive.

## Rotate the publisher key

Create a second key (step 5, which overwrites user-secrets), add it to Secret Manager as new versions
(the loop in [Production](#production) with `gcloud secrets versions add $pair[1] --data-file=$file`
in place of `gcloud secrets create ...`), run **Deploy API** again, then delete the old key:
`aws iam delete-access-key --user-name fuel-api-publisher --access-key-id <old id> --profile fuel`.
An IAM user can hold two keys at a time.

## Tear down

Delete the publisher's access keys first (CloudFormation cannot delete a user that has keys), then
`aws cloudformation delete-stack --stack-name fuel-events --profile fuel --region us-west-2`, then the
same for `fuel-bootstrap`.
