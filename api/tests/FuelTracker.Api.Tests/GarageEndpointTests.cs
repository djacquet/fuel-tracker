using System.Net;
using System.Net.Http.Json;
using FuelTracker.Domain.Entities;
using static FuelTracker.Api.Endpoints.FillupEndpoints;
using static FuelTracker.Api.Endpoints.StationEndpoints;
using static FuelTracker.Api.Endpoints.VehicleEndpoints;

namespace FuelTracker.Api.Tests;

[Collection(DatabaseCollection.Name)]
public class GarageEndpointTests(DatabaseFixture database)
{
    [Theory]
    [InlineData("/vehicles")]
    [InlineData("/stations")]
    [InlineData("/fillups")]
    public async Task Reads_require_a_token(string path)
    {
        HttpResponseMessage response = await database.CreateClient()
            .GetAsync(path, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Anonymous_callers_read_the_demo_garage()
    {
        HttpClient client = database.CreateClient(DatabaseFixture.NewUid(), "anonymous");
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;

        VehicleResponse vehicle = Assert.Single(
            await DatabaseFixture.ReadAsync<VehicleResponse[]>(await client.GetAsync("/vehicles", cancellationToken)));
        StationResponse[] stations =
            await DatabaseFixture.ReadAsync<StationResponse[]>(await client.GetAsync("/stations", cancellationToken));
        FillupResponse[] fillups =
            await DatabaseFixture.ReadAsync<FillupResponse[]>(await client.GetAsync("/fillups", cancellationToken));

        Assert.Equal(DatabaseFixture.Motorcycle, vehicle.Name);
        Assert.Equal(VehicleType.Motorcycle, vehicle.Type);
        Assert.NotEmpty(stations);
        Assert.Equal(DatabaseFixture.SampleRowCount, fillups.Length);
        Assert.All(fillups, f => Assert.Equal(vehicle.Id, f.VehicleId));
    }

    [Fact]
    public async Task Signed_in_callers_read_only_their_own_garage()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        HttpClient owner = database.CreateClient(DatabaseFixture.NewUid());
        HttpClient other = database.CreateClient(DatabaseFixture.NewUid());

        Assert.Empty(await DatabaseFixture.ReadAsync<VehicleResponse[]>(await owner.GetAsync("/vehicles", cancellationToken)));

        (await owner.PostAsJsonAsync("/imports", DatabaseFixture.SampleRequest(database.SampleRows), DatabaseFixture.Json, cancellationToken))
            .EnsureSuccessStatusCode();
        VehicleResponse vehicle = Assert.Single(
            await DatabaseFixture.ReadAsync<VehicleResponse[]>(await owner.GetAsync("/vehicles", cancellationToken)));

        Assert.Empty(await DatabaseFixture.ReadAsync<VehicleResponse[]>(await other.GetAsync("/vehicles", cancellationToken)));
        Assert.Empty(await DatabaseFixture.ReadAsync<StationResponse[]>(await other.GetAsync("/stations", cancellationToken)));
        Assert.Empty(await DatabaseFixture.ReadAsync<FillupResponse[]>(
            await other.GetAsync($"/fillups?vehicleId={vehicle.Id}", cancellationToken)));
    }

    [Fact]
    public async Task Fillups_filter_by_vehicle_and_date()
    {
        HttpClient client = database.CreateClient(DatabaseFixture.NewUid(), "anonymous");
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        VehicleResponse vehicle = Assert.Single(
            await DatabaseFixture.ReadAsync<VehicleResponse[]>(await client.GetAsync("/vehicles", cancellationToken)));

        FillupResponse[] fillups = await DatabaseFixture.ReadAsync<FillupResponse[]>(
            await client.GetAsync($"/fillups?vehicleId={vehicle.Id}&from=2023-01-01&to=2023-12-31", cancellationToken));
        FillupResponse[] noVehicle = await DatabaseFixture.ReadAsync<FillupResponse[]>(
            await client.GetAsync($"/fillups?vehicleId={vehicle.Id + 1_000_000}", cancellationToken));

        Assert.NotEmpty(fillups);
        Assert.All(fillups, f => Assert.Equal(2023, f.Date.Year));
        Assert.Empty(noVehicle);
    }

    [Theory]
    [InlineData("/fillups?from=2024-01-02&to=2024-01-01")]
    [InlineData("/fillups?from=not-a-date")]
    [InlineData("/fillups?vehicleId=abc")]
    public async Task Fillups_reject_bad_filters(string path)
    {
        HttpResponseMessage response = await database.CreateClient(DatabaseFixture.NewUid(), "anonymous")
            .GetAsync(path, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
}
