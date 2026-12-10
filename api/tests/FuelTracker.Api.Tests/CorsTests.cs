namespace FuelTracker.Api.Tests;

public class CorsTests(FuelTrackerApiFactory factory) : IClassFixture<FuelTrackerApiFactory>
{
    [Theory]
    [InlineData(FuelTrackerApiFactory.AllowedOrigin, true)]
    [InlineData("https://evil.example", false)]
    public async Task Only_configured_origins_pass_preflight(string origin, bool expectedAllowed)
    {
        using HttpRequestMessage request = new(HttpMethod.Options, "/me");
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Headers", "authorization");
        request.Headers.Add("Access-Control-Request-Method", "GET");

        HttpResponseMessage response = await factory.CreateClient()
            .SendAsync(request, TestContext.Current.CancellationToken);

        Assert.Equal(expectedAllowed, response.Headers.Contains("Access-Control-Allow-Origin"));
    }
}
