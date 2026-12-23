using System.Net.Http.Headers;
using System.Security.Cryptography;
using FuelTracker.Agent.Model;
using FuelTracker.Api.Auth;
using FuelTracker.Infrastructure.Realtime;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

namespace FuelTracker.Api.Tests;

public sealed class FuelTrackerApiFactory : WebApplicationFactory<Program>
{
    public const string AllowedOrigin = "https://app.example";
    public const string ProjectId = "test-project";
    public const string TurnstileSecret = "test-secret";

    private readonly RsaSecurityKey _signingKey = new(RSA.Create(2048)) { KeyId = "test-key" };

    /// <summary>Set by <see cref="DatabaseFixture"/>; without it the API has no database.</summary>
    public string? ConnectionString { get; init; }

    /// <summary>Overrides the configured limit when set.</summary>
    public int? RequestsPerMinute { get; init; }

    public StubTurnstile Turnstile { get; } = new();

    public RecordingPublisher Realtime { get; } = new();

    public ScriptedModelClient Model { get; } = new();

    /// <summary>Extra configuration, e.g. agent limits.</summary>
    public Dictionary<string, string> Settings { get; init; } = [];

    /// <summary>A client for the caller. Anonymous callers get a valid demo pass unless <paramref name="withDemoPass"/> is false.</summary>
    public HttpClient CreateClient(string uid, string signInProvider, bool withDemoPass = true)
    {
        HttpClient client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", CreateToken(uid, signInProvider));
        if (signInProvider == "anonymous" && withDemoPass)
        {
            client.DefaultRequestHeaders.Add(
                DemoPasses.HeaderName,
                Services.GetRequiredService<DemoPasses>().Issue(uid).Pass);
        }

        return client;
    }

    public string CreateToken(
        string uid,
        string? signInProvider,
        string projectId = ProjectId,
        DateTime? expires = null,
        SecurityKey? signingKey = null)
    {
        Dictionary<string, object> claims = new() { ["sub"] = uid };
        if (signInProvider is not null)
        {
            claims["firebase"] = new Dictionary<string, object> { ["sign_in_provider"] = signInProvider };
        }

        DateTime expiresAt = expires ?? DateTime.UtcNow.AddHours(1);
        return new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Audience = projectId,
            Claims = claims,
            Expires = expiresAt,
            IssuedAt = expiresAt.AddHours(-1),
            Issuer = $"https://securetoken.google.com/{projectId}",
            NotBefore = expiresAt.AddHours(-1),
            SigningCredentials = new SigningCredentials(signingKey ?? _signingKey, SecurityAlgorithms.RsaSha256),
        });
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("Cors:AllowedOrigins:0", AllowedOrigin);
        builder.UseSetting("Firebase:ProjectId", ProjectId);
        builder.UseSetting("Turnstile:SecretKey", TurnstileSecret);
        if (RequestsPerMinute is not null)
        {
            builder.UseSetting(RateLimitingExtensions.RequestsPerMinuteKey, $"{RequestsPerMinute}");
        }

        if (ConnectionString is not null)
        {
            builder.UseSetting("ConnectionStrings:FuelTracker", ConnectionString);
        }

        foreach ((string key, string value) in Settings)
        {
            builder.UseSetting(key, value);
        }

        builder.ConfigureTestServices(services =>
        {
            services.AddHttpClient<TurnstileVerifier>().ConfigurePrimaryHttpMessageHandler(() => Turnstile);
            services.AddSingleton<IRealtimePublisher>(Realtime);
            services.AddSingleton<IModelClient>(Model);
            services.Configure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
            {
                OpenIdConnectConfiguration configuration = new() { Issuer = options.Authority };
                configuration.SigningKeys.Add(_signingKey);
                options.Configuration = configuration;
            });
        });
    }
}
