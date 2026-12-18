using FuelTracker.Domain.Entities;
using FuelTracker.Domain.Import;

namespace FuelTracker.Infrastructure.Import;

/// <summary>
/// Matches a row's station to one the user already has, by GasBuddy station id, or by
/// name and address when the row has no station link; otherwise creates it once per import.
/// A match on a merged station lands on the station it was merged into.
/// </summary>
internal sealed class StationResolver
{
    private readonly Dictionary<string, Station> _byAddress;
    private readonly Dictionary<string, Station> _byGasBuddyId;
    private readonly Dictionary<long, Station> _byId;
    private readonly string _userId;

    /// <param name="owned">Every station the user has, merged ones included.</param>
    public StationResolver(string userId, IReadOnlyList<Station> owned)
    {
        _userId = userId;
        _byId = owned.ToDictionary(s => s.Id);
        _byGasBuddyId = owned
            .Where(s => s.GasBuddyStationId is not null)
            .ToDictionary(s => s.GasBuddyStationId!, StringComparer.Ordinal);
        _byAddress = owned
            .Where(s => s.GasBuddyStationId is null)
            .GroupBy(s => AddressKey(s.Name, s.Address, s.City, s.State), StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
    }

    public List<Station> Created { get; } = [];

    public void Assign(Fillup fillup, StationInfo info)
    {
        Dictionary<string, Station> index = info.GasBuddyStationId is null ? _byAddress : _byGasBuddyId;
        string key = info.GasBuddyStationId ?? AddressKey(info.Name, info.Address, info.City, info.State);

        if (!index.TryGetValue(key, out Station? station))
        {
            station = new Station
            {
                UserId = _userId,
                GasBuddyStationId = info.GasBuddyStationId,
                Name = info.Name,
                Address = info.Address,
                City = info.City,
                State = info.State,
            };
            index.Add(key, station);
            Created.Add(station);
        }

        while (station.MergedIntoId is long targetId)
        {
            station = _byId[targetId];
        }

        if (station.Id == 0)
        {
            fillup.Station = station;
        }
        else
        {
            fillup.StationId = station.Id;
        }
    }

    private static string AddressKey(string name, string? address, string? city, string? state) =>
        string.Join('\u001f', name, address, city, state).ToUpperInvariant();
}
