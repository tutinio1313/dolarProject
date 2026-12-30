using worker.helpers;

var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddSingleton<TelegramService>();
builder.Services.AddSingleton<RateHistory>();
builder.Services.AddHostedService<Worker>();

var host = builder.Build();
host.Run();
