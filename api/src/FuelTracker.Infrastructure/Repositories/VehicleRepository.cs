using FuelTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace FuelTracker.Infrastructure.Repositories;

public sealed class VehicleRepository(FuelTrackerDbContext context)
{
    public async Task<IReadOnlyList<Vehicle>> ListAsync(string userId, CancellationToken cancellationToken) =>
        await context.Vehicles
            .AsNoTracking()
            .Where(v => v.UserId == userId)
            .OrderBy(v => v.Name)
            .ToListAsync(cancellationToken);
}
