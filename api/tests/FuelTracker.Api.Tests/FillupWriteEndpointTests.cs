using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using static FuelTracker.Api.Endpoints.FillupEndpoints;

namespace FuelTracker.Api.Tests;

[Collection(DatabaseCollection.Name)]
public class FillupWriteEndpointTests(DatabaseFixture database)
{
    [Fact]
    public async Task The_demo_garage_is_read_only()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        HttpClient client = database.CreateClient(DatabaseFixture.NewUid(), "anonymous");
        FillupResponse[] demo = await DatabaseFixture.ReadAsync<FillupResponse[]>(await client.GetAsync("/fillups", cancellationToken));
        FillupResponse last = demo[^1];

        HttpResponseMessage create = await client.PostAsJsonAsync("/fillups", Create(last), DatabaseFixture.Json, cancellationToken);
        HttpResponseMessage update = await client.PutAsJsonAsync($"/fillups/{last.Id}", Update(last), DatabaseFixture.Json, cancellationToken);
        HttpResponseMessage delete = await client.DeleteAsync($"/fillups/{last.Id}", cancellationToken);

        Assert.Equal([HttpStatusCode.Forbidden, HttpStatusCode.Forbidden, HttpStatusCode.Forbidden], [create.StatusCode, update.StatusCode, delete.StatusCode]);
        Assert.Equal(demo, await DatabaseFixture.ReadAsync<FillupResponse[]>(await client.GetAsync("/fillups", cancellationToken)));
    }

    [Fact]
    public async Task Writes_require_a_token()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        HttpClient client = database.CreateClient();

        HttpResponseMessage response = await client.DeleteAsync("/fillups/1", cancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Add_edit_and_delete_a_fillup()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        HttpClient client = await SignedInWithSampleAsync();
        FillupResponse last = (await ListAsync(client))[^1];

        HttpResponseMessage createResponse = await client.PostAsJsonAsync("/fillups", Create(last), DatabaseFixture.Json, cancellationToken);
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        FillupResponse created = await DatabaseFixture.ReadAsync<FillupResponse>(createResponse);
        Assert.Equal($"/fillups/{created.Id}", createResponse.Headers.Location?.OriginalString);
        Assert.Equal((150, 75.00m), (created.MilesDriven, created.Mpg));

        FillupResponse updated = await DatabaseFixture.ReadAsync<FillupResponse>(await client.PutAsJsonAsync(
            $"/fillups/{created.Id}",
            Update(created) with { Gallons = 3m, Notes = "edited" },
            DatabaseFixture.Json,
            cancellationToken));
        Assert.Equal((50.00m, "edited"), (updated.Mpg, updated.Notes));

        HttpResponseMessage deleteResponse = await client.DeleteAsync($"/fillups/{created.Id}", cancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);
        Assert.Equal(DatabaseFixture.SampleRowCount, (await ListAsync(client)).Length);
    }

    [Fact]
    public async Task Rule_failures_return_400_with_the_field()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        HttpClient client = await SignedInWithSampleAsync();
        FillupResponse[] list = await ListAsync(client);

        HttpResponseMessage response = await client.PutAsJsonAsync(
            $"/fillups/{list[5].Id}",
            Update(list[5]) with { Odometer = list[7].Odometer, Gallons = 0m },
            DatabaseFixture.Json,
            cancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        ValidationProblemDetails? problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(cancellationToken);
        Assert.Equal(["gallons", "odometer"], problem?.Errors.Keys.Order());
        Assert.StartsWith($"Odometer {list[7].Odometer} is out of order", Assert.Single(problem!.Errors["odometer"]));
    }

    [Fact]
    public async Task Another_users_fillups_are_not_found()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        HttpClient owner = await SignedInWithSampleAsync();
        HttpClient other = await SignedInWithSampleAsync();
        FillupResponse last = (await ListAsync(owner))[^1];

        HttpResponseMessage create = await other.PostAsJsonAsync("/fillups", Create(last), DatabaseFixture.Json, cancellationToken);
        HttpResponseMessage update = await other.PutAsJsonAsync($"/fillups/{last.Id}", Update(last), DatabaseFixture.Json, cancellationToken);
        HttpResponseMessage delete = await other.DeleteAsync($"/fillups/{last.Id}", cancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, create.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, update.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, delete.StatusCode);
        Assert.Equal(DatabaseFixture.SampleRowCount, (await ListAsync(owner)).Length);
    }

    private static CreateFillupRequest Create(FillupResponse last) => new(
        last.VehicleId,
        last.StationId,
        last.Date.AddDays(7),
        last.Odometer + 150,
        2m,
        3.50m,
        7.00m,
        last.FuelType,
        true,
        false,
        null);

    private static UpdateFillupRequest Update(FillupResponse fillup) => new(
        fillup.StationId,
        fillup.Date,
        fillup.Odometer,
        fillup.Gallons,
        fillup.PricePerGallon,
        fillup.TotalCost,
        fillup.FuelType,
        fillup.IsFull,
        fillup.MissedPrevious,
        fillup.Notes);

    private static async Task<FillupResponse[]> ListAsync(HttpClient client) =>
        await DatabaseFixture.ReadAsync<FillupResponse[]>(await client.GetAsync("/fillups", TestContext.Current.CancellationToken));

    private async Task<HttpClient> SignedInWithSampleAsync()
    {
        HttpClient client = database.CreateClient(DatabaseFixture.NewUid());
        (await client.PostAsJsonAsync("/imports", DatabaseFixture.SampleRequest(database.SampleRows), DatabaseFixture.Json, TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();
        return client;
    }
}
