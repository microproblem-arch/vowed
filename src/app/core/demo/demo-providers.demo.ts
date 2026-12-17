import type { Provider } from '@angular/core';
import { CustomerService } from '../../features/customers/customer.service';
import { AuthService } from '../auth/auth.service';
import { DEMO_ACCESS } from './demo-access';
import { DemoAuthService } from './demo-auth.service';
import { DemoCustomerService } from './demo-customer.service';

/** Replaces Supabase-backed services with in-browser stand-ins for the client demo. */
export const DEMO_PROVIDERS: Provider[] = [
  DemoAuthService,
  { provide: AuthService, useExisting: DemoAuthService },
  { provide: DEMO_ACCESS, useExisting: DemoAuthService },
  { provide: CustomerService, useClass: DemoCustomerService },
];
