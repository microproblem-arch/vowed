import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { formatRm } from '../../core/models/booking.model';
import { IconComponent } from '../../shared/ui/icon.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { ADDON_ERROR_MESSAGES } from './addon-feedback';
import {
  AddonService,
  type Addon,
  type AddonErrorKind,
  type AddonGroup,
  type AddonResult,
} from './addon.service';

interface Service extends AddonGroup {
  options: Addon[];
}

type DirectoryState =
  | { status: 'loading' }
  | { status: 'loaded'; services: Service[]; singles: Addon[] }
  | { status: 'error'; error: AddonErrorKind };

@Component({
  selector: 'app-addon-directory',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, NgTemplateOutlet, RouterLink, StatusChipComponent],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Add-ons</div>
        <h1>Add-ons</h1>
      </div>
      <div class="actions">
        <a routerLink="groups/new" class="vw-btn vw-btn--line">Create service</a>
        <a routerLink="new" class="vw-btn vw-btn--primary">
          <app-icon name="plus" [size]="18" />Create add-on
        </a>
      </div>
    </div>
    <div class="vw-card info">
      <app-icon name="info" [size]="20" />
      <span>
        <b>Customers can add these to a booking.</b> Vowed does not track stock or schedules, so
        check that they are available before you approve a booking. Changes here never affect
        bookings that were already made. For a <b>service with options</b>, such as a booth with 50,
        100 or 200 servings, create the service first and then an add-on for each option.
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
              @for (service of current.services; track service.id) {
                <tr class="service">
                  <td colspan="4">
                    <b>{{ service.name }}</b> <span class="vw-hint">· customers choose one</span>
                    <div class="vw-hint">{{ service.description }}</div>
                  </td>
                  <td>
                    <a
                      [routerLink]="['groups', service.id]"
                      [attr.aria-label]="'Edit service ' + service.name"
                      >Edit</a
                    >
                  </td>
                </tr>
                @for (item of service.options; track item.id) {
                  <ng-container
                    [ngTemplateOutlet]="row"
                    [ngTemplateOutletContext]="{ $implicit: item }"
                  />
                } @empty {
                  <tr>
                    <td colspan="5" class="muted">
                      No options yet, so customers do not see this service.
                    </td>
                  </tr>
                }
              }
              @for (item of current.singles; track item.id) {
                <ng-container
                  [ngTemplateOutlet]="row"
                  [ngTemplateOutletContext]="{ $implicit: item }"
                />
              }
              @if (current.services.length + current.singles.length === 0) {
                <tr>
                  <td colspan="5" class="muted">No add-ons yet.</td>
                </tr>
              }
              <ng-template #row let-item>
                <tr>
                  <td [class.option]="item.group">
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
              </ng-template>
            </tbody>
          </table>
        </div>
      </div>
    }
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    'table { min-width: 640px; } p { margin: 0; } .option { padding-left: 32px; }',
  ],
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
    const [groups, addons] = await Promise.all([
      this.addons.listGroups(),
      this.addons.listAddons(),
    ]);
    this.state.set(toDirectory(groups, addons));
  }
}

function toDirectory(
  groups: AddonResult<AddonGroup[]>,
  addons: AddonResult<Addon[]>,
): DirectoryState {
  if (!groups.ok) {
    return { status: 'error', error: groups.error };
  }
  if (!addons.ok) {
    return { status: 'error', error: addons.error };
  }
  return {
    status: 'loaded',
    services: groups.value.map((group) => ({
      ...group,
      options: addons.value.filter((addon) => addon.group?.id === group.id),
    })),
    singles: addons.value.filter((addon) => !addon.group),
  };
}
