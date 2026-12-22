using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FuelTracker.Infrastructure.Realtime;

public sealed class AppSyncOptions
{
    public const string Section = "AppSync";

    /// <summary>The Event API's HTTP host. Real-time is off when it is not set.</summary>
    public string? HttpHost { get; set; }

    public string Region { get; set; } = "";

    public string AccessKeyId { get; set; } = "";

    public string SecretAccessKey { get; set; } = "";
}

/// <summary>
/// Publishes to AWS AppSync Events with a SigV4-signed POST to https://{HttpHost}/event, as the IAM user that may
/// only publish. Runs inline, not in the background, because Cloud Run throttles CPU after the response is sent.
/// </summary>
public sealed class AppSyncPublisher(
    HttpClient httpClient,
    ILogger<AppSyncPublisher> logger,
    IOptions<AppSyncOptions> options,
    TimeProvider timeProvider) : IRealtimePublisher
{
    public const string Service = "appsync";

    /// <summary>The HttpClient timeout: how long a write waits for AppSync before it gives up on the event.</summary>
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(2);

    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public async Task PublishAsync(string userId, RealtimeChannel channel, RealtimeEvent realtimeEvent)
    {
        if (RealtimeChannels.PathFor(userId, channel) is not { } path)
        {
            logger.LogWarning("Skipped a {Type} event: user id {UserId} is not a valid channel segment.", realtimeEvent.Type, userId);
            return;
        }

        AppSyncOptions settings = options.Value;
        DateTimeOffset now = timeProvider.GetUtcNow();
        JsonObject payload = JsonSerializer.SerializeToNode(realtimeEvent, realtimeEvent.GetType(), JsonOptions)!.AsObject();
        payload["at"] = now;
        byte[] body = JsonSerializer.SerializeToUtf8Bytes(new PublishRequest(path, [payload.ToJsonString()]), JsonOptions);

        using HttpRequestMessage request = new(HttpMethod.Post, new Uri($"https://{settings.HttpHost}/event"));
        request.Content = new ByteArrayContent(body);
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        AwsSigV4.Sign(request, body, settings.Region, Service, new AwsCredentials(settings.AccessKeyId, settings.SecretAccessKey), now);

        try
        {
            using HttpResponseMessage response = await httpClient.SendAsync(request);
            string text = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode)
            {
                logger.LogError("AppSync refused a {Type} event on {Channel}: {Status} {Body}", realtimeEvent.Type, path, (int)response.StatusCode, text);
                return;
            }

            if (JsonSerializer.Deserialize<PublishResponse>(text, JsonOptions)?.Failed is [{ } failed, ..])
            {
                logger.LogError("AppSync did not publish a {Type} event on {Channel}: {Code} {Message}", realtimeEvent.Type, path, failed.Code, failed.Message);
            }
        }
        catch (Exception exception) when (exception is HttpRequestException or OperationCanceledException or JsonException)
        {
            logger.LogError(exception, "Could not publish a {Type} event on {Channel}.", realtimeEvent.Type, path);
        }
    }

    private sealed record PublishRequest(string Channel, IReadOnlyList<string> Events);

    private sealed record PublishResponse(IReadOnlyList<PublishFailure>? Failed);

    private sealed record PublishFailure(string? Code, string? Message);
}
