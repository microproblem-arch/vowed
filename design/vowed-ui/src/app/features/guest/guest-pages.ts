/**
 * Guest journey pages (mobile-first, one-handed, readable outdoors).
 * Text in [brackets] and the "Sample" badges mark placeholder content to wire to Supabase.
 */
import {
  ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Icon } from '../../shared/ui/icon';
import { Meter, SampleBadge } from '../../shared/ui/ui';
import { GuestSession } from './guest-session';

const PAGE = `:host{display:flex;flex-direction:column;gap:16px;padding:20px 16px max(24px,env(safe-area-inset-bottom));min-height:100dvh;box-sizing:border-box}
  .center{text-align:center}
  h1{margin:0;font-family:var(--v-font-serif);font-weight:500;line-height:1.1}
  p{margin:0}
  .muted{color:var(--v-text-muted);font-size:15px;line-height:1.5}
  .names{font-family:var(--v-font-serif);font-size:44px;line-height:1.05}
  .amp{color:var(--v-accent-deep);font-style:italic}
  .row{display:flex;align-items:center;gap:12px}
  .spacer{flex:1}`;

// ---------------------------------------------------------------- 01 Invitation
@Component({
  selector: 'vw-guest-invitation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <div class="vw-pane card center" data-wedding-theme="glasshouse">
      <img class="arch" src="/images/vowed/venue.webp" alt="The wedding venue" />
      <div class="vw-eyebrow">Walimatulurus</div>
      <h1 class="names">{{ s.bride() }} <span class="amp">&amp;</span><br />{{ s.groom() }}</h1>
      <p class="muted quote">“[Welcome message from the couple]”</p>
      <div class="when">
        <div><b>[Saturday, Date]</b> · [Start time]</div>
        <div>[Venue name]</div>
        <div class="vw-hint">[Venue address]</div>
      </div>
    </div>
    <a routerLink="../name" class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block">Join &amp; share memories</a>
    <p class="vw-hint center">No app to install · works in your browser</p>
    <p class="vw-hint center">Powered by <span class="vw-serif brand">Vowed</span></p>`,
  styles: PAGE + `
    .card{padding:18px 18px 24px;display:flex;flex-direction:column;gap:12px;align-items:center}
    .arch{width:100%;max-width:260px;aspect-ratio:3/4;object-fit:cover;border-radius:999px 999px 18px 18px;border:6px solid var(--w-bg)}
    .quote{font-family:var(--v-font-serif);font-style:italic;font-size:18px}
    .when{display:flex;flex-direction:column;gap:4px;font-size:15px}
    .brand{font-size:16px;color:var(--v-text)}`,
})
export class GuestInvitationPage {
  protected readonly s = inject(GuestSession);
}

// ---------------------------------------------------------------- 02 Name entry
@Component({
  selector: 'vw-guest-name',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <div class="center vw-serif couple">{{ s.bride() }} &amp; {{ s.groom() }}</div>
    <form class="vw-pane card" (ngSubmit)="continue()">
      <div class="vw-eyebrow">Selamat datang!</div>
      <h1>What should we call you?</h1>
      <label class="vw-field">Your name
        <input class="vw-input big" name="name" [(ngModel)]="name" required maxlength="40" autocomplete="name" />
        <span class="vw-hint">Shown to the couple with your photos and wishes.</span>
      </label>
      <button class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block" [disabled]="!name.trim()">Continue</button>
    </form>
    <div class="vw-pane steps">
      <div class="vw-eyebrow">How it works</div>
      @for (st of steps; track $index) {
        <div class="row"><span class="num">{{ $index + 1 }}</span>{{ st }}</div>
      }
    </div>
    <p class="vw-hint center">No email or password. Your photos go to the couple's private album, not to other guests.</p>`,
  styles: PAGE + `
    .couple{font-size:22px;padding-top:8px}
    .card{padding:22px;display:flex;flex-direction:column;gap:16px} h1{font-size:30px}
    .big{height:54px;font-size:18px}
    .steps{padding:18px;display:flex;flex-direction:column;gap:12px;font-size:15px}
    .num{flex:none;width:28px;height:28px;border-radius:14px;background:var(--v-secondary);color:var(--v-primary);
      display:flex;align-items:center;justify-content:center;font-weight:600;font-size:13px}`,
})
export class GuestNamePage {
  protected readonly s = inject(GuestSession);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected name = this.s.guestName() ?? '';
  protected readonly steps = ['Take or choose photos', 'Pick a style, then upload', 'Leave a wish for the couple'];

