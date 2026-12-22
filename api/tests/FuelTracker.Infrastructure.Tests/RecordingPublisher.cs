using System.Collections.Concurrent;
using FuelTracker.Infrastructure.Realtime;

namespace FuelTracker.Infrastructure.Tests;

public sealed record Published(string UserId, RealtimeChannel Channel, RealtimeEvent Event, int CommittedFillups);

/// <summary>
/// Records every event with how many of the user's fill-ups another connection could see when it was published,
/// which shows whether the write had committed by then.
/// </summary>
public sealed class RecordingPublisher(Func<string, Task<int>> countCommittedFillups) : IRealtimePublisher
{
    private readonly ConcurrentQueue<Published> _published = new();

    public async Task PublishAsync(string userId, RealtimeChannel channel, RealtimeEvent realtimeEvent) =>
        _published.Enqueue(new Published(userId, channel, realtimeEvent, await countCommittedFillups(userId)));

    public IReadOnlyList<Published> For(string userId) => [.. _published.Where(p => p.UserId == userId)];
}
