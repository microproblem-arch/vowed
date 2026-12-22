import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { formatRm } from '../../core/models/booking.model';
import {
  OWN_BOOKING_ERROR_MESSAGES,
  OwnBookingService,
  type OnlinePayment,
  type OwnBookingErrorKind,
  type SimulatedOutcome,
} from './own-booking.service';

type PageState =
  | { status: 'loading' }
  | { status: 'error'; error: OwnBookingErrorKind }
  | { status: 'ready'; payment: OnlinePayment };

/**
 * A pretend FPX bank for development and staging. It asks for no bank details. The backend records the chosen
 * outcome, and only in a project where simulated payments are allowed.
 */
@Component({
  selector: 'app-test-bank',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: { class: 'vowed-surface' },
  template: `
    <p class="banner" role="note">TEST BANK · SIMULATION · NO REAL MONEY</p>
    <main>
      <h1>Test banking simulator</h1>
      <p>
        This is not a real bank and not real FPX.
        <b>Never enter bank details, passwords or TAC codes.</b> This page does not ask for any.
      </p>
      @let current = state();
      @if (current.status === 'loading') {
        <p role="status">Loading the test payment…</p>
      } @else if (current.status === 'error') {
        <p role="alert">{{ messages[current.error] }}</p>
      } @else {
        @let payment = current.payment;
        <dl>
          <div>
            <dt>Pay to</dt>
            <dd>Vowed by Dua Dara (test)</dd>
          </div>
          <div>
            <dt>Booking</dt>
            <dd>{{ payment.eventName }}</dd>
          </div>
          <div>
            <dt>Simulated amount</dt>
            <dd>{{ formatRm(payment.amountSen) }}</dd>
          </div>
        </dl>
        @if (payment.status === 'started' || payment.status === 'pending') {
          <h2>Choose what the bank answers</h2>
          @if (error(); as failure) {
            <p class="error" role="alert">{{ messages[failure] }}</p>
          }
          <div class="outcomes">
            @for (option of outcomes; track option.value) {
              @if (option.value !== payment.status) {
                <button
                  type="button"
                  class="vw-btn vw-btn--line"
                  [disabled]="saving()"
                  (click)="choose(option.value)"
                >
                  {{ option.label }}
                </button>
              }
            }
          </div>
        } @else {
          <p>This test payment has already ended.</p>
        }
        <a [routerLink]="['/couple/payments', payment.id]">Return without choosing</a>
      }
    </main>
  `,
  styles: `
    :host {
      background: #fff;
      color: #1f2430;
      display: block;
      min-block-size: 100dvh;
    }

    .banner {
      background: repeating-linear-gradient(135deg, #ffd84d 0 18px, #ffcf26 18px 36px);
      color: #1f2430;
      font-weight: 700;
      letter-spacing: 0.04em;
      margin: 0;
      padding: 14px 16px;
      position: sticky;
      text-align: center;
      top: 0;
    }

    main {
      display: flex;
      flex-direction: column;
      gap: 18px;
      margin-inline: auto;
      max-inline-size: 520px;
      padding: 32px 20px;
    }

    h1,
    h2,
    p,
    dl,
    dd {
      margin: 0;
    }

    h1 {
      font-size: 28px;
    }

    h2 {
      font-size: 16px;
    }

    dl div {
      border-bottom: 1px solid #dfe2e8;
      display: flex;
      gap: 12px;
      justify-content: space-between;
      padding: 10px 0;
    }

    dd {
      font-weight: 600;
      overflow-wrap: anywhere;
      text-align: right;
    }

    .outcomes {
      display: grid;
      gap: 10px;
    }

    .error {
      color: #a3261d;
    }
  `,
})
export class TestBankComponent {
  private readonly payments = inject(OwnBookingService);
  private readonly router = inject(Router);
  private readonly paymentId = inject(ActivatedRoute).snapshot.paramMap.get('paymentId') ?? '';

  protected readonly state = signal<PageState>({ status: 'loading' });
  protected readonly saving = signal(false);
  protected readonly error = signal<OwnBookingErrorKind | null>(null);
  protected readonly outcomes: readonly { value: SimulatedOutcome; label: string }[] = [
    { value: 'succeeded', label: 'Simulate a successful payment' },
    { value: 'failed', label: 'Simulate a failed payment' },
    { value: 'pending', label: 'Simulate a pending payment' },
    { value: 'cancelled', label: 'Simulate a cancelled payment' },
  ];
  protected readonly messages = OWN_BOOKING_ERROR_MESSAGES;
  protected readonly formatRm = formatRm;

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    const result = await this.payments.getPayment(this.paymentId);
    // Only a simulated payment may be shown here.
    this.state.set(
      !result.ok
        ? { status: 'error', error: result.error }
        : result.value.isSimulated
          ? { status: 'ready', payment: result.value }
          : { status: 'error', error: 'not-found' },
    );
  }

  protected async choose(outcome: SimulatedOutcome): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.error.set(null);
    this.saving.set(true);
    const result = await this.payments.simulate(this.paymentId, outcome);
    if (result.ok) {
      await this.router.navigate(['/couple/payments', this.paymentId]);
    } else {
      this.error.set(result.error);
    }
    this.saving.set(false);
  }
}
