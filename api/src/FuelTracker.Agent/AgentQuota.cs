using System.Collections.Concurrent;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.Extensions.Options;

namespace FuelTracker.Agent;

/// <summary>How many questions a uid has left in the last 24 hours, counted from the run log.</summary>
public sealed class AgentQuota(AgentRunRepository runs, IOptions<AgentOptions> options, TimeProvider timeProvider)
{
    public static readonly TimeSpan Window = TimeSpan.FromHours(24);

    public int LimitFor(bool isDemo) => isDemo ? options.Value.DemoQuestions : options.Value.DailyQuestions;

    public async Task<int> RemainingAsync(string callerUid, bool isDemo, CancellationToken cancellationToken)
    {
        int used = await runs.CountSinceAsync(callerUid, timeProvider.GetUtcNow() - Window, cancellationToken);
        return Math.Max(0, LimitFor(isDemo) - used);
    }
}

/// <summary>One question at a time per uid. Held in memory, so each API instance counts on its own.</summary>
public sealed class AgentGate
{
    private readonly ConcurrentDictionary<string, byte> _busy = new(StringComparer.Ordinal);

    /// <summary>A lease to dispose when the answer is done, or null while the uid has a question running.</summary>
    public IDisposable? TryEnter(string callerUid) =>
        _busy.TryAdd(callerUid, 0) ? new Lease(this, callerUid) : null;

    private sealed class Lease(AgentGate gate, string callerUid) : IDisposable
    {
        private int _disposed;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _disposed, 1) == 0)
            {
                gate._busy.TryRemove(callerUid, out _);
            }
        }
    }
}
