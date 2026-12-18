using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Fillups;
using FuelTracker.Domain.Import;
using FuelTracker.Infrastructure.Fillups;
using FuelTracker.Infrastructure.Repositories;
using FuelTracker.Infrastructure.Stations;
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
    public async Task One_user_cannot_change_another_users_fillups()
    {
        string owner = Sample.NewUserId();
        string other = Sample.NewUserId();
        await database.ImportAsync(owner, await Sample.ReadRowsAsync());
        await database.ImportAsync(other, await Sample.ReadRowsAsync());
        IReadOnlyList<Fillup> before = await database.FillupsAsync(owner);
        Fillup last = before[^1];
        Station otherStation = (await database.StationsAsync(other))[0];
        FillupInput input = Sample.Input(last.Date.AddDays(7), last.Odometer + 150);
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;

        await using AsyncServiceScope scope = database.CreateScope();
        FillupService service = scope.ServiceProvider.GetRequiredService<FillupService>();
        FillupWriteResult intoVehicle = await service.CreateAsync(other, last.VehicleId, input, cancellationToken);
        FillupWriteResult withStation = await service.CreateAsync(owner, last.VehicleId, input with { StationId = otherStation.Id }, cancellationToken);
        FillupWriteResult update = await service.UpdateAsync(other, last.Id, input, cancellationToken);
        bool deleted = await service.DeleteAsync(other, last.Id, cancellationToken);

        Assert.Equal(FillupRules.VehicleIdField, Assert.Single(Assert.IsType<FillupWriteResult.Invalid>(intoVehicle).Errors).Field);
        Assert.Equal(FillupRules.StationIdField, Assert.Single(Assert.IsType<FillupWriteResult.Invalid>(withStation).Errors).Field);
        Assert.IsType<FillupWriteResult.NotFound>(update);
        Assert.False(deleted);
        Assert.Equal(before.Select(f => (f.Id, f.Odometer)), (await database.FillupsAsync(owner)).Select(f => (f.Id, f.Odometer)));
    }

    [Fact]
    public async Task One_user_cannot_change_or_merge_another_users_stations()
    {
        string owner = Sample.NewUserId();
        string other = Sample.NewUserId();
        await database.ImportAsync(owner, await Sample.ReadRowsAsync());
        await database.ImportAsync(other, await Sample.ReadRowsAsync());
        IReadOnlyList<Station> owned = await database.StationsAsync(owner);
        Station otherStation = (await database.StationsAsync(other))[0];
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;

        await using AsyncServiceScope scope = database.CreateScope();
        StationService service = scope.ServiceProvider.GetRequiredService<StationService>();
        Station? updated = await service.UpdateAsync(other, owned[0].Id, new StationChanges("Mine", true), cancellationToken);
        StationMergeResult mergeTheirs = await service.MergeAsync(other, owned[0].Id, otherStation.Id, cancellationToken);
        StationMergeResult mergeIntoTheirs = await service.MergeAsync(owner, owned[0].Id, otherStation.Id, cancellationToken);

        Assert.Null(updated);
        Assert.IsType<StationMergeResult.NotFound>(mergeTheirs);
        Assert.IsType<StationMergeResult.Invalid>(mergeIntoTheirs);
        IReadOnlyList<Station> after = await database.StationsAsync(owner);
        Assert.Equal(owned.Select(s => s.Id), after.Select(s => s.Id));
        Assert.All(after, s => Assert.Equal((null, false), (s.Nickname, s.IsDesignated)));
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
