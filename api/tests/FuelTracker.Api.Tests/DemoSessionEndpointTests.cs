using System.Net;
using System.Net.Http.Json;
using FuelTracker.Api.Auth;
using FuelTracker.Api.Endpoints;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using static FuelTracker.Api.Endpoints.VehicleEndpoints;

namespace FuelTracker.Api.Tests;

[Collection(DatabaseCollection.Name)]
public class DemoSessionEndpointTests(DatabaseFixture database) : IAsyncLifetime
{
    private static readonly object Request = new { turnstileToken = "browser-token" };

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private StubTurnstile Turnstile => database.Factory.Turnstile;

    public ValueTask InitializeAsync()
    {
        Turnstile.Body = StubTurnstile.Passed;
        Turnstile.Exception = null;
        Turnstile.Status = HttpStatusCode.OK;
        return ValueTask.CompletedTask;
    }

    public ValueTask DisposeAsync() => InitializeAsync();

    [Fact]
    public async Task Passing_turnstile_earns_a_pass_that_opens_the_demo_garage()
    {
        HttpClient client = AnonymousWithoutPass(DatabaseFixture.NewUid());
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/vehicles", CancellationToken)).StatusCode);

        DemoPass pass = await DatabaseFixture.ReadAsync<DemoPass>(
            await client.PostAsJsonAsync("/demo-session", Request, CancellationToken));
        client.DefaultRequestHeaders.Add(DemoPasses.HeaderName, pass.Pass);

        Assert.Single(await DatabaseFixture.ReadAsync<VehicleResponse[]>(await client.GetAsync("/vehicles", CancellationToken)));
        Assert.Equal(TurnstileVerifier.VerifyUrl, Turnstile.LastUrl);
        Assert.Equal($"response=browser-token&secret={FuelTrackerApiFactory.TurnstileSecret}", Turnstile.LastForm);
    }

    [Theory]
    [InlineData("/vehicles")]
    [InlineData("/stations")]
    [InlineData("/fillups")]
    public async Task Anonymous_reads_reject_another_callers_pass(string path)
    {
        HttpClient client = AnonymousWithoutPass(DatabaseFixture.NewUid());
        client.DefaultRequestHeaders.Add(
            DemoPasses.HeaderName,
            database.Factory.Services.GetRequiredService<DemoPasses>().Issue(DatabaseFixture.NewUid()).Pass);

        HttpResponseMessage response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Me_needs_no_pass()
    {
        HttpResponseMessage response = await AnonymousWithoutPass(DatabaseFixture.NewUid()).GetAsync("/me", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Demo_sessions_require_a_token()
    {
        HttpResponseMessage response = await database.CreateClient().PostAsJsonAsync("/demo-session", Request, CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [InlineData("invalid-input-response")]
    [InlineData("timeout-or-duplicate")]
    public async Task A_failed_check_returns_400(string error)
    {
        Turnstile.Body = $$"""{ "success": false, "error-codes": ["{{error}}"] }""";

        await AssertPostReturnsAsync(HttpStatusCode.BadRequest, Request);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(TurnstileVerifier.MaxTokenLength + 1)]
    public async Task A_missing_or_oversized_turnstile_token_returns_400(int length) =>
        await AssertPostReturnsAsync(HttpStatusCode.BadRequest, new { turnstileToken = new string('a', length) });

    [Theory]
    [InlineData(HttpStatusCode.OK, """{ "success": false, "error-codes": ["invalid-input-secret"] }""")]
    [InlineData(HttpStatusCode.OK, """{ "success": false, "error-codes": ["internal-error"] }""")]
    [InlineData(HttpStatusCode.InternalServerError, "{}")]
    [InlineData(HttpStatusCode.BadGateway, "<html>")]
    public async Task A_cloudflare_or_configuration_problem_returns_503(HttpStatusCode status, string body)
    {
        Turnstile.Status = status;
        Turnstile.Body = body;

        await AssertPostReturnsAsync(HttpStatusCode.ServiceUnavailable, Request);
    }

    [Fact]
    public async Task An_unreachable_cloudflare_returns_503()
    {
        Turnstile.Exception = new HttpRequestException("No route.");
        await AssertPostReturnsAsync(HttpStatusCode.ServiceUnavailable, Request);

        Turnstile.Exception = new TaskCanceledException("Timed out.");
        await AssertPostReturnsAsync(HttpStatusCode.ServiceUnavailable, Request);
    }

    /// <summary>TestServer can't enforce body size limits (Kestrel does), so check the endpoint carries one.</summary>
    [Fact]
    public void Demo_sessions_limit_the_request_body_size()
    {
        Endpoint endpoint = database.Factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .Single(e => e is RouteEndpoint { RoutePattern.RawText: "/demo-session" });

        Assert.Equal(DemoSessionEndpoints.MaxRequestBytes, endpoint.Metadata.GetMetadata<IRequestSizeLimitMetadata>()?.MaxRequestBodySize);
    }

    private HttpClient AnonymousWithoutPass(string uid) =>
        database.Factory.CreateClient(uid, "anonymous", withDemoPass: false);

    private async Task AssertPostReturnsAsync(HttpStatusCode expected, object request)
    {
        HttpResponseMessage response = await AnonymousWithoutPass(DatabaseFixture.NewUid())
            .PostAsJsonAsync("/demo-session", request, CancellationToken);

        Assert.Equal(expected, response.StatusCode);
    }
}
