using System.Globalization;
using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Stats;

namespace FuelTracker.Domain.Tests;

/// <summary>The first cases mirror web/src/dashboard/metrics.test.ts, so the agent and the dashboard agree.</summary>
public class FillupStatsTests
{
    private static readonly Fillup First = Fill(1, "2024-01-01", 1000, 10m, totalCost: 40m);
    private static readonly Fillup Partial = Fill(2, "2024-01-31", 1100, 4m, isFull: false, milesDriven: 100, totalCost: 16m);
    private static readonly Fillup Full = Fill(3, "2024-02-10", 1300, 6m, milesDriven: 200, mpg: 30m, totalCost: 24m);

    [Fact]
    public void Tanks_roll_partial_fillups_into_the_next_full_one_in_any_input_order()
    {
        IReadOnlyDictionary<long, Tank> tanks = FillupStats.Tanks([Full, Partial, First]);

        Assert.Equal(new Tank(10m, 300), Assert.Single(tanks, t => t.Key == 3).Value);
        Assert.Single(tanks);
    }

    [Fact]
    public void Tanks_keep_vehicles_apart()
    {
        Fillup other = Fill(4, "2024-01-15", 50_000, 2m, vehicleId: 2);

        IReadOnlyDictionary<long, Tank> tanks = FillupStats.Tanks([First, other, Partial, Full]);

        Assert.Equal([3L], tanks.Keys);
    }

    [Fact]
    public void Tanks_start_over_after_a_missed_fillup()
    {
        Fillup missed = Fill(3, "2024-02-10", 1300, 2m);
        missed.MissedPrevious = true;
        Fillup next = Fill(5, "2024-03-01", 1500, 5m, mpg: 40m);

        IReadOnlyDictionary<long, Tank> tanks = FillupStats.Tanks([First, Partial, missed, next]);

        Assert.Equal(new Tank(5m, 200), Assert.Single(tanks, t => t.Key == 5).Value);
        Assert.Single(tanks);
    }

    [Fact]
    public void Totals_and_averages_match_the_kpi_tiles()
    {
        Fillup[] fillups = [First, Partial, Full];
        IReadOnlyDictionary<long, Tank> tanks = FillupStats.Tanks(fillups);

        Assert.Equal(30m, Measure(fillups, tanks, StatMetric.AvgMpg));
        Assert.Equal(40m / 300m, Measure(fillups, tanks, StatMetric.CostPerMile));
        Assert.Equal(20m, Measure(fillups, tanks, StatMetric.Gallons));
        Assert.Equal(80m, Measure(fillups, tanks, StatMetric.TotalCost));
        Assert.Equal(3m, Measure(fillups, tanks, StatMetric.FillupCount));
        Assert.Equal(300m, Measure(fillups, tanks, StatMetric.MilesDriven));
    }

    [Fact]
    public void Average_mpg_is_weighted_by_distance()
    {
        Fillup longTank = Fill(6, "2024-03-01", 1900, 30m, milesDriven: 600, mpg: 20m);
        Fillup[] fillups = [First, Partial, Full, longTank];

        Assert.Equal(900m / 40m, Measure(fillups, FillupStats.Tanks(fillups), StatMetric.AvgMpg));
    }

    [Fact]
    public void A_partial_from_before_the_date_range_counts_in_its_tank()
    {
        IReadOnlyDictionary<long, Tank> tanks = FillupStats.Tanks([First, Partial, Full]);

        Assert.Equal(30m, Measure([Full], tanks, StatMetric.AvgMpg));
    }

    [Fact]
    public void Averages_are_null_without_miles()
    {
        IReadOnlyDictionary<long, Tank> tanks = FillupStats.Tanks([First]);

        Assert.Null(Measure([First], tanks, StatMetric.AvgMpg));
        Assert.Null(Measure([First], tanks, StatMetric.CostPerMile));
        Assert.Null(Measure([First], tanks, StatMetric.MinMpg));
        Assert.Null(Measure([], tanks, StatMetric.AvgPricePerGallon));
    }

