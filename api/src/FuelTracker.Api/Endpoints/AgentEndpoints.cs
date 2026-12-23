using System.Net.ServerSentEvents;
using System.Runtime.CompilerServices;
using System.Threading.Channels;
using FuelTracker.Agent;
using FuelTracker.Api.Auth;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Options;

namespace FuelTracker.Api.Endpoints;

public static class AgentEndpoints
{
    /// <summary>
    /// Demo visitors may ask too: the agent writes nothing to the garage. The answer streams back as server-sent events
    /// (status, text, chart, then done or error); refusals before the stream starts are ordinary problem responses.
    /// </summary>
    public static void MapAgentEndpoints(this IEndpointRouteBuilder routes) =>
        routes.MapPost("/agent/ask", AskAsync).RequireRateLimiting(RateLimitingExtensions.AgentPolicy);

    private static async Task<Results<ServerSentEventsResult<string>, ValidationProblem, ProblemHttpResult>> AskAsync(
        AskRequest request,
        CallerContext caller,
        AgentGate gate,
        AgentQuota quota,
        AgentRunner runner,
        IOptions<AgentOptions> options,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        AgentOptions agent = options.Value;
        if (!agent.Enabled)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status503ServiceUnavailable, title: "The assistant is not available.");
        }

        Dictionary<string, string[]> errors = Validate(request, agent);
        if (errors.Count > 0)
        {
            return TypedResults.ValidationProblem(errors);
        }

        IDisposable? lease = gate.TryEnter(caller.Caller.Uid);
        if (lease is null)
        {
            return TooMany("Wait for the answer to your last question first.", null);
        }

        int remaining;
        try
        {
            remaining = await quota.RemainingAsync(caller.Caller.Uid, caller.Caller.IsAnonymous, cancellationToken);
        }
        catch
        {
            lease.Dispose();
            throw;
        }

        if (remaining == 0)
        {
            lease.Dispose();
            return TooMany(
                caller.Caller.IsAnonymous
                    ? $"The demo allows {quota.LimitFor(true)} questions a day. Sign in to ask about your own garage."
                    : $"You've asked {quota.LimitFor(false)} questions in the last 24 hours. Try again later.",
                0);
        }

        AgentQuestion question = new(
            caller.UserId,
            caller.Caller.Uid,
            caller.Caller.IsAnonymous,
            request.Question.Trim(),
            (request.History ?? []).Select(h => new AgentExchange(h.Question, h.Answer)).ToList());

        Channel<AgentEvent> channel = Channel.CreateUnbounded<AgentEvent>(new UnboundedChannelOptions { SingleReader = true, SingleWriter = true });
        Task run = RunAsync(runner, question, remaining - 1, channel.Writer, lease, httpContext.RequestAborted);
        return TypedResults.ServerSentEvents(StreamAsync(channel.Reader, run, httpContext.RequestAborted));
    }

    private static async Task RunAsync(
        AgentRunner runner,
        AgentQuestion question,
        int remainingAfter,
        ChannelWriter<AgentEvent> writer,
        IDisposable lease,
        CancellationToken requestAborted)
    {
        try
        {
            await runner.RunAsync(question, remainingAfter, e => writer.WriteAsync(e, CancellationToken.None), requestAborted);
        }
        finally
        {
            lease.Dispose();
            writer.Complete();
        }
    }

    private static async IAsyncEnumerable<SseItem<string>> StreamAsync(
        ChannelReader<AgentEvent> reader,
        Task run,
        [EnumeratorCancellation] CancellationToken cancellationToken)
    {
        try
        {
            await foreach (AgentEvent agentEvent in reader.ReadAllAsync(cancellationToken))
            {
                yield return new SseItem<string>(AgentJson.Serialize(agentEvent), agentEvent.Type);
            }
        }
        finally
        {
            // The run uses this request's services, so the response must not end before it has logged itself.
            await run;
        }
    }

    private static Dictionary<string, string[]> Validate(AskRequest request, AgentOptions agent)
    {
        Dictionary<string, string[]> errors = [];
        string question = request.Question.Trim();
        if (question.Length == 0 || question.Length > agent.MaxQuestionLength)
        {
            errors["question"] = [$"Ask a question of 1 to {agent.MaxQuestionLength} characters."];
        }

        IReadOnlyList<AskExchange> history = request.History ?? [];
        if (history.Count > agent.HistoryTurns
            || history.Any(h => h.Question.Length > agent.MaxQuestionLength || h.Answer.Length > agent.MaxAnswerLength))
        {
            errors["history"] = [$"Send at most {agent.HistoryTurns} earlier exchanges, each within the length limits."];
        }

        return errors;
    }

    private static ProblemHttpResult TooMany(string title, int? remaining) => TypedResults.Problem(
        statusCode: StatusCodes.Status429TooManyRequests,
        title: title,
        extensions: remaining is null ? null : new Dictionary<string, object?> { ["remaining"] = remaining });

    public sealed record AskRequest(string Question, IReadOnlyList<AskExchange>? History = null);

    public sealed record AskExchange(string Question, string Answer);
}
