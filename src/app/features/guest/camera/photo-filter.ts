/**
 * Applies a preset's CSS filter to the pixels of a photo. Canvas has `context.filter` for this, but
 * Safari ignored it for years, so many iPhones would silently save an unfiltered photo.
 * The colour maths follow the W3C Filter Effects specification, like the live preview.
 */

type ColourRow = readonly [red: number, green: number, blue: number, offset: number];
/** How new red, green and blue are each made from the old colours, plus an offset. */
type ColourStep = readonly [ColourRow, ColourRow, ColourRow];

export function applyPhotoFilter(pixels: Uint8ClampedArray, cssFilter: string): void {
  for (const [red, green, blue] of readSteps(cssFilter)) {
    for (let index = 0; index < pixels.length; index += 4) {
      const r = pixels[index];
      const g = pixels[index + 1];
      const b = pixels[index + 2];
      // The array rounds each value and keeps it between 0 and 255.
      pixels[index] = red[0] * r + red[1] * g + red[2] * b + red[3];
      pixels[index + 1] = green[0] * r + green[1] * g + green[2] * b + green[3];
      pixels[index + 2] = blue[0] * r + blue[1] * g + blue[2] * b + blue[3];
    }
  }
}

function readSteps(cssFilter: string): ColourStep[] {
  return [...cssFilter.matchAll(/([a-z-]+)\(([-.\d]+)(?:deg)?\)/g)].map(([, name, amount]) =>
    toStep(name, Number(amount)),
  );
}

function toStep(name: string, amount: number): ColourStep {
  switch (name) {
    case 'brightness':
      return scale(amount, 0);
    case 'contrast':
      return scale(amount, 127.5 * (1 - amount));
    case 'saturate':
      return mixWithGrey(amount, [0.213, 0.715, 0.072]);
    case 'grayscale':
      return mixWithGrey(1 - amount, [0.2126, 0.7152, 0.0722]);
    case 'sepia': {
      const keep = 1 - amount;
      return [
        [0.393 + 0.607 * keep, 0.769 - 0.769 * keep, 0.189 - 0.189 * keep, 0],
        [0.349 - 0.349 * keep, 0.686 + 0.314 * keep, 0.168 - 0.168 * keep, 0],
        [0.272 - 0.272 * keep, 0.534 - 0.534 * keep, 0.131 + 0.869 * keep, 0],
      ];
    }
    case 'hue-rotate': {
      const cos = Math.cos((amount * Math.PI) / 180);
      const sin = Math.sin((amount * Math.PI) / 180);
      return [
        [
          0.213 + 0.787 * cos - 0.213 * sin,
          0.715 - 0.715 * cos - 0.715 * sin,
          0.072 - 0.072 * cos + 0.928 * sin,
          0,
        ],
        [
          0.213 - 0.213 * cos + 0.143 * sin,
          0.715 + 0.285 * cos + 0.14 * sin,
          0.072 - 0.072 * cos - 0.283 * sin,
          0,
        ],
        [
          0.213 - 0.213 * cos - 0.787 * sin,
          0.715 - 0.715 * cos + 0.715 * sin,
          0.072 + 0.928 * cos + 0.072 * sin,
          0,
        ],
      ];
    }
    default:
      throw new Error(`Photo filter "${name}" is not supported.`);
  }
}

function scale(factor: number, offset: number): ColourStep {
  return [
    [factor, 0, 0, offset],
    [0, factor, 0, offset],
    [0, 0, factor, offset],
  ];
}

/** Keeps part of the original colour and replaces the rest with its grey value. */
function mixWithGrey(
  keep: number,
  [red, green, blue]: readonly [red: number, green: number, blue: number],
): ColourStep {
  const grey = 1 - keep;
  return [
    [red * grey + keep, green * grey, blue * grey, 0],
    [red * grey, green * grey + keep, blue * grey, 0],
    [red * grey, green * grey, blue * grey + keep, 0],
  ];
}
