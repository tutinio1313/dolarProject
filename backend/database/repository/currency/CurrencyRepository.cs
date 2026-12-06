using common.model;
using Microsoft.EntityFrameworkCore;

namespace backend.database.repository.currency;

public class CurrencyRepository(ContainerDbContext context) : Repository<Exchange>(context), ICurrencyRepository
{
    public async Task<int> Count() => await CountAsync();

    public async Task<IEnumerable<Exchange>> GetLatest() => await context.Set<Exchange>().GroupBy(x => x.Type).Select(g => g.OrderByDescending(x => x.UpdateTime).FirstOrDefault()).ToListAsync();
    public async Task<IEnumerable<Exchange?>>GetExchangesByDate(DateTime DateLower, DateTime DateUpper, string? type, int page, int amount) => Get(x => x.UpdateTime.Date >= DateLower && x.UpdateTime.Date <= DateUpper ,page, amount)!;
    public async Task<bool> AddRangeAsync(Exchange[] rows) => await AddInRangeAsync(rows);
}