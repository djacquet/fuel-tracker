namespace FuelTracker.Domain.Import;

/// <summary>A row that passed the per-row checks, converted to gallons and US MPG.</summary>
public sealed record NormalizedRow(
    ImportRow Source,
    string VehicleName,
    DateOnly Date,
    int Odometer,
    decimal Gallons,
    decimal PricePerGallon,
    decimal TotalCost,
    string Currency,
    string? FuelType,
    bool IsFull,
    decimal? GasBuddyMpg,
    string? Notes,
    StationInfo Station);

public sealed record StationInfo(string? GasBuddyStationId, string Name, string? Address, string? City, string? State);

public sealed record RowNormalization(NormalizedRow? Row, IReadOnlyList<string> Errors);

public static class ImportRowNormalizer
{
    public const string SupportedCurrency = "USD";

    public static RowNormalization Normalize(ImportRow row, DateOnly today)
    {
        List<string> errors = [];

        string vehicle = row.Vehicle.Trim();
        if (vehicle.Length == 0)
        {
            errors.Add("Vehicle is required.");
        }

        string location = row.Location.Trim();
        if (location.Length == 0)
        {
            errors.Add("Location is required.");
        }

        if (row.Date > today)
        {
            errors.Add($"Date {row.Date:yyyy-MM-dd} is in the future.");
        }

        string currency = row.Currency.Trim().ToUpperInvariant();
        if (currency != SupportedCurrency)
        {
            errors.Add($"Currency '{row.Currency}' is not supported; only {SupportedCurrency} is.");
        }

        if (!GasBuddy.TryParseUnit(row.Unit, out bool isLiters))
        {
            errors.Add($"Unit '{row.Unit}' is not gallons or liters.");
        }

        if (row.Quantity <= 0m)
        {
            errors.Add("Quantity must be greater than 0.");
        }

        if (row.UnitPrice <= 0m)
        {
            errors.Add("Unit Price must be greater than 0.");
        }

        if (row.TotalCost <= 0m)
        {
            errors.Add("Total Cost must be greater than 0.");
        }

        int odometer = (int)Math.Round(Math.Clamp(row.Odometer, 0m, int.MaxValue), MidpointRounding.AwayFromZero);
        if (odometer <= 0)
        {
            errors.Add("Odometer must be greater than 0.");
        }

        if (!GasBuddy.TryParseFuelEconomy(row.FuelEconomy, row.FuelEconomyUnit, out decimal? gasBuddyMpg))
        {
            errors.Add($"Fuel Economy '{row.FuelEconomy}' is not a number.");
        }

        if (errors.Count > 0)
        {
            return new RowNormalization(null, errors);
        }

        decimal gallons = isLiters ? row.Quantity / GasBuddy.LitersPerGallon : row.Quantity;
        decimal pricePerGallon = isLiters ? row.UnitPrice * GasBuddy.LitersPerGallon : row.UnitPrice;

        return new RowNormalization(
            new NormalizedRow(
                row,
                vehicle,
                row.Date,
                odometer,
                Math.Round(gallons, 3, MidpointRounding.AwayFromZero),
                Math.Round(pricePerGallon, 2, MidpointRounding.AwayFromZero),
                Math.Round(row.TotalCost, 2, MidpointRounding.AwayFromZero),
                currency,
                Blank(row.FuelType),
                row.IsFull,
                gasBuddyMpg,
                Blank(row.Notes),
                new StationInfo(
                    GasBuddy.ParseStationId(row.StationLink),
                    location,
                    Blank(row.Address),
                    Blank(row.City),
                    Blank(row.State))),
            []);
    }

    private static string? Blank(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
