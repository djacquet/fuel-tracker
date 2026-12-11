namespace FuelTracker.Domain.Entities;

public sealed class User
{
    public const string DemoUserId = "demo";

    public required string Id { get; init; }

    public string? DisplayName { get; set; }

    public string Units { get; set; } = "us";

    public bool IsDemo { get; init; }

    public DateTimeOffset CreatedAt { get; init; }
}
