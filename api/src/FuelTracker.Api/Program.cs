using System.Text.Json;
using System.Text.Json.Serialization;
using FuelTracker.Agent;
using FuelTracker.Api;
using FuelTracker.Api.Auth;
using FuelTracker.Api.Endpoints;
using FuelTracker.Infrastructure;
using FuelTracker.Infrastructure.Import;
using Microsoft.EntityFrameworkCore;

WebApplicationBuilder builder = WebApplication.CreateBuilder(args);

string[] allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];

builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy => policy.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod()));
builder.Services.AddFirebaseAuth(builder.Configuration);
builder.Services.AddDemoAccess();
builder.Services.AddPerCallerRateLimit(builder.Configuration);
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddAgent(builder.Configuration, builder.Environment.IsDevelopment());
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false));
    options.SerializerOptions.RespectNullableAnnotations = true;
    options.SerializerOptions.RespectRequiredConstructorParameters = true;
});

WebApplication app = builder.Build();

if (args is ["migrate"])
{
    await using AsyncServiceScope scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<FuelTrackerDbContext>().Database.MigrateAsync();
    return;
}

if (args is ["seed-demo", ..])
{
    await using AsyncServiceScope scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<DemoSeeder>().SeedAsync(FindDemoDirectory(args), CancellationToken.None);
    return;
}

app.UseCors();
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

app.MapHealthEndpoints();
app.MapMeEndpoints();
app.MapDemoSessionEndpoints();
app.MapVehicleEndpoints();
app.MapStationEndpoints();
app.MapFillupEndpoints();
app.MapImportEndpoints();
app.MapAgentEndpoints();

app.Run();

static string FindDemoDirectory(string[] args)
{
    if (args.Length > 1)
    {
        return Path.GetFullPath(args[1]);
    }

    for (DirectoryInfo? directory = new(Directory.GetCurrentDirectory()); directory is not null; directory = directory.Parent)
    {
        string candidate = Path.Combine(directory.FullName, "db", "demo");
        if (Directory.Exists(candidate))
        {
            return candidate;
        }
    }

    throw new DirectoryNotFoundException("Could not find db/demo; pass its path after seed-demo.");
}
