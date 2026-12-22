using FuelTracker.Infrastructure;
using FuelTracker.Infrastructure.Realtime;
using FuelTracker.Infrastructure.Tests;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Testcontainers.PostgreSql;

[assembly: AssemblyFixture(typeof(PostgresFixture))]

namespace FuelTracker.Infrastructure.Tests;

/// <summary>One real Postgres for the test assembly, migrated once. Tests isolate themselves by user id.</summary>
public sealed class PostgresFixture : IAsyncLifetime
{
    private readonly PostgreSqlContainer _container = new PostgreSqlBuilder("postgres:17").Build();
    private ServiceProvider? _services;

    public PostgresFixture() => Realtime = new RecordingPublisher(CountFillupsAsync);

    /// <summary>Every event the services published, in order.</summary>
    public RecordingPublisher Realtime { get; }

    public async ValueTask InitializeAsync()
    {
        await _container.StartAsync();

        IConfiguration configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:FuelTracker"] = _container.GetConnectionString(),
            })
            .Build();
        _services = new ServiceCollection()
            .AddLogging()
            .AddInfrastructure(configuration)
            .AddSingleton<IRealtimePublisher>(Realtime)
            .BuildServiceProvider(new ServiceProviderOptions { ValidateOnBuild = true, ValidateScopes = true });

        await using AsyncServiceScope scope = _services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<FuelTrackerDbContext>().Database.MigrateAsync();
    }

    /// <summary>A fresh scope, so each step gets its own DbContext as it would per request.</summary>
    public AsyncServiceScope CreateScope() =>
        (_services ?? throw new InvalidOperationException("The fixture is not initialized.")).CreateAsyncScope();

    private async Task<int> CountFillupsAsync(string userId)
    {
        await using AsyncServiceScope scope = CreateScope();
        return await scope.ServiceProvider.GetRequiredService<FuelTrackerDbContext>().Fillups
            .CountAsync(f => f.Vehicle!.UserId == userId);
    }

    public async ValueTask DisposeAsync()
    {
        if (_services is not null)
        {
            await _services.DisposeAsync();
        }

        await _container.DisposeAsync();
    }
}
