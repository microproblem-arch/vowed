import { Injectable, inject } from '@angular/core';
import {
  isAuthApiError,
  isAuthRetryableFetchError,
  isAuthSessionMissingError,
  type AuthError,
  type SupabaseClient,
} from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';
import { CREATE_MEMORY_CLIENT, SUPABASE_CLIENT } from '../supabase/supabase-client';
import { AuthService, endSession } from './auth.service';

export type CodePurpose = 'login' | 'register' | 'recover';
export type RegistrationStatus = 'open' | 'closed' | 'unavailable';
/**
 * 'sent' is also the answer for an address without an account, which gets no email. 'superseded', here
 * and below, means that the page was left or another code was requested. Ignore such an answer.
 */
export type CodeRequest = 'sent' | 'wait' | 'closed' | 'unavailable' | 'superseded';
export type CodeCheck =
  | { status: 'choose-password'; needsName: boolean }
  | {
      status:
        | 'signed-in'
        | 'other-login'
        | 'use-login'
        | 'wrong-code'
        | 'deactivated'
        | 'wait'
        | 'unavailable'
        | 'superseded';
    };
export type FinishResult =
  | 'signed-in'
  | 'other-login'
  | 'superseded'
  | 'use-login'
  | 'weak-password'
  | 'same-password'
  | 'too-long'
  | 'invalid-name'
  | 'start-again'
  | 'unavailable';

interface SentCode {
  purpose: CodePurpose;
  email: string;
  type: 'email' | 'recovery';
}

/** An account whose email is proven. Its session stays in memory until every step succeeded. */
interface VerifiedAccount {
  client: SupabaseClient;
  userId: string;
  profile: { isAdmin: boolean; isActivated: boolean } | null;
  savedPassword: string | null;
  /** An attempt got no answer, so Auth may have saved its password. */
  mayBeSaved: boolean;
}

// Mirrors auth.email.max_frequency in supabase/config.jsonc. Auth stays the authority.
const REQUEST_INTERVAL_MS = 60_000;
const SETTINGS_TIMEOUT_MS = 10_000;

/** Logs in, registers or resets a password with a code sent by email. */
@Injectable({ providedIn: 'root' })
export class AccountCodeService {
  private readonly auth = inject(AuthService);
  private readonly client = inject(SUPABASE_CLIENT);
  private readonly createMemoryClient = inject(CREATE_MEMORY_CLIENT);
  private readonly requestTimes = new Map<string, number>();
  private request: SentCode | null = null;
  private account: VerifiedAccount | null = null;
  /** Changes when the page is left or another code is requested, so late answers are dropped. */
  private flow = 0;

  /** Whether Auth lets new customers register, and proves their email first. */
  async registrationStatus(): Promise<RegistrationStatus> {
    const { url, publishableKey } = environment.supabase;
    try {
      const response = await fetch(new URL('/auth/v1/settings', url), {
        headers: { apikey: publishableKey },
        signal: AbortSignal.timeout(SETTINGS_TIMEOUT_MS),
      });
      if (!response.ok) {
        return 'unavailable';
      }
      const settings = await response.json();
      return settings.disable_signup === false && settings.mailer_autoconfirm === false
        ? 'open'
        : 'closed';
    } catch {
      return 'unavailable';
    }
  }

  async requestCode(
    purpose: CodePurpose,
    emailInput: string,
    humanToken?: string,
  ): Promise<CodeRequest> {
    const email = normalizeEmail(emailInput);
    // Auth limits only addresses that have an account, so waiting here for every address keeps the
    // answers the same.
    if (this.secondsUntilNextCode(email) > 0) {
      return 'wait';
    }

    const flow = ++this.flow;
    this.requestTimes.set(email, Date.now());
    const sent = await this.sendCode(purpose, email, humanToken);
    if (typeof sent === 'string') {
      this.requestTimes.delete(email);
    }
    if (flow !== this.flow) {
      return 'superseded';
    }
    if (typeof sent === 'string') {
      return sent;
    }
    this.forget();
    this.request = sent;
    return 'sent';
  }

  /** How long this app waits before it sends another code to the address. */
  secondsUntilNextCode(email: string): number {
    const lastRequest = this.requestTimes.get(normalizeEmail(email)) ?? -Infinity;
    return Math.max(0, Math.ceil((lastRequest + REQUEST_INTERVAL_MS - Date.now()) / 1000));
  }

