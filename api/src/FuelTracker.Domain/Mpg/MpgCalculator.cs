using FuelTracker.Domain.Entities;

namespace FuelTracker.Domain.Mpg;

/// <summary>
/// Derives MPG, miles driven and cost per mile for one vehicle's fill-ups.
/// MPG is computed only between two consecutive full fill-ups; a partial fill-up's
/// gallons roll into the next full one, and <see cref="Fillup.MissedPrevious"/> breaks the chain.
/// </summary>
public static class MpgCalculator
{
    /// <summary>Relative difference from GasBuddy's MPG above which a fill-up is flagged.</summary>
    public const decimal MismatchTolerance = 0.01m;

    public static void Recompute(IEnumerable<Fillup> vehicleFillups)
    {
        Fillup? previous = null;
        Fillup? lastFull = null;
        decimal pendingGallons = 0m;

        foreach (Fillup fillup in vehicleFillups.OrderBy(f => f.Date).ThenBy(f => f.Odometer))
        {
            fillup.Mpg = null;
            fillup.MilesDriven = null;
            fillup.CostPerMile = null;
            fillup.MpgMismatch = false;

            if (fillup.MissedPrevious)
            {
                lastFull = null;
                pendingGallons = 0m;
            }
            else if (previous is not null && fillup.Odometer > previous.Odometer)
            {
                int miles = fillup.Odometer - previous.Odometer;
                fillup.MilesDriven = miles;
                fillup.CostPerMile = Math.Round(fillup.TotalCost / miles, 4, MidpointRounding.AwayFromZero);
            }

            previous = fillup;

            if (!fillup.IsFull)
            {
                if (lastFull is not null)
                {
                    pendingGallons += fillup.Gallons;
                }

                continue;
            }

            if (lastFull is not null && fillup.Odometer > lastFull.Odometer)
            {
                decimal gallons = pendingGallons + fillup.Gallons;
                fillup.Mpg = Math.Round((fillup.Odometer - lastFull.Odometer) / gallons, 2, MidpointRounding.AwayFromZero);
                fillup.MpgMismatch = IsMismatch(fillup.Mpg.Value, fillup.GasBuddyMpg);
            }

            lastFull = fillup;
            pendingGallons = 0m;
        }
    }

    public static bool IsMismatch(decimal mpg, decimal? gasBuddyMpg) =>
        gasBuddyMpg is > 0m && Math.Abs(mpg - gasBuddyMpg.Value) / gasBuddyMpg.Value > MismatchTolerance;
}
