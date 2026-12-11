using FuelTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace FuelTracker.Infrastructure.Repositories;

public sealed class StationRepository(FuelTrackerDbContext context)
{
    public async Task<IReadOnlyList<Station>> ListAsync(string userId, CancellationToken cancellationToken) =>
        await context.Stations
            .AsNoTracking()
            .Where(s => s.UserId == userId)
            .OrderBy(s => s.Name)
            .ThenBy(s => s.Id)
            .ToListAsync(cancellationToken);
}
