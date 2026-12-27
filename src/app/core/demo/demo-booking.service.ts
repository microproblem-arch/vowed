import { Injectable, inject } from '@angular/core';
import {
  BOOKING_PAGE_SIZE,
  type AgreedPackage,
  type BookingErrorKind,
  type BookingFilter,
  type BookingRequest,
  type BookingRequestPage,
  type BookingResult,
  type BookingService,
  type CustomerEvent,
  type Payment,
  type NewBooking,
  type BookingDetails,
} from '../../features/bookings/booking.service';
import type { HistoryEntry } from '../../features/events/event.service';
import { CustomerService } from '../../features/customers/customer.service';
import { PackageService } from '../../features/packages/package.service';
import type { AddonLine } from '../../features/addons/addon-validation';
import { SAMPLE_ADDON_LINES } from './demo-addon.service';
import { DemoEventService } from './demo-event.service';
import { demoReference } from './demo-reference';

/** The public members of BookingService, so the demo stand-in must keep the same contract. */
type BookingApi = { [K in keyof BookingService]: BookingService[K] };

/** In-memory bookings for the client demo. Changes last until the page is reloaded. */
@Injectable()
export class DemoBookingService implements BookingApi {
  private readonly customers = inject(CustomerService);
  private readonly packages = inject(PackageService);
  private readonly events = inject(DemoEventService);
  private requests: BookingRequest[] = [];
  private readonly samples = this.addSamples();

  async listRequests(
    filter: BookingFilter,
    offset: number,
  ): Promise<BookingResult<BookingRequestPage>> {
    await this.samples;
    const wanted = withoutSeparators(filter.reference ?? '');
    const matching = this.requests.filter(
      (request) =>
        (!filter.status ||
          request.status === filter.status ||
          (filter.status === 'open' && isOpen(request))) &&
        (!filter.customerId || request.customerId === filter.customerId) &&
        withoutSeparators(request.reference).includes(wanted),
    );
    const end = offset + BOOKING_PAGE_SIZE;
    return {
      ok: true,
      value: { requests: matching.slice(offset, end), hasNextPage: matching.length > end },
    };
  }

  async getRequest(id: string): Promise<BookingResult<BookingRequest>> {
    await this.samples;
    const found = this.requests.find((request) => request.id === id);
    return found ? { ok: true, value: found } : failure('not-found');
  }

  async createRequest(customerId: string, booking: NewBooking): Promise<BookingResult<string>> {
    await this.samples;
    return this.add(customerId, booking);
  }

  async approveRequest(
    { id, totalSen, customerUpdateNeeded }: BookingRequest,
    customerInformed: boolean,
  ): Promise<BookingResult<void>> {
    return customerUpdateNeeded && !customerInformed
      ? failure('customer-not-informed')
      : this.changeOpen(id, {
          status: 'approved',
          approvedTotalSen: totalSen,
          customerUpdateNeeded: false,
        });
  }

  async correctDetails(id: string, details: BookingDetails): Promise<BookingResult<void>> {
    return this.changeOpen(id, details);
  }

  async changePackage(id: string, packageId: string): Promise<BookingResult<void>> {
    const agreedPackage = await this.agree(packageId);
    return agreedPackage ? this.changeOffer(id, { agreedPackage }) : failure('package-unavailable');
  }

  async correctAddons(id: string, addons: readonly AddonLine[]): Promise<BookingResult<void>> {
    return this.changeOffer(id, { addons: [...addons] });
  }

  async closeRequest(
    id: string,
    action: 'decline' | 'cancel',
    reason: string,
  ): Promise<BookingResult<void>> {
    const status = action === 'decline' ? 'declined' : 'cancelled';
    return this.changeOpen(id, { status, closingReason: reason });
  }

  async confirmPayment(
    reviewed: BookingRequest,
    payment: Payment,
    customerInformed: boolean,
  ): Promise<BookingResult<string>> {
    const request = this.requests.find(({ id }) => id === reviewed.id);
    if (!request) {
      return failure('not-found');
    }
    if (this.events.hasPayment(payment.reference)) {
      return failure('payment-recorded');
    }
    if (request.status !== 'approved') {
      return failure('not-approved');
    }
    if (request.customerUpdateNeeded && !customerInformed) {
      return failure('customer-not-informed');
    }
    if (payment.amountSen !== request.totalSen) {
      return failure('amount-mismatch');
    }
    const eventId = crypto.randomUUID();
    const booked = this.changeOpen(request.id, {
      status: 'booked',
      eventId,
      customerUpdateNeeded: false,
    });
    if (!booked.ok) {
      return booked;
    }
    this.events.addBooked(eventId, request, payment);
    return { ok: true, value: eventId };
  }

