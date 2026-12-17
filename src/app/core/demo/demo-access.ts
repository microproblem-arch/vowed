import { InjectionToken } from '@angular/core';
import type { PortalRole } from '../auth/portal-role';

/** Lets the login page open a portal without a password. Provided only in the demo build. */
export interface DemoAccess {
  enter(role: PortalRole): void;
}

export const DEMO_ACCESS = new InjectionToken<DemoAccess>('Demo access');
