import { TestBed } from '@angular/core/testing';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { SUPABASE_CLIENT } from '../supabase/supabase-client';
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

  beforeEach(() => {
    fetchProfile.mockReset();
    signIn.mockReset();
    signOut.mockReset();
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
            },
            from: () => ({
              select: () => ({
                eq: (_column: string, userId: string) => ({
                  maybeSingle: () => fetchProfile(userId),
                }),
              }),
            }),
          },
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
      .mockResolvedValueOnce({ error: { code: 'invalid_credentials' } });
    const auth = TestBed.inject(AuthService);
    emit('INITIAL_SESSION', null);

    await expect(auth.signIn('couple@example.test', 'fixture')).resolves.toEqual({
      status: 'authorized',
      profile: { fullName: 'Couple Fixture', role: 'COUPLE' },
    });
    await expect(auth.signIn('couple@example.test', 'incorrect')).resolves.toEqual({
      status: 'invalid-credentials',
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
