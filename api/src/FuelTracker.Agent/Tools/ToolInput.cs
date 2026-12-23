using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace FuelTracker.Agent.Tools;

/// <summary>Reads a tool call's input and collects what is wrong with it, so a bad call goes back to the model as an error.</summary>
internal sealed class ToolInput(JsonObject? input)
{
    private readonly List<string> _errors = [];

    public IReadOnlyList<string> Errors => _errors;

    public IReadOnlyList<long>? Ids(string name)
    {
        if (!TryGet(name, out JsonNode? node))
        {
            return null;
        }

        if (node is not JsonArray array)
        {
            _errors.Add($"{name} must be an array of integer ids.");
            return null;
        }

        List<long> ids = [];
        foreach (JsonNode? item in array)
        {
            if (item is JsonValue value && value.TryGetValue(out long id))
            {
                ids.Add(id);
            }
            else
            {
                _errors.Add($"{name} must hold integer ids only.");
                return null;
            }
        }

        return ids.Count == 0 ? null : ids;
    }

    public DateOnly? Date(string name)
    {
        string? text = Text(name, 40);
        if (text is null)
        {
            return null;
        }

        if (DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateOnly date))
        {
            return date;
        }

        _errors.Add($"{name} must be a date as YYYY-MM-DD.");
        return null;
    }

    public string? Text(string name, int maxLength)
    {
        if (!TryGet(name, out JsonNode? node))
        {
            return null;
        }

        if (node is JsonValue value && value.GetValueKind() == JsonValueKind.String)
        {
            string text = value.GetValue<string>().Trim();
            if (text.Length > maxLength)
            {
                _errors.Add($"{name} is longer than {maxLength} characters.");
                return null;
            }

            return text.Length == 0 ? null : text;
        }

        _errors.Add($"{name} must be a string.");
        return null;
    }

    public int Int(string name, int fallback, int min, int max)
    {
        if (!TryGet(name, out JsonNode? node))
        {
            return fallback;
        }

        if (node is JsonValue value && value.TryGetValue(out int number) && number >= min && number <= max)
        {
            return number;
        }

        _errors.Add($"{name} must be an integer from {min} to {max}.");
        return fallback;
    }

    public T? Choice<T>(string name, IReadOnlyDictionary<string, T> choices, bool required)
        where T : struct
    {
        string? text = Text(name, 40);
        if (text is null)
        {
            if (required && !_errors.Any(e => e.StartsWith(name, StringComparison.Ordinal)))
            {
                _errors.Add($"{name} is required: one of {string.Join(", ", choices.Keys)}.");
            }

            return null;
        }

        if (choices.TryGetValue(text, out T choice))
        {
            return choice;
        }

        _errors.Add($"{name} must be one of {string.Join(", ", choices.Keys)}.");
        return null;
    }

    public void Require(bool condition, string message)
    {
        if (!condition)
        {
            _errors.Add(message);
        }
    }

    private bool TryGet(string name, out JsonNode? node)
    {
        node = null;
        return input is not null && input.TryGetPropertyValue(name, out node) && node is not null;
    }
}
