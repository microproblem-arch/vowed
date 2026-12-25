import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { formatRm } from '../../core/models/booking.model';
import { IconComponent } from '../../shared/ui/icon.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { ADDON_ERROR_MESSAGES } from './addon-feedback';
import { AddonService, type Addon, type AddonErrorKind } from './addon.service';

type DirectoryState =
  | { status: 'loading' }
  | { status: 'loaded'; addons: Addon[] }
  | { status: 'error'; error: AddonErrorKind };

@Component({
  selector: 'app-addon-directory',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, StatusChipComponent],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Add-ons</div>
        <h1>Add-ons</h1>
      </div>
      <a routerLink="new" class="vw-btn vw-btn--primary">
        <app-icon name="plus" [size]="18" />Create add-on
      </a>
    </div>
    <div class="vw-card info">
      <app-icon name="info" [size]="20" />
      <span>
        <b>Customers can add these to a booking.</b> Vowed does not track stock or schedules, so
        check that they are available before you approve a booking. Changes here never affect
        bookings that were already made.
      </span>
    </div>
    @if (savedName) {
      <p class="vw-card info" role="status">
        <span
          ><b>{{ savedName }}</b> was saved.</span
        >
      </p>
    }
    @let current = state();
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading add-ons…</p>
    } @else if (current.status === 'error') {
      <div class="vw-card box" role="alert">
        <h2>Add-ons could not be loaded</h2>
        <p class="muted">{{ errorMessages[current.error] }}</p>
        @if (current.error === 'signed-out') {
          <a class="vw-btn vw-btn--line start" routerLink="/login">Log in again</a>
        } @else if (current.error !== 'forbidden') {
          <button type="button" class="vw-btn vw-btn--line start" (click)="load()">
            Try again
          </button>
        }
      </div>
    } @else {
      <div class="vw-card table-card">
        <div class="scroll">
          <table class="vw-table">
            <thead>
              <tr>
                <th scope="col">Add-on</th>
                <th scope="col">Unit price</th>
                <th scope="col">Maximum per booking</th>
                <th scope="col">Status</th>
                <th scope="col"><span class="vw-visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (item of current.addons; track item.id) {
                <tr>
                  <td>
                    <b>{{ item.name }}</b>
                    <div class="vw-hint">{{ item.description }}</div>
                  </td>
                  <td>{{ formatRm(item.unitPriceSen) }}</td>
                  <td>{{ item.maxQuantity.toLocaleString() }}</td>
                  <td><app-status-chip [kind]="item.status" /></td>
                  <td>
                    <a [routerLink]="item.id" [attr.aria-label]="'Edit ' + item.name">Edit</a>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="5" class="muted">No add-ons yet.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    }
  `,
  styles: [ADMIN_PAGE_STYLES, 'table { min-width: 640px; } p { margin: 0; }'],
})
export class AddonDirectoryComponent {
  private readonly addons = inject(AddonService);

  protected readonly state = signal<DirectoryState>({ status: 'loading' });
  protected readonly errorMessages = ADDON_ERROR_MESSAGES;
  /** Set by the edit page for this navigation only, so a reload does not repeat the message. */
  protected readonly savedName: string | undefined =
    inject(Router).currentNavigation()?.extras.state?.['savedAddonName'];
  protected readonly formatRm = formatRm;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    const result = await this.addons.listAddons();
    this.state.set(
      result.ok
        ? { status: 'loaded', addons: result.value }
        : { status: 'error', error: result.error },
    );
  }
}
