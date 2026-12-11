using FuelTracker.Domain.Import;
using static FuelTracker.Domain.Tests.Rows;

namespace FuelTracker.Domain.Tests;

public class ImportRowNormalizerTests
{
    private static readonly DateOnly Today = new(2025, 6, 1);

    [Fact]
    public void A_valid_row_is_normalized()
    {
        NormalizedRow? row = ImportRowNormalizer.Normalize(Row(), Today).Row;

        Assert.NotNull(row);
        Assert.Equal("2019 Honda NC750X", row.VehicleName);
        Assert.Equal(2.5m, row.Gallons);
        Assert.Equal(4m, row.PricePerGallon);
        Assert.Equal(70.1m, row.GasBuddyMpg);
        Assert.Equal(new StationInfo("87591", "Sinclair", "1 Main St", "Town", "UT"), row.Station);
    }

    [Fact]
    public void Liters_are_converted_to_gallons_and_price_per_gallon()
    {
        NormalizedRow? row = ImportRowNormalizer.Normalize(Row(quantity: 37.854m, unit: "liters", unitPrice: 1.00m, totalCost: 37.85m), Today).Row;

        Assert.NotNull(row);
        Assert.Equal(10.000m, row.Gallons);
        Assert.Equal(3.79m, row.PricePerGallon);
        Assert.Equal(37.85m, row.TotalCost);
    }

    [Fact]
    public void Price_per_gallon_is_rounded_to_cents_and_total_cost_is_kept() =>
        Assert.Equal(4.21m, ImportRowNormalizer.Normalize(Row(unitPrice: 4.209m), Today).Row!.PricePerGallon);

    [Fact]
    public void Missing_previous_fuel_economy_is_null() =>
        Assert.Null(ImportRowNormalizer.Normalize(Row(fuelEconomy: "missingPrevious"), Today).Row!.GasBuddyMpg);

    [Theory]
    [InlineData("CAD", "Currency 'CAD' is not supported; only USD is.")]
    [InlineData("usd", null)]
    public void Only_usd_is_accepted(string currency, string? expectedError)
    {
        RowNormalization result = ImportRowNormalizer.Normalize(Row(currency: currency), Today);

        Assert.Equal(expectedError is null ? [] : [expectedError], result.Errors);
    }

    [Fact]
    public void Every_problem_with_a_row_is_reported()
    {
        RowNormalization result = ImportRowNormalizer.Normalize(
            Row(date: "2025-06-02", odometer: 0, vehicle: " ", quantity: 0m, unit: "kWh", unitPrice: -1m, totalCost: 0m, fuelEconomy: "lots"),
            Today);

        Assert.Null(result.Row);
        Assert.Equal(
            [
                "Vehicle is required.",
                "Date 2025-06-02 is in the future.",
                "Unit 'kWh' is not gallons or liters.",
                "Quantity must be greater than 0.",
                "Unit Price must be greater than 0.",
                "Total Cost must be greater than 0.",
                "Odometer must be greater than 0.",
                "Fuel Economy 'lots' is not a number.",
            ],
            result.Errors);
    }
}
