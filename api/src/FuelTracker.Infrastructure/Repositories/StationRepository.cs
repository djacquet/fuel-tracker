using FuelTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace FuelTracker.Infrastructure.Repositories;

public sealed class StationRepository(FuelTrackerDbContext context)
{
    /// <summary>The user's stations, without those merged into another.</summary>
    public async Task<IReadOnlyList<Station>> ListAsync(string userId, CancellationToken cancellationToken) =>
        await context.Stations
            .AsNoTracking()
            .Where(s => s.UserId == userId && s.MergedIntoId == null)
            .OrderBy(s => s.Name)
            .ThenBy(s => s.Id)
            .ToListAsync(cancellationToken);

    /// <summary>Every station the user has, merged ones included, for matching imported rows.</summary>
    public async Task<IReadOnlyList<Station>> ListWithMergedAsync(string userId, CancellationToken cancellationToken) =>
        await context.Stations
            .AsNoTracking()
            .Where(s => s.UserId == userId)
            .OrderBy(s => s.Id)
            .ToListAsync(cancellationToken);
}