  continue(): void {
    if (!this.name.trim()) return;
    this.s.setName(this.name);
    this.router.navigate(['..', 'home'], { relativeTo: this.route });
  }
}

// ---------------------------------------------------------------- 03 Guest home
@Component({
  selector: 'vw-guest-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, Meter],
  template: `
    <header class="row">
      <span class="mono vw-serif">{{ s.bride().charAt(0) }}<span class="amp">&amp;</span>{{ s.groom().charAt(0) }}</span>
      <span class="spacer"></span>
    </header>
    <div>
      <p class="muted">Hi, {{ s.guestName() ?? 'guest' }}</p>
      <h1 class="title">Capture today for<br /><span class="vw-serif">{{ s.bride() }} &amp; {{ s.groom() }}</span></h1>
    </div>

    <a [routerLink]="cameraLink()" class="hero">
      <span class="well"><vw-icon name="cam" [size]="26" /></span>
      <span><b>Take a photo</b><br /><small>Open your camera</small></span>
    </a>

    <div class="grid">
      <a [routerLink]="s.blockedRoute() ? '../' + s.blockedRoute() : '../camera'" class="vw-pane tile">
        <vw-icon name="img" /><b>Upload from gallery</b><small>Photos already on your phone</small></a>
      <a routerLink="../album" class="vw-pane tile"><vw-icon name="grid" /><b>My album</b><small>Photos you shared</small></a>
      <a routerLink="../wish" class="vw-pane tile wide"><vw-icon name="pen" /><b>Leave a wish</b><small>A doa or a sweet note</small></a>
    </div>

    <div class="vw-pane allowance">
      <div class="row"><b>Your photos</b><span class="spacer"></span>
        <span class="muted">{{ s.photosUsed() }} of {{ s.photosPerGuest() }} used</span></div>
      <vw-meter [value]="(s.photosUsed() / s.photosPerGuest()) * 100" tone="neutral" ariaLabel="Photos used" />
      <span class="vw-hint">Album open for uploads until [date, time]</span>
    </div>`,
  styles: PAGE + `
    .mono{font-size:26px}
    .title{font-size:30px;margin-top:4px} .title span{font-size:34px}
    .hero{display:flex;align-items:center;gap:16px;padding:20px;border-radius:22px;background:var(--v-primary);
      color:var(--v-on-primary);text-decoration:none;font-size:17px}
    .hero small{color:var(--v-on-primary-muted);font-size:13px}
    .well{width:56px;height:56px;border-radius:28px;background:rgba(247,243,233,.14);display:flex;align-items:center;justify-content:center}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .tile{padding:16px;display:flex;flex-direction:column;gap:6px;text-decoration:none;min-height:110px;font-size:15px}
    .tile small{color:var(--v-text-subtle);font-size:12px}
    .wide{grid-column:span 2;min-height:auto}
    .allowance{padding:16px 18px;display:flex;flex-direction:column;gap:8px}`,
})
export class GuestHomePage {
  protected readonly s = inject(GuestSession);
  protected readonly cameraLink = computed(() => '../' + (this.s.blockedRoute() ?? 'camera'));
}

