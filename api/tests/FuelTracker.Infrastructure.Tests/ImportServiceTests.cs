using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Import;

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
}
