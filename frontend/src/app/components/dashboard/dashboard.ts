import { Component, inject } from '@angular/core';
import { DolarService } from '../../services/dolar.service';
import { ExchangeRow } from './components/exchange-row/exchange-row';

@Component({
  selector: 'app-dashboard',
  imports: [ExchangeRow],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard {
  protected readonly dolarService = inject(DolarService);

  onSelectRate(casa: string): void {
    this.dolarService.selectType(casa);
  }
}