// ---------------------------------------------------------------- 07 Gallery selection
@Component({
  selector: 'vw-guest-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon],
  template: `
    <header class="row">
      <a routerLink="../camera" class="vw-pane back" aria-label="Back"><vw-icon name="back" /></a>
      <h1 class="h">Choose photos</h1><span class="spacer"></span>
      <span class="left">{{ s.photosLeft() }} photos left</span>
    </header>
    <div class="grid">
      @for (p of previews(); track p.url; let i = $index) {
        <button type="button" class="tile" [attr.aria-pressed]="selected().has(i)" (click)="toggle(i)"
          [disabled]="!selected().has(i) && selected().size >= s.photosLeft()">
          <img [src]="p.url" [alt]="'Photo ' + (i + 1)" />
          <span class="tick">@if (selected().has(i)) { <vw-icon name="check" [size]="14" [stroke]="3" /> }</span>
        </button>
      } @empty {
        <p class="muted">No photos selected. Go back and pick some from your gallery.</p>
      }
    </div>
    <div class="vw-pane foot">
      <div class="row"><b>{{ selected().size }} selected</b><span class="spacer"></span>
        <span class="muted">{{ s.photosLeft() - selected().size }} left after this upload</span></div>
      <button type="button" class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block" [disabled]="!selected().size" (click)="upload()">
        <vw-icon name="up" [size]="18" />Upload {{ selected().size }} photos</button>
    </div>`,
  styles: PAGE + `
    .back{width:44px;height:44px;display:flex;align-items:center;justify-content:center;border-radius:22px}
    .h{font-size:24px} .left{padding:8px 12px;border-radius:999px;background:var(--v-primary);color:var(--v-on-primary);font-size:13px;font-weight:600}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
    .tile{position:relative;aspect-ratio:1;padding:0;border:0;border-radius:12px;overflow:hidden;cursor:pointer;background:var(--v-secondary)}
    .tile img{width:100%;height:100%;object-fit:cover;display:block}
    .tile[aria-pressed=true]{outline:3px solid var(--v-primary);outline-offset:-3px} .tile[aria-pressed=true] img{opacity:.82}
    .tile:disabled{cursor:not-allowed} .tile:disabled img{opacity:.45}
    .tick{position:absolute;right:6px;top:6px;width:26px;height:26px;border-radius:13px;border:2px solid #fff;
      background:rgba(34,35,32,.25);display:flex;align-items:center;justify-content:center;color:var(--v-on-primary);box-sizing:border-box}
    .tile[aria-pressed=true] .tick{background:var(--v-primary);border:0}
    .foot{position:sticky;bottom:12px;margin-top:auto;padding:14px 16px;display:flex;flex-direction:column;gap:10px}`,
})
export class GuestGalleryPage {
  protected readonly s = inject(GuestSession);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly previews = signal(this.s.pickedFiles().map((f) => ({ file: f, url: URL.createObjectURL(f) })));
  protected readonly selected = signal(new Set<number>(
    this.previews().map((_, i) => i).slice(0, this.s.photosLeft()),
  ));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.previews().forEach((p) => URL.revokeObjectURL(p.url)));
  }

  toggle(i: number): void {
    this.selected.update((set) => {
      const next = new Set(set);
      if (next.has(i)) next.delete(i);
      else if (next.size < this.s.photosLeft()) next.add(i);
      return next;
    });
  }

  upload(): void {
    // TODO: resize/compress large photos (e.g. max 2048px, JPEG 0.85) before upload.
    this.s.enqueue([...this.selected()].map((i) => this.previews()[i].file));
    this.s.pickedFiles.set([]);
    this.router.navigate(['..', 'upload'], { relativeTo: this.route });
  }
}

// ---------------------------------------------------------------- 08 Upload progress
interface UploadItem { name: string; progress: number; state: 'queued' | 'uploading' | 'done' | 'failed'; }

