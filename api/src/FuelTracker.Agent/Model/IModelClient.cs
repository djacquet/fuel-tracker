using System.Text.Json;
using System.Text.Json.Nodes;

namespace FuelTracker.Agent.Model;

public sealed record ToolDefinition(
    string Name,
    string Description,
    IReadOnlyDictionary<string, JsonElement> Properties,
    IReadOnlyList<string> Required);

/// <summary>One model call. Messages and content blocks are in the Messages API's wire shape.</summary>
public sealed record ModelRequest(
    string Model,
    int MaxTokens,
    string Effort,
    bool UseFallbacks,
    string System,
    IReadOnlyList<ToolDefinition> Tools,
    IReadOnlyList<JsonObject> Messages);

public sealed record ModelUsage(int InputTokens, int OutputTokens, int CacheReadTokens)
{
    public static readonly ModelUsage None = new(0, 0, 0);

    public ModelUsage Add(ModelUsage other) =>
        new(InputTokens + other.InputTokens, OutputTokens + other.OutputTokens, CacheReadTokens + other.CacheReadTokens);
}

/// <summary>The finished assistant turn: its content blocks as returned, the stop reason and what it cost.</summary>
public sealed record ModelTurn(string Model, string? StopReason, IReadOnlyList<JsonObject> Content, ModelUsage Usage);

/// <summary>The seam between the agent loop and the Claude API, so tests can script the model.</summary>
public interface IModelClient
{
    /// <summary>Streams one turn, passing each text delta to <paramref name="onText"/> as it arrives.</summary>
    Task<ModelTurn> StreamAsync(
        ModelRequest request,
        Func<string, CancellationToken, ValueTask> onText,
        CancellationToken cancellationToken);
}
