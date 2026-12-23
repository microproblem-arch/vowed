import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  COUPLE_EVENT_ERROR_MESSAGES,
  CoupleEventService,
  type CoupleEvent,
  type CoupleEventError,
} from './couple-event.service';
import { CoupleEventStateComponent } from './couple-event-state.component';
import { CoupleEventStore } from './couple-event.store';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { isEditable } from './event-setup';

/** Whether guests may add photos and wishes. The backend checks both switches on every contribution. */
@Component({
  selector: 'app-couple-sharing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CoupleEventStateComponent, DatePipe],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event</div>
        <h1>Guest sharing</h1>
      </div>
    </div>
    <app-couple-event-state />

    @if (store.selected(); as event) {
      @if (error(); as kind) {
        <p class="vw-pane note problem" role="alert">{{ messages[kind] }}</p>
      }
      <section class="vw-pane settings" aria-label="What guests can share">
        @for (setting of settings(); track setting.field) {
          <label class="setting">
            <span>
              <b>{{ setting.label }}</b>
              <span class="vw-hint">
                {{ setting.included ? setting.detail : 'Not included in your package.' }}
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              [name]="setting.field"
              [checked]="setting.included && event[setting.field]"
              [disabled]="!setting.included || saving() || !editable(event)"
              (change)="toggle(event, setting.field, $event)"
            />
          </label>
        }
      </section>
      <p class="vw-hint" role="status">{{ saved() ? 'Saved.' : '' }}</p>
      @if (editable(event)) {
        <p class="vw-pane note">
          Guests can share from the moment you publish until
          {{ event.uploadsEndOn | date: 'd MMMM y' }}. They only enter a name, and there is no limit
          on guests or photos per guest. Turning a switch off keeps everything already shared.
        </p>
      }
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .settings {
        padding: 6px 22px;
      }

      .setting {
        align-items: center;
        border-block-end: 1px solid rgb(48 59 45 / 0.08);
        display: flex;
        gap: 16px;
        justify-content: space-between;
        padding: 14px 0;
      }

      .setting:last-child {
        border-block-end: 0;
      }

      .setting > span {
        display: flex;
        flex-direction: column;
        font-size: 14px;
        gap: 2px;
      }

      input {
        accent-color: var(--v-primary);
        block-size: 22px;
        flex: none;
        inline-size: 22px;
      }

      p {
        margin: 0;
      }
    `,
  ],
})
export class CoupleSharingComponent {
  private readonly service = inject(CoupleEventService);
  protected readonly store = inject(CoupleEventStore);

  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly error = signal<CoupleEventError | null>(null);
  protected readonly messages = COUPLE_EVENT_ERROR_MESSAGES;
  protected readonly editable = isEditable;

  protected readonly settings = computed(() => {
    const features = this.store.selected()?.features ?? [];
    return [
      {
        field: 'uploadsEnabled' as const,
        label: 'Guests can share photos',
        detail: 'Opens the guest camera and gallery uploads in your package.',
        included: features.includes('camera') || features.includes('gallery_upload'),
      },
      {
        field: 'wishesEnabled' as const,
        label: 'Guests can write wishes',
        detail: 'Wishes appear on your Guest wishes page.',
        included: features.includes('wishes'),
      },
    ];
  });

  protected async toggle(
    event: CoupleEvent,
    field: 'uploadsEnabled' | 'wishesEnabled',
    change: Event,
  ): Promise<void> {
    const control = change.target as HTMLInputElement;
    this.error.set(null);
    this.saved.set(false);
    this.saving.set(true);
    const result = await this.service.save(event.id, { [field]: control.checked });
    this.saving.set(false);
    if (result.ok) {
      this.store.replace(result.value);
      this.saved.set(true);
    } else {
      // The browser already moved the switch, so show the stored value again.
      control.checked = event[field];
      this.error.set(result.error);
    }
  }
}
