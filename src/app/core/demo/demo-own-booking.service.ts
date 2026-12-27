import { Injectable, inject } from '@angular/core';
import { AddonService, type AddonOption } from '../../features/addons/addon.service';
import type { NewBooking } from '../../features/bookings/booking.service';
import {
  PackageService,
  currentPriceSen,
  type PublicPackage,
} from '../../features/packages/package.service';
import type {
  OwnBooking,
  OwnBookingErrorKind,
  OwnBookingResult,
  OwnBookingService,
} from '../../features/payments/own-booking.service';
import { SAMPLE_ADDON_LINES } from './demo-addon.service';
import { demoReference } from './demo-reference';

/** The public members of OwnBookingService, so the demo stand-in must keep the same contract. */
type OwnBookingApi = { [K in keyof OwnBookingService]: OwnBookingService[K] };

/** In-memory SAMPLE bookings. Changes last until the page is reloaded. */
@Injectable()
export class DemoOwnBookingService implements OwnBookingApi {
  private readonly packages = inject(PackageService);
  private readonly addons = inject(AddonService);
  private bookings: OwnBooking[] = [
    {
      id: 'demo-booking',
      reference: demoReference(1),
      eventName: 'Sanding',
      eventDate: '2027-09-12',
      venueName: 'Dewan Seri',
      status: 'approved',
      packageName: 'Classic',
      priceSen: 129000,
      printedInvitations: 20,
      storageGb: 15,
      addons: SAMPLE_ADDON_LINES,
      totalSen: 133000,
      approvedTotalSen: 133000,
      customerUpdateNeeded: false,
    },
  ];

  async listBookings(): Promise<OwnBookingResult<OwnBooking[]>> {
    return { ok: true, value: this.bookings };
  }

  async listPackages(): Promise<OwnBookingResult<PublicPackage[]>> {
    const result = await this.packages.listPackages();
    return result.ok
      ? { ok: true, value: result.value.filter((item) => item.status === 'active') }
      : failure('unavailable');
  }

  async listAddons(): Promise<OwnBookingResult<AddonOption[]>> {
    const result = await this.addons.listAddons();
    return result.ok
      ? { ok: true, value: result.value.filter((item) => item.status === 'active') }
      : failure('unavailable');
  }

  /** Nobody approves it in the demo, because the Admin demo has its own bookings. */
  async send(booking: NewBooking): Promise<OwnBookingResult<string>> {
    const packages = await this.listPackages();
    const chosen = packages.ok && packages.value.find((item) => item.id === booking.packageId);
    if (!chosen) {
      return failure('offer-changed');
    }
    const { eventName, eventDate, venueName, addons, totalSen } = booking;
    const id = crypto.randomUUID();
    this.bookings = [
      {
        id,
        reference: demoReference(this.bookings.length + 1),
        eventName,
        eventDate,
        venueName,
        status: 'submitted',
        packageName: chosen.name,
        priceSen: currentPriceSen(chosen),
        printedInvitations: chosen.printedInvitations,
        storageGb: chosen.storageGb,
        addons: [...addons],
        totalSen,
        approvedTotalSen: null,
        customerUpdateNeeded: false,
      },
      ...this.bookings,
    ];
    return { ok: true, value: id };
  }

  async withdraw(bookingId: string): Promise<OwnBookingResult<void>> {
    this.bookings = this.bookings.map((item) =>
      item.id === bookingId ? { ...item, status: 'withdrawn' } : item,
    );
    return { ok: true, value: undefined };
  }
}

function failure(error: OwnBookingErrorKind): { ok: false; error: OwnBookingErrorKind } {
  return { ok: false, error };
}
