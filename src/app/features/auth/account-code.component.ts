import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccountCodeService, type CodePurpose } from '../../core/auth/account-code.service';
import { AuthService } from '../../core/auth/auth.service';
import {
  newPasswordForm,
  passwordMessage,
  WEAK_PASSWORD_MESSAGE,
} from '../../core/auth/password-rules';
import { PORTAL_PATH_BY_ROLE } from '../../core/auth/portal-role';
import { whatsappUrl } from '../../core/phone';
import { injectWhatsappNumber } from '../settings/whatsapp-number';
import { HUMAN_CHECK_MESSAGE, HumanCheckComponent } from '../../shared/ui/human-check.component';
import { ACCOUNT_CODE_TEXT } from './account-code-text';
import { AuthLayoutComponent } from './auth-layout.component';
import { NewPasswordFieldsComponent } from './new-password-fields.component';

type Step = 'checking' | 'closed' | 'unavailable' | 'email' | 'code' | 'password' | 'use-login';
/** 'other-login' and 'name' depend on the account that is logged in, not on the code. */
type View = Step | 'other-login' | 'name';

/** The account that is logged in in this browser. Without a profile it has no name or portal yet. */
interface CurrentLogin {
  userId: string;
  name: string | null;
  portal: string | null;
}

const COUPLE_PORTAL = ['/', PORTAL_PATH_BY_ROLE.COUPLE];
const FIRST_BOOKING = [...COUPLE_PORTAL, 'bookings', 'new'];

