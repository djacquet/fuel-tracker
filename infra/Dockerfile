# Build from the repo root: docker build -f infra/Dockerfile api
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /source

COPY global.json Directory.Build.props ./
COPY src/FuelTracker.Api/FuelTracker.Api.csproj src/FuelTracker.Api/
COPY src/FuelTracker.Domain/FuelTracker.Domain.csproj src/FuelTracker.Domain/
COPY src/FuelTracker.Infrastructure/FuelTracker.Infrastructure.csproj src/FuelTracker.Infrastructure/
COPY src/FuelTracker.Agent/FuelTracker.Agent.csproj src/FuelTracker.Agent/
RUN dotnet restore src/FuelTracker.Api

COPY src/ src/
RUN dotnet publish src/FuelTracker.Api -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "FuelTracker.Api.dll"]
