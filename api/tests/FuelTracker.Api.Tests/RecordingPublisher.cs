using System.Collections.Concurrent;
using FuelTracker.Infrastructure.Realtime;

namespace FuelTracker.Api.Tests;

public sealed record Published(string UserId, RealtimeChannel Channel, RealtimeEvent Event);

/// <summary>Stands in for AppSync, so the tests never publish even when user-secrets configure it.</summary>
public sealed class RecordingPublisher : IRealtimePublisher
{
    private readonly ConcurrentQueue<Published> _published = new();

    public Task PublishAsync(string userId, RealtimeChannel channel, RealtimeEvent realtimeEvent)
    {
        _published.Enqueue(new Published(userId, channel, realtimeEvent));
        return Task.CompletedTask;
    }

    public IReadOnlyList<Published> For(string userId) => [.. _published.Where(p => p.UserId == userId)];
}
