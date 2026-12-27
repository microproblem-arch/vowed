import { Injectable } from '@angular/core';
import { type PhotoFilter, cssFilterOf } from './camera/camera-presets';
import { applyPhotoFilter } from './camera/photo-filter';
import { type FrameDetails, drawPhotoFrame } from './camera/photo-frame';

interface OutputSettings {
  readonly longestSide: number;
  readonly maxBytes: number;
  /** Tried in order until the file fits. */
  readonly qualities: readonly number[];
}

/** Keep these within the limits in the create_media migration. */
const PHOTO: OutputSettings = {
  longestSide: 2048,
  maxBytes: 5_000_000,
  qualities: [0.85, 0.7, 0.5],
};
const THUMBNAIL: OutputSettings = {
  longestSide: 480,
  maxBytes: 200_000,
  qualities: [0.75, 0.6, 0.4],
};

export interface ProcessedPhoto {
  readonly image: Blob;
  readonly thumbnail: Blob;
}

/** The browser cannot open the file, for example a HEIC photo outside Safari. */
export class UnreadablePhotoError extends Error {}

/**
 * Turns any photo the browser can open into a JPEG and a thumbnail. Drawing it again turns it the
 * right way up and removes its hidden details, such as where it was taken.
 */
@Injectable({ providedIn: 'root' })
export class PhotoProcessor {
  /** Applies the colours of the style, and its frame when `frame` is given. */
  async process(file: Blob, style: PhotoFilter, frame?: FrameDetails): Promise<ProcessedPhoto> {
    const source = await openPhoto(file);
    const photo = draw(source, source.naturalWidth, source.naturalHeight, PHOTO.longestSide);
    const cssFilter = cssFilterOf(style);
    if (cssFilter !== 'none') {
      const context = contextOf(photo);
      const pixels = context.getImageData(0, 0, photo.width, photo.height);
      applyPhotoFilter(pixels.data, cssFilter);
      context.putImageData(pixels, 0, 0);
    }
    if (frame) {
      await addFrame(photo, style, frame);
    }
    const thumbnail = draw(photo, photo.width, photo.height, THUMBNAIL.longestSide);
    const processed = {
      image: await toJpeg(photo, PHOTO),
      thumbnail: await toJpeg(thumbnail, THUMBNAIL),
    };
    // Safari keeps canvas memory until the canvas is emptied, and stops drawing when it runs out.
    photo.width = 0;
    thumbnail.width = 0;
    return processed;
  }
}

/** Draws the frame on its own layer first, as in the camera preview, so its colours blend alike. */
async function addFrame(
  photo: HTMLCanvasElement,
  style: PhotoFilter,
  details: FrameDetails,
): Promise<void> {
  const layer = document.createElement('canvas');
  layer.width = photo.width;
  layer.height = photo.height;
  await drawPhotoFrame(layer, style, details);
  contextOf(photo).drawImage(layer, 0, 0);
  layer.width = 0;
}

/** An `<img>` opens every format the browser can show, and applies the photo's rotation. */
function openPhoto(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new UnreadablePhotoError('The browser cannot open this photo.'));
    image.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

function draw(
  source: CanvasImageSource,
  width: number,
  height: number,
  longestSide: number,
): HTMLCanvasElement {
  const scale = Math.min(1, longestSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = contextOf(canvas);
  // JPEG has no transparency, and an unpainted background would turn black.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('The browser could not create a canvas.');
  }
  return context;
}

/** Returns the first quality that fits. If none does, the backend refuses the file. */
async function toJpeg(
  canvas: HTMLCanvasElement,
  { maxBytes, qualities }: OutputSettings,
): Promise<Blob> {
  let jpeg: Blob | null = null;
  for (const quality of qualities) {
    jpeg = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    );
    if (jpeg && jpeg.size <= maxBytes) {
      break;
    }
  }
  if (!jpeg) {
    throw new Error('The browser could not save this photo.');
  }
  return jpeg;
}
