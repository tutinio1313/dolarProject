export interface ExchangeRate {
  casa: string;
  nombre: string;
  compra: number;
  venta: number;
  fechaActualizacion: string;
  moneda: string;
  variacion24h?: number;
}

export interface HistoricalRate {
  fecha: string;
  compra: number;
  venta: number;
}

export type TimeRange = '7d' | '30d' | '90d' | '1y';

export type ChartMode = 'trend' | 'comparison' | 'spread';

export type DataSourceType = '.NET Backend (Valkey/PostgreSQL)' | 'DolarApi (Fallback)' | 'Offline Synthetic Data';

export interface DataOptimizationMetrics {
  rawPoints: number;
  optimizedPoints: number;
  rawBytesEstimated: number;
  optimizedBytesEstimated: number;
  savingsPercentage: number;
  cacheHits: number;
  networkRequests: number;
  lastFetchDurationMs: number;
  isDownsampled: boolean;
  cacheTtlSeconds: number;
}
