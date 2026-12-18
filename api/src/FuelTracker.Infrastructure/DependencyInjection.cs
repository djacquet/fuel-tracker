using FuelTracker.Infrastructure.Fillups;
using FuelTracker.Infrastructure.Import;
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
        services.AddScoped<DemoSeeder>();
        services.AddScoped<FillupRepository>();
        services.AddScoped<FillupService>();
        services.AddScoped<ImportService>();
        services.AddScoped<StationRepository>();
        services.AddScoped<StationService>();
        services.AddScoped<UserRepository>();
        services.AddScoped<VehicleRepository>();

        return services;
    }
}
