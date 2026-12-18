using System.Net;
using System.Net.Http.Json;
using static FuelTracker.Api.Endpoints.FillupEndpoints;
using static FuelTracker.Api.Endpoints.StationEndpoints;

namespace FuelTracker.Api.Tests;

[Collection(DatabaseCollection.Name)]
public class StationWriteEndpointTests(DatabaseFixture database)
{
    [Fact]
    public async Task The_demo_stations_are_read_only()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        HttpClient client = database.CreateClient(DatabaseFixture.NewUid(), "anonymous");
        StationResponse[] stations = await ListAsync(client);

        HttpResponseMessage patch = await client.PatchAsJsonAsync(
            $"/stations/{stations[0].Id}", new UpdateStationRequest("Mine", true), DatabaseFixture.Json, cancellationToken);
        HttpResponseMessage merge = await client.PostAsJsonAsync(
            $"/stations/{stations[0].Id}/merge", new MergeStationRequest(stations[1].Id), DatabaseFixture.Json, cancellationToken);

        Assert.Equal([HttpStatusCode.Forbidden, HttpStatusCode.Forbidden], [patch.StatusCode, merge.StatusCode]);
        Assert.Equal(stations, await ListAsync(client));
    }

    [Fact]
    public async Task Rename_designate_and_merge_a_station()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        HttpClient client = await SignedInWithSampleAsync();
        StationResponse[] stations = await ListAsync(client);

        StationResponse renamed = await DatabaseFixture.ReadAsync<StationResponse>(await client.PatchAsJsonAsync(
            $"/stations/{stations[1].Id}", new UpdateStationRequest("Usual", true), DatabaseFixture.Json, cancellationToken));
        StationResponse into = await DatabaseFixture.ReadAsync<StationResponse>(await client.PostAsJsonAsync(
            $"/stations/{stations[0].Id}/merge", new MergeStationRequest(stations[1].Id), DatabaseFixture.Json, cancellationToken));

        Assert.Equal(("Usual", true), (renamed.Nickname, renamed.IsDesignated));
        Assert.Equal(renamed, into);
        Assert.Equal([stations[1].Id, stations[2].Id], (await ListAsync(client)).Select(s => s.Id));
        FillupResponse[] fillups = await DatabaseFixture.ReadAsync<FillupResponse[]>(await client.GetAsync("/fillups", cancellationToken));
        Assert.DoesNotContain(fillups, f => f.StationId == stations[0].Id);
    }

    [Fact]
    public async Task Bad_merges_return_400_and_unknown_stations_404()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        HttpClient owner = await SignedInWithSampleAsync();
        HttpClient other = await SignedInWithSampleAsync();
        StationResponse[] owned = await ListAsync(owner);
        StationResponse[] theirs = await ListAsync(other);

        HttpResponseMessage self = await owner.PostAsJsonAsync(
            $"/stations/{owned[0].Id}/merge", new MergeStationRequest(owned[0].Id), DatabaseFixture.Json, cancellationToken);
        HttpResponseMessage intoTheirs = await owner.PostAsJsonAsync(
            $"/stations/{owned[0].Id}/merge", new MergeStationRequest(theirs[0].Id), DatabaseFixture.Json, cancellationToken);
        HttpResponseMessage mergeTheirs = await owner.PostAsJsonAsync(
            $"/stations/{theirs[0].Id}/merge", new MergeStationRequest(owned[0].Id), DatabaseFixture.Json, cancellationToken);
        HttpResponseMessage patchTheirs = await owner.PatchAsJsonAsync(
            $"/stations/{theirs[0].Id}", new UpdateStationRequest("Mine", true), DatabaseFixture.Json, cancellationToken);

        Assert.Equal(
            [HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, HttpStatusCode.NotFound, HttpStatusCode.NotFound],
            [self.StatusCode, intoTheirs.StatusCode, mergeTheirs.StatusCode, patchTheirs.StatusCode]);
        Assert.Equal(theirs, await ListAsync(other));
    }

    private static async Task<StationResponse[]> ListAsync(HttpClient client) =>
        await DatabaseFixture.ReadAsync<StationResponse[]>(await client.GetAsync("/stations", TestContext.Current.CancellationToken));

    private async Task<HttpClient> SignedInWithSampleAsync()
    {
        HttpClient client = database.CreateClient(DatabaseFixture.NewUid());
        (await client.PostAsJsonAsync("/imports", DatabaseFixture.SampleRequest(database.SampleRows), DatabaseFixture.Json, TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();
        return client;
    }
}
