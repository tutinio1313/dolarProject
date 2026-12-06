import { Component, inject } from '@angular/core';
import { DolarService } from '../../services/dolar.service';

@Component({
  selector: 'app-nav-bar',
  imports: [],
  templateUrl: './nav-bar.html',
  styleUrl: './nav-bar.css',
})
export class NavBar {
  protected readonly dolarService = inject(DolarService);
}
