import { vi } from 'vitest';
import { ALL_PHOTO_FILTERS, type PhotoFilter } from './camera-presets';
import { drawPhotoFrame, FRAME_WIDTH, type FrameDetails } from './photo-frame';

const DETAILS: FrameDetails = {
  bride: 'Sofea',
  groom: 'Irfan',
  city: 'Ipoh',
  date: new Date(2027, 0, 9),
};
const LETTER_WIDTH = 10;

/** jsdom cannot draw. This records the texts, with letters of a fixed width. The browser test checks the pictures. */
async function textsOf(style: PhotoFilter, details: Partial<FrameDetails> = {}) {
  const texts: string[] = [];
  const scales: number[] = [];
  const canvas = { width: FRAME_WIDTH, height: 640 };
  const recorded: Record<string, unknown> = {
    canvas,
    measureText: (text: string) => ({ width: text.length * LETTER_WIDTH }),
    fillText: (text: string) => texts.push(text),
    scale: (x: number) => scales.push(x),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
  };
  const context = new Proxy(recorded, {
    get: (target, name: string) => target[name] ?? (() => undefined),
  });
  await drawPhotoFrame(
    { ...canvas, getContext: () => context } as unknown as HTMLCanvasElement,
    style,
    { ...DETAILS, ...details },
  );
  return { texts, all: texts.join(''), smallest: Math.min(...scales.filter((scale) => scale > 0)) };
}

describe('drawPhotoFrame', () => {
  const load = vi.fn();

  beforeEach(() => {
    load.mockReset().mockResolvedValue([]);
    vi.stubGlobal('Path2D', class {});
    Object.defineProperty(document, 'fonts', { value: { load }, configurable: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'fonts');
  });

  it('draws nothing for Original, and a frame for every other style', async () => {
    for (const style of ALL_PHOTO_FILTERS) {
      const { texts } = await textsOf(style);
      expect(texts.length > 0, style).toBe(style !== 'original');
    }
  });

  it('writes the names and date of the event', async () => {
    expect((await textsOf('signature')).all).toContain('Sofea & Irfan09 · 01 · 2027');
    expect((await textsOf('golden_hour')).all).toBe("Sofea & Irfan09 01 '27");
  });

  it('still draws the frame when its fonts cannot be loaded', async () => {
    load.mockRejectedValue(new Error('offline'));
    expect((await textsOf('signature')).all).toContain('Sofea & Irfan');
  });

  it('makes long names smaller to keep them inside the photo', async () => {
    expect((await textsOf('signature')).smallest).toBe(1);
    const long = { bride: 'Nur Sofea Alya binti Rahman', groom: 'Muhammad Irfan Hakimi' };
    const width = `${long.bride} & ${long.groom}`.length * LETTER_WIDTH;
    expect((await textsOf('signature', long)).smallest).toBeCloseTo(326 / width);
  });

  it('keeps the letters of joined scripts together', async () => {
    const { texts } = await textsOf('monochrome', { bride: 'நிலா', groom: 'அருண்' });
    expect(texts).toContain('நிலா + அருண்');
  });
});
