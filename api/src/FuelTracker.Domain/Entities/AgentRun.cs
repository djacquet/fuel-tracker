namespace FuelTracker.Domain.Entities;

public enum AgentRunStatus
{
    Ok,
    Refused,
    Timeout,
    Error,
    Cancelled,
}

/// <summary>One question to the agent: what it cost and which tools it called. The answer text is not kept.</summary>
public sealed class AgentRun
{
    public long Id { get; set; }

    /// <summary>The garage the question was about: the demo user for anonymous callers.</summary>
    public required string UserId { get; init; }

    /// <summary>The Firebase uid that asked, which differs from <see cref="UserId"/> for demo visitors. Quotas count by it.</summary>
    public required string CallerUid { get; init; }

    public required string Question { get; init; }

    /// <summary>JSON array of the tool calls: name, input, duration and rows.</summary>
    public required string ToolCalls { get; set; }

    public required string Model { get; set; }

    public AgentRunStatus Status { get; set; }

    public int InputTokens { get; set; }

    public int OutputTokens { get; set; }

    public int CacheReadTokens { get; set; }

    public int LatencyMs { get; set; }

    public DateTimeOffset CreatedAt { get; init; }
}
