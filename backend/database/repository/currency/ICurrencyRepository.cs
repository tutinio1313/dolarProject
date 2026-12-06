using common.model;

namespace backend.database.repository.currency;

public interface ICurrencyRepository
{
    public Task<int> Count();
    public Task<IEnumerable<Exchange>> GetExchangesByDate(DateTime DateLower, DateTime DateUpper, string? type, int page, int amount);
    public Task<IEnumerable<Exchange>> GetLatest();
    public Task<bool> AddRangeAsync(Exchange[] rows);
}