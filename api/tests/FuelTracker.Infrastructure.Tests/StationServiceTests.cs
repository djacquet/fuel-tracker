using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Fillups;
using FuelTracker.Domain.Import;
using FuelTracker.Infrastructure.Fillups;
using FuelTracker.Infrastructure.Realtime;
using FuelTracker.Infrastructure.Repositories;
using FuelTracker.Infrastructure.Stations;
using Microsoft.Extensions.DependencyInjection;

namespace FuelTracker.Infrastructure.Tests;

public class StationServiceTests(PostgresFixture database)
{
    [Fact]
    public async Task Update_sets_and_clears_the_nickname_and_designated_flag()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        Station station = (await database.StationsAsync(userId))[0];

        Station? named = await UpdateAsync(userId, station.Id, new StationChanges("  Home  ", true));
        Station? unchanged = await UpdateAsync(userId, station.Id, new StationChanges(null, null));
        Station? cleared = await UpdateAsync(userId, station.Id, new StationChanges("", false));

        Assert.Equal(("Home", true), (named?.Nickname, named?.IsDesignated));
        Assert.Equal(("Home", true), (unchanged?.Nickname, unchanged?.IsDesignated));
        Assert.Equal((null, false), (cleared?.Nickname, cleared?.IsDesignated));
        Assert.Null(await UpdateAsync(userId, long.MaxValue, new StationChanges("x", true)));
    }

    [Fact]
    public async Task Merge_moves_the_fillups_and_hides_the_station()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        (Station source, Station into) = await TwoStationsAsync(userId);
        IReadOnlyList<Fillup> before = await database.FillupsAsync(userId);
        int expected = before.Count(f => f.StationId == source.Id || f.StationId == into.Id);

        StationMergeResult result = await MergeAsync(userId, source.Id, into.Id);

        Assert.Equal(into.Id, Assert.IsType<StationMergeResult.Merged>(result).Into.Id);
        Assert.DoesNotContain(await database.StationsAsync(userId), s => s.Id == source.Id);
        IReadOnlyList<Fillup> after = await database.FillupsAsync(userId);
        Assert.DoesNotContain(after, f => f.StationId == source.Id);
        Assert.Equal(expected, after.Count(f => f.StationId == into.Id));
        Assert.Equal(before.Select(f => (f.Id, f.Mpg)), after.Select(f => (f.Id, f.Mpg)));
    }

    [Fact]
    public async Task A_later_import_of_a_merged_station_lands_on_the_target()
    {
        string userId = Sample.NewUserId();
        IReadOnlyList<ImportRow> rows = await Sample.ReadRowsAsync();
        await database.ImportAsync(userId, rows);
        (Station source, Station into) = await TwoStationsAsync(userId);
        await MergeAsync(userId, source.Id, into.Id);
        ImportRow newest = rows.MaxBy(r => r.Date)!;
        ImportRow fromSource = rows.First(r => r.StationLink?.EndsWith($"/{source.GasBuddyStationId}", StringComparison.Ordinal) == true);
        ImportRow later = fromSource with { RowNumber = 99, Date = newest.Date.AddDays(7), Odometer = newest.Odometer + 150 };

        ImportResult result = await database.ImportAsync(userId, [later]);

        Assert.Equal((1, 0), (result.Inserted, result.StationsCreated));
        Assert.Equal(into.Id, (await database.FillupsAsync(userId))[^1].StationId);
    }

    [Fact]
    public async Task Merging_into_a_station_moves_the_stations_already_merged_into_it()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        IReadOnlyList<Station> stations = await database.StationsAsync(userId);
        Assert.Equal(3, stations.Count);

        await MergeAsync(userId, stations[0].Id, stations[1].Id);
        await MergeAsync(userId, stations[1].Id, stations[2].Id);

        await using AsyncServiceScope scope = database.CreateScope();
        IReadOnlyList<Station> all = await scope.ServiceProvider.GetRequiredService<StationRepository>()
            .ListWithMergedAsync(userId, TestContext.Current.CancellationToken);
        Assert.Equal(stations[2].Id, Assert.Single(all, s => s.Id == stations[0].Id).MergedIntoId);
        Assert.Equal(stations[2].Id, Assert.Single(all, s => s.Id == stations[1].Id).MergedIntoId);
        Assert.All(await database.FillupsAsync(userId), f => Assert.Equal(stations[2].Id, f.StationId));
    }

    [Fact]
    public async Task Merges_that_cannot_happen_are_refused()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        IReadOnlyList<Station> stations = await database.StationsAsync(userId);
        await MergeAsync(userId, stations[0].Id, stations[1].Id);

        Assert.Equal(
            new RuleError(StationService.IntoStationIdField, "A station cannot be merged into itself."),
            Assert.IsType<StationMergeResult.Invalid>(await MergeAsync(userId, stations[1].Id, stations[1].Id)).Error);
        Assert.Equal(
            new RuleError(StationService.IntoStationIdField, $"Station {stations[0].Id} was not found."),
            Assert.IsType<StationMergeResult.Invalid>(await MergeAsync(userId, stations[2].Id, stations[0].Id)).Error);
        Assert.IsType<StationMergeResult.NotFound>(await MergeAsync(userId, stations[0].Id, stations[2].Id));
        Assert.IsType<StationMergeResult.NotFound>(await MergeAsync(userId, long.MaxValue, stations[2].Id));
        Assert.Null(await UpdateAsync(userId, stations[0].Id, new StationChanges("x", true)));
    }

    [Fact]
    public async Task A_fillup_cannot_use_a_merged_station()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        (Station source, Station into) = await TwoStationsAsync(userId);
        await MergeAsync(userId, source.Id, into.Id);
        Fillup last = (await database.FillupsAsync(userId))[^1];

        await using AsyncServiceScope scope = database.CreateScope();
        FillupWriteResult result = await scope.ServiceProvider.GetRequiredService<FillupService>().CreateAsync(
            userId,
            last.VehicleId,
            Sample.Input(last.Date.AddDays(7), last.Odometer + 150) with { StationId = source.Id },
            TestContext.Current.CancellationToken);

        Assert.Equal(FillupRules.StationIdField, Assert.Single(Assert.IsType<FillupWriteResult.Invalid>(result).Errors).Field);
    }

    [Fact]
    public async Task Deleting_a_users_data_removes_merged_stations_too()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        (Station source, Station into) = await TwoStationsAsync(userId);
        await MergeAsync(userId, source.Id, into.Id);

        await using AsyncServiceScope scope = database.CreateScope();
        await scope.ServiceProvider.GetRequiredService<UserRepository>().DeleteDataAsync(userId, TestContext.Current.CancellationToken);
        Assert.Empty(await scope.ServiceProvider.GetRequiredService<StationRepository>()
            .ListWithMergedAsync(userId, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task Station_changes_publish_after_they_commit_and_refusals_publish_nothing()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        IReadOnlyList<Station> stations = await database.StationsAsync(userId);
        int published = database.Realtime.For(userId).Count;

        await UpdateAsync(userId, stations[0].Id, new StationChanges("Home", true));
        await MergeAsync(userId, stations[0].Id, stations[1].Id);
        await MergeAsync(userId, stations[1].Id, stations[1].Id);
        await MergeAsync(userId, stations[0].Id, stations[2].Id);
        await UpdateAsync(userId, stations[0].Id, new StationChanges("x", null));

        Published[] events = [.. database.Realtime.For(userId).Skip(published)];
        Assert.Equal(2, events.Length);
        Assert.All(events, e =>
        {
            FillupChanged changed = Assert.IsType<FillupChanged>(e.Event);
            Assert.Equal((RealtimeChannel.Fillups, FillupChangeAction.Stations, null), (e.Channel, changed.Action, changed.FillupId));
            Assert.Empty(changed.VehicleIds);
        });
    }

    /// <summary>The two stations with the most fill-ups, the busier one first.</summary>
    private async Task<(Station Source, Station Into)> TwoStationsAsync(string userId)
    {
        IReadOnlyList<Fillup> fillups = await database.FillupsAsync(userId);
        Station[] busiest = [.. (await database.StationsAsync(userId))
            .OrderByDescending(s => fillups.Count(f => f.StationId == s.Id))
            .ThenBy(s => s.Id)
            .Take(2)];
        return (busiest[0], busiest[1]);
    }

    private async Task<Station?> UpdateAsync(string userId, long id, StationChanges changes)
    {
        await using AsyncServiceScope scope = database.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<StationService>()
            .UpdateAsync(userId, id, changes, TestContext.Current.CancellationToken);
    }

    private async Task<StationMergeResult> MergeAsync(string userId, long id, long intoId)
    {
        await using AsyncServiceScope scope = database.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<StationService>()
            .MergeAsync(userId, id, intoId, TestContext.Current.CancellationToken);
    }
}
