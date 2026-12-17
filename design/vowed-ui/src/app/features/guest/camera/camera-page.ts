import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject,
  signal, viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Icon } from '../../../shared/ui/icon';
import { GuestSession } from '../guest-session';
import { PresetOverlay } from './preset-overlay';
import { DEFAULT_PRESET, PRESETS, Preset } from './presets';

type CameraState = 'starting' | 'live' | 'preview' | 'error';
const ZOOMS = [1, 2, 3] as const;
/** Capture area ratio from the design (390 x 640). */
const ASPECT = 390 / 640;

/**
 * Instagram-style guest camera: live preview with 8 selectable presets, zoom, flip,
 * gallery upload and remaining-photo allowance. Shutter switches to a preview state on the
 * same page, where the preset can still be changed before uploading.
 */
@Component({
  selector: 'vw-camera-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, PresetOverlay],
  templateUrl: './camera-page.html',
  styleUrl: './camera-page.scss',
})
export class CameraPage {
  protected readonly session = inject(GuestSession);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');

  protected readonly presets = PRESETS;
  protected readonly zooms = ZOOMS;
  protected readonly state = signal<CameraState>('starting');
  protected readonly errorText = signal('');
  protected readonly presetIndex = signal(DEFAULT_PRESET);
  protected readonly zoom = signal<(typeof ZOOMS)[number]>(1);
  protected readonly facing = signal<'environment' | 'user'>('environment');
  /** Unfiltered captured frame (object URL), so the preset can change after capture. */
  protected readonly rawUrl = signal<string | null>(null);
  /** Still frame used for the preset thumbnails. */
  protected readonly thumbUrl = signal<string | null>(null);
  protected readonly overlayScale = signal(1);
  private readonly hardwareZoom = signal(false);

  protected readonly preset = computed<Preset>(() => PRESETS[this.presetIndex()]);
  protected readonly videoTransform = computed(() => {
    const mirror = this.facing() === 'user' ? ' scaleX(-1)' : '';
    return `scale(${this.hardwareZoom() ? 1 : this.zoom()})${mirror}`;
  });

  private stream: MediaStream | null = null;
  private rawCanvas: HTMLCanvasElement | null = null;

  constructor() {
    // Guests who are out of photos, or events that are full, never see the camera.
    const blocked = this.session.blockedRoute();
    if (blocked) {
      this.router.navigate(['..', blocked], { relativeTo: this.route, replaceUrl: true });
      return;
    }

    afterNextRender(() => {
      const ro = new ResizeObserver(([e]) => this.overlayScale.set(e.contentRect.width / 390));
      ro.observe(this.stage().nativeElement);
      this.destroyRef.onDestroy(() => ro.disconnect());
      void this.start();
    });

    this.destroyRef.onDestroy(() => {
      this.stop();
      this.revoke(this.rawUrl());
      this.revoke(this.thumbUrl());
    });
  }

  // ---------- camera ----------

  protected async start(): Promise<void> {
    this.stop();
    this.state.set('starting');
    if (!navigator.mediaDevices?.getUserMedia) {
      return this.fail('This browser can’t open the camera. You can still upload from your gallery.');
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: this.facing(), width: { ideal: 1920 }, height: { ideal: 1920 } },
      });
      const el = this.video()?.nativeElement;
      if (!el) return;
      el.srcObject = this.stream;
      await el.play();
      const track = this.stream.getVideoTracks()[0];
      const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { zoom?: { min: number; max: number } };
      this.hardwareZoom.set(!!caps.zoom && caps.zoom.max >= 3);
      await this.applyZoom();
      this.state.set('live');
      setTimeout(() => this.makeThumb(), 400);
    } catch (err) {
      const name = (err as DOMException)?.name;
      this.fail(
        name === 'NotAllowedError'
          ? 'Camera access was blocked. Allow the camera in your browser settings, or upload from your gallery.'
          : 'We couldn’t start the camera. You can still upload from your gallery.',
      );
    }
  }

  private stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  private fail(text: string): void {
    this.errorText.set(text);
    this.state.set('error');
  }

  protected selectPreset(i: number): void {
    this.presetIndex.set(i);
  }

  protected async setZoom(z: (typeof ZOOMS)[number]): Promise<void> {
    this.zoom.set(z);
    await this.applyZoom();
  }

  private async applyZoom(): Promise<void> {
    if (!this.hardwareZoom() || !this.stream) return;
    const track = this.stream.getVideoTracks()[0];
    try {
      await track.applyConstraints({ advanced: [{ zoom: this.zoom() } as MediaTrackConstraintSet] });
    } catch {
      this.hardwareZoom.set(false); // fall back to digital zoom (CSS + crop on capture)
    }
  }

  protected flip(): void {
    this.facing.update((f) => (f === 'user' ? 'environment' : 'user'));
    void this.start();
  }

  /** Grab the current frame, cropped to the capture area and digital zoom, without the filter. */
  private grabFrame(maxWidth = 1440): HTMLCanvasElement | null {
    const el = this.video()?.nativeElement;
    if (!el || !el.videoWidth) return null;
    const vw = el.videoWidth;
    const vh = el.videoHeight;
    let sw = vw;
    let sh = vw / ASPECT;
    if (sh > vh) { sh = vh; sw = vh * ASPECT; }
    const z = this.hardwareZoom() ? 1 : this.zoom();
    sw /= z; sh /= z;
    const sx = (vw - sw) / 2;
    const sy = (vh - sh) * 0.4; // matches object-position 50% 40%
    const scale = Math.min(1, maxWidth / sw);
    const c = document.createElement('canvas');
    c.width = Math.round(sw * scale);
    c.height = Math.round(sh * scale);
    const ctx = c.getContext('2d')!;
    if (this.facing() === 'user') { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(el, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c;
  }

  private makeThumb(): void {
    const c = this.grabFrame(160);
    c?.toBlob((b) => b && this.thumbUrl.set(URL.createObjectURL(b)), 'image/jpeg', 0.7);
  }

  protected capture(): void {
    const c = this.grabFrame();
    if (!c) return;
    this.rawCanvas = c;
    c.toBlob((b) => {
      if (!b) return;
      this.revoke(this.rawUrl());
      this.rawUrl.set(URL.createObjectURL(b));
      this.state.set('preview');
    }, 'image/jpeg', 0.92);
  }

  protected retake(): void {
    this.revoke(this.rawUrl());
    this.rawUrl.set(null);
    this.rawCanvas = null;
    this.state.set('live');
  }

  /** Bake the selected preset filter into the pixels, queue the photo and go to upload. */
  protected usePhoto(): void {
    const src = this.rawCanvas;
    if (!src) return;
    const out = document.createElement('canvas');
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext('2d')!;
    ctx.filter = this.preset().filter; // Safari < 18 ignores ctx.filter: consider a server-side fallback
    ctx.drawImage(src, 0, 0);
    // TODO: draw the preset overlay (names/date/frame) onto `ctx` here if it must be saved in the photo.
    out.toBlob((b) => {
      if (!b) return;
      this.session.enqueue([b]);
      this.router.navigate(['..', 'upload'], { relativeTo: this.route });
    }, 'image/jpeg', 0.9);
  }

  protected onGalleryPick(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const files = Array.from(input.files ?? []).filter((f) => f.type.startsWith('image/'));
    input.value = '';
    if (!files.length) return;
    this.session.pickedFiles.set(files);
    this.router.navigate(['..', 'gallery'], { relativeTo: this.route });
  }

  private revoke(url: string | null): void {
    if (url) URL.revokeObjectURL(url);
  }
}
