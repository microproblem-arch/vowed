import { Injectable, inject } from '@angular/core';
import type {
  BookingRequest,
  CustomerEvent,
  EventStatus,
  Payment,
} from '../../features/bookings/booking.service';
import {
  EVENT_PAGE_SIZE,
  type AdminEvent,
  type EventDetails,
  type EventErrorKind,
  type EventFilter,
  type EventPage,
  type EventPurchase,
  type EventResult,
  type EventService,
  type EventStage,
  type Extension,
  type HistoryEntry,
} from '../../features/events/event.service';
import { PackageService } from '../../features/packages/package.service';
import { addDays, todayInMalaysia } from '../business-date';

/** The public members of EventService, so the demo stand-in must keep the same contract. */
type EventApi = { [K in keyof EventService]: EventService[K] };

interface DemoEvent {
  event: AdminEvent;
  purchases: EventPurchase[];
  history: HistoryEntry[];
}

/** In-memory paid events for the client demo. Changes last until the page is reloaded. */
@Injectable()
export class DemoEventService implements EventApi {
  private readonly packages = inject(PackageService);
  private nextHistoryId = 1;
  private items: DemoEvent[] = [sampleEvent()];

  async listEvents(filter: EventFilter | null, offset: number): Promise<EventResult<EventPage>> {
    const matching = this.items
      .map(({ event }) => event)
      .filter(
        ({ stage }) =>
          !filter ||
          stage === filter ||
          (filter === 'current' && (stage === 'draft' || stage === 'published')),
      );
    const end = offset + EVENT_PAGE_SIZE;
    return {
      ok: true,
      value: { events: matching.slice(offset, end), hasNextPage: matching.length > end },
    };
  }

  async getEvent(id: string): Promise<EventResult<AdminEvent>> {
    const found = this.find(id);
    return found ? { ok: true, value: found.event } : failure('not-found');
  }

  async listPurchases(id: string): Promise<EventResult<EventPurchase[]>> {
    return { ok: true, value: this.find(id)?.purchases ?? [] };
  }

  async listHistory(id: string): Promise<EventResult<HistoryEntry[]>> {
    return { ok: true, value: this.find(id)?.history ?? [] };
  }

  async correctDetails(id: string, details: EventDetails): Promise<EventResult<void>> {
    const { eventName, venueName, expectedAttendance } = details;
    return this.change(id, 'event_corrected', { eventName, venueName, expectedAttendance });
  }

  async moveDate(id: string, eventDate: string, reason: string): Promise<EventResult<void>> {
    return this.change(id, 'event_date_changed', { eventDate }, reason);
  }

  async extend(id: string, extension: Extension, reason: string): Promise<EventResult<void>> {
    return this.change(id, 'event_extended', extension, reason);
  }

  async upgrade(
    id: string,
    packageId: string,
    payment: Pick<Payment, 'amountSen' | 'reference' | 'paidOn'>,
  ): Promise<EventResult<void>> {
    const [found, chosen] = [this.find(id), await this.packages.getPackage(packageId)];
    if (!found || !chosen.ok) {
      return failure(found ? 'package-unavailable' : 'not-found');
    }
    if (this.hasPayment(payment.reference)) {
      return failure('payment-recorded');
    }
    const { event } = found;
    const { name, printedInvitations, uploadDays, retentionDays, storageGb, features } =
      chosen.value;
    const result = this.change(id, 'event_upgraded', {
      packageName: name,
      printedInvitations: Math.max(event.printedInvitations, printedInvitations),
      uploadDays: Math.max(event.uploadDays, uploadDays),
      retentionDays: Math.max(event.retentionDays, retentionDays),
      storageGb: Math.max(event.storageGb, storageGb),
      features: [...new Set([...event.features, ...features])],
    });
    if (result.ok) {
      this.addPurchase(id, 'upgrade', name, payment);
    }
    return result;
  }

  async correctPayment(
    purchaseId: string,
    payment: Pick<Payment, 'reference' | 'paidOn'>,
    reason: string,
  ): Promise<EventResult<void>> {
    const found = this.items.find(({ purchases }) => purchases.some(({ id }) => id === purchaseId));
    if (!found) {
      return failure('not-found');
    }
    const { reference, paidOn: purchasedOn } = payment;
    this.items = this.items.map((item) =>
      item === found
        ? {
            ...item,
            purchases: item.purchases.map((purchase) =>
              purchase.id === purchaseId ? { ...purchase, reference, purchasedOn } : purchase,
            ),
          }
        : item,
    );
    this.log(found.event.id, 'payment_corrected', reason);
    return { ok: true, value: undefined };
  }

  async cancel(id: string, reason: string): Promise<EventResult<void>> {
    return this.change(id, 'event_cancelled', { stage: 'cancelled' }, reason);
  }

  async saveNote(id: string, note: string): Promise<EventResult<void>> {
    this.items = this.items.map((item) =>
      item.event.id === id ? { ...item, event: { ...item.event, internalNote: note } } : item,
    );
    return { ok: true, value: undefined };
  }

  hasPayment(reference: string): boolean {
    return this.items.some(({ purchases }) =>
      purchases.some((purchase) => purchase.reference === reference),
    );
  }

