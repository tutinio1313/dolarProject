using backend.database.repository.currency;
using common.model;
using backend.services.interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.database;

public static class ApplyMigration
{
    //private static readonly ILogger<ApplyMigration> logger;
    public static async Task<bool> Apply(IApplicationBuilder app, IConfiguration config)
    {
        using IServiceScope scope = app.ApplicationServices.CreateScope();
        ContainerDbContext context = scope.ServiceProvider.GetRequiredService<ContainerDbContext>();

        IEnumerable<string> pendingMigrations = await context.Database.GetPendingMigrationsAsync();
        bool migrationsApplied = pendingMigrations.Any();
        if(migrationsApplied)
        {
            Console.WriteLine("Applying migration.");
            await context.Database.MigrateAsync();
        }
        else
        {
            Console.WriteLine("No need to apply migrations.");
        }

        await PopulateData(
            config,
            scope.ServiceProvider.GetRequiredService<IApiService>(),
            scope.ServiceProvider.GetRequiredService<ICurrencyRepository>());

        return migrationsApplied;
    }

    public static async Task PopulateData(IConfiguration configuration, IApiService service, ICurrencyRepository repository)
    {
        string? url = configuration["HISTORIC_USD_API_URL"];

        if(await repository.Count() != 0)
        {
            return;
        }

        if(string.IsNullOrWhiteSpace(url))
        {
            Console.WriteLine("Skipping initial data load because HISTORIC_USD_API_URL is not configured.");
            return;
        }

        HistoricExchange[] historicResult = await service.PingAPIHistorical();
        List<Exchange> rows = new();
        foreach (var item in historicResult)
        {
            if(item.Type is null || item.Buy is null || item.Sell is null || item.UpdateTime is null)
            {
                continue;
            }

            rows.Add(new()
            {
                ID = Guid.NewGuid().ToString(),
                ExchangeID = "USD",
                Type = item.Type,
                Buy = item.Buy.Value,
                Sell = item.Sell.Value,
                Name = USDName(item.Type),
                UpdateTime = item.UpdateTime.Value.ToDateTime(TimeOnly.MinValue).ToUniversalTime()
            });
        }

        if(rows.Count == 0)
        {
            Console.WriteLine("No usable historic rows were returned; the database remains empty.");
            return;
        }

        await repository.AddRangeAsync([.. rows]);
        Console.WriteLine($"Loaded {rows.Count} historic rows into the database.");
    }

    private static string USDName(string type)
    {
        switch (type.ToLower())
        {
            case "contadoconliqui":
                return "Contado con liquidación";
            
            default:
                return string.Concat(type.ToUpper()[0], type.Substring(1));
        }
    } 
    
}