using FuelTracker.Domain.Import;

namespace FuelTracker.Domain.Fillups;

/// <summary>A fill-up as entered by hand. The vehicle is chosen on create and fixed after that.</summary>
public sealed record FillupInput(
    long? StationId,
    DateOnly Date,
    int Odometer,
    decimal Gallons,
    decimal PricePerGallon,
    decimal TotalCost,
    string? FuelType,
    bool IsFull,
    bool MissedPrevious,
    string? Notes);

/// <summary>A rule failure, keyed by the camelCase name of the field it is about.</summary>
public sealed record RuleError(string Field, string Message);

/// <summary>Checks a hand-entered fill-up: its own fields, and its odometer against the rest of its vehicle.</summary>
public static class FillupRules
{
    public const string DateField = "date";
    public const string GallonsField = "gallons";
    public const string OdometerField = "odometer";
    public const string PricePerGallonField = "pricePerGallon";
    public const string StationIdField = "stationId";
    public const string TotalCostField = "totalCost";
    public const string VehicleIdField = "vehicleId";

    /// <summary>Rounds as imports do (gallons to 3 places, money to cents) and turns blank text into null.</summary>
    public static FillupInput Normalize(FillupInput input) => input with
    {
        Gallons = Math.Round(input.Gallons, 3, MidpointRounding.AwayFromZero),
        PricePerGallon = Math.Round(input.PricePerGallon, 2, MidpointRounding.AwayFromZero),
        TotalCost = Math.Round(input.TotalCost, 2, MidpointRounding.AwayFromZero),
        FuelType = Blank(input.FuelType),
        Notes = Blank(input.Notes),
    };

    /// <param name="others">The vehicle's other fill-ups, without the one being edited.</param>
    public static IReadOnlyList<RuleError> Check(FillupInput input, IReadOnlyCollection<OdometerReading> others, DateOnly today)
    {
        List<RuleError> errors = [];

        if (input.Date > today)
        {
            errors.Add(new RuleError(DateField, $"Date {input.Date:yyyy-MM-dd} is in the future."));
        }

        if (input.Gallons <= 0m)
        {
            errors.Add(new RuleError(GallonsField, "Gallons must be greater than 0."));
        }

        if (input.PricePerGallon <= 0m)
        {
            errors.Add(new RuleError(PricePerGallonField, "Price per gallon must be greater than 0."));
        }

        if (input.TotalCost <= 0m)
        {
            errors.Add(new RuleError(TotalCostField, "Total cost must be greater than 0."));
        }

        if (input.Odometer <= 0)
        {
            errors.Add(new RuleError(OdometerField, "Odometer must be greater than 0."));
        }
        else if (OdometerError(input.Date, input.Odometer, others) is { } odometerError)
        {
            errors.Add(new RuleError(OdometerField, odometerError));
        }

        return errors;
    }

    /// <summary>
    /// Odometer readings must increase with date, as <see cref="ImportPlanner"/> requires, and no two
    /// fill-ups of a vehicle share a date and odometer. Names the nearest readings on either side.
    /// </summary>
    private static string? OdometerError(DateOnly date, int odometer, IReadOnlyCollection<OdometerReading> others)
    {
        if (others.Any(r => r.Date == date && r.Odometer == odometer))
        {
            return $"Another fill-up on {date:yyyy-MM-dd} already reads {odometer}.";
        }

        OdometerReading? before = others
            .Where(r => r.Date < date)
            .OrderBy(r => r.Date)
            .ThenBy(r => r.Odometer)
            .Select(r => (OdometerReading?)r)
            .LastOrDefault();
        OdometerReading? after = others
            .Where(r => r.Date > date)
            .OrderBy(r => r.Date)
            .ThenBy(r => r.Odometer)
            .Select(r => (OdometerReading?)r)
            .FirstOrDefault();

        bool inOrder = (before is not { } b || b.Odometer < odometer) && (after is not { } a || a.Odometer > odometer);
        return inOrder ? null : ImportPlanner.OutOfOrderReason(odometer, before, after);
    }

    private static string? Blank(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
