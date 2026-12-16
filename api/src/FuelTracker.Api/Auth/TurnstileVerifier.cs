using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace FuelTracker.Api.Auth;

public sealed class TurnstileOptions
{
    public const string Section = "Turnstile";

    public string SecretKey { get; set; } = "";
}

public enum TurnstileResult
{
    Passed,
    Failed,

    /// <summary>Cloudflare could not be reached, or it rejected our own configuration.</summary>
    Unavailable,
}

/// <summary>Asks Cloudflare whether a browser's Turnstile token is genuine. Cloudflare accepts each token once, for 5 minutes.</summary>
public sealed class TurnstileVerifier(
    HttpClient httpClient,
    ILogger<TurnstileVerifier> logger,
    IOptions<TurnstileOptions> options)
{
    public const int MaxTokenLength = 2048;

    public static readonly Uri VerifyUrl = new("https://challenges.cloudflare.com/turnstile/v0/siteverify");

    private static readonly string[] NotTheCallersFault =
        ["bad-request", "internal-error", "invalid-input-secret", "missing-input-secret"];

    public async Task<TurnstileResult> VerifyAsync(string token, CancellationToken cancellationToken)
    {
        using FormUrlEncodedContent form = new(new Dictionary<string, string>
        {
            ["response"] = token,
            ["secret"] = options.Value.SecretKey,
        });

        try
        {
            using HttpResponseMessage response = await httpClient.PostAsync(VerifyUrl, form, cancellationToken);
            VerifyResponse? result = await response.Content.ReadFromJsonAsync<VerifyResponse>(cancellationToken);
            if (response.IsSuccessStatusCode && result is { Success: true })
            {
                return TurnstileResult.Passed;
            }

            string[] errors = result?.ErrorCodes ?? [];
            if (errors.Length > 0 && !errors.Intersect(NotTheCallersFault).Any())
            {
                return TurnstileResult.Failed;
            }

            logger.LogError("Turnstile returned {Status}: {Errors}", (int)response.StatusCode, string.Join(", ", errors));
            return TurnstileResult.Unavailable;
        }
        catch (Exception exception) when (
            exception is HttpRequestException or JsonException
            || (exception is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            logger.LogError(exception, "Could not verify a Turnstile token.");
            return TurnstileResult.Unavailable;
        }
    }

    private sealed record VerifyResponse(
        bool Success,
        [property: JsonPropertyName("error-codes")] string[]? ErrorCodes);
}
