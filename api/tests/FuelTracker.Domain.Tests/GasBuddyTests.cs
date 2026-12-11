using FuelTracker.Domain.Import;

namespace FuelTracker.Domain.Tests;

public class GasBuddyTests
{
    [Theory]
    [InlineData("https://www.gasbuddy.com/station/87591", "87591")]
    [InlineData("https://www.gasbuddy.com/station/87591/", "87591")]
    [InlineData("https://www.gasbuddy.com/somewhere-else", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Station_id_is_the_number_at_the_end_of_the_link(string? link, string? expected) =>
        Assert.Equal(expected, GasBuddy.ParseStationId(link));

    [Fact]
    public void Vehicle_name_is_split_into_year_make_and_model() =>
        Assert.Equal(new VehicleName(2019, "Honda", "NC750X"), GasBuddy.ParseVehicleName("2019 Honda NC750X"));

    [Fact]
    public void Vehicle_name_with_a_multi_word_model_keeps_the_rest_as_the_model() =>
        Assert.Equal(new VehicleName(2021, "Toyota", "Grand Highlander"), GasBuddy.ParseVehicleName("2021 Toyota Grand Highlander"));

    [Fact]
    public void Vehicle_name_without_a_year_is_left_unparsed() =>
        Assert.Equal(new VehicleName(null, null, null), GasBuddy.ParseVehicleName("My truck"));

    [Theory]
    [InlineData("gallons", false)]
    [InlineData("Liters", true)]
    [InlineData("litres", true)]
    public void Unit_is_gallons_or_liters(string unit, bool expectedLiters)
    {
        Assert.True(GasBuddy.TryParseUnit(unit, out bool isLiters));
        Assert.Equal(expectedLiters, isLiters);
    }

    [Fact]
    public void Unknown_unit_is_rejected() =>
        Assert.False(GasBuddy.TryParseUnit("kWh", out _));

    [Theory]
    [InlineData("72.6", "MPG", 72.6)]
    [InlineData("missingPrevious", "", null)]
    [InlineData("", "", null)]
    [InlineData("10", "L/100km", 23.52)]
    [InlineData("5", "furlongs", null)]
    public void Fuel_economy_is_read_as_us_mpg(string value, string unit, double? expected)
    {
        Assert.True(GasBuddy.TryParseFuelEconomy(value, unit, out decimal? mpg));
        Assert.Equal((decimal?)expected, mpg);
    }

    [Fact]
    public void Fuel_economy_that_is_not_a_number_fails() =>
        Assert.False(GasBuddy.TryParseFuelEconomy("lots", "MPG", out _));
}
