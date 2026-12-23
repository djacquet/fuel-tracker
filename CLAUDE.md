# Fuel Tracker

A React + TypeScript dashboard for years of GasBuddy fill-up logs: price, MPG and
spending per vehicle, plus an AI agent that answers questions about the data and
audits imports. Anonymous visitors get a read-only demo garage (2 cars + 1 motorcycle).

The full design is in `docs/design.md`. Before starting a milestone, list its headings
and read the Milestones section plus only the sections that milestone touches; read the
whole file only when the plan needs it. Follow it unless the user says otherwise. If the
design and the code disagree, ask.

## Repository layout

```
web/      React + TypeScript (Vite)
api/      ASP.NET Core solution
            src/FuelTracker.Api            minimal API endpoints, auth, rate limiting
            src/FuelTracker.Domain         entities, import rules, MPG calculation
            src/FuelTracker.Infrastructure EF Core DbContext, migrations, repositories
            src/FuelTracker.Agent          LLM client, tool definitions, proposals
            tests/                         xUnit unit + integration (Testcontainers)
db/       seed-demo scripts, anonymized sample CSVs
mobile/   Flutter app (Phase 2, do not create yet)
infra/    Dockerfile, Cloud Run and AppSync config
docs/     design.md, ADRs, screenshots
```

## Stack

- Web: React, TypeScript (strict), Vite, Tailwind + shadcn/ui, React Router,
  TanStack Query, TanStack Table, React Hook Form + Zod, Recharts, Papa Parse
- API: .NET 10, ASP.NET Core minimal APIs, EF Core + Npgsql, JWT bearer auth
  validating Firebase ID tokens
- Database: PostgreSQL on Neon (local dev: Postgres in Docker)
- Auth: Firebase Auth (anonymous, Google, email/password). No other Firebase
  products except Crashlytics.
- Real-time: AWS AppSync Events (milestone 5)
- LLM: Claude API with tool use (milestone 6)
- Hosting: Cloudflare Pages (web), Google Cloud Run (API)
- CI/CD: GitHub Actions, path-filtered per folder

## Commands

Fill these in as each piece is created, and keep them current.

- Web dev server: `cd web && npm run dev`
- Web tests: `cd web && npm test -- --reporter=dot`
- Web lint and build: `cd web && npm run lint && npm run build -- --logLevel warn`
- Local database: `docker compose up -d --wait` (needs `.env`, see `.env.example`)
- API run: `cd api && dotnet run --project src/FuelTracker.Api`
- API tests: `cd api && dotnet test --nologo --no-progress`
- First-time tools: `cd api && dotnet tool restore`
- New migration: `cd api && dotnet ef migrations add <Name> -p src/FuelTracker.Infrastructure -s src/FuelTracker.Api`
- Apply migrations: `cd api && dotnet ef database update -p src/FuelTracker.Infrastructure -s src/FuelTracker.Api`
- Build demo data from raw exports in `db/raw/` (gitignored): `pwsh db/anonymize.ps1`
- Seed the demo garage from `db/demo/`: `cd api && dotnet run --project src/FuelTracker.Api -- seed-demo`
- Apply migrations with the API itself (what the `fuel-migrate` Cloud Run Job runs): `cd api && dotnet run --project src/FuelTracker.Api -- migrate`
- Deploy: merge into `main`; `deploy-api.yml` and `deploy-web.yml` run on their paths, or start them by hand in Actions.
- Seed Neon: `cd api; $env:ConnectionStrings__FuelTracker = gcloud secrets versions access latest --secret fuel-db-direct`, run `seed-demo`, then `Remove-Item Env:ConnectionStrings__FuelTracker`.
- Deployed health check: `Invoke-WebRequest https://fuel-api-551636354137.us-west1.run.app/health`
- Migrate job log: `gcloud logging read 'resource.type="cloud_run_job" AND resource.labels.job_name="fuel-migrate"' --freshness 1h --order asc --format='value(textPayload)'`
- Google Cloud: project `fuel-logbook-c5af3` (the Firebase project), region `us-west1`; the API runs with the invoker check off (`--no-invoker-iam-check`, see ADR 0008).
- AWS (AppSync Events, stack `fuel-events`, `us-west-2`): every command takes `--profile fuel`; the default CLI credentials are another account. Sign in: `aws login --profile fuel --region us-west-2`.
- Check AppSync auth and channel rules: `node infra/appsync/spike.mjs`
- Watch a user's real-time events: `$env:FUEL_ID_TOKEN = '<ID token>'; node infra/appsync/listen.mjs`
- Agent key: the user sets it with `Read-Host -MaskInput` into `dotnet user-secrets set "Anthropic:ApiKey"` (local) or the `anthropic-api-key` secret (production); never take it through chat. Check by key name only: `dotnet user-secrets list --project api/src/FuelTracker.Api | ForEach-Object { ($_ -split ' = ')[0] }`
- Agent example requests: `api/requests/agent.http` (each one is a billed model call)
- Recent agent runs: `docker compose exec postgres psql -U fuel_tracker -d fuel_tracker -c "select id, model, status, input_tokens, output_tokens, latency_ms, created_at from agent_runs order by id desc limit 10"`