  addBooked(id: string, request: BookingRequest, payment: Payment): void {
    const contents = request.agreedPackage!.contents;
    const event: AdminEvent = {
      ...sampleEvent().event,
      id,
      customerId: request.customerId,
      customerName: request.customerName,
      customerEmail: request.customerEmail,
      customerIsActive: request.customerIsActive,
      bookingRequestId: request.id,
      eventName: request.eventName,
      eventDate: request.eventDate,
      venueName: request.venueName,
      expectedAttendance: request.expectedAttendance,
      packageName: contents.name,
      printedInvitations: contents.printedInvitations,
      uploadDays: contents.uploadDays,
      retentionDays: contents.retentionDays,
      features: contents.features,
      storageGb: contents.storageGb,
    };
    this.items = [{ event: withDeadlines(event), purchases: [], history: [] }, ...this.items];
    this.addPurchase(id, 'package', contents.name, payment);
    this.log(id, 'event_booked');
  }

  ofCustomer(customerId: string): CustomerEvent[] {
    return this.items
      .filter(({ event }) => event.customerId === customerId)
      .map(({ event, purchases }) => ({
        id: event.id,
        eventName: event.eventName,
        eventDate: event.eventDate,
        packageName: event.packageName,
        status: STATUS_OF_STAGE[event.stage],
        retentionEndsOn: event.retentionEndsOn,
        paidSen: purchases.reduce((total, { amountSen }) => total + amountSen, 0),
        isSimulated: false,
      }));
  }

  private find(id: string): DemoEvent | undefined {
    return this.items.find(({ event }) => event.id === id);
  }

  private change(
    id: string,
    action: string,
    changes: Partial<AdminEvent>,
    reason: string | null = null,
  ): EventResult<void> {
    const found = this.find(id);
    if (!found || found.event.stage === 'cancelled') {
      return failure(found ? 'closed' : 'not-found');
    }
    this.items = this.items.map((item) =>
      item === found ? { ...item, event: withDeadlines({ ...item.event, ...changes }) } : item,
    );
    this.log(id, action, reason);
    return { ok: true, value: undefined };
  }

  private log(id: string, action: string, reason: string | null = null): void {
    const entry: HistoryEntry = {
      id: this.nextHistoryId++,
      action,
      actorName: 'Demo Admin',
      reason,
      changes: [],
      createdAt: new Date().toISOString(),
      customerInformed: false,
    };
    this.items = this.items.map((item) =>
      item.event.id === id ? { ...item, history: [entry, ...item.history] } : item,
    );
  }

  private addPurchase(
    id: string,
    kind: EventPurchase['kind'],
    packageName: string,
    payment: Pick<Payment, 'amountSen' | 'reference' | 'paidOn'>,
  ): void {
    const purchase: EventPurchase = {
      id: crypto.randomUUID(),
      kind,
      packageName,
      amountSen: payment.amountSen,
      reference: payment.reference,
      purchasedOn: payment.paidOn,
      isOnline: false,
      isSimulated: false,
    };
    this.items = this.items.map((item) =>
      item.event.id === id ? { ...item, purchases: [...item.purchases, purchase] } : item,
    );
  }
}

const STATUS_OF_STAGE: Record<EventStage, EventStatus> = {
  draft: 'draft',
  published: 'published',
  ended: 'completed',
  cancelled: 'cancelled',
};

/** SAMPLE event of a sample customer. */
function sampleEvent(): DemoEvent {
  const event = withDeadlines({
    id: 'demo-event',
    customerId: 'c1',
    customerName: 'Sofea Aziz',
    customerEmail: 'sofea@example.com',
    customerIsActive: true,
    bookingRequestId: null,
    replacesEventId: null,
    replacedByEventId: null,
    slug: null,
    eventName: 'Nikah',
    eventDate: '2027-09-05',
    startTime: null,
    venueName: 'Masjid Wilayah',
    expectedAttendance: 150,
    brideName: null,
    groomName: null,
    packageName: 'Intimate',
    printedInvitations: 0,
    uploadDays: 3,
    retentionDays: 30,
    features: ['invitation', 'camera', 'wishes'],
    uploadsEndOn: '',
    retentionEndsOn: '',
    keptUploadsEndOn: null,
    keptRetentionEndsOn: null,
    stage: 'draft',
    storageGb: 5,
    internalNote: '',
  });
  const purchase: EventPurchase = {
    id: 'demo-purchase',
    kind: 'package',
    packageName: 'Intimate',
    amountSen: 69000,
    reference: 'DEMO-NIKAH',
    purchasedOn: todayInMalaysia(),
    isOnline: false,
    isSimulated: false,
  };
  return { event, purchases: [purchase], history: [] };
}

function withDeadlines(event: AdminEvent): AdminEvent {
  return {
    ...event,
    uploadsEndOn: addDays(event.eventDate, event.uploadDays),
    retentionEndsOn: addDays(event.eventDate, event.retentionDays),
  };
}

function failure(error: EventErrorKind): { ok: false; error: EventErrorKind } {
  return { ok: false, error };
}
