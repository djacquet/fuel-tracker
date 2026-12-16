using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;

namespace FuelTracker.Api.Auth;

public sealed class DemoPassOptions
{
    public const string Section = "DemoPass";
    public const int MinKeyBytes = 32;

    /// <summary>Base64, at least <see cref="MinKeyBytes"/> bytes. Development makes up a key per run when this is blank.</summary>
    public string SigningKey { get; set; } = "";

    public static bool IsValidKey(string key)
    {
        byte[] buffer = new byte[key.Length];
        return Convert.TryFromBase64String(key, buffer, out int length) && length >= MinKeyBytes;
    }
}

public sealed record DemoPass(string Pass, DateTimeOffset ExpiresAt);

/// <summary>
/// Issues and checks the signed pass an anonymous caller gets for passing Turnstile.
/// A pass is "expiry.signature", where the signature covers the expiry and the caller's uid, so nothing is stored.
/// </summary>
public sealed class DemoPasses(IOptions<DemoPassOptions> options, TimeProvider timeProvider)
{
    public const string HeaderName = "X-Demo-Pass";

    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(24);

    private readonly byte[] _key = Convert.FromBase64String(options.Value.SigningKey);

    public DemoPass Issue(string uid)
    {
        long expires = timeProvider.GetUtcNow().Add(Lifetime).ToUnixTimeSeconds();
        return new DemoPass(Sign(uid, expires), DateTimeOffset.FromUnixTimeSeconds(expires));
    }

    public bool IsValid(string uid, string? pass)
    {
        if (string.IsNullOrEmpty(pass)
            || !long.TryParse(pass.Split('.')[0], NumberStyles.None, CultureInfo.InvariantCulture, out long expires)
            || expires <= timeProvider.GetUtcNow().ToUnixTimeSeconds())
        {
            return false;
        }

        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(pass),
            Encoding.UTF8.GetBytes(Sign(uid, expires)));
    }

    private string Sign(string uid, long expires)
    {
        string expiry = expires.ToString(CultureInfo.InvariantCulture);
        byte[] signature = HMACSHA256.HashData(_key, Encoding.UTF8.GetBytes($"demo-pass:v1:{expiry}:{uid}"));
        return $"{expiry}.{Convert.ToHexStringLower(signature)}";
    }
}
