using System.Globalization;
using System.Threading.RateLimiting;
using FuelTracker.Api.Auth;

namespace FuelTracker.Api;

public static class RateLimitingExtensions
{
    public const string RequestsPerMinuteKey = "RateLimiting:RequestsPerMinute";

    public const string AgentQuestionsPerMinuteKey = "RateLimiting:AgentQuestionsPerMinute";

    /// <summary>Questions to the agent per uid per minute, on top of the global limit.</summary>
    public const string AgentPolicy = "Agent";

    /// <summary>
    /// Limits each uid's requests per minute. Requests without a valid token are not counted: they only reach /health or a 401.
    /// Counts are held in memory, so each running instance counts separately.
    /// </summary>
    public static IServiceCollection AddPerCallerRateLimit(this IServiceCollection services, IConfiguration configuration)
    {
        int requestsPerMinute = configuration.GetValue<int?>(RequestsPerMinuteKey)
            ?? throw new InvalidOperationException($"{RequestsPerMinuteKey} is not configured.");
        int agentQuestionsPerMinute = configuration.GetValue<int?>(AgentQuestionsPerMinuteKey)
            ?? throw new InvalidOperationException($"{AgentQuestionsPerMinuteKey} is not configured.");

        return services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.OnRejected = (context, _) =>
            {
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out TimeSpan retryAfter))
                {
                    context.HttpContext.Response.Headers.RetryAfter =
                        Math.Ceiling(retryAfter.TotalSeconds).ToString(CultureInfo.InvariantCulture);
                }

                return ValueTask.CompletedTask;
            };
            options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(httpContext =>
                Caller.TryFrom(httpContext.User, out Caller? caller)
                    ? RateLimitPartition.GetFixedWindowLimiter(caller.Uid, _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = requestsPerMinute,
                        Window = TimeSpan.FromMinutes(1),
                    })
                    : RateLimitPartition.GetNoLimiter(""));
            options.AddPolicy(AgentPolicy, httpContext =>
                Caller.TryFrom(httpContext.User, out Caller? caller)
                    ? RateLimitPartition.GetFixedWindowLimiter(caller.Uid, _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = agentQuestionsPerMinute,
                        Window = TimeSpan.FromMinutes(1),
                    })
                    : RateLimitPartition.GetNoLimiter(""));
        });
    }
}
