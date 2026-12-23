using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using Anthropic;
using Anthropic.Models.Beta.Messages;

namespace FuelTracker.Agent.Model;

/// <summary>Calls the Claude Messages API (beta surface, for server-side refusal fallbacks) and streams the reply.</summary>
public sealed class AnthropicModelClient(Lazy<AnthropicClient> client) : IModelClient
{
    public const string FallbackBeta = "server-side-fallback-2026-07-01";

    public async Task<ModelTurn> StreamAsync(
        ModelRequest request,
        Func<string, CancellationToken, ValueTask> onText,
        CancellationToken cancellationToken)
    {
        MessageCreateParams parameters = new()
        {
            Model = request.Model,
            MaxTokens = request.MaxTokens,
            System = new List<BetaTextBlockParam> { new() { Text = request.System } },
            Tools = request.Tools.Select(ToTool).ToList(),
            Messages = request.Messages.Select(m => new BetaMessageParam(JsonSerializer.SerializeToElement(m))).ToList(),
            OutputConfig = new BetaOutputConfig { Effort = ToEffort(request.Effort) },
            // Caches the system prompt, tools and history, so each step of a run rereads them at the cached rate.
            CacheControl = new BetaCacheControlEphemeral(),
        };
        if (request.UseFallbacks)
        {
            // Set only here: a null assignment still sends "fallbacks": null, which the API rejects without the beta.
            // "default" lets the API pick the fallback model by refusal category.
            parameters = parameters with { Betas = [FallbackBeta], Fallbacks = new Default() };
        }

        BetaMessage message = await Tap(client.Value.Beta.Messages.CreateStreaming(parameters, cancellationToken), onText, cancellationToken)
            .Aggregate();

        List<JsonObject> content = message.Content
            .Select(block => JsonSerializer.Deserialize<JsonObject>(block.Json) ?? throw new JsonException("A content block was null."))
            .ToList();
        ModelUsage usage = new(
            (int)(message.Usage.InputTokens + (message.Usage.CacheCreationInputTokens ?? 0)),
            (int)message.Usage.OutputTokens,
            (int)(message.Usage.CacheReadInputTokens ?? 0));

        return new ModelTurn(message.Model.Raw(), message.StopReason?.Raw(), content, usage);
    }

    private static async IAsyncEnumerable<BetaRawMessageStreamEvent> Tap(
        IAsyncEnumerable<BetaRawMessageStreamEvent> events,
        Func<string, CancellationToken, ValueTask> onText,
        [EnumeratorCancellation] CancellationToken cancellationToken)
    {
        await foreach (BetaRawMessageStreamEvent streamEvent in events.WithCancellation(cancellationToken))
        {
            if (streamEvent.TryPickContentBlockDelta(out BetaRawContentBlockDeltaEvent? delta)
                && delta.Delta.TryPickText(out BetaTextDelta? text))
            {
                await onText(text.Text, cancellationToken);
            }

            yield return streamEvent;
        }
    }

    private static BetaToolUnion ToTool(ToolDefinition tool) => new BetaTool
    {
        Name = tool.Name,
        Description = tool.Description,
        InputSchema = new InputSchema
        {
            Properties = tool.Properties.ToDictionary(),
            Required = tool.Required.ToList(),
        },
    };

    private static Effort ToEffort(string effort) => effort switch
    {
        "low" => Effort.Low,
        "medium" => Effort.Medium,
        "high" => Effort.High,
        _ => throw new ArgumentOutOfRangeException(nameof(effort), effort, "Agent:Effort must be low, medium or high."),
    };
}
