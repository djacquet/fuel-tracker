using System.Globalization;
using System.Text;
using FuelTracker.Domain.Import;

namespace FuelTracker.Infrastructure.Import;

/// <summary>Reads a GasBuddy fuel log export. Used by the demo seeder; the web app parses CSVs in the browser.</summary>
public static class GasBuddyCsvReader
{
    private static readonly string[] RequiredColumns =
    [
        "Date (UTC)", "Location", "Total Cost", "Currency", "Quantity", "Unit", "Vehicle", "Unit Price", "Odometer", "Fillup",
    ];

    public static async Task<IReadOnlyList<ImportRow>> ReadAsync(TextReader reader, string? file, CancellationToken cancellationToken)
    {
        string text = await reader.ReadToEndAsync(cancellationToken);
        List<(int Line, string[] Fields)> records = Parse(text);
        if (records.Count == 0)
        {
            throw new FormatException($"{file}: the file is empty.");
        }

        Dictionary<string, int> header = records[0].Fields
            .Select((name, index) => (Name: name.Trim(), Index: index))
            .GroupBy(column => column.Name, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First().Index, StringComparer.Ordinal);
        string[] missing = [.. RequiredColumns.Where(column => !header.ContainsKey(column))];
        if (missing.Length > 0)
        {
            throw new FormatException($"{file}: missing columns {string.Join(", ", missing)}.");
        }

        List<ImportRow> rows = [];
        foreach ((int line, string[] fields) in records.Skip(1))
        {
            if (fields.All(string.IsNullOrWhiteSpace))
            {
                continue;
            }

            string Field(string name) => header.TryGetValue(name, out int index) && index < fields.Length ? fields[index] : string.Empty;
            string? Optional(string name) => Field(name) is { Length: > 0 } value ? value : null;
            decimal Number(string name) => decimal.Parse(Field(name), NumberStyles.Number, CultureInfo.InvariantCulture);

            try
            {
                string date = Field("Date (UTC)");
                rows.Add(new ImportRow(
                    file,
                    line,
                    DateOnly.ParseExact(date.Length >= 10 ? date[..10] : date, "yyyy-MM-dd", CultureInfo.InvariantCulture),
                    Field("Vehicle"),
                    Field("Location"),
                    Optional("Station Link"),
                    Optional("Address"),
                    Optional("City"),
                    Optional("State"),
                    Number("Total Cost"),
                    Field("Currency"),
                    Optional("Fuel Type"),
                    Number("Quantity"),
                    Field("Unit"),
                    Number("Unit Price"),
                    Number("Odometer"),
                    Optional("Fuel Economy"),
                    Optional("Fuel Economy Unit"),
                    Field("Fillup").Trim().Equals("Yes", StringComparison.OrdinalIgnoreCase),
                    Optional("Notes")));
            }
            catch (FormatException exception)
            {
                throw new FormatException($"{file} line {line}: {exception.Message}", exception);
            }
        }

        return rows;
    }

    /// <summary>RFC 4180: comma separated, double-quoted fields may hold commas, quotes ("") and line breaks.</summary>
    private static List<(int Line, string[] Fields)> Parse(string text)
    {
        List<(int, string[])> records = [];
        List<string> fields = [];
        StringBuilder field = new();
        bool quoted = false;
        int line = 1;
        int recordLine = 1;

        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            if (quoted)
            {
                if (c == '"' && i + 1 < text.Length && text[i + 1] == '"')
                {
                    field.Append('"');
                    i++;
                }
                else if (c == '"')
                {
                    quoted = false;
                }
                else
                {
                    line += c == '\n' ? 1 : 0;
                    field.Append(c);
                }
            }
            else if (c == '"')
            {
                quoted = true;
            }
            else if (c == ',')
            {
                fields.Add(field.ToString());
                field.Clear();
            }
            else if (c is '\r' or '\n')
            {
                if (c == '\r' && i + 1 < text.Length && text[i + 1] == '\n')
                {
                    i++;
                }

                fields.Add(field.ToString());
                field.Clear();
                records.Add((recordLine, [.. fields]));
                fields.Clear();
                line++;
                recordLine = line;
            }
            else if (c != '﻿' || i != 0)
            {
                field.Append(c);
            }
        }

        if (field.Length > 0 || fields.Count > 0)
        {
            fields.Add(field.ToString());
            records.Add((recordLine, [.. fields]));
        }

        return records;
    }
}
