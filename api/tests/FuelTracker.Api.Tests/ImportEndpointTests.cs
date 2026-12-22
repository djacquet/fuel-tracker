using System.Net;
using System.Net.Http.Json;
using System.Text;
using FuelTracker.Api.Endpoints;
using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Import;
using FuelTracker.Infrastructure.Import;
using FuelTracker.Infrastructure.Realtime;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using static FuelTracker.Api.Endpoints.FillupEndpoints;

namespace FuelTracker.Api.Tests;

[Collection(DatabaseCollection.Name)]
public class ImportEndpointTests(DatabaseFixture database)
{
    [Fact]
    public async Task Anonymous_callers_cannot_import()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        HttpClient client = database.CreateClient(DatabaseFixture.NewUid(), "anonymous");
        int demoEvents = database.Factory.Realtime.For(User.DemoUserId).Count;

        HttpResponseMessage response = await client.PostAsJsonAsync(
            "/imports", DatabaseFixture.SampleRequest(database.SampleRows), DatabaseFixture.Json, cancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(demoEvents, database.Factory.Realtime.For(User.DemoUserId).Count);
        FillupResponse[] demo = await DatabaseFixture.ReadAsync<FillupResponse[]>(await client.GetAsync("/fillups", cancellationToken));
        Assert.Equal(DatabaseFixture.SampleRowCount, demo.Length);
    }

