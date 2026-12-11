using FuelTracker.Api.Auth;
using FuelTracker.Domain.Entities;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.AspNetCore.Http.HttpResults;

namespace FuelTracker.Api.Endpoints;

public static class VehicleEndpoints
{
    public static void MapVehicleEndpoints(this IEndpointRouteBuilder routes) =>
        routes.MapGet("/vehicles", ListAsync);

    private static async Task<Ok<VehicleResponse[]>> ListAsync(
        CallerContext caller,
        VehicleRepository vehicles,
        CancellationToken cancellationToken)
    {
        IReadOnlyList<Vehicle> list = await vehicles.ListAsync(caller.UserId, cancellationToken);
        return TypedResults.Ok(list.Select(VehicleResponse.From).ToArray());
    }

    public sealed record VehicleResponse(
        long Id,
        string Name,
        VehicleType Type,
        int? Year,
        string? Make,
        string? Model,
        string? FuelGrade,
        bool Archived)
    {
        public static VehicleResponse From(Vehicle vehicle) => new(
            vehicle.Id,
            vehicle.Name,
            vehicle.Type,
            vehicle.Year,
            vehicle.Make,
            vehicle.Model,
            vehicle.FuelGrade,
            vehicle.Archived);
    }
}
