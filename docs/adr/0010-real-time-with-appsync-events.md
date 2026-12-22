# 10. Real-time with AppSync Events

Date: 2026-12-22 · Status: Accepted

## Context

Milestone 5 pushes changes to every open tab of a signed-in user: fill-up and station changes, and the
stages of a running import. The design picked AWS AppSync Events and asked for a spike that proves
Firebase ID tokens can subscribe through OpenID Connect and that a handler keeps each user on their own
channels before anything is built on it.

## Decision

- **AppSync Events, not GraphQL.** One Event API, `fuel-events`, in your personal AWS account in
  `us-west-2` (next to Cloud Run's `us-west1`), with one namespace, `fuel`. Channels are
  `/fuel/users/{uid}/fillups` and `/fuel/users/{uid}/imports`; `{uid}` is the Firebase uid, which is
  also the API's user id.
- **Subscribe with the Firebase ID token, publish with IAM.** Connect allows OIDC (issuer
  `https://securetoken.google.com/fuel-logbook-c5af3`, client id `fuel-logbook-c5af3`) and IAM; the
  namespace allows only OIDC to subscribe and only IAM to publish. The `onSubscribe` handler refuses a
  channel unless it is `/fuel/users/{sub}/...` with the token's `sub`, which also refuses wildcards
  above the uid. `onPublish` refuses any caller with an OIDC `sub`.
- **The API publishes with an IAM user key.** `fuel-api-publisher` may only call
  `appsync:EventPublish` on the namespace; its key lives in user-secrets locally and Secret Manager in
  production. Rejected for now: Cloud Run's Google identity exchanged for an AWS role (no long-lived
  key, more setup).
- **Infrastructure as CloudFormation, deployed by GitHub Actions.** `infra/appsync/template.yaml` is
  deployed by `deploy-appsync.yml` on merge to `main`. The workflow signs in through GitHub OIDC as
  `fuel-github-deploy`, which trusts only `main` of this repository and may only run change sets on the
  `fuel-events` stack, passing the `fuel-cfn-exec` role to CloudFormation. That execution role holds the
  resource permissions and is denied access-key and password creation, so CI never makes or sees the
  publisher key. `infra/appsync/bootstrap.yaml` creates both roles and the OIDC provider and is deployed
  once by hand.
- **Handlers live inline in the template** (`CodeHandlers`), so a deploy is one CloudFormation call with
  no upload step.

## Spike result (2026-12-22)

`infra/appsync/spike.mjs`, with throwaway anonymous Firebase users, passed all checks: a garbage token
cannot connect; an anonymous token connects and subscribes to its own channel; another uid's channel,
`/fuel/users/*` and `/fuel/*` are refused; an OIDC publish is refused over WebSocket and HTTP (401); an
IAM publish over HTTP returns 200 and reaches the subscriber; another uid's event does not arrive.
Learned for the build:

- `ctx.identity.sub` and `ctx.info.channel.path` hold what the handler needs.
- HTTP publish needs only `appsync:EventPublish`; the response is
  `{"failed":[],"successful":[{"identifier":"…","index":0}]}`.
- A WebSocket `data` message carries `event` as one JSON string, not an array of strings as one docs
  page shows.

## Consequences

- An anonymous Firebase user can open a connection and subscribe to its own empty channel. Nothing is
  published there, because anonymous callers resolve to the demo user, which never writes; the web
  app does not connect for them.
- The publisher key is long-lived; rotation is by hand (see `infra/appsync/README.md`).
- Changes to `bootstrap.yaml` are deployed by hand, not by CI.
