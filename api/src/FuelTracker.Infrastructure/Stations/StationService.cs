using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Fillups;
using FuelTracker.Infrastructure.Realtime;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace FuelTracker.Infrastructure.Stations;

/// <summary>What to change on a station. A null field is left as it is; a blank nickname clears it.</summary>
public sealed record StationChanges(string? Nickname, bool? IsDesignated);

public abstract record StationMergeResult
{
    public sealed record Merged(Station Into) : StationMergeResult;

    public sealed record NotFound : StationMergeResult;

    public sealed record Invalid(RuleError Error) : StationMergeResult;
}

/// <summary>Renames, designates and merges the user's stations. A merged station is hidden and cannot be changed.</summary>
public sealed class StationService(FuelTrackerDbContext context, IRealtimePublisher realtime)
{
    public const string IntoStationIdField = "intoStationId";

    private static readonly FillupChanged StationsChanged = new(FillupChangeAction.Stations, []);

    /// <returns>The updated station, or null when the user has no such station.</returns>
    public async Task<Station?> UpdateAsync(string userId, long id, StationChanges changes, CancellationToken cancellationToken)
    {
        Station? station = await context.Stations
            .FirstOrDefaultAsync(s => s.Id == id && s.UserId == userId && s.MergedIntoId == null, cancellationToken);
        if (station is null)
        {
            return null;
        }

        if (changes.Nickname is not null)
        {
            station.Nickname = string.IsNullOrWhiteSpace(changes.Nickname) ? null : changes.Nickname.Trim();
        }

        if (changes.IsDesignated is bool isDesignated)
        {
            station.IsDesignated = isDesignated;
        }

        await context.SaveChangesAsync(cancellationToken);
        await realtime.PublishAsync(userId, RealtimeChannel.Fillups, StationsChanged);
        return station;
    }

    /// <summary>
    /// Moves every fill-up of one station to another and marks the first merged into the second. Stations
    /// already merged into the first move too, so a merged station always points at a visible one.
    /// </summary>
    public async Task<StationMergeResult> MergeAsync(string userId, long id, long intoId, CancellationToken cancellationToken)
    {
        if (id == intoId)
        {
            return new StationMergeResult.Invalid(new RuleError(IntoStationIdField, "A station cannot be merged into itself."));
        }

        await using IDbContextTransaction transaction = await context.Database.BeginTransactionAsync(cancellationToken);

        // Locks both rows in id order, so two merges of the same stations run one after the other.
        List<Station> locked = await context.Stations
            .FromSql($"SELECT * FROM stations WHERE user_id = {userId} AND id IN ({id}, {intoId}) AND merged_into_id IS NULL ORDER BY id FOR UPDATE")
            .ToListAsync(cancellationToken);
        Station? source = locked.Find(s => s.Id == id);
        Station? into = locked.Find(s => s.Id == intoId);
        if (source is null)
        {
            return new StationMergeResult.NotFound();
        }

        if (into is null)
        {
            return new StationMergeResult.Invalid(new RuleError(IntoStationIdField, $"Station {intoId} was not found."));
        }

        await context.Fillups
            .Where(f => f.StationId == id && f.Vehicle!.UserId == userId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(f => f.StationId, intoId), cancellationToken);
        await context.Stations
            .Where(s => s.MergedIntoId == id && s.UserId == userId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(s => s.MergedIntoId, intoId), cancellationToken);
        source.MergedIntoId = intoId;

        await context.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        await realtime.PublishAsync(userId, RealtimeChannel.Fillups, StationsChanged);
        return new StationMergeResult.Merged(into);
    }
}
