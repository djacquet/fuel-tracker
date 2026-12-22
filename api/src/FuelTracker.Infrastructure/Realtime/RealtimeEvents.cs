namespace FuelTracker.Infrastructure.Realtime;

/// <summary>A user's channels. The path always comes from the caller's user id, never from request input.</summary>
public enum RealtimeChannel
{
    Fillups,
    Imports,
}

/// <summary>An event a signed-in user's open tabs receive. The publisher adds <c>at</c> when it sends it.</summary>
public abstract record RealtimeEvent
{
    public abstract string Type { get; }
}

public enum FillupChangeAction
{
    Created,
    Updated,
    Deleted,
    Imported,

    /// <summary>A station was renamed, designated or merged, which changes how fill-ups show.</summary>
    Stations,
}

/// <summary>Sent on <see cref="RealtimeChannel.Fillups"/> after a write commits.</summary>
public sealed record FillupChanged(FillupChangeAction Action, IReadOnlyList<long> VehicleIds, long? FillupId = null) : RealtimeEvent
{
    public override string Type => "fillup.changed";
}

public enum ImportStage
{
    Received,
    Validated,
    Saved,
    Finished,
    Failed,
}

/// <summary>
/// Sent on <see cref="RealtimeChannel.Imports"/> as an import passes each stage. Each stage fills only its own counts:
/// received the row count, validated the valid and rejected rows, saved the inserted and duplicate rows, and finished
/// every count of the result.
/// </summary>
public sealed record ImportProgress(Guid ImportId, ImportStage Stage) : RealtimeEvent
{
    public override string Type => "import.progress";

    public int? Rows { get; init; }

    public int? Valid { get; init; }

    public int? Rejected { get; init; }

    public int? Inserted { get; init; }

    public int? Duplicates { get; init; }

    public int? VehiclesCreated { get; init; }

    public int? StationsCreated { get; init; }
}
