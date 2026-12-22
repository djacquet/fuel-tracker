using FuelTracker.Domain.Entities;

namespace FuelTracker.Domain.Import;

/// <summary>One GasBuddy export row, typed but otherwise as exported.</summary>
public sealed record ImportRow(
    string? File,
    int RowNumber,
    DateOnly Date,
    string Vehicle,
    string Location,
    string? StationLink,
    string? Address,
    string? City,
    string? State,
    decimal TotalCost,
    string Currency,
    string? FuelType,
    decimal Quantity,
    string Unit,
    decimal UnitPrice,
    decimal Odometer,
    string? FuelEconomy,
    string? FuelEconomyUnit,
    bool IsFull,
    string? Notes);

/// <summary>
/// How a vehicle name in the rows maps to the garage: an existing vehicle by id,
/// or the type to give a vehicle that is created on first sight.
/// </summary>
public sealed record VehicleMapping(string Name, long? VehicleId, VehicleType? Type);

/// <param name="ImportId">
/// Set by the client, so the tab that started the import can match its progress events before the response arrives.
/// The server makes one when it is missing.
/// </param>
public sealed record ImportRequest(IReadOnlyList<ImportRow> Rows, IReadOnlyList<VehicleMapping> Vehicles, Guid? ImportId = null);

public sealed record RowIssue(string? File, int RowNumber, string Vehicle, IReadOnlyList<string> Reasons);

public sealed record ImportResult(
    int Inserted,
    IReadOnlyList<RowIssue> Duplicates,
    IReadOnlyList<RowIssue> Rejected,
    IReadOnlyList<string> VehiclesCreated,
    int StationsCreated);
