import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { AccountCodeService } from '../../core/auth/account-code.service';
import { AuthService } from '../../core/auth/auth.service';
import { LOAD_TURNSTILE, TURNSTILE_SITE_KEY } from '../../shared/ui/turnstile';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  const signIn = vi.fn();
  const cancelLogin = vi.fn();
  const showCheck = vi.fn();
  const registrationStatus = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    let checks = 0;
    showCheck.mockImplementation((_, options) => {
      queueMicrotask(() => options.callback(`token-${++checks}`));
      return 'widget';
    });
    registrationStatus.mockResolvedValue('closed');
    const page = (path: string) => ({ path, children: [] });
    TestBed.configureTestingModule({
      providers: [
        { provide: TURNSTILE_SITE_KEY, useValue: 'site-key' },
        { provide: LOAD_TURNSTILE, useValue: async () => ({ render: showCheck, remove: vi.fn() }) },
        provideRouter([
          { path: 'login', component: LoginComponent },
          ...['couple', 'register', 'login/code'].map(page),
        ]),
        {
          provide: AuthService,
          useValue: { state: signal({ status: 'signed-out' }), signIn, cancelLogin },
        },
        { provide: AccountCodeService, useValue: { registrationStatus } },
      ],
    });
  });

  async function open() {
    const harness = await RouterTestingHarness.create('/login');
    await harness.fixture.whenStable();
    return { harness, view: harness.routeNativeElement as HTMLElement };
  }

  function submit(view: HTMLElement) {
    view.querySelector<HTMLInputElement>('#login-email')!.value = 'aina@example.test';
    view.querySelector<HTMLInputElement>('#login-password')!.value = 'correct horse 1';
    view.querySelector('form')!.dispatchEvent(new Event('submit'));
  }

  const password = (view: HTMLElement) =>
    view.querySelector<HTMLInputElement>('#login-password')!.value;

  it('offers a code and a password reset', async () => {
    const { view } = await open();
    expect(view.querySelector('a[href="/login/code"]')?.textContent).toContain('Email me a code');
    expect(view.querySelector('a[href="/reset-password"]')).toBeTruthy();
  });

  it.each([
    ['open', true],
    ['closed', false],
    ['unavailable', false],
  ])('offers registration only while it is open (%s)', async (status, offered) => {
    registrationStatus.mockResolvedValue(status);
    const { view } = await open();
    expect(!!view.querySelector('a[href="/register"]')).toBe(offered);
  });

  it('lets an unfinished registration continue', async () => {
    signIn.mockResolvedValue({ status: 'no-profile', userId: 'new-user' });
    const { harness, view } = await open();
    submit(view);
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/register');
  });

  it('sends a password once, and does nothing with an answer after the page was left', async () => {
    let answer!: (result: object) => void;
    signIn.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { harness, view } = await open();
    submit(view);
    submit(view);
    await vi.waitFor(() => expect(signIn).toHaveBeenCalled());
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenCalledWith('aina@example.test', 'correct horse 1', 'token-1');

    await harness.navigateByUrl('/login/code');
    expect(cancelLogin).toHaveBeenCalled();
    answer({ status: 'authorized', profile: { role: 'COUPLE' } });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/login/code');
  });

  it('sends no password without a passed security check', async () => {
    showCheck.mockImplementation((_, options) => {
      queueMicrotask(() => options['error-callback']());
      return 'widget';
    });
    const { harness, view } = await open();
    submit(view);
    await harness.fixture.whenStable();
    expect(signIn).not.toHaveBeenCalled();
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('check did not pass');
    expect(password(view)).toBe('correct horse 1');
  });

  it('clears a password that was wrong', async () => {
    signIn.mockResolvedValue({ status: 'invalid-credentials' });
    const { harness, view } = await open();
    submit(view);
    await harness.fixture.whenStable();
    expect(password(view)).toBe('');
  });

  it('uses a new token after Auth refused one', async () => {
    signIn.mockResolvedValue({ status: 'check-failed' });
    const { harness, view } = await open();
    for (const token of ['token-1', 'token-2']) {
      submit(view);
      await harness.fixture.whenStable();
      expect(signIn).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), token);
      expect(password(view)).toBe('correct horse 1');
      expect(view.querySelector('[role="alert"]')?.textContent).toContain('check did not pass');
    }
  });
});
