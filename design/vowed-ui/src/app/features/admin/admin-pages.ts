/**
 * Admin pages: packages, event bookings and internal storage monitoring.
 * Internal storage (GB) appears ONLY here and is marked "Admin only".
 * Payment is verified manually; there is no payment gateway.
 * A booking's package and allocation are editable only while it is a draft.
 */
import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SAMPLE_BOOKINGS, SAMPLE_PACKAGES } from '../../shared/data/sample-data';
import { EventBooking, ServicePackage, formatRm, suggestedStorageGb } from '../../shared/models/vowed.models';
import { Icon } from '../../shared/ui/icon';
import { Meter, SampleBadge, StatCard, StatusChip } from '../../shared/ui/ui';

const PAGE = `
  :host{display:flex;flex-direction:column;gap:20px}
  .head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px}
  .crumbs{font-size:13px;color:var(--v-text-subtle)}
  h1{margin:4px 0 0;font-size:30px;font-weight:600;letter-spacing:-.01em}
  h2{margin:0;font-size:16px;font-weight:600}
  .actions{display:flex;gap:8px;flex-wrap:wrap}
  .row{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
  .cols{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}
  .box{padding:22px;display:flex;flex-direction:column;gap:14px}
  .scroll{overflow-x:auto}
  .muted{color:var(--v-text-muted)}
  .admin-only{display:inline-flex;padding:4px 10px;border-radius:999px;background:var(--v-text);color:var(--v-bg);font-size:12px;font-weight:600}
  .info{display:flex;gap:12px;align-items:center;padding:14px 18px;font-size:14px;color:var(--v-text-muted)}
  .info b{color:var(--v-text)}`;

// ---------------------------------------------------------------- Package directory
@Component({
  selector: 'vw-admin-packages',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, SampleBadge, StatusChip],
  template: `
    <div class="head"><div><div class="crumbs">Admin / Packages</div><h1>Packages</h1></div>
      <a routerLink="new" class="vw-btn vw-btn--primary"><vw-icon name="plus" [size]="18" />Create package</a></div>
    <div class="vw-card info"><vw-icon name="info" /><span><b>One package = one event.</b> Each booking gets its own guest capacity,
      photo allowance and retention. Capacity locks when the couple publishes the event.</span></div>
    <div class="cards">
      @for (p of all; track p.id) {
        <div class="vw-card pc"><div class="row"><span class="vw-serif n">{{ p.name }}</span><vw-status [kind]="p.status" /></div>
          <div class="muted s">Up to {{ p.guestCapacity.toLocaleString() }} guests · {{ p.photosPerGuest }} photos each · {{ p.retentionMonths }} months</div></div>
      }
    </div>
    <div class="vw-card tbl">
      <div class="row pad">
        <div class="actions" role="group" aria-label="Filter">
          @for (f of filters; track f) { <button type="button" class="vw-tab" [attr.aria-pressed]="filter() === f" (click)="filter.set(f)">{{ f }}</button> }
        </div>
        <vw-sample label="Sample packages, prices and limits · not final" />
      </div>
      <div class="scroll"><table class="vw-table" style="min-width: 980px">
        <thead><tr><th>Package</th><th>Price per event</th><th>Guest capacity</th><th>Photos / guest</th><th>Retention</th><th>Internal allocation</th><th>Status</th><th><span class="sr">Actions</span></th></tr></thead>
        <tbody>
          @for (p of shown(); track p.id) {
            <tr><td><b>{{ p.name }}</b><div class="vw-hint">{{ p.description }}</div></td><td>{{ rm(p.priceSen) }}</td>
              <td>Up to {{ p.guestCapacity.toLocaleString() }}</td><td>{{ p.photosPerGuest }}</td><td>{{ p.retentionMonths }} months</td>
              <td class="muted">{{ p.internalStorageGb }} GB</td><td><vw-status [kind]="p.status" /></td>
              <td><a [routerLink]="p.id">Edit</a></td></tr>
          }
        </tbody>
      </table></div>
    </div>
    <p class="vw-hint">Internal allocation is for Dua Dara’s planning only and is never shown or sold to couples. Changing a package never changes events that are already published.</p>`,
  styles: PAGE + `
    .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
    .pc{padding:18px;display:flex;flex-direction:column;gap:6px} .n{font-size:24px;font-weight:600} .s{font-size:13px}
    .tbl{padding:8px 18px 6px} .pad{padding:10px 0}
    .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}`,
})
export class AdminPackagesPage {
  protected readonly all: ServicePackage[] = SAMPLE_PACKAGES;
  protected readonly filters = ['All', 'Active', 'Hidden'] as const;
  protected readonly filter = signal<'All' | 'Active' | 'Hidden'>('All');
  protected readonly shown = computed(() =>
    this.filter() === 'All' ? this.all : this.all.filter((p) => p.status === this.filter().toLowerCase()),
  );
  protected readonly rm = formatRm;
}

