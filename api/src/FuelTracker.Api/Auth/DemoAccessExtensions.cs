using System.Security.Cryptography;
using Microsoft.AspNetCore.Authorization;

namespace FuelTracker.Api.Auth;

public static class DemoAccessExtensions
{
    /// <summary>Turnstile verification and the demo passes it earns; see docs/adr/0006-demo-pass.md.</summary>
    public static IServiceCollection AddDemoAccess(this IServiceCollection services)
    {
        services.AddOptions<TurnstileOptions>()
            .BindConfiguration(TurnstileOptions.Section)
            .Validate(options => options.SecretKey.Length > 0, "Turnstile:SecretKey is not configured.")
            .ValidateOnStart();

        services.AddOptions<DemoPassOptions>()
            .BindConfiguration(DemoPassOptions.Section)
            .PostConfigure<IHostEnvironment>((options, environment) =>
            {
                if (options.SigningKey.Length == 0 && environment.IsDevelopment())
                {
                    options.SigningKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(DemoPassOptions.MinKeyBytes));
                }
            })
            .Validate(
                options => DemoPassOptions.IsValidKey(options.SigningKey),
                $"DemoPass:SigningKey must be base64 for at least {DemoPassOptions.MinKeyBytes} bytes.")
            .ValidateOnStart();

        services.AddHttpClient<TurnstileVerifier>(client => client.Timeout = TimeSpan.FromSeconds(5));
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<DemoPasses>();
        services.AddSingleton<IAuthorizationHandler, DemoPassHandler>();

        return services;
    }
}
