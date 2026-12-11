using FuelTracker.Domain.Entities;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.IdentityModel.Tokens;

namespace FuelTracker.Api.Auth;

public static class FirebaseAuthExtensions
{
    /// <summary>Signed-in, non-anonymous callers only. Anonymous callers get 403.</summary>
    public const string WritePolicy = "Write";

    public static IServiceCollection AddFirebaseAuth(this IServiceCollection services, IConfiguration configuration)
    {
        string projectId = configuration["Firebase:ProjectId"]
            ?? throw new InvalidOperationException("Firebase:ProjectId is not configured.");
        string issuer = $"https://securetoken.google.com/{projectId}";

        services
            .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.Authority = issuer;
                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidAlgorithms = [SecurityAlgorithms.RsaSha256],
                    ValidAudience = projectId,
                    ValidIssuer = issuer,
                };
                options.Events = new JwtBearerEvents
                {
                    OnTokenValidated = context =>
                    {
                        if (!Caller.TryFrom(context.Principal, out Caller? caller))
                        {
                            context.Fail("The token is missing Firebase claims.");
                        }
                        else if (caller.Uid == User.DemoUserId)
                        {
                            context.Fail("The demo user id is reserved.");
                        }

                        return Task.CompletedTask;
                    },
                };
            });

        services.AddAuthorizationBuilder()
            .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build())
            .AddPolicy(WritePolicy, policy => policy
                .RequireAuthenticatedUser()
                .RequireAssertion(context => Caller.TryFrom(context.User, out Caller? caller) && !caller.IsAnonymous));

        services.AddHttpContextAccessor();
        services.AddScoped<CallerContext>();

        return services;
    }
}
