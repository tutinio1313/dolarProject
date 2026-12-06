import { Component, inject, signal } from '@angular/core';
import { DolarService } from '../../services/dolar.service';

@Component({
  selector: 'app-optimization-panel',
  imports: [],
  templateUrl: './optimization-panel.html',
  styleUrl: './optimization-panel.css'
})
export class OptimizationPanel {
  protected readonly dolarService = inject(DolarService);
  protected readonly isDetailsOpen = signal<boolean>(false);
  protected readonly isConfigOpen = signal<boolean>(false);

  toggleDetails(): void {
    this.isDetailsOpen.update((open) => !open);
  }

  toggleConfig(): void {
    this.isConfigOpen.update((open) => !open);
  }

  updateBackendUrl(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input && input.value) {
      this.dolarService.setBackendUrl(input.value);
    }
  }
}