  /**
   * Can be repeated after 'unavailable' and 'other-login'. A code that was accepted is not sent again.
   * Another account that is logged in is replaced only if the person agreed to replace that account.
   */
  async checkCode(code: string, replaceableUserId: string | null = null): Promise<CodeCheck> {
    if (!this.request) {
      return { status: 'unavailable' };
    }
    const { purpose, email, type } = this.request;
    const flow = this.flow;

    try {
      if (!this.account) {
        const client = this.createMemoryClient();
        const { data, error } = await client.auth.verifyOtp({
          email,
          token: code.replace(/\s/g, ''),
          type,
        });
        if (flow !== this.flow) {
          endSession(client);
          return { status: 'superseded' };
        }
        if (error) {
          return { status: refusedCode(error) };
        }
        if (!data.session) {
          return { status: 'unavailable' };
        }
        this.account = {
          client,
          userId: data.session.user.id,
          profile: null,
          savedPassword: null,
          mayBeSaved: false,
        };
      }

      const account = this.account;
      const { data: profile, error } = await account.client
        .from('mst_profile')
        .select('role, activated_at')
        .eq('user_id', account.userId)
        .maybeSingle<{ role: string; activated_at: string | null }>();
      if (flow !== this.flow) {
        return { status: 'superseded' };
      }
      if (error) {
        return { status: 'unavailable' };
      }
      account.profile = profile && {
        isAdmin: profile.role === 'ADMIN',
        isActivated: profile.activated_at !== null,
      };
      return await this.nextStep(purpose, account, replaceableUserId);
    } catch {
      return { status: 'unavailable' };
    }
  }

  /**
   * Saves the password, then the name if the account has no profile yet, then logs in. After a
   * failure, call it again: steps that succeeded are not repeated.
   */
  async finish(
    password: string,
    fullName = '',
    replaceableUserId: string | null = null,
  ): Promise<FinishResult> {
    const account = this.account;
    const flow = this.flow;
    if (!account) {
      return 'start-again';
    }

    try {
      if (account.savedPassword !== password) {
        const refusal = await this.savePassword(account, password);
        if (flow !== this.flow) {
          return refusal === 'start-again' ? refusal : 'superseded';
        }
        if (refusal) {
          return refusal;
        }
        account.savedPassword = password;
      }

      if (!account.profile) {
        const result = await completeRegistration(account.client, fullName);
        if (flow !== this.flow) {
          return 'superseded';
        }
        if (result === 'not-allowed') {
          this.reset();
          return 'start-again';
        }
        if (result !== 'saved') {
          return result;
        }
      }

      if (account.profile?.isAdmin) {
        this.reset();
        return 'use-login';
      }
      return await this.logIn(account, replaceableUserId);
    } catch {
      return 'unavailable';
    }
  }

  /** Finishes a registration that stopped before the name was saved, for the current login. */
  async completeName(
    fullName: string,
  ): Promise<'saved' | 'invalid-name' | 'not-allowed' | 'other-login' | 'unavailable'> {
    try {
      const state = this.auth.state();
      const { data } = await this.client.auth.getSession();
      if (!data.session) {
        return 'unavailable';
      }
      if (state.status !== 'no-profile' || data.session.user.id !== state.userId) {
        // Another account logged in meanwhile. It must not get this name.
        await this.auth.recheck();
        return 'other-login';
      }
      const result = await completeRegistration(this.client, fullName, data.session.access_token);
      if (result === 'saved') {
        await this.auth.recheck();
      } else if (result === 'not-allowed') {
        await this.auth.signOut();
      }
      return result;
    } catch {
      return 'unavailable';
    }
  }

  /**
   * Forgets the email, code and password, ends a session that was not used, and drops answers that
   * are still on their way. Call it on leaving the page.
   */
  reset(): void {
    this.flow++;
    this.forget();
  }

  private forget(): void {
    if (this.account) {
      endSession(this.account.client);
    }
    this.account = null;
    this.request = null;
  }

