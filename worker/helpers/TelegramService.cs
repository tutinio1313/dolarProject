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
        string? botToken = Environment.GetEnvironmentVariable("TELEGRAM_BOT_TOKEN");
        string? chatId = Environment.GetEnvironmentVariable("TELEGRAM_CHAT_ID");

        if (string.IsNullOrWhiteSpace(botToken) || string.IsNullOrWhiteSpace(chatId))
        {
            logger.LogWarning(
                $"Telegram notification skipped because TELEGRAM_BOT_TOKEN {string.IsNullOrWhiteSpace(botToken)} or TELEGRAM_CHAT_ID {string.IsNullOrWhiteSpace(chatId)} is not configured.");
            return false;
        }

        IReadOnlyCollection<Exchange> exchangeList = exchanges as IReadOnlyCollection<Exchange> ?? [.. exchanges];
        if (exchangeList.Count == 0)
        {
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

    // Telegram HTML cannot color text, so the movement is shown with emoji.
    private static string Marker(float current, float? previous)
    {
        if (previous is null)
        {
            return string.Empty;
        }

        // Compare at the precision the message displays.
        return Math.Round(current, 2).CompareTo(Math.Round(previous.Value, 2)) switch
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
