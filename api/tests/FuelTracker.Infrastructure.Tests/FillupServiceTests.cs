using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Fillups;
using FuelTracker.Infrastructure.Fillups;
using FuelTracker.Infrastructure.Realtime;
using Microsoft.Extensions.DependencyInjection;

namespace FuelTracker.Infrastructure.Tests;

public class FillupServiceTests(PostgresFixture database)
{
    [Fact]
    public async Task Adding_a_fillup_after_the_last_computes_its_mpg()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        Fillup last = (await database.FillupsAsync(userId))[^1];

        FillupWriteResult result = await CreateAsync(
            userId,
            last.VehicleId,
            Sample.Input(last.Date.AddDays(7), last.Odometer + 150) with { Gallons = 2m, StationId = last.StationId });

        Fillup saved = Assert.IsType<FillupWriteResult.Saved>(result).Fillup;
        Fillup stored = (await database.FillupsAsync(userId))[^1];
        Assert.Equal(saved.Id, stored.Id);
        Assert.Equal((75.00m, 150, "USD", last.StationId), (stored.Mpg, stored.MilesDriven, stored.Currency, stored.StationId));
    }

    [Fact]
    public async Task Editing_an_odometer_recomputes_the_next_fillup_too()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        IReadOnlyList<Fillup> before = await database.FillupsAsync(userId);
        Fillup edited = before[5];

        FillupWriteResult result = await UpdateAsync(userId, edited.Id, Sample.InputFrom(edited) with { Odometer = edited.Odometer + 1 });

        Assert.IsType<FillupWriteResult.Saved>(result);
        IReadOnlyList<Fillup> after = await database.FillupsAsync(userId);
        Assert.Equal(before[5].MilesDriven + 1, after[5].MilesDriven);
        Assert.Equal(before[6].MilesDriven - 1, after[6].MilesDriven);
        Assert.Equal(Math.Round((after[6].Odometer - after[5].Odometer) / after[6].Gallons, 2, MidpointRounding.AwayFromZero), after[6].Mpg);
    }

    [Fact]
    public async Task Deleting_a_fillup_rolls_its_miles_into_the_next()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        IReadOnlyList<Fillup> before = await database.FillupsAsync(userId);

        Assert.True(await DeleteAsync(userId, before[5].Id));

        IReadOnlyList<Fillup> after = await database.FillupsAsync(userId);
        Assert.Equal(before.Count - 1, after.Count);
        Fillup next = Assert.Single(after, f => f.Id == before[6].Id);
        Assert.Equal(before[5].MilesDriven + before[6].MilesDriven, next.MilesDriven);
        Assert.Equal(Math.Round((before[6].Odometer - before[4].Odometer) / before[6].Gallons, 2, MidpointRounding.AwayFromZero), next.Mpg);
    }

    [Fact]
    public async Task A_rule_failure_saves_nothing()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        IReadOnlyList<Fillup> before = await database.FillupsAsync(userId);
        Fillup middle = before[5];

        FillupWriteResult created = await CreateAsync(userId, middle.VehicleId, Sample.Input(middle.Date.AddDays(1), before[^1].Odometer + 10));
        FillupWriteResult updated = await UpdateAsync(userId, middle.Id, Sample.InputFrom(middle) with { Odometer = before[7].Odometer });

        Assert.Equal(FillupRules.OdometerField, Assert.Single(Assert.IsType<FillupWriteResult.Invalid>(created).Errors).Field);
        Assert.Equal(FillupRules.OdometerField, Assert.Single(Assert.IsType<FillupWriteResult.Invalid>(updated).Errors).Field);
        IReadOnlyList<Fillup> after = await database.FillupsAsync(userId);
        Assert.Equal(before.Select(f => (f.Id, f.Odometer, f.Mpg)), after.Select(f => (f.Id, f.Odometer, f.Mpg)));
    }

    [Fact]
    public async Task Unknown_ids_are_not_found()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        Fillup last = (await database.FillupsAsync(userId))[^1];
        FillupInput input = Sample.Input(last.Date.AddDays(7), last.Odometer + 150);

        FillupWriteResult noVehicle = await CreateAsync(userId, long.MaxValue, input);
        FillupWriteResult noStation = await CreateAsync(userId, last.VehicleId, input with { StationId = long.MaxValue });

        Assert.Equal(
            new RuleError(FillupRules.VehicleIdField, $"Vehicle {long.MaxValue} was not found."),
            Assert.Single(Assert.IsType<FillupWriteResult.Invalid>(noVehicle).Errors));
        Assert.Equal(
            new RuleError(FillupRules.StationIdField, $"Station {long.MaxValue} was not found."),
            Assert.Single(Assert.IsType<FillupWriteResult.Invalid>(noStation).Errors));
        Assert.IsType<FillupWriteResult.NotFound>(await UpdateAsync(userId, long.MaxValue, input));
        Assert.False(await DeleteAsync(userId, long.MaxValue));
    }

    [Fact]
    public async Task Each_write_publishes_a_fillup_change_after_it_commits()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        IReadOnlyList<Fillup> before = await database.FillupsAsync(userId);
        Fillup last = before[^1];
        int published = database.Realtime.For(userId).Count;

        Fillup created = Assert.IsType<FillupWriteResult.Saved>(
            await CreateAsync(userId, last.VehicleId, Sample.Input(last.Date.AddDays(7), last.Odometer + 150))).Fillup;
        Assert.IsType<FillupWriteResult.Saved>(await UpdateAsync(userId, created.Id, Sample.InputFrom(created) with { Notes = "Edited" }));
        Assert.True(await DeleteAsync(userId, created.Id));

        Assert.Equal(
            [
                (RealtimeChannel.Fillups, FillupChangeAction.Created, $"{last.VehicleId}", (long?)created.Id, before.Count + 1),
                (RealtimeChannel.Fillups, FillupChangeAction.Updated, $"{last.VehicleId}", created.Id, before.Count + 1),
                (RealtimeChannel.Fillups, FillupChangeAction.Deleted, $"{last.VehicleId}", created.Id, before.Count),
            ],
            database.Realtime.For(userId).Skip(published).Select(Describe));
    }

    [Fact]
    public async Task A_write_that_fails_publishes_nothing()
    {
        string userId = Sample.NewUserId();
        await database.ImportAsync(userId, await Sample.ReadRowsAsync());
        IReadOnlyList<Fillup> before = await database.FillupsAsync(userId);
        Fillup middle = before[5];
        int published = database.Realtime.For(userId).Count;

        Assert.IsType<FillupWriteResult.Invalid>(await CreateAsync(userId, middle.VehicleId, Sample.Input(middle.Date.AddDays(1), before[^1].Odometer + 10)));
        Assert.IsType<FillupWriteResult.Invalid>(await UpdateAsync(userId, middle.Id, Sample.InputFrom(middle) with { Odometer = before[7].Odometer }));
        Assert.IsType<FillupWriteResult.NotFound>(await UpdateAsync(userId, long.MaxValue, Sample.InputFrom(middle)));
        Assert.False(await DeleteAsync(Sample.NewUserId(), middle.Id));

        Assert.Equal(published, database.Realtime.For(userId).Count);
    }

    private static (RealtimeChannel, FillupChangeAction, string, long?, int) Describe(Published published)
    {
        FillupChanged changed = Assert.IsType<FillupChanged>(published.Event);
        return (published.Channel, changed.Action, string.Join(',', changed.VehicleIds), changed.FillupId, published.CommittedFillups);
    }

    private async Task<FillupWriteResult> CreateAsync(string userId, long vehicleId, FillupInput input)
    {
        await using AsyncServiceScope scope = database.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<FillupService>()
            .CreateAsync(userId, vehicleId, input, TestContext.Current.CancellationToken);
    }

    private async Task<FillupWriteResult> UpdateAsync(string userId, long id, FillupInput input)
    {
        await using AsyncServiceScope scope = database.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<FillupService>()
            .UpdateAsync(userId, id, input, TestContext.Current.CancellationToken);
    }

    private async Task<bool> DeleteAsync(string userId, long id)
    {
        await using AsyncServiceScope scope = database.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<FillupService>()
            .DeleteAsync(userId, id, TestContext.Current.CancellationToken);
    }
}
