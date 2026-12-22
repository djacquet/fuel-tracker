using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Import;
using FuelTracker.Infrastructure.Import;
using Microsoft.Extensions.DependencyInjection;

namespace FuelTracker.Infrastructure.Tests;

public class DemoSeederTests(PostgresFixture database) : IDisposable
{
    private readonly DirectoryInfo _directory = Directory.CreateTempSubdirectory("fuel-tracker-demo-");

    [Fact]
    public async Task Seeding_twice_replaces_the_demo_garage()
    {
        File.Copy(Sample.CsvPath, Path.Combine(_directory.FullName, "motorcycle.csv"));
        await File.WriteAllTextAsync(
            Path.Combine(_directory.FullName, DemoSeeder.ManifestFile),
            $$"""{ "vehicles": [ { "name": "{{Sample.Motorcycle}}", "type": "motorcycle" } ] }""",
            TestContext.Current.CancellationToken);

        await SeedAsync();
        ImportResult second = await SeedAsync();

        Assert.Equal(13, second.Inserted);
        Assert.Equal(VehicleType.Motorcycle, Assert.Single(await database.VehiclesAsync(User.DemoUserId)).Type);
        Assert.Equal(13, (await database.FillupsAsync(User.DemoUserId)).Count);
        Assert.Empty(database.Realtime.For(User.DemoUserId));
    }

    [Fact]
    public async Task Seeding_with_a_bad_row_keeps_the_previous_demo_garage()
    {
        string csv = await File.ReadAllTextAsync(Sample.CsvPath, TestContext.Current.CancellationToken);
        await File.WriteAllTextAsync(Path.Combine(_directory.FullName, "motorcycle.csv"), csv.Replace("\"USD\"", "\"CAD\""), TestContext.Current.CancellationToken);
        await File.WriteAllTextAsync(Path.Combine(_directory.FullName, DemoSeeder.ManifestFile), """{ "vehicles": [] }""", TestContext.Current.CancellationToken);
        int before = (await database.FillupsAsync(User.DemoUserId)).Count;

        await Assert.ThrowsAsync<InvalidOperationException>(SeedAsync);

        Assert.Equal(before, (await database.FillupsAsync(User.DemoUserId)).Count);
    }

    [Fact]
    public async Task The_manifest_sets_station_nicknames_and_rejects_unknown_stations()
    {
        File.Copy(Sample.CsvPath, Path.Combine(_directory.FullName, "motorcycle.csv"));
        string manifest = Path.Combine(_directory.FullName, DemoSeeder.ManifestFile);
        await File.WriteAllTextAsync(
            manifest,
            $$"""
            {
              "vehicles": [ { "name": "{{Sample.Motorcycle}}", "type": "motorcycle" } ],
              "stations": [ { "gasBuddyStationId": "87591", "nickname": "Usual", "designated": true } ]
            }
            """,
            TestContext.Current.CancellationToken);

        await SeedAsync();

        Station station = Assert.Single(await database.StationsAsync(User.DemoUserId), s => s.IsDesignated);
        Assert.Equal(("87591", "Usual"), (station.GasBuddyStationId, station.Nickname));

        await File.WriteAllTextAsync(
            manifest,
            $$"""
            {
              "vehicles": [ { "name": "{{Sample.Motorcycle}}", "type": "motorcycle" } ],
              "stations": [ { "gasBuddyStationId": "1", "nickname": null, "designated": true } ]
            }
            """,
            TestContext.Current.CancellationToken);

        await Assert.ThrowsAsync<InvalidOperationException>(SeedAsync);
        Assert.Equal("Usual", Assert.Single(await database.StationsAsync(User.DemoUserId), s => s.IsDesignated).Nickname);
    }

    [Fact]
    public async Task The_committed_demo_garage_seeds_with_three_mpg_bands()
    {
        await using AsyncServiceScope scope = database.CreateScope();
        ImportResult result = await scope.ServiceProvider.GetRequiredService<DemoSeeder>()
            .SeedAsync(Path.Combine(AppContext.BaseDirectory, "Demo"), TestContext.Current.CancellationToken);

        IReadOnlyList<Vehicle> vehicles = await database.VehiclesAsync(User.DemoUserId);
        IReadOnlyList<Fillup> fillups = await database.FillupsAsync(User.DemoUserId);
        Assert.Equal(fillups.Count, result.Inserted);
        Assert.DoesNotContain(fillups, f => f.MpgMismatch);
        Assert.Equal(3, vehicles.Count);
        Assert.InRange(AverageMpg("2024 Ford F-150 XLT 5.0L"), 17m, 21m);
        Assert.InRange(AverageMpg("2019 Toyota RAV4 LE AWD"), 23m, 27m);
        Assert.InRange(AverageMpg(Sample.Motorcycle), 65m, 80m);

        IReadOnlyList<Station> designated = [.. (await database.StationsAsync(User.DemoUserId)).Where(s => s.IsDesignated)];
        Assert.Equal(["Home Costco", "Maverik", "Sinclair", "Work Costco"], designated.Select(s => s.Nickname ?? s.Name).Order());

        decimal AverageMpg(string name)
        {
            Vehicle vehicle = Assert.Single(vehicles, v => v.Name == name);
            Fillup[] rows = [.. fillups.Where(f => f.VehicleId == vehicle.Id && f.Mpg is not null)];
            return rows.Sum(f => f.MilesDriven ?? 0) / rows.Sum(f => f.Gallons);
        }
    }

    public void Dispose()
    {
        _directory.Delete(true);
        GC.SuppressFinalize(this);
    }

    private async Task<ImportResult> SeedAsync()
    {
        await using AsyncServiceScope scope = database.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<DemoSeeder>().SeedAsync(_directory.FullName, TestContext.Current.CancellationToken);
    }
}