@Component({
  selector: 'vw-guest-upload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Meter],
  template: `
    <div class="vw-eyebrow">Uploading</div>
    <h1 class="h">Sending your photos<br /><span class="muted-serif">to the couple</span></h1>
    <div class="vw-pane box">
      <div class="row"><b>{{ doneCount() }} of {{ items().length }} uploaded</b></div>
      <vw-meter [value]="items().length ? (doneCount() / items().length) * 100 : 0" tone="neutral" [height]="10" ariaLabel="Upload progress" />
      @for (it of items(); track $index) {
        <div class="item">
          <div class="row"><span>{{ it.name }}</span><span class="spacer"></span>
            @switch (it.state) {
              @case ('done') { <span class="ok">Uploaded ✓</span> }
              @case ('failed') { <span class="bad">Failed</span> }
              @case ('uploading') { <span class="muted">Uploading {{ it.progress }}%</span> }
              @default { <span class="muted">Waiting</span> }
            }
          </div>
          @if (it.state === 'failed') {
            <div class="row fail"><span>Connection lost. Your photo is safe on this phone.</span>
              <button type="button" class="vw-btn vw-btn--line" (click)="retry($index)">Retry</button></div>
          }
        </div>
      }
    </div>
    <p class="vw-hint">Keep this page open until uploads finish. Weak signal at the hall? Uploads continue when the connection returns.</p>
    <a routerLink="../album" class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block">View my album</a>
    <a routerLink="../home" class="center link">Back to guest home</a>`,
  styles: PAGE + `
    .h{font-size:32px} .muted-serif{color:var(--v-text-muted);font-style:italic}
    .box{padding:18px;display:flex;flex-direction:column;gap:12px}
    .item{display:flex;flex-direction:column;gap:6px;padding-top:10px;border-top:1px solid rgba(48,59,45,.08);font-size:14px}
    .ok{color:var(--v-primary);font-weight:600} .bad{color:var(--v-danger);font-weight:600}
    .fail{font-size:13px;color:var(--v-text-muted)}
    .link{font-size:14px;font-weight:600;padding:8px}`,
})
export class GuestUploadPage {
  protected readonly s = inject(GuestSession);
  protected readonly items = signal<UploadItem[]>(
    this.s.queue().map((_, i) => ({ name: `Photo ${i + 1}`, progress: 0, state: 'queued' })),
  );
  protected readonly doneCount = computed(() => this.items().filter((i) => i.state === 'done').length);

  constructor() {
    // TODO: replace the simulation with Supabase Storage uploads to the event's private bucket,
    // then insert a photo row via an RPC that checks the guest allowance + event capacity server-side.
    void this.runAll();
  }

  private async runAll(): Promise<void> {
    for (let i = 0; i < this.items().length; i++) await this.upload(i);
    this.s.clearQueue();
  }

  private async upload(i: number): Promise<void> {
    for (let p = 0; p <= 100; p += 20) {
      this.patch(i, { state: 'uploading', progress: p });
      await new Promise((r) => setTimeout(r, 120));
    }
    this.patch(i, { state: 'done', progress: 100 });
    this.s.markUploaded();
  }

  protected retry(i: number): void {
    void this.upload(i);
  }

  private patch(i: number, v: Partial<UploadItem>): void {
    this.items.update((list) => list.map((it, j) => (j === i ? { ...it, ...v } : it)));
  }
}

// ---------------------------------------------------------------- 09 My album (own photos only)
@Component({
  selector: 'vw-guest-album',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, SampleBadge],
  template: `
    <header class="row"><a routerLink="../home" class="vw-pane back" aria-label="Back"><vw-icon name="back" /></a>
      <span class="vw-eyebrow">My album</span><span class="spacer"></span><vw-sample /></header>
    <h1 class="h">Your moments,<br /><span class="vw-serif it">{{ s.guestName() ?? '[Guest name]' }}</span></h1>
    <div class="grid">
      @for (p of photos; track $index) {
        <figure class="ph">
          <img [src]="p.src" [alt]="p.caption" />
          <figcaption>“{{ p.caption }}” <small>You · [time]</small></figcaption>
        </figure>
      }
    </div>
    <a [routerLink]="s.blockedRoute() ? '../' + s.blockedRoute() : '../camera'" class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block">
      <vw-icon name="cam" [size]="18" />Add more photos</a>
    <p class="vw-hint center">Only you and the couple see these photos.</p>`,
  styles: PAGE + `
    .back{width:44px;height:44px;display:flex;align-items:center;justify-content:center;border-radius:22px}
    .h{font-size:30px} .it{font-style:italic}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .ph{margin:0;position:relative;border-radius:16px;overflow:hidden;aspect-ratio:3/4}
    .ph img{width:100%;height:100%;object-fit:cover;display:block}
    figcaption{position:absolute;left:0;right:0;bottom:0;padding:24px 10px 10px;font-size:13px;color:#fff;
      background:linear-gradient(0deg,rgba(20,20,18,.78),rgba(20,20,18,0))}
    figcaption small{display:block;opacity:.85;font-size:11px}`,
})
export class GuestAlbumPage {
  protected readonly s = inject(GuestSession);
  // SAMPLE: load this guest's own photos only (RLS: uploader = current guest session).
  protected readonly photos = [
    { src: '/images/vowed/sample-photo-a.webp', caption: 'Geng sekolah' },
    { src: '/images/vowed/sample-photo-b.webp', caption: 'Ucapan pengantin' },
    { src: '/images/vowed/sample-photo-d.webp', caption: 'Selamat pengantin baru' },
    { src: '/images/vowed/sample-photo-c.webp', caption: 'Potong kek!' },
  ];
}

