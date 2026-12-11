namespace FuelTracker.Domain.Entities;

public sealed class Fillup
{
    public long Id { get; set; }

    public long VehicleId { get; set; }

    public Vehicle? Vehicle { get; set; }

    public long? StationId { get; set; }

    public Station? Station { get; set; }

    public DateOnly Date { get; set; }

    public int Odometer { get; set; }

    public decimal Gallons { get; set; }

    public decimal PricePerGallon { get; set; }

    public decimal TotalCost { get; set; }

    public required string Currency { get; set; }

    public string? FuelType { get; set; }

    public bool IsFull { get; set; }

    public bool MissedPrevious { get; set; }

    public decimal? GasBuddyMpg { get; set; }

    public string? Notes { get; set; }

    /// <summary>Derived by <see cref="Mpg.MpgCalculator"/>.</summary>
    public decimal? Mpg { get; set; }

    /// <summary>Derived by <see cref="Mpg.MpgCalculator"/>.</summary>
    public int? MilesDriven { get; set; }

    /// <summary>Derived by <see cref="Mpg.MpgCalculator"/>.</summary>
    public decimal? CostPerMile { get; set; }

    /// <summary>Derived by <see cref="Mpg.MpgCalculator"/>: our MPG and GasBuddy's differ by more than the tolerance.</summary>
    public bool MpgMismatch { get; set; }
}
