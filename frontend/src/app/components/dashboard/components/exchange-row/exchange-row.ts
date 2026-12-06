import { Component, input, output, computed } from '@angular/core';
import { ExchangeRate } from '../../../../types/types';

@Component({
  selector: 'app-exchange-row',
  imports: [],
  templateUrl: './exchange-row.html',
  styleUrl: './exchange-row.css',
})
export class ExchangeRow {
  readonly rate = input.required<ExchangeRate>();
  readonly isSelected = input<boolean>(false);
  readonly selected = output<string>();

  protected readonly spread = computed(() => {
    const r = this.rate();
    return Math.max(0, r.venta - r.compra);
  });

  protected readonly formattedUpdate = computed(() => {
    const rawDate = this.rate().fechaActualizacion;
    if (!rawDate) return '';
    try {
      const date = new Date(rawDate);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  });

  onSelect(): void {
    this.selected.emit(this.rate().casa);
  }
}
