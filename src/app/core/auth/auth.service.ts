import { DestroyRef, Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  filter,
  firstValueFrom,
  of,
  shareReplay,
  startWith,
  Subject,
  switchMap,
  timer,
} from 'rxjs';
import { CREATE_ACTIVATION_CLIENT, SUPABASE_CLIENT } from '../supabase/supabase-client';
import type { PortalRole } from './portal-role';

export type ReadyAuthState =
  | { status: 'signed-out' }
  | { status: 'denied' }
  | { status: 'unavailable' }
  | { status: 'authorized'; profile: { fullName: string; role: PortalRole } };

type AuthState = ReadyAuthState | { status: 'checking' };
type SignInResult = ReadyAuthState | { status: 'invalid-credentials' | 'deactivated' };
export type InvitationResult = 'verified' | 'invalid-link' | 'not-customer' | 'unavailable';
export type PasswordResult = 'saved' | 'weak-password' | 'too-long' | 'unavailable';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly client = this.connect();
  private readonly createActivationClient = inject(CREATE_ACTIVATION_CLIENT);
  // The invited customer's session while their password is being set.
  private activation: SupabaseClient | null = null;
  private readonly userChanges = new Subject<string | null>();
  private readonly states = this.userChanges.pipe(
    switchMap((userId) => {
      if (!userId) {
        return of<AuthState>({ status: 'signed-out' });
      }

      // Supabase auth callbacks must return before making another call through the SDK.
      return timer(0).pipe(
        switchMap(() => this.fetchProfile(userId)),
        startWith<AuthState>({ status: 'checking' }),
      );
    }),
    startWith<AuthState>({ status: this.client ? 'checking' : 'unavailable' }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly state = toSignal(this.states, { requireSync: true });

  constructor() {
    if (this.client) {
      const { data } = this.client.auth.onAuthStateChange((_, session) => {
        this.userChanges.next(session?.user.id ?? null);
      });
      inject(DestroyRef).onDestroy(() => data.subscription.unsubscribe());
    }
  }

  whenReady(): Promise<ReadyAuthState> {
    return firstValueFrom(this.states.pipe(filter((state) => state.status !== 'checking')));
  }

  async signIn(email: string, password: string): Promise<SignInResult> {
    if (!this.client) {
      return { status: 'unavailable' };
    }

    try {
      const { error } = await this.client.auth.signInWithPassword({ email, password });
      if (error?.code === 'invalid_credentials') {
        return { status: 'invalid-credentials' };
      }
      if (error?.code === 'user_banned') {
        return { status: 'deactivated' };
      }
      return error ? { status: 'unavailable' } : await this.whenReady();
    } catch {
      return { status: 'unavailable' };
    }
  }

  /**
   * Exchanges a customer invitation for a session held in memory only, so a login in another tab
   * cannot change which account the password is set on. Only Couple accounts are activated, and
   * any other account's session is discarded without reaching the app.
   */
  async verifyInvitation(tokenHash: string): Promise<InvitationResult> {
    if (!this.client) {
      return 'unavailable';
    }
    this.activation = null;

    try {
      const activation = this.createActivationClient();
      const { data, error } = await activation.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'invite',
      });
      if (error) {
        // Auth answers an unknown, expired or already-used link with a 4xx such as otp_expired.
        const linkRejected = !!error.status && error.status < 500 && error.status !== 429;
        return linkRejected ? 'invalid-link' : 'unavailable';
      }
      if (!data.user) {
        return 'unavailable';
      }

      const state = await this.fetchProfile(data.user.id, activation);
      if (state.status === 'authorized' && state.profile.role === 'COUPLE') {
        this.activation = activation;
        return 'verified';
      }
      return state.status === 'unavailable' ? 'unavailable' : 'not-customer';
    } catch {
      return 'unavailable';
    }
  }

  /**
   * Sets the invited customer's password, then signs the app in as that customer. Call only after
   * verifyInvitation returns 'verified'.
   */
  async setPassword(password: string): Promise<PasswordResult> {
    if (!this.client || !this.activation) {
      return 'unavailable';
    }

    try {
      const { error } = await this.activation.auth.updateUser({ password });
      if (error?.code === 'weak_password') {
        return 'weak-password';
      }
      if (error?.code === 'validation_failed') {
        return 'too-long';
      }
      if (error) {
        return 'unavailable';
      }

      const { data } = await this.activation.auth.getSession();
      this.activation = null;
      if (data.session) {
        // If this fails, the password is still saved and the portal guard sends the customer to
        // log in with it.
        await this.client.auth.setSession(data.session);
      }
      return 'saved';
    } catch {
      return 'unavailable';
    }
  }

  async signOut(): Promise<boolean> {
    if (!this.client) {
      return false;
    }

    try {
      const { error } = await this.client.auth.signOut({ scope: 'local' });
      return error === null;
    } catch {
      return false;
    }
  }

  private connect(): SupabaseClient | null {
    try {
      return inject(SUPABASE_CLIENT);
    } catch {
      return null;
    }
  }

  private async fetchProfile(
    userId: string,
    client: SupabaseClient | null = this.client,
  ): Promise<ReadyAuthState> {
    if (!client) {
      return { status: 'unavailable' };
    }

    try {
      const { data, error } = await client
        .from('mst_profile')
        .select('full_name, role')
        .eq('user_id', userId)
        .maybeSingle<{ full_name: string; role: string }>();

      if (error) {
        return { status: 'unavailable' };
      }
      if (data?.role !== 'ADMIN' && data?.role !== 'COUPLE') {
        return { status: 'denied' };
      }
      return { status: 'authorized', profile: { fullName: data.full_name, role: data.role } };
    } catch {
      return { status: 'unavailable' };
    }
  }
}
