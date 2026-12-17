/**
 * Couple portal pages for the fixed-capacity model.
 * Couples see guests, photos and percentages only, never storage (GB).
 * There is deliberately no upgrade, top-up or "request more storage" action.
 */
import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SAMPLE_BOOKINGS, SAMPLE_UPLOADS } from '../../shared/data/sample-data';
import { EventBooking, isLocked } from '../../shared/models/vowed.models';
import { Icon } from '../../shared/ui/icon';
import { LockBanner, Meter, SampleBadge, StatCard, StatusChip } from '../../shared/ui/ui';

const HEADER = `
  .head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px}
  h1{margin:4px 0 0;font-family:var(--v-font-serif);font-weight:500;font-size:40px;line-height:1.1}
  :host{display:flex;flex-direction:column;gap:20px}
  .cols{display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start}
  .wide{flex:999 1 520px;min-width:0;display:flex;flex-direction:column;gap:16px}
  .narrow{flex:1 1 320px;display:flex;flex-direction:column;gap:14px}
  .muted{color:var(--v-text-muted)}`;

// ---------------------------------------------------------------- Booking request (expected attendance)
@Component({
  selector: 'vw-couple-booking-request',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon, SampleBadge],
  template: `
    <div class="head">
      <div><div class="vw-eyebrow">New booking request · step 3 of 5</div><h1>Tell us about your event</h1></div>
      <vw-sample />
    </div>
    <ol class="steps" aria-label="Progress">
      @for (st of steps; track st) {
        <li [class.done]="$index <= 2" [attr.aria-current]="$index === 2 ? 'step' : null">{{ $index + 1 }} · {{ st }}</li>
      }
    </ol>
    <div class="cols">
      <form class="vw-pane wide card">
        <div><div class="q">How many guests are you expecting?</div>
          <p class="muted">A rough number is fine. Dua Dara uses it to recommend the right package for this event.</p></div>
        <label class="vw-field">Expected attendance
          <input class="vw-input big" type="number" min="1" name="attendance" [ngModel]="attendance()" (ngModelChange)="attendance.set(+$event)" /></label>
        <div class="quick" role="group" aria-label="Quick picks">
          @for (q of quick; track q) {
            <button type="button" class="vw-tab" [attr.aria-pressed]="attendance() === q" (click)="attendance.set(q)">{{ q === 1000 ? '1,000+' : q }}</button>
          }
        </div>
        <div class="info"><vw-icon name="info" [size]="22" />
          <span><b>Each event is booked on its own.</b> Having a nikah and a sanding? Send a request for each.
          Every event gets its own package, guest capacity and album.</span></div>
        <div class="nav"><button type="button" class="vw-btn vw-btn--line">Back</button>
          <button type="button" class="vw-btn vw-btn--primary">Continue</button></div>
      </form>
      <div class="narrow">
        <div class="vw-pane next">
          <div class="vw-eyebrow">What happens next</div>
          @for (n of next; track n.t) {
            <div class="n"><span class="num" [class.first]="$first">{{ $index + 1 }}</span>
              <div><b>{{ n.t }}</b><div class="vw-hint">{{ n.d }}</div></div></div>
          }
        </div>
        <div class="vw-pane note">Nothing is charged here. New customers send the same details through the enquiry form on the website.</div>
      </div>
    </div>`,
  styles: HEADER + `
    .steps{display:flex;gap:10px;list-style:none;margin:0;padding:0}
    .steps li{flex:1;font-size:12px;color:var(--v-text-subtle);border-top:4px solid rgba(48,59,45,.14);padding-top:8px}
    .steps li.done{border-color:var(--v-primary);color:var(--v-text)} .steps li[aria-current]{font-weight:600}
    .card{padding:26px;display:flex;flex-direction:column;gap:18px}
    .q{font-family:var(--v-font-serif);font-size:30px} p{margin:4px 0 0;font-size:14px}
    .big{font-size:20px;height:54px;max-width:260px}
    .quick{display:flex;flex-wrap:wrap;gap:8px}
    .info{display:flex;gap:12px;padding:16px;border-radius:14px;background:var(--v-secondary);font-size:14px;line-height:1.5;color:var(--v-text-muted)}
    .info vw-icon{color:var(--v-accent-deep)} .info b{color:var(--v-text)}
    .nav{display:flex;justify-content:space-between}
    .next{padding:22px;display:flex;flex-direction:column;gap:14px}
    .n{display:flex;gap:12px;font-size:14px}
    .num{flex:none;width:26px;height:26px;border-radius:13px;background:var(--v-secondary);color:var(--v-primary);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600}
    .num.first{background:var(--v-primary);color:var(--v-on-primary)}
    .note{padding:18px 22px;font-size:13px;line-height:1.5;color:var(--v-text-muted)}`,
})
export class CoupleBookingRequestPage {
  protected readonly attendance = signal(480);
  protected readonly quick = [150, 300, 500, 800, 1000];
  protected readonly steps = ['Event', 'Date & venue', 'Expected guests', 'Features', 'Send'];
  protected readonly next = [
    { t: 'You send your requirements', d: 'Event, date, expected guests and the features you want.' },
    { t: 'Dua Dara recommends a package', d: 'Matched to your guest numbers. We’ll explain what’s included.' },
    { t: 'Confirm and pay', d: 'Payment is arranged and confirmed manually by our team.' },
    { t: 'Your event is set up', d: 'With its own guest capacity, photo allowance and album.' },
  ];
}

