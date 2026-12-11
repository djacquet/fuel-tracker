using System.Globalization;
using FuelTracker.Domain.Import;

namespace FuelTracker.Domain.Tests;

internal static class Rows
{
    public static ImportRow Row(
        int rowNumber = 2,
        string date = "2024-01-01",
        int odometer = 1000,
        string vehicle = "2019 Honda NC750X",
        decimal quantity = 2.5m,
        string unit = "gallons",
        decimal unitPrice = 4m,
        decimal totalCost = 10m,
        string currency = "USD",
        string? fuelEconomy = "70.1",
        bool isFull = true) =>
        new(
            "test.csv",
            rowNumber,
            DateOnly.Parse(date, CultureInfo.InvariantCulture),
            vehicle,
            "Sinclair",
            "https://www.gasbuddy.com/station/87591",
            "1 Main St",
            "Town",
            "UT",
            totalCost,
            currency,
            "UNL88",
            quantity,
            unit,
            unitPrice,
            odometer,
            fuelEconomy,
            "MPG",
            isFull,
            null);

    public static NormalizedRow Normalized(int rowNumber, string date, int odometer) =>
        ImportRowNormalizer.Normalize(Row(rowNumber, date, odometer), new DateOnly(2030, 1, 1)).Row!;
}
