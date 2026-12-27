import { ChangeDetectionStrategy, Component, inject, input, resource } from '@angular/core';
import { DEMO_ACCESS } from '../../core/demo/demo-access';
import { formatRm } from '../../core/models/booking.model';
import { WEDDING_THEME_NAMES } from '../../core/models/wedding-event.model';
import { whatsappUrl } from '../../core/phone';
import { IconComponent } from '../../shared/ui/icon.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { type AddonEntry, addonEntries } from '../addons/addon-entries';
import { currentPriceSen, type PublicPackage } from '../packages/package.service';
import { OwnBookingService } from '../payments/own-booking.service';
import { type AdvertisedFeature, injectPublicText } from './public-text';

/** The packages and add-ons on sale, with their current prices. */
@Component({
  selector: 'app-public-offers',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, SampleBadgeComponent],
  templateUrl: './public-offers.component.html',
  styleUrl: './public-offers.component.scss',
})
export class PublicOffersComponent {
  /** Without a number, the packages show no WhatsApp link. */
  readonly whatsappNumber = input<string | null>();

  private readonly bookings = inject(OwnBookingService);
  protected readonly text = injectPublicText();
  protected readonly isDemo = inject(DEMO_ACCESS, { optional: true }) !== null;
  protected readonly formatRm = formatRm;
  protected readonly currentPriceSen = currentPriceSen;

  /** Null when either list could not be loaded, so visitors never see half an offer. */
  protected readonly offers = resource({
    loader: async () => {
      const [packages, addons] = await Promise.all([
        this.bookings.listPackages(),
        this.bookings.listAddons(),
      ]);
      return packages.ok && addons.ok
        ? { packages: packages.value, addons: addonEntries(addons.value) }
        : null;
    },
  });

  protected featuresOf({ features }: PublicPackage): string[] {
    const labels = this.text().packages.features;
    return (Object.keys(labels) as AdvertisedFeature[])
      .filter((feature) => features.includes(feature))
      .map((feature) => labels[feature]);
  }

  protected themesOf({ themes }: PublicPackage): string {
    return themes.map((theme) => WEDDING_THEME_NAMES[theme]).join(', ');
  }

  protected enquiryUrl({ name }: PublicPackage): string | null {
    const number = this.whatsappNumber();
    return number ? whatsappUrl(number, this.text().packages.packageMessage(name)) : null;
  }
}
