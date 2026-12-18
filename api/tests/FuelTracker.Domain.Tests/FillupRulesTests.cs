using FuelTracker.Domain.Fillups;
using FuelTracker.Domain.Import;

namespace FuelTracker.Domain.Tests;

public class FillupRulesTests
{
    private static readonly DateOnly Today = new(2024, 6, 1);

    private static readonly OdometerReading[] History =
    [
        new(new DateOnly(2024, 1, 1), 1000),
        new(new DateOnly(2024, 2, 1), 1200),
        new(new DateOnly(2024, 3, 1), 1400),
    ];

    [Fact]
    public void A_valid_fillup_between_its_neighbors_passes()
    {
        Assert.Empty(FillupRules.Check(Input("2024-02-15", 1300), History, Today));
    }

    [Fact]
    public void A_fillup_after_the_last_or_before_the_first_passes()
    {
        Assert.Empty(FillupRules.Check(Input("2024-04-01", 1600), History, Today));
        Assert.Empty(FillupRules.Check(Input("2023-12-01", 800), History, Today));
        Assert.Empty(FillupRules.Check(Input("2024-01-01", 1500), [], Today));
    }

    [Fact]
    public void A_second_fillup_on_the_same_day_with_a_higher_odometer_passes()
    {
        Assert.Empty(FillupRules.Check(Input("2024-02-01", 1250), History, Today));
    }

    [Fact]
    public void Field_checks_name_their_fields()
    {
        FillupInput input = Input("2024-06-02", 0) with { Gallons = 0m, PricePerGallon = -1m, TotalCost = 0m };

        IReadOnlyList<RuleError> errors = FillupRules.Check(input, History, Today);

        Assert.Equal(
            [
                new RuleError("date", "Date 2024-06-02 is in the future."),
                new RuleError("gallons", "Gallons must be greater than 0."),
                new RuleError("pricePerGallon", "Price per gallon must be greater than 0."),
                new RuleError("totalCost", "Total cost must be greater than 0."),
                new RuleError("odometer", "Odometer must be greater than 0."),
            ],
            errors);
    }

    [Fact]
    public void An_odometer_out_of_order_names_both_neighbors()
    {
        RuleError error = Assert.Single(FillupRules.Check(Input("2024-02-15", 1500), History, Today));

        Assert.Equal(
            new RuleError(
                "odometer",
                "Odometer 1500 is out of order: the fill-up before it (2024-02-01) reads 1200 and the one after it (2024-03-01) reads 1400."),
            error);
    }

    [Fact]
    public void An_odometer_below_the_previous_reading_is_out_of_order()
    {
        RuleError error = Assert.Single(FillupRules.Check(Input("2024-04-01", 1400), History, Today));

        Assert.Equal("Odometer 1400 is out of order: the fill-up before it (2024-03-01) reads 1400.", error.Message);
    }

    [Fact]
    public void The_same_date_and_odometer_as_another_fillup_is_refused()
    {
        RuleError error = Assert.Single(FillupRules.Check(Input("2024-02-01", 1200), History, Today));

        Assert.Equal(new RuleError("odometer", "Another fill-up on 2024-02-01 already reads 1200."), error);
    }

    [Fact]
    public void Normalize_rounds_like_imports_and_blanks_empty_text()
    {
        FillupInput input = Input("2024-02-15", 1300) with
        {
            Gallons = 10.12345m,
            PricePerGallon = 3.455m,
            TotalCost = 34.999m,
            FuelType = "  ",
            Notes = "  road trip ",
        };

        FillupInput normalized = FillupRules.Normalize(input);

        Assert.Equal((10.123m, 3.46m, 35.00m, null, "road trip"), (normalized.Gallons, normalized.PricePerGallon, normalized.TotalCost, normalized.FuelType, normalized.Notes));
    }

    private static FillupInput Input(string date, int odometer) =>
        new(null, DateOnly.Parse(date, System.Globalization.CultureInfo.InvariantCulture), odometer, 10m, 3.50m, 35.00m, "Regular", true, false, null);
}
