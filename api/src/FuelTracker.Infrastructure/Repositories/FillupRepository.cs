using FuelTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace FuelTracker.Infrastructure.Repositories;

public sealed class FillupRepository(FuelTrackerDbContext context)
{
    public async Task<IReadOnlyList<Fillup>> ListAsync(
        string userId,
        long? vehicleId,
        DateOnly? from,
        DateOnly? to,
        CancellationToken cancellationToken)
    {
        IQueryable<Fillup> query = context.Fillups.AsNoTracking().Where(f => f.Vehicle!.UserId == userId);
        if (vehicleId is not null)
        {
            query = query.Where(f => f.VehicleId == vehicleId);
        }

        if (from is not null)
        {
            query = query.Where(f => f.Date >= from);
        }

        if (to is not null)
        {
            query = query.Where(f => f.Date <= to);
        }

        return await query
            .OrderBy(f => f.VehicleId)
            .ThenBy(f => f.Date)
            .ThenBy(f => f.Odometer)
            .ToListAsync(cancellationToken);
    }

    /// <summary>Tracked fill-ups of the given vehicles, for recomputing derived fields.</summary>
    public async Task<IReadOnlyList<Fillup>> ListForUpdateAsync(
        string userId,
        IReadOnlyCollection<long> vehicleIds,
        CancellationToken cancellationToken) =>
        await context.Fillups
            .Where(f => f.Vehicle!.UserId == userId && vehicleIds.Contains(f.VehicleId))
            .ToListAsync(cancellationToken);
}
