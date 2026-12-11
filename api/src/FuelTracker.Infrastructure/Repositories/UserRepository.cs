using Microsoft.EntityFrameworkCore;

namespace FuelTracker.Infrastructure.Repositories;

public sealed class UserRepository(FuelTrackerDbContext context)
{
    public async Task EnsureExistsAsync(string userId, CancellationToken cancellationToken) =>
        await context.Database.ExecuteSqlAsync(
            $"INSERT INTO users (id, units, is_demo) VALUES ({userId}, 'us', false) ON CONFLICT (id) DO NOTHING",
            cancellationToken);

    /// <summary>Deletes every fill-up, station and vehicle the user owns, and keeps the user row.</summary>
    public async Task DeleteDataAsync(string userId, CancellationToken cancellationToken)
    {
        await context.Fillups.Where(f => f.Vehicle!.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        await context.Stations.Where(s => s.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        await context.Vehicles.Where(v => v.UserId == userId).ExecuteDeleteAsync(cancellationToken);
    }
}
