# 8. First deploy

Date: 2026-12-17 · Status: Accepted

## Context

Milestone 3 ends with a public demo link. The design names Cloudflare Pages for the web app, Cloud Run
for the API, Neon for Postgres and Google Secret Manager for production secrets, but not how code gets
there, how the schema is migrated, or how the demo garage is seeded.

## Decision

- **Trigger:** a push to `main` (merging a `dev` -> `main` pull request) deploys, plus a manual run.
  `deploy-api.yml` and `deploy-web.yml` are path-filtered, so each tier deploys only when it changes.
- **GitHub to Google Cloud:** Workload Identity Federation, limited to this repository on `main`.
  No service account key exists.
- **Migrations:** the API has a `migrate` command. `deploy-api.yml` runs it as the Cloud Run Job
  `fuel-migrate`, from the image it is about to deploy, and deploys the service only if it succeeds.
  The connection string lives only in Secret Manager.
- **Demo seed:** run `seed-demo` by hand from a dev machine against Neon when `db/demo` changes.
  The image does not contain `db/demo`.
- **Web:** a Direct Upload Pages project (the repo uses SHA-256 hashes, and nothing confirms Pages'
  Git integration can clone them). The workflow sends the first 40 characters of the commit hash.
- **Addresses:** the web app at `fuel.jacquets.com`; the API at its default `*.run.app` address.
  CORS allows only `https://fuel.jacquets.com`.
- **No PR previews:** each preview host would need a CORS entry and a Firebase authorized domain.
- **Regions:** Neon AWS us-west-2, Cloud Run and Artifact Registry us-west1 (both Oregon).
- **Neon connections:** the service uses the pooled endpoint; the migrate job uses the direct one.
- **Cloud Run limits:** 0 to 2 instances, 1 CPU, 512 MiB.
- **Public API:** the `jacquet.us` organization's domain restricted sharing policy refuses `allUsers`, so
  `--allow-unauthenticated` leaves the service private. The deploy turns off the invoker check with
  `--no-invoker-iam-check` instead, which needs no `allUsers` grant.
- **Secrets:** `fuel-db-pooled`, `fuel-db-direct`, `turnstile-secret`, `demo-pass-key`. Public build
  values (`VITE_*`, the real Turnstile site key) are GitHub repository variables.

## Consequences

- A failed migration stops the deploy with the old revision still serving.
- Migrations must stay compatible with the running revision for the minute between job and deploy.
- A custom API domain or PR previews later means new CORS entries and Firebase authorized domains.
- Cold starts: the landing page calls `/health` to wake Cloud Run. Neon wakes on the first data request.
