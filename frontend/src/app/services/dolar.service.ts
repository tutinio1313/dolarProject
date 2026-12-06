import { Injectable, inject, signal, computed, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom, of, catchError } from 'rxjs';
import {
  ChartMode,
  DataOptimizationMetrics,
  DataSourceType,
  ExchangeRate,
  HistoricalRate,
  TimeRange
} from '../types/types';

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

@Injectable({
  providedIn: 'root'
})
export class DolarService {
  private readonly http = inject(HttpClient);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  // Backend .NET Endpoints & Fallbacks
  readonly backendUrl = signal<string>('http://localhost:1331');
  readonly isBackendConnected = signal<boolean | null>(null);
  readonly dataSource = signal<DataSourceType>('.NET Backend (Valkey/PostgreSQL)');
  readonly lastBackendError = signal<string | null>(null);

  // Fallback public APIs (in case backend is starting up or database has not seeded yet)
  private readonly DOLAR_API_URL = 'https://dolarapi.com/v1/dolares';
  private readonly HISTORY_API_BASE = 'https://api.argentinadatos.com/v1/cotizaciones/dolares';

  // State Signals
  readonly rates = signal<ExchangeRate[]>([]);
  readonly selectedType = signal<string>('blue');
  readonly timeRange = signal<TimeRange>('30d');
  readonly chartMode = signal<ChartMode>('trend');
  readonly isOptimizationEnabled = signal<boolean>(true);
  readonly autoRefresh = signal<boolean>(false);
  readonly isLoading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  // In-memory Cache & Metrics
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly CACHE_TTL_MS = 60 * 1000; // 60 seconds

  readonly metrics = signal<DataOptimizationMetrics>({
    rawPoints: 0,
    optimizedPoints: 0,
    rawBytesEstimated: 0,
    optimizedBytesEstimated: 0,
    savingsPercentage: 0,
    cacheHits: 0,
    networkRequests: 0,
    lastFetchDurationMs: 0,
    isDownsampled: true,
    cacheTtlSeconds: 60
  });

  // Raw fetched history
  readonly rawHistory = signal<HistoricalRate[]>([]);

  // Derived: Current selected rate
  readonly selectedRate = computed(() => {
    const list = this.rates();
    const type = this.selectedType();
    return list.find((r) => r.casa === type) ?? list[0] ?? null;
  });

  // Derived: Optimized or Raw history based on optimization toggle
  readonly displayHistory = computed(() => {
    const raw = this.rawHistory();
    const optimize = this.isOptimizationEnabled();

    if (!optimize || raw.length <= 30) {
      return raw;
    }

    return this.downsampleData(raw, 30);
  });

  // Derived: Cross-market Comparison Data for Chart.js
  readonly comparisonData = computed(() => {
    return this.rates().map((rate) => ({
      name: rate.nombre,
      buy: rate.compra,
      sell: rate.venta,
      spread: Math.max(0, rate.venta - rate.compra)
    }));
  });

  constructor() {
    if (this.isBrowser) {
      this.fetchLatestRates();
      this.fetchHistoricalRates();
      this.setupAutoRefresh();
    } else {
      // During SSR prerender, populate with initial structure safely without blocking network
      this.rates.set(this.getFallbackRates());
      this.rawHistory.set(this.generateHistoricalSeries('blue', 30));
    }
  }

  /**
   * Set the .NET Backend URL dynamically
   */
  setBackendUrl(url: string): void {
    const sanitized = url.trim().replace(/\/+$/, '');
    this.backendUrl.set(sanitized);
    this.cache.clear();
    this.fetchLatestRates();
    this.fetchHistoricalRates();
  }

