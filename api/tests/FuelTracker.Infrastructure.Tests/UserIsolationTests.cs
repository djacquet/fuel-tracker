using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Import;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.Extensions.DependencyInjection;

namespace FuelTracker.Infrastructure.Tests;

public class UserIsolationTests(PostgresFixture database)
{
    [Fact]
    public async Task One_user_cannot_read_another_users_rows()
    {
        string owner = Sample.NewUserId();
        string other = Sample.NewUserId();
        await database.ImportAsync(owner, await Sample.ReadRowsAsync());
        Vehicle vehicle = Assert.Single(await database.VehiclesAsync(owner));

        Assert.Empty(await database.VehiclesAsync(other));
        Assert.Empty(await database.StationsAsync(other));
        Assert.Empty(await database.FillupsAsync(other));

        await using AsyncServiceScope scope = database.CreateScope();
        FillupRepository fillups = scope.ServiceProvider.GetRequiredService<FillupRepository>();
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        Assert.Empty(await fillups.ListAsync(other, vehicle.Id, null, null, cancellationToken));
        Assert.Empty(await fillups.ListForUpdateAsync(other, [vehicle.Id], cancellationToken));
    }

    [Fact]
    public async Task One_user_cannot_import_into_another_users_vehicle()
    {
        string owner = Sample.NewUserId();
        string other = Sample.NewUserId();
        IReadOnlyList<ImportRow> rows = await Sample.ReadRowsAsync();
        await database.ImportAsync(owner, [.. rows.Take(2)]);
        Vehicle vehicle = Assert.Single(await database.VehiclesAsync(owner));

        ImportResult result = await database.ImportAsync(other, [.. rows.Skip(2)], new VehicleMapping(Sample.Motorcycle, vehicle.Id, null));

        Assert.Equal(0, result.Inserted);
        Assert.All(result.Rejected, issue => Assert.Equal([$"Vehicle {vehicle.Id} was not found."], issue.Reasons));
        Assert.Equal(2, (await database.FillupsAsync(owner)).Count);
    }

    [Fact]
    public async Task Deleting_a_users_data_leaves_other_users_alone()
    {
        string owner = Sample.NewUserId();
        string other = Sample.NewUserId();
        IReadOnlyList<ImportRow> rows = await Sample.ReadRowsAsync();
        await database.ImportAsync(owner, rows);
        await database.ImportAsync(other, rows);

        await using (AsyncServiceScope scope = database.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<UserRepository>().DeleteDataAsync(owner, TestContext.Current.CancellationToken);
        }

        Assert.Empty(await database.VehiclesAsync(owner));
        Assert.Empty(await database.StationsAsync(owner));
        Assert.Empty(await database.FillupsAsync(owner));
        Assert.Equal(13, (await database.FillupsAsync(other)).Count);
    }
}