// ---------------------------------------------------------------- 10 Write a wish
@Component({
  selector: 'vw-guest-wish',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon],
  template: `
    <header class="row"><a routerLink="../home" class="vw-pane back" aria-label="Back"><vw-icon name="back" /></a>
      <span class="vw-eyebrow">Guest wishes</span></header>
    <h1 class="h">A wish for<br /><span class="vw-serif it">{{ s.bride() }} &amp; {{ s.groom() }}</span></h1>
    <form class="vw-pane card" (ngSubmit)="send()">
      <div class="row"><span class="muted">Signed as <b>{{ s.guestName() ?? '[Guest name]' }}</b></span><span class="spacer"></span>
        <a routerLink="../name" class="change">Change</a></div>
      <label class="vw-field">Your wish
        <textarea class="vw-input" name="wish" rows="6" [(ngModel)]="wish" [maxlength]="limit"></textarea>
        <span class="row vw-hint"><span>Only the couple can read this.</span><span class="spacer"></span>{{ wish.length }} / {{ limit }}</span>
      </label>
      <button class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block" [disabled]="!wish.trim()">Send wish</button>
    </form>`,
  styles: PAGE + `
    .back{width:44px;height:44px;display:flex;align-items:center;justify-content:center;border-radius:22px}
    .h{font-size:30px} .it{font-style:italic}
    .card{padding:20px;display:flex;flex-direction:column;gap:14px}
    .change{font-size:14px;font-weight:600;padding:10px 0}`,
})
export class GuestWishPage {
  protected readonly s = inject(GuestSession);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  /** SAMPLE: character limit is a pending business decision. */
  protected readonly limit = 500;
  protected wish = '';

  send(): void {
    // TODO: insert into wishes (event_id, guest_session, text) via Supabase.
    this.router.navigate(['..', 'thanks'], { relativeTo: this.route });
  }
}

// ---------------------------------------------------------------- 11 Thank you
@Component({
  selector: 'vw-guest-thanks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, SampleBadge],
  template: `
    <div class="spacer"></div>
    <div class="center stack">
      <div class="vw-eyebrow">Terima kasih</div>
      <h1 class="h">Your wish is on its way to<br /><span class="vw-serif it">{{ s.bride() }} &amp; {{ s.groom() }}</span></h1>
      <div class="vw-pane sum"><span><b>{{ s.photosUsed() }}</b> photos</span><span><b>[1]</b> wish</span></div>
      <span class="vw-hint">Shared today · <vw-sample /></span>
    </div>
    <div class="spacer"></div>
    <a [routerLink]="s.blockedRoute() ? '../' + s.blockedRoute() : '../camera'" class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block">Capture more memories</a>
    <a routerLink="../home" class="center link">Back to guest home</a>`,
  styles: PAGE + `
    .stack{display:flex;flex-direction:column;gap:14px;align-items:center}
    .h{font-size:30px} .it{font-style:italic;font-size:36px}
    .sum{display:flex;gap:28px;padding:14px 22px;font-size:15px}
    .link{font-size:14px;font-weight:600;padding:8px}`,
})
export class GuestThanksPage {
  protected readonly s = inject(GuestSession);
}

