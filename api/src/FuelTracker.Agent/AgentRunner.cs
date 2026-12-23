using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using FuelTracker.Agent.Model;
using FuelTracker.Agent.Tools;
using FuelTracker.Domain.Entities;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FuelTracker.Agent;

/// <summary>
/// Answers one question: calls the model, runs the tools it asks for, and repeats until it answers, within the tool
/// call cap and the deadline. Streams events to <c>emit</c> and logs the run.
/// </summary>
public sealed class AgentRunner(
    IModelClient model,
    AgentToolbox toolbox,
    AgentRunRepository runs,
    IOptions<AgentOptions> options,
    TimeProvider timeProvider,
    ILogger<AgentRunner> logger)
{
    private readonly AgentOptions _options = options.Value;

    public async Task RunAsync(
        AgentQuestion question,
        int remainingAfter,
        Func<AgentEvent, ValueTask> emit,
        CancellationToken requestAborted)
    {
        long started = timeProvider.GetTimestamp();
        string modelName = question.IsDemo ? _options.DemoModel : _options.Model;
        ModelUsage usage = ModelUsage.None;
        JsonArray toolCalls = [];
        AgentRunStatus status = AgentRunStatus.Ok;
        AgentError? failure = null;

        using CancellationTokenSource deadline = new(TimeSpan.FromSeconds(_options.TimeoutSeconds), timeProvider);
        using CancellationTokenSource linked = CancellationTokenSource.CreateLinkedTokenSource(requestAborted, deadline.Token);
        CancellationToken cancellationToken = linked.Token;

        try
        {
            List<JsonObject> messages = BuildMessages(question);
            int callCount = 0;
            int chartCount = 0;

            while (true)
            {
                ModelTurn turn = await model.StreamAsync(
                    new ModelRequest(
                        modelName,
                        question.IsDemo ? _options.DemoMaxTokens : _options.MaxTokens,
                        _options.Effort,
                        UseFallbacks: !question.IsDemo,
                        AgentPrompt.System,
                        AgentToolbox.Definitions,
                        messages),
                    (text, _) => emit(new AgentText(text)),
                    cancellationToken);
                usage = usage.Add(turn.Usage);
                modelName = turn.Model;

                if (turn.StopReason == "refusal")
                {
                    status = AgentRunStatus.Refused;
                    failure = new AgentError("refused", "I can't help with that one. Try asking about your fill-ups, spending or mileage.");
                    break;
                }

                List<JsonObject> echo = EchoableContent(turn.Content);
                List<JsonObject> toolUses = echo.Where(b => TypeOf(b) == "tool_use").ToList();
                if (turn.StopReason == "max_tokens" && toolUses.Count > 0)
                {
                    status = AgentRunStatus.Error;
                    failure = new AgentError("too_long", "That answer ran too long. Try a narrower question.");
                    break;
                }

                if (turn.StopReason != "tool_use" || toolUses.Count == 0)
                {
                    break;
                }

                if (callCount > _options.MaxToolCalls)
                {
                    // The model was told the cap was reached and still asked for tools.
                    status = AgentRunStatus.Error;
                    failure = new AgentError("too_many_steps", "That question needed too many steps. Try breaking it into smaller ones.");
                    break;
                }

                messages.Add(new JsonObject { ["role"] = "assistant", ["content"] = new JsonArray([.. echo.Select(b => b.DeepClone())]) });
                JsonArray results = [];
                foreach (JsonObject toolUse in toolUses)
                {
                    callCount++;
                    string id = toolUse["id"]?.GetValue<string>() ?? "";
                    string name = toolUse["name"]?.GetValue<string>() ?? "";
                    JsonObject? input = toolUse["input"] as JsonObject;

                    if (callCount > _options.MaxToolCalls)
                    {
                        results.Add(ToolResult(id, "{\"error\":\"The tool call limit for this question is reached. Answer now with what you have.\"}", isError: true));
                        toolCalls.Add(new JsonObject { ["name"] = name, ["input"] = input?.DeepClone(), ["skipped"] = true });
                        continue;
                    }

                    await emit(new AgentStatus(name, AgentToolbox.LabelFor(name)));
                    long toolStarted = timeProvider.GetTimestamp();
                    ToolOutcome outcome = await toolbox.RunAsync(question.UserId, name, input, cancellationToken);
                    if (outcome.Chart is { } chart && chartCount < _options.MaxCharts)
                    {
                        chartCount++;
                        await emit(new AgentChart(chart));
                    }

                    results.Add(ToolResult(id, outcome.Content, outcome.IsError));
                    toolCalls.Add(new JsonObject
                    {
                        ["name"] = name,
                        ["input"] = input?.DeepClone(),
                        ["ms"] = (int)timeProvider.GetElapsedTime(toolStarted).TotalMilliseconds,
                        ["rows"] = outcome.Rows,
                        ["error"] = outcome.IsError ? true : null,
                    });
                }

                messages.Add(new JsonObject { ["role"] = "user", ["content"] = results });
            }
        }
        catch (OperationCanceledException) when (requestAborted.IsCancellationRequested)
        {
            status = AgentRunStatus.Cancelled;
        }
        catch (OperationCanceledException) when (deadline.IsCancellationRequested)
        {
            status = AgentRunStatus.Timeout;
            failure = new AgentError("timeout", "That took too long. Try a simpler question.");
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Agent run failed for user {UserId}.", question.UserId);
            status = AgentRunStatus.Error;
            failure = new AgentError("unavailable", "The assistant is unavailable right now. Try again in a minute.");
        }

        AgentRun run = await runs.AddAsync(
            new AgentRun
            {
                UserId = question.UserId,
                CallerUid = question.CallerUid,
                Question = question.Question,
                ToolCalls = toolCalls.ToJsonString(),
                Model = modelName,
                Status = status,
                InputTokens = usage.InputTokens,
                OutputTokens = usage.OutputTokens,
                CacheReadTokens = usage.CacheReadTokens,
                LatencyMs = (int)timeProvider.GetElapsedTime(started).TotalMilliseconds,
            },
            CancellationToken.None);

        await emit(failure ?? (AgentEvent)new AgentDone(run.Id, Math.Max(0, remainingAfter)));
    }

    /// <summary>Earlier exchanges as plain text, then the question with today's date.</summary>
    private List<JsonObject> BuildMessages(AgentQuestion question)
    {
        List<JsonObject> messages = [];
        foreach (AgentExchange exchange in question.History.TakeLast(_options.HistoryTurns))
        {
            if (string.IsNullOrWhiteSpace(exchange.Question) || string.IsNullOrWhiteSpace(exchange.Answer))
            {
                continue;
            }

            messages.Add(TextMessage("user", exchange.Question));
            messages.Add(TextMessage("assistant", exchange.Answer));
        }

        string today = DateOnly.FromDateTime(timeProvider.GetUtcNow().UtcDateTime).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        messages.Add(TextMessage("user", $"Today is {today}.\n\n{question.Question}"));
        return messages;
    }

    /// <summary>
    /// The turn's blocks that may be sent back. After a mid-answer refusal fallback, the blocks before the last fallback
    /// marker other than text belong to the declined attempt: the API rejects them, and their tool calls must not run.
    /// </summary>
    internal static List<JsonObject> EchoableContent(IReadOnlyList<JsonObject> content)
    {
        int boundary = -1;
        for (int i = 0; i < content.Count; i++)
        {
            if (TypeOf(content[i]) == "fallback")
            {
                boundary = i;
            }
        }

        return content
            .Where((block, index) => index >= boundary || TypeOf(block) is "text" or "fallback")
            .ToList();
    }

    private static string? TypeOf(JsonObject block) => block["type"]?.GetValue<string>();

    private static JsonObject TextMessage(string role, string text) => new()
    {
        ["role"] = role,
        ["content"] = new JsonArray(new JsonObject { ["type"] = "text", ["text"] = text }),
    };

    private static JsonObject ToolResult(string toolUseId, string content, bool isError)
    {
        JsonObject result = new()
        {
            ["type"] = "tool_result",
            ["tool_use_id"] = toolUseId,
            ["content"] = content,
        };
        if (isError)
        {
            result["is_error"] = true;
        }

        return result;
    }
}
