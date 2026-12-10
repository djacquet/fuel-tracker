using System.Net;

namespace FuelTracker.Api.Tests;

public class HealthEndpointTests(FuelTrackerApiFactory factory) : IClassFixture<FuelTrackerApiFactory>
{
    [Fact]
    public async Task Health_is_open_to_everyone()
    {
        HttpResponseMessage response = await factory.CreateClient()
            .GetAsync("/health", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