// ---------------------------------------------------------------- 12/13 Limit reached / uploads closed
/** Route data: { kind: 'limit' | 'closed' } */
@Component({
  selector: 'vw-guest-blocked',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon],
  template: `
    <div class="photo"><img src="/images/vowed/sample-photo-d.webp" alt="" /></div>
    <div class="topbar">
      <a routerLink="../home" class="round" aria-label="Close"><vw-icon name="x" /></a>
      <span class="pill">{{ kind() === 'limit' ? '0 photos left' : 'Uploads closed' }}</span>
    </div>
    <section class="sheet" aria-live="polite">
      <span class="well"><vw-icon [name]="kind() === 'limit' ? 'check' : 'lock'" [size]="28" /></span>
      @if (kind() === 'limit') {
        <div class="vw-eyebrow">Your photos are all in</div>
        <h1>You’ve shared all {{ s.photosPerGuest() }} of your photos</h1>
        <p class="muted">Terima kasih! Every one of them is safe in the couple’s album. Each guest’s photo limit is part of this wedding’s package.</p>
        <div class="note">You can still see your photos and leave a written wish for the couple.</div>
      } @else {
        <div class="vw-eyebrow">This album is complete</div>
        <h1>Uploads have closed for this wedding</h1>
        <p class="muted">This wedding has reached the photo capacity included in its package, so no more photos can be added.</p>
        <div class="note">Photos you take stay on your phone. You can still view your album and leave a wish for the couple.</div>
      }
      <a routerLink="../album" class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block"><vw-icon name="grid" [size]="18" />View my album</a>
      <a routerLink="../wish" class="vw-btn vw-btn--line vw-btn--lg vw-btn--block"><vw-icon name="pen" [size]="18" />Leave a wish</a>
      <a routerLink="../home" class="link">Back to guest home</a>
    </section>`,
  styles: `
    :host{position:fixed;inset:0;background:#161714;display:block;overflow:auto}
    .photo{position:absolute;left:0;right:0;top:0;height:76%;overflow:hidden;border-radius:0 0 28px 28px}
    .photo img{width:100%;height:100%;object-fit:cover;object-position:50% 35%;filter:grayscale(.6) brightness(.45) blur(2px)}
    .topbar{position:absolute;left:16px;right:16px;top:16px;display:flex;justify-content:space-between;align-items:center;color:var(--v-on-primary)}
    .round{width:44px;height:44px;border-radius:22px;display:flex;align-items:center;justify-content:center;background:rgba(22,23,20,.5);color:inherit}
    .pill{padding:9px 14px;border-radius:999px;background:rgba(22,23,20,.55);font-size:13px;font-weight:600}
    .sheet{position:absolute;left:12px;right:12px;bottom:max(12px,env(safe-area-inset-bottom));max-width:456px;margin:0 auto;
      padding:26px 22px 20px;border-radius:28px;background:var(--v-bg);display:flex;flex-direction:column;gap:12px;box-shadow:0 -10px 40px rgba(0,0,0,.25)}
    .well{width:60px;height:60px;border-radius:30px;background:var(--v-secondary);color:var(--v-primary);display:flex;align-items:center;justify-content:center}
    h1{margin:0;font-family:var(--v-font-serif);font-weight:500;font-size:32px;line-height:1.1}
    .muted{margin:0;font-size:15px;line-height:1.5;color:var(--v-text-muted)}
    .note{font-size:13px;line-height:1.45;padding:10px 12px;border-radius:12px;background:var(--v-secondary)}
    .link{text-align:center;font-size:14px;font-weight:600;padding:8px 0}`,
})
export class GuestBlockedPage {
  protected readonly s = inject(GuestSession);
  protected readonly kind = signal<'limit' | 'closed'>(inject(ActivatedRoute).snapshot.data['kind'] ?? 'limit');
}
