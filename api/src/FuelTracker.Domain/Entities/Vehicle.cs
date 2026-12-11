namespace FuelTracker.Domain.Entities;

public sealed class Vehicle
{
    public long Id { get; set; }

    public required string UserId { get; init; }

    public required string Name { get; set; }

    public VehicleType Type { get; set; }

    public int? Year { get; set; }

    public string? Make { get; set; }

    public string? Model { get; set; }

    public string? FuelGrade { get; set; }

    public bool Archived { get; set; }
}
