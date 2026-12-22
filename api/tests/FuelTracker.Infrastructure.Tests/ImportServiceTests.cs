using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Import;
using FuelTracker.Infrastructure.Import;
using FuelTracker.Infrastructure.Realtime;
using Microsoft.Extensions.DependencyInjection;

namespace FuelTracker.Infrastructure.Tests;

public class ImportServiceTests(PostgresFixture database)
{
    [Fact]
    public async Task Importing_the_sample_creates_the_vehicle_stations_and_fillups()
    {
        string userId = Sample.NewUserId();
        IReadOnlyList<ImportRow> rows = await Sample.ReadRowsAsync();
        int stationCount = rows.Select(r => r.StationLink).Distinct().Count();

        ImportResult result = await database.ImportAsync(userId, rows);

        Assert.Equal(13, result.Inserted);
        Assert.Equal([Sample.Motorcycle], result.VehiclesCreated);
        Assert.Equal(stationCount, result.StationsCreated);
        Assert.Empty(result.Duplicates);
        Assert.Empty(result.Rejected);

        Vehicle vehicle = Assert.Single(await database.VehiclesAsync(userId));
        Assert.Equal((VehicleType.Motorcycle, 2019, "Honda", "NC750X", "UNL88"), (vehicle.Type, vehicle.Year, vehicle.Make, vehicle.Model, vehicle.FuelGrade));
        Assert.Equal(stationCount, (await database.StationsAsync(userId)).Count);

        IReadOnlyList<Fillup> fillups = await database.FillupsAsync(userId);
        Assert.Equal(13, fillups.Count);
        Assert.Null(fillups[0].Mpg);
        Assert.All(fillups.Skip(1), f => Assert.NotNull(f.Mpg));
        Assert.All(fillups, f => Assert.False(f.MpgMismatch));
        Assert.Equal(72.70m, fillups[^1].Mpg);
        Assert.Equal(72.6m, fillups[^1].GasBuddyMpg);
        Assert.Equal(143, fillups[^1].MilesDriven);
    }

    [Fact]
    public async Task Importing_the_same_file_again_skips_every_row()
    {
        string userId = Sample.NewUserId();
        IReadOnlyList<ImportRow> rows = await Sample.ReadRowsAsync();
        await database.ImportAsync(userId, rows);

        ImportResult again = await database.ImportAsync(userId, rows);

        Assert.Equal(0, again.Inserted);
        Assert.Equal(13, again.Duplicates.Count);
        Assert.Empty(again.VehiclesCreated);
        Assert.Equal(0, again.StationsCreated);
        Assert.Equal(13, (await database.FillupsAsync(userId)).Count);
    }

    [Fact]
    public async Task Importing_an_earlier_year_later_recomputes_mpg_across_both()
    {
        string userId = Sample.NewUserId();
        IReadOnlyList<ImportRow> rows = await Sample.ReadRowsAsync();
        DateOnly split = new(2023, 1, 1);

        await database.ImportAsync(userId, [.. rows.Where(r => r.Date >= split)]);
        Fillup firstOfLater = (await database.FillupsAsync(userId))[0];
        Assert.Null(firstOfLater.Mpg);

        ImportResult earlier = await database.ImportAsync(userId, [.. rows.Where(r => r.Date < split)]);

        Assert.Empty(earlier.VehiclesCreated);
        Fillup recomputed = Assert.Single(await database.FillupsAsync(userId), f => f.Id == firstOfLater.Id);
        Assert.Equal(68.67m, recomputed.Mpg);
        Assert.Equal(160, recomputed.MilesDriven);
    }

    [Fact]
    public async Task Bad_rows_are_reported_and_the_rest_are_imported()
    {
        string userId = Sample.NewUserId();
        IReadOnlyList<ImportRow> rows = await Sample.ReadRowsAsync();
        ImportRow cad = rows[0] with { Currency = "CAD" };
        ImportRow typo = rows[5] with { Odometer = rows[5].Odometer * 10 };

        ImportResult result = await database.ImportAsync(userId, [cad, typo, .. rows.Skip(1).Where(r => r != rows[5])]);

        Assert.Equal(11, result.Inserted);
        Assert.Equal([cad.RowNumber, typo.RowNumber], result.Rejected.Select(r => r.RowNumber));
        Assert.Equal("Currency 'CAD' is not supported; only USD is.", Assert.Single(result.Rejected[0].Reasons));
        Assert.StartsWith($"Odometer {(int)typo.Odometer} is out of order", Assert.Single(result.Rejected[1].Reasons));
    }

    [Fact]
    public async Task Rows_mapped_to_an_existing_vehicle_join_it_instead_of_creating_one()
    {
        string userId = Sample.NewUserId();
        IReadOnlyList<ImportRow> rows = await Sample.ReadRowsAsync();
        await database.ImportAsync(userId, [.. rows.Take(6)]);
        Vehicle existing = Assert.Single(await database.VehiclesAsync(userId));

        ImportResult result = await database.ImportAsync(
            userId,
            [.. rows.Skip(6).Select(r => r with { Vehicle = "My bike" })],
            new VehicleMapping("My bike", existing.Id, null));

        Assert.Equal(7, result.Inserted);
        Assert.Empty(result.VehiclesCreated);
        Assert.Single(await database.VehiclesAsync(userId));
        Assert.Equal(13, (await database.FillupsAsync(userId)).Count);
    }

