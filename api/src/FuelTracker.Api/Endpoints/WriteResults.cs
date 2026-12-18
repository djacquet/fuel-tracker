using FuelTracker.Domain.Fillups;
using Microsoft.AspNetCore.Http.HttpResults;

namespace FuelTracker.Api.Endpoints;

internal static class WriteResults
{
    public static ValidationProblem Invalid(IEnumerable<RuleError> errors) =>
        TypedResults.ValidationProblem(errors
            .GroupBy(e => e.Field, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Select(e => e.Message).ToArray(), StringComparer.Ordinal));

    public static ProblemHttpResult Conflict() =>
        TypedResults.Problem(
            statusCode: StatusCodes.Status409Conflict,
            title: "Another change to this garage happened at the same time. Try again.");
}
