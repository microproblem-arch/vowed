import { TestBed } from '@angular/core/testing';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { CREATE_ACTIVATION_CLIENT, SUPABASE_CLIENT } from '../supabase/supabase-client';
import { AuthService } from './auth.service';

type ProfileResult = {
  data: { full_name: string; role: string } | null;
  error: { code: string } | null;
};

describe('AuthService', () => {
  const session = { user: { id: 'fixture-user' } } as Session;
  const adminProfile = { data: { full_name: 'Admin Fixture', role: 'ADMIN' }, error: null };
  let emit: (event: AuthChangeEvent, currentSession: Session | null) => void;
  const fetchProfile = vi.fn<(userId: string) => Promise<ProfileResult>>();
  const signIn = vi.fn();
  const signOut = vi.fn();
  const setSession = vi.fn();
  const appUpdateUser = vi.fn();
  // The memory-only client used for invitation activation.
  const verifyOtp = vi.fn();
  const updateUser = vi.fn();
  const getActivationSession = vi.fn();
  const profiles = () => ({
    select: () => ({
      eq: (_column: string, userId: string) => ({
        maybeSingle: () => fetchProfile(userId),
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
    ]) {
      mock.mockReset();
    }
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
              signInWithPassword: signIn,
              signOut,
              setSession,
              updateUser: appUpdateUser,
            },
            from: profiles,
          },
        },
        {
          provide: CREATE_ACTIVATION_CLIENT,
          useValue: () => ({
            auth: { verifyOtp, updateUser, getSession: getActivationSession },
            from: profiles,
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
      profile: { fullName: 'Admin Fixture', role: 'ADMIN' },
    });
    expect(fetchProfile).toHaveBeenCalledWith('fixture-user');
  });

  it.each([
    [{ data: null, error: null }, 'denied'],
    [{ data: { full_name: 'Invalid Role', role: 'OWNER' }, error: null }, 'denied'],
    [{ data: null, error: { code: 'unavailable' } }, 'unavailable'],
  ] as const)('fails closed when no valid profile can be read', async (response, status) => {
    fetchProfile.mockResolvedValue(response);
    const auth = TestBed.inject(AuthService);
    emit('INITIAL_SESSION', session);

    await expect(auth.whenReady()).resolves.toEqual({ status });
  });

  it('waits for the role from Supabase after sign-in and maps invalid credentials', async () => {
    fetchProfile.mockResolvedValue({
      data: { full_name: 'Couple Fixture', role: 'COUPLE' },
      error: null,
    });
    signIn
      .mockImplementationOnce(async () => {
        emit('SIGNED_IN', session);
        return { error: null };
      })
      .mockResolvedValueOnce({ error: { code: 'invalid_credentials' } })
      .mockResolvedValueOnce({ error: { code: 'user_banned' } });
    const auth = TestBed.inject(AuthService);
    emit('INITIAL_SESSION', null);

    await expect(auth.signIn('couple@example.test', 'fixture')).resolves.toEqual({
      status: 'authorized',
      profile: { fullName: 'Couple Fixture', role: 'COUPLE' },
    });
    await expect(auth.signIn('couple@example.test', 'incorrect')).resolves.toEqual({
      status: 'invalid-credentials',
    });
    await expect(auth.signIn('couple@example.test', 'fixture')).resolves.toEqual({
      status: 'deactivated',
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

  describe('invitation activation', () => {
    const coupleProfile = { data: { full_name: 'Couple Fixture', role: 'COUPLE' }, error: null };
    const inviteeSession = { access_token: 'access', refresh_token: 'refresh' } as Session;

    function verifiesAs(profile: ProfileResult) {
      fetchProfile.mockResolvedValue(profile);
      verifyOtp.mockResolvedValue({ data: { user: { id: 'invited-user' } }, error: null });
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
      expect(fetchProfile).toHaveBeenCalledWith('invited-user');
      expect(setSession).not.toHaveBeenCalled();
      expect(auth.state()).toEqual({ status: 'signed-out' });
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
      verifyOtp.mockResolvedValue({ data: { user: null }, error: { status, code: 'otp_expired' } });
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

    it.each([
      [{ code: 'weak_password' }, 'weak-password'],
      [{ code: 'validation_failed' }, 'too-long'],
      [{ code: 'unexpected_failure' }, 'unavailable'],
    ] as const)('keeps the app signed out when the password is refused', async (error, result) => {
      const auth = await verifiedCustomer();
      updateUser.mockResolvedValue({ error });

      await expect(auth.setPassword('new-password')).resolves.toBe(result);
      expect(setSession).not.toHaveBeenCalled();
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
