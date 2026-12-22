using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using FuelTracker.Infrastructure.Realtime;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FuelTracker.Infrastructure.Tests;

public class AppSyncPublisherTests
{
    private const string Host = "example.appsync-api.us-west-2.amazonaws.com";
    private const string Ok = """{"failed":[],"successful":[{"identifier":"a","index":0}]}""";

    private static readonly DateTimeOffset Now = new(2026, 12, 22, 18, 30, 5, TimeSpan.Zero);
    private static readonly AppSyncOptions Settings = new()
    {
        HttpHost = Host,
        Region = "us-west-2",
        AccessKeyId = "AKIDEXAMPLE",
        SecretAccessKey = "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
    };

    [Fact]
    public async Task Publishes_a_signed_event_to_the_users_channel()
    {
        StubHandler handler = new((_, _) => Task.FromResult(Respond(HttpStatusCode.OK, Ok)));
        ListLogger logger = new();

        await Publisher(handler, logger).PublishAsync("user-1", RealtimeChannel.Fillups, new FillupChanged(FillupChangeAction.Updated, [7], 42));

        SentRequest sent = Assert.Single(handler.Sent);
        Assert.Equal((HttpMethod.Post, new Uri($"https://{Host}/event")), (sent.Method, sent.Uri));
        Assert.Equal("application/json", sent.ContentType);
        Assert.Equal("20261222T183005Z", sent.AmzDate);
        Assert.Equal(
            AwsSigV4.Authorization(
                "POST",
                "/event",
                "",
                new Dictionary<string, string> { ["content-type"] = "application/json", ["host"] = Host, ["x-amz-date"] = "20261222T183005Z" },
                Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(sent.Body))),
                "us-west-2",
                "appsync",
                new AwsCredentials(Settings.AccessKeyId, Settings.SecretAccessKey),
                Now),
            sent.Authorization);
        Assert.StartsWith(
            "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20261222/us-west-2/appsync/aws4_request, SignedHeaders=content-type;host;x-amz-date, Signature=",
            sent.Authorization);

        JsonObject body = JsonNode.Parse(sent.Body)!.AsObject();
        Assert.Equal("/fuel/users/user-1/fillups", (string?)body["channel"]);
        string published = (string)Assert.Single(body["events"]!.AsArray())!;
        AssertJson("""{"type":"fillup.changed","at":"2026-12-22T18:30:05+00:00","action":"updated","vehicleIds":[7],"fillupId":42}""", published);
        Assert.Empty(logger.Entries);
    }

    [Fact]
    public async Task Import_progress_leaves_out_the_counts_its_stage_does_not_fill()
    {
        StubHandler handler = new((_, _) => Task.FromResult(Respond(HttpStatusCode.OK, Ok)));
        Guid importId = Guid.NewGuid();

        await Publisher(handler, new ListLogger()).PublishAsync(
            "user-1",
            RealtimeChannel.Imports,
            new ImportProgress(importId, ImportStage.Validated) { Valid = 12, Rejected = 1 });

        JsonObject body = JsonNode.Parse(Assert.Single(handler.Sent).Body)!.AsObject();
        Assert.Equal("/fuel/users/user-1/imports", (string?)body["channel"]);
        AssertJson(
            $$"""{"type":"import.progress","at":"2026-12-22T18:30:05+00:00","importId":"{{importId}}","stage":"validated","valid":12,"rejected":1}""",
            (string)body["events"]![0]!);
    }

    [Fact]
    public async Task A_slow_publish_times_out_and_is_logged()
    {
        StubHandler handler = new(async (_, cancellationToken) =>
        {
            await Task.Delay(Timeout.Infinite, cancellationToken);
            return Respond(HttpStatusCode.OK, Ok);
        });
        ListLogger logger = new();

        await Publisher(handler, logger, TimeSpan.FromMilliseconds(100)).PublishAsync("user-1", RealtimeChannel.Fillups, Changed());

        Assert.Equal(LogLevel.Error, Assert.Single(logger.Entries).Level);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, """{"errors":[{"errorType":"UnauthorizedException"}]}""")]
    [InlineData(HttpStatusCode.OK, """{"failed":[{"identifier":"a","index":0,"code":"x","message":"y"}],"successful":[]}""")]
    [InlineData(HttpStatusCode.OK, "not json")]
    public async Task A_refused_publish_is_logged(HttpStatusCode status, string response)
    {
        StubHandler handler = new((_, _) => Task.FromResult(Respond(status, response)));
        ListLogger logger = new();

        await Publisher(handler, logger).PublishAsync("user-1", RealtimeChannel.Fillups, Changed());

        Assert.Equal(LogLevel.Error, Assert.Single(logger.Entries).Level);
    }

    [Fact]
    public async Task A_network_failure_is_logged()
    {
        StubHandler handler = new((_, _) => throw new HttpRequestException("No route to host."));
        ListLogger logger = new();

        await Publisher(handler, logger).PublishAsync("user-1", RealtimeChannel.Fillups, Changed());

        Assert.Equal(LogLevel.Error, Assert.Single(logger.Entries).Level);
    }

    [Theory]
    [InlineData("")]
    [InlineData("user/other")]
    [InlineData("user*")]
    [InlineData("a12345678901234567890123456789012345678901234567890")]
    public async Task A_user_id_that_is_not_a_channel_segment_is_skipped(string userId)
    {
        StubHandler handler = new((_, _) => Task.FromResult(Respond(HttpStatusCode.OK, Ok)));
        ListLogger logger = new();

        await Publisher(handler, logger).PublishAsync(userId, RealtimeChannel.Fillups, Changed());

        Assert.Empty(handler.Sent);
        Assert.Equal(LogLevel.Warning, Assert.Single(logger.Entries).Level);
        Assert.Null(RealtimeChannels.PathFor(userId, RealtimeChannel.Fillups));
    }

    [Theory]
    [InlineData("demo")]
    [InlineData("Xa3kQ9mP2vLr8sT1wY6zB4cN0dE5")]
    [InlineData("test-3f2b1c0d9e8f4a7b6c5d4e3f2a1b0c9d")]
    public void A_firebase_uid_is_a_channel_segment(string userId) =>
        Assert.Equal($"/fuel/users/{userId}/imports", RealtimeChannels.PathFor(userId, RealtimeChannel.Imports));

    private static FillupChanged Changed() => new(FillupChangeAction.Created, [1], 1);

    private static AppSyncPublisher Publisher(StubHandler handler, ListLogger logger, TimeSpan? timeout = null) =>
        new(new HttpClient(handler) { Timeout = timeout ?? AppSyncPublisher.Timeout }, logger, Options.Create(Settings), new FixedTime(Now));

    private static HttpResponseMessage Respond(HttpStatusCode status, string body) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    private static void AssertJson(string expected, string actual) =>
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(expected), JsonNode.Parse(actual)), $"Expected {expected}, got {actual}");

    private sealed record SentRequest(HttpMethod Method, Uri? Uri, string? ContentType, string? AmzDate, string? Authorization, string Body);

    private sealed class StubHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> respond) : HttpMessageHandler
    {
        public List<SentRequest> Sent { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Sent.Add(new SentRequest(
                request.Method,
                request.RequestUri,
                request.Content?.Headers.ContentType?.ToString(),
                request.Headers.TryGetValues("X-Amz-Date", out IEnumerable<string>? dates) ? dates.Single() : null,
                request.Headers.TryGetValues("Authorization", out IEnumerable<string>? values) ? values.Single() : null,
                request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken)));
            return await respond(request, cancellationToken);
        }
    }

    private sealed class ListLogger : ILogger<AppSyncPublisher>
    {
        public List<(LogLevel Level, string Message)> Entries { get; } = [];

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Entries.Add((logLevel, formatter(state, exception)));
    }

    private sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}
