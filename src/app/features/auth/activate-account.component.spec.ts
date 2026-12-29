import { signal } from '@angular/core';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import {
  AuthService,
  type InvitationResult,
  type PasswordResult,
  type ReadyAuthState,
} from '../../core/auth/auth.service';
import { ActivateAccountComponent } from './activate-account.component';

@Component({ template: '<h1>Couple portal</h1>' })
class CouplePortalStub {}

const validLink = '/activate-account?token_hash=token-fixture&type=invite';

describe('ActivateAccountComponent', () => {
  const authState = signal<ReadyAuthState>({ status: 'signed-out' });
  const verifyInvitation = vi.fn<(tokenHash: string) => Promise<InvitationResult>>();
  const setPassword = vi.fn<(password: string) => Promise<PasswordResult>>();
  const signOut = vi.fn<() => Promise<boolean>>();
  const recheck = vi.fn<() => Promise<ReadyAuthState>>();

  beforeEach(() => {
    authState.set({ status: 'signed-out' });
    verifyInvitation.mockReset();
    setPassword.mockReset();
    signOut.mockReset();
    recheck.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'activate-account', component: ActivateAccountComponent },
          { path: 'couple', component: CouplePortalStub },
        ]),
        {
          provide: AuthService,
          useValue: {
            state: authState.asReadonly(),
            whenReady: () => Promise.resolve(authState()),
            verifyInvitation,
            setPassword,
            signOut,
            recheck,
          },
        },
      ],
    });
  });

  async function open(url = validLink) {
    const harness = await RouterTestingHarness.create(url);
    await harness.fixture.whenStable();
    return { harness, view: harness.routeNativeElement as HTMLElement };
  }

  async function submit(
    harness: RouterTestingHarness,
    view: HTMLElement,
    password: string,
    confirmation = password,
  ): Promise<void> {
    for (const [id, value] of [
      ['#activate-password', password],
      ['#activate-confirmation', confirmation],
    ]) {
      const input = view.querySelector<HTMLInputElement>(id)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    view.querySelector('form')!.dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
  }

  it('verifies the invitation, sets the password and opens the Couple portal', async () => {
    verifyInvitation.mockResolvedValue('verified');
    setPassword.mockResolvedValue('saved');
    const { harness, view } = await open();

    expect(view.querySelector('h1')?.textContent).toBe('Set your password');
    expect(verifyInvitation).not.toHaveBeenCalled();
    await submit(harness, view, 'correct horse 1');

    expect(verifyInvitation).toHaveBeenCalledWith('token-fixture');
    expect(setPassword).toHaveBeenCalledWith('correct horse 1');
    expect(TestBed.inject(Router).url).toBe('/couple');
  });

  it.each([
    '/activate-account',
    '/activate-account?type=invite',
    '/activate-account?token_hash=token-fixture&type=recovery',
  ])('rejects the incomplete or wrong-type link %s without a form', async (url) => {
    const { view } = await open(url);

    expect(view.querySelector('h1')?.textContent).toBe('This link cannot be used');
    expect(view.querySelector('form')).toBeNull();
  });

  it('explains an expired or already-used link and never sets a password', async () => {
    verifyInvitation.mockResolvedValue('invalid-link');
    const { harness, view } = await open();

    await submit(harness, view, 'correct horse 1');

    expect(view.textContent).toContain('has expired, or has already been used');
    expect(view.querySelector('form')).toBeNull();
    expect(setPassword).not.toHaveBeenCalled();
  });

  it('refuses an invitation for an account that is not a customer', async () => {
    verifyInvitation.mockResolvedValue('not-customer');
    const { harness, view } = await open();

    await submit(harness, view, 'correct horse 1');

    expect(view.textContent).toContain('not for a Vowed customer account');
    expect(setPassword).not.toHaveBeenCalled();
    expect(TestBed.inject(Router).url).toBe(validLink);
  });

  it.each([
    ['', '', 'Enter a password.'],
    ['short1', 'short1', 'Use at least 10 characters.'],
    ['nine char', 'nine char', 'Use at least 10 characters.'],
    ['0123456789', '0123456789', 'one letter from A to Z and one number'],
    ['only letters', 'only letters', 'one letter from A to Z and one number'],
    ['a1' + 'é'.repeat(36), 'a1' + 'é'.repeat(36), 'The limit is 72 bytes'],
  ])('rejects the password %j before calling Auth', async (password, confirmation, message) => {
    const { harness, view } = await open();

    await submit(harness, view, password, confirmation);

    expect(view.querySelector('#activate-password-error')?.textContent).toContain(message);
    expect(view.querySelector('#activate-password')?.getAttribute('aria-invalid')).toBe('true');
    expect(verifyInvitation).not.toHaveBeenCalled();
  });

  it('requires a matching confirmation', async () => {
    const { harness, view } = await open();

    await submit(harness, view, 'correct horse 1', 'correct horses 1');

    expect(view.querySelector('#activate-confirmation-error')?.textContent).toContain(
      'The passwords do not match.',
    );
    expect(verifyInvitation).not.toHaveBeenCalled();
  });

  it('shows and hides both password fields', async () => {
    const { harness, view } = await open();
    const toggle = view.querySelector<HTMLInputElement>('.show-passwords input')!;

    toggle.click();
    await harness.fixture.whenStable();
    expect(view.querySelector('#activate-password')?.getAttribute('type')).toBe('text');
    expect(view.querySelector('#activate-confirmation')?.getAttribute('type')).toBe('text');

    toggle.click();
    await harness.fixture.whenStable();
    expect(view.querySelector('#activate-password')?.getAttribute('type')).toBe('password');
  });

  it('sends one activation request when submitted twice', async () => {
    let finish!: (result: InvitationResult) => void;
    verifyInvitation.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    setPassword.mockResolvedValue('saved');
    const { harness, view } = await open();

    await submit(harness, view, 'correct horse 1');
    view.querySelector('form')!.dispatchEvent(new Event('submit'));
    harness.fixture.detectChanges();

    expect(verifyInvitation).toHaveBeenCalledTimes(1);
    expect(view.querySelector('button[type="submit"]')?.textContent?.trim()).toBe(
      'Activating account…',
    );
    finish('verified');
    await harness.fixture.whenStable();
    expect(setPassword).toHaveBeenCalledTimes(1);
  });

  it('retries only the password after a save failure, without reusing the invitation', async () => {
    verifyInvitation.mockResolvedValue('verified');
    setPassword.mockResolvedValueOnce('unavailable').mockResolvedValueOnce('saved');
    const { harness, view } = await open();

    await submit(harness, view, 'correct horse 1');
    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      'Your password could not be saved',
    );
    expect(TestBed.inject(Router).url).toBe(validLink);

    await submit(harness, view, 'correct horse 1');
    expect(verifyInvitation).toHaveBeenCalledTimes(1);
    expect(setPassword).toHaveBeenCalledTimes(2);
    expect(TestBed.inject(Router).url).toBe('/couple');
  });

  it('reports a password Auth rejects as weak', async () => {
    verifyInvitation.mockResolvedValue('verified');
    setPassword.mockResolvedValue('weak-password');
    const { harness, view } = await open();

    await submit(harness, view, 'correct horse 1');

    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      'does not meet the account requirements',
    );
  });

  describe('while someone is logged in', () => {
    const couple: ReadyAuthState = {
      status: 'authorized',
      userId: 'couple-user',
      profile: { fullName: 'Couple Fixture', role: 'COUPLE' },
    };
    const button = (view: HTMLElement, label: string) =>
      [...view.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);

    it('offers the portal and never logs out by itself', async () => {
      authState.set(couple);
      const { view } = await open();

      expect(view.querySelector('form')).toBeNull();
      expect(view.textContent).toContain('already logged in');
      expect(view.textContent).toContain('Couple Fixture');
      expect(view.querySelector('a[href="/couple"]')?.textContent?.trim()).toBe('Go to my portal');
      expect(button(view, 'Log out and continue')).toBeUndefined();
      expect(verifyInvitation).not.toHaveBeenCalled();
      expect(signOut).not.toHaveBeenCalled();
    });

    it('activates another account and keeps the current login', async () => {
      authState.set(couple);
      verifyInvitation.mockResolvedValue('verified');
      setPassword.mockResolvedValue('saved-other-login');
      const { harness, view } = await open();

      button(view, 'Use this invitation')!.click();
      await harness.fixture.whenStable();
      await submit(harness, view, 'correct horse 1');

      expect(view.querySelector('h1')?.textContent).toBe('Your account is active');
      expect(view.textContent).toContain('Couple Fixture is still logged in');
      expect(view.querySelector('a[href="/login"]')).toBeTruthy();
      expect(TestBed.inject(Router).url).toBe(validLink);
      expect(signOut).not.toHaveBeenCalled();
    });

    it('also accepts an invitation while the current login has no portal access', async () => {
      authState.set({ status: 'denied' });
      const { harness, view } = await open();

      expect(view.textContent).not.toContain('Go to my portal');
      button(view, 'Use this invitation')!.click();
      await harness.fixture.whenStable();
      expect(view.querySelector('h1')?.textContent).toBe('Set your password');
      expect(signOut).not.toHaveBeenCalled();
    });
  });

  it('checks the login again on a retry after a connection problem', async () => {
    authState.set({ status: 'unavailable' });
    recheck.mockImplementation(async () => {
      authState.set({ status: 'signed-out' });
      return authState();
    });
    const { harness, view } = await open();

    view.querySelector('button')!.click();
    await harness.fixture.whenStable();
    expect(view.querySelector('h1')?.textContent).toBe('Set your password');
  });
});
