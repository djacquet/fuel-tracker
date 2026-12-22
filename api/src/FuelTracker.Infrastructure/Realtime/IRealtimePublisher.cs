using System.Text.RegularExpressions;

namespace FuelTracker.Infrastructure.Realtime;

/// <summary>
/// Sends an event to one user's channel. Call it only after the write it describes has committed. It never throws:
/// a failed or slow publish is logged, and the write still succeeds.
/// </summary>
public interface IRealtimePublisher
{
    Task PublishAsync(string userId, RealtimeChannel channel, RealtimeEvent realtimeEvent);
}

/// <summary>Used when AppSync:HttpHost is not set: local dev, tests, seed-demo and the migrate job.</summary>
public sealed class NoOpRealtimePublisher : IRealtimePublisher
{
    public Task PublishAsync(string userId, RealtimeChannel channel, RealtimeEvent realtimeEvent) => Task.CompletedTask;
}

public static partial class RealtimeChannels
{
    /// <summary>The channel path, or null when the user id is not a valid channel segment (letters, digits or dashes, 1 to 50).</summary>
    public static string? PathFor(string userId, RealtimeChannel channel) =>
        ValidSegment().IsMatch(userId)
            ? $"/fuel/users/{userId}/{(channel == RealtimeChannel.Fillups ? "fillups" : "imports")}"
            : null;

    [GeneratedRegex("^[A-Za-z0-9-]{1,50}$")]
    private static partial Regex ValidSegment();
}
