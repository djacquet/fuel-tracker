# Fuel Tracker — React Portfolio Project Design

Dec 10, 2026 · @Darren

## Overview

Fuel Tracker is a React + TypeScript web app that turns years of GasBuddy fill-up logs into charts of price, mileage and spending per vehicle, with an AI assistant that answers questions about the data. Anyone can try it with no sign-up: anonymous visitors get a seeded demo garage of two cars and a motorcycle.

**Goals**

* Real, shippable React experience to back up "React (TypeScript)" on the résumé.
* A public demo link and GitHub repo that a recruiter can open in 30 seconds.
* An agent feature that shows the same pattern as the MemberSports reconciliation agent: tools over real data, with a human approving every write.

**Non-goals for v1:** mobile apps (Phase 2, after the web app ships), live station prices, maintenance tracking, multi-user households.

## Users and auth

Firebase Auth is the only Firebase product used: it is free on the Spark plan, supports anonymous sign-in, and issues a JWT that the C# API verifies on every request. The API, not the browser, enforces that anonymous users can only read the shared demo garage.

|Mode|How they get in|What they see|What they can do|
|-|-|-|-|
|Demo|"Try the demo" button: `signInAnonymously()`|Shared demo garage: 2 cars + 1 motorcycle, several years of data|Browse every chart, ask the assistant (rate-limited), no writes|
|Signed in|Google or email/password|Their own garage|Add vehicles, import CSVs, log fill-ups, use the assistant|
|Upgraded demo|"Save my own data" from demo mode|Their own empty garage|`linkWithCredential()` keeps the same uid, then import|

* A banner in demo mode says "You're viewing sample data" with a sign-up button.
* The API maps any anonymous uid to the demo user for reads and rejects every write from it.
* Google sign-in works with your jacquets.com Workspace account and with any Gmail account.
* Cloudflare Turnstile on the landing page plus per-uid rate limits in the API, so the anonymous path can't be scripted to burn LLM credits.

## Data

All data enters through a CSV import that maps GasBuddy's export columns to one normalized fill-up record. MPG and cost-per-mile are derived at import time, not on every chart render.

