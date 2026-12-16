using backend.database;
using Microsoft.EntityFrameworkCore;

namespace backend.Helper;

public class DatabaseCheck : IDatabaseCheck
{
    private readonly ContainerDbContext _context;

    public DatabaseCheck(ContainerDbContext context)
    {
        _context = context;
    }

    public async Task CheckMigrations()
    {
        await _context.Database.MigrateAsync();
    }
}