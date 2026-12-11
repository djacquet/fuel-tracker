using System.Globalization;
using System.Text.RegularExpressions;

namespace FuelTracker.Domain.Import;

/// <summary>Rules for reading values out of a GasBuddy fuel log export.</summary>
public static partial class GasBuddy
{
    public const decimal LitersPerGallon = 3.785411784m;
    public const string MissingPrevious = "missingPrevious";

    public static string? ParseStationId(string? stationLink)
    {
        if (string.IsNullOrWhiteSpace(stationLink))
        {
            return null;
        }

        Match match = StationIdPattern().Match(stationLink.Trim());
        return match.Success ? match.Groups["id"].Value : null;
    }

    public static VehicleName ParseVehicleName(string name)
    {
        Match match = VehicleNamePattern().Match(name.Trim());
        return match.Success
            ? new VehicleName(
                int.Parse(match.Groups["year"].Value, CultureInfo.InvariantCulture),
                match.Groups["make"].Value,
                match.Groups["model"].Success ? match.Groups["model"].Value : null)
            : new VehicleName(null, null, null);
    }

    public static bool TryParseUnit(string? unit, out bool isLiters)
    {
        switch (unit?.Trim().ToLowerInvariant())
        {
            case "gallons" or "gallon" or "gal":
                isLiters = false;
                return true;
            case "liters" or "liter" or "litres" or "litre" or "l":
                isLiters = true;
                return true;
            default:
                isLiters = false;
                return false;
        }
    }

    /// <summary>
    /// Reads GasBuddy's Fuel Economy as US MPG. Returns true with a null value when GasBuddy
    /// had none (blank or <c>missingPrevious</c>) or used a unit we don't convert.
    /// </summary>
    public static bool TryParseFuelEconomy(string? value, string? unit, out decimal? mpg)
    {
        mpg = null;
        if (string.IsNullOrWhiteSpace(value) || value.Trim() == MissingPrevious)
        {
            return true;
        }

        if (!decimal.TryParse(value, NumberStyles.Number, CultureInfo.InvariantCulture, out decimal number) || number <= 0m)
        {
            return false;
        }

        mpg = unit?.Trim().ToLowerInvariant() switch
        {
            "mpg" or "mpg (us)" => number,
            "mpg (uk)" or "mpg (imperial)" => number * 0.832674m,
            "km/l" => number * 2.352146m,
            "l/100km" or "l/100 km" => 235.214583m / number,
            _ => null,
        };
        if (mpg is not null)
        {
            mpg = Math.Round(mpg.Value, 2, MidpointRounding.AwayFromZero);
        }

        return true;
    }

    [GeneratedRegex(@"/station/(?<id>\d+)/?$", RegexOptions.IgnoreCase)]
    private static partial Regex StationIdPattern();

    [GeneratedRegex(@"^(?<year>(19|20)\d{2})\s+(?<make>\S+)(\s+(?<model>.+))?$")]
    private static partial Regex VehicleNamePattern();
}

public sealed record VehicleName(int? Year, string? Make, string? Model);
