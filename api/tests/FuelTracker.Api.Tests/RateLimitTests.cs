using System.Net;

namespace FuelTracker.Api.Tests;

public class RateLimitTests
{
    [Fact]
    public async Task Each_caller_has_their_own_limit()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        await using FuelTrackerApiFactory factory = new() { RequestsPerMinute = 2 };
        HttpClient busy = factory.CreateClient("uid-busy", "anonymous");
        busy.DefaultRequestHeaders.Add("Origin", FuelTrackerApiFactory.AllowedOrigin);

        Assert.Equal(HttpStatusCode.OK, (await busy.GetAsync("/me", cancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await busy.GetAsync("/me", cancellationToken)).StatusCode);
        HttpResponseMessage limited = await busy.GetAsync("/me", cancellationToken);

        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.InRange(limited.Headers.RetryAfter?.Delta ?? TimeSpan.Zero, TimeSpan.FromSeconds(1), TimeSpan.FromMinutes(1));
        Assert.True(limited.Headers.Contains("Access-Control-Allow-Origin"));

        HttpResponseMessage other = await factory.CreateClient("uid-other", "anonymous").GetAsync("/me", cancellationToken);
        Assert.Equal(HttpStatusCode.OK, other.StatusCode);
    }

    [Fact]
    public async Task Health_is_not_limited()
    {
        await using FuelTrackerApiFactory factory = new() { RequestsPerMinute = 1 };
        HttpClient client = factory.CreateClient();

        for (int i = 0; i < 3; i++)
        {
            HttpResponseMessage response = await client.GetAsync("/health", TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }
    }
}
