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

Open http://localhost:5173.

## Import your fill-ups

Export your fuel logs from the GasBuddy app one year at a time (Settings → Profile Settings → Vehicle & Driving Data → Export Fuel). Sign in, choose **Import CSV** on the dashboard, and pick the files. The browser reads them, you choose where each vehicle's fill-ups go, preview the rows, and the API checks and stores them. Importing the same file again skips the rows that are already there.

To try it without your own data, use `db/samples/mileage-import.csv`. Demo mode is read-only and has no import.

## Tests

```powershell
cd api; dotnet test
cd web; npm test
```

## Deploy

Merging into `main` deploys whatever changed: the API to Google Cloud Run (after running migrations as the `fuel-migrate` job) and the web app to Cloudflare Pages. Both workflows can also be started by hand from the Actions tab. See `docs/adr/0008-first-deploy.md` for the setup.

To reseed the demo garage in Neon, use the direct connection string from Neon:

```powershell
cd api
$env:ConnectionStrings__FuelTracker = "<Neon direct connection string>"
dotnet run --project src/FuelTracker.Api -- seed-demo
Remove-Item Env:ConnectionStrings__FuelTracker
```
