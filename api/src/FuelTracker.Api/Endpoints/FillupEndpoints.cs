using FuelTracker.Api.Auth;
using FuelTracker.Domain.Entities;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.AspNetCore.Http.HttpResults;

namespace FuelTracker.Api.Endpoints;

public static class FillupEndpoints
{
    public static void MapFillupEndpoints(this IEndpointRouteBuilder routes) =>
        routes.MapGet("/fillups", ListAsync);

    private static async Task<Results<Ok<FillupResponse[]>, ValidationProblem>> ListAsync(
        long? vehicleId,
        DateOnly? from,
        DateOnly? to,
        CallerContext caller,
        FillupRepository fillups,
        CancellationToken cancellationToken)
    {
        if (from > to)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                [nameof(from)] = ["from must be on or before to."],
            });
        }

        IReadOnlyList<Fillup> list = await fillups.ListAsync(caller.UserId, vehicleId, from, to, cancellationToken);
        return TypedResults.Ok(list.Select(FillupResponse.From).ToArray());
    }

    public sealed record FillupResponse(
        long Id,
        long VehicleId,
        long? StationId,
        DateOnly Date,
        int Odometer,
        decimal Gallons,
        decimal PricePerGallon,
        decimal TotalCost,
        string Currency,
        string? FuelType,
        bool IsFull,
        bool MissedPrevious,
        decimal? GasBuddyMpg,
        string? Notes,
        decimal? Mpg,
        int? MilesDriven,
        decimal? CostPerMile,
        bool MpgMismatch)
    {
        public static FillupResponse From(Fillup fillup) => new(
            fillup.Id,
            fillup.VehicleId,
            fillup.StationId,
            fillup.Date,
            fillup.Odometer,
            fillup.Gallons,
            fillup.PricePerGallon,
            fillup.TotalCost,
            fillup.Currency,
            fillup.FuelType,
            fillup.IsFull,
            fillup.MissedPrevious,
            fillup.GasBuddyMpg,
            fillup.Notes,
            fillup.Mpg,
            fillup.MilesDriven,
            fillup.CostPerMile,
            fillup.MpgMismatch);
    }
}
