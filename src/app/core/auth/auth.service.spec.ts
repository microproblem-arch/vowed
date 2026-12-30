import { TestBed } from '@angular/core/testing';
import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
  type AuthChangeEvent,
  type Session,
  type SupabaseClient,
} from '@supabase/supabase-js';
import { onTestFinished, vi } from 'vitest';
import {
  CREATE_MEMORY_CLIENT,
  CREATE_RETRY_CLIENT,
  SUPABASE_CLIENT,
} from '../supabase/supabase-client';
import { AuthService } from './auth.service';

type ProfileResult = {
  data: { full_name: string; role: string } | null;
  error: { code: string } | null;
};

describe('AuthService', () => {
  const session = { access_token: 'fixture-token', user: { id: 'fixture-user' } } as Session;
  const otherSession = { access_token: 'other-token', user: { id: 'other-user' } } as Session;
  const adminProfile = { data: { full_name: 'Admin Fixture', role: 'ADMIN' }, error: null };
  let emit: (event: AuthChangeEvent, currentSession: Session | null) => void;
  const fetchProfile = vi.fn<(userId: string, authorization: string) => Promise<ProfileResult>>();
  const signIn = vi.fn();
  const signOut = vi.fn();
  const setSession = vi.fn();
  const appUpdateUser = vi.fn();
  /** What the browser has stored, which another tab can change at any time. */
  const getSession = vi.fn();
  const getRetriedSession = vi.fn();
  const disposeRetryClient = vi.fn();
  // The memory-only client used for invitation activation.
  const verifyOtp = vi.fn();
  const updateUser = vi.fn();
  const getActivationSession = vi.fn();
  const activationSignOut = vi.fn();
  const getUser = vi.fn();
  const profiles = () => ({
    select: () => ({
      eq: (_column: string, userId: string) => ({
        setHeader: (_name: string, authorization: string) => ({
          maybeSingle: () => fetchProfile(userId, authorization),
        }),
      }),
    }),
  });

  beforeEach(() => {
    for (const mock of [
      fetchProfile,
      signIn,
      signOut,
      setSession,
      appUpdateUser,
      verifyOtp,
      updateUser,
      getActivationSession,
      activationSignOut,
      getUser,
      getSession,
      getRetriedSession,
      disposeRetryClient,
    ]) {
      mock.mockReset();
    }
    getSession.mockResolvedValue({ data: { session: null }, error: null });
    setSession.mockResolvedValue({ error: null });
    activationSignOut.mockResolvedValue({ error: null });
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SUPABASE_CLIENT,
          useValue: {
            auth: {
              onAuthStateChange: (callback: typeof emit) => {
                emit = callback;
                return { data: { subscription: { unsubscribe: vi.fn() } } };
              },
              signOut,
              getSession,
              setSession,
              updateUser: appUpdateUser,
            },
            from: profiles,
          },
        },
        {
          provide: CREATE_MEMORY_CLIENT,
          useValue: () => ({
            auth: {
              signInWithPassword: signIn,
              verifyOtp,
              updateUser,
              getUser,
              getSession: getActivationSession,
              signOut: activationSignOut,
            },
            from: profiles,
          }),
        },
        {
          provide: CREATE_RETRY_CLIENT,
          useValue: () => ({
            auth: { getSession: getRetriedSession, dispose: disposeRetryClient },
          }),
        },
      ],
    });
  });

  it('waits for the SDK initial session and its profile before authorizing access', async () => {
    fetchProfile.mockResolvedValue(adminProfile);
    const auth = TestBed.inject(AuthService);
    const ready = auth.whenReady();

    expect(auth.state().status).toBe('checking');
    expect(fetchProfile).not.toHaveBeenCalled();
    emit('INITIAL_SESSION', session);
    expect(auth.state().status).toBe('checking');

    await expect(ready).resolves.toEqual({
      status: 'authorized',
      userId: 'fixture-user',
      profile: { fullName: 'Admin Fixture', role: 'ADMIN' },
    });
    // Another tab can announce its login before this tab reads the new session from storage, so the
    // request must not take its token from there.
    expect(fetchProfile).toHaveBeenCalledWith('fixture-user', 'Bearer fixture-token');
  });

  it.each([
    [{ data: null, error: null }, 'no-profile'],
    [{ data: { full_name: 'Invalid Role', role: 'OWNER' }, error: null }, 'denied'],
    [{ data: null, error: { code: 'unavailable' } }, 'unavailable'],
  ] as const)('fails closed when no valid profile can be read', async (response, status) => {
    fetchProfile.mockResolvedValue(response);
    getUser.mockResolvedValue({ data: { user: session.user }, error: null });
    const auth = TestBed.inject(AuthService);
    emit('INITIAL_SESSION', session);

    await expect(auth.whenReady()).resolves.toMatchObject({ status });
  });

  it('waits for the role from Supabase after sign-in and maps invalid credentials', async () => {
    fetchProfile.mockResolvedValue({
      data: { full_name: 'Couple Fixture', role: 'COUPLE' },
      error: null,
    });
    signIn
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: { code: 'invalid_credentials' } })
      // Auth says this only for the right password, so the page must not repeat it.
      .mockResolvedValueOnce({ error: { code: 'email_not_confirmed' } })
      .mockResolvedValueOnce({ error: { code: 'user_banned' } })
      .mockResolvedValueOnce({ error: { code: 'captcha_failed' } });
    getActivationSession.mockResolvedValue({ data: { session } });
    setSession.mockImplementation(async (saved: Session) => {
      emit('SIGNED_IN', saved);
      return { error: null };
    });
    const auth = TestBed.inject(AuthService);
    emit('INITIAL_SESSION', null);

    await expect(auth.signIn('couple@example.test', 'fixture')).resolves.toEqual({
      status: 'authorized',
      userId: 'fixture-user',
      profile: { fullName: 'Couple Fixture', role: 'COUPLE' },
    });
    for (const password of ['incorrect', 'unconfirmed']) {
      await expect(auth.signIn('couple@example.test', password)).resolves.toEqual({
        status: 'invalid-credentials',
      });
    }
    await expect(auth.signIn('couple@example.test', 'fixture')).resolves.toEqual({
      status: 'deactivated',
    });
    await expect(auth.signIn('couple@example.test', 'fixture', 'human')).resolves.toEqual({
      status: 'check-failed',
    });
    expect(signIn).toHaveBeenLastCalledWith({
      email: 'couple@example.test',
      password: 'fixture',
      options: { captchaToken: 'human' },
    });
  });

  describe('a login that is still running', () => {
    const answered = { error: null };

    beforeEach(() => {
      getActivationSession.mockResolvedValue({ data: { session } });
      fetchProfile.mockResolvedValue(adminProfile);
      setSession.mockImplementation(async (saved: Session) => {
        emit('SIGNED_IN', saved);
        return { error: null };
      });
    });

    it('is dropped when the page is left', async () => {
      let answer!: (response: typeof answered) => void;
      signIn.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const auth = TestBed.inject(AuthService);
      emit('INITIAL_SESSION', null);
      const result = auth.signIn('admin@example.test', 'fixture');
      auth.cancelLogin();
      answer(answered);

      await expect(result).resolves.toEqual({ status: 'superseded' });
      expect(setSession).not.toHaveBeenCalled();
      expect(activationSignOut).toHaveBeenCalledWith({ scope: 'local' });
      await expect(auth.whenReady()).resolves.toEqual({ status: 'signed-out' });
    });

    it('never replaces a login that was started later', async () => {
      let finishFirst!: () => void;
      setSession.mockImplementationOnce(async (saved: Session) => {
        await new Promise<void>((resolve) => (finishFirst = resolve));
        emit('SIGNED_IN', saved);
        return { error: null };
      });
      signIn.mockResolvedValue(answered);
      getActivationSession
        .mockResolvedValueOnce({ data: { session } })
        .mockResolvedValueOnce({ data: { session: otherSession } });
      const auth = TestBed.inject(AuthService);
      emit('INITIAL_SESSION', null);
      const first = auth.signIn('first@example.test', 'fixture');
      await vi.waitFor(() => expect(finishFirst).toBeDefined());
      const second = auth.signIn('second@example.test', 'fixture');
      finishFirst();

      await expect(first).resolves.toEqual({ status: 'superseded' });
      await expect(second).resolves.toMatchObject({ userId: 'other-user' });
      expect(setSession).toHaveBeenLastCalledWith(otherSession);
    });
  });

  it('clears profile access on logout and ignores a profile read already in flight', async () => {
    let finishProfile!: (response: ProfileResult) => void;
    fetchProfile.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishProfile = resolve;
        }),
    );
    signOut.mockImplementation(async () => {
      emit('SIGNED_OUT', null);
      return { error: null };
    });
    const auth = TestBed.inject(AuthService);
    emit('INITIAL_SESSION', session);
    await vi.waitFor(() => expect(fetchProfile).toHaveBeenCalled());

    await expect(auth.signOut()).resolves.toBe(true);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    finishProfile(adminProfile);
    await Promise.resolve();
    expect(auth.state()).toEqual({ status: 'signed-out' });
  });

  it('reports a failed logout without claiming the existing session ended', async () => {
    fetchProfile.mockResolvedValue(adminProfile);
    signOut.mockResolvedValue({ error: { code: 'unavailable' } });
    const auth = TestBed.inject(AuthService);
    emit('INITIAL_SESSION', session);
    await auth.whenReady();

    await expect(auth.signOut()).resolves.toBe(false);
    expect(auth.state().status).toBe('authorized');
  });

  describe('checking the session again', () => {
    const offline = { data: null, error: { code: '' } };
    const stored = (current: Session | null) => ({ data: { session: current }, error: null });

    async function signedIn(): Promise<AuthService> {
      fetchProfile.mockResolvedValue(adminProfile);
      getSession.mockResolvedValue(stored(session));
      const auth = TestBed.inject(AuthService);
      emit('INITIAL_SESSION', session);
      await auth.whenReady();
      return auth;
    }

    it('keeps the account authorized while the same account is checked again', async () => {
      const auth = await signedIn();
      emit('SIGNED_IN', session);
      expect(auth.state().status).toBe('authorized');
    });

    it('checks another account before authorizing it', async () => {
      const auth = await signedIn();
      emit('SIGNED_IN', otherSession);
      expect(auth.state().status).toBe('checking');
      await expect(auth.whenReady()).resolves.toMatchObject({ userId: 'other-user' });
    });

    it('reports a connection problem without logging out, and resumes on a retry', async () => {
      const auth = await signedIn();
      fetchProfile.mockResolvedValue(offline);
      emit('SIGNED_IN', session);
      await vi.waitFor(() => expect(auth.state().status).toBe('unavailable'));
      expect(signOut).not.toHaveBeenCalled();

      fetchProfile.mockResolvedValue(adminProfile);
      await expect(auth.recheck()).resolves.toMatchObject({
        status: 'authorized',
        userId: 'fixture-user',
      });
    });

    it('retries by itself when the browser is online again', async () => {
      const auth = await signedIn();
      fetchProfile.mockResolvedValue(offline);
      emit('SIGNED_IN', session);
      await vi.waitFor(() => expect(auth.state().status).toBe('unavailable'));

      fetchProfile.mockResolvedValue(adminProfile);
      window.dispatchEvent(new Event('online'));
      await vi.waitFor(() => expect(auth.state().status).toBe('authorized'));
    });

    it('stops waiting for a check that is never answered', async () => {
      vi.useFakeTimers();
      onTestFinished(() => void vi.useRealTimers());
      fetchProfile.mockReturnValue(new Promise(() => undefined));
      const auth = TestBed.inject(AuthService);
      emit('INITIAL_SESSION', session);

      await vi.advanceTimersByTimeAsync(60_000);
      expect(auth.state()).toEqual({ status: 'unavailable' });
    });

    it('does not treat a login that could not be renewed offline as logged out', async () => {
      const renewalFailed = {
        data: { session: null },
        error: new AuthRetryableFetchError('offline', 0),
      };
      getSession.mockResolvedValue(renewalFailed);
      getRetriedSession.mockResolvedValue(renewalFailed);
      fetchProfile.mockResolvedValue(adminProfile);
      const auth = TestBed.inject(AuthService);
      emit('INITIAL_SESSION', null);
      await expect(auth.whenReady()).resolves.toEqual({ status: 'unavailable' });

      // The app client answers from its cached failure for a minute, so a retry asks a new client.
      getRetriedSession.mockResolvedValue(stored(session));
      await expect(auth.recheck()).resolves.toMatchObject({ status: 'authorized' });
      expect(disposeRetryClient).toHaveBeenCalled();
    });

    it.each([
      ['revoked', new AuthSessionMissingError()],
      ['deactivated', new AuthApiError('fixture', 403, 'user_banned')],
      ['deleted', new AuthApiError('fixture', 403, 'user_not_found')],
    ])('logs out a session that is %s', async (_, error) => {
      const auth = await signedIn();
      fetchProfile.mockResolvedValue({ data: null, error: null });
      getUser.mockResolvedValue({ data: { user: null }, error });
      signOut.mockImplementation(async () => {
        getSession.mockResolvedValue(stored(null));
        emit('SIGNED_OUT', null);
        return { error: null };
      });

      await auth.recheck();
      await vi.waitFor(() => expect(auth.state()).toEqual({ status: 'signed-out' }));
      expect(getUser).toHaveBeenCalledWith('fixture-token');
      expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    it('keeps the login when Auth cannot confirm that the session ended', async () => {
      const auth = await signedIn();
      fetchProfile.mockResolvedValue({ data: null, error: null });
      getUser.mockResolvedValue({
        data: { user: null },
        error: new AuthRetryableFetchError('offline', 0),
      });
      emit('SIGNED_IN', session);
      await vi.waitFor(() => expect(auth.state().status).toBe('unavailable'));
      expect(signOut).not.toHaveBeenCalled();
    });

    it('keeps checking after an unexpected error', async () => {
      const auth = await signedIn();
      fetchProfile.mockResolvedValue({ data: null, error: null });
      getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() });
      getSession.mockRejectedValue(new Error('storage fixture'));
      emit('SIGNED_IN', session);
      await vi.waitFor(() => expect(auth.state().status).toBe('unavailable'));

      fetchProfile.mockResolvedValue(adminProfile);
      emit('SIGNED_IN', session);
      await expect(auth.whenReady()).resolves.toMatchObject({ status: 'authorized' });
    });

    it('never ends the session of an account that logged in meanwhile', async () => {
      const auth = await signedIn();
      fetchProfile.mockImplementation(async (userId) =>
        userId === 'other-user' ? adminProfile : { data: null, error: null },
      );
      getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() });
      getSession.mockResolvedValue(stored(otherSession));
      emit('SIGNED_IN', session);

      await vi.waitFor(() => expect(auth.state()).toMatchObject({ userId: 'other-user' }));
      expect(signOut).not.toHaveBeenCalled();
    });

    it.each([
      ['page', adminProfile],
      ['registration page', { data: null, error: null }],
    ])('does not log out another account from an outdated %s', async (_, profile) => {
      const auth = await signedIn();
      fetchProfile.mockResolvedValueOnce(profile);
      getUser.mockResolvedValue({ data: {}, error: null });
      await auth.recheck();
      getSession.mockResolvedValue(stored(otherSession));

      await expect(auth.signOut()).resolves.toBe(false);
      expect(signOut).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(auth.state()).toMatchObject({ userId: 'other-user' }));
    });
  });

  describe('invitation activation', () => {
    const coupleProfile = { data: { full_name: 'Couple Fixture', role: 'COUPLE' }, error: null };
    const inviteeSession = {
      access_token: 'access',
      refresh_token: 'refresh',
      user: { id: 'invited-user' },
    } as Session;

    function verifiesAs(profile: ProfileResult) {
      fetchProfile.mockResolvedValue(profile);
      verifyOtp.mockResolvedValue({ data: { session: inviteeSession }, error: null });
    }

    async function verifiedCustomer(): Promise<AuthService> {
      verifiesAs(coupleProfile);
      const auth = TestBed.inject(AuthService);
      emit('INITIAL_SESSION', null);
      await auth.verifyInvitation('token-fixture');
      return auth;
    }

    it('verifies a Couple invitation without signing the app in', async () => {
      verifiesAs(coupleProfile);
      const auth = TestBed.inject(AuthService);
      emit('INITIAL_SESSION', null);

      await expect(auth.verifyInvitation('token-fixture')).resolves.toBe('verified');
      expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'token-fixture', type: 'invite' });
      expect(fetchProfile).toHaveBeenCalledWith('invited-user', 'Bearer access');
      expect(setSession).not.toHaveBeenCalled();
      await expect(auth.whenReady()).resolves.toEqual({ status: 'signed-out' });
    });

    it.each([
      [adminProfile, 'not-customer'],
      [{ data: null, error: null }, 'not-customer'],
      [{ data: null, error: { code: 'unavailable' } }, 'unavailable'],
    ] as const)('refuses an invitation that is not a Couple account', async (profile, result) => {
      verifiesAs(profile);
      const auth = TestBed.inject(AuthService);
      emit('INITIAL_SESSION', null);

      await expect(auth.verifyInvitation('token-fixture')).resolves.toBe(result);
      await expect(auth.setPassword('new-password')).resolves.toBe('unavailable');
      expect(updateUser).not.toHaveBeenCalled();
      expect(setSession).not.toHaveBeenCalled();
    });

    it.each([
      [403, 'invalid-link'],
      [429, 'unavailable'],
      [500, 'unavailable'],
      [undefined, 'unavailable'],
    ] as const)('maps a verification error with status %s to %s', async (status, result) => {
      verifyOtp.mockResolvedValue({
        data: { session: null },
        error: { status, code: 'otp_expired' },
      });
      const auth = TestBed.inject(AuthService);
      emit('INITIAL_SESSION', null);

      await expect(auth.verifyInvitation('token-fixture')).resolves.toBe(result);
    });

    it('saves the password with the invitation session, then signs the app in', async () => {
      const auth = await verifiedCustomer();
      updateUser.mockResolvedValue({ error: null });
      getActivationSession.mockResolvedValue({ data: { session: inviteeSession } });

      await expect(auth.setPassword('new-password')).resolves.toBe('saved');
      expect(updateUser).toHaveBeenCalledWith({ password: 'new-password' });
      expect(setSession).toHaveBeenCalledWith(inviteeSession);
    });

    it('saves the password without replacing another account that is logged in', async () => {
      const auth = await verifiedCustomer();
      updateUser.mockResolvedValue({ error: null });
      getActivationSession.mockResolvedValue({ data: { session: inviteeSession } });
      getSession.mockResolvedValue({ data: { session: otherSession }, error: null });

      await expect(auth.setPassword('new-password')).resolves.toBe('saved-other-login');
      expect(setSession).not.toHaveBeenCalled();
      expect(signOut).not.toHaveBeenCalled();
      expect(activationSignOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    it.each([
      [{ code: 'weak_password' }, 'weak-password'],
      [{ code: 'validation_failed' }, 'too-long'],
      [{ code: 'unexpected_failure' }, 'unavailable'],
      [new AuthApiError('Session ended', 403, 'session_not_found'), 'invalid-link'],
      [new AuthSessionMissingError(), 'invalid-link'],
    ] as const)('keeps the app signed out when the password is refused', async (error, result) => {
      const auth = await verifiedCustomer();
      updateUser.mockResolvedValue({ error });

      await expect(auth.setPassword('new-password')).resolves.toBe(result);
      expect(setSession).not.toHaveBeenCalled();
    });

    it('continues when an earlier try was saved but its answer was lost', async () => {
      const auth = await verifiedCustomer();
      getActivationSession.mockResolvedValue({ data: { session: inviteeSession } });
      updateUser.mockResolvedValueOnce({ error: new AuthRetryableFetchError('Offline', 0) });
      await expect(auth.setPassword('new-password')).resolves.toBe('unavailable');

      updateUser.mockResolvedValueOnce({
        error: new AuthApiError('Same password', 422, 'same_password'),
      });
      await expect(auth.setPassword('new-password')).resolves.toBe('saved');
      expect(setSession).toHaveBeenCalledWith(inviteeSession);
    });

    it('sets the password on the invited account even if another tab signs in', async () => {
      const auth = await verifiedCustomer();
      updateUser.mockResolvedValueOnce({ error: { code: 'unexpected_failure' } });
      await auth.setPassword('new-password');
      // Another tab's login only reaches the app client's shared session.
      emit('SIGNED_IN', { user: { id: 'other-account' } } as Session);
      updateUser.mockResolvedValueOnce({ error: null });
      getActivationSession.mockResolvedValue({ data: { session: inviteeSession } });

      await expect(auth.setPassword('new-password')).resolves.toBe('saved');
      expect(appUpdateUser).not.toHaveBeenCalled();
      expect(updateUser).toHaveBeenCalledTimes(2);
    });
  });

  it('forgets an invitation when its page is left', async () => {
    fetchProfile.mockResolvedValue({ data: { full_name: 'Aina', role: 'COUPLE' }, error: null });
    verifyOtp.mockResolvedValue({ data: { session }, error: null });
    const auth = TestBed.inject(AuthService);
    await expect(auth.verifyInvitation('token-fixture')).resolves.toBe('verified');
    auth.cancelLogin();

    expect(activationSignOut).toHaveBeenCalledWith({ scope: 'local' });
    await expect(auth.setPassword('new-password')).resolves.toBe('unavailable');
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('forgets an invitation that is answered after its page was left', async () => {
    fetchProfile.mockResolvedValue({ data: { full_name: 'Aina', role: 'COUPLE' }, error: null });
    verifyOtp.mockResolvedValue({ data: { session }, error: null });
    const auth = TestBed.inject(AuthService);
    const result = auth.verifyInvitation('token-fixture');
    auth.cancelLogin();

    await expect(result).resolves.toBe('unavailable');
    expect(activationSignOut).toHaveBeenCalledWith({ scope: 'local' });
    await expect(auth.setPassword('new-password')).resolves.toBe('unavailable');
  });

  describe('taking over the session of a code', () => {
    const codeSession = { access_token: 'code-token', user: { id: 'code-user' } } as Session;
    const source = () =>
      ({
        auth: { getSession: getActivationSession, signOut: activationSignOut },
      }) as unknown as SupabaseClient;

    beforeEach(() => {
      getActivationSession.mockResolvedValue({ data: { session: codeSession } });
      getSession.mockResolvedValue({ data: { session: otherSession }, error: null });
    });

    it('replaces only the login that the person agreed to replace', async () => {
      const auth = TestBed.inject(AuthService);
      for (const agreed of [null, 'earlier-user']) {
        await expect(auth.adoptSession(source(), agreed)).resolves.toBe('other-login');
      }
      expect(setSession).not.toHaveBeenCalled();
      // The code was used, so its session is kept for another try.
      expect(activationSignOut).not.toHaveBeenCalled();

      await expect(auth.adoptSession(source(), 'other-user')).resolves.toBe('adopted');
      expect(setSession).toHaveBeenCalledWith(codeSession);
    });

    it('replaces no login that cannot be read', async () => {
      const error = new AuthRetryableFetchError('offline', 0);
      getSession.mockResolvedValue({ data: { session: null }, error });
      const auth = TestBed.inject(AuthService);
      await expect(auth.adoptSession(source(), null)).resolves.toBe('failed');
      expect(setSession).not.toHaveBeenCalled();
    });

    it('reports a login that could not be completed', async () => {
      setSession.mockResolvedValue({ error: new AuthRetryableFetchError('offline', 0) });
      const auth = TestBed.inject(AuthService);
      await expect(auth.adoptSession(source(), 'other-user')).resolves.toBe('failed');
    });
  });

  it('fails closed if the build has no usable Supabase configuration', async () => {
    TestBed.overrideProvider(SUPABASE_CLIENT, {
      useFactory: () => {
        throw new Error('Supabase configuration fixture');
      },
    });
    const auth = TestBed.inject(AuthService);

    await expect(auth.whenReady()).resolves.toEqual({ status: 'unavailable' });
    await expect(auth.signIn('admin@example.test', 'fixture')).resolves.toEqual({
      status: 'unavailable',
    });
  });
});
