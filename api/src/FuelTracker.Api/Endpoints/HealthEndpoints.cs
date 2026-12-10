namespace FuelTracker.Api.Endpoints;

public static class HealthEndpoints
{
    public static void MapHealthEndpoints(this IEndpointRouteBuilder routes) =>
        routes.MapGet("/health", () => TypedResults.Ok(new HealthResponse("ok"))).AllowAnonymous();

    public sealed record HealthResponse(string Status);
}
