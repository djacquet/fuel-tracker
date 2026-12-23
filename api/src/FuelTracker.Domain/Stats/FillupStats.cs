using System.Globalization;
using FuelTracker.Domain.Entities;

namespace FuelTracker.Domain.Stats;

/// <summary>Miles and gallons behind one full fill-up's MPG, partial fill-ups before it included.</summary>
public readonly record struct Tank(decimal Gallons, int Miles);

public enum StatMetric
{
    TotalCost,
    Gallons,
    FillupCount,
    MilesDriven,
    AvgPricePerGallon,
    MinPricePerGallon,
    MaxPricePerGallon,
    AvgMpg,
    MinMpg,
    MaxMpg,
    CostPerMile,
}

public enum StatGrouping
{
    None,
    Vehicle,
    Station,
    Month,
    Year,
}

/// <summary>One group's value. <see cref="Value"/> is null when the group has nothing to measure, e.g. MPG without a full tank.</summary>
public sealed record StatGroup(string Key, decimal? Value, int Fillups);

/// <summary>
/// Totals and averages over fill-ups, by the same rules as the web dashboard (web/src/dashboard/metrics.ts and charts.ts),
/// so the agent's numbers match the KPI tiles and charts.
/// </summary>
public static class FillupStats
{
    public const string AllKey = "all";
    public const string UnknownStationKey = "unknown";

    /// <summary>
    /// The tank behind each fill-up's MPG, by fill-up id. Needs every fill-up, not a filtered list, because the
    /// partials before a full fill-up may fall outside the filter.
    /// </summary>
    public static IReadOnlyDictionary<long, Tank> Tanks(IEnumerable<Fillup> allFillups)
    {
        Dictionary<long, Tank> tanks = [];
        Dictionary<long, (decimal Gallons, int Odometer)> open = [];

        foreach (Fillup fillup in allFillups.OrderBy(f => f.Date).ThenBy(f => f.Odometer))
        {
            if (fillup.MissedPrevious)
            {
                open.Remove(fillup.VehicleId);
            }

            bool hasTank = open.TryGetValue(fillup.VehicleId, out (decimal Gallons, int Odometer) tank);
            if (!fillup.IsFull)
            {
                if (hasTank)
                {
                    open[fillup.VehicleId] = (tank.Gallons + fillup.Gallons, tank.Odometer);
                }

                continue;
            }

            if (hasTank && fillup.Mpg is not null)
            {
                tanks[fillup.Id] = new Tank(tank.Gallons + fillup.Gallons, fillup.Odometer - tank.Odometer);
            }

            open[fillup.VehicleId] = (0m, fillup.Odometer);
        }

        return tanks;
    }

    /// <summary>
    /// The metric over <paramref name="fillups"/>, one value per group. Time groups come in date order, the others
    /// largest value first.
    /// </summary>
    public static IReadOnlyList<StatGroup> Aggregate(
        IReadOnlyCollection<Fillup> fillups,
        IReadOnlyDictionary<long, Tank> tanks,
        StatMetric metric,
        StatGrouping grouping)
    {
        List<StatGroup> groups = fillups
            .GroupBy(f => KeyOf(f, grouping), StringComparer.Ordinal)
            .Select(g => new StatGroup(g.Key, Measure(g.ToList(), tanks, metric), g.Count()))
            .ToList();

        return grouping is StatGrouping.Month or StatGrouping.Year
            ? groups.OrderBy(g => g.Key, StringComparer.Ordinal).ToList()
            : groups.OrderByDescending(g => g.Value ?? decimal.MinValue).ThenBy(g => g.Key, StringComparer.Ordinal).ToList();
    }

    public static string KeyOf(Fillup fillup, StatGrouping grouping) => grouping switch
    {
        StatGrouping.None => AllKey,
        StatGrouping.Vehicle => fillup.VehicleId.ToString(CultureInfo.InvariantCulture),
        StatGrouping.Station => fillup.StationId?.ToString(CultureInfo.InvariantCulture) ?? UnknownStationKey,
        StatGrouping.Month => fillup.Date.ToString("yyyy-MM", CultureInfo.InvariantCulture),
        StatGrouping.Year => fillup.Date.Year.ToString(CultureInfo.InvariantCulture),
        _ => throw new ArgumentOutOfRangeException(nameof(grouping), grouping, null),
    };

    public static decimal? Measure(IReadOnlyCollection<Fillup> fillups, IReadOnlyDictionary<long, Tank> tanks, StatMetric metric)
    {
        switch (metric)
        {
            case StatMetric.TotalCost:
                return fillups.Sum(f => f.TotalCost);
            case StatMetric.Gallons:
                return fillups.Sum(f => f.Gallons);
            case StatMetric.FillupCount:
                return fillups.Count;
            case StatMetric.MilesDriven:
                return fillups.Sum(f => f.MilesDriven ?? 0);
            case StatMetric.AvgPricePerGallon:
            {
                // Weighted by gallons, as the dashboard's station price comparison does.
                decimal gallons = fillups.Sum(f => f.Gallons);
                return gallons > 0m ? fillups.Sum(f => f.PricePerGallon * f.Gallons) / gallons : null;
            }

            case StatMetric.MinPricePerGallon:
                return fillups.Count > 0 ? fillups.Min(f => f.PricePerGallon) : null;
            case StatMetric.MaxPricePerGallon:
                return fillups.Count > 0 ? fillups.Max(f => f.PricePerGallon) : null;
            case StatMetric.AvgMpg:
            {
                // Total miles over total gallons, not an average of MPG values.
                List<Tank> withTanks = fillups.Where(f => tanks.ContainsKey(f.Id)).Select(f => tanks[f.Id]).ToList();
                decimal gallons = withTanks.Sum(t => t.Gallons);
                return gallons > 0m ? withTanks.Sum(t => t.Miles) / gallons : null;
            }

            case StatMetric.MinMpg:
            case StatMetric.MaxMpg:
            {
                List<decimal> mpgs = fillups.Where(f => tanks.ContainsKey(f.Id) && f.Mpg is not null).Select(f => f.Mpg!.Value).ToList();
                return mpgs.Count == 0 ? null : metric == StatMetric.MinMpg ? mpgs.Min() : mpgs.Max();
            }

            case StatMetric.CostPerMile:
            {
                // Only fill-ups with miles driven count, so a vehicle's first fill-up doesn't skew it.
                List<Fillup> withMiles = fillups.Where(f => f.MilesDriven is not null).ToList();
                int miles = withMiles.Sum(f => f.MilesDriven!.Value);
                return miles > 0 ? withMiles.Sum(f => f.TotalCost) / miles : null;
            }

            default:
                throw new ArgumentOutOfRangeException(nameof(metric), metric, null);
        }
    }
}