/** Logs in, registers or resets a password with a code sent by email. The route sets the purpose. */
@Component({
  imports: [
    AuthLayoutComponent,
    HumanCheckComponent,
    NewPasswordFieldsComponent,
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './account-code.component.html',
  styleUrl: './account-code.component.scss',
})
export class AccountCodeComponent {
  private readonly codes = inject(AccountCodeService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly purpose: CodePurpose = inject(ActivatedRoute).snapshot.data['purpose'];
  protected readonly text = ACCOUNT_CODE_TEXT;
  protected readonly purposeText = ACCOUNT_CODE_TEXT.purposes[this.purpose];
  protected readonly emailControl = textControl(Validators.required, Validators.email);
  protected readonly codeControl = textControl(
    Validators.pattern(/^(\s*\d){8}\s*$/),
    Validators.required,
  );
  protected readonly nameControl = textControl(Validators.pattern(/\S/), Validators.required);
  protected readonly passwordForm = newPasswordForm();

  private readonly humanCheck = viewChild(HumanCheckComponent);
  protected readonly submitting = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly needsName = signal(false);
  /** Seconds until another code can be sent. */
  protected readonly resendIn = signal(0);
  private countdown: ReturnType<typeof setInterval> | undefined;

  private readonly step = signal<Step>(this.purpose === 'register' ? 'checking' : 'email');
  protected readonly currentLogin = computed<CurrentLogin | null>(() => {
    const state = this.auth.state();
    switch (state.status) {
      case 'authorized':
        return {
          userId: state.userId,
          name: state.profile.fullName,
          portal: `/${PORTAL_PATH_BY_ROLE[state.profile.role]}`,
        };
      case 'no-profile':
        return { userId: state.userId, name: null, portal: null };
      default:
        return null;
    }
  });
  private readonly currentUserId = computed(() => this.currentLogin()?.userId ?? null);
  /** The login that the person agreed to replace. Nobody is logged out before the last step. */
  private readonly replaceableUserId = signal<string | null>(null);
  /** Keeps still while a request or check runs, so the login it causes does not change the page. */
  protected readonly view = linkedSignal<{ next: View; busy: boolean }, View>({
    source: () => ({
      next: this.nextView(),
      busy: this.submitting() || this.auth.state().status === 'checking',
    }),
    computation: ({ next, busy }, previous) => (busy ? (previous?.value ?? 'checking') : next),
  });

  private readonly whatsappNumber = injectWhatsappNumber();
  protected readonly whatsappLink = computed(() => {
    const number = this.whatsappNumber();
    return number ? whatsappUrl(number, this.text.whatsapp) : null;
  });

  constructor() {
    if (this.purpose === 'register') {
      void this.checkRegistration();
    }
    this.destroyRef.onDestroy(() => {
      this.codes.reset();
      this.auth.cancelLogin();
      this.clearInput();
      clearInterval(this.countdown);
    });

    let firstView = true;
    effect(() => {
      this.view();
      if (!firstView) {
        this.focusAfterRender('h1');
      }
      firstView = false;
    });

    // A name typed for one unfinished account must not appear for another.
    let nameTypedFor = this.currentUserId();
    effect(() => {
      const userId = this.currentUserId();
      if (userId !== nameTypedFor && untracked(this.step) !== 'password') {
        this.nameControl.reset();
      }
      nameTypedFor = userId;
    });
  }

  private nextView(): View {
    const login = this.currentLogin();
    if (!login || login.userId === this.replaceableUserId()) {
      return this.step();
    }
    return !login.portal && this.purpose === 'register' ? 'name' : 'other-login';
  }

  protected async checkRegistration(): Promise<void> {
    this.step.set('checking');
    const status = await this.codes.registrationStatus();
    this.step.set(status === 'open' ? 'email' : status);
  }

  protected useAnotherAccount(): void {
    this.error.set('');
    this.replaceableUserId.set(this.currentUserId());
  }

  protected requestCode(): Promise<void> {
    if (!this.isValid(this.emailControl)) {
      return Promise.resolve();
    }
    return this.submit(async () => {
      const email = this.emailControl.value;
      const isResend = this.step() === 'code';
      const check = await this.humanCheck()?.check();
      if (check?.status !== 'passed') {
        if (check && check.status !== 'left') {
          this.error.set(HUMAN_CHECK_MESSAGE[check.status]);
        }
        return;
      }
      const result = await this.codes.requestCode(this.purpose, email, check.token);
      switch (result) {
        case 'sent':
          this.codeControl.reset();
          this.step.set('code');
          this.notice.set(isResend ? this.text.newCodeSent : '');
          this.startCountdown(email);
          break;
        case 'wait':
          this.error.set(this.text.waitForCode(this.codes.secondsUntilNextCode(email)));
          break;
        case 'closed':
          this.step.set('closed');
          break;
        case 'check-failed':
          this.error.set(HUMAN_CHECK_MESSAGE.failed);
          break;
        case 'unavailable':
          this.error.set(this.text.unavailable);
      }
    });
  }

  protected checkCode(): Promise<void> {
    if (!this.isValid(this.codeControl)) {
      return Promise.resolve();
    }
    return this.submit(async () => {
      const check = await this.codes.checkCode(this.codeControl.value, this.replaceableUserId());
      switch (check.status) {
        case 'choose-password':
          this.codeControl.reset();
          this.needsName.set(check.needsName);
          this.step.set('password');
          break;
        case 'signed-in':
          await this.open(COUPLE_PORTAL);
          break;
        case 'other-login':
          await this.explainOtherLogin();
          break;
        case 'use-login':
          this.showPasswordLogin();
          break;
        case 'wrong-code':
          this.error.set(this.text.wrongCode);
          break;
        case 'deactivated':
          this.error.set(this.text.deactivated);
          break;
        case 'wait':
          this.error.set(this.text.waitForCheck);
          break;
        case 'unavailable':
          this.error.set(this.text.unavailable);
      }
    });
  }

  protected finish(): Promise<void> {
    const nameIsValid = !this.needsName() || this.isValid(this.nameControl);
    if (!this.isValid(this.passwordForm) || !nameIsValid) {
      return Promise.resolve();
    }
    return this.submit(async () => {
      const result = await this.codes.finish(
        this.passwordForm.controls.password.value,
        this.nameControl.value,
        this.replaceableUserId(),
      );
      switch (result) {
        case 'signed-in':
          await this.open(this.purpose === 'register' ? FIRST_BOOKING : COUPLE_PORTAL);
          break;
        case 'other-login':
          await this.explainOtherLogin();
          break;
        case 'use-login':
          this.showPasswordLogin();
          break;
        case 'start-again':
          this.startAgain();
          this.error.set(this.text.startAgain);
          break;
        case 'weak-password':
          this.error.set(WEAK_PASSWORD_MESSAGE);
          break;
        case 'same-password':
          this.error.set(this.text.samePassword);
          break;
        case 'too-long':
          this.error.set(passwordMessage({ tooLong: true }));
          break;
        case 'invalid-name':
          this.error.set(this.text.invalidName);
          break;
        case 'unavailable':
          this.error.set(this.text.unavailable);
      }
    });
  }

  /** For an account that is logged in and whose registration stopped before the name was saved. */
  protected completeName(): Promise<void> {
    if (!this.isValid(this.nameControl)) {
      return Promise.resolve();
    }
    return this.submit(async () => {
      switch (await this.codes.completeName(this.nameControl.value)) {
        case 'saved':
          await this.open(FIRST_BOOKING);
          break;
        case 'other-login':
          await this.explainOtherLogin();
          break;
        case 'not-allowed':
          this.error.set(this.text.startAgain);
          break;
        case 'invalid-name':
          this.error.set(this.text.invalidName);
          break;
        case 'unavailable':
          this.error.set(this.text.unavailable);
      }
    });
  }

  /** Forgets the code, and everything that was typed except the email address. */
  protected startAgain(): void {
    this.codes.reset();
    const email = this.emailControl.value;
    this.clearInput();
    this.emailControl.setValue(email);
    this.error.set('');
    this.notice.set('');
    this.step.set('email');
  }

  /** Runs one request at a time, so a second tap or an Enter key does not repeat it. */
  private async submit(request: () => Promise<void>): Promise<void> {
    if (this.submitting()) {
      return;
    }
    // The browser drops the focus from a field that is disabled during the request.
    const focused = this.host.nativeElement.querySelector<HTMLElement>(':focus');
    this.submitting.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await request();
    } finally {
      this.submitting.set(false);
      // A next step has its own heading in focus, and these fields are gone then.
      if (!this.destroyRef.destroyed) {
        afterNextRender(() => focused?.focus(), { injector: this.injector });
      }
    }
  }

  private async open(path: string[]): Promise<void> {
    this.clearInput();
    if (!this.destroyRef.destroyed) {
      await this.router.navigate(path, { replaceUrl: true });
    }
  }

  private showPasswordLogin(): void {
    this.codes.reset();
    this.clearInput();
    this.step.set('use-login');
  }

  private async explainOtherLogin(): Promise<void> {
    // The page then shows the account, which may have logged in without this tab noticing.
    this.replaceableUserId.set(null);
    this.error.set(this.text.otherLogin);
    await this.auth.recheck();
  }

  private clearInput(): void {
    this.emailControl.reset();
    this.codeControl.reset();
    this.nameControl.reset();
    this.passwordForm.reset();
  }

  private startCountdown(email: string): void {
    clearInterval(this.countdown);
    const update = () => {
      this.resendIn.set(this.codes.secondsUntilNextCode(email));
      if (this.resendIn() === 0) {
        clearInterval(this.countdown);
      }
    };
    this.countdown = setInterval(update, 1000);
    update();
  }

  private isValid(control: { invalid: boolean; markAllAsTouched(): void }): boolean {
    if (control.invalid) {
      control.markAllAsTouched();
      this.focusAfterRender('[aria-invalid="true"]');
    }
    return !control.invalid;
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}

const textControl = (...validators: (typeof Validators)['required'][]) =>
  new FormControl('', { nonNullable: true, validators });
