using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using FuelTracker.Agent.Model;
using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Stats;
using FuelTracker.Infrastructure.Repositories;

namespace FuelTracker.Agent.Tools;

/// <summary>A tool call's result: the JSON text the model reads, and for chart_spec the chart to send to the browser.</summary>
public sealed record ToolOutcome(string Content, bool IsError, int? Rows = null, ChartSpec? Chart = null);

/// <summary>
/// The agent's read-only tools. Every call reads only <c>userId</c>'s garage. One instance serves one request, and
/// caches the garage it loads.
/// </summary>
public sealed class AgentToolbox(
    FillupRepository fillupRepository,
    StationRepository stationRepository,
    VehicleRepository vehicleRepository)
{
    public const int MaxRows = 50;

    public static readonly IReadOnlyList<string> ChartKinds =
        ["price", "mpg", "monthlySpend", "stationShare", "vehicleCost", "stationPrice", "costPerMile", "priceVsMpg"];

    private static readonly Dictionary<string, StatMetric> Metrics = new(StringComparer.Ordinal)
    {
        ["total_cost"] = StatMetric.TotalCost,
        ["gallons"] = StatMetric.Gallons,
        ["fillup_count"] = StatMetric.FillupCount,
        ["miles_driven"] = StatMetric.MilesDriven,
        ["avg_price_per_gallon"] = StatMetric.AvgPricePerGallon,
        ["min_price_per_gallon"] = StatMetric.MinPricePerGallon,
        ["max_price_per_gallon"] = StatMetric.MaxPricePerGallon,
        ["avg_mpg"] = StatMetric.AvgMpg,
        ["min_mpg"] = StatMetric.MinMpg,
        ["max_mpg"] = StatMetric.MaxMpg,
        ["cost_per_mile"] = StatMetric.CostPerMile,
    };

    private static readonly Dictionary<string, StatGrouping> Groupings = new(StringComparer.Ordinal)
    {
        ["none"] = StatGrouping.None,
        ["vehicle"] = StatGrouping.Vehicle,
        ["station"] = StatGrouping.Station,
        ["month"] = StatGrouping.Month,
        ["year"] = StatGrouping.Year,
    };

    private static readonly Dictionary<string, bool> Orders = new(StringComparer.Ordinal)
    {
        ["newest"] = true,
        ["oldest"] = false,
    };

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private Garage? _garage;

    public static IReadOnlyList<ToolDefinition> Definitions { get; } = BuildDefinitions();

    /// <summary>What the chat panel shows while a tool runs.</summary>
    public static string LabelFor(string tool) => tool switch
    {
        "list_vehicles" => "Looking up your vehicles",
        "list_stations" => "Looking up your stations",
        "query_fillups" => "Reading fill-ups",
        "aggregate" => "Adding up the numbers",
        "chart_spec" => "Drawing a chart",
        _ => "Working",
    };

    public async Task<ToolOutcome> RunAsync(string userId, string tool, JsonObject? input, CancellationToken cancellationToken)
    {
        Garage garage = _garage ??= await LoadAsync(userId, cancellationToken);
        return tool switch
        {
            "list_vehicles" => ListVehicles(garage),
            "list_stations" => ListStations(garage),
            "query_fillups" => QueryFillups(garage, new ToolInput(input)),
            "aggregate" => Aggregate(garage, new ToolInput(input)),
            "chart_spec" => ChartSpec(garage, new ToolInput(input)),
            _ => Error($"There is no tool named {tool}."),
        };
    }

    private async Task<Garage> LoadAsync(string userId, CancellationToken cancellationToken)
    {
        IReadOnlyList<Vehicle> vehicles = await vehicleRepository.ListAsync(userId, cancellationToken);
        IReadOnlyList<Station> stations = await stationRepository.ListAsync(userId, cancellationToken);
        IReadOnlyList<Fillup> fillups = await fillupRepository.ListAsync(userId, null, null, null, cancellationToken);
        return new Garage(vehicles, stations, fillups, FillupStats.Tanks(fillups));
    }

    private static ToolOutcome ListVehicles(Garage garage)
    {
        var vehicles = garage.Vehicles.Select(v =>
        {
            List<Fillup> own = garage.Fillups.Where(f => f.VehicleId == v.Id).ToList();
            return new
            {
                v.Id,
                v.Name,
                Type = v.Type.ToString().ToLowerInvariant(),
                v.Year,
                v.Make,
                v.Model,
                v.FuelGrade,
                v.Archived,
                Fillups = own.Count,
                FirstDate = own.Count > 0 ? own.Min(f => f.Date) : (DateOnly?)null,
                LastDate = own.Count > 0 ? own.Max(f => f.Date) : (DateOnly?)null,
            };
        });
        string[] fuelTypes = garage.Fillups
            .Select(f => f.FuelType)
            .OfType<string>()
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Order(StringComparer.Ordinal)
            .ToArray();

        return Ok(new { Vehicles = vehicles, FuelTypes = fuelTypes }, garage.Vehicles.Count);
    }

    private static ToolOutcome ListStations(Garage garage)
    {
        var stations = garage.Stations.Select(s => new
        {
            s.Id,
            s.Name,
            s.Nickname,
            s.Brand,
            s.City,
            s.State,
            Designated = s.IsDesignated,
            Fillups = garage.Fillups.Count(f => f.StationId == s.Id),
        });

        return Ok(new { Stations = stations }, garage.Stations.Count);
    }

    private static ToolOutcome QueryFillups(Garage garage, ToolInput input)
    {
        Filters filters = ReadFilters(garage, input);
        int limit = input.Int("limit", 20, 1, MaxRows);
        bool newest = input.Choice("order", Orders, required: false) ?? true;
        if (input.Errors.Count > 0)
        {
            return Invalid(input);
        }

        List<Fillup> matching = filters.Apply(garage.Fillups).ToList();
        IEnumerable<Fillup> ordered = newest
            ? matching.OrderByDescending(f => f.Date).ThenByDescending(f => f.Odometer)
            : matching.OrderBy(f => f.Date).ThenBy(f => f.Odometer);
        var rows = ordered.Take(limit).Select(f => new
        {
            f.Id,
            f.Date,
            Vehicle = garage.VehicleName(f.VehicleId),
            Station = f.StationId is { } stationId ? garage.StationLabel(stationId) : null,
            f.Odometer,
            f.Gallons,
            f.PricePerGallon,
            f.TotalCost,
            f.FuelType,
            Full = f.IsFull,
            f.MissedPrevious,
            f.Mpg,
            f.MilesDriven,
            f.GasBuddyMpg,
            f.Notes,
        }).ToList();

        return Ok(new { TotalMatching = matching.Count, Returned = rows.Count, Fillups = rows }, rows.Count);
    }

    private static ToolOutcome Aggregate(Garage garage, ToolInput input)
    {
        StatMetric? metric = input.Choice("metric", Metrics, required: true);
        StatGrouping grouping = input.Choice("group_by", Groupings, required: false) ?? StatGrouping.None;
        Filters filters = ReadFilters(garage, input);
        if (input.Errors.Count > 0 || metric is null)
        {
            return Invalid(input);
        }

        List<Fillup> matching = filters.Apply(garage.Fillups).ToList();
        var groups = FillupStats.Aggregate(matching, garage.Tanks, metric.Value, grouping)
            .Select(g => new
            {
                g.Key,
                Label = LabelOf(garage, grouping, g.Key),
                Value = Round(metric.Value, g.Value),
                g.Fillups,
            })
            .ToList();

        return Ok(
            new
            {
                Metric = Metrics.First(m => m.Value == metric).Key,
                GroupBy = Groupings.First(g => g.Value == grouping).Key,
                MatchingFillups = matching.Count,
                Groups = groups,
                Note = groups.Any(g => g.Value is null) ? "A null value means that group has nothing to measure, e.g. no full tank for MPG." : null,
            },
            groups.Count);
    }

    private static ToolOutcome ChartSpec(Garage garage, ToolInput input)
    {
        string? kind = input.Text("kind", 20);
        string? title = input.Text("title", 80);
        Filters filters = ReadFilters(garage, input);
        input.Require(kind is not null && ChartKinds.Contains(kind), $"kind is required: one of {string.Join(", ", ChartKinds)}.");
        input.Require(title is not null, "title is required.");
        if (input.Errors.Count > 0 || kind is null || title is null)
        {
            return Invalid(input);
        }

        ChartSpec spec = new(kind, title, new ChartFilters(filters.VehicleIds, filters.StationIds, filters.From, filters.To, filters.FuelType));
        int matching = filters.Apply(garage.Fillups).Count();
        return new ToolOutcome(
            JsonSerializer.Serialize(new { Shown = true, MatchingFillups = matching, Note = "The chart appears under your answer." }, Json),
            IsError: false,
            Rows: matching,
            Chart: spec);
    }

    private static Filters ReadFilters(Garage garage, ToolInput input)
    {
        Filters filters = new(
            input.Ids("vehicle_ids"),
            input.Ids("station_ids"),
            input.Date("from"),
            input.Date("to"),
            input.Text("fuel_type", 40));

        foreach (long id in filters.VehicleIds ?? [])
        {
            input.Require(garage.Vehicles.Any(v => v.Id == id), $"There is no vehicle {id}; call list_vehicles for the ids.");
        }

        foreach (long id in filters.StationIds ?? [])
        {
            input.Require(garage.Stations.Any(s => s.Id == id), $"There is no station {id}; call list_stations for the ids.");
        }

        input.Require(filters.From is null || filters.To is null || filters.From <= filters.To, "from must be on or before to.");
        return filters;
    }

    private static string LabelOf(Garage garage, StatGrouping grouping, string key) => grouping switch
    {
        StatGrouping.Vehicle => garage.VehicleName(long.Parse(key, CultureInfo.InvariantCulture)),
        StatGrouping.Station when key == FillupStats.UnknownStationKey => "Unknown station",
        StatGrouping.Station => garage.StationLabel(long.Parse(key, CultureInfo.InvariantCulture)),
        StatGrouping.None => "All matching fill-ups",
        _ => key,
    };

    private static decimal? Round(StatMetric metric, decimal? value) => value is null
        ? null
        : metric switch
        {
            StatMetric.TotalCost => Math.Round(value.Value, 2),
            StatMetric.Gallons => Math.Round(value.Value, 3),
            StatMetric.AvgPricePerGallon or StatMetric.MinPricePerGallon or StatMetric.MaxPricePerGallon => Math.Round(value.Value, 3),
            StatMetric.AvgMpg or StatMetric.MinMpg or StatMetric.MaxMpg => Math.Round(value.Value, 2),
            StatMetric.CostPerMile => Math.Round(value.Value, 4),
            _ => value,
        };

    private static ToolOutcome Ok(object result, int rows) => new(JsonSerializer.Serialize(result, Json), IsError: false, Rows: rows);

    private static ToolOutcome Invalid(ToolInput input) => Error(string.Join(" ", input.Errors));

    private static ToolOutcome Error(string message) => new(JsonSerializer.Serialize(new { Error = message }, Json), IsError: true);

    private static IReadOnlyList<ToolDefinition> BuildDefinitions()
    {
        Dictionary<string, JsonElement> filterProperties = new()
        {
            ["vehicle_ids"] = Schema(new { type = "array", items = new { type = "integer" }, description = "Only these vehicles, by id from list_vehicles. Omit for all vehicles." }),
            ["station_ids"] = Schema(new { type = "array", items = new { type = "integer" }, description = "Only these stations, by id from list_stations. Omit for all stations." }),
            ["from"] = Schema(new { type = "string", description = "First date to include, YYYY-MM-DD." }),
            ["to"] = Schema(new { type = "string", description = "Last date to include, YYYY-MM-DD." }),
            ["fuel_type"] = Schema(new { type = "string", description = "Only this fuel grade, as listed in list_vehicles fuelTypes, e.g. UNL88." }),
        };

        return
        [
            new ToolDefinition(
                "list_vehicles",
                "Lists the garage's vehicles with ids, type, fuel grade, fill-up count and first and last fill-up dates, plus the fuel grades seen in fill-ups. Call it first when a question names a vehicle, a vehicle type (car, motorcycle) or a fuel grade.",
                new Dictionary<string, JsonElement>(),
                []),
            new ToolDefinition(
                "list_stations",
                "Lists the garage's stations with ids, name, nickname, city and whether the driver marked it designated (a favorite). Call it when a question names a station or brand, e.g. Costco.",
                new Dictionary<string, JsonElement>(),
                []),
            new ToolDefinition(
                "query_fillups",
                $"Returns individual fill-ups matching the filters, newest first by default, at most {MaxRows}, with totalMatching so you can tell when you saw only some. Use it to find particular fill-ups (the most recent, an odd price, notes), never to add up or average: use aggregate for that.",
                new Dictionary<string, JsonElement>(filterProperties)
                {
                    ["limit"] = Schema(new { type = "integer", minimum = 1, maximum = MaxRows, description = "How many fill-ups to return; default 20." }),
                    ["order"] = Schema(new { type = "string", @enum = Orders.Keys, description = "newest (default) or oldest first." }),
                },
                []),
            new ToolDefinition(
                "aggregate",
                "Computes a metric exactly over the fill-ups matching the filters, optionally one value per vehicle, station, month or year. Call it for every total, average, minimum, maximum or count. avg_mpg is total miles over total gallons across full tanks; avg_price_per_gallon is weighted by gallons; cost_per_mile counts fill-ups with miles driven.",
                new Dictionary<string, JsonElement>(filterProperties)
                {
                    ["metric"] = Schema(new { type = "string", @enum = Metrics.Keys, description = "What to compute." }),
                    ["group_by"] = Schema(new { type = "string", @enum = Groupings.Keys, description = "One value per group; default none (a single value)." }),
                },
                ["metric"]),
            new ToolDefinition(
                "chart_spec",
                "Shows one of the dashboard's charts under your answer, over the fill-ups matching the filters. Kinds: price (price per gallon over time), mpg (MPG over time), monthlySpend (spending per month by vehicle), stationShare (share of fuel by station), vehicleCost (fuel cost by vehicle), stationPrice (average price per gallon by station), costPerMile (cost per mile by vehicle), priceVsMpg (price per gallon against MPG for each full tank). Call it when a picture helps, at most twice per answer.",
                new Dictionary<string, JsonElement>(filterProperties)
                {
                    ["kind"] = Schema(new { type = "string", @enum = ChartKinds, description = "Which chart." }),
                    ["title"] = Schema(new { type = "string", description = "A short title, e.g. \"NC750X MPG in 2024\"." }),
                },
                ["kind", "title"]),
        ];
    }

    private static JsonElement Schema(object schema) => JsonSerializer.SerializeToElement(schema);

    private sealed record Filters(
        IReadOnlyList<long>? VehicleIds,
        IReadOnlyList<long>? StationIds,
        DateOnly? From,
        DateOnly? To,
        string? FuelType)
    {
        public IEnumerable<Fillup> Apply(IEnumerable<Fillup> fillups) => fillups.Where(f =>
            (VehicleIds is null || VehicleIds.Contains(f.VehicleId))
            && (StationIds is null || (f.StationId is { } id && StationIds.Contains(id)))
            && (From is null || f.Date >= From)
            && (To is null || f.Date <= To)
            && (FuelType is null || string.Equals(f.FuelType, FuelType, StringComparison.OrdinalIgnoreCase)));
    }

    private sealed record Garage(
        IReadOnlyList<Vehicle> Vehicles,
        IReadOnlyList<Station> Stations,
        IReadOnlyList<Fillup> Fillups,
        IReadOnlyDictionary<long, Tank> Tanks)
    {
        public string VehicleName(long id) => Vehicles.FirstOrDefault(v => v.Id == id)?.Name ?? $"Vehicle {id}";

        public string StationLabel(long id)
        {
            Station? station = Stations.FirstOrDefault(s => s.Id == id);
            return station switch
            {
                null => $"Station {id}",
                { Nickname: { Length: > 0 } nickname } => nickname,
                { City: { Length: > 0 } city } => $"{station.Name}, {city}",
                _ => station.Name,
            };
        }
    }
}