    [Fact]
    public async Task Imports_require_a_token()
    {
        HttpResponseMessage response = await database.CreateClient().PostAsJsonAsync(
            "/imports", DatabaseFixture.SampleRequest(database.SampleRows), DatabaseFixture.Json, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Import_returns_what_it_stored_and_skips_duplicates_next_time()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        HttpClient client = database.CreateClient(DatabaseFixture.NewUid());
        ImportRequest request = DatabaseFixture.SampleRequest(database.SampleRows);

        ImportResult first = await DatabaseFixture.ReadAsync<ImportResult>(
            await client.PostAsJsonAsync("/imports", request, DatabaseFixture.Json, cancellationToken));
        ImportResult second = await DatabaseFixture.ReadAsync<ImportResult>(
            await client.PostAsJsonAsync("/imports", request, DatabaseFixture.Json, cancellationToken));

        Assert.Equal(DatabaseFixture.SampleRowCount, first.Inserted);
        Assert.Equal([DatabaseFixture.Motorcycle], first.VehiclesCreated);
        Assert.Empty(first.Rejected);
        Assert.Equal(0, second.Inserted);
        Assert.Equal(DatabaseFixture.SampleRowCount, second.Duplicates.Count);
    }

    [Fact]
    public async Task Import_progress_goes_to_the_callers_channel_under_the_clients_import_id()
    {
        string uid = DatabaseFixture.NewUid();
        Guid importId = Guid.NewGuid();

        await DatabaseFixture.ReadAsync<ImportResult>(await database.CreateClient(uid).PostAsJsonAsync(
            "/imports",
            DatabaseFixture.SampleRequest(database.SampleRows) with { ImportId = importId },
            DatabaseFixture.Json,
            TestContext.Current.CancellationToken));

        IReadOnlyList<Published> published = database.Factory.Realtime.For(uid);
        Assert.Equal(
            [ImportStage.Received, ImportStage.Validated, ImportStage.Saved, ImportStage.Finished],
            published.Take(4).Select(p => Assert.IsType<ImportProgress>(p.Event).Stage));
        Assert.All(published.Take(4), p => Assert.Equal((RealtimeChannel.Imports, importId), (p.Channel, ((ImportProgress)p.Event).ImportId)));
        Assert.Equal(FillupChangeAction.Imported, Assert.IsType<FillupChanged>(Assert.Single(published.Skip(4)).Event).Action);
    }

    [Theory]
    [InlineData("""{ "rows": [ { "rowNumber": 1, "vehicle": null } ], "vehicles": [] }""")]
    [InlineData("""{ "rows": [] }""")]
    [InlineData("""{ "rows": null, "vehicles": [] }""")]
    [InlineData("""{ "rows": [ null ], "vehicles": [] }""")]
    [InlineData("""{ "rows": [], "vehicles": [ { "name": "Car", "vehicleId": null, "type": 0 } ] }""")]
    [InlineData("""{ "rows": [], "vehicles": [ { "name": "Car", "vehicleId": null, "type": "boat" } ] }""")]
    public async Task Import_rejects_malformed_requests(string json)
    {
        using StringContent content = new(json, Encoding.UTF8, "application/json");

        HttpResponseMessage response = await database.CreateClient(DatabaseFixture.NewUid())
            .PostAsync("/imports", content, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Import_rejects_too_many_rows()
    {
        ImportRow row = database.SampleRows[0];
        ImportRequest request = DatabaseFixture.SampleRequest(
            [.. Enumerable.Range(1, ImportService.MaxRows + 1).Select(n => row with { RowNumber = n })]);

        HttpResponseMessage response = await database.CreateClient(DatabaseFixture.NewUid())
            .PostAsJsonAsync("/imports", request, DatabaseFixture.Json, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    /// <summary>TestServer can't enforce body size limits (Kestrel does), so check the endpoint carries one.</summary>
    [Fact]
    public void Import_limits_the_request_body_size()
    {
        Endpoint endpoint = database.Factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .Single(e => e is RouteEndpoint { RoutePattern.RawText: "/imports" });

        IRequestSizeLimitMetadata? limit = endpoint.Metadata.GetMetadata<IRequestSizeLimitMetadata>();

        Assert.Equal(ImportEndpoints.MaxRequestBytes, limit?.MaxRequestBodySize);
    }

    [Fact]
    public async Task A_concurrent_import_that_collides_returns_409()
    {
        CancellationToken cancellationToken = TestContext.Current.CancellationToken;
        string uid = DatabaseFixture.NewUid();
        await using NpgsqlDataSource dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await using (NpgsqlCommand insertUser = dataSource.CreateCommand(
            "INSERT INTO users (id, units, is_demo) VALUES ($1, 'us', false)"))
        {
            insertUser.Parameters.AddWithValue(uid);
            await insertUser.ExecuteNonQueryAsync(cancellationToken);
        }

        // Hold an uncommitted vehicle with the same name, so the import's insert waits on the unique index.
        await using NpgsqlConnection blocker = await dataSource.OpenConnectionAsync(cancellationToken);
        await using NpgsqlTransaction transaction = await blocker.BeginTransactionAsync(cancellationToken);
        await using (NpgsqlCommand insertVehicle = new(
            "INSERT INTO vehicles (user_id, name, type, archived) VALUES ($1, $2, 'motorcycle', false)", blocker, transaction))
        {
            insertVehicle.Parameters.AddWithValue(uid);
            insertVehicle.Parameters.AddWithValue(DatabaseFixture.Motorcycle);
            await insertVehicle.ExecuteNonQueryAsync(cancellationToken);
        }

        Task<HttpResponseMessage> import = database.CreateClient(uid).PostAsJsonAsync(
            "/imports", DatabaseFixture.SampleRequest(database.SampleRows), DatabaseFixture.Json, cancellationToken);
        await WaitForLockWaitAsync(dataSource, import, cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        HttpResponseMessage response = await import;

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(ImportStage.Failed, Assert.IsType<ImportProgress>(database.Factory.Realtime.For(uid)[^1].Event).Stage);
    }

    private static async Task WaitForLockWaitAsync(NpgsqlDataSource dataSource, Task import, CancellationToken cancellationToken)
    {
        await using NpgsqlCommand waiting = dataSource.CreateCommand(
            "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'");
        for (int attempt = 0; attempt < 200 && !import.IsCompleted; attempt++)
        {
            if ((long)(await waiting.ExecuteScalarAsync(cancellationToken))! > 0)
            {
                return;
            }

            await Task.Delay(50, cancellationToken);
        }

        Assert.Fail("The import never waited on the uncommitted vehicle.");
    }
}
