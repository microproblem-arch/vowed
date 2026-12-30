import { Injectable, computed, signal } from '@angular/core';
import type {
  AuthService,
  InvitationResult,
  PasswordResult,
  ReadyAuthState,
} from '../auth/auth.service';
import type { PortalRole } from '../auth/portal-role';
import type { DemoAccess } from './demo-access';

/** The public members of AuthService, so the demo stand-in must keep the same contract. */
type AuthApi = { [K in keyof AuthService]: AuthService[K] };

export const DEMO_ROLE_STORAGE_KEY = 'vowed.demo-role';

export const DEMO_ACCOUNT_NAMES: Record<PortalRole, string> = {
  ADMIN: 'Dua Dara Admin',
  COUPLE: 'Sofea Aziz',
};

/**
 * Simulated sign-in for the client demo. The chosen portal is kept for the browser tab only.
 * It grants no real access: the demo build has no Supabase connection at all.
 */
@Injectable()
export class DemoAuthService implements AuthApi, DemoAccess {
  private readonly role = signal<PortalRole | null>(readStoredRole());

  readonly state = computed<ReadyAuthState>(() => {
    const role = this.role();
    return role
      ? {
          status: 'authorized',
          userId: `demo-${role}`,
          profile: { fullName: DEMO_ACCOUNT_NAMES[role], role },
        }
      : { status: 'signed-out' };
  });

  enter(role: PortalRole): void {
    this.role.set(role);
    storeRole(role);
  }

  whenReady(): Promise<ReadyAuthState> {
    return Promise.resolve(this.state());
  }

  recheck(): Promise<ReadyAuthState> {
    return this.whenReady();
  }

  // Password sign-in and invitations need the real backend, which the demo does not have.
  async signIn(): Promise<ReadyAuthState> {
    return { status: 'unavailable' };
  }

  async verifyInvitation(): Promise<InvitationResult> {
    return 'unavailable';
  }

  async setPassword(): Promise<PasswordResult> {
    return 'unavailable';
  }

  async adoptSession(): Promise<'failed'> {
    return 'failed';
  }

  cancelLogin(): void {
    // Entering the demo takes no time, so there is nothing to cancel.
  }

  async signOut(): Promise<boolean> {
    this.role.set(null);
    storeRole(null);
    return true;
  }
}

function readStoredRole(): PortalRole | null {
  try {
    const stored = sessionStorage.getItem(DEMO_ROLE_STORAGE_KEY);
    return stored === 'ADMIN' || stored === 'COUPLE' ? stored : null;
  } catch {
    return null;
  }
}

function storeRole(role: PortalRole | null): void {
  try {
    if (role) {
      sessionStorage.setItem(DEMO_ROLE_STORAGE_KEY, role);
    } else {
      sessionStorage.removeItem(DEMO_ROLE_STORAGE_KEY);
    }
  } catch {
    // Without storage the demo still works until the page is reloaded.
  }
}