  async listCustomerEvents(customerId: string): Promise<BookingResult<CustomerEvent[]>> {
    return { ok: true, value: this.events.ofCustomer(customerId) };
  }

  /** The demo keeps no booking history. */
  async listHistory(): Promise<BookingResult<HistoryEntry[]>> {
    return { ok: true, value: [] };
  }

  /** SAMPLE bookings of the sample customers. */
  private async addSamples(): Promise<void> {
    const shared = {
      venueName: 'Dewan Seri',
      expectedAttendance: 480,
      contactPhone: '60123456789',
      totalSen: 0,
    };
    await this.add('c1', {
      ...shared,
      packageId: 'classic',
      eventName: 'Sanding',
      eventDate: '2027-09-12',
      addons: SAMPLE_ADDON_LINES,
    });
    await this.add('c3', {
      ...shared,
      packageId: 'grand',
      eventName: 'Resepsi',
      eventDate: '2027-11-20',
      addons: [],
    });
    // This one still needs a review.
    this.requests = this.requests.map((request) =>
      request.customerId === 'c3'
        ? { ...request, status: 'submitted', approvedTotalSen: null }
        : request,
    );
  }

  private async add(
    customerId: string,
    { packageId, addons, ...details }: NewBooking,
  ): Promise<BookingResult<string>> {
    const [customer, agreedPackage] = await Promise.all([
      this.customers.getCustomer(customerId),
      this.agree(packageId),
    ]);
    if (!customer.ok) {
      return failure('not-found');
    }
    if (!agreedPackage) {
      return failure('package-unavailable');
    }
    const id = crypto.randomUUID();
    this.requests = [
      {
        ...details,
        id,
        reference: demoReference(this.requests.length + 1),
        customerId,
        customerName: customer.value.fullName,
        customerEmail: customer.value.email,
        customerIsActive: customer.value.isActive,
        status: 'approved',
        createdAt: new Date().toISOString(),
        eventId: null,
        agreedPackage,
        addons: [...addons],
        totalSen: totalOf(agreedPackage, addons),
        approvedTotalSen: totalOf(agreedPackage, addons),
        customerUpdateNeeded: false,
        version: 'demo',
        closingReason: null,
      },
      ...this.requests,
    ];
    return { ok: true, value: id };
  }

  private async agree(packageId: string): Promise<AgreedPackage | null> {
    const found = await this.packages.getPackage(packageId);
    return found.ok && found.value.status !== 'inactive'
      ? { priceSen: found.value.priceSen, contents: found.value }
      : null;
  }

  /** Another package or other add-ons. A changed total ends the approval, as in the database. */
  private changeOffer(
    id: string,
    changes: Pick<BookingRequest, 'agreedPackage'> | Pick<BookingRequest, 'addons'>,
  ): BookingResult<void> {
    const result = this.changeOpen(id, { ...changes, customerUpdateNeeded: true });
    const changed = this.requests.find((request) => request.id === id);
    return result.ok && changed?.totalSen !== changed?.approvedTotalSen
      ? this.changeOpen(id, { status: 'submitted' })
      : result;
  }

  private changeOpen(id: string, changes: Partial<BookingRequest>): BookingResult<void> {
    if (!this.requests.some((request) => request.id === id && isOpen(request))) {
      return failure('not-open');
    }
    this.requests = this.requests.map((request) => {
      if (request.id !== id) {
        return request;
      }
      const changed = { ...request, ...changes };
      const { agreedPackage, addons } = changed;
      return { ...changed, totalSen: agreedPackage && totalOf(agreedPackage, addons) };
    });
    return { ok: true, value: undefined };
  }
}

function totalOf(agreed: AgreedPackage, addons: readonly AddonLine[]): number {
  return addons.reduce((total, line) => total + line.totalSen, agreed.priceSen);
}

/** Spaces, hyphens and case do not matter in a search. */
function withoutSeparators(reference: string): string {
  return reference.replace(/[\s-]/g, '').toUpperCase();
}

function isOpen(request: BookingRequest): boolean {
  return request.status === 'submitted' || request.status === 'approved';
}

function failure(error: BookingErrorKind): { ok: false; error: BookingErrorKind } {
  return { ok: false, error };
}
