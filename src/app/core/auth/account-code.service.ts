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
import { AuthService } from './auth.service';

export type CodePurpose = 'login' | 'register' | 'recover';
export type RegistrationStatus = 'open' | 'closed' | 'unavailable';
/** 'sent' is also the answer for an address without an account, which gets no email. */
export type CodeRequest = 'sent' | 'wait' | 'closed' | 'unavailable';
export type CodeCheck =
  | { status: 'choose-password'; needsName: boolean }
  | {
      status: 'signed-in' | 'use-login' | 'wrong-code' | 'deactivated' | 'wait' | 'unavailable';
    };
export type FinishResult =
  | 'signed-in'
  | 'use-login'
  | 'weak-password'
  | 'same-password'
  | 'too-long'
  | 'invalid-name'
  | 'start-again'
  | 'unavailable';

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
  private request: { purpose: CodePurpose; email: string } | null = null;
  private account: VerifiedAccount | null = null;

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
    const email = emailInput.trim().toLowerCase();
    // Auth limits only addresses that have an account, so waiting here for every address keeps the
    // answers the same.
    const lastRequest = this.requestTimes.get(email);
    if (lastRequest !== undefined && Date.now() - lastRequest < REQUEST_INTERVAL_MS) {
      return 'wait';
    }

    this.requestTimes.set(email, Date.now());
    const result = await this.sendCode(purpose, email, humanToken);
    if (result === 'sent') {
      this.reset();
      this.request = { purpose, email };
    } else {
      this.requestTimes.delete(email);
    }
    return result;
  }

  /** Can be repeated after 'unavailable'. A code that was accepted is not sent again. */
  async checkCode(code: string): Promise<CodeCheck> {
    if (!this.request) {
      return { status: 'unavailable' };
    }
    const { purpose, email } = this.request;

    try {
      if (!this.account) {
        const client = this.createMemoryClient();
        const { data, error } = await client.auth.verifyOtp({
          email,
          token: code.replace(/\s/g, ''),
          type: purpose === 'recover' ? 'recovery' : 'email',
        });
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
      if (error) {
        return { status: 'unavailable' };
      }
      account.profile = profile && {
        isAdmin: profile.role === 'ADMIN',
        isActivated: profile.activated_at !== null,
      };
      return await this.nextStep(purpose, account);
    } catch {
      return { status: 'unavailable' };
    }
  }

  /**
   * Saves the password, then the name if the account has no profile yet, then logs in. After a
   * failure, call it again: steps that succeeded are not repeated.
   */
  async finish(password: string, fullName = ''): Promise<FinishResult> {
    const account = this.account;
    if (!account) {
      return 'start-again';
    }

    try {
      if (account.savedPassword !== password) {
        const refusal = await this.savePassword(account, password);
        if (refusal) {
          return refusal;
        }
        account.savedPassword = password;
      }

      if (!account.profile) {
        const result = await completeRegistration(account.client, fullName);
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
      return (await this.logIn(account)) ? 'signed-in' : 'unavailable';
    } catch {
      return 'unavailable';
    }
  }

  /** Finishes a registration that stopped before the name was saved, for the current login. */
  async completeName(
    fullName: string,
  ): Promise<'saved' | 'invalid-name' | 'not-allowed' | 'unavailable'> {
    try {
      const result = await completeRegistration(this.client, fullName);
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

  /** Forgets the email and code, and ends a session that was not used. Call it on leaving the page. */
  reset(): void {
    // A failure is harmless, because nothing else keeps the session of this client.
    this.account?.client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    this.account = null;
    this.request = null;
  }

  private async sendCode(
    purpose: CodePurpose,
    email: string,
    captchaToken?: string,
  ): Promise<CodeRequest> {
    try {
      if (purpose === 'register') {
        // While registration is closed, Auth answers differently for an address with an account.
        const status = await this.registrationStatus();
        if (status !== 'open') {
          return status;
        }
      }

      const { auth } = this.createMemoryClient();
      const { error } =
        purpose === 'recover'
          ? await auth.resetPasswordForEmail(email, { captchaToken })
          : await auth.signInWithOtp({
              email,
              options: { shouldCreateUser: purpose === 'register', captchaToken },
            });
      return error ? refusedRequest(purpose, error) : 'sent';
    } catch {
      return 'unavailable';
    }
  }

  private async nextStep(purpose: CodePurpose, account: VerifiedAccount): Promise<CodeCheck> {
    if (purpose !== 'recover' && account.profile?.isAdmin) {
      // A code gives no Admin access, so the session would be useless.
      this.reset();
      return { status: 'use-login' };
    }
    if (purpose !== 'recover' && account.profile?.isActivated) {
      return { status: (await this.logIn(account)) ? 'signed-in' : 'unavailable' };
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

  private async logIn({ client }: VerifiedAccount): Promise<boolean> {
    // As with a password, logging in replaces another login of this browser.
    const adopted = await this.auth.adoptSession(client, { replaceLogin: true });
    if (adopted !== 'adopted') {
      return false;
    }
    // The app keeps the session now, so it must not be ended here.
    this.account = null;
    this.request = null;
    return true;
  }
}

/**
 * Auth's answers to a login or recovery request that show whether the address has an account. It
 * refuses repeated emails only for a known one, and says signup_disabled only for an invited one.
 */
const REVEALING_CODES = ['otp_disabled', 'signup_disabled', 'over_email_send_rate_limit'];

function refusedRequest(purpose: CodePurpose, error: AuthError): CodeRequest {
  if (purpose !== 'register' && REVEALING_CODES.includes(error.code ?? '')) {
    return 'sent';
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
): Promise<'saved' | 'invalid-name' | 'not-allowed' | 'unavailable'> {
  const { error } = await client.rpc('complete_registration', { new_full_name: fullName });
  if (!error) {
    return 'saved';
  }
  if (error.code === '42501' || error.details === 'EMAIL_NOT_VERIFIED') {
    return 'not-allowed';
  }
  return error.code === '22023' ? 'invalid-name' : 'unavailable';
}
