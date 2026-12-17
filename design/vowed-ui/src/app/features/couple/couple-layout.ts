import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Icon, IconName } from '../../shared/ui/icon';

interface NavItem { icon: IconName; label: string; link: string; }

/** Couple portal layout: glass sidebar + selected-event card over the blurred backdrop. */
@Component({
  selector: 'vw-couple-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  template: `
    <div class="vw-backdrop"><img src="/images/vowed/venue-blur.webp" alt="" /></div>
    <div class="frame">
      <nav class="side" aria-label="Couple portal">
        <div class="brand vw-serif">Vowed</div>
        @for (n of account; track n.link) {
          <a class="nav" [routerLink]="n.link" routerLinkActive="on"><vw-icon [name]="n.icon" />{{ n.label }}</a>
        }
        <div class="event">
          <div class="vw-eyebrow small">Selected event</div>
          <div class="vw-serif name">[Bride] &amp; [Groom]</div>
          <div class="vw-hint">[Wedding date] · Classic package · locked</div>
        </div>
        @for (n of event; track n.link) {
          <a class="nav" [routerLink]="n.link" routerLinkActive="on"><vw-icon [name]="n.icon" />{{ n.label }}</a>
        }
        <div class="me">
          <span class="avatar">C</span>
          <div class="who"><b>[Customer name]</b><span class="vw-hint">Couple account</span></div>
          <button type="button" class="logout" aria-label="Log out"><vw-icon name="out" [size]="18" /></button>
        </div>
      </nav>
      <main class="main"><router-outlet /></main>
    </div>`,
  styles: `
    :host{position:relative;display:block;min-height:100dvh;background:var(--v-bg)}
    .vw-backdrop{position:fixed}
    .frame{position:relative;display:flex;flex-wrap:wrap;min-height:100dvh}
    .side{flex:1 1 240px;max-width:100%;box-sizing:border-box;padding:20px 16px;display:flex;flex-direction:column;gap:6px;
      background:var(--v-glass);border-right:1px solid rgba(48,59,45,.08)}
    .brand{font-size:28px;font-weight:600;padding:4px 12px 14px}
    .nav{display:flex;align-items:center;gap:12px;min-height:44px;padding:0 12px;border-radius:12px;font-size:14px;text-decoration:none;color:var(--v-text)}
    .nav.on{background:var(--v-primary);color:var(--v-on-primary);font-weight:600}
    .event{margin:14px 4px 6px;padding:14px;border-radius:16px;background:var(--v-secondary)}
    .small{font-size:11px} .name{margin-top:4px;font-size:20px;font-weight:600}
    .me{margin-top:auto;display:flex;align-items:center;gap:10px;padding:14px 8px 0;border-top:1px solid rgba(48,59,45,.08)}
    .avatar{width:36px;height:36px;border-radius:18px;background:var(--v-secondary);color:var(--v-primary);display:flex;align-items:center;justify-content:center;font-weight:600}
    .who{flex:1;display:flex;flex-direction:column;font-size:13px}
    .logout{width:44px;height:44px;border:0;background:none;cursor:pointer;color:inherit}
    .main{flex:999 1 560px;min-width:0;padding:28px 32px 40px;box-sizing:border-box}
    @media (max-width: 800px){ .side{display:none} .main{padding:20px 16px} }`,
})
export class CoupleLayout {
  protected readonly account: NavItem[] = [
    { icon: 'grid', label: 'Dashboard', link: 'dashboard' },
    { icon: 'cal', label: 'My events', link: 'events' },
    { icon: 'gear', label: 'Account settings', link: 'account' },
  ];
  protected readonly event: NavItem[] = [
    { icon: 'home', label: 'Overview', link: 'overview' },
    { icon: 'info', label: 'Event details', link: 'details' },
    { icon: 'mail', label: 'Invitation', link: 'invitation' },
    { icon: 'img', label: 'Guest album', link: 'album' },
    { icon: 'heart', label: 'Guest wishes', link: 'wishes' },
    { icon: 'box', label: 'Package', link: 'package' },
    { icon: 'up', label: 'Guest uploads', link: 'uploads' },
    { icon: 'down', label: 'Downloads', link: 'downloads' },
    { icon: 'gear', label: 'Event settings', link: 'settings' },
  ];
}
