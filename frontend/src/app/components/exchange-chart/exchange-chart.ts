import {
  Component,
  ElementRef,
  viewChild,
  inject,
  afterNextRender,
  DestroyRef,
  effect
} from '@angular/core';
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  Title,
  CategoryScale,
  Tooltip,
  Legend,
  Filler,
  BarController,
  BarElement,
  ChartConfiguration
} from 'chart.js';
import { DolarService } from '../../services/dolar.service';

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  Title,
  CategoryScale,
  Tooltip,
  Legend,
  Filler,
  BarController,
  BarElement
);

@Component({
  selector: 'app-exchange-chart',
  imports: [],
  templateUrl: './exchange-chart.html',
  styleUrl: './exchange-chart.css'
})
export class ExchangeChart {
  protected readonly dolarService = inject(DolarService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('chartCanvas');
  private chartInstance: Chart | null = null;
  private isBrowserReady = false;

  constructor() {
    afterNextRender(() => {
      this.isBrowserReady = true;
      this.renderOrUpdateChart();
    });

    // Reactively update chart when data or mode changes
    effect(() => {
      // Track signals
      this.dolarService.displayHistory();
      this.dolarService.chartMode();
      this.dolarService.comparisonData();
      this.dolarService.selectedType();

      if (this.isBrowserReady) {
        this.renderOrUpdateChart();
      }
    });

    this.destroyRef.onDestroy(() => {
      if (this.chartInstance) {
        this.chartInstance.destroy();
        this.chartInstance = null;
      }
    });
  }

  private renderOrUpdateChart(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;

    if (this.chartInstance) {
      this.chartInstance.destroy();
      this.chartInstance = null;
    }

    const mode = this.dolarService.chartMode();
    const config = mode === 'trend'
      ? this.buildTrendConfig()
      : mode === 'comparison'
      ? this.buildComparisonConfig()
      : this.buildSpreadConfig();

    this.chartInstance = new Chart(canvas, config);
  }

  private buildTrendConfig(): ChartConfiguration {
    const history = this.dolarService.displayHistory();
    const labels = history.map((h) => h.fecha);
    const sellData = history.map((h) => h.venta);
    const buyData = history.map((h) => h.compra);
    const currencyName = this.dolarService.selectedRate()?.nombre ?? 'USD';

    return {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: `${currencyName} Venta`,
            data: sellData,
            borderColor: '#38bdf8',
            backgroundColor: 'rgba(56, 189, 248, 0.15)',
            borderWidth: 2,
            pointRadius: labels.length > 40 ? 1 : 3,
            pointHoverRadius: 6,
            fill: true,
            tension: 0.25
          },
          {
            label: `${currencyName} Compra`,
            data: buyData,
            borderColor: '#34d399',
            backgroundColor: 'rgba(52, 211, 153, 0.05)',
            borderWidth: 2,
            pointRadius: labels.length > 40 ? 1 : 3,
            pointHoverRadius: 6,
            fill: false,
            tension: 0.25
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              color: '#94a3b8',
              font: { family: 'inherit', size: 12 }
            }
          },
          tooltip: {
            callbacks: {
              label: (context) => ` ${context.dataset.label}: $${(context.parsed.y ?? 0).toLocaleString('es-AR')}`
            }
          }
        },
        scales: {
          x: {
            grid: {
              color: 'rgba(148, 163, 184, 0.1)'
            },
            ticks: {
              color: '#94a3b8',
              maxRotation: 45,
              maxTicksLimit: 10
            }
          },
          y: {
            grid: {
              color: 'rgba(148, 163, 184, 0.1)'
            },
            ticks: {
              color: '#94a3b8',
              callback: (val) => `$${Number(val).toLocaleString('es-AR')}`
            }
          }
        }
      }
    };
  }

  private buildComparisonConfig(): ChartConfiguration {
    const data = this.dolarService.comparisonData();
    const labels = data.map((d) => d.name);
    const buyValues = data.map((d) => d.buy);
    const sellValues = data.map((d) => d.sell);

    return {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Compra ($ARS)',
            data: buyValues,
            backgroundColor: '#34d399',
            borderRadius: 6
          },
          {
            label: 'Venta ($ARS)',
            data: sellValues,
            backgroundColor: '#38bdf8',
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            labels: { color: '#94a3b8' }
          },
          tooltip: {
            callbacks: {
              label: (context) => ` ${context.dataset.label}: $${(context.parsed.y ?? 0).toLocaleString('es-AR')}`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: '#94a3b8' }
          },
          y: {
            grid: { color: 'rgba(148, 163, 184, 0.1)' },
            ticks: {
              color: '#94a3b8',
              callback: (val) => `$${Number(val).toLocaleString('es-AR')}`
            }
          }
        }
      }
    };
  }

  private buildSpreadConfig(): ChartConfiguration {
    const data = this.dolarService.comparisonData();
    const labels = data.map((d) => d.name);
    const spreads = data.map((d) => d.spread);

    return {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Spread Brecha (Venta - Compra)',
            data: spreads,
            backgroundColor: '#f59e0b',
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            labels: { color: '#94a3b8' }
          },
          tooltip: {
            callbacks: {
              label: (context) => ` Brecha: $${(context.parsed.y ?? 0).toLocaleString('es-AR')}`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: '#94a3b8' }
          },
          y: {
            grid: { color: 'rgba(148, 163, 184, 0.1)' },
            ticks: {
              color: '#94a3b8',
              callback: (val) => `$${Number(val).toLocaleString('es-AR')}`
            }
          }
        }
      }
    };
  }
}
