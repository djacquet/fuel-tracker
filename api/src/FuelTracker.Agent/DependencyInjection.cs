using Anthropic;
using FuelTracker.Agent.Model;
using FuelTracker.Agent.Tools;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FuelTracker.Agent;

public static class DependencyInjection
{
    public const string ApiKeyKey = "Anthropic:ApiKey";

    /// <summary>
    /// Registers the agent. With no Anthropic:ApiKey the client falls back to ANTHROPIC_API_KEY or an `ant auth login`
    /// profile, which is allowed in development only; elsewhere the agent is off.
    /// </summary>
    public static IServiceCollection AddAgent(this IServiceCollection services, IConfiguration configuration, bool isDevelopment)
    {
        string? apiKey = configuration[ApiKeyKey];
        bool hasKey = !string.IsNullOrWhiteSpace(apiKey);

        services.AddOptions<AgentOptions>()
            .Bind(configuration.GetSection(AgentOptions.Section))
            .PostConfigure(o => o.Enabled = o.Enabled && (hasKey || isDevelopment))
            .Validate(o => o.Effort is "low" or "medium" or "high", "Agent:Effort must be low, medium or high.")
            .ValidateOnStart();

        services.AddSingleton(_ => new Lazy<AnthropicClient>(() => hasKey ? new AnthropicClient { ApiKey = apiKey! } : new AnthropicClient()));
        services.AddSingleton<IModelClient, AnthropicModelClient>();
        services.AddSingleton<AgentGate>();
        services.AddScoped<AgentQuota>();
        services.AddScoped<AgentRunner>();
        services.AddScoped<AgentToolbox>();
        return services;
    }
}
