import { PRESETS } from './camera-presets';
import { applyPhotoFilter } from './photo-filter';

function filtered(filter: string, ...pixel: number[]): number[] {
  const pixels = Uint8ClampedArray.from(pixel);
  applyPhotoFilter(pixels, filter);
  return [...pixels];
}

describe('applyPhotoFilter', () => {
  it.each<[string, number[]]>([
    ['none', [200, 100, 50, 255]],
    ['brightness(1.5)', [255, 150, 75, 255]],
    ['contrast(2)', [255, 72, 0, 255]],
    ['grayscale(1)', [118, 118, 118, 255]],
    ['saturate(0)', [118, 118, 118, 255]],
    ['saturate(1)', [200, 100, 50, 255]],
    ['sepia(1)', [165, 147, 114, 255]],
    ['hue-rotate(0deg)', [200, 100, 50, 255]],
  ])('%s changes the colours as CSS does', (filter, expected) => {
    expect(filtered(filter, 200, 100, 50, 255)).toEqual(expected);
  });

  it('applies filters in order and limits each result, like the live preview', () => {
    expect(filtered('brightness(2) brightness(.5)', 200, 100, 50, 255)).toEqual([
      128, 100, 50, 255,
    ]);
  });

  it('understands every preset', () => {
    for (const { filter } of PRESETS) {
      expect(() => filtered(filter, 1, 2, 3, 255)).not.toThrow();
    }
    expect(() => filtered('blur(2)', 1, 2, 3, 255)).toThrow('not supported');
  });
});
