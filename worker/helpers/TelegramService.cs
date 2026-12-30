using System.Globalization;
using System.Net;
using System.Text;
using common.model;
using Telegram.Bot;
using Telegram.Bot.Types.Enums;

namespace worker.helpers;

public class TelegramService(ILogger<TelegramService> logger)
{
    private TelegramBotClient? _botClient;
    private string? _configuredToken;

    public async Task<bool> SendExchangeRatesAsync(
        IEnumerable<Exchange> exchanges,
        IReadOnlyDictionary<string, Exchange> previous,
        CancellationToken cancellationToken = default)
    {
        IReadOnlyCollection<Exchange> exchangeList = exchanges as IReadOnlyCollection<Exchange> ?? [.. exchanges];

        // All is true for an empty list, so this also covers having nothing to send.
        if (exchangeList.All(exchange => IsUnchanged(exchange, previous)))
        {
            logger.LogInformation("Telegram notification skipped because no exchange rate changed.");
            return false;
        }

        string? botToken = Environment.GetEnvironmentVariable("TELEGRAM_BOT_TOKEN");
        string? chatId = Environment.GetEnvironmentVariable("TELEGRAM_CHAT_ID");

        if (string.IsNullOrWhiteSpace(botToken) || string.IsNullOrWhiteSpace(chatId))
        {
            logger.LogWarning(
                $"Telegram notification skipped because TELEGRAM_BOT_TOKEN {string.IsNullOrWhiteSpace(botToken)} or TELEGRAM_CHAT_ID {string.IsNullOrWhiteSpace(chatId)} is not configured.");
            return false;
        }

        try
        {
            TelegramBotClient client = GetOrCreateClient(botToken);
            string message = FormatExchangeRatesMessage(exchangeList, previous);

            await client.SendMessage(
                chatId: chatId,
                text: message,
                parseMode: ParseMode.Html,
                cancellationToken: cancellationToken);

            logger.LogInformation("Exchange rates notification sent to Telegram.");
            return true;
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Failed to send exchange rates notification to Telegram.");
            return false;
        }
    }

    private TelegramBotClient GetOrCreateClient(string botToken)
    {
        if (_botClient is null || !string.Equals(_configuredToken, botToken, StringComparison.Ordinal))
        {
            _botClient = new TelegramBotClient(botToken);
            _configuredToken = botToken;
        }

        return _botClient;
    }

    // Compare at the precision the message displays.
    private static int Compare(float current, float previous) =>
        Math.Round(current, 2).CompareTo(Math.Round(previous, 2));

    // A rate with no previous value counts as changed.
    private static bool IsUnchanged(Exchange exchange, IReadOnlyDictionary<string, Exchange> previous) =>
        previous.TryGetValue(exchange.Type, out Exchange? last)
        && Compare(exchange.Buy, last.Buy) == 0
        && Compare(exchange.Sell, last.Sell) == 0;

    // Telegram HTML cannot color text, so the movement is shown with emoji.
    private static string Marker(float current, float? previous)
    {
        if (previous is null)
        {
            return string.Empty;
        }

        return Compare(current, previous.Value) switch
        {
            > 0 => " 🟢",
            < 0 => " 🔴",
            _ => " ⚪"
        };
    }

    private static string FormatExchangeRatesMessage(
        IReadOnlyCollection<Exchange> exchanges,
        IReadOnlyDictionary<string, Exchange> previous)
    {
        StringBuilder sb = new();
        sb.AppendLine("<b>Latest Exchange Rates</b>");

        DateTime latestUpdate = exchanges.Max(e => e.UpdateTime).ToUniversalTime().AddHours(-3);
        sb.AppendLine($"<i>Updated: {latestUpdate.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture)} (UTC-3)</i>");
        sb.AppendLine();

        foreach (Exchange exchange in exchanges)
        {
            string name = WebUtility.HtmlEncode(exchange.Name);
            string code = WebUtility.HtmlEncode(exchange.ExchangeID);
            string buy = exchange.Buy.ToString("N2", CultureInfo.InvariantCulture);
            string sell = exchange.Sell.ToString("N2", CultureInfo.InvariantCulture);

            previous.TryGetValue(exchange.Type, out Exchange? last);
            string buyMarker = Marker(exchange.Buy, last?.Buy);
            string sellMarker = Marker(exchange.Sell, last?.Sell);

            sb.AppendLine($"• <b>{name}</b> ({code}): Buy <code>{buy}</code>{buyMarker} | Sell <code>{sell}</code>{sellMarker}");
        }

        return sb.ToString().TrimEnd();
    }
}
