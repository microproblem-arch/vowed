import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { onTestFinished, vi } from 'vitest';
import { AccountCodeService } from '../../core/auth/account-code.service';
import { AuthService, type AuthState } from '../../core/auth/auth.service';
import { LOAD_TURNSTILE, TURNSTILE_SITE_KEY } from '../../shared/ui/turnstile';
import { SettingsService } from '../settings/settings.service';
import { AccountCodeComponent } from './account-code.component';

const email = 'aina@example.test';
const password = 'correct horse 1';

describe('AccountCodeComponent', () => {
  const authState = signal<AuthState>({ status: 'signed-out' });
  const codes = {
    registrationStatus: vi.fn(),
    requestCode: vi.fn(),
    secondsUntilNextCode: vi.fn(),
    checkCode: vi.fn(),
    finish: vi.fn(),
    completeName: vi.fn(),
    reset: vi.fn(),
  };
  const cancelLogin = vi.fn();
  const showCheck = vi.fn();
  const recheck = vi.fn();
  const other: AuthState = {
    status: 'authorized',
    userId: 'other-user',
    profile: { fullName: 'Sofea', role: 'COUPLE' },
  };

  beforeEach(() => {
    vi.resetAllMocks();
    let checks = 0;
    showCheck.mockImplementation((_, options) => {
      queueMicrotask(() => options.callback(`token-${++checks}`));
      return 'widget';
    });
    authState.set({ status: 'signed-out' });
    codes.registrationStatus.mockResolvedValue('open');
    codes.requestCode.mockResolvedValue('sent');
    codes.secondsUntilNextCode.mockReturnValue(0);
    codes.checkCode.mockResolvedValue({ status: 'choose-password', needsName: false });
    codes.finish.mockResolvedValue('signed-in');
    const page = (path: string, purpose: string) => ({
      path,
      component: AccountCodeComponent,
      data: { purpose },
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: TURNSTILE_SITE_KEY, useValue: 'site-key' },
        { provide: LOAD_TURNSTILE, useValue: async () => ({ render: showCheck, remove: vi.fn() }) },
        provideRouter([
          page('login/code', 'login'),
          page('register', 'register'),
          page('reset-password', 'recover'),
          { path: '**', children: [] },
        ]),
        { provide: AccountCodeService, useValue: codes },
        { provide: AuthService, useValue: { state: authState, cancelLogin, recheck } },
        {
          provide: SettingsService,
          useValue: { getWhatsappNumber: async () => ({ ok: true, value: '60123456789' }) },
        },
      ],
    });
  });

  async function open(url: string) {
    const harness = await RouterTestingHarness.create(url);
    await harness.fixture.whenStable();
    const view = harness.routeNativeElement as HTMLElement;
    const settle = () => harness.fixture.whenStable();
    return {
      harness,
      view,
      settle,
      title: () => view.querySelector('h1')?.textContent,
      error: () => view.querySelector('[role="alert"]')?.textContent,
      input: (id: string) => view.querySelector<HTMLInputElement>(`#${id}`),
      button: (label: string) =>
        [...view.querySelectorAll('button')].find((item) => item.textContent?.includes(label)),
      async submit(values: Record<string, string>) {
        for (const [id, value] of Object.entries(values)) {
          const input = view.querySelector<HTMLInputElement>(`#${id}`)!;
          input.value = value;
          input.dispatchEvent(new Event('input'));
        }
        view.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
        await settle();
      },
    };
  }
  type Page = Awaited<ReturnType<typeof open>>;

  async function openCodeStep(url: string): Promise<Page> {
    const page = await open(url);
    await page.submit({ 'account-email': email });
    return page;
  }

  async function openPasswordStep(url: string): Promise<Page> {
    const page = await openCodeStep(url);
    await page.submit({ 'account-code': '12345678' });
    return page;
  }

  const newPassword = { 'new-password': password, 'password-confirmation': password };
  const url = () => TestBed.inject(Router).url;

  it('registers with a code, a name and a password, then opens the first booking', async () => {
    codes.checkCode.mockResolvedValue({ status: 'choose-password', needsName: true });
    const page = await openCodeStep('/register');
    expect(codes.requestCode).toHaveBeenCalledWith('register', email, 'token-1');
    expect(page.input('account-code')?.autocomplete).toBe('one-time-code');
    await page.submit({ 'account-code': '1234 5678' });
    expect(codes.checkCode).toHaveBeenCalledWith('1234 5678', null);

    await page.submit(newPassword);
    expect(page.view.querySelector('#account-name-error')?.textContent).toContain('your name');
    expect(codes.finish).not.toHaveBeenCalled();
    await page.submit({ 'account-name': 'Aina' });
    expect(codes.finish).toHaveBeenCalledWith(password, 'Aina', null);
    expect(url()).toBe('/couple/bookings/new');
  });

  it('logs in an active customer without a password', async () => {
    codes.checkCode.mockResolvedValue({ status: 'signed-in' });
    await openPasswordStep('/login/code');
    expect(codes.requestCode).toHaveBeenCalledWith('login', email, 'token-1');
    expect(url()).toBe('/couple');
  });

  it('resets a password and opens the portal', async () => {
    const page = await openPasswordStep('/reset-password');
    expect(codes.requestCode).toHaveBeenCalledWith('recover', email, 'token-1');
    expect(page.input('account-name')).toBeNull();
    await page.submit(newPassword);
    expect(codes.finish).toHaveBeenCalledWith(password, '', null);
    expect(url()).toBe('/couple');
  });

  it('sends an Admin to the password login', async () => {
    codes.finish.mockResolvedValue('use-login');
    const page = await openPasswordStep('/reset-password');
    await page.submit(newPassword);
    expect(page.title()).toBe('Your new password is saved');
    expect(page.view.querySelector('a[href="/login"]')).toBeTruthy();
    expect(codes.reset).toHaveBeenCalled();
  });

  it('explains closed registration, with a WhatsApp link', async () => {
    codes.registrationStatus.mockResolvedValue('closed');
    const page = await open('/register');
    expect(page.title()).toBe('Registration is not open yet');
    expect(page.view.querySelector('a[href*="60123456789"]')).toBeTruthy();
    expect(page.view.querySelector('form')).toBeNull();
  });

  it('checks again whether registration is open after a connection problem', async () => {
    codes.registrationStatus.mockResolvedValueOnce('unavailable');
    const page = await open('/register');
    expect(page.title()).toBe('Connection problem');
    page.button('Try again')!.click();
    await page.settle();
    expect(page.title()).toBe('Create your account');
  });

  it.each([
    ['', 'Enter an email address'],
    ['aina', 'Enter an email address'],
  ])('refuses the email address "%s"', async (value, message) => {
    const page = await open('/login/code');
    await page.submit({ 'account-email': value });
    expect(page.view.querySelector('#account-email-error')?.textContent).toContain(message);
    expect(codes.requestCode).not.toHaveBeenCalled();
  });

  it.each(['', '1234567', '123456789', 'abcdefgh'])(
    'does not check the code "%s"',
    async (code) => {
      const page = await openCodeStep('/login/code');
      await page.submit({ 'account-code': code });
      expect(page.view.querySelector('#account-code-error')?.textContent).toContain('8 digits');
      expect(codes.checkCode).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['wrong-code', 'wrong or no longer works'],
    ['deactivated', 'deactivated'],
    ['wait', 'Too many attempts'],
    ['unavailable', 'cannot be reached'],
  ])('explains the answer %s and keeps the step', async (status, message) => {
    codes.checkCode.mockResolvedValue({ status });
    const page = await openPasswordStep('/login/code');
    expect(page.error()).toContain(message);
    expect(page.input('account-code')?.value).toBe('12345678');
  });

  it.each([
    ['weak-password', 'account requirements'],
    ['same-password', 'already your password'],
    ['too-long', '72 bytes'],
    ['unavailable', 'cannot be reached'],
  ])('explains the refused password (%s)', async (result, message) => {
    codes.finish.mockResolvedValue(result);
    const page = await openPasswordStep('/reset-password');
    await page.submit(newPassword);
    expect(page.error()).toContain(message);
    expect(page.input('new-password')).toBeTruthy();
  });

  it('starts again when the verified session ended', async () => {
    codes.finish.mockResolvedValue('start-again');
    const page = await openPasswordStep('/reset-password');
    await page.submit(newPassword);
    expect(page.title()).toBe('Reset your password');
    expect(page.error()).toContain('Start again');
    expect(page.input('account-email')?.value).toBe(email);
  });

  it('counts down before another code can be sent', async () => {
    let seconds = 2;
    codes.secondsUntilNextCode.mockImplementation(() => seconds);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    onTestFinished(() => void vi.useRealTimers());
    const page = await openCodeStep('/login/code');
    expect(page.button('Send a new code')?.textContent).toContain('in 2 s');
    expect(page.button('Send a new code')?.disabled).toBe(true);

    seconds = 0;
    vi.advanceTimersByTime(1000);
    await page.settle();
    page.button('Send a new code')!.click();
    await page.settle();
    expect(codes.requestCode).toHaveBeenCalledTimes(2);
    expect(codes.requestCode).toHaveBeenLastCalledWith('login', email, 'token-2');
    expect(page.view.querySelector('.auth-notice')?.textContent).toContain(
      'Use the one in the newest email',
    );
  });

  it('sends no code without a passed security check, and none is needed for the code itself', async () => {
    showCheck.mockImplementationOnce((_, options) => {
      queueMicrotask(() => options['error-callback']());
      return 'widget';
    });
    const page = await openCodeStep('/reset-password');
    expect(codes.requestCode).not.toHaveBeenCalled();
    expect(page.error()).toContain('check did not pass');

    await page.submit({ 'account-email': email });
    await page.submit({ 'account-code': '12345678' });
    await page.submit(newPassword);
    expect(url()).toBe('/couple');
    expect(showCheck).toHaveBeenCalledTimes(2);
  });

  it('explains a security check that Auth refused', async () => {
    codes.requestCode.mockResolvedValue('check-failed');
    const page = await openCodeStep('/login/code');
    expect(page.error()).toContain('check did not pass');
    expect(page.input('account-email')?.value).toBe(email);
  });

  it('sends each step only once, also after a double tap', async () => {
    let answer!: (result: string) => void;
    codes.requestCode.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const page = await openCodeStep('/login/code');
    expect(page.button('Sending…')?.closest('fieldset')?.disabled).toBe(true);
    page.view.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(codes.requestCode).toHaveBeenCalledTimes(1);
    answer('sent');
    await page.settle();
    expect(page.title()).toBe('Enter your code');
  });

  it.each(['Use another email address', 'Cancel'])('forgets everything on "%s"', async (label) => {
    const page = await (label === 'Cancel' ? openPasswordStep : openCodeStep)('/reset-password');
    page.button(label)!.click();
    await page.settle();
    expect(codes.reset).toHaveBeenCalled();
    await page.submit({ 'account-email': email });
    expect(page.input('account-code')?.value).toBe('');
    await page.submit({ 'account-code': '12345678' });
    expect(page.input('new-password')?.value).toBe('');
  });

  it('forgets everything when the page is left, and does not navigate afterwards', async () => {
    let answer!: (result: string) => void;
    codes.finish.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const page = await openPasswordStep('/reset-password');
    await page.submit(newPassword);
    await page.harness.navigateByUrl('/login');
    expect(codes.reset).toHaveBeenCalled();
    expect(cancelLogin).toHaveBeenCalled();
    answer('signed-in');
    await page.settle();
    expect(url()).toBe('/login');
  });

  describe('while another account is logged in', () => {
    it('replaces that login only after the person agreed', async () => {
      authState.set(other);
      const page = await open('/login/code');
      expect(page.title()).toBe('You are already logged in');
      expect(page.view.textContent).toContain('Sofea is logged in');
      expect(page.view.querySelector('a[href="/couple"]')).toBeTruthy();

      page.button('Use another account')!.click();
      await page.settle();
      await page.submit({ 'account-email': email });
      await page.submit({ 'account-code': '12345678' });
      expect(codes.checkCode).toHaveBeenCalledWith('12345678', 'other-user');
    });

    it('asks again when an account logs in halfway, and then continues', async () => {
      const page = await openPasswordStep('/reset-password');
      authState.set(other);
      await page.settle();
      expect(page.title()).toBe('You are already logged in');

      page.button('Use another account')!.click();
      await page.settle();
      expect(page.title()).toBe('Choose a new password');
      await page.submit(newPassword);
      expect(codes.finish).toHaveBeenCalledWith(password, '', 'other-user');
    });

    it('looks for the other account when only the browser knows about it', async () => {
      codes.checkCode.mockResolvedValue({ status: 'other-login' });
      recheck.mockImplementation(async () => authState.set(other));
      const page = await openPasswordStep('/login/code');
      expect(page.title()).toBe('You are already logged in');
      expect(page.error()).toContain('Another account logged in');
    });

    it('does not show its own login as another account', async () => {
      codes.finish.mockImplementation(async () => {
        authState.set({ ...other, userId: 'code-user' });
        return 'signed-in';
      });
      const page = await openPasswordStep('/reset-password');
      const titles: (string | null | undefined)[] = [];
      const watcher = new MutationObserver(() => titles.push(page.title()));
      watcher.observe(page.view, { childList: true, subtree: true });
      await page.submit(newPassword);
      watcher.disconnect();
      expect(titles).not.toContain('You are already logged in');
      expect(url()).toBe('/couple');
    });
  });

  describe('a registration that stopped before the name', () => {
    beforeEach(() => authState.set({ status: 'no-profile', userId: 'new-user' }));

    it('asks only for the name, also while registration is closed', async () => {
      codes.registrationStatus.mockResolvedValue('closed');
      codes.completeName.mockResolvedValue('saved');
      const page = await open('/register');
      expect(page.title()).toBe('Finish your registration');
      await page.submit({ 'account-name': 'Aina' });
      expect(codes.completeName).toHaveBeenCalledWith('Aina');
      expect(url()).toBe('/couple/bookings/new');
    });

    it('never shows a typed name for another account', async () => {
      const page = await open('/register');
      const input = page.input('account-name')!;
      input.value = 'Aina';
      input.dispatchEvent(new Event('input'));
      authState.set({ status: 'no-profile', userId: 'second-user' });
      await page.settle();
      expect(page.input('account-name')?.value).toBe('');
    });

    it('leads there from the other code pages', async () => {
      const page = await open('/login/code');
      expect(page.view.querySelector('a[href="/register"]')?.textContent).toContain('Finish');
    });
  });
});
