import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { WeddingTheme, coupleNames } from '../../core/models/wedding-event.model';
import { whatsappUrl } from '../../core/phone';
import { EventCatalogService } from '../../core/services/event-catalog.service';
import { IconComponent, IconName } from '../../shared/ui/icon.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { injectWhatsappNumber } from '../settings/whatsapp-number';
import { PublicOffersComponent } from './public-offers.component';
import { injectPublicText } from './public-text';

const SAMPLE_PHOTOS = [
  '/images/vowed/sample-photo-a.webp',
  '/images/vowed/sample-photo-b.webp',
  '/images/vowed/sample-photo-d.webp',
  '/images/vowed/sample-photo-c.webp',
  '/images/vowed/sample-photo-b.webp',
];

/** Icons for the feature cards, in the order of the feature text. */
const FEATURE_ICONS: readonly IconName[] = [
  'mail',
  'share',
  'camera',
  'flip',
  'album',
  'wishes',
  'check',
];

@Component({
  imports: [IconComponent, PublicOffersComponent, RouterLink, SampleBadgeComponent],
  templateUrl: './home.component.html',
  styleUrls: ['./home-hero.scss', './home.component.scss'],
})
export class HomeComponent {
  protected readonly text = injectPublicText();
  protected readonly whatsappNumber = injectWhatsappNumber();
  protected readonly enquiryUrl = computed(() => {
    const number = this.whatsappNumber();
    return number ? whatsappUrl(number, this.text().packages.whatsappMessage) : null;
  });
  private readonly events = inject(EventCatalogService).events;
  protected readonly sampleEvent = this.events[0];
  protected readonly sampleCoupleNames = coupleNames(this.sampleEvent);
  protected readonly albumPhotos = SAMPLE_PHOTOS;
  protected readonly phonePhotos = [...SAMPLE_PHOTOS, ...SAMPLE_PHOTOS].slice(0, 9);
  protected readonly featureIcons = FEATURE_ICONS;
  /** One sample invitation per theme, so each theme card opens a real demo. */
  protected readonly themes = (['glasshouse', 'rose', 'ivory'] as const).map(
    (theme: WeddingTheme) => ({
      theme,
      event: this.events.find((event) => event.theme === theme),
    }),
  );
}
