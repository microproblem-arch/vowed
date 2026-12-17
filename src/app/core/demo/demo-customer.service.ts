import { Injectable } from '@angular/core';
import {
  CUSTOMER_PAGE_SIZE,
  type CreatedCustomer,
  type Customer,
  type CustomerPage,
  type CustomerResult,
  type CustomerService,
  type NewCustomer,
} from '../../features/customers/customer.service';

/** The public members of CustomerService, so the demo stand-in must keep the same contract. */
type CustomerApi = { [K in keyof CustomerService]: CustomerService[K] };

/** SAMPLE customers for the client demo. Changes last until the page is reloaded. */
const SAMPLE_CUSTOMERS: readonly Customer[] = [
  {
    userId: 'c1',
    email: 'sofea@example.com',
    fullName: 'Sofea Aziz',
    createdAt: '2026-12-02T09:30:00Z',
  },
  {
    userId: 'c2',
    email: 'nurul@example.com',
    fullName: 'Nurul Huda',
    createdAt: '2026-11-28T03:15:00Z',
  },
  {
    userId: 'c3',
    email: 'hakim@example.com',
    fullName: 'Hakim Rahman',
    createdAt: '2026-11-21T07:45:00Z',
  },
  {
    userId: 'c4',
    email: 'aisyah@example.com',
    fullName: 'Aisyah Kamal',
    createdAt: '2026-08-14T02:00:00Z',
  },
  {
    userId: 'c5',
    email: 'najwa@example.com',
    fullName: 'Najwa Rahim',
    createdAt: '2026-07-03T05:20:00Z',
  },
];

/** In-memory customer management for the client demo. It never calls a backend. */
@Injectable()
export class DemoCustomerService implements CustomerApi {
  private customers: Customer[] = [...SAMPLE_CUSTOMERS];

  async listCustomers(offset: number): Promise<CustomerResult<CustomerPage>> {
    const page = this.customers.slice(offset, offset + CUSTOMER_PAGE_SIZE);
    return {
      ok: true,
      value: { customers: page, hasNextPage: offset + CUSTOMER_PAGE_SIZE < this.customers.length },
    };
  }

  async getCustomer(customerId: string): Promise<CustomerResult<Customer>> {
    const customer = this.customers.find((candidate) => candidate.userId === customerId);
    return customer ? { ok: true, value: customer } : { ok: false, error: { kind: 'not-found' } };
  }

  async updateCustomerName(
    customerId: string,
    fullName: string,
  ): Promise<CustomerResult<Customer>> {
    const found = await this.getCustomer(customerId);
    if (!found.ok) {
      return found;
    }
    const updated = { ...found.value, fullName };
    this.customers = this.customers.map((customer) =>
      customer.userId === customerId ? updated : customer,
    );
    return { ok: true, value: updated };
  }

  async createCustomer(customer: NewCustomer): Promise<CustomerResult<CreatedCustomer>> {
    const email = customer.email.toLowerCase();
    if (this.customers.some((existing) => existing.email === email)) {
      return { ok: false, error: { kind: 'email-exists' } };
    }
    const created: Customer = {
      userId: crypto.randomUUID(),
      email,
      fullName: customer.fullName,
      createdAt: new Date().toISOString(),
    };
    this.customers = [created, ...this.customers];
    return { ok: true, value: { customer: created, invitationStatus: 'invited' } };
  }
}
