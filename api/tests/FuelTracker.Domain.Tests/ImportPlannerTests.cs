using FuelTracker.Domain.Import;
using static FuelTracker.Domain.Tests.Rows;

namespace FuelTracker.Domain.Tests;

public class ImportPlannerTests
{
    [Fact]
    public void Rows_in_any_order_are_accepted_when_odometer_increases_with_date()
    {
        VehiclePlan plan = ImportPlanner.Plan(
            [],
            [Normalized(2, "2024-03-01", 1300), Normalized(3, "2024-01-01", 1000), Normalized(4, "2024-02-01", 1150)]);

        Assert.Equal([2, 3, 4], plan.Accepted.Select(r => r.Source.RowNumber));
        Assert.Empty(plan.Duplicates);
        Assert.Empty(plan.Rejected);
    }

    [Fact]
    public void A_row_already_stored_is_a_duplicate()
    {
        VehiclePlan plan = ImportPlanner.Plan(
            [new OdometerReading(new DateOnly(2024, 1, 1), 1000)],
            [Normalized(2, "2024-01-01", 1000), Normalized(3, "2024-02-01", 1150)]);

        Assert.Equal([3], plan.Accepted.Select(r => r.Source.RowNumber));
        PlannedIssue duplicate = Assert.Single(plan.Duplicates);
        Assert.Equal((2, "Already imported."), (duplicate.Row.Source.RowNumber, duplicate.Reason));
    }

    [Fact]
    public void A_row_repeated_in_the_import_is_a_duplicate_of_the_first()
    {
        VehiclePlan plan = ImportPlanner.Plan([], [Normalized(2, "2024-01-01", 1000), Normalized(7, "2024-01-01", 1000)]);

        Assert.Equal([2], plan.Accepted.Select(r => r.Source.RowNumber));
        PlannedIssue duplicate = Assert.Single(plan.Duplicates);
        Assert.Equal((7, "Same date and odometer as row 2."), (duplicate.Row.Source.RowNumber, duplicate.Reason));
    }

    [Fact]
    public void A_mistyped_odometer_rejects_only_its_own_row()
    {
        VehiclePlan plan = ImportPlanner.Plan(
            [],
            [
                Normalized(2, "2024-01-01", 12000),
                Normalized(3, "2024-01-08", 123455),
                Normalized(4, "2024-01-15", 12500),
                Normalized(5, "2024-01-22", 12800),
            ]);

        Assert.Equal([2, 4, 5], plan.Accepted.Select(r => r.Source.RowNumber));
        PlannedIssue rejected = Assert.Single(plan.Rejected);
        Assert.Equal(3, rejected.Row.Source.RowNumber);
        Assert.Equal(
            "Odometer 123455 is out of order: the fill-up before it (2024-01-01) reads 12000 and the one after it (2024-01-15) reads 12500.",
            rejected.Reason);
    }

    [Theory]
    [InlineData(new[] { 1000, 1100, 9999, 1300 }, 9999)]
    [InlineData(new[] { 1000, 500, 1100 }, 500)]
    [InlineData(new[] { 1000, 1200, 1100, 1300 }, 1100)]
    [InlineData(new[] { 1100, 1000 }, 1000)]
    public void Equally_long_runs_keep_the_smallest_odometer_range_then_the_earliest(int[] odometers, int expected)
    {
        VehiclePlan plan = ImportPlanner.Plan(
            [],
            [.. odometers.Select((odometer, index) => Normalized(index + 2, $"2024-01-{index + 1:00}", odometer))]);

        Assert.Equal([expected], plan.Rejected.Select(r => r.Row.Odometer));
    }

    [Fact]
    public void A_mistyped_odometer_before_the_newest_row_is_rejected_when_fillups_are_stored()
    {
        VehiclePlan plan = ImportPlanner.Plan(
            [new OdometerReading(new DateOnly(2024, 1, 1), 1000)],
            [Normalized(2, "2024-02-01", 1100), Normalized(3, "2024-03-01", 9999), Normalized(4, "2024-04-01", 1300)]);

        Assert.Equal([2, 4], plan.Accepted.Select(r => r.Source.RowNumber));
        Assert.Equal([3], plan.Rejected.Select(r => r.Row.Source.RowNumber));
    }

    [Fact]
    public void A_row_that_conflicts_with_stored_fillups_is_rejected_and_the_stored_ones_win()
    {
        VehiclePlan plan = ImportPlanner.Plan(
            [new OdometerReading(new DateOnly(2024, 1, 1), 1000), new OdometerReading(new DateOnly(2024, 3, 1), 1300)],
            [Normalized(2, "2024-02-01", 1400), Normalized(3, "2024-04-01", 1500)]);

        Assert.Equal([3], plan.Accepted.Select(r => r.Source.RowNumber));
        Assert.Equal([2], plan.Rejected.Select(r => r.Row.Source.RowNumber));
    }

    [Fact]
    public void The_same_odometer_on_two_dates_rejects_the_later_row()
    {
        VehiclePlan plan = ImportPlanner.Plan(
            [new OdometerReading(new DateOnly(2024, 1, 1), 1000)],
            [Normalized(2, "2024-02-01", 1000)]);

        Assert.Empty(plan.Accepted);
        Assert.Equal([2], plan.Rejected.Select(r => r.Row.Source.RowNumber));
    }
}
