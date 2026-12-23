import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { encode } from 'uqr';

/** Light modules around the code. Scanners need at least four. */
const QUIET_ZONE = 4;
const PRINT_PIXELS = 1200;

/** A QR code of a link, made in the browser. It downloads as a PNG that is large enough to print. */
@Component({
  selector: 'app-qr-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [attr.viewBox]="'0 0 ' + modules().length + ' ' + modules().length"
      role="img"
      aria-label="QR code of your invitation link"
      shape-rendering="crispEdges"
    >
      <rect width="100%" height="100%" fill="#fff" />
      <path [attr.d]="path()" fill="#000" />
    </svg>
    <button type="button" class="vw-btn vw-btn--line" (click)="download()">Download QR code</button>
  `,
  styles: `
    :host {
      align-items: flex-start;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    svg {
      border-radius: var(--v-radius-sm);
      inline-size: 180px;
    }
  `,
})
export class QrCodeComponent {
  private readonly document = inject(DOCUMENT);

  readonly link = input.required<string>();
  readonly fileName = input.required<string>();

  protected readonly modules = computed(
    () => encode(this.link(), { ecc: 'M', border: QUIET_ZONE }).data,
  );
  protected readonly path = computed(() =>
    this.modules()
      .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
      .join(''),
  );

  protected download(): void {
    const modules = this.modules();
    const scale = Math.ceil(PRINT_PIXELS / modules.length);
    const canvas = this.document.createElement('canvas');
    canvas.width = canvas.height = modules.length * scale;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.scale(scale, scale);
    context.fillStyle = '#000';
    context.fill(new Path2D(this.path()));

    const anchor = this.document.createElement('a');
    anchor.href = canvas.toDataURL('image/png');
    anchor.download = `${this.fileName()}.png`;
    anchor.click();
  }
}