    [Fact]
    public void Average_price_is_weighted_by_gallons()
    {
        Fillup cheap = Fill(1, "2024-01-01", 1000, 10m, pricePerGallon: 3m);
        Fillup dear = Fill(2, "2024-01-08", 1200, 2m, pricePerGallon: 6m);

        Assert.Equal(42m / 12m, Measure([cheap, dear], FillupStats.Tanks([cheap, dear]), StatMetric.AvgPricePerGallon));
        Assert.Equal(3m, Measure([cheap, dear], FillupStats.Tanks([cheap, dear]), StatMetric.MinPricePerGallon));
        Assert.Equal(6m, Measure([cheap, dear], FillupStats.Tanks([cheap, dear]), StatMetric.MaxPricePerGallon));
    }

    [Fact]
    public void Min_and_max_mpg_use_full_tanks_only()
    {
        Fillup longTank = Fill(6, "2024-03-01", 1900, 30m, milesDriven: 600, mpg: 20m);
        Fillup[] fillups = [First, Partial, Full, longTank];
        IReadOnlyDictionary<long, Tank> tanks = FillupStats.Tanks(fillups);

        Assert.Equal(20m, Measure(fillups, tanks, StatMetric.MinMpg));
        Assert.Equal(30m, Measure(fillups, tanks, StatMetric.MaxMpg));
    }

    [Fact]
    public void Month_groups_come_in_date_order()
    {
        Fillup[] fillups = [Full, First, Partial];

        IReadOnlyList<StatGroup> groups = FillupStats.Aggregate(fillups, FillupStats.Tanks(fillups), StatMetric.TotalCost, StatGrouping.Month);

        Assert.Equal(
            [new StatGroup("2024-01", 56m, 2), new StatGroup("2024-02", 24m, 1)],
            groups);
    }

    [Fact]
    public void Station_groups_come_largest_first_with_unknown_stations_together()
    {
        Fillup a = Fill(1, "2024-01-01", 1000, 10m, totalCost: 40m, stationId: 7);
        Fillup b = Fill(2, "2024-01-08", 1200, 10m, totalCost: 50m);
        Fillup c = Fill(3, "2024-01-15", 1400, 10m, totalCost: 30m, stationId: 7);

        IReadOnlyList<StatGroup> groups = FillupStats.Aggregate([a, b, c], FillupStats.Tanks([a, b, c]), StatMetric.TotalCost, StatGrouping.Station);

        Assert.Equal(
            [new StatGroup("7", 70m, 2), new StatGroup(FillupStats.UnknownStationKey, 50m, 1)],
            groups);
    }

    [Fact]
    public void No_grouping_gives_one_group()
    {
        Fillup[] fillups = [First, Partial, Full];

        StatGroup group = Assert.Single(FillupStats.Aggregate(fillups, FillupStats.Tanks(fillups), StatMetric.Gallons, StatGrouping.None));

        Assert.Equal(new StatGroup(FillupStats.AllKey, 20m, 3), group);
    }

    private static decimal? Measure(IReadOnlyCollection<Fillup> fillups, IReadOnlyDictionary<long, Tank> tanks, StatMetric metric) =>
        FillupStats.Measure(fillups, tanks, metric);

    private static Fillup Fill(
        long id,
        string date,
        int odometer,
        decimal gallons,
        bool isFull = true,
        int? milesDriven = null,
        decimal? mpg = null,
        decimal totalCost = 8m,
        decimal pricePerGallon = 4m,
        long vehicleId = 1,
        long? stationId = null) =>
        new()
        {
            Currency = "USD",
            Date = DateOnly.Parse(date, CultureInfo.InvariantCulture),
            Gallons = gallons,
            Id = id,
            IsFull = isFull,
            MilesDriven = milesDriven,
            Mpg = mpg,
            Odometer = odometer,
            PricePerGallon = pricePerGallon,
            StationId = stationId,
            TotalCost = totalCost,
            VehicleId = vehicleId,
        };
}
