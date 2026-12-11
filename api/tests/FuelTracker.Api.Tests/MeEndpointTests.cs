using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.IdentityModel.Tokens;

namespace FuelTracker.Api.Tests;

public class MeEndpointTests(FuelTrackerApiFactory factory) : IClassFixture<FuelTrackerApiFactory>
{
    [Theory]
    [InlineData("anonymous", true)]
    [InlineData("google.com", false)]
    public async Task Me_returns_the_caller(string signInProvider, bool expectedAnonymous)
    {
        HttpResponseMessage response = await GetMeAsync(factory.CreateToken("uid-1", signInProvider));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        MeResponse? me = await response.Content.ReadFromJsonAsync<MeResponse>(TestContext.Current.CancellationToken);
        Assert.Equal(new MeResponse("uid-1", expectedAnonymous), me);
    }

    [Fact]
    public async Task Me_rejects_a_missing_token() =>
        await AssertUnauthorizedAsync(null);

    [Fact]
    public async Task Me_rejects_a_token_from_another_firebase_project() =>
        await AssertUnauthorizedAsync(factory.CreateToken("uid-1", "google.com", projectId: "other-project"));

    [Fact]
    public async Task Me_rejects_an_expired_token() =>
        await AssertUnauthorizedAsync(
            factory.CreateToken("uid-1", "google.com", expires: DateTime.UtcNow.AddHours(-1)));

    [Fact]
    public async Task Me_rejects_a_token_signed_with_another_key()
    {
        using RSA rsa = RSA.Create(2048);
        RsaSecurityKey otherKey = new(rsa) { KeyId = "test-key" };

        await AssertUnauthorizedAsync(factory.CreateToken("uid-1", "google.com", signingKey: otherKey));
    }

    [Fact]
    public async Task Me_rejects_a_token_without_firebase_claims() =>
        await AssertUnauthorizedAsync(factory.CreateToken("uid-1", signInProvider: null));

    [Fact]
    public async Task Me_rejects_the_reserved_demo_uid() =>
        await AssertUnauthorizedAsync(factory.CreateToken("demo", "google.com"));

    private async Task AssertUnauthorizedAsync(string? token)
    {
        HttpResponseMessage response = await GetMeAsync(token);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    private async Task<HttpResponseMessage> GetMeAsync(string? token)
    {
        HttpClient client = factory.CreateClient();
        if (token is not null)
        {
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        return await client.GetAsync("/me", TestContext.Current.CancellationToken);
    }

    private sealed record MeResponse(string Uid, bool IsAnonymous);
}
