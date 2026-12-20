import { Injectable } from '@angular/core';
import { applyPhotoFilter } from './camera/photo-filter';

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
  async process(file: Blob, cssFilter: string): Promise<ProcessedPhoto> {
    const source = await openPhoto(file);
    const photo = draw(source, source.naturalWidth, source.naturalHeight, PHOTO.longestSide);
    if (cssFilter !== 'none') {
      const context = contextOf(photo);
      const frame = context.getImageData(0, 0, photo.width, photo.height);
      applyPhotoFilter(frame.data, cssFilter);
      context.putImageData(frame, 0, 0);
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
