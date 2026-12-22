using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace FuelTracker.Infrastructure.Realtime;

public sealed record AwsCredentials(string AccessKeyId, string SecretAccessKey);

/// <summary>AWS Signature Version 4, for the few signed requests this API makes. Header-based signing only.</summary>
public static class AwsSigV4
{
    public const string Algorithm = "AWS4-HMAC-SHA256";

    /// <summary>Adds X-Amz-Date and Authorization to a request whose content is <paramref name="body"/>. Signs content-type, host and x-amz-date.</summary>
    public static void Sign(
        HttpRequestMessage request,
        byte[] body,
        string region,
        string service,
        AwsCredentials credentials,
        DateTimeOffset now)
    {
        Uri uri = request.RequestUri ?? throw new ArgumentException("The request has no URI.", nameof(request));
        Dictionary<string, string> headers = new()
        {
            ["host"] = uri.IsDefaultPort ? uri.Host : $"{uri.Host}:{uri.Port}",
            ["x-amz-date"] = AmzDate(now),
        };
        if (request.Content?.Headers.ContentType is { } contentType)
        {
            headers["content-type"] = contentType.ToString();
        }

        string authorization = Authorization(
            request.Method.Method,
            uri.AbsolutePath,
            uri.Query.TrimStart('?'),
            headers,
            Convert.ToHexStringLower(SHA256.HashData(body)),
            region,
            service,
            credentials,
            now);
        request.Headers.Add("X-Amz-Date", headers["x-amz-date"]);
        request.Headers.TryAddWithoutValidation("Authorization", authorization);
    }

    /// <param name="canonicalQuery">The query string, already sorted and URI-encoded.</param>
    /// <param name="headers">Every header to sign, host and x-amz-date included.</param>
    /// <param name="payloadHash">The lowercase hex SHA-256 of the body.</param>
    public static string Authorization(
        string method,
        string canonicalUri,
        string canonicalQuery,
        IReadOnlyDictionary<string, string> headers,
        string payloadHash,
        string region,
        string service,
        AwsCredentials credentials,
        DateTimeOffset now)
    {
        string amzDate = AmzDate(now);
        string date = amzDate[..8];
        KeyValuePair<string, string>[] sorted = [.. headers
            .Select(h => KeyValuePair.Create(h.Key.ToLowerInvariant(), h.Value.Trim()))
            .OrderBy(h => h.Key, StringComparer.Ordinal)];
        string signedHeaders = string.Join(';', sorted.Select(h => h.Key));
        string canonicalRequest = string.Join(
            '\n',
            method,
            canonicalUri,
            canonicalQuery,
            string.Concat(sorted.Select(h => $"{h.Key}:{h.Value}\n")),
            signedHeaders,
            payloadHash);

        string scope = $"{date}/{region}/{service}/aws4_request";
        string stringToSign = string.Join(
            '\n',
            Algorithm,
            amzDate,
            scope,
            Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(canonicalRequest))));

        byte[] key = Hmac(Encoding.UTF8.GetBytes($"AWS4{credentials.SecretAccessKey}"), date);
        key = Hmac(key, region);
        key = Hmac(key, service);
        key = Hmac(key, "aws4_request");
        string signature = Convert.ToHexStringLower(Hmac(key, stringToSign));

        return $"{Algorithm} Credential={credentials.AccessKeyId}/{scope}, SignedHeaders={signedHeaders}, Signature={signature}";
    }

    private static string AmzDate(DateTimeOffset now) =>
        now.UtcDateTime.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);

    private static byte[] Hmac(byte[] key, string data) => HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(data));
}
