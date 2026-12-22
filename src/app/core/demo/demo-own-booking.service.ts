import { Injectable, inject } from '@angular/core';
import type { WeddingDetails } from '../../features/bookings/booking.service';
import { PackageService, type PackageOption } from '../../features/packages/package.service';
import type {
  OnlinePayment,
  OwnBooking,
  OwnBookingErrorKind,
  OwnBookingResult,
  OwnBookingService,
  PaymentStatus,
  SimulatedOutcome,
} from '../../features/payments/own-booking.service';

/** The public members of OwnBookingService, so the demo stand-in must keep the same contract. */
type OwnBookingApi = { [K in keyof OwnBookingService]: OwnBookingService[K] };

type DemoPayment = OnlinePayment & { bookingId: string };

/** In-memory SAMPLE bookings with simulated payments. Changes last until the page is reloaded. */
@Injectable()
export class DemoOwnBookingService implements OwnBookingApi {
  private readonly packages = inject(PackageService);
  private bookings: OwnBooking[] = [
    {
      id: 'demo-booking',
      eventName: 'Sanding',
      eventDate: '2027-09-12',
      venueName: 'Dewan Seri',
      status: 'approved',
      packageName: 'Classic',
      priceSen: 129000,
      canPayOnline: true,
      latestPayment: null,
    },
  ];
  private payments: DemoPayment[] = [];

  async listBookings(): Promise<OwnBookingResult<OwnBooking[]>> {
    return { ok: true, value: this.bookings };
  }

  async listPackages(): Promise<OwnBookingResult<PackageOption[]>> {
    const result = await this.packages.listPackages();
    return result.ok
      ? { ok: true, value: result.value.filter((item) => item.status === 'active') }
      : failure('unavailable');
  }

  /** Nobody approves it in the demo, because the Admin demo has its own bookings. */
  async send(details: WeddingDetails, packageId: string | null): Promise<OwnBookingResult<void>> {
    const packages = await this.listPackages();
    const chosen = packages.ok ? packages.value.find((item) => item.id === packageId) : undefined;
    const { eventName, eventDate, venueName } = details;
    this.bookings = [
      {
        id: crypto.randomUUID(),
        eventName,
        eventDate,
        venueName,
        status: 'submitted',
        packageName: chosen?.name ?? null,
        priceSen: chosen ? (chosen.promoPriceSen ?? chosen.priceSen) : null,
        canPayOnline: false,
        latestPayment: null,
      },
      ...this.bookings,
    ];
    return { ok: true, value: undefined };
  }

  async withdraw(bookingId: string): Promise<OwnBookingResult<void>> {
    this.change(bookingId, { status: 'withdrawn', canPayOnline: false });
    return { ok: true, value: undefined };
  }

  async getPayment(id: string): Promise<OwnBookingResult<OnlinePayment>> {
    const found = this.payments.find((payment) => payment.id === id);
    return found ? { ok: true, value: found } : failure('not-found');
  }

  async start(bookingId: string): Promise<OwnBookingResult<string>> {
    const booking = this.bookings.find((item) => item.id === bookingId);
    if (!booking?.canPayOnline) {
      return failure('not-open');
    }
    const open = this.payments.find(
      (payment) => payment.bookingId === bookingId && payment.status === 'started',
    );
    if (open?.checkoutUrl) {
      return { ok: true, value: open.checkoutUrl };
    }
    const id = crypto.randomUUID();
    const checkoutUrl = `/test-bank/${id}`;
    this.payments = [
      ...this.payments,
      {
        id,
        bookingId,
        eventName: booking.eventName,
        amountSen: booking.priceSen!,
        status: 'started',
        isSimulated: true,
        checkoutUrl,
      },
    ];
    this.change(bookingId, { latestPayment: { id, status: 'started' } });
    return { ok: true, value: checkoutUrl };
  }

  async simulate(
    paymentId: string,
    outcome: SimulatedOutcome,
  ): Promise<OwnBookingResult<PaymentStatus>> {
    const found = this.payments.find((payment) => payment.id === paymentId);
    if (!found) {
      return failure('not-found');
    }
    if (!['started', 'pending'].includes(found.status)) {
      return failure('closed');
    }
    this.payments = this.payments.map((payment) =>
      payment.id === paymentId ? { ...payment, status: outcome } : payment,
    );
    this.change(found.bookingId, {
      status: outcome === 'succeeded' ? 'booked' : 'approved',
      canPayOnline: outcome === 'failed' || outcome === 'cancelled',
      latestPayment: { id: paymentId, status: outcome },
    });
    return { ok: true, value: outcome };
  }

  private change(id: string, changes: Partial<OwnBooking>): void {
    this.bookings = this.bookings.map((item) => (item.id === id ? { ...item, ...changes } : item));
  }
}

function failure(error: OwnBookingErrorKind): { ok: false; error: OwnBookingErrorKind } {
  return { ok: false, error };
}