// ---------------------------------------------------------------- Your package (locked)
@Component({
  selector: 'vw-couple-package',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, LockBanner, SampleBadge, StatusChip],
  template: `
    <div class="head">
      <div><div class="vw-eyebrow">Selected event · package</div><h1>Your package</h1></div>
      <div class="chips"><vw-status kind="live" />@if (locked()) { <vw-status kind="locked" /> }</div>
    </div>
    <div class="cols">
      <div class="wide">
        <section class="vw-pane hero">
          <div class="row"><div><div class="vw-eyebrow">[Event] · {{ current().eventName }}</div>
            <div class="pkg vw-serif">{{ current().packageName }}</div></div><vw-sample label="Sample package" /></div>
          <div class="tiles">
            <div class="vw-tile"><div class="vw-hint">Guests who can join</div><div class="v vw-serif">Up to {{ current().guestCapacity }}</div>
              <div class="vw-hint">your estimate: {{ current().expectedAttendance }}</div></div>
            <div class="vw-tile"><div class="vw-hint">Photos per guest</div><div class="v vw-serif">{{ current().photosPerGuest }}</div>
              <div class="vw-hint">shown as “photos left”</div></div>
            <div class="vw-tile"><div class="vw-hint">Album kept</div><div class="v vw-serif">{{ current().retentionMonths }} months</div>
              <div class="vw-hint">until [date]</div></div>
          </div>
          @if (locked()) {
            <vw-lock-banner title="Your package is locked for this event">
              It was fixed when you published on {{ current().publishedAt }}, so your guests get exactly what you booked.
              Packages can’t be upgraded or changed while the event is running.
            </vw-lock-banner>
          }
        </section>
        <section class="vw-pane incl">
          <h2>Included with this event</h2>
          <ul>@for (f of included; track f) { <li><vw-icon name="check" [size]="18" [stroke]="2.4" />{{ f }}</li> }</ul>
        </section>
      </div>
      <div class="narrow">
        <section class="vw-pane list">
          <div class="row"><h2>Your bookings</h2><vw-sample /></div>
          @for (b of bookings; track b.id) {
            <article class="bk" [class.sel]="b.id === current().id">
              <div class="row"><b>[Event] · {{ b.eventName }}</b>
                <span class="chips">
                  @switch (b.status) {
                    @case ('published') { <vw-status kind="live" /><vw-status kind="locked" /> }
                    @case ('completed') { <vw-status kind="completed" /> }
                    @default { <vw-status kind="draft" /> }
                  }
                </span></div>
              <div class="muted small">{{ b.packageName }} · up to {{ b.guestCapacity }} guests</div>
              <div class="vw-hint">{{ hint(b) }}</div>
            </article>
          }
          <a routerLink="../booking-request" class="vw-btn vw-btn--line"><vw-icon name="plus" [size]="18" />Request a new event booking</a>
        </section>
        <div class="vw-pane note">Each booking is separate. Guest capacity and photos can’t be moved from one event to another.</div>
      </div>
    </div>`,
  styles: HEADER + `
    .chips{display:flex;gap:6px;flex-wrap:wrap}
    .row{display:flex;justify-content:space-between;align-items:center;gap:10px}
    .hero{padding:26px;display:flex;flex-direction:column;gap:18px}
    .pkg{font-size:48px;font-weight:500;line-height:1.05}
    .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
    .v{font-size:28px;font-weight:600;line-height:1.15}
    h2{margin:0;font-size:16px;font-weight:600}
    .incl{padding:22px 24px} ul{list-style:none;margin:8px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));column-gap:20px}
    li{display:flex;gap:10px;align-items:center;font-size:14px;padding:7px 0} li vw-icon{color:var(--v-primary)}
    .list{padding:20px;display:flex;flex-direction:column;gap:10px}
    .bk{padding:14px;border-radius:14px;border:1px solid rgba(48,59,45,.12);background:rgba(255,253,248,.6);display:flex;flex-direction:column;gap:6px}
    .bk.sel{border:2px solid var(--v-primary);background:var(--v-surface)}
    .small{font-size:13px}
    .note{padding:16px 20px;font-size:13px;line-height:1.5;color:var(--v-text-muted)}`,
})
export class CouplePackagePage {
  // SAMPLE: load the couple's bookings; RLS must restrict to their own customer_id.
  protected readonly bookings: EventBooking[] = SAMPLE_BOOKINGS;
  protected readonly current = signal(SAMPLE_BOOKINGS[1]);
  protected readonly locked = computed(() => isLocked(this.current()));
  protected readonly included = ['Digital invitation & QR code', 'Guest camera with 8 photo styles',
    'Glasshouse, Rose and Ivory themes', 'Guest wishes', 'Private guest album', 'Album download'];

