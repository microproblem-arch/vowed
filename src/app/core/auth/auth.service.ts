import { DestroyRef, Injectable, inject, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  isAuthApiError,
  isAuthRetryableFetchError,
  isAuthSessionMissingError,
  type AuthError,
  type Session,
  type SupabaseClient,
} from '@supabase/supabase-js';
import {
  catchError,
  filter,
  firstValueFrom,
  fromEvent,
  map,
  type Observable,
  of,
  shareReplay,
  startWith,
  Subject,
  switchMap,
  timeout,
  timer,
} from 'rxjs';
import {
  CREATE_MEMORY_CLIENT,
  CREATE_RETRY_CLIENT,
  SUPABASE_CLIENT,
} from '../supabase/supabase-client';
import type { PortalRole } from './portal-role';

/**
 * 'unavailable' means the session could not be verified. It is still stored, so it may resume.
 * 'no-profile' is a registration that stopped before the name was saved.
 */
export type ReadyAuthState =
  | { status: 'signed-out' }
  | { status: 'denied' }
  | { status: 'no-profile'; userId: string }
  | { status: 'unavailable' }
  | {
      status: 'authorized';
      userId: string;
      profile: { fullName: string; role: PortalRole };
    };

export type AuthState = ReadyAuthState | { status: 'checking' };
/**
 * 'check-failed' means that Auth did not accept the security check. 'superseded' means that the page
 * was left or another login was started.
 */
type SignInResult =
  | ReadyAuthState
  | { status: 'invalid-credentials' | 'deactivated' | 'check-failed' | 'superseded' };
export type InvitationResult = 'verified' | 'invalid-link' | 'not-customer' | 'unavailable';
/** 'saved-other-login' means that another account stays logged in in this browser. */
export type PasswordResult =
  'saved' | 'saved-other-login' | 'weak-password' | 'too-long' | 'invalid-link' | 'unavailable';

/** 'other-login' means that the person did not agree to replace the account that is logged in. */
export type AdoptResult = 'adopted' | 'other-login' | 'superseded' | 'failed';

/** A session to verify, the one that the browser has stored now, or null after a logout. */
type SessionCheck = Session | 'stored' | null;

// Longer than the retries of the Supabase client, which take about 7 seconds for a profile.
const CHECK_TIMEOUT_MS = 15_000;

