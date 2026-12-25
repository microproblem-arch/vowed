import type { Provider } from '@angular/core';
import { AddonService } from '../../features/addons/addon.service';
import { BookingService } from '../../features/bookings/booking.service';
import { CoupleAlbumService } from '../../features/couple/couple-album.service';
import { CoupleEventService } from '../../features/couple/couple-event.service';
import { CustomerService } from '../../features/customers/customer.service';
import { EventService } from '../../features/events/event.service';
import { GUEST_API } from '../../features/guest/guest-api';
import { SampleGuestApi } from '../../features/guest/sample-guest-api.service';
import { PackageService } from '../../features/packages/package.service';
import { OwnBookingService } from '../../features/payments/own-booking.service';
import { SettingsService } from '../../features/settings/settings.service';
import { AuthService } from '../auth/auth.service';
import { DEMO_ACCESS } from './demo-access';
import { DemoAddonService } from './demo-addon.service';
import { DemoAuthService } from './demo-auth.service';
import { DemoBookingService } from './demo-booking.service';
import { DemoCoupleAlbumService } from './demo-couple-album.service';
import { DemoCoupleEventService } from './demo-couple-event.service';
import { DemoCustomerService } from './demo-customer.service';
import { DemoEventService } from './demo-event.service';
import { DemoPackageService } from './demo-package.service';
import { DemoOwnBookingService } from './demo-own-booking.service';
import { DemoSettingsService } from './demo-settings.service';

/** Replaces Supabase-backed services with in-browser stand-ins for the client demo. */
export const DEMO_PROVIDERS: Provider[] = [
  DemoAuthService,
  { provide: AuthService, useExisting: DemoAuthService },
  { provide: DEMO_ACCESS, useExisting: DemoAuthService },
  { provide: CustomerService, useClass: DemoCustomerService },
  { provide: PackageService, useClass: DemoPackageService },
  { provide: AddonService, useClass: DemoAddonService },
  { provide: SettingsService, useClass: DemoSettingsService },
  DemoEventService,
  { provide: EventService, useExisting: DemoEventService },
  { provide: BookingService, useClass: DemoBookingService },
  { provide: OwnBookingService, useClass: DemoOwnBookingService },
  { provide: CoupleEventService, useClass: DemoCoupleEventService },
  { provide: CoupleAlbumService, useClass: DemoCoupleAlbumService },
  // Only the sample events exist here, so any other link is unavailable.
  { provide: GUEST_API, useExisting: SampleGuestApi },
];
