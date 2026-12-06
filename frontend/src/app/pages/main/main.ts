import { Component, inject, computed } from '@angular/core';
import { Dashboard } from '../../components/dashboard/dashboard';
import { ExchangeChart } from '../../components/exchange-chart/exchange-chart';
import { OptimizationPanel } from '../../components/optimization-panel/optimization-panel';
import { DolarService } from '../../services/dolar.service';

@Component({
  selector: 'app-main',
  imports: [Dashboard, ExchangeChart, OptimizationPanel],
  templateUrl: './main.html',
  styleUrl: './main.css',
})
export class Main {
  protected readonly dolarService = inject(DolarService);

  protected readonly chartSubtitle = computed(() => {
    if (this.dolarService.chartMode() === 'trend') {
      const rate = this.dolarService.selectedRate();
      return `${rate ? rate.nombre : 'USD'} Trend`;
    }
    return this.dolarService.chartMode() === 'comparison'
      ? 'Cross-Market Comparison'
      : 'Spread (Brecha) Analysis';
  });
}