/** Auth's answers for a deactivated and a deleted account. A revoked session has its own error. */
const ENDED_SESSION_CODES = ['user_banned', 'user_not_found'];

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly client = this.connect();
  private readonly createMemoryClient = inject(CREATE_MEMORY_CLIENT);
  // The invited customer's session while their password is being set.
  private activation: SupabaseClient | null = null;
  private latestLogin = 0;
  /** Logins are saved one after another, so a slow one cannot overwrite a later one. */
  private saving: Promise<unknown> = Promise.resolve();
  private readonly createRetryClient = inject(CREATE_RETRY_CLIENT);
  private readonly checks = new Subject<SessionCheck>();
  private readonly states = this.checks.pipe(
    startWith('starting' as const),
    switchMap((check) => {
      if (check === 'starting') {
        return this.waitForInitialSession();
      }
      if (!check) {
        return of<AuthState>({ status: 'signed-out' });
      }

      // Supabase auth callbacks must return before making another call through the SDK.
      const result = timer(0).pipe(
        switchMap(() =>
          check === 'stored' ? this.verifyStoredSession() : this.verifySession(check),
        ),
        timeout(CHECK_TIMEOUT_MS),
        // A timeout or an unexpected error must not end the stream that later checks need.
        catchError(() => of<AuthState>({ status: 'unavailable' })),
      );
      return this.isRepeatedCheck(check)
        ? result
        : result.pipe(startWith<AuthState>({ status: 'checking' }));
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly state = toSignal(this.states, { requireSync: true });

  constructor() {
    if (this.client) {
      const { data } = this.client.auth.onAuthStateChange((event, session) => {
        // Without a connection, an expired login starts as "no session" although it is still stored.
        this.checks.next(event === 'INITIAL_SESSION' && !session ? 'stored' : session);
      });
      inject(DestroyRef).onDestroy(() => data.subscription.unsubscribe());

      fromEvent(window, 'online')
        .pipe(
          filter(() => this.state().status === 'unavailable'),
          takeUntilDestroyed(),
        )
        .subscribe(() => void this.recheck());
    }
  }

  whenReady(): Promise<ReadyAuthState> {
    return firstValueFrom(this.states.pipe(filter((state) => state.status !== 'checking')));
  }

  /** Verifies the stored session again, for example after a connection problem. */
  recheck(): Promise<ReadyAuthState> {
    if (this.client) {
      this.checks.next('stored');
    }
    return this.whenReady();
  }

  async signIn(email: string, password: string, captchaToken?: string): Promise<SignInResult> {
    if (!this.client) {
      return { status: 'unavailable' };
    }

    const isLatest = this.startLogin();
    try {
      // The app takes over the session only if this login is still wanted when Auth answers.
      const source = this.createMemoryClient();
      const { error } = await source.auth.signInWithPassword({
        email,
        password,
        options: { captchaToken },
      });
      // Auth reveals an unconfirmed email only for the right password.
      if (error?.code === 'invalid_credentials' || error?.code === 'email_not_confirmed') {
        return { status: 'invalid-credentials' };
      }
      if (error?.code === 'captcha_failed') {
        return { status: 'check-failed' };
      }
      if (error?.code === 'user_banned') {
        return { status: 'deactivated' };
      }
      if (error) {
        return { status: 'unavailable' };
      }

      const saved = await this.saveLogin(source, isLatest);
      if (saved === 'failed') {
        endSession(source);
        return { status: 'unavailable' };
      }
      return saved === 'superseded' ? { status: 'superseded' } : await this.whenReady();
    } catch {
      return { status: 'unavailable' };
    }
  }

  /** Drops a login or invitation that is not finished. Call it when its page is left. */
  cancelLogin(): void {
    this.latestLogin++;
    if (this.activation) {
      endSession(this.activation);
      this.activation = null;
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
    const isLatest = this.startLogin();

    try {
      const activation = this.createMemoryClient();
      const { data, error } = await activation.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'invite',
      });
      if (error) {
        // Auth answers an unknown, expired or already-used link with a 4xx such as otp_expired.
        const linkRejected = !!error.status && error.status < 500 && error.status !== 429;
        return linkRejected ? 'invalid-link' : 'unavailable';
      }
      if (!data.session) {
        return 'unavailable';
      }

      const state = await this.fetchProfile(data.session);
      if (!isLatest()) {
        endSession(activation);
        return 'unavailable';
      }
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
   * Sets the invited customer's password, then signs the app in as that customer, unless another
   * account is logged in. Call only after verifyInvitation returns 'verified'.
   */
  async setPassword(password: string): Promise<PasswordResult> {
    if (!this.client || !this.activation) {
      return 'unavailable';
    }

    const activation = this.activation;
    const isLatest = this.startLogin();
    try {
      const { error } = await activation.auth.updateUser({ password });
      if (error?.code === 'weak_password') {
        return 'weak-password';
      }
      if (error?.code === 'validation_failed') {
        return 'too-long';
      }
      if (error && isSessionRefused(error) && error.code !== 'same_password') {
        // The invitation was sent again or the account changed, so its session has ended.
        return 'invalid-link';
      }
      // An earlier try may have been saved although its answer was lost. Auth then says 'same_password'.
      if (error && error.code !== 'same_password') {
        return 'unavailable';
      }
    } catch {
      return 'unavailable';
    }

    this.activation = null;
    // If this fails, the password is still saved, and the portal guard asks the customer to log in.
    const adopted = await this.takeOver(activation, null, isLatest);
    if (adopted !== 'other-login') {
      return 'saved';
    }
    endSession(activation);
    return 'saved-other-login';
  }

  async signOut(): Promise<boolean> {
    if (!this.client) {
      return false;
    }

    try {
      const state = this.state();
      const { data } = await this.client.auth.getSession();
      if ('userId' in state && data.session && data.session.user.id !== state.userId) {
        // Another account logged in meanwhile. This page may not end that account's session.
        void this.recheck();
        return false;
      }

      const { error } = await this.client.auth.signOut({ scope: 'local' });
      return error === null;
    } catch {
      return false;
    }
  }

  /**
   * Signs the app in with the session of a memory-only client. Another account that is logged in in
   * this browser is replaced only if the person agreed to replace exactly that account.
   */
  adoptSession(source: SupabaseClient, replaceableUserId: string | null): Promise<AdoptResult> {
    return this.takeOver(source, replaceableUserId, this.startLogin());
  }

  private startLogin(): () => boolean {
    const login = ++this.latestLogin;
    return () => login === this.latestLogin;
  }

  private async takeOver(
    source: SupabaseClient,
    replaceableUserId: string | null,
    isLatest: () => boolean,
  ): Promise<AdoptResult> {
    if (!this.client) {
      return 'failed';
    }

    try {
      const { data } = await source.auth.getSession();
      const { data: current, error } = await this.client.auth.getSession();
      if (!data.session || isAuthRetryableFetchError(error)) {
        return 'failed';
      }
      const currentUserId = current.session?.user.id;
      const isOtherLogin =
        currentUserId !== undefined &&
        currentUserId !== data.session.user.id &&
        currentUserId !== replaceableUserId;
      return isOtherLogin ? 'other-login' : await this.saveLogin(source, isLatest);
    } catch {
      return 'failed';
    }
  }

  private async saveLogin(
    source: SupabaseClient,
    isLatest: () => boolean,
  ): Promise<'adopted' | 'superseded' | 'failed'> {
    const save = this.saving.then(async () => {
      if (!isLatest()) {
        endSession(source);
        return false;
      }
      const { data } = await source.auth.getSession();
      const result = data.session && (await this.client?.auth.setSession(data.session));
      return !!result && !result.error;
    });
    this.saving = save.catch(() => undefined);
    const saved = await save;
    if (!isLatest()) {
      return 'superseded';
    }
    return saved ? 'adopted' : 'failed';
  }

  private connect(): SupabaseClient | null {
    try {
      return inject(SUPABASE_CLIENT);
    } catch {
      return null;
    }
  }

  private waitForInitialSession(): Observable<AuthState> {
    return this.client
      ? timer(CHECK_TIMEOUT_MS).pipe(
          map((): AuthState => ({ status: 'unavailable' })),
          startWith<AuthState>({ status: 'checking' }),
        )
      : of<AuthState>({ status: 'unavailable' });
  }

  /** The account on screen stays authorized while it is checked again. */
  private isRepeatedCheck(check: Session | 'stored'): boolean {
    const state = untracked(this.state);
    return state.status === 'authorized' && (check === 'stored' || check.user.id === state.userId);
  }

  private async verifyStoredSession(): Promise<ReadyAuthState> {
    if (!this.client) {
      return { status: 'unavailable' };
    }

    try {
      let { data, error } = await this.client.auth.getSession();
      if (isAuthRetryableFetchError(error)) {
        ({ data, error } = await this.renewStoredSession());
      }
      if (data.session) {
        return await this.verifySession(data.session);
      }
      return { status: isAuthRetryableFetchError(error) ? 'unavailable' : 'signed-out' };
    } catch {
      return { status: 'unavailable' };
    }
  }

  private async renewStoredSession() {
    const client = this.createRetryClient();
    try {
      return await client.auth.getSession();
    } finally {
      void client.auth.dispose();
    }
  }

  private async verifySession(session: Session): Promise<ReadyAuthState> {
    const state = await this.fetchProfile(session);
    if (state.status !== 'no-profile') {
      return state;
    }

    // The database shows no profile to an ended session and to an account without a profile.
    switch (await this.askWhetherSessionEnded(session)) {
      case 'ended':
        return this.removeEndedSession(session);
      case 'active':
        return state;
      default:
        return { status: 'unavailable' };
    }
  }

  private async askWhetherSessionEnded(
    session: Session,
  ): Promise<'ended' | 'active' | 'unavailable'> {
    try {
      // The app client would remove whichever session is stored by the time the answer arrives.
      const { error } = await this.createMemoryClient().auth.getUser(session.access_token);
      if (!error) {
        return 'active';
      }
      const ended =
        isAuthSessionMissingError(error) ||
        (isAuthApiError(error) && ENDED_SESSION_CODES.includes(error.code ?? ''));
      return ended ? 'ended' : 'unavailable';
    } catch {
      return 'unavailable';
    }
  }

  private async removeEndedSession(ended: Session): Promise<ReadyAuthState> {
    const { data } = (await this.client?.auth.getSession()) ?? { data: { session: null } };
    if (data.session && data.session.access_token !== ended.access_token) {
      // A new login replaced the ended session, so that one is verified instead.
      return this.verifyStoredSession();
    }
    await this.client?.auth.signOut({ scope: 'local' });
    return { status: 'signed-out' };
  }

  private async fetchProfile(session: Session): Promise<ReadyAuthState> {
    if (!this.client) {
      return { status: 'unavailable' };
    }

    try {
      const { data, error } = await this.client
        .from('mst_profile')
        .select('full_name, role')
        .eq('user_id', session.user.id)
        // Another tab announces its login before this tab can read the new session from storage, so
        // the stored token may still belong to the previous account.
        .setHeader('Authorization', `Bearer ${session.access_token}`)
        .maybeSingle<{ full_name: string; role: string }>();

      if (error) {
        return { status: 'unavailable' };
      }
      if (!data) {
        return { status: 'no-profile', userId: session.user.id };
      }
      if (data.role !== 'ADMIN' && data.role !== 'COUPLE') {
        return { status: 'denied' };
      }
      return {
        status: 'authorized',
        userId: session.user.id,
        profile: { fullName: data.full_name, role: data.role },
      };
    } catch {
      return { status: 'unavailable' };
    }
  }
}

/** Ends a session that only a memory-only client holds. A failure is harmless: nothing keeps it. */
/** Whether Auth refused the session itself, so that repeating the request cannot help. */
export function isSessionRefused(error: AuthError): boolean {
  const status = error.status ?? 0;
  return (
    isAuthSessionMissingError(error) ||
    (isAuthApiError(error) && status >= 400 && status < 500 && status !== 429)
  );
}

export function endSession(source: SupabaseClient): void {
  source.auth.signOut({ scope: 'local' }).catch(() => undefined);
}
