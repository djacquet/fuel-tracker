using FuelTracker.Api.Auth;
using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Fillups;
using FuelTracker.Infrastructure.Fillups;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace FuelTracker.Api.Endpoints;

public static class FillupEndpoints
{
    public static void MapFillupEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGet("/fillups", ListAsync);
        routes.MapPost("/fillups", CreateAsync).RequireAuthorization(FirebaseAuthExtensions.WritePolicy);
        routes.MapPut("/fillups/{id:long}", UpdateAsync).RequireAuthorization(FirebaseAuthExtensions.WritePolicy);
        routes.MapDelete("/fillups/{id:long}", DeleteAsync).RequireAuthorization(FirebaseAuthExtensions.WritePolicy);
    }

    private static async Task<Results<Created<FillupResponse>, ValidationProblem, ProblemHttpResult>> CreateAsync(
        CreateFillupRequest request,
        CallerContext caller,
        FillupService fillupService,
        CancellationToken cancellationToken)
    {
        try
        {
            return await fillupService.CreateAsync(caller.UserId, request.VehicleId, request.ToInput(), cancellationToken) switch
            {
                FillupWriteResult.Saved saved => TypedResults.Created($"/fillups/{saved.Fillup.Id}", FillupResponse.From(saved.Fillup)),
                FillupWriteResult.Invalid invalid => WriteResults.Invalid(invalid.Errors),
                _ => throw new InvalidOperationException("Creating a fill-up cannot return not found."),
            };
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return WriteResults.Conflict();
        }
    }

    private static async Task<Results<Ok<FillupResponse>, ValidationProblem, NotFound, ProblemHttpResult>> UpdateAsync(
        long id,
        UpdateFillupRequest request,
        CallerContext caller,
        FillupService fillupService,
        CancellationToken cancellationToken)
    {
        try
        {
            return await fillupService.UpdateAsync(caller.UserId, id, request.ToInput(), cancellationToken) switch
            {
                FillupWriteResult.Saved saved => TypedResults.Ok(FillupResponse.From(saved.Fillup)),
                FillupWriteResult.Invalid invalid => WriteResults.Invalid(invalid.Errors),
                _ => TypedResults.NotFound(),
            };
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return WriteResults.Conflict();
        }
    }

    private static async Task<Results<NoContent, NotFound>> DeleteAsync(
        long id,
        CallerContext caller,
        FillupService fillupService,
        CancellationToken cancellationToken) =>
        await fillupService.DeleteAsync(caller.UserId, id, cancellationToken) ? TypedResults.NoContent() : TypedResults.NotFound();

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

    public sealed record CreateFillupRequest(
        long VehicleId,
        long? StationId,
        DateOnly Date,
        int Odometer,
        decimal Gallons,
        decimal PricePerGallon,
        decimal TotalCost,
        string? FuelType,
        bool IsFull,
        bool MissedPrevious,
        string? Notes)
    {
        public FillupInput ToInput() =>
            new(StationId, Date, Odometer, Gallons, PricePerGallon, TotalCost, FuelType, IsFull, MissedPrevious, Notes);
    }

    /// <summary>Every field of a fill-up except its vehicle, which is fixed after create.</summary>
    public sealed record UpdateFillupRequest(
        long? StationId,
        DateOnly Date,
        int Odometer,
        decimal Gallons,
        decimal PricePerGallon,
        decimal TotalCost,
        string? FuelType,
        bool IsFull,
        bool MissedPrevious,
        string? Notes)
    {
        public FillupInput ToInput() =>
            new(StationId, Date, Odometer, Gallons, PricePerGallon, TotalCost, FuelType, IsFull, MissedPrevious, Notes);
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
