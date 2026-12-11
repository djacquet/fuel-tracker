namespace FuelTracker.Domain.Entities;

public sealed class Station
{
    public long Id { get; set; }

    public required string UserId { get; init; }

    public string? GasBuddyStationId { get; set; }

    public required string Name { get; set; }

    public string? Brand { get; set; }

    public string? Address { get; set; }

    public string? City { get; set; }

    public string? State { get; set; }

    public decimal? Lat { get; set; }

    public decimal? Lng { get; set; }

    public string? Nickname { get; set; }

    public bool IsDesignated { get; set; }
}
