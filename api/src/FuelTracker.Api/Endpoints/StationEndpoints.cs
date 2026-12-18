using FuelTracker.Api.Auth;
using FuelTracker.Domain.Entities;
using FuelTracker.Infrastructure.Repositories;
using FuelTracker.Infrastructure.Stations;
using Microsoft.AspNetCore.Http.HttpResults;

namespace FuelTracker.Api.Endpoints;

public static class StationEndpoints
{
    public static void MapStationEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGet("/stations", ListAsync);
        routes.MapPatch("/stations/{id:long}", UpdateAsync).RequireAuthorization(FirebaseAuthExtensions.WritePolicy);
        routes.MapPost("/stations/{id:long}/merge", MergeAsync).RequireAuthorization(FirebaseAuthExtensions.WritePolicy);
    }

    private static async Task<Results<Ok<StationResponse>, NotFound>> UpdateAsync(
        long id,
        UpdateStationRequest request,
        CallerContext caller,
        StationService stationService,
        CancellationToken cancellationToken) =>
        await stationService.UpdateAsync(caller.UserId, id, new StationChanges(request.Nickname, request.IsDesignated), cancellationToken)
            is { } station
            ? TypedResults.Ok(StationResponse.From(station))
            : TypedResults.NotFound();

    private static async Task<Results<Ok<StationResponse>, ValidationProblem, NotFound>> MergeAsync(
        long id,
        MergeStationRequest request,
        CallerContext caller,
        StationService stationService,
        CancellationToken cancellationToken) =>
        await stationService.MergeAsync(caller.UserId, id, request.IntoStationId, cancellationToken) switch
        {
            StationMergeResult.Merged merged => TypedResults.Ok(StationResponse.From(merged.Into)),
            StationMergeResult.Invalid invalid => WriteResults.Invalid([invalid.Error]),
            _ => TypedResults.NotFound(),
        };

    private static async Task<Ok<StationResponse[]>> ListAsync(
        CallerContext caller,
        StationRepository stations,
        CancellationToken cancellationToken)
    {
        IReadOnlyList<Station> list = await stations.ListAsync(caller.UserId, cancellationToken);
        return TypedResults.Ok(list.Select(StationResponse.From).ToArray());
    }

    /// <summary>A null field is left as it is; an empty nickname clears it.</summary>
    public sealed record UpdateStationRequest(string? Nickname, bool? IsDesignated);

    public sealed record MergeStationRequest(long IntoStationId);

    public sealed record StationResponse(
        long Id,
        string? GasBuddyStationId,
        string Name,
        string? Brand,
        string? Address,
        string? City,
        string? State,
        decimal? Lat,
        decimal? Lng,
        string? Nickname,
        bool IsDesignated)
    {
        public static StationResponse From(Station station) => new(
            station.Id,
            station.GasBuddyStationId,
            station.Name,
            station.Brand,
            station.Address,
            station.City,
            station.State,
            station.Lat,
            station.Lng,
            station.Nickname,
            station.IsDesignated);
    }
}
