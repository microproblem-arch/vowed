import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MeterComponent } from '../../../shared/ui/meter.component';
import { GuestSessionService } from '../guest-session.service';
import { injectGuestText, problemText } from '../guest-text';
import { PhotoUploadService, canRetry } from '../photo-upload.service';
import { GUEST_PAGE_STYLES } from './guest-page.styles';

/** Shows the photos on their way to the couple. Leaving this page does not stop them. */
@Component({
  selector: 'app-guest-upload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MeterComponent, RouterLink],
  template: `
    <div class="vw-eyebrow">{{ text().upload.eyebrow }}</div>
    <h1 class="heading">
      {{ text().upload.title }}<br /><span class="heading-end">{{ text().upload.titleEnd }}</span>
    </h1>
    <div class="vw-pane box">
      @if (uploads().length) {
        <b aria-live="polite">{{ text().upload.progress(doneCount(), uploads().length) }}</b>
        <app-meter
          [value]="(doneCount() / uploads().length) * 100"
          tone="neutral"
          [height]="10"
          [ariaLabel]="text().upload.progressLabel"
        />
      } @else {
        <span class="muted">{{ text().upload.none }}</span>
      }
      @for (item of uploads(); track item.id) {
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
                <span class="muted">{{ text().upload.uploading(item.percent) }}</span>
              }
              @case ('preparing') {
                <span class="muted">{{ text().upload.preparing }}</span>
              }
              @default {
                <span class="muted">{{ text().upload.waiting }}</span>
              }
            }
          </div>
          @if (item.problem) {
            <div class="row failure" role="alert">
              <span>{{ problemText(text().problems, item.problem) }}</span>
              @if (canRetry(item)) {
                <button type="button" class="vw-btn vw-btn--line" (click)="queue.retry(item.id)">
                  {{ text().upload.retry }}
                </button>
              }
            </div>
          }
        </div>
      }
    </div>
    <p class="vw-hint">{{ text().upload.keepOpen }}</p>
    @if (session.event()?.isSample) {
      <p class="vw-hint">{{ text().common.demoNote }}</p>
    }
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
  protected readonly queue = inject(PhotoUploadService);
  protected readonly uploads = this.queue.current;
  protected readonly doneCount = computed(
    () => this.uploads().length - this.queue.unfinishedCount(),
  );
  protected readonly canRetry = canRetry;
  protected readonly problemText = problemText;
}
