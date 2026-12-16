using FuelTracker.Api.Auth;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace FuelTracker.Api.Endpoints;

public static class DemoSessionEndpoints
{
    /// <summary>Room for a token of <see cref="TurnstileVerifier.MaxTokenLength"/> characters and its JSON.</summary>
    public const long MaxRequestBytes = 8 * 1024;

    public static void MapDemoSessionEndpoints(this IEndpointRouteBuilder routes) =>
        routes.MapPost("/demo-session", CreateAsync)
            .RequireAuthorization(FirebaseAuthExtensions.NoDemoPassPolicy)
            .WithMetadata(new RequestSizeLimitAttribute(MaxRequestBytes));

    private static async Task<Results<Ok<DemoPass>, ValidationProblem, ProblemHttpResult>> CreateAsync(
        DemoSessionRequest request,
        CallerContext caller,
        DemoPasses demoPasses,
        TurnstileVerifier turnstile,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.TurnstileToken) || request.TurnstileToken.Length > TurnstileVerifier.MaxTokenLength)
        {
            return Invalid("A Turnstile token is required.");
        }

        return await turnstile.VerifyAsync(request.TurnstileToken, cancellationToken) switch
        {
            TurnstileResult.Passed => TypedResults.Ok(demoPasses.Issue(caller.Caller.Uid)),
            TurnstileResult.Failed => Invalid("The Turnstile check failed. Try again."),
            _ => TypedResults.Problem(
                statusCode: StatusCodes.Status503ServiceUnavailable,
                title: "The demo check is unavailable. Try again in a moment."),
        };
    }

    private static ValidationProblem Invalid(string error) =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]>
        {
            [nameof(DemoSessionRequest.TurnstileToken)] = [error],
        });

    public sealed record DemoSessionRequest(string TurnstileToken);
}
