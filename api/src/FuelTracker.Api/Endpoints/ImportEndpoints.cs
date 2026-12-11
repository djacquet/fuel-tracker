using FuelTracker.Api.Auth;
using FuelTracker.Domain.Import;
using FuelTracker.Infrastructure.Import;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace FuelTracker.Api.Endpoints;

public static class ImportEndpoints
{
    /// <summary>Room for <see cref="ImportService.MaxRows"/> rows of about 500 bytes of JSON each, with headroom for notes.</summary>
    public const long MaxRequestBytes = 10 * 1024 * 1024;

    public static void MapImportEndpoints(this IEndpointRouteBuilder routes) =>
        routes.MapPost("/imports", ImportAsync)
            .RequireAuthorization(FirebaseAuthExtensions.WritePolicy)
            .WithMetadata(new RequestSizeLimitAttribute(MaxRequestBytes));

    private static async Task<Results<Ok<ImportResult>, ValidationProblem, ProblemHttpResult>> ImportAsync(
        ImportRequest request,
        CallerContext caller,
        ImportService importService,
        CancellationToken cancellationToken)
    {
        if (request.Rows.Count > ImportService.MaxRows)
        {
            return Invalid(nameof(request.Rows), $"An import holds at most {ImportService.MaxRows} rows.");
        }

        if (request.Rows.Any(row => row is null))
        {
            return Invalid(nameof(request.Rows), "Rows cannot be null.");
        }

        if (request.Vehicles.Any(mapping => mapping is null))
        {
            return Invalid(nameof(request.Vehicles), "Vehicle mappings cannot be null.");
        }

        try
        {
            return TypedResults.Ok(await importService.ImportAsync(caller.UserId, request, cancellationToken));
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return TypedResults.Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: "Another import changed this garage at the same time. Try again.");
        }
    }

    private static ValidationProblem Invalid(string field, string error) =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]> { [field] = [error] });
}
