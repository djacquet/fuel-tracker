using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Fillups;
using FuelTracker.Domain.Import;
using FuelTracker.Domain.Mpg;
using FuelTracker.Infrastructure.Realtime;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace FuelTracker.Infrastructure.Fillups;

public abstract record FillupWriteResult
{
    public sealed record Saved(Fillup Fillup) : FillupWriteResult;

    public sealed record NotFound : FillupWriteResult;

    public sealed record Invalid(IReadOnlyList<RuleError> Errors) : FillupWriteResult;
}

/// <summary>
/// Adds, edits and deletes fill-ups by hand, each in one transaction that holds the vehicle's row lock,
/// and recomputes derived fields over the vehicle's whole history, since an edit changes its neighbors too.
/// </summary>
public sealed class FillupService(
    FuelTrackerDbContext context,
    FillupRepository fillups,
    IRealtimePublisher realtime,
    TimeProvider timeProvider)
{
    public async Task<FillupWriteResult> CreateAsync(string userId, long vehicleId, FillupInput input, CancellationToken cancellationToken)
    {
        await using IDbContextTransaction transaction = await context.Database.BeginTransactionAsync(cancellationToken);
        if (!await LockVehicleAsync(userId, vehicleId, cancellationToken))
        {
            return Invalid(FillupRules.VehicleIdField, $"Vehicle {vehicleId} was not found.");
        }

        input = FillupRules.Normalize(input);
        List<Fillup> vehicleFillups = [.. await fillups.ListForUpdateAsync(userId, [vehicleId], cancellationToken)];
        if (await CheckAsync(userId, input, vehicleFillups, cancellationToken) is { Count: > 0 } errors)
        {
            return new FillupWriteResult.Invalid(errors);
        }

        Fillup fillup = new() { VehicleId = vehicleId, Currency = ImportRowNormalizer.SupportedCurrency };
        Apply(fillup, input);
        context.Fillups.Add(fillup);
        vehicleFillups.Add(fillup);
        MpgCalculator.Recompute(vehicleFillups);

        await context.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        await realtime.PublishAsync(userId, RealtimeChannel.Fillups, new FillupChanged(FillupChangeAction.Created, [vehicleId], fillup.Id));
        return new FillupWriteResult.Saved(fillup);
    }

    public async Task<FillupWriteResult> UpdateAsync(string userId, long id, FillupInput input, CancellationToken cancellationToken)
    {
        await using IDbContextTransaction transaction = await context.Database.BeginTransactionAsync(cancellationToken);
        if (await FindLockedAsync(userId, id, cancellationToken) is not { } fillup)
        {
            return new FillupWriteResult.NotFound();
        }

        input = FillupRules.Normalize(input);
        List<Fillup> vehicleFillups = [.. await fillups.ListForUpdateAsync(userId, [fillup.VehicleId], cancellationToken)];
        if (await CheckAsync(userId, input, [.. vehicleFillups.Where(f => f.Id != id)], cancellationToken) is { Count: > 0 } errors)
        {
            return new FillupWriteResult.Invalid(errors);
        }

        Apply(fillup, input);
        MpgCalculator.Recompute(vehicleFillups);

        await context.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        await realtime.PublishAsync(userId, RealtimeChannel.Fillups, new FillupChanged(FillupChangeAction.Updated, [fillup.VehicleId], fillup.Id));
        return new FillupWriteResult.Saved(fillup);
    }

    /// <returns>False when the user has no such fill-up.</returns>
    public async Task<bool> DeleteAsync(string userId, long id, CancellationToken cancellationToken)
    {
        await using IDbContextTransaction transaction = await context.Database.BeginTransactionAsync(cancellationToken);
        if (await FindLockedAsync(userId, id, cancellationToken) is not { } fillup)
        {
            return false;
        }

        IReadOnlyList<Fillup> vehicleFillups = await fillups.ListForUpdateAsync(userId, [fillup.VehicleId], cancellationToken);
        context.Fillups.Remove(fillup);
        MpgCalculator.Recompute(vehicleFillups.Where(f => f.Id != id));

        await context.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        await realtime.PublishAsync(userId, RealtimeChannel.Fillups, new FillupChanged(FillupChangeAction.Deleted, [fillup.VehicleId], id));
        return true;
    }

    private static void Apply(Fillup fillup, FillupInput input)
    {
        fillup.StationId = input.StationId;
        fillup.Date = input.Date;
        fillup.Odometer = input.Odometer;
        fillup.Gallons = input.Gallons;
        fillup.PricePerGallon = input.PricePerGallon;
        fillup.TotalCost = input.TotalCost;
        fillup.FuelType = input.FuelType;
        fillup.IsFull = input.IsFull;
        fillup.MissedPrevious = input.MissedPrevious;
        fillup.Notes = input.Notes;
    }

    private static FillupWriteResult.Invalid Invalid(string field, string message) => new([new RuleError(field, message)]);

    private async Task<List<RuleError>> CheckAsync(
        string userId,
        FillupInput input,
        IReadOnlyCollection<Fillup> others,
        CancellationToken cancellationToken)
    {
        DateOnly today = DateOnly.FromDateTime(timeProvider.GetUtcNow().UtcDateTime);
        List<RuleError> errors = [.. FillupRules.Check(input, [.. others.Select(f => new OdometerReading(f.Date, f.Odometer))], today)];
        if (input.StationId is long stationId
            && !await context.Stations.AnyAsync(s => s.Id == stationId && s.UserId == userId && s.MergedIntoId == null, cancellationToken))
        {
            errors.Add(new RuleError(FillupRules.StationIdField, $"Station {stationId} was not found."));
        }

        return errors;
    }

    /// <summary>The user's fill-up, tracked, with its vehicle's row locked.</summary>
    private async Task<Fillup?> FindLockedAsync(string userId, long id, CancellationToken cancellationToken)
    {
        long? vehicleId = await context.Fillups
            .Where(f => f.Id == id && f.Vehicle!.UserId == userId)
            .Select(f => (long?)f.VehicleId)
            .FirstOrDefaultAsync(cancellationToken);
        if (vehicleId is null || !await LockVehicleAsync(userId, vehicleId.Value, cancellationToken))
        {
            return null;
        }

        return await context.Fillups.FirstOrDefaultAsync(f => f.Id == id && f.VehicleId == vehicleId, cancellationToken);
    }

    /// <summary>Serializes hand edits of one vehicle, so each recompute sees the others' changes.</summary>
    private async Task<bool> LockVehicleAsync(string userId, long vehicleId, CancellationToken cancellationToken) =>
        await context.Vehicles
            .FromSql($"SELECT * FROM vehicles WHERE id = {vehicleId} AND user_id = {userId} FOR UPDATE")
            .AsNoTracking()
            .ToListAsync(cancellationToken) is { Count: 1 };
}
