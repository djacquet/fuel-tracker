using System.Text.Json;
using System.Text.Json.Serialization;
using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Import;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Logging;

namespace FuelTracker.Infrastructure.Import;

/// <summary>
/// Replaces the demo garage with the anonymized CSVs in a folder, imported through <see cref="ImportService"/>
/// so derived fields come from the same code as user imports. The folder's demo.json sets each vehicle's type.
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

        await transaction.CommitAsync(cancellationToken);
        logger.LogInformation(
            "Seeded the demo garage: {Inserted} fill-ups, vehicles {Vehicles}, {Stations} stations.",
            result.Inserted,
            string.Join(", ", result.VehiclesCreated),
            result.StationsCreated);
        return result;
    }

    private sealed record DemoManifest(IReadOnlyList<DemoVehicle> Vehicles);

    private sealed record DemoVehicle(string Name, VehicleType Type);
}
