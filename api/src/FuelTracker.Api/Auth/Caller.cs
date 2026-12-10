using System.Diagnostics.CodeAnalysis;
using System.Security.Claims;
using System.Text.Json;

namespace FuelTracker.Api.Auth;

public sealed record Caller(string Uid, bool IsAnonymous)
{
    public static Caller From(ClaimsPrincipal principal) =>
        TryFrom(principal, out Caller? caller)
            ? caller
            : throw new InvalidOperationException("The principal does not hold a Firebase identity.");

    public static bool TryFrom(ClaimsPrincipal? principal, [NotNullWhen(true)] out Caller? caller)
    {
        caller = null;

        string? uid = principal?.FindFirstValue("sub");
        string? provider = GetSignInProvider(principal?.FindFirstValue("firebase"));
        if (string.IsNullOrEmpty(uid) || string.IsNullOrEmpty(provider))
        {
            return false;
        }

        caller = new Caller(uid, provider == "anonymous");
        return true;
    }

    private static string? GetSignInProvider(string? firebaseClaim)
    {
        if (string.IsNullOrEmpty(firebaseClaim))
        {
            return null;
        }

        try
        {
            using JsonDocument document = JsonDocument.Parse(firebaseClaim);
            return document.RootElement.ValueKind == JsonValueKind.Object
                && document.RootElement.TryGetProperty("sign_in_provider", out JsonElement provider)
                && provider.ValueKind == JsonValueKind.String
                    ? provider.GetString()
                    : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
