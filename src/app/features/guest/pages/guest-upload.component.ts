import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MeterComponent } from '../../../shared/ui/meter.component';
import { GuestSessionService, QueuedPhoto } from '../guest-session.service';
import { injectGuestText } from '../guest-text';
import { GUEST_PAGE_STYLES } from './guest-page.styles';

interface UploadItem {
  readonly photo: QueuedPhoto;
  readonly progress: number;
  readonly state: 'queued' | 'uploading' | 'done' | 'failed';
}

/** Pause between simulated progress steps, so the progress UI can be reviewed. */
const SIMULATED_STEP_MS = 120;
const SIMULATED_STEP_PERCENT = 20;

@Component({
  selector: 'app-guest-upload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MeterComponent, RouterLink],
  template: `
    <div class="vw-eyebrow">{{ text().upload.eyebrow }}</div>
    <h1 class="heading">
      {{ text().upload.title }}<br /><span class="heading-end">{{ text().upload.titleEnd }}</span>
    </h1>
    <div class="vw-pane box" aria-live="polite">
      <b>{{ text().upload.progress(doneCount(), items().length) }}</b>
      <app-meter
        [value]="items().length ? (doneCount() / items().length) * 100 : 0"
        tone="neutral"
        [height]="10"
        [ariaLabel]="text().upload.progressLabel"
      />
      @for (item of items(); track $index) {
        <div class="item">
          <div class="row">
            <span>{{ text().common.photoNumber($index + 1) }}</span><span class="spacer"></span>
            @switch (item.state) {
              @case ('done') {
                <span class="ok">{{ text().upload.done }}</span>
              }
              @case ('failed') {
                <span class="bad">{{ text().upload.failed }}</span>
              }
              @case ('uploading') {
                <span class="muted">{{ text().upload.uploading(item.progress) }}</span>
              }
              @default {
                <span class="muted">{{ text().upload.waiting }}</span>
              }
            }
          </div>
          @if (item.state === 'failed') {
            <div class="row failure">
              <span>{{ text().upload.failedNote }}</span>
              <button type="button" class="vw-btn vw-btn--line" (click)="retry($index)">
                {{ text().upload.retry }}
              </button>
            </div>
          }
        </div>
      }
    </div>
    <p class="vw-hint">{{ text().upload.keepOpen }}</p>
    <p class="vw-hint">{{ text().common[session.photoNote()] }}</p>
    <a [routerLink]="session.path('album')" class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block">
      {{ text().upload.viewAlbum }}
    </a>
    <a [routerLink]="session.path('home')" class="center text-link">{{ text().common.backHome }}</a>
  `,
  styles: [
    GUEST_PAGE_STYLES,
    `
      .heading {
        font-size: 32px;
      }

      .heading-end {
        color: var(--v-text-muted);
        font-style: italic;
      }

      .box {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 18px;
      }

      .item {
        border-top: 1px solid rgb(48 59 45 / 0.08);
        display: flex;
        flex-direction: column;
        font-size: 14px;
        gap: 6px;
        padding-top: 10px;
      }

      .ok {
        color: var(--v-primary);
        font-weight: 600;
      }

      .bad {
        color: var(--v-danger);
        font-weight: 600;
      }

      .failure {
        color: var(--v-text-muted);
        font-size: 13px;
      }
    `,
  ],
})
export class GuestUploadComponent {
  protected readonly session = inject(GuestSessionService);
  protected readonly text = injectGuestText();
  protected readonly items = signal<readonly UploadItem[]>(
    this.session.queue().map((photo) => ({ photo, progress: 0, state: 'queued' })),
  );
  protected readonly doneCount = computed(
    () => this.items().filter((item) => item.state === 'done').length,
  );

  constructor() {
    this.session.queue.set([]);
    void this.uploadAll();
  }

  protected retry(index: number): void {
    void this.upload(index);
  }

  private async uploadAll(): Promise<void> {
    for (let index = 0; index < this.items().length; index++) {
      await this.upload(index);
    }
  }

  // TODO: replace the simulation with an upload to the event's private Supabase Storage bucket,
  // followed by an RPC that records the photo after checking the guest allowance and event
  // capacity on the server.
  private async upload(index: number): Promise<void> {
    for (let progress = 0; progress < 100; progress += SIMULATED_STEP_PERCENT) {
      this.patch(index, { state: 'uploading', progress });
      await new Promise((resolve) => setTimeout(resolve, SIMULATED_STEP_MS));
    }
    const saved = this.session.saveUploaded(this.items()[index].photo);
    this.patch(index, saved ? { state: 'done', progress: 100 } : { state: 'failed', progress: 0 });
  }

  private patch(index: number, change: Partial<UploadItem>): void {
    this.items.update((items) =>
      items.map((item, position) => (position === index ? { ...item, ...change } : item)),
    );
  }
}