  /**
   * Fetch latest exchange rates from .NET Backend (with Valkey/PostgreSQL) and fallback
   */
  async fetchLatestRates(): Promise<void> {
    if (!this.isBrowser) return;

    const cacheKey = `latest_rates_${this.backendUrl()}`;
    const cached = this.getFromCache<ExchangeRate[]>(cacheKey);

    if (cached) {
      this.rates.set(cached);
      this.incrementCacheHit();
      return;
    }

    this.isLoading.set(true);
    this.error.set(null);
    const startTime = performance.now();

    try {
      // 1. Attempt primary call to .NET Backend: GET http://localhost:1331/dolar
      const backendEndpoint = `${this.backendUrl()}/dolar`;
      const backendResponse = await firstValueFrom(
        this.http.get<ExchangeRate[]>(backendEndpoint).pipe(
          catchError(() => {
            // Also try relative /dolar if angular dev proxy is active
            return this.http.get<ExchangeRate[]>('/dolar').pipe(catchError(() => of(null)));
          })
        )
      );

      if (backendResponse && Array.isArray(backendResponse) && backendResponse.length > 0) {
        this.rates.set(backendResponse);
        this.saveToCache(cacheKey, backendResponse);
        this.isBackendConnected.set(true);
        this.dataSource.set('.NET Backend (Valkey/PostgreSQL)');
        this.lastBackendError.set(null);

        const duration = Math.round(performance.now() - startTime);
        this.recordNetworkCall(duration);
        return;
      }

      // If backend responded with empty or was unreachable:
      this.isBackendConnected.set(false);
      this.lastBackendError.set(
        `.NET Backend at ${this.backendUrl()} returned no data or is starting up. Connected to fallback.`
      );

      // 2. Fallback to live public API
      const fallbackApiResponse = await firstValueFrom(
        this.http.get<ExchangeRate[]>(this.DOLAR_API_URL).pipe(
          catchError(() => of(null))
        )
      );

      if (fallbackApiResponse && fallbackApiResponse.length > 0) {
        this.rates.set(fallbackApiResponse);
        this.saveToCache(cacheKey, fallbackApiResponse);
        this.dataSource.set('DolarApi (Fallback)');
      } else {
        // 3. Fallback to local offline dataset
        const fallback = this.getFallbackRates();
        this.rates.set(fallback);
        this.dataSource.set('Offline Synthetic Data');
      }

      const duration = Math.round(performance.now() - startTime);
      this.recordNetworkCall(duration);
    } catch {
      this.isBackendConnected.set(false);
      const fallback = this.getFallbackRates();
      this.rates.set(fallback);
      this.dataSource.set('Offline Synthetic Data');
      this.error.set('Using offline exchange rates due to network limitation.');
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Fetch historical series for selected exchange type and date range
   * Attempts .NET Backend history query first, then fallbacks.
   */
  async fetchHistoricalRates(): Promise<void> {
    if (!this.isBrowser) return;

    const type = this.selectedType();
    const range = this.timeRange();
    const cacheKey = `history_${type}_${range}_${this.backendUrl()}`;

    const cached = this.getFromCache<HistoricalRate[]>(cacheKey);
    if (cached) {
      this.rawHistory.set(cached);
      this.updateOptimizationMetrics(cached);
      this.incrementCacheHit();
      return;
    }

    this.isLoading.set(true);
    const startTime = performance.now();
    const days = this.daysForRange(range);

    const now = new Date();
    const lowerDate = new Date();
    lowerDate.setDate(now.getDate() - days);

    try {
      let history: HistoricalRate[] | null = null;

      // 1. Try .NET Backend history endpoint: GET /dolar?DateLower=...&DateUpper=...&type=...
      const backendHistoryUrl = `${this.backendUrl()}/dolar`;
      const params = new HttpParams()
        .set('DateLower', lowerDate.toISOString())
        .set('DateUpper', now.toISOString())
        .set('type', type)
        .set('page', '1')
        .set('amount', days.toString());

      const backendHistoryResponse = await firstValueFrom(
        this.http.get<Array<{ fechaActualizacion?: string; fecha?: string; compra: number; venta: number }>>(
          backendHistoryUrl,
          { params }
        ).pipe(
          catchError(() => of(null))
        )
      );

      if (
        backendHistoryResponse &&
        Array.isArray(backendHistoryResponse) &&
        backendHistoryResponse.length > 0
      ) {
        history = backendHistoryResponse.map((item) => ({
          fecha: (item.fechaActualizacion || item.fecha || '').split('T')[0],
          compra: item.compra,
          venta: item.venta
        }));
      }

      // 2. If backend has no historical records yet, query historical provider API
      if (!history || history.length === 0) {
        const url = `${this.HISTORY_API_BASE}/${type}`;
        const rawResult = await firstValueFrom(
          this.http.get<Array<{ fecha: string; compra: number; venta: number }>>(url).pipe(
            catchError(() => of(null))
          )
        );

        if (rawResult && Array.isArray(rawResult) && rawResult.length > 0) {
          history = rawResult
            .slice(-days)
            .map((item) => ({
              fecha: item.fecha,
              compra: item.compra,
              venta: item.venta
            }));
        } else {
          // 3. Fallback to synthetic historical simulation
          history = this.generateHistoricalSeries(type, days);
        }
      }

      this.rawHistory.set(history);
      this.saveToCache(cacheKey, history);
      this.updateOptimizationMetrics(history);

      const duration = Math.round(performance.now() - startTime);
      this.recordNetworkCall(duration);
    } catch {
      const fallbackHistory = this.generateHistoricalSeries(type, days);
      this.rawHistory.set(fallbackHistory);
      this.updateOptimizationMetrics(fallbackHistory);
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Toggle optimization (downsampling)
   */
  toggleOptimization(): void {
    this.isOptimizationEnabled.update((val) => !val);
    this.updateOptimizationMetrics(this.rawHistory());
  }

  /**
   * Select a currency type (e.g. blue, oficial, bolsa, contadoconli, cripto)
   */
  selectType(type: string): void {
    if (this.selectedType() !== type) {
      this.selectedType.set(type);
      this.fetchHistoricalRates();
    }
  }

  /**
   * Set chart timeframe (7d, 30d, 90d, 1y)
   */
  setTimeRange(range: TimeRange): void {
    if (this.timeRange() !== range) {
      this.timeRange.set(range);
      this.fetchHistoricalRates();
    }
  }

  /**
   * Set chart display mode (trend, comparison, spread)
   */
  setChartMode(mode: ChartMode): void {
    this.chartMode.set(mode);
  }

  /**
   * Toggle automatic live polling
   */
  toggleAutoRefresh(): void {
    this.autoRefresh.update((v) => !v);
  }

  /**
   * In-memory TTL Cache get
   */
  private getFromCache<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;

    const isExpired = Date.now() - entry.timestamp > this.CACHE_TTL_MS;
    if (isExpired) {
      this.cache.delete(key);
      return null;
    }

    return entry.data as T;
  }

  /**
   * In-memory TTL Cache save
   */
  private saveToCache<T>(key: string, data: T): void {
    this.cache.set(key, {
      data,
      timestamp: Date.now()
    });
  }

  private incrementCacheHit(): void {
    this.metrics.update((m) => ({
      ...m,
      cacheHits: m.cacheHits + 1
    }));
  }

  private recordNetworkCall(durationMs: number): void {
    this.metrics.update((m) => ({
      ...m,
      networkRequests: m.networkRequests + 1,
      lastFetchDurationMs: durationMs
    }));
  }

  /**
   * Downsamples timeseries to target length using Largest-Triangle-Three-Buckets (LTTB)
   */
  private downsampleData(data: HistoricalRate[], threshold: number): HistoricalRate[] {
    if (data.length <= threshold || threshold <= 2) {
      return data;
    }

    const sampled: HistoricalRate[] = [];
    const every = (data.length - 2) / (threshold - 2);

    let a = 0;
    sampled.push(data[a]);

    for (let i = 0; i < threshold - 2; i++) {
      let avgX = 0;
      let avgY = 0;
      let avgRangeStart = Math.floor((i + 1) * every) + 1;
      let avgRangeEnd = Math.floor((i + 2) * every) + 1;
      avgRangeEnd = avgRangeEnd < data.length ? avgRangeEnd : data.length;

      const avgRangeLength = avgRangeEnd - avgRangeStart;
      for (; avgRangeStart < avgRangeEnd; avgRangeStart++) {
        avgX += avgRangeStart;
        avgY += data[avgRangeStart].venta;
      }
      avgX /= avgRangeLength;
      avgY /= avgRangeLength;

      let rangeOffs = Math.floor(i * every) + 1;
      const rangeTo = Math.floor((i + 1) * every) + 1;

      const pointAX = a;
      const pointAY = data[a].venta;

      let maxArea = -1;
      let maxAreaPoint = rangeOffs;

      for (; rangeOffs < rangeTo; rangeOffs++) {
        const area = Math.abs(
          (pointAX - avgX) * (data[rangeOffs].venta - pointAY) -
          (pointAX - rangeOffs) * (avgY - pointAY)
        ) * 0.5;

        if (area > maxArea) {
          maxArea = area;
          maxAreaPoint = rangeOffs;
        }
      }

      sampled.push(data[maxAreaPoint]);
      a = maxAreaPoint;
    }

    sampled.push(data[data.length - 1]);
    return sampled;
  }

  private updateOptimizationMetrics(raw: HistoricalRate[]): void {
    const rawCount = raw.length;
    const isOpt = this.isOptimizationEnabled();
    const optCount = isOpt && rawCount > 30 ? 30 : rawCount;

    const BYTES_PER_POINT = 58;
    const rawBytes = rawCount * BYTES_PER_POINT;
    const optBytes = optCount * BYTES_PER_POINT;
    const savings = rawBytes > 0 ? Math.round(((rawBytes - optBytes) / rawBytes) * 100) : 0;

    this.metrics.update((m) => ({
      ...m,
      rawPoints: rawCount,
      optimizedPoints: optCount,
      rawBytesEstimated: rawBytes,
      optimizedBytesEstimated: optBytes,
      savingsPercentage: savings,
      isDownsampled: isOpt
    }));
  }

  private daysForRange(range: TimeRange): number {
    switch (range) {
      case '7d': return 7;
      case '30d': return 30;
      case '90d': return 90;
      case '1y': return 365;
    }
  }

  private setupAutoRefresh(): void {
    if (typeof window === 'undefined') return;

    setInterval(() => {
      if (this.autoRefresh() && document.visibilityState === 'visible') {
        this.fetchLatestRates();
      }
    }, 15000);
  }

  private getFallbackRates(): ExchangeRate[] {
    const now = new Date().toISOString();
    return [
      { casa: 'oficial', nombre: 'Oficial', compra: 1045, venta: 1085, fechaActualizacion: now, moneda: 'USD', variacion24h: 0.1 },
      { casa: 'blue', nombre: 'Blue', compra: 1210, venta: 1230, fechaActualizacion: now, moneda: 'USD', variacion24h: -0.4 },
      { casa: 'bolsa', nombre: 'Bolsa (MEP)', compra: 1195, venta: 1205, fechaActualizacion: now, moneda: 'USD', variacion24h: 0.2 },
      { casa: 'contadoconli', nombre: 'CCL', compra: 1225, venta: 1235, fechaActualizacion: now, moneda: 'USD', variacion24h: 0.5 },
      { casa: 'tarjeta', nombre: 'Tarjeta', compra: 1715, venta: 1740, fechaActualizacion: now, moneda: 'USD', variacion24h: 0.1 },
      { casa: 'mayorista', nombre: 'Mayorista', compra: 1030, venta: 1040, fechaActualizacion: now, moneda: 'USD', variacion24h: 0.05 },
      { casa: 'cripto', nombre: 'Cripto', compra: 1230, venta: 1245, fechaActualizacion: now, moneda: 'USD', variacion24h: -0.2 }
    ];
  }

  private generateHistoricalSeries(type: string, days: number): HistoricalRate[] {
    const rates: HistoricalRate[] = [];
    const basePrices: Record<string, number> = {
      blue: 1230,
      oficial: 1085,
      bolsa: 1205,
      contadoconli: 1235,
      tarjeta: 1740,
      cripto: 1245,
      mayorista: 1040
    };

    const currentPrice = basePrices[type] ?? 1200;
    const now = new Date();

    let currentVenta = currentPrice * (1 - days * 0.001);
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(now);
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];

      const change = (Math.random() - 0.48) * 6;
      currentVenta = Math.round((currentVenta + change) * 10) / 10;
      const currentCompra = Math.round((currentVenta * 0.98) * 10) / 10;

      rates.push({
        fecha: dateStr,
        compra: currentCompra,
        venta: currentVenta
      });
    }

    return rates;
  }
}
