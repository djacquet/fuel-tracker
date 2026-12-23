# fuel-tracker
a React + TypeScript dashboard for years of GasBuddy fill-up logs. It charts price, MPG and spending per vehicle, and includes an AI agent that answers questions about the data and audits imports. Built with ASP.NET Core, PostgreSQL, Firebase Auth and AppSync. Try it without signing up in demo mode.

## Run it locally

You need Docker, the .NET 10 SDK, Node 24, and a Firebase project with Anonymous and Google sign-in enabled.

1. **Database password:** copy `.env.example` to `.env` and set a password.
2. **Web settings:** copy `web/.env.example` to `web/.env.local` and fill in your Firebase values.
3. **API settings:** set `Firebase:ProjectId` in `api/src/FuelTracker.Api/appsettings.json`, then store the connection string:

   ```powershell
   dotnet user-secrets set "ConnectionStrings:FuelTracker" "Host=localhost;Database=fuel_tracker;Username=fuel_tracker;Password=<password>" --project api/src/FuelTracker.Api
   ```

4. **Database:** start it and apply migrations.

   ```powershell
   docker compose up -d --wait
   cd api
   dotnet tool restore
   dotnet ef database update -p src/FuelTracker.Infrastructure -s src/FuelTracker.Api
   ```

5. **Apps:** run each in its own terminal, or use the **Everything** run configuration in Rider.

   ```powershell
   cd api; dotnet run --project src/FuelTracker.Api
   cd web; npm install; npm run dev
   ```

6. **Real-time (optional, off until configured):** needs the AppSync Event API from `infra/appsync/README.md`.
   Put its hosts in `web/.env.local` (`VITE_APPSYNC_HTTP_HOST`, `VITE_APPSYNC_REALTIME_HOST`), and the HTTP
   host and publisher key in the API's user-secrets (`AppSync:HttpHost`, `AppSync:AccessKeyId`,
   `AppSync:SecretAccessKey`), then restart both apps.

7. **Ask (optional):** needs a Claude API key from the Claude Console (platform.claude.com). Store it in the
   API's user-secrets without it showing on screen, then restart the API:

   ```powershell
   $key = Read-Host -MaskInput 'Anthropic API key'
   dotnet user-secrets set "Anthropic:ApiKey" $key --project api/src/FuelTracker.Api
   Remove-Variable key
   ```

   In development the API also accepts `ANTHROPIC_API_KEY` or an `ant auth login` sign-in instead.

Open http://localhost:5173.

## Import your fill-ups

Export your fuel logs from the GasBuddy app one year at a time (Settings → Profile Settings → Vehicle & Driving Data → Export Fuel). Sign in, choose **Import CSV** on the dashboard, and pick the files. The browser reads them, you choose where each vehicle's fill-ups go, preview the rows, and the API checks and stores them. Importing the same file again skips the rows that are already there.

To try it without your own data, use `db/samples/mileage-import.csv`. Demo mode is read-only and has no import.

## Fill-ups, stations and vehicles

- **Fill-ups:** sort, filter and search every fill-up. Signed-in users can add, edit and delete them by hand; the import rules apply, and MPG is recomputed for the vehicle.
- **Stations:** visits, gallons and average price per station. Give a station a nickname, mark it as designated so the dashboard's station charts feature it, or merge a duplicate into another station. A merge cannot be undone.
- **Vehicles:** choose a vehicle on the dashboard to see its charts and fill-ups.

A fill-up deleted by hand, or one whose date or odometer was edited, comes back if you import the same GasBuddy file again. See `docs/adr/0009-station-merge-and-hand-edits.md`.

## Real-time

Every open tab of a signed-in user stays current: after a fill-up or station changes, or an import finishes, the API publishes an event to AWS AppSync Events and each tab refetches its lists. While an import runs, the Import page shows its stages (received, validated, saved, finished) with counts. Demo mode never connects, because the demo garage never changes. See `docs/adr/0010-real-time-with-appsync-events.md` and `infra/appsync/README.md`.

## Ask

Choose **Ask** on any page to ask a question about your fill-ups in plain English, such as "How much did I spend on fuel in the last 12 months?" or "Does paying more per gallon get me better MPG?". The API runs Claude with read-only tools over your own garage: it looks up vehicles and stations and leaves the arithmetic to an `aggregate` tool, so the numbers match the dashboard. Answers stream in as they are written, can include a dashboard chart, and follow-up questions keep the last six exchanges as context. The agent changes nothing.

Signed-in users get Claude Sonnet 5.5 and 20 questions a day; demo mode uses Claude Haiku 5.5 with 10 questions per demo session. Each question is logged to the `agent_runs` table with its model, tool calls, tokens and latency; the answer text is not kept. Without an API key the Ask button still shows, and the API answers that the assistant is unavailable. See `docs/adr/0011-agent-ask-mode.md`.

## Tests

```powershell
cd api; dotnet test
cd web; npm test
```

## Deploy

Merging into `main` deploys whatever changed: the API to Google Cloud Run (after running migrations as the `fuel-migrate` job), the web app to Cloudflare Pages, and the AppSync Event API to AWS through CloudFormation. Both workflows can also be started by hand from the Actions tab. See `docs/adr/0008-first-deploy.md` for the setup.

- Web: https://fuel.jacquets.com (Cloudflare Pages project `fuel-tracker`)
- API: https://fuel-api-551636354137.us-west1.run.app (Cloud Run service `fuel-api` in project `fuel-logbook-c5af3`, region `us-west1`)
- Real-time: AppSync Event API `fuel-events` in AWS `us-west-2` (stack `fuel-events`, AWS CLI profile `fuel`)
- Secrets: `fuel-db-pooled`, `fuel-db-direct`, `turnstile-secret`, `demo-pass-key`, `appsync-publisher-key`, `appsync-publisher-secret` and `anthropic-api-key` in Secret Manager. Connection strings use the .NET key-value form (`Host=...;Database=...`) with no surrounding quotes. After changing a secret, run **Deploy API** again.

To reseed the demo garage in Neon, read the direct connection string from Secret Manager so it never shows on screen:

```powershell
cd api
$env:ConnectionStrings__FuelTracker = gcloud secrets versions access latest --secret fuel-db-direct
dotnet run --project src/FuelTracker.Api -- seed-demo
Remove-Item Env:ConnectionStrings__FuelTracker
```

If **Deploy API** fails at "Apply database migrations", read the job's log:

```powershell
gcloud logging read 'resource.type="cloud_run_job" AND resource.labels.job_name="fuel-migrate"' --freshness 1h --order asc --format='value(textPayload)'
```