// ---------------------------------------------------------------- Create / edit package
@Component({
  selector: 'vw-admin-package-edit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="head"><div><div class="crumbs">Admin / Packages / {{ name() }}</div><h1>Edit package</h1></div>
      <div class="actions"><a routerLink=".." class="vw-btn vw-btn--line">Cancel</a>
        <button type="button" class="vw-btn vw-btn--primary">Save package</button></div></div>
    <div class="cols">
      <form class="main">
        <section class="vw-card box"><h2>Basics</h2>
          <div class="two">
            <label class="vw-field">Package name<input class="vw-input" name="name" [ngModel]="name()" (ngModelChange)="name.set($event)" /></label>
            <label class="vw-field">Price per event (RM)<input class="vw-input" name="price" value="1,290" />
              <span class="vw-hint">Sample value. Payment is confirmed manually.</span></label>
          </div>
          <label class="vw-field">Description<textarea class="vw-input" name="desc" rows="2">For a sanding or full majlis with up to 500 guests.</textarea></label>
          <label class="vw-field">Recommend for expected attendance<input class="vw-input" name="rec" value="300 to 500 guests" />
            <span class="vw-hint">Used when Dua Dara matches a customer’s requirements to a package.</span></label>
        </section>
        <section class="vw-card box"><div class="row"><h2>Event capacity</h2><span class="vw-hint">Fixed per event · couples can’t change it</span></div>
          <div class="three">
            <label class="vw-field">Guest capacity<input class="vw-input" type="number" name="cap" [ngModel]="capacity()" (ngModelChange)="capacity.set(+$event)" /><span class="vw-hint">Guests who can join the album</span></label>
            <label class="vw-field">Photos per guest<input class="vw-input" type="number" name="ppg" [ngModel]="photos()" (ngModelChange)="photos.set(+$event)" /><span class="vw-hint">Shown as “photos left”</span></label>
            <label class="vw-field">Album retention<select class="vw-input" name="ret"><option>3 months</option><option selected>6 months</option><option>12 months</option></select></label>
          </div>
        </section>
        <section class="vw-card box"><h2>Features included</h2>
          <div class="checks">@for (f of features; track f) { <label class="chk"><input type="checkbox" checked />{{ f }}</label> }</div>
          <h2 class="sub">Wedding themes</h2>
          <div class="checks">@for (t of themes; track t.name) {
            <label class="chk"><input type="checkbox" checked /><span class="sw" [style.background]="t.bg" [style.border-color]="t.fg"></span>{{ t.name }}</label> }</div>
        </section>
        <section class="vw-card box row">
          <div><h2>Availability</h2><div class="vw-hint">Hidden packages can still be assigned by an admin, but aren’t shown on the website.</div></div>
          <div class="seg" role="group" aria-label="Availability">
            @for (a of ['Active', 'Hidden']; track a) { <button type="button" [attr.aria-pressed]="availability() === a" (click)="availability.set(a)">{{ a }}</button> }
          </div>
        </section>
      </form>
      <aside class="aside">
        <section class="preview"><div class="eb">HOW COUPLES SEE IT</div><div class="vw-serif pn">{{ name() }}</div>
          <div class="lines">One wedding event<br />Up to {{ capacity() }} guests can join<br />{{ photos() }} photos per guest<br />
            Camera with 8 photo styles<br />Invitation in 3 themes · guest wishes<br />Album kept for 6 months</div>
          <div class="vw-serif price">RM 1,290</div></section>
        <section class="vw-card box">
          <div class="row"><h2>Internal allocation</h2><span class="admin-only">Admin only</span></div>
          <label class="vw-field">Storage per event (GB)<input class="vw-input" type="number" name="gb" [ngModel]="storage() ?? suggested()" (ngModelChange)="storage.set(+$event)" /></label>
          <p class="muted s">Suggested: <b>{{ capacity() }} guests × {{ photos() }} photos × 1.5 MB ≈ {{ suggested() }} GB</b>.
            At this size the album can’t fill up while guests stay within capacity.</p>
          <span class="vw-hint">Never shown to couples. Photo size is a system estimate.</span>
        </section>
      </aside>
    </div>`,
  styles: PAGE + `
    .main{flex:999 1 520px;min-width:0;display:flex;flex-direction:column;gap:16px}
    .aside{flex:1 1 320px;display:flex;flex-direction:column;gap:16px}
    .two{display:flex;flex-wrap:wrap;gap:12px} .two>*{flex:1 1 200px}
    .three{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
    .checks{display:flex;flex-wrap:wrap;gap:10px} .sub{font-size:13px}
    .chk{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 12px;border-radius:12px;border:1px solid var(--v-primary);background:var(--v-surface);font-size:14px;font-weight:600}
    .chk input{width:18px;height:18px;accent-color:var(--v-primary)}
    .sw{width:22px;height:22px;border-radius:6px;border:1px solid}
    .seg{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;border-radius:12px;background:var(--v-secondary)}
    .seg button{height:40px;padding:0 18px;border:0;border-radius:10px;background:transparent;color:var(--v-text-muted);font-weight:600;cursor:pointer}
    .seg button[aria-pressed=true]{background:var(--v-primary);color:var(--v-on-primary)}
    .preview{padding:22px;border-radius:16px;background:var(--v-primary);color:var(--v-on-primary);display:flex;flex-direction:column;gap:10px}
    .eb{font-size:12px;font-weight:600;letter-spacing:.16em;color:var(--v-accent)} .pn{font-size:32px}
    .lines{font-size:14px;line-height:1.75;color:var(--v-on-primary-muted)} .price{font-size:26px}
    .s{font-size:13px;line-height:1.55;margin:0}`,
})
export class AdminPackageEditPage {
  protected readonly name = signal('Classic');
  protected readonly capacity = signal(500);
  protected readonly photos = signal(20);
  protected readonly storage = signal<number | null>(null);
  protected readonly availability = signal('Active');
  protected readonly suggested = computed(() => suggestedStorageGb(this.capacity(), this.photos()));
  protected readonly features = ['Digital invitation', 'QR code', 'Guest camera · 8 presets', 'Guest wishes', 'Personal guest album', 'Album download'];
  protected readonly themes = [
    { name: 'Glasshouse', bg: '#DCE5D6', fg: '#2E4A2B' }, { name: 'Rose', bg: '#F4E3E7', fg: '#7A3E5B' }, { name: 'Ivory', bg: '#EFE6D3', fg: '#303B2D' },
  ];
}

// ---------------------------------------------------------------- New event booking (recommend + manual confirm)
@Component({
  selector: 'vw-admin-new-booking',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, SampleBadge],
  template: `
    <div class="head"><div><div class="crumbs">Admin / Customers / [Customer name] / New booking</div><h1>New event booking</h1></div>
      <a routerLink=".." class="vw-btn vw-btn--line">Back to customer</a></div>
    <div class="vw-card cust row">
      <div><b>[Customer name]</b><div class="vw-hint">[email] · returning customer · 2 existing bookings · <vw-sample /></div></div>
      <span class="muted">This creates a <b>new, separate event booking</b></span>
    </div>
    <div class="cols">
      <section class="vw-card box req"><div class="row"><h2>1 · Customer requirements</h2><span class="vw-hint">Sent [date]</span></div>
        <dl>@for (r of requirements; track r[0]) { <div><dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd></div> }</dl>
      </section>
      <section class="vw-card box rec"><div class="row"><h2>2 · Recommend a package</h2><vw-sample label="Sample packages, prices and limits · not final" /></div>
        <div class="opts" role="radiogroup" aria-label="Package">
          @for (p of options; track p.id) {
            <label class="opt" [class.on]="chosen() === p.id">
              <span class="row"><span class="vw-serif pn">{{ p.name }}</span><input type="radio" name="pk" [checked]="chosen() === p.id" (change)="chosen.set(p.id)" /></span>
              <span class="muted s">Up to {{ p.guestCapacity.toLocaleString() }} guests · {{ p.photosPerGuest }} photos each · {{ rm(p.priceSen) }}</span>
              <span class="fit" [attr.data-tone]="fit(p).tone">{{ fit(p).text }}</span>
            </label>
          }
        </div>
        <span class="vw-hint">Share the recommendation with the customer before confirming. Nothing is booked until payment is verified.</span>
      </section>
    </div>
    <div class="cols">
      <form class="vw-card box half"><h2>3 · Confirm the booking</h2>
        <div class="two"><label class="vw-field">Payment reference<input class="vw-input" name="ref" placeholder="e.g. bank transfer ref." [(ngModel)]="paymentRef" /></label>
          <label class="vw-field">Booking date<input class="vw-input" type="date" name="date" /></label></div>
        <label class="ck"><input type="checkbox" name="verified" [(ngModel)]="verified" />Payment verified manually by Dua Dara</label>
        <span class="vw-hint">Vowed doesn’t take payments. This only records what the customer bought.</span>
      </form>
      <section class="vw-card box half"><h2>4 · This event gets</h2>
        <div class="tiles">
          <div class="vw-tile"><div class="vw-hint">Guest capacity</div><div class="v vw-serif">{{ pkg().guestCapacity }}</div><div class="vw-hint">guests can join</div></div>
          <div class="vw-tile"><div class="vw-hint">Photos per guest</div><div class="v vw-serif">{{ pkg().photosPerGuest }}</div><div class="vw-hint">fixed by package</div></div>
          <div class="vw-tile"><div class="vw-hint">Album retention</div><div class="v vw-serif">{{ pkg().retentionMonths }} months</div><div class="vw-hint">after the wedding</div></div>
          <div class="dash"><div class="row"><span class="vw-hint">Internal allocation</span><span class="admin-only">Admin only</span></div>
            <div class="v vw-serif">{{ pkg().internalStorageGb }} GB</div><div class="vw-hint">editable until published</div></div>
        </div>
        <button type="button" class="vw-btn vw-btn--primary vw-btn--lg" [disabled]="!verified || !paymentRef.trim()">Confirm booking · assign {{ pkg().name }}</button>
        <span class="vw-hint center">Capacity locks when the couple publishes this event.</span>
      </section>
    </div>`,
  styles: PAGE + `
    .cust{padding:18px 22px}
    .req{flex:1 1 340px} .rec{flex:2 1 560px} .half{flex:1 1 420px}
    dl{margin:0} dl div{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid rgba(48,59,45,.08);font-size:14px}
    dt{color:var(--v-text-muted)} dd{margin:0;font-weight:600;text-align:right}
    .opts{display:flex;flex-wrap:wrap;gap:12px}
    .opt{flex:1 1 220px;display:flex;flex-direction:column;gap:6px;padding:16px;border-radius:14px;border:1px solid rgba(48,59,45,.16);background:var(--v-surface);cursor:pointer}
    .opt.on{border:2px solid var(--v-primary)} .opt input{width:18px;height:18px;accent-color:var(--v-primary)}
    .pn{font-size:22px;font-weight:600} .s{font-size:13px}
    .fit{font-size:13px;font-weight:600} .fit[data-tone=ok]{color:var(--v-primary)} .fit[data-tone=warn]{color:var(--v-warning)} .fit[data-tone=muted]{color:var(--v-text-subtle)}
    .two{display:flex;flex-wrap:wrap;gap:12px} .two>*{flex:1 1 180px}
    .ck{display:flex;gap:10px;align-items:center;font-size:14px} .ck input{width:18px;height:18px;accent-color:var(--v-primary)}
    .tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px} .v{font-size:28px;font-weight:600;line-height:1.15}
    .dash{padding:14px;border-radius:12px;background:var(--v-surface);border:1px dashed var(--v-border-strong)}
    .center{text-align:center}`,
})
export class AdminNewBookingPage {
  protected readonly expected = 480; // SAMPLE: from the customer's booking request
  protected readonly requirements: [string, string][] = [
    ['Event', 'Sanding'], ['Date', '[Wedding date]'], ['Venue', '[Venue]'],
    ['Expected attendance', `${this.expected} guests`], ['Features wanted', 'Invitation, guest camera, wishes'],
  ];
  protected readonly options = SAMPLE_PACKAGES.filter((p) => p.status === 'active');
  protected readonly chosen = signal(this.recommend());
  protected readonly pkg = computed(() => this.options.find((p) => p.id === this.chosen())!);
  protected readonly rm = formatRm;
  protected paymentRef = '';
  protected verified = false;

  /** Smallest active package whose capacity fits the expected attendance. */
  private recommend(): string {
    const fits = this.options.filter((p) => p.guestCapacity >= this.expected).sort((a, b) => a.guestCapacity - b.guestCapacity);
    return (fits[0] ?? this.options[this.options.length - 1]).id;
  }

  protected fit(p: ServicePackage): { text: string; tone: 'ok' | 'warn' | 'muted' } {
    if (p.guestCapacity < this.expected) return { text: `Too small for ${this.expected} guests`, tone: 'warn' };
    if (p.id === this.recommend()) return { text: `✓ Recommended · fits ${this.expected} guests`, tone: 'ok' };
    return { text: 'More than this event needs', tone: 'muted' };
  }
}

// ---------------------------------------------------------------- Customer event bookings
@Component({
  selector: 'vw-admin-customer-bookings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, Meter, SampleBadge, StatCard, StatusChip],
  template: `
    <div class="head"><div><div class="crumbs">Admin / Customers / [Customer name]</div><h1>Event bookings</h1></div>
      <a routerLink="new-booking" class="vw-btn vw-btn--primary"><vw-icon name="plus" [size]="18" />New booking</a></div>
    <div class="row"><span class="muted">[Customer name] · customer since [date]</span><vw-sample label="Sample data" /></div>
    <div class="stats">
      <vw-stat label="Event bookings" [value]="bookings.length" sub="each with its own package" />
      <vw-stat label="Live now" [value]="count('published')" sub="capacity locked" />
      <vw-stat label="Draft" [value]="count('draft')" sub="can still be changed" />
      <vw-stat label="Completed" [value]="count('completed')" sub="retention ended" />
    </div>
    <section class="vw-card tbl"><h2 class="pad">Bookings</h2>
      <div class="scroll"><table class="vw-table" style="min-width: 1000px">
        <thead><tr><th>Event</th><th>Date</th><th>Package</th><th>Guests</th><th>Photos / guest</th><th>Internal</th><th>Usage</th><th>Status</th><th></th></tr></thead>
        <tbody>@for (b of bookings; track b.id) {
          <tr [class.draft]="b.status === 'draft'"><td><b>[Event] · {{ b.eventName }}</b></td><td>{{ b.eventDate }}</td><td>{{ b.packageName }}</td>
            <td>{{ b.guestCapacity.toLocaleString() }}</td><td>{{ b.photosPerGuest }}</td><td class="muted">{{ b.internalStorageGb }} GB</td>
            <td class="use">@if (b.usedStorageGb) { <div class="vw-hint">{{ b.usedStorageGb }} / {{ b.internalStorageGb }} GB</div>
              <vw-meter [value]="(b.usedStorageGb / b.internalStorageGb!) * 100" /> } @else { <span class="vw-hint">Not started</span> }</td>
            <td class="st">@switch (b.status) { @case ('published') { <vw-status kind="live" /> <vw-status kind="locked" /> }
              @case ('completed') { <vw-status kind="completed" /> } @default { <vw-status kind="draft" /> } }</td>
            <td><a [routerLink]="['/admin/storage', b.id]">Details</a></td></tr>
        }</tbody>
      </table></div>
    </section>
    <div class="cols">
      @if (draft(); as d) {
        <form class="vw-card box half"><div class="row"><h2>Before publishing · {{ d.eventName }}</h2><vw-status kind="draft" /></div>
          <div class="two">
            <label class="vw-field">Package<select class="vw-input" name="pkg">@for (p of packages; track p.id) { <option [selected]="p.id === d.packageId">{{ p.name }}</option> }</select></label>
            <label class="vw-field">Internal allocation (GB)<input class="vw-input" type="number" name="gb" [ngModel]="d.internalStorageGb" /></label>
          </div>
          <label class="vw-field">Reason for change<input class="vw-input" name="reason" placeholder="e.g. customer confirmed a smaller guest list" /></label>
          <span class="vw-hint">Draft bookings can be corrected here. Once the couple publishes, the package and allocation lock until the event ends.</span>
          <button type="button" class="vw-btn vw-btn--primary start">Save changes</button>
        </form>
      }
      <section class="vw-card box half"><h2>Booking history</h2>
        @for (h of history; track $index) {
          <div class="h"><span class="dot"></span><div class="grow"><b>{{ h.t }}</b><div class="muted s">{{ h.c }}</div></div>
            <div class="vw-hint r">[date]<br />by {{ h.by }}</div></div>
        }
      </section>
    </div>`,
  styles: PAGE + `
    .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}
    .tbl{padding:8px 18px 6px} .pad{padding:12px 0 4px} tr.draft{background:var(--v-secondary)}
    .use{min-width:170px} .st{white-space:nowrap}
    .half{flex:1 1 380px} .two{display:flex;flex-wrap:wrap;gap:12px} .two>*{flex:1 1 160px} .start{align-self:flex-start}
    .h{display:flex;gap:14px;padding:12px 0;border-bottom:1px solid rgba(48,59,45,.08);font-size:14px}
    .dot{width:10px;height:10px;margin-top:5px;border-radius:5px;background:var(--v-accent);flex:none}
    .grow{flex:1} .s{font-size:13px} .r{text-align:right}`,
})
export class AdminCustomerBookingsPage {
  protected readonly bookings: EventBooking[] = SAMPLE_BOOKINGS;
  protected readonly packages = SAMPLE_PACKAGES;
  protected readonly draft = computed(() => this.bookings.find((b) => b.status === 'draft'));
  protected readonly history = [
    { t: 'Booking confirmed · Grand', c: 'Tandang · payment ref. verified', by: '[Admin]' },
    { t: 'Event published · capacity locked', c: 'Sanding · Classic · 500 guests, 20 photos', by: 'Couple' },
    { t: 'Booking confirmed · Classic', c: 'Sanding · payment ref. verified', by: '[Admin]' },
    { t: 'Album retention ended', c: 'Nikah · Intimate', by: 'System' },
  ];
  protected count(s: EventBooking['status']): number {
    return this.bookings.filter((b) => b.status === s).length;
  }
}

// ---------------------------------------------------------------- Storage monitoring (internal)
@Component({
  selector: 'vw-admin-storage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Meter, SampleBadge, StatCard, StatusChip],
  template: `
    <div class="head"><div><div class="crumbs">Admin / Storage</div><h1>Storage monitoring</h1></div></div>
    <div class="row"><span class="muted">Internal monitoring only. Couples never see storage figures.</span>
      <vw-sample label="Sample data · live once storage reporting exists" /></div>
    <div class="stats">
      <vw-stat label="Allocated to events" value="640 GB" sub="sum of internal allocations" />
      <vw-stat label="Used by guest uploads" value="214 GB" sub="33% of allocated"><vw-meter [value]="33" /></vw-stat>
      <vw-stat label="Physical files stored" value="231 GB" sub="uploads + thumbnails on the server" />
      <vw-stat label="Live events" value="18" sub="capacity locked" />
      <vw-stat label="Draft bookings" value="5" sub="allocation still editable" />
    </div>
    <div class="cols">
      <section class="vw-card box watch">
        <div class="row"><h2>Watch list</h2><span class="warn">{{ watch.length }} above 80%</span></div>
        @for (w of watch; track w.event) {
          <div class="w"><div class="row s"><a [routerLink]="w.id">{{ w.event }}</a><span class="vw-hint">{{ w.pkg }}</span></div>
            <div class="row s"><span></span><span class="pct">{{ w.used }} / {{ w.alloc }} GB · {{ pct(w) }}% · running low</span></div>
            <vw-meter [value]="pct(w)" /></div>
        }
        <span class="vw-hint">Live allocations are locked. Use this to spot unusual uploads and to tune future package allocations.</span>
      </section>
      <section class="vw-card tbl"><h2 class="pad">Usage by event</h2>
        <table class="vw-table"><thead><tr><th>Event</th><th>Customer</th><th>Package</th><th>Allocated</th><th>Used</th><th>Usage</th><th>Status</th></tr></thead>
          <tbody>@for (e of events; track $index) {
            <tr><td><b>{{ e.event }}</b></td><td>[Customer]</td><td>{{ e.pkg }}</td><td>{{ e.alloc }} GB</td><td>{{ e.used }} GB</td>
              <td class="m"><vw-meter [value]="pct(e)" /></td>
              <td class="st">@if (e.live) { <vw-status kind="live" /> <vw-status kind="locked" /> } @else { <vw-status kind="draft" /> }</td></tr>
          }</tbody></table>
      </section>
    </div>
    <p class="vw-hint">“Allocated” is set by Dua Dara per event. “Physical files stored” is what the server actually holds, including thumbnails, so the two differ.</p>`,
  styles: PAGE + `
    .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
    .watch{flex:1 1 380px;padding:16px 20px} .tbl{flex:2 1 520px;padding:8px 20px 6px} .pad{padding:12px 0 4px}
    .warn{padding:4px 10px;border-radius:999px;background:var(--v-warning-soft);color:var(--v-warning);font-size:12px;font-weight:600}
    .w{display:flex;flex-direction:column;gap:4px;padding:10px 0;border-bottom:1px solid rgba(48,59,45,.08)}
    .s{font-size:13px} .pct{font-weight:600;color:var(--v-warning)} .m{min-width:160px} .st{white-space:nowrap}`,
})
export class AdminStoragePage {
  protected readonly watch = [
    { id: 'b11', event: '[Event] · Resepsi', pkg: 'Classic', used: 13.1, alloc: 15 },
    { id: 'b12', event: '[Event] · Akad', pkg: 'Intimate', used: 3.5, alloc: 4 },
    { id: 'b13', event: '[Event] · Bertandang', pkg: 'Grand', used: 39, alloc: 45 },
  ];
  protected readonly events = [
    { event: '[Event] · Sanding', pkg: 'Classic', alloc: 15, used: 9.4, live: true },
    { event: '[Event] · Majlis', pkg: 'Grand', alloc: 45, used: 22.6, live: true },
    { event: '[Event] · Nikah', pkg: 'Classic', alloc: 15, used: 6.1, live: true },
    { event: '[Event] · Sanding', pkg: 'Intimate', alloc: 4, used: 3.5, live: true },
    { event: '[Event] · Tandang', pkg: 'Grand', alloc: 45, used: 0, live: false },
  ];
  protected pct(e: { used: number; alloc: number }): number {
    return Math.round((e.used / e.alloc) * 100);
  }
}

// ---------------------------------------------------------------- Event storage details
@Component({
  selector: 'vw-admin-event-storage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, Meter, SampleBadge, StatCard, StatusChip],
  template: `
    <div class="head"><div><div class="crumbs">Admin / Storage / [Event] · {{ b.eventName }}</div><h1>Event storage</h1></div>
      <a routerLink=".." class="vw-btn vw-btn--line">All events</a></div>
    <div class="vw-card row ev"><div><b class="big">[Event] · {{ b.eventName }}</b>
      <div class="vw-hint">[Customer] · {{ b.packageName }} package · wedding {{ b.eventDate }} · published {{ b.publishedAt }}</div></div>
      <div class="actions"><vw-status kind="live" /><vw-status kind="locked" /><vw-sample label="Sample data" /></div></div>
    <div class="cols">
      <section class="vw-card box st"><div class="row"><h2>Internal storage</h2><span class="admin-only">Admin only</span></div>
        <div class="vw-serif huge">{{ b.usedStorageGb }} <span>of {{ b.internalStorageGb }} GB</span></div>
        <vw-meter [value]="pct" [height]="12" ariaLabel="Storage used" />
        <div class="row s"><span>{{ (b.internalStorageGb! - b.usedStorageGb!).toFixed(1) }} GB headroom</span><b>{{ pct }}% used</b></div>
      </section>
      <div class="grid">
        <vw-stat label="Photos uploaded" value="6,270" sub="avg 1.5 MB each" />
        <vw-stat label="Contributing guests" value="318" sub="uploaded at least one" />
        <vw-stat label="Guests joined" value="402" [sub]="'of ' + b.guestCapacity + ' capacity'"><vw-meter [value]="80" tone="neutral" /></vw-stat>
        <vw-stat label="Expected attendance" [value]="b.expectedAttendance" sub="from requirements" />
        <vw-stat label="Photos per guest" [value]="b.photosPerGuest" sub="fixed by package" />
        <vw-stat label="Retention" [value]="b.retentionMonths + ' mo'" sub="until [date]" />
      </div>
    </div>
    <div class="cols">
      <section class="vw-card box chart"><div class="row"><h2>Photos uploaded per day</h2><span class="vw-hint">7 days either side of the wedding</span></div>
        <div class="bars" role="img" aria-label="Uploads peak on the wedding day and the day after">
          @for (d of days; track $index) { <span [style.height.%]="(d / maxDay) * 100" [class.peak]="d >= 62"></span> }
        </div>
        <div class="row vw-hint"><span>−7 days</span><b>Wedding day</b><span>+6 days</span></div>
      </section>
      <section class="vw-card box alloc"><h2>Allocation</h2>
        <label class="vw-field">Internal allocation (GB)<input class="vw-input" [value]="b.internalStorageGb" disabled /></label>
        <div class="lock"><vw-icon name="lock" [size]="18" /><span>Locked on {{ b.publishedAt }} when the couple published this event.
          Package and allocation can only change while a booking is in draft.</span></div>
        <label class="vw-field">Internal note<input class="vw-input" placeholder="e.g. heavy upload day expected" /></label>
        <button type="button" class="vw-btn vw-btn--line start">Save note</button>
      </section>
    </div>`,
  styles: PAGE + `
    .ev{padding:18px 22px} .big{font-size:18px}
    .st{flex:1 1 360px} .huge{font-size:52px;font-weight:600;line-height:1} .huge span{font-size:26px;color:var(--v-text-subtle)}
    .s{font-size:13px;color:var(--v-text-muted)}
    .grid{flex:2 1 520px;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
    .chart{flex:2 1 520px} .alloc{flex:1 1 340px}
    .bars{height:160px;display:flex;gap:6px;align-items:flex-end;border-bottom:1px solid rgba(48,59,45,.14)}
    .bars span{flex:1;max-width:34px;border-radius:6px 6px 2px 2px;background:var(--v-accent)} .bars span.peak{background:var(--v-primary)}
    .lock{display:flex;gap:10px;font-size:13px;line-height:1.5;color:var(--v-text-muted)} .lock vw-icon{color:var(--v-primary)}
    .start{align-self:flex-start}`,
})
export class AdminEventStoragePage {
  // SAMPLE: load by route param :bookingId
  protected readonly b: EventBooking = SAMPLE_BOOKINGS[1];
  protected readonly pct = Math.round((this.b.usedStorageGb! / this.b.internalStorageGb!) * 100);
  protected readonly days = [2, 3, 2, 4, 6, 9, 14, 96, 62, 18, 8, 5, 3, 2];
  protected readonly maxDay = Math.max(...this.days);
}

