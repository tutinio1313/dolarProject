using common.model;

namespace backend.services.interfaces;

public interface IDolarService
{
    public Task<IEnumerable<Exchange>> GetRecentData();
    public Task<IEnumerable<Exchange>> GetDataBetweenDates(DateTime DateLower, DateTime DateUpper, string? type, int page, int amount);

    
}