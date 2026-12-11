using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Mpg;

namespace FuelTracker.Domain.Tests;

public class MpgCalculatorTests
{
    [Fact]
    public void The_first_fillup_has_no_mpg_or_miles()
    {
        Fillup first = Fill("2024-01-01", 1000, 10m);

        MpgCalculator.Recompute([first]);

        Assert.Null(first.Mpg);
        Assert.Null(first.MilesDriven);
        Assert.Null(first.CostPerMile);
    }

    [Fact]
    public void Mpg_is_miles_between_two_full_fillups_over_the_second_ones_gallons()
    {
        Fillup first = Fill("2024-01-01", 1000, 10m);
        Fillup second = Fill("2024-01-08", 1300, 10m, totalCost: 30m);

        MpgCalculator.Recompute([second, first]);

        Assert.Equal(30.00m, second.Mpg);
        Assert.Equal(300, second.MilesDriven);
        Assert.Equal(0.1m, second.CostPerMile);
    }

    [Fact]
    public void A_partial_fillup_rolls_its_gallons_into_the_next_full_one()
    {
        Fillup first = Fill("2024-01-01", 1000, 10m);
        Fillup partial = Fill("2024-01-04", 1150, 4m, isFull: false);
        Fillup full = Fill("2024-01-08", 1300, 6m);

        MpgCalculator.Recompute([first, partial, full]);

        Assert.Null(partial.Mpg);
        Assert.Equal(150, partial.MilesDriven);
        Assert.Equal(30.00m, full.Mpg);
        Assert.Equal(150, full.MilesDriven);
    }

    [Fact]
    public void A_missed_previous_fillup_breaks_the_chain()
    {
        Fillup first = Fill("2024-01-01", 1000, 10m);
        Fillup missed = Fill("2024-02-01", 2000, 10m);
        missed.MissedPrevious = true;
        Fillup next = Fill("2024-02-08", 2300, 10m);

        MpgCalculator.Recompute([first, missed, next]);

        Assert.Null(missed.Mpg);
        Assert.Null(missed.MilesDriven);
        Assert.Equal(30.00m, next.Mpg);
    }

    [Fact]
    public void A_partial_before_any_full_fillup_is_not_counted()
    {
        Fillup partial = Fill("2024-01-01", 1000, 4m, isFull: false);
        Fillup first = Fill("2024-01-04", 1100, 3m);
        Fillup second = Fill("2024-01-08", 1400, 10m);

        MpgCalculator.Recompute([partial, first, second]);

        Assert.Null(first.Mpg);
        Assert.Equal(30.00m, second.Mpg);
    }

    [Theory]
    [InlineData(30.2, false)]
    [InlineData(29.8, false)]
    [InlineData(31.0, true)]
    [InlineData(null, false)]
    public void Mpg_that_disagrees_with_gasbuddy_by_more_than_1_percent_is_flagged(double? gasBuddyMpg, bool expected)
    {
        Fillup first = Fill("2024-01-01", 1000, 10m);
        Fillup second = Fill("2024-01-08", 1300, 10m);
        second.GasBuddyMpg = (decimal?)gasBuddyMpg;

        MpgCalculator.Recompute([first, second]);

        Assert.Equal(expected, second.MpgMismatch);
    }

    [Fact]
    public void Recompute_clears_values_from_an_earlier_run()
    {
        Fillup only = Fill("2024-01-01", 1000, 10m);
        only.Mpg = 50m;
        only.MilesDriven = 10;
        only.CostPerMile = 1m;
        only.MpgMismatch = true;

        MpgCalculator.Recompute([only]);

        Assert.Null(only.Mpg);
        Assert.Null(only.MilesDriven);
        Assert.Null(only.CostPerMile);
        Assert.False(only.MpgMismatch);
    }

    private static Fillup Fill(string date, int odometer, decimal gallons, bool isFull = true, decimal totalCost = 40m) =>
        new()
        {
            Currency = "USD",
            Date = DateOnly.Parse(date, System.Globalization.CultureInfo.InvariantCulture),
            Gallons = gallons,
            IsFull = isFull,
            Odometer = odometer,
            PricePerGallon = 4m,
            TotalCost = totalCost,
        };
}
