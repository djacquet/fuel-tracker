using System.Security.Claims;
using FuelTracker.Api.Auth;

namespace FuelTracker.Api.Endpoints;

public static class MeEndpoints
{
    public static void MapMeEndpoints(this IEndpointRouteBuilder routes) =>
        routes.MapGet("/me", (ClaimsPrincipal user) => TypedResults.Ok(Caller.From(user)))
            .RequireAuthorization(FirebaseAuthExtensions.NoDemoPassPolicy);
}
