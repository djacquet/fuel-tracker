using System.Text.Json;
using System.Text.Json.Serialization;

namespace FuelTracker.Agent;

public sealed record AgentExchange(string Question, string Answer);

/// <summary>A question to answer about <see cref="UserId"/>'s garage, asked by <see cref="CallerUid"/>.</summary>
public sealed record AgentQuestion(
    string UserId,
    string CallerUid,
    bool IsDemo,
    string Question,
    IReadOnlyList<AgentExchange> History);

public sealed record ChartFilters(
    IReadOnlyList<long>? VehicleIds,
    IReadOnlyList<long>? StationIds,
    DateOnly? From,
    DateOnly? To,
    string? FuelType);

/// <summary>Which dashboard chart to draw under the answer, over which fill-ups. It carries no data: the browser has it.</summary>
public sealed record ChartSpec(string Kind, string Title, ChartFilters Filters);

/// <summary>What the browser receives while the agent works, one server-sent event each.</summary>
public abstract record AgentEvent
{
    [JsonIgnore]
    public abstract string Type { get; }
}

/// <summary>A tool is running; <see cref="Label"/> is what the chat panel shows.</summary>
public sealed record AgentStatus(string Tool, string Label) : AgentEvent
{
    public override string Type => "status";
}

public sealed record AgentText(string Delta) : AgentEvent
{
    public override string Type => "text";
}

public sealed record AgentChart(ChartSpec Spec) : AgentEvent
{
    public override string Type => "chart";
}

/// <summary>The answer is complete. <see cref="Remaining"/> is how many questions the caller has left today.</summary>
public sealed record AgentDone(long RunId, int Remaining) : AgentEvent
{
    public override string Type => "done";
}

/// <summary>The run ended without a complete answer; any text already streamed should be discarded.</summary>
public sealed record AgentError(string Code, string Message) : AgentEvent
{
    public override string Type => "error";
}

public static class AgentJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public static string Serialize(AgentEvent agentEvent) => JsonSerializer.Serialize(agentEvent, agentEvent.GetType(), Options);
}