## Tooling

- The developer uses JetBrains Rider for web/, api/ and db/ (Android Studio for mobile/ later).
- .gitignore: ignore `.idea/` except shared run configurations; commit `.run/*.run.xml`.
- Create a shared compound run configuration in `.run/` that starts Postgres (docker compose),
  the API and the Vite dev server together.
- For each API endpoint, add an example request to `api/requests/*.http` (JetBrains HTTP
  Client format, with a `http-client.env.json` for local and deployed hosts; no secrets).

## Rules

Security
- Every query that touches user data filters by the caller's user id. Repository
  methods take `userId` as a required parameter. No exceptions.
- Anonymous users resolve to the demo user and may only call read endpoints.
- Never commit secrets. Local secrets go in `dotnet user-secrets` and `web/.env.local`
  (gitignored). Production secrets live in Google Secret Manager.
- The browser never talks to the database or the LLM directly.

Data
- `total_cost` from GasBuddy is authoritative. `price_per_gallon` is rounded to cents.
- MPG is only computed between two consecutive full fill-ups. A partial fill-up rolls
  its gallons into the next full one. Store GasBuddy's own value in `gasbuddy_mpg`
  and flag rows where it disagrees with ours.
- Never put real personal data in the repo. Sample CSVs in `db/` are anonymized.

Agent (milestone 6+)
- The model never does arithmetic over raw rows; it calls the `aggregate` tool.
- The agent writes nothing directly. Changes are `fix_proposals` that a user approves.

Code
- TypeScript strict mode, no `any`. Validate API responses and CSV rows with Zod.
- C#: nullable reference types on, warnings as errors, async all the way down.
- Small, focused commits with clear messages.
- Write tests with each feature, not after. Integration tests run against real
  Postgres through Testcontainers.

## GasBuddy CSV format

Quoted CSV, 19 columns, newest rows first:

`Date (UTC), Location, Station Link, Address, City, State, Country, Total Cost,
Currency, Fuel Type, Quantity, Unit, Vehicle, Unit Price, Odometer, Fuel Economy,
Fuel Economy Unit, Fillup, Notes`

- `Date (UTC)` is always midnight; treat it as a plain date.
- `Station Link` ends in the GasBuddy station id, which is the station match key.
- `Vehicle` names the vehicle per row; one file can hold several vehicles.
- `Fuel Economy` is `missingPrevious` (with a blank unit) when GasBuddy could not
  compute it. Treat that as null.
- `Fillup` is `Yes` / `No` (full / partial).
- `Unit` may be gallons or liters; convert to gallons.

## How to work

- One milestone per session. Plan first, wait for approval, then build.
- Use the `test-runner` agent (`.claude/agents/test-runner.md`) for every test, lint and
  build run; it reports only failures.
- For searches that span both api/ and web/, or more than a few files, use the Explore
  agent and keep only its conclusions.
- After each milestone: all tests pass, update the Commands section and README,
  and suggest a commit message.
- When a decision isn't covered by `docs/design.md`, propose options and ask rather
  than guessing. Record decisions that matter as ADRs in `docs/adr/`.
