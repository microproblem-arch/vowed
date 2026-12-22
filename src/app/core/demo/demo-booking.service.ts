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
  type PaymentAttempt,
  type WeddingDetails,
} from '../../features/bookings/booking.service';
import { CustomerService } from '../../features/customers/customer.service';
import { PackageService } from '../../features/packages/package.service';

/** The public members of BookingService, so the demo stand-in must keep the same contract. */
type BookingApi = { [K in keyof BookingService]: BookingService[K] };

type DemoEvent = CustomerEvent & { customerId: string; reference: string };

const DAY_MS = 24 * 60 * 60 * 1000;

/** In-memory bookings for the client demo. Changes last until the page is reloaded. */
@Injectable()
export class DemoBookingService implements BookingApi {
  private readonly customers = inject(CustomerService);
  private readonly packages = inject(PackageService);
  private requests: BookingRequest[] = [];
  private events: DemoEvent[] = [];
  private readonly samples = this.addSamples();

  async listRequests(
    filter: BookingFilter,
    offset: number,
  ): Promise<BookingResult<BookingRequestPage>> {
    await this.samples;
    const matching = this.requests.filter(
      (request) =>
        (!filter.status ||
          request.status === filter.status ||
          (filter.status === 'open' && isOpen(request))) &&
        (!filter.customerId || request.customerId === filter.customerId),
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

  async createRequest(
    customerId: string,
    packageId: string,
    details: WeddingDetails,
  ): Promise<BookingResult<string>> {
    await this.samples;
    return this.add(customerId, packageId, details);
  }

  async approveRequest(id: string): Promise<BookingResult<void>> {
    return this.changeOpen(id, { status: 'approved' });
  }

  async resolvePayment(): Promise<BookingResult<void>> {
    return failure('not-found');
  }

  async listPayments(): Promise<BookingResult<PaymentAttempt[]>> {
    return { ok: true, value: [] };
  }

  async correctDetails(id: string, details: WeddingDetails): Promise<BookingResult<void>> {
    return this.changeOpen(id, details);
  }

  async changePackage(id: string, packageId: string): Promise<BookingResult<void>> {
    const agreedPackage = await this.agree(packageId);
    return agreedPackage ? this.changeOpen(id, { agreedPackage }) : failure('package-unavailable');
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
    request: BookingRequest,
    _packageId: string,
    payment: Payment,
  ): Promise<BookingResult<string>> {
    if (this.events.some((event) => event.reference === payment.reference)) {
      return failure('payment-recorded');
    }
    if (request.status !== 'approved') {
      return failure('not-approved');
    }
    const booked = this.changeOpen(request.id, { status: 'booked' });
    if (!booked.ok) {
      return booked;
    }
    const contents = request.agreedPackage!.contents;
    const id = crypto.randomUUID();
    const retentionEnd = Date.parse(request.eventDate) + contents.retentionDays * DAY_MS;
    this.events = [
      {
        id,
        customerId: request.customerId,
        reference: payment.reference,
        eventName: request.eventName,
        eventDate: request.eventDate,
        packageName: contents.name,
        status: 'draft',
        retentionEndsOn: new Date(retentionEnd).toISOString().slice(0, 10),
        paidSen: payment.amountSen,
        isSimulated: false,
        replacesEventId: payment.replacedEventId,
      },
      ...this.events,
    ];
    return { ok: true, value: id };
  }

  async listCustomerEvents(customerId: string): Promise<BookingResult<CustomerEvent[]>> {
    return { ok: true, value: this.events.filter((event) => event.customerId === customerId) };
  }

  /** SAMPLE bookings of the sample customers. */
  private async addSamples(): Promise<void> {
    const details = { venueName: 'Dewan Seri', expectedAttendance: 480 };
    await this.add('c1', 'classic', { ...details, eventName: 'Sanding', eventDate: '2027-09-12' });
    await this.add('c3', 'grand', { ...details, eventName: 'Resepsi', eventDate: '2027-11-20' });
    // This one still needs a review.
    this.requests = this.requests.map((request) =>
      request.customerId === 'c3' ? { ...request, status: 'submitted' } : request,
    );
  }

  private async add(
    customerId: string,
    packageId: string,
    details: WeddingDetails,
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
        customerId,
        customerName: customer.value.fullName,
        customerEmail: customer.value.email,
        customerIsActive: customer.value.isActive,
        status: 'approved',
        createdAt: new Date().toISOString(),
        agreedPackage,
        closingReason: null,
        hasPaymentToReview: false,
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

  private changeOpen(id: string, changes: Partial<BookingRequest>): BookingResult<void> {
    if (!this.requests.some((request) => request.id === id && isOpen(request))) {
      return failure('not-open');
    }
    this.requests = this.requests.map((request) =>
      request.id === id ? { ...request, ...changes } : request,
    );
    return { ok: true, value: undefined };
  }
}

function isOpen(request: BookingRequest): boolean {
  return request.status === 'submitted' || request.status === 'approved';
}

function failure(error: BookingErrorKind): { ok: false; error: BookingErrorKind } {
  return { ok: false, error };
}
