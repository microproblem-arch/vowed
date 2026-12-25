import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { LanguageService } from '../../core/i18n/language.service';
import { coupleNames } from '../../core/models/wedding-event.model';
import { formatPhone, whatsappUrl } from '../../core/phone';
import { EventCatalogService } from '../../core/services/event-catalog.service';
import { LanguageSwitchComponent } from '../../shared/ui/language-switch.component';
import { injectWhatsappNumber } from '../settings/whatsapp-number';
import { injectPublicText } from './public-text';

@Component({
  imports: [LanguageSwitchComponent, RouterLink, RouterOutlet],
  host: { '[attr.lang]': 'language.current()' },
  templateUrl: './public-layout.component.html',
  styleUrl: './public-layout.component.scss',
})
export class PublicLayoutComponent {
  protected readonly language = inject(LanguageService);
  protected readonly text = injectPublicText();
  protected readonly whatsappNumber = injectWhatsappNumber();
  protected readonly contact = computed(() => {
    const number = this.whatsappNumber();
    return number
      ? {
          label: `WhatsApp ${formatPhone(number)}`,
          url: whatsappUrl(number, this.text().packages.whatsappMessage),
        }
      : null;
  });
  protected readonly menuOpen = signal(false);
  protected readonly demoEvent = inject(EventCatalogService).events[0];
  protected readonly demoNames = coupleNames(this.demoEvent);
  protected readonly year = new Date().getFullYear();

  constructor() {
    // The public site is English until the visitor chooses, whichever event they opened before.
    this.language.setDefault('en');
  }

  protected closeMenuWithKeyboard(toggle: HTMLButtonElement): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
      toggle.focus();
    }
  }
}
