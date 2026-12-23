using FuelTracker.Infrastructure.Fillups;
using FuelTracker.Infrastructure.Import;
using FuelTracker.Infrastructure.Realtime;
using FuelTracker.Infrastructure.Repositories;
using FuelTracker.Infrastructure.Stations;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FuelTracker.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddDbContext<FuelTrackerDbContext>(options =>
            options.UseNpgsql(configuration.GetConnectionString("FuelTracker")).UseSnakeCaseNamingConvention());

        services.AddSingleton(TimeProvider.System);
        services.AddScoped<AgentRunRepository>();
        services.AddScoped<DemoSeeder>();
        services.AddScoped<FillupRepository>();
        services.AddScoped<FillupService>();
        services.AddScoped<ImportService>();
        services.AddScoped<StationRepository>();
        services.AddScoped<StationService>();
        services.AddScoped<UserRepository>();
        services.AddScoped<VehicleRepository>();

        IConfigurationSection appSync = configuration.GetSection(AppSyncOptions.Section);
        if (string.IsNullOrWhiteSpace(appSync[nameof(AppSyncOptions.HttpHost)]))
        {
            services.AddSingleton<IRealtimePublisher, NoOpRealtimePublisher>();
        }
        else
        {
            services.AddOptions<AppSyncOptions>()
                .Bind(appSync)
                .Validate(
                    o => !string.IsNullOrWhiteSpace(o.Region) && !string.IsNullOrWhiteSpace(o.AccessKeyId) && !string.IsNullOrWhiteSpace(o.SecretAccessKey),
                    "AppSync:HttpHost is set, so AppSync:Region, AppSync:AccessKeyId and AppSync:SecretAccessKey must be too.")
                .ValidateOnStart();
            services.AddHttpClient<IRealtimePublisher, AppSyncPublisher>(client => client.Timeout = AppSyncPublisher.Timeout);
        }

        return services;
    }
}
