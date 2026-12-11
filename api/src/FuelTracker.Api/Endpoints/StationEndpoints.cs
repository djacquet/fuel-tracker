using FuelTracker.Api.Auth;
using FuelTracker.Domain.Entities;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.AspNetCore.Http.HttpResults;

namespace FuelTracker.Api.Endpoints;

public static class StationEndpoints
{
    public static void MapStationEndpoints(this IEndpointRouteBuilder routes) =>
        routes.MapGet("/stations", ListAsync);

    private static async Task<Ok<StationResponse[]>> ListAsync(
        CallerContext caller,
        StationRepository stations,
        CancellationToken cancellationToken)
    {
        IReadOnlyList<Station> list = await stations.ListAsync(caller.UserId, cancellationToken);
        return TypedResults.Ok(list.Select(StationResponse.From).ToArray());
    }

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