    [Fact]
    public async Task New_vehicles_default_to_car_unless_mapped()
    {
        string userId = Sample.NewUserId();
        IReadOnlyList<ImportRow> rows = await Sample.ReadRowsAsync();

        await database.ImportAsync(userId, rows, new VehicleMapping("Some other vehicle", null, VehicleType.Motorcycle));

        Assert.Equal(VehicleType.Car, Assert.Single(await database.VehiclesAsync(userId)).Type);
    }

    [Fact]
    public async Task An_import_publishes_its_stages_then_one_fillup_change()
    {
        string userId = Sample.NewUserId();
        IReadOnlyList<ImportRow> rows = await Sample.ReadRowsAsync();
        Guid importId = Guid.NewGuid();

        ImportResult result = await ImportAsync(userId, [rows[0] with { Currency = "CAD" }, .. rows.Skip(1)], importId, CancellationToken.None);

        Vehicle vehicle = Assert.Single(await database.VehiclesAsync(userId));
        IReadOnlyList<Published> published = database.Realtime.For(userId);
        RealtimeEvent[] stages =
        [
            new ImportProgress(importId, ImportStage.Received) { Rows = 13 },
            new ImportProgress(importId, ImportStage.Validated) { Valid = 12, Rejected = 1 },
            new ImportProgress(importId, ImportStage.Saved) { Inserted = 12, Duplicates = 0 },
            new ImportProgress(importId, ImportStage.Finished)
            {
                Inserted = 12,
                Duplicates = 0,
                Rejected = 1,
                VehiclesCreated = 1,
                StationsCreated = result.StationsCreated,
            },
        ];
        Assert.Equal(stages, published.Take(4).Select(p => p.Event));
        Assert.All(published.Take(4), p => Assert.Equal(RealtimeChannel.Imports, p.Channel));
        Assert.Equal([0, 0, 12, 12, 12], published.Select(p => p.CommittedFillups));

        Assert.Equal(RealtimeChannel.Fillups, published[4].Channel);
        FillupChanged changed = Assert.IsType<FillupChanged>(published[4].Event);
        Assert.Equal((FillupChangeAction.Imported, null), (changed.Action, changed.FillupId));
        Assert.Equal([vehicle.Id], changed.VehicleIds);
    }

    [Fact]
    public async Task A_later_import_names_the_existing_vehicle_and_one_with_nothing_new_sends_no_change()
    {
        string userId = Sample.NewUserId();
        IReadOnlyList<ImportRow> rows = await Sample.ReadRowsAsync();
        await database.ImportAsync(userId, [.. rows.Take(6)]);
        Vehicle vehicle = Assert.Single(await database.VehiclesAsync(userId));
        int published = database.Realtime.For(userId).Count;

        await database.ImportAsync(userId, rows);
        await database.ImportAsync(userId, rows);

        Published[] events = [.. database.Realtime.For(userId).Skip(published)];
        Assert.Equal(9, events.Length);
        FillupChanged changed = Assert.IsType<FillupChanged>(events[4].Event);
        Assert.Equal([vehicle.Id], changed.VehicleIds);
        Assert.Equal(new ImportProgress(((ImportProgress)events[5].Event).ImportId, ImportStage.Received) { Rows = 13 }, events[5].Event);
        Assert.Equal(ImportStage.Finished, Assert.IsType<ImportProgress>(events[8].Event).Stage);
        Assert.All(events.Skip(5), e => Assert.Equal(RealtimeChannel.Imports, e.Channel));
    }

    [Fact]
    public async Task An_import_that_fails_publishes_failed_and_commits_nothing()
    {
        string userId = Sample.NewUserId();
        Guid importId = Guid.NewGuid();
        using CancellationTokenSource cancelled = new();
        await cancelled.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(
            async () => await ImportAsync(userId, await Sample.ReadRowsAsync(), importId, cancelled.Token));

        IReadOnlyList<Published> published = database.Realtime.For(userId);
        Assert.Equal(
            [ImportStage.Received, ImportStage.Validated, ImportStage.Failed],
            published.Select(p => Assert.IsType<ImportProgress>(p.Event).Stage));
        Assert.All(published, p => Assert.Equal((importId, 0), (((ImportProgress)p.Event).ImportId, p.CommittedFillups)));
    }

    private async Task<ImportResult> ImportAsync(string userId, IReadOnlyList<ImportRow> rows, Guid importId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = database.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ImportService>().ImportAsync(
            userId,
            new ImportRequest(rows, [new VehicleMapping(Sample.Motorcycle, null, VehicleType.Motorcycle)], importId),
            cancellationToken);
    }
}
