using FuelTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace FuelTracker.Infrastructure.Repositories;

public sealed class AgentRunRepository(FuelTrackerDbContext context)
{
    public async Task<AgentRun> AddAsync(AgentRun run, CancellationToken cancellationToken)
    {
        context.AgentRuns.Add(run);
        await context.SaveChangesAsync(cancellationToken);
        return run;
    }

    /// <summary>Questions this uid asked since <paramref name="since"/>, for quotas.</summary>
    public async Task<int> CountSinceAsync(string callerUid, DateTimeOffset since, CancellationToken cancellationToken) =>
        await context.AgentRuns.CountAsync(r => r.CallerUid == callerUid && r.CreatedAt >= since, cancellationToken);
}
