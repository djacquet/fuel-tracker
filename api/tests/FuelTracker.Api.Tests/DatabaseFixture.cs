using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Import;
using FuelTracker.Infrastructure;
using FuelTracker.Infrastructure.Import;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Testcontainers.PostgreSql;

namespace FuelTracker.Api.Tests;

[CollectionDefinition(Name)]
public sealed class DatabaseCollection : ICollectionFixture<DatabaseFixture>
{
    public const string Name = "Database";
}

/// <summary>The API over a real, migrated Postgres, with the sample motorcycle in the demo garage. Tests isolate themselves by uid.</summary>
public sealed class DatabaseFixture : IAsyncLifetime
{
    public const string Motorcycle = "2019 Honda NC750X";
    public const int SampleRowCount = 13;

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    private readonly PostgreSqlContainer _container = new PostgreSqlBuilder("postgres:17").Build();
    private FuelTrackerApiFactory? _factory;

    public FuelTrackerApiFactory Factory => _factory ?? throw new InvalidOperationException("The fixture is not initialized.");

    public string ConnectionString => _container.GetConnectionString();

    public IReadOnlyList<ImportRow> SampleRows { get; private set; } = [];

    public static string NewUid() => $"test-{Guid.NewGuid():N}";

    public static ImportRequest SampleRequest(IReadOnlyList<ImportRow> rows) =>
        new(rows, [new VehicleMapping(Motorcycle, null, VehicleType.Motorcycle)]);

    public async ValueTask InitializeAsync()
    {
        await _container.StartAsync();
        _factory = new FuelTrackerApiFactory { ConnectionString = ConnectionString };

        using (StreamReader reader = new(Path.Combine(AppContext.BaseDirectory, "Samples", "mileage-import.csv")))
        {
            SampleRows = await GasBuddyCsvReader.ReadAsync(reader, "mileage-import.csv", CancellationToken.None);
        }

        await using AsyncServiceScope scope = _factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<FuelTrackerDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<ImportService>()
            .ImportAsync(User.DemoUserId, SampleRequest(SampleRows), CancellationToken.None);
    }

    /// <summary>A client for an anonymous caller (<paramref name="signInProvider"/> "anonymous"), a signed-in one, or none.</summary>
    public HttpClient CreateClient(string? uid = null, string signInProvider = "google.com")
    {
        HttpClient client = Factory.CreateClient();
        if (uid is not null)
        {
            client.DefaultRequestHeaders.Authorization =
                new AuthenticationHeaderValue("Bearer", Factory.CreateToken(uid, signInProvider));
        }

        return client;
    }

    public static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<T>(Json, TestContext.Current.CancellationToken)
            ?? throw new InvalidOperationException("The response body was null.");
    }

    public async ValueTask DisposeAsync()
    {
        if (_factory is not null)
        {
            await _factory.DisposeAsync();
        }

        await _container.DisposeAsync();
    }
}
