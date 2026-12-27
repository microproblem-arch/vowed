import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  input,
  viewChild,
} from '@angular/core';
import type { PhotoFilter } from './camera-presets';
import { drawPhotoFrame, FRAME_HEIGHT, FRAME_WIDTH, type FrameDetails } from './photo-frame';

/** The frame of the chosen photo style over the camera view. The saved photo gets the same drawing. */
@Component({
  selector: 'app-preset-overlay',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `<canvas #canvas></canvas>`,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }

    canvas {
      display: block;
      width: 100%;
      height: 100%;
    }
  `,
})
export class PresetOverlayComponent {
  readonly preset = input.required<PhotoFilter>();
  readonly details = input.required<FrameDetails>();
  /** Width of the camera view in CSS pixels. */
  readonly width = input.required<number>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    effect((onCleanup) => {
      const target = this.canvas().nativeElement;
      const [preset, details] = [this.preset(), this.details()];
      const width = Math.round(this.width() * devicePixelRatio);
      let isCurrent = true;
      onCleanup(() => (isCurrent = false));

      // Fonts can arrive late, so another style may be chosen before this frame is ready.
      const frame = document.createElement('canvas');
      frame.width = width;
      frame.height = Math.round((width * FRAME_HEIGHT) / FRAME_WIDTH);
      void drawPhotoFrame(frame, preset, details).then(() => {
        if (isCurrent && width) {
          target.width = frame.width;
          target.height = frame.height;
          target.getContext('2d')?.drawImage(frame, 0, 0);
        }
        // Safari keeps canvas memory until the canvas is emptied.
        frame.width = 0;
      });
    });
  }
}
