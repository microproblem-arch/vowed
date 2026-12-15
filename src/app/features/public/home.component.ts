import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EventCatalogService } from '../../core/services/event-catalog.service';

@Component({
  imports: [RouterLink],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  protected readonly sampleEvent = inject(EventCatalogService).events[0];

  protected readonly themes = [
    { name: 'Ivory Botanical', image: '/images/ivory-botanical-frame.png' },
    { name: 'Olive & Silk', image: '/images/olive-silk-floral-backdrop.png' },
    { name: 'Champagne Floral', image: '/images/moody-champagne-floral.png' },
  ];
}
