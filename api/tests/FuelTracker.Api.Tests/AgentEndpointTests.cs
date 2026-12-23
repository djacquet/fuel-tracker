using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using FuelTracker.Agent.Model;
using FuelTracker.Domain.Entities;
using FuelTracker.Infrastructure;
using FuelTracker.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using static FuelTracker.Api.Endpoints.FillupEndpoints;

namespace FuelTracker.Api.Tests;

[Collection(DatabaseCollection.Name)]
public class AgentEndpointTests(DatabaseFixture database)
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private ScriptedModelClient Model => database.Factory.Model;

    [Fact]
    public async Task A_signed_in_question_streams_text_then_done_and_is_logged()
    {
        string uid = DatabaseFixture.NewUid();
        string marker = ScriptedModelClient.NewMarker();
        Model.Script(marker, ScriptedTurn.Answer("You spent ", "nothing yet."));

        List<SseEvent> events = await AskAsync(database.CreateClient(uid), $"How much did I spend? {marker}");

        Assert.Equal(["text", "text", "done"], events.Select(e => e.Type));
        Assert.Equal("You spent ", events[0].Data.GetProperty("delta").GetString());
        Assert.Equal(19, events[2].Data.GetProperty("remaining").GetInt32());

        ModelRequest request = Assert.Single(Model.RequestsFor(marker));
        Assert.Equal("claude-sonnet-5-5", request.Model);
        Assert.True(request.UseFallbacks);
        Assert.Equal(4096, request.MaxTokens);
        Assert.StartsWith("Today is ", TextOf(request.Messages[^1]), StringComparison.Ordinal);

        AgentRun run = Assert.Single(await RunsAsync(uid));
        Assert.Equal(events[2].Data.GetProperty("runId").GetInt64(), run.Id);
        Assert.Equal(uid, run.UserId);
        Assert.Equal(AgentRunStatus.Ok, run.Status);
        Assert.Equal(100, run.InputTokens);
        Assert.Equal(20, run.OutputTokens);
        Assert.Equal(50, run.CacheReadTokens);
    }

    [Fact]
    public async Task Demo_visitors_ask_about_the_demo_garage_with_the_demo_model()
    {
        string uid = DatabaseFixture.NewUid();
        string marker = ScriptedModelClient.NewMarker();
        Model.Script(
            marker,
            ScriptedTurn.Tools(("t1", "list_vehicles", new { })),
            ScriptedTurn.Answer("You have a motorcycle."));

        List<SseEvent> events = await AskAsync(database.CreateClient(uid, "anonymous"), $"What do I ride? {marker}");

        Assert.Equal(["status", "text", "done"], events.Select(e => e.Type));
        Assert.Equal("list_vehicles", events[0].Data.GetProperty("tool").GetString());
        Assert.Equal("Looking up your vehicles", events[0].Data.GetProperty("label").GetString());
        Assert.Equal(9, events[2].Data.GetProperty("remaining").GetInt32());

        IReadOnlyList<ModelRequest> requests = Model.RequestsFor(marker);
        Assert.Equal("claude-haiku-5-5", requests[0].Model);
        Assert.False(requests[0].UseFallbacks);
        Assert.Equal(2048, requests[0].MaxTokens);
        Assert.Contains(DatabaseFixture.Motorcycle, ToolResults(requests[1])["t1"].Content, StringComparison.Ordinal);

        AgentRun run = Assert.Single(await RunsAsync(uid));
        Assert.Equal(User.DemoUserId, run.UserId);
        Assert.Equal(uid, run.CallerUid);
        Assert.Contains("list_vehicles", run.ToolCalls, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Tools_read_only_the_callers_garage()
    {
        long demoVehicleId = (await DemoFillupsAsync())[0].VehicleId;
        string marker = ScriptedModelClient.NewMarker();
        Model.Script(
            marker,
            ScriptedTurn.Tools(
                ("t1", "list_vehicles", new { }),
                ("t2", "query_fillups", new { vehicle_ids = new[] { demoVehicleId } }),
                ("t3", "aggregate", new { metric = "total_cost" })),
            ScriptedTurn.Answer("Nothing here."));

        await AskAsync(database.CreateClient(DatabaseFixture.NewUid()), $"What's in my garage? {marker}");

        Dictionary<string, (string Content, bool IsError)> results = ToolResults(Model.RequestsFor(marker)[1]);
        Assert.Equal("[]", JsonNode.Parse(results["t1"].Content)!["vehicles"]!.ToJsonString());
        Assert.True(results["t2"].IsError);
        Assert.Contains($"There is no vehicle {demoVehicleId}", results["t2"].Content, StringComparison.Ordinal);
        Assert.Equal(0, JsonNode.Parse(results["t3"].Content)!["matchingFillups"]!.GetValue<int>());
    }

    [Fact]
    public async Task Aggregate_and_query_fillups_compute_from_the_garage()
    {
        IReadOnlyList<FillupResponse> fillups = await DemoFillupsAsync();
        string marker = ScriptedModelClient.NewMarker();
        Model.Script(
            marker,
            ScriptedTurn.Tools(
                ("t1", "aggregate", new { metric = "total_cost" }),
                ("t2", "aggregate", new { metric = "fillup_count", group_by = "year" }),
                ("t3", "query_fillups", new { limit = 2 }),
                ("t4", "aggregate", new { metric = "avg_mpg", from = "2030-01-01" })),
            ScriptedTurn.Answer("Done."));

        await AskAsync(database.CreateClient(DatabaseFixture.NewUid(), "anonymous"), $"Totals? {marker}");

        Dictionary<string, (string Content, bool IsError)> results = ToolResults(Model.RequestsFor(marker)[1]);
        JsonNode total = JsonNode.Parse(results["t1"].Content)!;
        Assert.Equal(fillups.Sum(f => f.TotalCost), total["groups"]![0]!["value"]!.GetValue<decimal>());
        Assert.Equal(fillups.Count, total["matchingFillups"]!.GetValue<int>());

        JsonArray years = JsonNode.Parse(results["t2"].Content)!["groups"]!.AsArray();
        Assert.Equal(fillups.Select(f => f.Date.Year).Distinct().Count(), years.Count);
        Assert.Equal(fillups.Count, years.Sum(y => y!["fillups"]!.GetValue<int>()));

        JsonNode query = JsonNode.Parse(results["t3"].Content)!;
        Assert.Equal(fillups.Count, query["totalMatching"]!.GetValue<int>());
        Assert.Equal(2, query["returned"]!.GetValue<int>());
        Assert.Equal(fillups.Max(f => f.Date).ToString("yyyy-MM-dd"), query["fillups"]![0]!["date"]!.GetValue<string>());

        JsonNode empty = JsonNode.Parse(results["t4"].Content)!;
        Assert.Equal(0, empty["matchingFillups"]!.GetValue<int>());
    }

    [Fact]
    public async Task Bad_tool_input_goes_back_to_the_model_as_an_error()
    {
        string marker = ScriptedModelClient.NewMarker();
        Model.Script(
            marker,
            ScriptedTurn.Tools(
                ("t1", "aggregate", new { metric = "median_price" }),
                ("t2", "query_fillups", new { from = "last summer" }),
                ("t3", "no_such_tool", new { })),
            ScriptedTurn.Answer("Sorry."));

        List<SseEvent> events = await AskAsync(database.CreateClient(DatabaseFixture.NewUid(), "anonymous"), $"Median? {marker}");

        Dictionary<string, (string Content, bool IsError)> results = ToolResults(Model.RequestsFor(marker)[1]);
        Assert.All(results.Values, r => Assert.True(r.IsError));
        Assert.Contains("metric must be one of", results["t1"].Content, StringComparison.Ordinal);
        Assert.Contains("from must be a date", results["t2"].Content, StringComparison.Ordinal);
        Assert.Equal("done", events[^1].Type);
    }

    [Fact]
    public async Task Chart_spec_streams_a_chart_for_the_browser()
    {
        long vehicleId = (await DemoFillupsAsync())[0].VehicleId;
        string marker = ScriptedModelClient.NewMarker();
        Model.Script(
            marker,
            ScriptedTurn.Tools(
                ("t1", "chart_spec", new { kind = "mpg", title = "MPG in 2023", vehicle_ids = new[] { vehicleId }, from = "2023-01-01", to = "2023-12-31" }),
                ("t2", "chart_spec", new { kind = "pie", title = "Nope" })),
            ScriptedTurn.Answer("Here it is."));

        List<SseEvent> events = await AskAsync(database.CreateClient(DatabaseFixture.NewUid(), "anonymous"), $"Chart my MPG {marker}");

        Assert.Equal(["status", "chart", "status", "text", "done"], events.Select(e => e.Type));
        JsonElement spec = events[1].Data.GetProperty("spec");
        Assert.Equal("mpg", spec.GetProperty("kind").GetString());
        Assert.Equal("MPG in 2023", spec.GetProperty("title").GetString());
        Assert.Equal(vehicleId, spec.GetProperty("filters").GetProperty("vehicleIds")[0].GetInt64());
        Assert.Equal("2023-01-01", spec.GetProperty("filters").GetProperty("from").GetString());
        Assert.True(ToolResults(Model.RequestsFor(marker)[1])["t2"].IsError);
    }

    [Fact]
    public async Task History_comes_before_the_question()
    {
        string marker = ScriptedModelClient.NewMarker();
        Model.Script(marker, ScriptedTurn.Answer("The year before was less."));

        await AskAsync(
            database.CreateClient(DatabaseFixture.NewUid(), "anonymous"),
            $"And the year before? {marker}",
            [new { question = "What did I spend in 2023?", answer = "$300." }]);

        IReadOnlyList<JsonObject> messages = Assert.Single(Model.RequestsFor(marker)).Messages;
        Assert.Equal(3, messages.Count);
        Assert.Equal("What did I spend in 2023?", TextOf(messages[0]));
        Assert.Equal("assistant", messages[1]["role"]!.GetValue<string>());
        Assert.Equal("$300.", TextOf(messages[1]));
        Assert.EndsWith($"And the year before? {marker}", TextOf(messages[2]), StringComparison.Ordinal);
    }

    [Fact]
    public async Task The_tool_call_cap_stops_a_run_that_keeps_calling_tools()
    {
        string uid = DatabaseFixture.NewUid();
        string marker = ScriptedModelClient.NewMarker();
        Model.Script(marker, Enumerable.Range(1, 10).Select(i => ScriptedTurn.Tools(($"t{i}", "list_stations", new { }))).ToArray());

        List<SseEvent> events = await AskAsync(database.CreateClient(uid, "anonymous"), $"Loop forever {marker}");

        Assert.Equal(8, events.Count(e => e.Type == "status"));
        Assert.Equal("error", events[^1].Type);
        Assert.Equal("too_many_steps", events[^1].Data.GetProperty("code").GetString());
        IReadOnlyList<ModelRequest> requests = Model.RequestsFor(marker);
        Assert.Equal(10, requests.Count);
        Assert.Contains("limit for this question is reached", ToolResults(requests[9])["t9"].Content, StringComparison.Ordinal);
        Assert.Equal(AgentRunStatus.Error, Assert.Single(await RunsAsync(uid)).Status);
    }

    [Fact]
    public async Task A_refusal_ends_with_an_error_and_is_logged()
    {
        string uid = DatabaseFixture.NewUid();
        string marker = ScriptedModelClient.NewMarker();
        Model.Script(marker, ScriptedTurn.Refusal());

        List<SseEvent> events = await AskAsync(database.CreateClient(uid), $"Something off-topic {marker}");

        SseEvent error = Assert.Single(events);
        Assert.Equal("refused", error.Data.GetProperty("code").GetString());
        Assert.Equal(AgentRunStatus.Refused, Assert.Single(await RunsAsync(uid)).Status);
    }

    [Fact]
    public async Task After_a_fallback_only_the_tool_calls_past_the_boundary_run()
    {
        string marker = ScriptedModelClient.NewMarker();
        Model.Script(
            marker,
            new ScriptedTurn(
                "tool_use",
                [
                    new JsonObject { ["type"] = "thinking", ["thinking"] = "", ["signature"] = "sig" },
                    ScriptedTurn.ToolUse("declined", "list_vehicles", new { }),
                    new JsonObject { ["type"] = "fallback", ["from"] = new JsonObject { ["model"] = "a" }, ["to"] = new JsonObject { ["model"] = "b" } },
                    new JsonObject { ["type"] = "text", ["text"] = "Let me look." },
                    ScriptedTurn.ToolUse("kept", "list_stations", new { }),
                ],
                []),
            ScriptedTurn.Answer("Done."));

        List<SseEvent> events = await AskAsync(database.CreateClient(DatabaseFixture.NewUid()), $"Stations? {marker}");

        Assert.Equal(["status", "text", "done"], events.Select(e => e.Type));
        Assert.Equal("list_stations", events[0].Data.GetProperty("tool").GetString());
        ModelRequest second = Model.RequestsFor(marker)[1];
        JsonArray echoed = second.Messages[^2]["content"]!.AsArray();
        Assert.Equal(["fallback", "text", "tool_use"], echoed.Select(b => b!["type"]!.GetValue<string>()));
        Assert.Equal(["kept"], ToolResults(second).Keys);
    }

    [Fact]
    public async Task Demo_visitors_get_ten_questions_a_day()
    {
        string uid = DatabaseFixture.NewUid();
        await AddRunsAsync(uid, User.DemoUserId, 10);

        HttpResponseMessage response = await PostAsync(database.CreateClient(uid, "anonymous"), "One more?");

        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        JsonElement problem = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(0, problem.GetProperty("remaining").GetInt32());
        Assert.Contains("demo allows 10 questions", problem.GetProperty("title").GetString(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Signed_in_callers_get_twenty_questions_a_day()
    {
        string uid = DatabaseFixture.NewUid();
        await AddRunsAsync(uid, uid, 19);
        string marker = ScriptedModelClient.NewMarker();
        Model.Script(marker, ScriptedTurn.Answer("Last one."));

        List<SseEvent> events = await AskAsync(database.CreateClient(uid), $"Twentieth {marker}");
        HttpResponseMessage response = await PostAsync(database.CreateClient(uid), "Twenty-first");

        Assert.Equal(0, events[^1].Data.GetProperty("remaining").GetInt32());
        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
    }

    [Fact]
    public async Task One_question_at_a_time_per_caller()
    {
        string uid = DatabaseFixture.NewUid();
        string marker = ScriptedModelClient.NewMarker();
        TaskCompletionSource started = new(TaskCreationOptions.RunContinuationsAsynchronously);
        TaskCompletionSource release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        Model.Script(marker, ScriptedTurn.Answer("Slow answer.") with
        {
            Before = async ct =>
            {
                started.SetResult();
                await release.Task.WaitAsync(ct);
            },
        });

        Task<List<SseEvent>> first = AskAsync(database.CreateClient(uid), $"Slow {marker}");
        await started.Task.WaitAsync(TimeSpan.FromSeconds(10), CancellationToken);
        HttpResponseMessage second = await PostAsync(database.CreateClient(uid), "Meanwhile?");
        release.SetResult();

        Assert.Equal(HttpStatusCode.TooManyRequests, second.StatusCode);
        Assert.Equal("done", (await first)[^1].Type);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Empty_questions_are_rejected(string question)
    {
        HttpResponseMessage response = await PostAsync(database.CreateClient(DatabaseFixture.NewUid()), question);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Long_questions_and_long_history_are_rejected()
    {
        HttpClient client = database.CreateClient(DatabaseFixture.NewUid());

        HttpResponseMessage longQuestion = await PostAsync(client, new string('x', 501));
        HttpResponseMessage longHistory = await client.PostAsJsonAsync(
            "/agent/ask",
            new { question = "Hi", history = Enumerable.Range(0, 7).Select(_ => new { question = "q", answer = "a" }) },
            CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, longQuestion.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, longHistory.StatusCode);
    }

    [Fact]
    public async Task Asking_needs_a_token_and_for_demo_visitors_a_pass()
    {
        HttpResponseMessage noToken = await PostAsync(database.CreateClient(), "Hi");
        HttpResponseMessage noPass = await PostAsync(
            database.Factory.CreateClient(DatabaseFixture.NewUid(), "anonymous", withDemoPass: false),
            "Hi");

        Assert.Equal(HttpStatusCode.Unauthorized, noToken.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, noPass.StatusCode);
    }

    [Fact]
    public async Task A_run_past_the_deadline_times_out()
    {
        await using FuelTrackerApiFactory factory = new()
        {
            ConnectionString = database.ConnectionString,
            Settings = { ["Agent:TimeoutSeconds"] = "1" },
        };
        string uid = DatabaseFixture.NewUid();
        string marker = ScriptedModelClient.NewMarker();
        factory.Model.Script(marker, ScriptedTurn.Answer("Too late.") with { Before = ct => Task.Delay(TimeSpan.FromSeconds(10), ct) });

        List<SseEvent> events = await AskAsync(factory.CreateClient(uid, "google.com"), $"Slow {marker}");

        Assert.Equal("timeout", Assert.Single(events).Data.GetProperty("code").GetString());
        Assert.Equal(AgentRunStatus.Timeout, Assert.Single(await RunsAsync(uid)).Status);
    }

    [Fact]
    public async Task The_agent_answers_503_when_it_is_off()
    {
        await using FuelTrackerApiFactory factory = new() { Settings = { ["Agent:Enabled"] = "false" } };

        HttpResponseMessage response = await PostAsync(factory.CreateClient("uid-off", "google.com"), "Hi");

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
    }

    [Fact]
    public async Task Questions_per_minute_are_limited_per_caller()
    {
        await using FuelTrackerApiFactory factory = new() { Settings = { ["RateLimiting:AgentQuestionsPerMinute"] = "2" } };
        HttpClient client = factory.CreateClient("uid-busy-agent", "google.com");

        // Empty questions fail validation without touching the database, and still count.
        Assert.Equal(HttpStatusCode.BadRequest, (await PostAsync(client, "")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PostAsync(client, "")).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await PostAsync(client, "")).StatusCode);
    }

    private static async Task<HttpResponseMessage> PostAsync(HttpClient client, string question) =>
        await client.PostAsJsonAsync("/agent/ask", new { question }, CancellationToken);

    private static async Task<List<SseEvent>> AskAsync(HttpClient client, string question, object[]? history = null)
    {
        HttpResponseMessage response = await client.PostAsJsonAsync("/agent/ask", new { question, history }, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/event-stream", response.Content.Headers.ContentType?.MediaType);

        string body = await response.Content.ReadAsStringAsync(CancellationToken);
        return body
            .Split("\n\n", StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(block =>
            {
                string[] lines = block.Split('\n');
                string type = lines.Single(l => l.StartsWith("event: ", StringComparison.Ordinal))["event: ".Length..];
                string data = string.Concat(lines.Where(l => l.StartsWith("data: ", StringComparison.Ordinal)).Select(l => l["data: ".Length..]));
                return new SseEvent(type, JsonDocument.Parse(data).RootElement);
            })
            .ToList();
    }

    private static string TextOf(JsonObject message) => message["content"]![0]!["text"]!.GetValue<string>();

    private static Dictionary<string, (string Content, bool IsError)> ToolResults(ModelRequest request) =>
        request.Messages[^1]["content"]!.AsArray()
            .Select(b => b!.AsObject())
            .Where(b => b["type"]!.GetValue<string>() == "tool_result")
            .ToDictionary(
                b => b["tool_use_id"]!.GetValue<string>(),
                b => (b["content"]!.GetValue<string>(), b["is_error"]?.GetValue<bool>() ?? false));

    private async Task<IReadOnlyList<FillupResponse>> DemoFillupsAsync() =>
        await DatabaseFixture.ReadAsync<FillupResponse[]>(
            await database.CreateClient(DatabaseFixture.NewUid(), "anonymous").GetAsync("/fillups", CancellationToken));

    private async Task<List<AgentRun>> RunsAsync(string callerUid)
    {
        await using AsyncServiceScope scope = database.Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<FuelTrackerDbContext>().AgentRuns
            .Where(r => r.CallerUid == callerUid)
            .ToListAsync(CancellationToken);
    }

    private async Task AddRunsAsync(string callerUid, string userId, int count)
    {
        await using AsyncServiceScope scope = database.Factory.Services.CreateAsyncScope();
        AgentRunRepository runs = scope.ServiceProvider.GetRequiredService<AgentRunRepository>();
        for (int i = 0; i < count; i++)
        {
            await runs.AddAsync(
                new AgentRun { UserId = userId, CallerUid = callerUid, Question = "q", ToolCalls = "[]", Model = "m" },
                CancellationToken);
        }
    }

    private sealed record SseEvent(string Type, JsonElement Data);
}
