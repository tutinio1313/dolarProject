using common.model;

namespace worker.helpers;

public class RateHistory
{
    // Keyed by Exchange.Type, which is also the Valkey key.
    private readonly Dictionary<string, Exchange> _latest = [];

    public async Task<IReadOnlyDictionary<string, Exchange>> GetPreviousAsync(IEnumerable<Exchange> exchanges)
    {
        string[] missing = [.. exchanges.Select(e => e.Type).Where(type => !_latest.ContainsKey(type))];

        if (missing.Length > 0)
        {
            foreach (Exchange stored in await ValkeyHelper.GetItemsFromValkey(missing))
            {
                _latest[stored.Type] = stored;
            }
        }

        return _latest;
    }

    public void Update(IEnumerable<Exchange> exchanges)
    {
        foreach (Exchange exchange in exchanges)
        {
            _latest[exchange.Type] = exchange;
        }
    }
}
