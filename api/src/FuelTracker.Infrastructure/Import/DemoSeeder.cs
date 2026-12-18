using System.Text.Json;
using System.Text.Json.Serialization;
using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Import;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Logging;

namespace FuelTracker.Infrastructure.Import;

/// <summary>
/// Replaces the demo garage with the anonymized CSVs in a folder, imported through <see cref="ImportService"/>
/// so derived fields come from the same code as user imports. The folder's demo.json sets each vehicle's type,
/// and the nickname and designated flag of the stations it lists.
/// </summary>
public sealed class DemoSeeder(
    FuelTrackerDbContext context,
    ImportService importService,
    ILogger<DemoSeeder> logger,
    UserRepository users)
{
    public const string ManifestFile = "demo.json";

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    public async Task<ImportResult> SeedAsync(string directory, CancellationToken cancellationToken)
    {
        string manifestPath = Path.Combine(directory, ManifestFile);
        await using FileStream manifestStream = File.OpenRead(manifestPath);
        DemoManifest manifest = await JsonSerializer.DeserializeAsync<DemoManifest>(manifestStream, JsonOptions, cancellationToken)
            ?? throw new InvalidOperationException($"{manifestPath} is empty.");

        List<ImportRow> rows = [];
        foreach (string path in Directory.GetFiles(directory, "*.csv").Order(StringComparer.Ordinal))
        {
            using StreamReader reader = new(path);
            rows.AddRange(await GasBuddyCsvReader.ReadAsync(reader, Path.GetFileName(path), cancellationToken));
        }

        await using IDbContextTransaction transaction = await context.Database.BeginTransactionAsync(cancellationToken);
        await users.DeleteDataAsync(User.DemoUserId, cancellationToken);
        ImportResult result = await importService.ImportAsync(
            User.DemoUserId,
            new ImportRequest(rows, [.. manifest.Vehicles.Select(v => new VehicleMapping(v.Name, null, v.Type))]),
            cancellationToken);

        if (result.Rejected.Count > 0 || result.Duplicates.Count > 0)
        {
            foreach (RowIssue issue in result.Rejected.Concat(result.Duplicates))
            {
                logger.LogError("{File} row {Row}: {Reasons}", issue.File, issue.RowNumber, string.Join(" ", issue.Reasons));
            }

            throw new InvalidOperationException("The demo data has rows that did not import; fix them and seed again.");
        }

        await ApplyStationsAsync(manifest.Stations ?? [], cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        logger.LogInformation(
            "Seeded the demo garage: {Inserted} fill-ups, vehicles {Vehicles}, {Stations} stations.",
            result.Inserted,
            string.Join(", ", result.VehiclesCreated),
            result.StationsCreated);
        return result;
    }

    /// <summary>Sets the nickname and designated flag that demo.json gives a station, by GasBuddy station id.</summary>
    private async Task ApplyStationsAsync(IReadOnlyList<DemoStation> manifestStations, CancellationToken cancellationToken)
    {
        if (manifestStations.Count == 0)
        {
            return;
        }

        Dictionary<string, Station> byGasBuddyId = await context.Stations
            .Where(s => s.UserId == User.DemoUserId && s.GasBuddyStationId != null)
            .ToDictionaryAsync(s => s.GasBuddyStationId!, StringComparer.Ordinal, cancellationToken);
        foreach (DemoStation manifestStation in manifestStations)
        {
            if (!byGasBuddyId.TryGetValue(manifestStation.GasBuddyStationId, out Station? station))
            {
                throw new InvalidOperationException(
                    $"{ManifestFile} names station {manifestStation.GasBuddyStationId}, which no demo fill-up uses.");
            }

            station.Nickname = manifestStation.Nickname;
            station.IsDesignated = manifestStation.Designated;
        }

        await context.SaveChangesAsync(cancellationToken);
    }

    private sealed record DemoManifest(IReadOnlyList<DemoVehicle> Vehicles, IReadOnlyList<DemoStation>? Stations);

    private sealed record DemoVehicle(string Name, VehicleType Type);

    private sealed record DemoStation(string GasBuddyStationId, string? Nickname, bool Designated);
}
