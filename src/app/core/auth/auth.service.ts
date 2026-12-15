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
import { SUPABASE_CLIENT } from '../supabase/supabase-client';
import type { PortalRole } from './portal-role';

export type ReadyAuthState =
  | { status: 'signed-out' }
  | { status: 'denied' }
  | { status: 'unavailable' }
  | { status: 'authorized'; profile: { fullName: string; role: PortalRole } };

type AuthState = ReadyAuthState | { status: 'checking' };
type SignInResult = ReadyAuthState | { status: 'invalid-credentials' };

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly client = this.connect();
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
      return error ? { status: 'unavailable' } : await this.whenReady();
    } catch {
      return { status: 'unavailable' };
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

  private async fetchProfile(userId: string): Promise<ReadyAuthState> {
    if (!this.client) {
      return { status: 'unavailable' };
    }

    try {
      const { data, error } = await this.client
        .from('profiles')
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
