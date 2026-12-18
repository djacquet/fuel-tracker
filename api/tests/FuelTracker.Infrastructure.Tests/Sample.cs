using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Fillups;
using FuelTracker.Domain.Import;
using FuelTracker.Infrastructure.Import;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.Extensions.DependencyInjection;

namespace FuelTracker.Infrastructure.Tests;

internal static class Sample
{
    public const string Motorcycle = "2019 Honda NC750X";
    public static readonly string CsvPath = Path.Combine(AppContext.BaseDirectory, "Samples", "mileage-import.csv");

    public static string NewUserId() => $"test-{Guid.NewGuid():N}";

    public static async Task<IReadOnlyList<ImportRow>> ReadRowsAsync()
    {
        using StreamReader reader = new(CsvPath);
        return await GasBuddyCsvReader.ReadAsync(reader, "mileage-import.csv", TestContext.Current.CancellationToken);
    }

    public static FillupInput Input(DateOnly date, int odometer) =>
        new(null, date, odometer, 3m, 3.50m, 10.50m, "UNL88", true, false, null);

    public static FillupInput InputFrom(Fillup fillup) => new(
        fillup.StationId,
        fillup.Date,
        fillup.Odometer,
        fillup.Gallons,
        fillup.PricePerGallon,
        fillup.TotalCost,
        fillup.FuelType,
        fillup.IsFull,
        fillup.MissedPrevious,
        fillup.Notes);

    public static async Task<ImportResult> ImportAsync(
        this PostgresFixture database,
        string userId,
        IReadOnlyList<ImportRow> rows,
        params VehicleMapping[] vehicles)
    {
        await using AsyncServiceScope scope = database.CreateScope();
        IReadOnlyList<VehicleMapping> mappings = vehicles.Length > 0 ? vehicles : [new VehicleMapping(Motorcycle, null, VehicleType.Motorcycle)];
        return await scope.ServiceProvider.GetRequiredService<ImportService>()
            .ImportAsync(userId, new ImportRequest(rows, mappings), TestContext.Current.CancellationToken);
    }

    public static async Task<IReadOnlyList<Fillup>> FillupsAsync(this PostgresFixture database, string userId)
    {
        await using AsyncServiceScope scope = database.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<FillupRepository>()
            .ListAsync(userId, null, null, null, TestContext.Current.CancellationToken);
    }

    public static async Task<IReadOnlyList<Vehicle>> VehiclesAsync(this PostgresFixture database, string userId)
    {
        await using AsyncServiceScope scope = database.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<VehicleRepository>().ListAsync(userId, TestContext.Current.CancellationToken);
    }

    public static async Task<IReadOnlyList<Station>> StationsAsync(this PostgresFixture database, string userId)
    {
        await using AsyncServiceScope scope = database.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<StationRepository>().ListAsync(userId, TestContext.Current.CancellationToken);
    }
}
