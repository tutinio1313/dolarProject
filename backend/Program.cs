using System.Net;
using System.Text.Json;
using backend.database;
using backend.database.repository.currency;
using backend.Middleware;
using common.model;
using backend.services.instances;
using backend.services.interfaces;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.DependencyInjection;
using OpenTelemetry.Trace;
using OpenTelemetry.Metrics;
using OpenTelemetry;
using System.ComponentModel.DataAnnotations;

var builder = WebApplication.CreateBuilder(args);


builder.WebHost.ConfigureKestrel(options =>
{
    options.ListenAnyIP(int.Parse(builder.Configuration["http_port"]!));
    options.ListenAnyIP(int.Parse(builder.Configuration["https_port"]!)
    ,options =>
    {
        options.UseHttps( builder.Configuration["ASPNET_CREDENTIAL_FILE_DEFAULT"]!, builder.Configuration["ASPNET_CREDENTIAL_FILE_PASSWORD"]!);
    });
});

builder.Services.AddDbContext<ContainerDbContext>(
    options =>
    {
        options.UseNpgsql(builder.Configuration["CONNECTION_STRING"]);
    }
);



builder.Services.AddHttpClient();
builder.Services.AddScoped<IValkeyService<Exchange>, ValkeyService>();
builder.Services.AddScoped<IDolarService, DolarService>();
builder.Services.AddScoped<ICurrencyRepository, CurrencyRepository>();

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

builder.Services.AddHttpsRedirection(options =>
{
    options.RedirectStatusCode = (int) HttpStatusCode.PermanentRedirect;
    options.HttpsPort = int.Parse(builder.Configuration["https_port"]!);
});

// Add services to the container.
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();
builder.Services.AddControllers();
builder.Services.AddLogging();


builder.Logging.AddOpenTelemetry( options =>
{
    options.IncludeFormattedMessage = true;
    options.IncludeScopes = true;
});

var openTelemetry = builder.Services.AddOpenTelemetry()
    .WithMetrics(
    metrics =>
    {
        metrics.AddAspNetCoreInstrumentation();
        metrics.AddMeter("Microsoft.AspNetCore.Hosting");
        metrics.AddMeter("Microsoft.AspNetCore.Server.Kestrel");
    }
    ).WithTracing( tracer =>
    {
        tracer.AddAspNetCoreInstrumentation();
        tracer.AddHttpClientInstrumentation();

    });

if(!string.IsNullOrEmpty(builder.Configuration["GRAFANA_IP"]))
{
    openTelemetry.UseOtlpExporter();
}

var app = builder.Build();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}


app.UseCors();
app.UseHttpsRedirection();
app.UseHsts();
app.UseRouting();
app.MapControllers();
app.UseMiddleware<RequestLoggingMiddleware>();

app.MapGet("/dolar", async (
    IDolarService service,
    [FromQuery] DateTime? DateLower,
    [FromQuery] DateTime? DateUpper,
    [FromQuery] string? type,
    [FromQuery] int? page,
    [FromQuery] int? amount) =>
{
    if (DateLower.HasValue && DateUpper.HasValue)
    {
        return Results.Ok(await service.GetDataBetweenDates(
            DateLower.Value,
            DateUpper.Value,
            type,
            page ?? 1,
            amount ?? 50
        ));
    }
    return Results.Ok(await service.GetRecentData());
}).WithName("Dolar DB");

app.MapGet("/dolar/history", async (
    IDolarService service,
    [FromQuery] DateTime DateLower,
    [FromQuery] DateTime DateUpper,
    [FromQuery] string? type,
    [FromQuery] int? page,
    [FromQuery] int? amount) =>
{
    return Results.Ok(await service.GetDataBetweenDates(
        DateLower,
        DateUpper,
        type,
        page ?? 1,
        amount ?? 50
    ));
}).WithName("Dolar History");


app.Run();