using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using FuelTracker.Agent.Model;

namespace FuelTracker.Api.Tests;

/// <summary>One scripted model reply: its streamed text, its content blocks and stop reason, and anything to wait for first.</summary>
public sealed record ScriptedTurn(
    string StopReason,
    IReadOnlyList<JsonObject> Content,
    IReadOnlyList<string> Deltas,
    Func<CancellationToken, Task>? Before = null)
{
    public static ScriptedTurn Answer(params string[] deltas) => new(
        "end_turn",
        [new JsonObject { ["type"] = "text", ["text"] = string.Concat(deltas) }],
        deltas);

    public static ScriptedTurn Tools(params (string Id, string Name, object Input)[] calls) => new(
        "tool_use",
        calls.Select(c => ToolUse(c.Id, c.Name, c.Input)).ToList(),
        []);

    public static ScriptedTurn Refusal() => new("refusal", [], []);

    public static JsonObject ToolUse(string id, string name, object input) => new()
    {
        ["type"] = "tool_use",
        ["id"] = id,
        ["name"] = name,
        ["input"] = JsonSerializer.SerializeToNode(input),
    };
}

/// <summary>
/// Stands in for the Claude API. Each test scripts its turns under a marker it puts in its question, so tests sharing the
/// API don't take each other's turns. Every request is recorded for assertions.
/// </summary>
public sealed class ScriptedModelClient : IModelClient
{
    private readonly ConcurrentDictionary<string, ConcurrentQueue<ScriptedTurn>> _scripts = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, ConcurrentQueue<ModelRequest>> _requests = new(StringComparer.Ordinal);

    public static string NewMarker() => $"[{Guid.NewGuid():N}]";

    public void Script(string marker, params ScriptedTurn[] turns) => _scripts[marker] = new ConcurrentQueue<ScriptedTurn>(turns);

    public IReadOnlyList<ModelRequest> RequestsFor(string marker) =>
        _requests.TryGetValue(marker, out ConcurrentQueue<ModelRequest>? requests) ? requests.ToList() : [];

    public async Task<ModelTurn> StreamAsync(
        ModelRequest request,
        Func<string, CancellationToken, ValueTask> onText,
        CancellationToken cancellationToken)
    {
        string marker = _scripts.Keys.FirstOrDefault(key => request.Messages.Any(m => m.ToJsonString().Contains(key, StringComparison.Ordinal)))
            ?? throw new InvalidOperationException("No script matches this question.");
        _requests.GetOrAdd(marker, _ => new ConcurrentQueue<ModelRequest>()).Enqueue(request);
        if (!_scripts[marker].TryDequeue(out ScriptedTurn? turn))
        {
            throw new InvalidOperationException($"The script for {marker} has no more turns.");
        }

        if (turn.Before is not null)
        {
            await turn.Before(cancellationToken);
        }

        foreach (string delta in turn.Deltas)
        {
            await onText(delta, cancellationToken);
        }

        return new ModelTurn(request.Model, turn.StopReason, turn.Content.Select(b => (JsonObject)b.DeepClone()).ToList(), new ModelUsage(100, 20, 50));
    }
}