**Getting the data out of GasBuddy.** The GasBuddy app exports fuel logs one year at a time: Settings → Profile Settings → Vehicle \& Driving Data → Export Fuel → pick the year ([GasBuddy help](https://help.gasbuddy.com/hc/en-us/articles/17437807242007-Fuel-Logs)). Export every year, then build the column mapping from a real file.

**Import pipeline**

1. Upload one or more CSVs and pick the vehicle each belongs to.
2. Parse in the browser (Papa Parse), map columns, preview the first 20 rows.
3. Validate: dates in order, odometer always increasing, gallons and price > 0, duplicates (same vehicle + date + odometer) flagged.
4. POST the mapped rows to the API, which re-validates, computes derived fields and inserts them in one transaction.

**MPG rule.** GasBuddy computes economy only between two consecutive complete fill-ups, and skips it after a missed or partial one. The importer follows the same rule: a partial fill-up rolls its gallons into the next full one.

**GasBuddy export format.** Each export is a quoted CSV with 19 columns and the newest rows first. A row names its own vehicle, so one file can hold several vehicles, and the importer creates any vehicle it hasn't seen.

|GasBuddy column|Maps to|Import rule|
|-|-|-|
|Date (UTC)|fillups.date|Time is always 00:00:00; store as a plain date|
|Location|stations.name|Brand-style name, e.g. "Maverik"|
|Station Link|stations.gasbuddy\_station\_id|Number at the end of the URL; the key for matching stations|
|Address, City, State, Country|stations address fields|Used for display and the map later|
|Total Cost|fillups.total\_cost|The authoritative amount|
|Currency|fillups.currency|Only USD in v1; reject other currencies|
|Fuel Type|vehicles.fuel\_grade, fillups.fuel\_type|e.g. UNL88|
|Quantity + Unit|fillups.gallons|Convert when Unit is liters|
|Vehicle|vehicles.name|e.g. "2019 Honda NC750X"; created on first sight|
|Unit Price|fillups.price\_per\_gallon|Rounded to cents, so it may not equal total ÷ quantity|
|Odometer|fillups.odometer|Must increase per vehicle|
|Fuel Economy, Fuel Economy Unit|fillups.gasbuddy\_mpg|`missingPrevious` with a blank unit means none; the app recomputes MPG and flags disagreements|
|Fillup|fillups.is\_full|Yes / No|
|Notes|fillups.notes|Free text, e.g. "Primer for beginning of year"|

**PostgreSQL schema** (EF Core migrations, Npgsql)

|Table|Key columns|
|-|-|
|`users`|id (Firebase uid, PK), display\_name, units, is\_demo, created\_at|
|`vehicles`|id, user\_id → users, name, type (car / motorcycle), year, make, model, fuel\_grade, archived|
|`stations`|id, user\_id → users, gasbuddy\_station\_id, name, brand, address, city, state, lat, lng, nickname, is\_designated, merged\_into\_id → stations|
|`fillups`|id, vehicle\_id → vehicles, station\_id → stations, date, odometer, gallons, price\_per\_gallon, total\_cost, currency, fuel\_type, is\_full, missed\_previous, gasbuddy\_mpg, notes, mpg\*, miles\_driven\*, cost\_per\_mile\*|
|`fix\\\_proposals`|id, fillup\_id → fillups, field, old\_value, new\_value, reason, status, decided\_at|
|`insights`|id, user\_id → users, text, chart\_spec (jsonb), created\_at|
|`agent\\\_runs`|id, user\_id, caller\_uid, question, tool\_calls (jsonb), model, status, input\_tokens, output\_tokens, cache\_read\_tokens, latency\_ms, created\_at (ADR 0011)|

Index `fillups (vehicle\\\_id, date)`; every query filters by the caller's user id. The demo garage is an ordinary user row with `is\\\_demo = true`.

\* derived at import.

**Demo seed data.** Build it from your real logs with names, exact stations and dates shifted, rather than inventing numbers. Three vehicles: a commuter car, a truck or SUV, and a motorcycle, so the MPG chart shows three clearly different bands. A `seed-demo` SQL script (or EF Core seeder) loads it, and it is small enough to stay well inside the free database.

## Screens and charts

The dashboard holds your four charts plus three additions, all driven by one shared filter bar: vehicle (multi-select), date range, and units. Every chart reads the same in-memory fill-up list, so filters feel instant.

|Chart|Type|Data|Notes|
|-|-|-|-|
|Price over time|Line|pricePerGallon by date, one line per vehicle or one combined|Toggle a 30-day moving average; hover shows station|
|Fuel by station|Pie (donut)|gallons, or dollars, grouped by station|Designated stations named; the rest grouped as "Other"; cap at \~6 slices|
|MPG over time|Line|mpg per full fill-up, one line per vehicle|Dots for each fill-up plus a smoothed trend line; flags outliers|
|Fuel cost by vehicle|Pie (donut)|sum of totalCost per vehicle|Center label shows the total for the range|
|Monthly spend|Stacked bar|totalCost per month, stacked by vehicle|Added: answers "what does driving cost me per month"|
|Cost per mile|KPI tiles|totalCost / milesDriven per vehicle|Added: one number per vehicle, the most useful comparison|
|Station price comparison|Bar|average price paid at each designated station, per fuel grade|Added: shows whether your "cheap" station really is; the top 5 stations by gallons when no designated station sold that grade in range|

**Screens**

1. **Landing**: what it is, "Try the demo", "Sign in".
2. **Dashboard**: filter bar, KPI row (total spent, gallons, average MPG, cost per mile), chart grid, assistant panel on the right. Each chart has a Chart/Table switch, and a vehicle or station keeps its color under any filter.
3. **Vehicle detail**: same charts scoped to one vehicle, plus its fill-up table.
4. **Fill-ups**: sortable, filterable table (TanStack Table); add, edit and delete by hand with the import rules (read-only in the demo).
5. **Import**: the four-step CSV wizard.
6. **Stations**: list of stations from your data; rename (a nickname over the GasBuddy name), merge duplicates, mark as designated. See ADR 0009.
7. **Settings**: units, account, delete my data.

**Pie charts.** Keep the two pies, since you asked for them, but cap the slices and use donuts. Past five or six slices, pies get hard to read, so the station chart groups everything else into "Other."

## Agent: Fuel Analyst

The agent has two jobs. It answers questions about your data in plain English, and it audits every import for bad rows. It only reads data and proposes changes; nothing is written until you click Approve. That is the same human-in-the-loop pattern as the MemberSports reconciliation agent, so it gives you a direct story to tell in interviews.

**1. Ask your data (chat panel)**

Example questions it should handle:

* "How much did I spend on the motorcycle last summer?"
* "Did my MPG drop after I switched stations?"
* "Which station is actually cheapest once I account for the 10 cents Costco saves me?"
* "Show me price vs MPG for the truck in 2024."

Answers come back as text plus, when useful, a chart rendered inline from a spec the agent returns. A "Pin to dashboard" button saves the answer to `insights`.

**2. Import auditor (runs after each import)**

The deterministic validator catches the obvious errors. The agent then reviews what is left for the judgment calls:

* An MPG spike that probably means a missed fill-up, so it proposes setting `missedPrevious`.
* An odometer typo (an extra digit), so it proposes the corrected value with its reasoning.
* The same station under three spellings, so it proposes merging them.
* A price far off the local trend, so it flags it for review without changing anything.

Each proposal shows the row, the change, the reason and Approve / Reject buttons. Approval is logged, and rejected proposals become eval cases.

**Tools (server-side, always scoped to the caller's uid or to demo)**

|Tool|Purpose|Writes?|
|-|-|-|
|`list\\\_vehicles`|Vehicles with ids, type, fuel grade|No|
|`list\\\_stations`|Stations, nicknames, designated flag|No|
|`query\\\_fillups`|Fill-ups filtered by vehicle, date range, station; capped row count|No|
|`aggregate`|sum / avg / min / max of a metric, grouped by vehicle, station, month or year|No|
|`chart\\\_spec`|Returns a chart spec (type, series, filters) that the UI renders with the same chart components|No|
|`propose\\\_fix`|Creates a pending proposal: fill-up id, field, new value, reason|Proposal only|

The model never does arithmetic over raw rows itself. It calls `aggregate`, so totals and averages are computed in code and are exact.

**Guardrails**

* Demo users: read-only tools only, 10 questions per day, small max-token budget. Signed-in users: 20 questions per day (ADR 0011).
* At most 8 tool calls per question, with a 30-second timeout.
* The system prompt is scoped to fuel and vehicle data and declines anything else.
* Every run logs the question, tool calls, tokens and latency to `agentRuns` for cost tracking and debugging.

**Evals.** Build a set of 30–40 questions over the demo garage with known answers (computed by script) and run it in CI. That gives you a talking point on how you measure an agent, not just how you build one.

## Architecture and tech stack

The React app is static files on Cloudflare Pages. It signs in with Firebase Auth and calls one C# API on Google Cloud Run, which owns the Postgres database and the agent. Every piece runs on a free tier; the only real cost is LLM tokens, which are capped.

\[embedded content: architecture · browser, Firebase, agent function, Claude API]

No client touches the database or the LLM. The API checks the Firebase token, scopes every query to that user, and only the agent's proposals, once approved, change data.

|Layer|Choice|Free-tier limits that matter|
|-|-|-|
|Front end|React + TypeScript + Vite, Tailwind + shadcn/ui, React Router, TanStack Query, Recharts, TanStack Table, React Hook Form + Zod, Papa Parse|Open source|
|Front-end hosting|[Cloudflare Pages](https://pages.cloudflare.com/) at `fuel.jacquets.com`|Unlimited bandwidth and static requests, 500 builds a month|
|API|ASP.NET Core minimal API (.NET 10) in a container on [Google Cloud Run](https://cloud.google.com/run/pricing)|2 million requests a month; scales to zero when idle. Needs a billing account, so set a $1 budget alert|
|Database|[Neon](https://neon.com/pricing) serverless PostgreSQL|$0, no card; 1 GB storage and 100 CU-hours a month per project; sleeps after 5 minutes idle|
|Auth|[Firebase Auth](https://firebase.google.com/docs/auth/limits), Spark plan|$0; anonymous, Google, email/password|
|Real-time|[AWS AppSync Events](https://aws.amazon.com/appsync/pricing/): one WebSocket namespace, channels per user|Built in an existing personal AWS account, so no new-account credits: pay per use ($1.00 per million operations, $0.08 per million connection-minutes), about cents a month at demo volume|
|Crash and error reporting|[Firebase Crashlytics](https://firebase.google.com/docs/crashlytics/web/get-started): web SDK in React, Flutter plugin in phase 2|Free on mobile. The web SDK is in public preview and needs the Blaze plan (pay as you go, no cost at this volume)|
|LLM|Claude API with tool use (Anthropic .NET SDK or HttpClient)|Not free: pay per token, protected by a monthly spend limit|
|Tests|xUnit + Testcontainers (real Postgres), Vitest, React Testing Library, Playwright|Open source|
|CI/CD|GitHub Actions: lint, test, PR preview on Pages, deploy API to Cloud Run on merge|Free for public repos|

**Why C# over Go.** C# is the better choice here. React is already the new skill this project exists to prove, and the résumé story is "a C# architect who now ships React," which matches the .NET-heavy roles you're applying for. Go would be a second new language competing for the same couple of weeks. Its advantage, faster cold starts, is small at this scale.

**Cold starts.** After idle time, the first request wakes both Cloud Run and Neon, so expect a delay of a second or two. The UI shows a skeleton loader, and the landing page calls `/health` in the background so the API is warm by the time someone clicks "Try the demo."

**Alternatives considered.** Supabase (Postgres + auth in one place) pauses free projects after a week without activity, which is bad for a demo link on a résumé. Firebase Firestore and Cloud Functions are dropped because Functions need the paid Blaze plan.

**Real-time with AppSync Events.** The REST API stays the source of truth. After a write commits, it publishes a small event to AppSync, and every client subscribed to that user's channel refreshes the affected TanStack Query cache. Events in v1:

* `import.progress`: the import's stages with their counts: received, validated, saved, finished (or failed). The import is one transaction, so progress is by stage, not by row. Audit started or finished comes with the import auditor (milestone 7).
* `proposal.created`: the import auditor's suggested fixes appear without a reload (milestone 7).
* `fillup.changed`: a fill-up created, edited, deleted or imported in one tab, or logged on the phone (phase 2), updates every other open tab. Station edits and merges send it too, with `action: stations`.
* ~~`agent.token`~~: agent answers stream as server-sent events from `POST /agent/ask` instead, which also works for demo visitors (ADR 0011).

Clients subscribe to `/fuel/users/{uid}/\\\*` (namespace `fuel`; the API publishes to `.../fillups` and `.../imports`) with their Firebase ID token through AppSync's OpenID Connect auth, and a subscribe handler rejects any channel whose uid doesn't match the token. The API publishes over HTTP, SigV4-signed, with a narrowly scoped IAM key kept in Secret Manager, after its transaction commits; a failed publish is logged and never fails the write. The spike that proved this is in ADR 0010. Demo users never connect, because the demo garage never changes.

If you'd rather show GraphQL, an alternative is an AppSync GraphQL API in front of the C# API through HTTP resolvers, with subscriptions on its mutations. That's more to build, and it duplicates the REST contract.

**Crashlytics.** The React app reports unhandled errors and failed API calls with the user id and route. The Flutter app adds native crash reports. Both show up in one Firebase console. Upgrade the Firebase project to Blaze only for the web SDK, and keep a $1 budget alert on it.

**Repository layout.** One public monorepo, `fuel-tracker`, holds every tier, so a change that spans the API and the UI lands in one pull request. The database itself lives in Neon; the repo holds its schema (EF Core migrations) and seed scripts.

```
fuel-tracker/
  web/            React + TypeScript (Vite)
  api/            ASP.NET Core solution: Api, Domain, Infrastructure (EF Core + migrations), Agent, tests
  db/             seed-demo scripts, sample anonymized CSVs
  mobile/         Flutter app (Phase 2)
  infra/          Dockerfile, Cloud Run and AppSync config
  docs/           design.md, ADRs, screenshots
  .github/        workflows, path-filtered: web/\\\*\\\* builds the web app, api/\\\*\\\* builds the API
  CLAUDE.md
```

## Security, cost and privacy

The LLM key and database connection string never reach the browser, and the API, not the UI, enforces who can see what.

* **Authorization:** ASP.NET Core JWT bearer auth validates Firebase ID tokens. Every repository method takes the caller's user id; anonymous callers resolve to the demo user and get read-only endpoints. Integration tests prove one user can't read another's rows.
* **Secrets:** the Claude key, Neon connection string and AppSync publisher key live in Google Secret Manager (free at this volume), mounted into Cloud Run.
* **Abuse:** Cloudflare Turnstile on the landing page, per-uid rate limits in the API (ASP.NET Core rate limiter), and CORS locked to `fuel.jacquets.com`.
* **Cost:** a monthly spend limit on the LLM account and a $1 budget alert on the Google Cloud billing account. Cap Cloud Run max instances at 2. Demo questions are limited and use a cheap model.
* **Privacy:** the demo data is anonymized (no real station addresses or exact dates). Your real data stays in your own account, not in the public repo. Settings has a "Delete my data" button that removes all of a user's rows.

## Milestones

Ship a deployed demo after milestone 3, so there is a link for applications early; the agent comes after the charts work.

1. **Skeleton:** Vite + React + TS on Cloudflare Pages at `fuel.jacquets.com`; ASP.NET Core API on Cloud Run with `/health`; Neon project; Firebase Auth with anonymous and Google sign-in; GitHub Actions running lint and tests.
   * **1b. Theme:** light and dark mode in Seahawks colors (light is the away white uniform, dark is the all-navy home), with a Light / Dark / System switch.
2. **Data:** EF Core schema and migrations, authorization with integration tests, the GasBuddy CSV importer, demo seed script.
3. **Dashboard:** filter bar, the four requested charts, KPI tiles, Turnstile and per-uid rate limits in the API. Deploy and add the link to the résumé.
4. **Depth:** monthly spend, cost per mile, station comparison, fill-ups table, stations screen, vehicle detail.
5. **Real-time:** AppSync Events namespace, per-user channel authorization, import progress and `fillup.changed` events.
6. **Agent, ask mode:** agent endpoint in the API, read-only tools, chat panel with streamed answers, inline chart specs, rate limits.
7. **Agent, import auditor:** `propose\\\_fix`, live proposals with approve/reject, run logging, the eval set in CI.
8. **Polish:** README with screenshots and the architecture diagram, short demo video, accessibility pass, Crashlytics in the web app.
9. **Flutter app:** see Phase 2 below.

## Phase 2: Flutter app

Once the web app ships, a Flutter app for iOS and Android uses the same API, Firebase accounts and AppSync channels. That adds a client without adding a backend, and shows one architecture serving web and mobile.

**Scope.** The phone gets what it does better than the web: a fast "log a fill-up" form at the pump, with the vehicle and nearest designated station preselected. It also gets the dashboard charts, the fill-up list, the agent chat, and demo mode. As a stretch goal, the agent could read a photo of the pump display or receipt and pre-fill the form.

**Stack.** Flutter with Riverpod and go\_router; a Dart client generated from the API's OpenAPI spec, so web and mobile share one contract; fl\_chart; firebase\_auth; firebase\_crashlytics; and a small Dart client for the AppSync Events WebSocket protocol.

**App store requirements**

* Apple Developer Program ($99 a year) and Google Play developer account ($25 one time), the only fixed costs in the project.
* Offer Sign in with Apple next to Google sign-in on iOS.
* In-app account deletion, which reuses "Delete my data."
* Demo mode gives store reviewers a way in without credentials.
* Privacy labels that declare Crashlytics crash data.

**Build and release.** GitHub Actions with fastlane, or Codemagic's free tier, building signed releases to TestFlight and Play internal testing on each tagged release.

## Open questions

* \[ ] Confirm with a full-year export that one file holds every vehicle on the account.
* \[x] Which three vehicles go in the demo, and how far should dates and stations be shifted? A RAV4 and an F-150 derived from a real log, the NC750X, dates shifted 38 days back (ADR 0007).
* \[x] Use an existing AWS account (older free tier) or open a new one (6 months of credits)? An existing personal account, separate from any work account (ADR 0010).
* \[x] AppSync Events (as designed) or AppSync GraphQL? AppSync Events (ADR 0010).

