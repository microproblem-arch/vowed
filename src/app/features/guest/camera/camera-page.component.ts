import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../shared/ui/icon.component';
import { GuestSessionService } from '../guest-session.service';
import { PhotoUploadService } from '../photo-upload.service';
import { CameraError, injectGuestText } from '../guest-text';
import { DEFAULT_PRESET, PRESETS, Preset } from './camera-presets';
import { FRAME_HEIGHT, FRAME_WIDTH, type FrameDetails } from './photo-frame';
import { PresetOverlayComponent } from './preset-overlay.component';

type CameraState = 'starting' | 'live' | 'preview' | 'error';
const ZOOMS = [1, 2, 3] as const;
type Zoom = (typeof ZOOMS)[number];
const CAPTURE_ASPECT = FRAME_WIDTH / FRAME_HEIGHT;
const THUMBNAIL_DELAY_MS = 400;

/**
 * Guest camera: live preview with the event's presets, zoom, flip and gallery upload. The shutter
 * switches to a preview on the same page, where the preset can still change before uploading.
 */
@Component({
  selector: 'app-camera-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PresetOverlayComponent, RouterLink],
  host: { '[attr.lang]': 'language.current()' },
  templateUrl: './camera-page.component.html',
  styleUrl: './camera-page.component.scss',
})
export class CameraPageComponent {
  protected readonly session = inject(GuestSessionService);
  protected readonly text = injectGuestText();
  protected readonly language = inject(LanguageService);
  private readonly uploads = inject(PhotoUploadService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');

  protected readonly presets = computed(() =>
    PRESETS.filter(({ key }) => this.session.event()?.photoFilters.includes(key)),
  );
  protected readonly zooms = ZOOMS;
  protected readonly state = signal<CameraState>('starting');
  protected readonly error = signal<CameraError>('failed');
  // Every package includes the Original preset, so there is always a first one.
  protected readonly preset = signal<Preset>(
    this.presets().find(({ key }) => key === DEFAULT_PRESET) ?? this.presets()[0],
  );
  protected readonly zoom = signal<Zoom>(1);
  protected readonly facing = signal<'environment' | 'user'>('environment');
  /** Unfiltered captured frame (object URL), so the preset can change after capture. */
  protected readonly rawUrl = signal<string | null>(null);
  /** Still frame used for the preset thumbnails. */
  protected readonly thumbUrl = signal<string | null>(null);
  protected readonly stageWidth = signal(0);
  protected readonly frameDetails = computed<FrameDetails>(() => ({
    bride: this.session.bride(),
    groom: this.session.groom(),
    city: this.session.event()?.city ?? '',
    date: this.session.date(),
  }));
  private readonly hardwareZoom = signal(false);

  protected readonly presetNote = computed(() => this.text().camera.presetNotes[this.preset().id]);
  protected readonly videoTransform = computed(() => {
    const mirror = this.facing() === 'user' ? ' scaleX(-1)' : '';
    return `scale(${this.hardwareZoom() ? 1 : this.zoom()})${mirror}`;
  });

  private stream: MediaStream | null = null;
  /** The captured picture without its style, which is applied when the photo is prepared. */
  private rawPhoto: Blob | null = null;

  constructor() {
    // Asking for camera access would mislead guests whose event does not accept camera photos.
    if (this.session.photoPage() !== 'camera') {
      void this.router.navigate(this.session.photoPath(), { replaceUrl: true });
      return;
    }

    afterNextRender(() => {
      const observer = new ResizeObserver(([entry]) =>
        this.stageWidth.set(entry.contentRect.width),
      );
      observer.observe(this.stage().nativeElement);
      this.destroyRef.onDestroy(() => observer.disconnect());
      void this.start();
    });

    this.destroyRef.onDestroy(() => {
      this.stop();
      this.revoke(this.rawUrl());
      this.revoke(this.thumbUrl());
    });
  }

  protected async start(): Promise<void> {
    this.stop();
    this.state.set('starting');
    if (!navigator.mediaDevices?.getUserMedia) {
      this.fail('unsupported');
      return;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: this.facing(), width: { ideal: 1920 }, height: { ideal: 1920 } },
      });
      const element = this.video()?.nativeElement;
      if (!element) {
        return;
      }
      element.srcObject = this.stream;
      await element.play();
      const track = this.stream.getVideoTracks()[0];
      const capabilities = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & {
        zoom?: { min: number; max: number };
      };
      this.hardwareZoom.set(!!capabilities.zoom && capabilities.zoom.max >= ZOOMS.at(-1)!);
      await this.applyZoom();
      this.state.set('live');
      setTimeout(() => this.makeThumbnail(), THUMBNAIL_DELAY_MS);
    } catch (error) {
      this.fail((error as DOMException)?.name === 'NotAllowedError' ? 'blocked' : 'failed');
    }
  }

  private stop(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }

  private fail(error: CameraError): void {
    this.error.set(error);
    this.state.set('error');
  }

  protected async setZoom(zoom: Zoom): Promise<void> {
    this.zoom.set(zoom);
    await this.applyZoom();
  }

  private async applyZoom(): Promise<void> {
    if (!this.hardwareZoom() || !this.stream) {
      return;
    }
    const track = this.stream.getVideoTracks()[0];
    try {
      await track.applyConstraints({
        advanced: [{ zoom: this.zoom() } as MediaTrackConstraintSet],
      });
    } catch {
      // The camera refused the zoom: fall back to digital zoom (CSS scale and a cropped capture).
      this.hardwareZoom.set(false);
    }
  }

  protected flip(): void {
    this.facing.update((facing) => (facing === 'user' ? 'environment' : 'user'));
    void this.start();
  }

  /** Grabs the current frame, cropped to the capture area and digital zoom, without the filter. */
  private grabFrame(maxWidth = 1440): HTMLCanvasElement | null {
    const element = this.video()?.nativeElement;
    if (!element || !element.videoWidth) {
      return null;
    }
    const videoWidth = element.videoWidth;
    const videoHeight = element.videoHeight;
    let sourceWidth = videoWidth;
    let sourceHeight = videoWidth / CAPTURE_ASPECT;
    if (sourceHeight > videoHeight) {
      sourceHeight = videoHeight;
      sourceWidth = videoHeight * CAPTURE_ASPECT;
    }
    const zoom = this.hardwareZoom() ? 1 : this.zoom();
    sourceWidth /= zoom;
    sourceHeight /= zoom;
    const sourceX = (videoWidth - sourceWidth) / 2;
    const sourceY = (videoHeight - sourceHeight) * 0.4; // matches object-position 50% 40%
    const scale = Math.min(1, maxWidth / sourceWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sourceWidth * scale);
    canvas.height = Math.round(sourceHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      return null;
    }
    if (this.facing() === 'user') {
      context.translate(canvas.width, 0);
      context.scale(-1, 1);
    }
    context.drawImage(
      element,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return canvas;
  }

  private makeThumbnail(): void {
    const canvas = this.grabFrame(160);
    canvas?.toBlob(
      (blob) => blob && this.thumbUrl.set(URL.createObjectURL(blob)),
      'image/jpeg',
      0.7,
    );
  }

  protected capture(): void {
    const canvas = this.grabFrame();
    if (!canvas) {
      return;
    }
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          return;
        }
        this.rawPhoto = blob;
        this.revoke(this.rawUrl());
        this.rawUrl.set(URL.createObjectURL(blob));
        this.state.set('preview');
      },
      'image/jpeg',
      0.92,
    );
  }

  protected retake(): void {
    this.revoke(this.rawUrl());
    this.rawUrl.set(null);
    this.rawPhoto = null;
    this.state.set('live');
  }

  /** Queues the photo with its style, both colours and frame, and opens the upload. */
  protected usePhoto(): void {
    if (!this.rawPhoto) {
      return;
    }
    this.uploads.add([
      {
        file: this.rawPhoto,
        source: 'camera',
        filter: this.preset().key,
        frame: this.frameDetails(),
      },
    ]);
    void this.router.navigate(this.session.path('upload'));
  }

  protected onGalleryPick(event: Event): void {
    this.session.pickFiles((event.target as HTMLInputElement).files);
    if (this.session.pickedFiles().length) {
      void this.router.navigate(this.session.path('gallery'));
    }
  }

  private revoke(url: string | null): void {
    if (url) {
      URL.revokeObjectURL(url);
    }
  }
}
