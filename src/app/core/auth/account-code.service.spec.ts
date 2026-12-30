import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
} from '@supabase/supabase-js';
import { onTestFinished, vi } from 'vitest';
import { CREATE_MEMORY_CLIENT, SUPABASE_CLIENT } from '../supabase/supabase-client';
import { AccountCodeService, type CodePurpose } from './account-code.service';
import { AuthService, type AuthState } from './auth.service';

const email = 'aina@example.test';
const code = '12345678';
const password = 'correct horse 1';
const offline = new AuthRetryableFetchError('offline', 0);
const refusal = (errorCode: string, status = 422) => new AuthApiError('fixture', status, errorCode);

describe('AccountCodeService', () => {
  // The memory-only client. The app stays logged out until adoptSession is called.
  const memory = {
    signInWithOtp: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    verifyOtp: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
  };
  const readProfile = vi.fn();
  const completeRegistration = vi.fn();
  const completeInApp = vi.fn();
  const getAppSession = vi.fn();
  const authState = signal<AuthState>({ status: 'signed-out' });
  const adoptSession = vi.fn();
  const recheck = vi.fn();
  const signOut = vi.fn();
  const fetchSettings = vi.fn();

  const answerSettings = (settings: object, ok = true) =>
    fetchSettings.mockResolvedValue({ ok, json: async () => settings });
  const profile = (role: string, activated_at: string | null = '2026-12-30T00:00:00Z') => ({
    data: { role, activated_at },
    error: null,
  });
  const noProfile = { data: null, error: null };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchSettings);
    answerSettings({ disable_signup: false, mailer_autoconfirm: false });
    memory.signInWithOtp.mockResolvedValue({ error: null });
    memory.resetPasswordForEmail.mockResolvedValue({ error: null });
    memory.verifyOtp.mockResolvedValue({
      data: { session: { user: { id: 'code-user' } } },
      error: null,
    });
    memory.updateUser.mockResolvedValue({ error: null });
    memory.signOut.mockResolvedValue({ error: null });
    completeRegistration.mockResolvedValue({ error: null });
    adoptSession.mockResolvedValue('adopted');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CREATE_MEMORY_CLIENT,
          useValue: () => ({
            auth: memory,
            from: () => ({ select: () => ({ eq: () => ({ maybeSingle: readProfile }) }) }),
            rpc: completeRegistration,
          }),
        },
        {
          provide: SUPABASE_CLIENT,
          useValue: {
            auth: { getSession: getAppSession },
            rpc: (name: string, input: object) => ({
              setHeader: (_: string, authorization: string) =>
                completeInApp(name, input, authorization),
            }),
          },
        },
        {
          provide: AuthService,
          useValue: { state: authState, adoptSession, recheck, signOut },
        },
      ],
    });
  });

  afterEach(() => void vi.unstubAllGlobals());

  async function verified(purpose: CodePurpose, found: object) {
    readProfile.mockResolvedValue(found);
    const codes = TestBed.inject(AccountCodeService);
    await codes.requestCode(purpose, email);
    return { codes, check: await codes.checkCode(code) };
  }

  describe('registration status', () => {
    it.each([
      [{ disable_signup: false, mailer_autoconfirm: false }, 'open'],
      [{ disable_signup: true, mailer_autoconfirm: false }, 'closed'],
      // Without confirmed emails, a sign-up would get a session without proving the address.
      [{ disable_signup: false, mailer_autoconfirm: true }, 'closed'],
      [{}, 'closed'],
    ])('reads %j as %s', async (settings, status) => {
      answerSettings(settings);
      await expect(TestBed.inject(AccountCodeService).registrationStatus()).resolves.toBe(status);
    });

    it('reports a failure instead of guessing', async () => {
      const codes = TestBed.inject(AccountCodeService);
      answerSettings({}, false);
      await expect(codes.registrationStatus()).resolves.toBe('unavailable');
      fetchSettings.mockRejectedValue(new TypeError('offline'));
      await expect(codes.registrationStatus()).resolves.toBe('unavailable');
    });
  });

  describe('requesting a code', () => {
    it('creates an account only when registering', async () => {
      const codes = TestBed.inject(AccountCodeService);
      await expect(codes.requestCode('register', ' New@Example.test ', 'human')).resolves.toBe(
        'sent',
      );
      expect(memory.signInWithOtp).toHaveBeenLastCalledWith({
        email: 'new@example.test',
        options: { shouldCreateUser: true, captchaToken: 'human' },
      });
      await codes.requestCode('recover', 'recover@example.test', 'human');
      expect(memory.resetPasswordForEmail).toHaveBeenCalledWith('recover@example.test', {
        captchaToken: 'human',
      });
    });

    it('asks for no registration code while registration is closed', async () => {
      answerSettings({ disable_signup: true, mailer_autoconfirm: false });
      const codes = TestBed.inject(AccountCodeService);
      await expect(codes.requestCode('register', email)).resolves.toBe('closed');
      expect(memory.signInWithOtp).not.toHaveBeenCalled();
    });

    it.each<CodePurpose>(['login', 'recover'])(
      'does not show with %s whether the account exists',
      async (purpose) => {
        const tooSoon = refusal('over_email_send_rate_limit', 429);
        memory.resetPasswordForEmail.mockResolvedValue({ error: tooSoon });
        const codes = TestBed.inject(AccountCodeService);
        await expect(codes.requestCode(purpose, email)).resolves.toBe('sent');

        memory.verifyOtp.mockResolvedValue({ data: {}, error: refusal('otp_expired', 403) });
        await expect(codes.checkCode(code)).resolves.toEqual({ status: 'wrong-code' });
      },
    );

    it('logs in with a recovery code, which keeps the link of an invited customer', async () => {
      const { check } = await verified('login', profile('COUPLE', null));
      expect(memory.signInWithOtp).not.toHaveBeenCalled();
      // One request, because the token of a security check works only once.
      expect(memory.resetPasswordForEmail).toHaveBeenCalledTimes(1);
      expect(check).toEqual({ status: 'choose-password', needsName: false });
    });

    it.each<CodePurpose>(['login', 'register', 'recover'])(
      'can be repeated at once after a refused security check (%s)',
      async (purpose) => {
        const error = refusal('captcha_failed', 400);
        memory.signInWithOtp.mockResolvedValueOnce({ error });
        memory.resetPasswordForEmail.mockResolvedValueOnce({ error });
        const codes = TestBed.inject(AccountCodeService);
        await expect(codes.requestCode(purpose, email, 'used')).resolves.toBe('check-failed');
        await expect(codes.requestCode(purpose, email, 'fresh')).resolves.toBe('sent');
      },
    );

    it('uses only the address that was entered last', async () => {
      let answerFirst!: (answer: object) => void;
      memory.resetPasswordForEmail.mockReturnValueOnce(
        new Promise((resolve) => (answerFirst = resolve)),
      );
      const codes = TestBed.inject(AccountCodeService);
      const first = codes.requestCode('login', 'first@example.test');
      await expect(codes.requestCode('login', email)).resolves.toBe('sent');
      answerFirst({ error: null });
      await expect(first).resolves.toBe('superseded');

      await codes.checkCode(code);
      expect(memory.verifyOtp).toHaveBeenCalledWith(expect.objectContaining({ email }));
    });

    it('tells how long to wait for another code', async () => {
      vi.useFakeTimers();
      onTestFinished(() => void vi.useRealTimers());
      const codes = TestBed.inject(AccountCodeService);
      expect(codes.secondsUntilNextCode(email)).toBe(0);
      await codes.requestCode('login', email);
      vi.advanceTimersByTime(15_500);
      expect(codes.secondsUntilNextCode(` ${email.toUpperCase()} `)).toBe(45);
      vi.advanceTimersByTime(45_000);
      expect(codes.secondsUntilNextCode(email)).toBe(0);
    });

    it.each<[string, object, string]>([
      ['too many emails', refusal('over_email_send_rate_limit', 429), 'wait'],
      ['too many requests', refusal('over_request_rate_limit', 429), 'wait'],
      ['registration closed meanwhile', refusal('signup_disabled'), 'closed'],
      ['an outage', offline, 'unavailable'],
    ])('explains %s when registering', async (_, error, result) => {
      memory.signInWithOtp.mockResolvedValue({ error });
      const codes = TestBed.inject(AccountCodeService);
      await expect(codes.requestCode('register', email)).resolves.toBe(result);
      // Nothing was sent, so no code is checked.
      await expect(codes.checkCode(code)).resolves.toEqual({ status: 'unavailable' });
      expect(memory.verifyOtp).not.toHaveBeenCalled();
    });

    it('sends one email a minute to each address, also after a double click', async () => {
      vi.useFakeTimers();
      onTestFinished(() => void vi.useRealTimers());
      const codes = TestBed.inject(AccountCodeService);
      await expect(
        Promise.all([codes.requestCode('recover', email), codes.requestCode('recover', email)]),
      ).resolves.toEqual(['sent', 'wait']);
      expect(memory.resetPasswordForEmail).toHaveBeenCalledTimes(1);
      await expect(codes.requestCode('recover', 'other@example.test')).resolves.toBe('sent');

      vi.advanceTimersByTime(60_000);
      await expect(codes.requestCode('recover', email)).resolves.toBe('sent');
    });

    it('can be repeated at once after a failure', async () => {
      memory.resetPasswordForEmail.mockResolvedValueOnce({ error: offline });
      const codes = TestBed.inject(AccountCodeService);
      await expect(codes.requestCode('recover', email)).resolves.toBe('unavailable');
      await expect(codes.requestCode('recover', email)).resolves.toBe('sent');
    });
  });

  describe('checking a code', () => {
    it('checks nothing before a code was requested', async () => {
      const codes = TestBed.inject(AccountCodeService);
      await expect(codes.checkCode(code)).resolves.toEqual({ status: 'unavailable' });
      expect(memory.verifyOtp).not.toHaveBeenCalled();
    });

    it.each<[CodePurpose, string]>([
      ['login', 'recovery'],
      ['register', 'email'],
      ['recover', 'recovery'],
    ])('checks a %s code as %s', async (purpose, type) => {
      readProfile.mockResolvedValue(profile('COUPLE'));
      const codes = TestBed.inject(AccountCodeService);
      await codes.requestCode(purpose, email);
      await codes.checkCode(' 1234 5678 ');
      expect(memory.verifyOtp).toHaveBeenCalledWith({ email, token: code, type });
    });

    it.each([
      [refusal('otp_expired', 403), 'wrong-code'],
      [refusal('validation_failed', 400), 'wrong-code'],
      [refusal('user_banned', 403), 'deactivated'],
      [refusal('over_request_rate_limit', 429), 'wait'],
      [refusal('unexpected_failure', 500), 'unavailable'],
      [offline, 'unavailable'],
    ])('explains a refused code', async (error, status) => {
      memory.verifyOtp.mockResolvedValue({ data: { session: null }, error });
      const { check } = await verified('register', profile('COUPLE'));
      expect(check).toEqual({ status });
      expect(adoptSession).not.toHaveBeenCalled();
    });

    it.each<CodePurpose>(['login', 'register'])(
      'logs in an activated customer (%s)',
      async (purpose) => {
        const { check } = await verified(purpose, profile('COUPLE'));
        expect(check).toEqual({ status: 'signed-in' });
        expect(adoptSession).toHaveBeenCalledWith(expect.anything(), null);
      },
    );

    it.each<CodePurpose>(['login', 'register'])(
      'sends an Admin to the password login and ends the session (%s)',
      async (purpose) => {
        const { codes, check } = await verified(purpose, profile('ADMIN', null));
        expect(check).toEqual({ status: 'use-login' });
        expect(memory.signOut).toHaveBeenCalledWith({ scope: 'local' });
        expect(adoptSession).not.toHaveBeenCalled();
        await expect(codes.finish(password)).resolves.toBe('start-again');
      },
    );

    it.each<[CodePurpose, string, object, boolean]>([
      ['register', 'a new customer', noProfile, true],
      ['login', 'an interrupted registration', noProfile, true],
      ['register', 'an invited customer', profile('COUPLE', null), false],
      ['login', 'an invited customer', profile('COUPLE', null), false],
      ['recover', 'an active customer', profile('COUPLE'), false],
      ['recover', 'an Admin', profile('ADMIN', null), false],
      ['recover', 'an interrupted registration', noProfile, true],
    ])('asks for a password (%s, %s)', async (purpose, _, found, needsName) => {
      const { check } = await verified(purpose, found);
      expect(check).toEqual({ status: 'choose-password', needsName });
      expect(adoptSession).not.toHaveBeenCalled();
    });

    it.each(['profile', 'login'])('repeats a failed %s step without a new code', async (step) => {
      readProfile.mockResolvedValue(profile('COUPLE'));
      if (step === 'profile') {
        readProfile.mockResolvedValueOnce({ data: null, error: { code: '' } });
      } else {
        adoptSession.mockResolvedValueOnce('failed');
      }
      const codes = TestBed.inject(AccountCodeService);
      await codes.requestCode('login', email);
      await expect(codes.checkCode(code)).resolves.toEqual({ status: 'unavailable' });
      await expect(codes.checkCode(code)).resolves.toEqual({ status: 'signed-in' });
      expect(memory.verifyOtp).toHaveBeenCalledTimes(1);
    });
  });

  describe('answers that arrive too late', () => {
    const later = <T>() => {
      let answer!: (value: T) => void;
      return {
        promise: new Promise<T>((resolve) => (answer = resolve)),
        answer: (v: T) => answer(v),
      };
    };

    it.each(['code', 'profile'])('log nobody in after the page was left (%s)', async (step) => {
      const answer = later<object>();
      readProfile.mockResolvedValue(profile('COUPLE'));
      (step === 'code' ? memory.verifyOtp : readProfile).mockReturnValueOnce(answer.promise);
      const codes = TestBed.inject(AccountCodeService);
      await codes.requestCode('login', email);
      const check = codes.checkCode(code);
      await vi.waitFor(() =>
        expect(step === 'code' ? memory.verifyOtp : readProfile).toHaveBeenCalled(),
      );
      codes.reset();
      answer.answer(
        step === 'code'
          ? { data: { session: { user: { id: 'code-user' } } }, error: null }
          : profile('COUPLE'),
      );

      await expect(check).resolves.toEqual({ status: 'superseded' });
      expect(memory.signOut).toHaveBeenCalledWith({ scope: 'local' });
      expect(adoptSession).not.toHaveBeenCalled();
    });

    it.each(['password', 'name'])('do not finish an abandoned page (%s)', async (step) => {
      const { codes } = await verified('register', noProfile);
      const answer = later<object>();
      const mock = step === 'password' ? memory.updateUser : completeRegistration;
      mock.mockReturnValueOnce(answer.promise);
      const result = codes.finish(password, 'Aina');
      await vi.waitFor(() => expect(mock).toHaveBeenCalled());
      codes.reset();
      answer.answer({ error: null });

      await expect(result).resolves.toBe('superseded');
      expect(adoptSession).not.toHaveBeenCalled();
    });

    it('log nobody in when the page was left while the new password was saved', async () => {
      const { codes } = await verified('recover', profile('COUPLE'));
      const answer = later<object>();
      memory.updateUser.mockReturnValueOnce(answer.promise);
      const result = codes.finish(password);
      codes.reset();
      answer.answer({ error: null });

      await expect(result).resolves.toBe('superseded');
      expect(adoptSession).not.toHaveBeenCalled();
    });

    // 'superseded' is what AuthService answers when the page was left while it stored the session.
    it.each([
      ['adopted', false],
      ['superseded', false],
      ['other-login', true],
      ['failed', true],
    ])('end a session only if the app did not take it over (%s)', async (adopted, ended) => {
      const { codes } = await verified('recover', profile('COUPLE'));
      const answer = later<string>();
      adoptSession.mockReturnValue(answer.promise);
      const result = codes.finish(password);
      await vi.waitFor(() => expect(adoptSession).toHaveBeenCalled());
      codes.reset();
      answer.answer(adopted);

      await expect(result).resolves.toBe('superseded');
      expect(memory.signOut).toHaveBeenCalledTimes(ended ? 1 : 0);
    });
  });

  describe('while another account is logged in', () => {
    it('keeps that login until the person agrees, without a new code', async () => {
      adoptSession.mockImplementation(async (_, agreed) =>
        agreed === 'other-user' ? 'adopted' : 'other-login',
      );
      const { codes, check } = await verified('login', profile('COUPLE'));
      expect(check).toEqual({ status: 'other-login' });
      await expect(codes.checkCode(code, 'other-user')).resolves.toEqual({ status: 'signed-in' });
      expect(memory.verifyOtp).toHaveBeenCalledTimes(1);
    });

    it('saves the new password only once', async () => {
      adoptSession.mockResolvedValueOnce('other-login');
      const { codes } = await verified('recover', profile('COUPLE'));
      await expect(codes.finish(password)).resolves.toBe('other-login');
      await expect(codes.finish(password, '', 'other-user')).resolves.toBe('signed-in');
      expect(memory.updateUser).toHaveBeenCalledTimes(1);
    });
  });

  describe('finishing', () => {
    it('saves the password and the name before the app is logged in', async () => {
      const { codes } = await verified('register', noProfile);
      await expect(codes.finish(password, 'Aina')).resolves.toBe('signed-in');

      expect(memory.updateUser).toHaveBeenCalledWith({ password });
      expect(completeRegistration).toHaveBeenCalledWith('complete_registration', {
        new_full_name: 'Aina',
      });
      const order = [memory.updateUser, completeRegistration, adoptSession].map(
        (mock) => mock.mock.invocationCallOrder[0],
      );
      expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    it('asks the database for a profile only when there is none', async () => {
      const { codes } = await verified('register', profile('COUPLE', null));
      await expect(codes.finish(password)).resolves.toBe('signed-in');
      expect(completeRegistration).not.toHaveBeenCalled();
    });

    it.each([
      [refusal('weak_password'), 'weak-password'],
      [refusal('validation_failed', 400), 'too-long'],
      [refusal('user_banned', 403), 'start-again'],
      [refusal('reauthentication_needed', 400), 'start-again'],
      [new AuthSessionMissingError(), 'start-again'],
      [refusal('over_request_rate_limit', 429), 'unavailable'],
      [offline, 'unavailable'],
    ])('explains a refused password', async (error, result) => {
      memory.updateUser.mockResolvedValue({ error });
      const { codes } = await verified('register', noProfile);
      await expect(codes.finish(password, 'Aina')).resolves.toBe(result);
      expect(completeRegistration).not.toHaveBeenCalled();
      expect(adoptSession).not.toHaveBeenCalled();
    });

    it('repeats only the step that failed', async () => {
      completeRegistration.mockResolvedValueOnce({ error: { code: '' } });
      adoptSession.mockResolvedValueOnce('failed');
      const { codes } = await verified('register', noProfile);
      await expect(codes.finish(password, 'Aina')).resolves.toBe('unavailable');
      await expect(codes.finish(password, 'Aina')).resolves.toBe('unavailable');
      await expect(codes.finish(password, 'Aina')).resolves.toBe('signed-in');
      expect(memory.updateUser).toHaveBeenCalledTimes(1);
    });

    it('saves another password that was chosen before the retry', async () => {
      completeRegistration.mockResolvedValueOnce({ error: { code: '' } });
      const { codes } = await verified('register', noProfile);
      await codes.finish(password, 'Aina');
      await codes.finish('another horse 2', 'Aina');
      expect(memory.updateUser).toHaveBeenLastCalledWith({ password: 'another horse 2' });
    });

    it('accepts the same password when registering again after an interruption', async () => {
      memory.updateUser.mockResolvedValue({ error: refusal('same_password') });
      const { codes } = await verified('register', noProfile);
      await expect(codes.finish(password, 'Aina')).resolves.toBe('signed-in');
    });

    it('asks for a different password when recovering, unless the first answer was lost', async () => {
      memory.updateUser.mockResolvedValue({ error: refusal('same_password') });
      const { codes } = await verified('recover', profile('COUPLE'));
      await expect(codes.finish(password)).resolves.toBe('same-password');

      memory.updateUser.mockResolvedValueOnce({ error: offline });
      await expect(codes.finish(password)).resolves.toBe('unavailable');
      await expect(codes.finish(password)).resolves.toBe('signed-in');
    });

    it.each([
      ['an ended session', { code: '42501' }, 'start-again'],
      ['an unverified email', { code: 'PT409', details: 'EMAIL_NOT_VERIFIED' }, 'start-again'],
      ['a refused name', { code: '22023' }, 'invalid-name'],
    ])('explains %s', async (_, error, result) => {
      completeRegistration.mockResolvedValue({ error });
      const { codes } = await verified('register', noProfile);
      await expect(codes.finish(password, 'Aina')).resolves.toBe(result);
      expect(adoptSession).not.toHaveBeenCalled();
    });

    it('lets an Admin recover the password, but not log in with the code', async () => {
      const { codes } = await verified('recover', profile('ADMIN', null));
      await expect(codes.finish(password)).resolves.toBe('use-login');
      expect(memory.updateUser).toHaveBeenCalledWith({ password });
      expect(memory.signOut).toHaveBeenCalledWith({ scope: 'local' });
      expect(adoptSession).not.toHaveBeenCalled();
    });

    it('forgets the code and ends the unused session when the page is left', async () => {
      const { codes } = await verified('recover', profile('COUPLE'));
      codes.reset();
      expect(memory.signOut).toHaveBeenCalledWith({ scope: 'local' });
      await expect(codes.finish(password)).resolves.toBe('start-again');
      await expect(codes.checkCode(code)).resolves.toEqual({ status: 'unavailable' });
    });
  });

  describe('completing the name of an account that is logged in', () => {
    beforeEach(() => {
      authState.set({ status: 'no-profile', userId: 'new-user' });
      getAppSession.mockResolvedValue({
        data: { session: { access_token: 'new-token', user: { id: 'new-user' } } },
        error: null,
      });
    });

    it('never names another account that logged in meanwhile', async () => {
      getAppSession.mockResolvedValue({
        data: { session: { access_token: 'other-token', user: { id: 'other-user' } } },
        error: null,
      });
      const codes = TestBed.inject(AccountCodeService);
      await expect(codes.completeName('Aina')).resolves.toBe('other-login');
      expect(completeInApp).not.toHaveBeenCalled();
      expect(recheck).toHaveBeenCalled();
    });

    it('saves the name and checks the login again', async () => {
      completeInApp.mockResolvedValue({ error: null });
      const codes = TestBed.inject(AccountCodeService);
      await expect(codes.completeName('Aina')).resolves.toBe('saved');
      expect(completeInApp).toHaveBeenCalledWith(
        'complete_registration',
        { new_full_name: 'Aina' },
        'Bearer new-token',
      );
      expect(recheck).toHaveBeenCalled();
    });

    it('logs out an account that may not register', async () => {
      completeInApp.mockResolvedValue({ error: { code: '42501' } });
      const codes = TestBed.inject(AccountCodeService);
      await expect(codes.completeName('Aina')).resolves.toBe('not-allowed');
      expect(signOut).toHaveBeenCalled();
    });

    it('keeps the login during an outage', async () => {
      completeInApp.mockResolvedValue({ error: { code: '' } });
      const codes = TestBed.inject(AccountCodeService);
      await expect(codes.completeName('Aina')).resolves.toBe('unavailable');
      expect(signOut).not.toHaveBeenCalled();
    });
  });
});