  hint(b: EventBooking): string {
    if (b.id === this.current().id) return 'Selected event';
    if (b.status === 'completed') return 'Album download ended [date]';
    if (b.status === 'draft') return 'Not published yet. Ask Dua Dara before publishing if anything needs to change.';
    return '';
  }
}

// ---------------------------------------------------------------- Guest uploads
@Component({
  selector: 'vw-couple-uploads',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Meter, SampleBadge, StatCard],
  template: `
    <div class="head"><div><div class="vw-eyebrow">Selected event · guest uploads</div><h1>Guest uploads</h1></div></div>
    <div class="stats">
      <vw-stat label="Photos shared" [value]="u.photosShared.toLocaleString()" sub="by your guests" />
      <vw-stat label="Guests joined" [value]="u.guestsJoined" [sub]="'of up to ' + capacity">
        <vw-meter [value]="(u.guestsJoined / capacity) * 100" tone="neutral" ariaLabel="Guests joined" /></vw-stat>
      <vw-stat label="Contributing guests" [value]="u.contributingGuests" sub="shared at least one photo" />
      <vw-stat label="Guest wishes" [value]="u.wishes" sub="newest 2 hours ago" />
    </div>
    <div class="cols">
      <section class="vw-pane wide funnel">
        <div class="row"><h2>From guests to photos</h2><vw-sample label="Sample data" /></div>
        @for (f of funnel(); track f.label) {
          <div class="fr">
            <div><b>{{ f.label }}</b><div class="vw-hint" [class.it]="f.value === '—'">{{ f.sub }}</div></div>
            <div class="vw-serif num" [class.dim]="f.value === '—'">{{ f.value }}</div>
            <div>@if (f.pct) { <vw-meter [value]="f.pct" [height]="10" tone="neutral" [ariaLabel]="f.label" /> }</div>
          </div>
        }
      </section>
      <div class="narrow">
        <section class="vw-pane box">
          <h2>How guest uploads work</h2>
          @for (r of rules(); track r.t) {
            <div class="rule"><span class="num-s">{{ $index + 1 }}</span><span><b>{{ r.t }}</b> {{ r.d }}</span></div>
          }
          <div class="vw-hint">Set by your Classic package. <a routerLink="../package">See package</a></div>
        </section>
        <section class="vw-pane box">
          <h2>Album timeline</h2>
          <div class="rule"><span class="dot"></span><span><b>On the day</b><br /><span class="vw-hint">Photos appear as guests share them</span></span></div>
          <div class="rule"><span class="dot hollow"></span><span><b>After</b><br /><span class="vw-hint">Download everything before [retention end date]</span></span></div>
        </section>
      </div>
    </div>`,
  styles: HEADER + `
    .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
    .row{display:flex;justify-content:space-between;align-items:center}
    h2{margin:0;font-size:16px;font-weight:600}
    .funnel{padding:18px 22px}
    .fr{display:grid;grid-template-columns:200px 90px minmax(0,1fr);gap:14px;align-items:center;padding:10px 0;border-bottom:1px solid rgba(48,59,45,.08);font-size:14px}
    .num{font-size:26px;font-weight:600} .dim{color:var(--v-text-subtle)} .it{font-style:italic}
    .box{padding:20px 22px;display:flex;flex-direction:column;gap:12px}
    .rule{display:flex;gap:12px;font-size:13px;line-height:1.45;color:var(--v-text-muted)} .rule b{color:var(--v-text)}
    .num-s{flex:none;width:26px;height:26px;border-radius:13px;background:var(--v-secondary);color:var(--v-primary);display:flex;align-items:center;justify-content:center;font-weight:600}
    .dot{flex:none;width:12px;height:12px;margin-top:4px;border-radius:6px;background:var(--v-primary)}
    .dot.hollow{background:none;border:2px solid var(--v-primary);box-sizing:border-box}`,
})
export class CoupleUploadsPage {
  protected readonly u = SAMPLE_UPLOADS;
  protected readonly capacity = 500;
  protected readonly photosPerGuest = 20;
  protected readonly funnel = computed(() => [
    { label: 'Expected attendance', value: '480', sub: 'From your booking request', pct: 96 },
    { label: 'RSVP', value: '—', sub: 'Optional, coming later', pct: 0 },
    { label: 'Joined on Vowed', value: String(this.u.guestsJoined), sub: 'Entered their name', pct: (this.u.guestsJoined / this.capacity) * 100 },
    { label: 'Contributing guests', value: String(this.u.contributingGuests), sub: 'Shared at least one photo', pct: (this.u.contributingGuests / this.capacity) * 100 },
    { label: 'Photos shared', value: this.u.photosShared.toLocaleString(), sub: `≈ ${Math.round(this.u.photosShared / this.u.contributingGuests)} per contributor`, pct: 0 },
  ]);
  protected readonly rules = computed(() => [
    { t: `Up to ${this.capacity} guests`, d: 'can join this event’s album with their name.' },
    { t: `${this.photosPerGuest} photos each`, d: 'Guests see “photos left” on the camera.' },
    { t: 'No sign-up for guests', d: 'They scan your QR code and start.' },
  ]);
}
