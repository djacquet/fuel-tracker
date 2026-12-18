using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Import;
using FuelTracker.Domain.Mpg;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore.Storage;

namespace FuelTracker.Infrastructure.Import;

/// <summary>
/// Validates GasBuddy rows, creates the vehicles and stations they name, inserts the fill-ups
/// that aren't already stored, and recomputes derived fields for each affected vehicle, all in one transaction.
/// </summary>
public sealed class ImportService(
    FuelTrackerDbContext context,
    FillupRepository fillups,
    StationRepository stations,
    TimeProvider timeProvider,
    UserRepository users,
    VehicleRepository vehicles)
{
    public const int MaxRows = 10_000;

    public async Task<ImportResult> ImportAsync(string userId, ImportRequest request, CancellationToken cancellationToken)
    {
        if (request.Rows.Count > MaxRows)
        {
            throw new ArgumentException($"An import holds at most {MaxRows} rows.", nameof(request));
        }

        DateOnly today = DateOnly.FromDateTime(timeProvider.GetUtcNow().UtcDateTime);
        List<RowIssue> rejected = [];
        List<RowIssue> duplicates = [];
        List<NormalizedRow> valid = [];
        foreach (ImportRow row in request.Rows)
        {
            RowNormalization result = ImportRowNormalizer.Normalize(row, today);
            if (result.Row is null)
            {
                rejected.Add(new RowIssue(row.File, row.RowNumber, row.Vehicle, result.Errors));
            }
            else
            {
                valid.Add(result.Row);
            }
        }

        // Joins the caller's transaction when there is one (the demo seeder's).
        await using IDbContextTransaction? transaction = context.Database.CurrentTransaction is null
            ? await context.Database.BeginTransactionAsync(cancellationToken)
            : null;
        await users.EnsureExistsAsync(userId, cancellationToken);

        IReadOnlyList<Vehicle> ownedVehicles = await vehicles.ListAsync(userId, cancellationToken);
        Dictionary<string, VehicleMapping> mappings = request.Vehicles
            .GroupBy(m => m.Name.Trim(), StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Last(), StringComparer.Ordinal);

        Dictionary<long, List<NormalizedRow>> rowsForExisting = [];
        Dictionary<string, List<NormalizedRow>> rowsForNew = new(StringComparer.Ordinal);
        foreach (IGrouping<string, NormalizedRow> group in valid.GroupBy(r => r.VehicleName, StringComparer.Ordinal))
        {
            mappings.TryGetValue(group.Key, out VehicleMapping? mapping);
            Vehicle? existing = mapping?.VehicleId is long vehicleId
                ? ownedVehicles.FirstOrDefault(v => v.Id == vehicleId)
                : ownedVehicles.FirstOrDefault(v => v.Name == group.Key);

            if (mapping?.VehicleId is not null && existing is null)
            {
                rejected.AddRange(group.Select(row => Issue(row, $"Vehicle {mapping.VehicleId} was not found.")));
            }
            else if (existing is not null)
            {
                Rows(rowsForExisting, existing.Id).AddRange(group);
            }
            else
            {
                Rows(rowsForNew, group.Key).AddRange(group);
            }
        }

        IReadOnlyList<Fillup> current = await fillups.ListForUpdateAsync(userId, rowsForExisting.Keys, cancellationToken);
        ILookup<long, Fillup> currentByVehicle = current.ToLookup(f => f.VehicleId);
        StationResolver stationResolver = new(userId, await stations.ListWithMergedAsync(userId, cancellationToken));
        List<string> vehiclesCreated = [];
        int inserted = 0;

        foreach ((long vehicleId, List<NormalizedRow> rows) in rowsForExisting)
        {
            List<Fillup> vehicleFillups = [.. currentByVehicle[vehicleId]];
            foreach (NormalizedRow row in PlanRows(vehicleFillups, rows))
            {
                Fillup fillup = ToFillup(row, stationResolver);
                fillup.VehicleId = vehicleId;
                vehicleFillups.Add(fillup);
                context.Fillups.Add(fillup);
                inserted++;
            }

            MpgCalculator.Recompute(vehicleFillups);
        }

        foreach ((string name, List<NormalizedRow> rows) in rowsForNew)
        {
            List<NormalizedRow> accepted = PlanRows([], rows);
            if (accepted.Count == 0)
            {
                continue;
            }

            mappings.TryGetValue(name, out VehicleMapping? mapping);
            Vehicle vehicle = NewVehicle(userId, name, mapping?.Type ?? VehicleType.Car, accepted);
            context.Vehicles.Add(vehicle);
            vehiclesCreated.Add(name);

            List<Fillup> vehicleFillups = [];
            foreach (NormalizedRow row in accepted)
            {
                Fillup fillup = ToFillup(row, stationResolver);
                fillup.Vehicle = vehicle;
                vehicleFillups.Add(fillup);
                context.Fillups.Add(fillup);
                inserted++;
            }

            MpgCalculator.Recompute(vehicleFillups);
        }

        context.Stations.AddRange(stationResolver.Created);
        await context.SaveChangesAsync(cancellationToken);
        if (transaction is not null)
        {
            await transaction.CommitAsync(cancellationToken);
        }

        return new ImportResult(
            inserted,
            Sorted(duplicates),
            Sorted(rejected),
            vehiclesCreated,
            stationResolver.Created.Count);

        List<NormalizedRow> PlanRows(IEnumerable<Fillup> existing, List<NormalizedRow> rows)
        {
            VehiclePlan plan = ImportPlanner.Plan(
                [.. existing.Select(f => new OdometerReading(f.Date, f.Odometer))],
                rows);
            duplicates.AddRange(plan.Duplicates.Select(issue => Issue(issue.Row, issue.Reason)));
            rejected.AddRange(plan.Rejected.Select(issue => Issue(issue.Row, issue.Reason)));
            return [.. plan.Accepted];
        }
    }

    private static List<NormalizedRow> Rows<TKey>(Dictionary<TKey, List<NormalizedRow>> rowsByKey, TKey key)
        where TKey : notnull
    {
        if (!rowsByKey.TryGetValue(key, out List<NormalizedRow>? rows))
        {
            rows = [];
            rowsByKey.Add(key, rows);
        }

        return rows;
    }

    private static Vehicle NewVehicle(string userId, string name, VehicleType type, List<NormalizedRow> rows)
    {
        VehicleName parsed = GasBuddy.ParseVehicleName(name);
        return new Vehicle
        {
            UserId = userId,
            Name = name,
            Type = type,
            Year = parsed.Year,
            Make = parsed.Make,
            Model = parsed.Model,
            FuelGrade = rows
                .Where(r => r.FuelType is not null)
                .GroupBy(r => r.FuelType)
                .OrderByDescending(g => g.Count())
                .Select(g => g.Key)
                .FirstOrDefault(),
        };
    }

    private static Fillup ToFillup(NormalizedRow row, StationResolver stationResolver)
    {
        Fillup fillup = new()
        {
            Date = row.Date,
            Odometer = row.Odometer,
            Gallons = row.Gallons,
            PricePerGallon = row.PricePerGallon,
            TotalCost = row.TotalCost,
            Currency = row.Currency,
            FuelType = row.FuelType,
            IsFull = row.IsFull,
            GasBuddyMpg = row.GasBuddyMpg,
            Notes = row.Notes,
        };
        stationResolver.Assign(fillup, row.Station);
        return fillup;
    }

    private static RowIssue Issue(NormalizedRow row, string reason) =>
        new(row.Source.File, row.Source.RowNumber, row.VehicleName, [reason]);

    private static List<RowIssue> Sorted(List<RowIssue> issues) =>
        [.. issues.OrderBy(i => i.File, StringComparer.Ordinal).ThenBy(i => i.RowNumber)];
}
