using System.Security.Cryptography;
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

    private readonly RsaSecurityKey _signingKey = new(RSA.Create(2048)) { KeyId = "test-key" };

    /// <summary>Set by <see cref="DatabaseFixture"/>; without it the API has no database.</summary>
    public string? ConnectionString { get; init; }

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
        if (ConnectionString is not null)
        {
            builder.UseSetting("ConnectionStrings:FuelTracker", ConnectionString);
        }

        builder.ConfigureTestServices(services =>
            services.Configure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
            {
                OpenIdConnectConfiguration configuration = new() { Issuer = options.Authority };
                configuration.SigningKeys.Add(_signingKey);
                options.Configuration = configuration;
            }));
    }
}
