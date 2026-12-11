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