  /** Returns what was sent, or why nothing was. */
  private async sendCode(
    purpose: CodePurpose,
    email: string,
    captchaToken?: string,
  ): Promise<SentCode | Exclude<CodeRequest, 'sent' | 'superseded'>> {
    try {
      if (purpose === 'register') {
        // While registration is closed, Auth answers differently for an address with an account.
        const status = await this.registrationStatus();
        if (status !== 'open') {
          return status;
        }
      }

      const { auth } = this.createMemoryClient();
      if (purpose !== 'recover') {
        const { error } = await auth.signInWithOtp({
          email,
          options: { shouldCreateUser: purpose === 'register', captchaToken },
        });
        // While registration is closed, Auth sends an invited customer no login code. A recovery code
        // proves the address just as well, and lets the customer activate the account.
        if (purpose === 'register' || error?.code !== 'signup_disabled') {
          return refusedRequest(purpose, error) ?? { purpose, email, type: 'email' };
        }
      }
      const { error } = await auth.resetPasswordForEmail(email, { captchaToken });
      return refusedRequest(purpose, error) ?? { purpose, email, type: 'recovery' };
    } catch {
      return 'unavailable';
    }
  }

  private async nextStep(
    purpose: CodePurpose,
    account: VerifiedAccount,
    replaceableUserId: string | null,
  ): Promise<CodeCheck> {
    if (purpose !== 'recover' && account.profile?.isAdmin) {
      // A code gives no Admin access, so the session would be useless.
      this.reset();
      return { status: 'use-login' };
    }
    if (purpose !== 'recover' && account.profile?.isActivated) {
      return { status: await this.logIn(account, replaceableUserId) };
    }
    return { status: 'choose-password', needsName: !account.profile };
  }

  private async savePassword(
    account: VerifiedAccount,
    password: string,
  ): Promise<FinishResult | null> {
    const { error } = await account.client.auth.updateUser({ password });
    if (!error) {
      return null;
    }
    switch (error.code) {
      case 'weak_password':
        return 'weak-password';
      case 'validation_failed':
        return 'too-long';
      case 'same_password':
        // After an interruption the account already has this password. Someone who asks for a new
        // password must choose a different one.
        return this.request?.purpose !== 'recover' || account.mayBeSaved ? null : 'same-password';
    }
    if (isAuthRetryableFetchError(error)) {
      account.mayBeSaved = true;
      return 'unavailable';
    }
    const sessionRefused =
      isAuthSessionMissingError(error) ||
      (isAuthApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 429);
    if (sessionRefused) {
      this.reset();
      return 'start-again';
    }
    return 'unavailable';
  }

  private async logIn(
    account: VerifiedAccount,
    replaceableUserId: string | null,
  ): Promise<'signed-in' | 'other-login' | 'superseded' | 'unavailable'> {
    const flow = this.flow;
    // While the app takes over the session, leaving the page must not end it.
    this.account = null;
    const adopted = await this.auth.adoptSession(account.client, replaceableUserId);
    if (flow !== this.flow) {
      if (adopted !== 'adopted') {
        endSession(account.client);
      }
      return 'superseded';
    }
    if (adopted === 'adopted') {
      this.request = null;
      return 'signed-in';
    }
    this.account = account;
    return adopted === 'failed' ? 'unavailable' : adopted;
  }
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

/**
 * Auth's answers to a login or recovery request that show whether the address has an account. It
 * refuses repeated emails only for a known one.
 */
const REVEALING_CODES = ['otp_disabled', 'over_email_send_rate_limit'];

function refusedRequest(
  purpose: CodePurpose,
  error: AuthError | null,
): 'closed' | 'wait' | 'unavailable' | null {
  if (!error || (purpose !== 'register' && REVEALING_CODES.includes(error.code ?? ''))) {
    return null;
  }
  if (error.code === 'signup_disabled') {
    return 'closed';
  }
  return error.status === 429 ? 'wait' : 'unavailable';
}

function refusedCode(error: AuthError): 'wrong-code' | 'deactivated' | 'wait' | 'unavailable' {
  if (error.code === 'user_banned') {
    return 'deactivated';
  }
  if (error.status === 429) {
    return 'wait';
  }
  // Auth answers a wrong, used, replaced or expired code with otp_expired.
  return error.status && error.status >= 400 && error.status < 500 ? 'wrong-code' : 'unavailable';
}

async function completeRegistration(
  client: SupabaseClient,
  fullName: string,
  accessToken?: string,
): Promise<'saved' | 'invalid-name' | 'not-allowed' | 'unavailable'> {
  const request = client.rpc('complete_registration', { new_full_name: fullName });
  const { error } = await (accessToken
    ? request.setHeader('Authorization', `Bearer ${accessToken}`)
    : request);
  if (!error) {
    return 'saved';
  }
  if (error.code === '42501' || error.details === 'EMAIL_NOT_VERIFIED') {
    return 'not-allowed';
  }
  return error.code === '22023' ? 'invalid-name' : 'unavailable';
}
