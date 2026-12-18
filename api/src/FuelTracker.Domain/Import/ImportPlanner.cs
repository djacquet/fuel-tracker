namespace FuelTracker.Domain.Import;

public readonly record struct OdometerReading(DateOnly Date, int Odometer);

public sealed record PlannedIssue(NormalizedRow Row, string Reason);

public sealed record VehiclePlan(
    IReadOnlyList<NormalizedRow> Accepted,
    IReadOnlyList<PlannedIssue> Duplicates,
    IReadOnlyList<PlannedIssue> Rejected);

/// <summary>Decides which of one vehicle's incoming rows to insert, given the fill-ups it already has.</summary>
public static class ImportPlanner
{
    public static VehiclePlan Plan(IReadOnlyCollection<OdometerReading> existing, IReadOnlyList<NormalizedRow> rows)
    {
        HashSet<OdometerReading> existingKeys = [.. existing];
        Dictionary<OdometerReading, NormalizedRow> seen = [];
        List<PlannedIssue> duplicates = [];
        List<NormalizedRow> candidates = [];

        foreach (NormalizedRow row in rows)
        {
            OdometerReading key = new(row.Date, row.Odometer);
            if (existingKeys.Contains(key))
            {
                duplicates.Add(new PlannedIssue(row, "Already imported."));
            }
            else if (seen.TryGetValue(key, out NormalizedRow? first))
            {
                duplicates.Add(new PlannedIssue(row, $"Same date and odometer as row {first.Source.RowNumber}."));
            }
            else
            {
                seen.Add(key, row);
                candidates.Add(row);
            }
        }

        List<PlannedIssue> rejected = FindOutOfOrder(existing, candidates);
        HashSet<NormalizedRow> rejectedRows = [.. rejected.Select(issue => issue.Row)];

        return new VehiclePlan([.. candidates.Where(row => !rejectedRows.Contains(row))], duplicates, rejected);
    }

    /// <summary>
    /// Odometer readings must increase with date. Keeps the largest set of incoming rows that,
    /// together with every existing fill-up, reads in increasing order, and rejects the rest.
    /// That way one mistyped odometer rejects only its own row, not its neighbors too.
    /// Between equally large sets the one spanning the fewest miles wins, because a typo usually
    /// stretches the range; after that, the earliest. outOfOrder in gasbuddyCsv.ts does the same.
    /// </summary>
    private static List<PlannedIssue> FindOutOfOrder(IReadOnlyCollection<OdometerReading> existing, List<NormalizedRow> candidates)
    {
        List<Item> items =
        [
            .. existing.Select(reading => new Item(reading, null)),
            .. candidates.Select(row => new Item(new OdometerReading(row.Date, row.Odometer), row)),
        ];
        items.Sort((a, b) =>
        {
            int byDate = a.Reading.Date.CompareTo(b.Reading.Date);
            if (byDate != 0)
            {
                return byDate;
            }

            int byOdometer = a.Reading.Odometer.CompareTo(b.Reading.Odometer);
            return byOdometer != 0 ? byOdometer : (a.Row is null ? 0 : 1).CompareTo(b.Row is null ? 0 : 1);
        });

        long existingWeight = candidates.Count + 1L;
        int count = items.Count;
        long[] best = new long[count];
        int[] previous = new int[count];
        int[] start = new int[count];
        int end = -1;

        for (int i = 0; i < count; i++)
        {
            long weight = items[i].Row is null ? existingWeight : 1L;
            best[i] = weight;
            previous[i] = -1;
            start[i] = items[i].Reading.Odometer;
            for (int j = 0; j < i; j++)
            {
                long extended = best[j] + weight;
                if (items[j].Reading.Odometer < items[i].Reading.Odometer
                    && (extended > best[i] || (extended == best[i] && start[j] > start[i])))
                {
                    best[i] = extended;
                    previous[i] = j;
                    start[i] = start[j];
                }
            }

            if (end < 0 || best[i] > best[end] || (best[i] == best[end] && Span(i) < Span(end)))
            {
                end = i;
            }
        }

        bool[] kept = new bool[count];
        for (int i = end; i >= 0; i = previous[i])
        {
            kept[i] = true;
        }

        List<PlannedIssue> rejected = [];
        for (int i = 0; i < count; i++)
        {
            if (kept[i] || items[i].Row is not { } row)
            {
                continue;
            }

            OdometerReading? before = null;
            for (int j = i - 1; j >= 0 && before is null; j--)
            {
                before = kept[j] ? items[j].Reading : null;
            }

            OdometerReading? after = null;
            for (int j = i + 1; j < count && after is null; j++)
            {
                after = kept[j] ? items[j].Reading : null;
            }

            rejected.Add(new PlannedIssue(row, OutOfOrderReason(row.Odometer, before, after)));
        }

        return rejected;

        int Span(int i) => items[i].Reading.Odometer - start[i];
    }

    internal static string OutOfOrderReason(int odometer, OdometerReading? before, OdometerReading? after)
    {
        List<string> parts = [];
        if (before is { } b)
        {
            parts.Add($"the fill-up before it ({b.Date:yyyy-MM-dd}) reads {b.Odometer}");
        }

        if (after is { } a)
        {
            parts.Add($"the one after it ({a.Date:yyyy-MM-dd}) reads {a.Odometer}");
        }

        return parts.Count == 0
            ? $"Odometer {odometer} is out of order."
            : $"Odometer {odometer} is out of order: {string.Join(" and ", parts)}.";
    }

    private sealed record Item(OdometerReading Reading, NormalizedRow? Row);
}
