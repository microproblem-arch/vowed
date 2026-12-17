import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Icon, IconName } from '../../shared/ui/icon';

/** Admin portal layout: plain, efficient, same brand colours, no glass. */
@Component({
  selector: 'vw-admin-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  template: `
    <nav class="side" aria-label="Admin">
      <div class="brand"><span class="vw-serif">Vowed</span><small>ADMIN</small></div>
      @for (n of nav; track n.link) {
        <a class="nav" [routerLink]="n.link" routerLinkActive="on"><vw-icon [name]="n.icon" />{{ n.label }}</a>
      }
      <div class="me">
        <span class="avatar">A</span>
        <div class="who"><b>[Admin name]</b><span class="vw-hint">Administrator</span></div>
        <button type="button" class="logout" aria-label="Log out"><vw-icon name="out" [size]="18" /></button>
      </div>
    </nav>
    <main class="main"><router-outlet /></main>`,
  styles: `
    :host{display:flex;flex-wrap:wrap;min-height:100dvh;background:var(--v-bg)}
    .side{flex:1 1 230px;max-width:100%;box-sizing:border-box;padding:20px 16px;display:flex;flex-direction:column;gap:6px;
      background:var(--v-surface);border-right:1px solid rgba(48,59,45,.1)}
    .brand{display:flex;align-items:baseline;gap:8px;padding:4px 12px 14px}
    .brand span{font-size:28px;font-weight:600} .brand small{font-size:11px;font-weight:600;letter-spacing:.14em;color:var(--v-text-subtle)}
    .nav{display:flex;align-items:center;gap:12px;min-height:44px;padding:0 12px;border-radius:12px;font-size:14px;text-decoration:none;color:var(--v-text)}
    .nav.on{background:var(--v-primary);color:var(--v-on-primary);font-weight:600}
    .me{margin-top:auto;display:flex;align-items:center;gap:10px;padding:14px 8px 0;border-top:1px solid rgba(48,59,45,.1)}
    .avatar{width:36px;height:36px;border-radius:18px;background:var(--v-primary);color:var(--v-on-primary);display:flex;align-items:center;justify-content:center;font-weight:600}
    .who{flex:1;display:flex;flex-direction:column;font-size:13px}
    .logout{width:44px;height:44px;border:0;background:none;cursor:pointer;color:inherit}
    .main{flex:999 1 560px;min-width:0;padding:28px 32px 40px;box-sizing:border-box;display:flex;flex-direction:column;gap:20px}`,
})
export class AdminLayout {
  protected readonly nav: { icon: IconName; label: string; link: string }[] = [
    { icon: 'grid', label: 'Dashboard', link: 'dashboard' },
    { icon: 'users', label: 'Customers', link: 'customers' },
    { icon: 'box', label: 'Packages', link: 'packages' },
    { icon: 'cal', label: 'Events', link: 'events' },
    { icon: 'db', label: 'Storage', link: 'storage' },
    { icon: 'gear', label: 'Settings', link: 'settings' },
  ];
}
