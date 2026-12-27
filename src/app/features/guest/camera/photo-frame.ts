import type { PhotoFilter } from './camera-presets';

/** The frames are laid out for a photo of this size and scaled to the real one. */
export const FRAME_WIDTH = 390;
export const FRAME_HEIGHT = 640;

/** What a frame says about the wedding. */
export interface FrameDetails {
  readonly bride: string;
  readonly groom: string;
  readonly city: string;
  readonly date: Date;
}

interface Frame {
  readonly fonts: readonly string[];
  readonly draw: (context: CanvasRenderingContext2D, details: FrameDetails) => void;
}

interface TextRun {
  readonly text: string;
  readonly font: string;
  readonly colour: string;
  /** Extra space after each letter. */
  readonly spacing?: number;
  /** Extra space before the run. Negative values overlap the previous run. */
  readonly gap?: number;
  /** Thickens the letters. A canvas loses the thinnest strokes of very large ones. */
  readonly outline?: number;
}

interface LinePosition {
  readonly x: number;
  readonly baseline: number;
  readonly align?: 'left' | 'center' | 'right';
  /** Longer lines, such as long names, become smaller to fit. */
  readonly maxWidth: number;
}

const sans = (size: number, weight = 400) => `${weight} ${size}px 'Instrument Sans', sans-serif`;
const serif = (size: number) => `${size}px 'Cormorant Garamond', serif`;
const serifItalic = (size: number) => `italic ${serif(size)}`;
const display = (size: number) => `${size}px 'Bodoni Moda', serif`;
const displayItalic = (size: number) => `italic ${display(size)}`;
const script = (size: number) => `${size}px 'Pinyon Script', cursive`;
const mono = (size: number) => `${size}px 'JetBrains Mono', monospace`;

const CENTRE = FRAME_WIDTH / 2;
const MIDDLE = FRAME_HEIGHT / 2;
const TEXT_WIDTH = 350;
const SOFT_SHADOW = { colour: 'rgba(0,0,0,.35)', blur: 10, offsetY: 1 };

/** `original` has no frame. */
const FRAMES: Partial<Record<PhotoFilter, Frame>> = {
  signature: { fonts: [sans(10, 600), sans(12), serifItalic(40), script(46)], draw: drawSignature },
  heritage: { fonts: [sans(10), serif(27), serifItalic(38)], draw: drawHeritage },
  editorial: {
    fonts: [sans(10), sans(10, 600), display(66), displayItalic(66)],
    draw: drawEditorial,
  },
  monochrome: {
    fonts: [sans(10), serifItalic(12), display(128), displayItalic(96)],
    draw: drawMonochrome,
  },
  cinema: { fonts: [mono(10), serifItalic(17)], draw: drawCinema },
  postcard: { fonts: [sans(10), serif(18), script(40)], draw: drawPostcard },
  golden_hour: { fonts: [script(38), mono(15)], draw: drawGoldenHour },
};

/**
 * Draws the frame of a photo style over the whole canvas, which must be empty. The camera preview
 * and the saved photo both use this, so guests get the photo they saw.
 */
export async function drawPhotoFrame(
  canvas: HTMLCanvasElement,
  style: PhotoFilter,
  details: FrameDetails,
): Promise<void> {
  const frame = FRAMES[style];
  const context = canvas.getContext('2d');
  if (!frame || !context) {
    return;
  }
  // A canvas does not wait for web fonts. Without them the frame is drawn with system fonts.
  await Promise.allSettled(frame.fonts.map((font) => document.fonts.load(font)));
  context.save();
  context.scale(canvas.width / FRAME_WIDTH, canvas.height / FRAME_HEIGHT);
  frame.draw(context, details);
  context.restore();
}

function drawSignature(context: CanvasRenderingContext2D, details: FrameDetails): void {
  fillDown(context, 0, 0.22 * FRAME_HEIGHT, 'rgba(20,20,18,.35)', 'rgba(20,20,18,0)');
  fillDown(context, 0.54 * FRAME_HEIGHT, FRAME_HEIGHT, 'rgba(20,20,18,0)', 'rgba(20,20,18,.62)');
  context.strokeStyle = 'rgba(247,243,233,.92)';
  context.lineWidth = 1.5;
  context.beginPath();
  context.roundRect(16.75, 16.75, FRAME_WIDTH - 33.5, FRAME_HEIGHT - 33.5, 23.25);
  context.stroke();

  const ivory = '#F7F3E9';
  withShadow(context, SOFT_SHADOW, () => {
    drawLine(context, { x: CENTRE, baseline: 59, maxWidth: TEXT_WIDTH }, [
      { text: initial(details.bride), font: serifItalic(40), colour: ivory },
      { text: '&', font: serifItalic(22), colour: '#E6CF9F', gap: 4 },
      { text: initial(details.groom), font: serifItalic(40), colour: ivory, gap: 4 },
    ]);
    drawLine(context, { x: CENTRE, baseline: 527, maxWidth: TEXT_WIDTH }, [
      { text: 'WALIMATULURUS', font: sans(10, 600), colour: ivory, spacing: 3.4 },
    ]);
    drawLine(context, { x: CENTRE, baseline: 567, maxWidth: 326 }, [
      { text: names(details), font: script(46), colour: ivory },
    ]);
    drawLine(context, { x: CENTRE, baseline: 595, maxWidth: TEXT_WIDTH }, [
      { text: date(details, ' · '), font: sans(12), colour: ivory, spacing: 2.4 },
    ]);
  });
}

function drawHeritage(context: CanvasRenderingContext2D, details: FrameDetails): void {
  const brown = '#4A3F2C';
  const gold = '#B89C66';
  // The ivory card, open in an oval in the middle.
  fillEllipse(context, { x: CENTRE, y: MIDDLE, radiusX: 0.39, radiusY: 0.33 }, [
    [0.985, 'rgba(239,230,211,0)'],
    [1, '#EFE6D3'],
  ]);
  context.save();
  context.beginPath();
  context.rect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  context.ellipse(CENTRE, MIDDLE, 0.41 * FRAME_WIDTH, 0.35 * FRAME_HEIGHT, 0, 0, 2 * Math.PI);
  context.clip('evenodd');
  context.fillStyle = 'rgba(184,156,102,.16)';
  fillDots(context, { left: 2, top: 2, step: 9, radius: 1.4 });
  context.restore();

  context.strokeStyle = gold;
  context.lineWidth = 1;
  strokeOval(context, 0.39 * FRAME_WIDTH - 0.5, 0.33 * FRAME_HEIGHT - 0.5);
  strokeOval(context, 0.39 * FRAME_WIDTH - 2.5, 0.33 * FRAME_HEIGHT - 2.5);
  context.save();
  context.strokeStyle = '#C9B48A';
  context.lineWidth = 1.5;
  context.lineCap = 'round';
  context.setLineDash([0, 3]);
  strokeOval(context, 0.39 * FRAME_WIDTH + 8.25, 0.33 * FRAME_HEIGHT + 8.25);
  context.restore();

  for (const [mirrorX, mirrorY] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    context.save();
    context.translate(
      mirrorX === 1 ? 12 : FRAME_WIDTH - 12,
      mirrorY === 1 ? 12 : FRAME_HEIGHT - 12,
    );
    context.scale(mirrorX, mirrorY);
    drawCornerFlower(context);
    context.restore();
  }

  drawLine(context, { x: CENTRE, baseline: 55, maxWidth: TEXT_WIDTH }, [
    { text: 'HARI BAHAGIA', font: serif(27), colour: brown, spacing: 3.78 },
  ]);
  drawLine(context, { x: CENTRE, baseline: 75, maxWidth: TEXT_WIDTH }, [
    { text: date(details, ' · '), font: sans(10), colour: brown, spacing: 3 },
  ]);
  drawLine(context, { x: CENTRE, baseline: 592, maxWidth: TEXT_WIDTH }, [
    { text: initial(details.bride), font: serifItalic(38), colour: brown },
    { text: '|', font: serifItalic(38), colour: gold },
    { text: initial(details.groom), font: serifItalic(38), colour: brown },
  ]);
  // Between the flowers in the corners.
  drawLine(context, { x: CENTRE, baseline: 612, maxWidth: 236 }, [
    { text: names(details).toUpperCase(), font: sans(9), colour: brown, spacing: 2.88 },
  ]);
}

function drawEditorial(context: CanvasRenderingContext2D, details: FrameDetails): void {
  const ivory = '#F5F1E8';
  const gold = '#E3CFA4';
  fillDown(context, 0, MIDDLE, 'rgba(10,10,10,.66)', 'rgba(10,10,10,0)');
  fillDown(context, 0.78 * FRAME_HEIGHT, FRAME_HEIGHT, 'rgba(10,10,10,0)', 'rgba(10,10,10,.55)');
  drawLine(context, { x: 24, baseline: 74, align: 'left', maxWidth: 326 }, [
    { text: 'THE WEDDING OF', font: sans(10, 600), colour: gold, spacing: 3.6 },
  ]);
  drawLine(context, { x: 24, baseline: 141, align: 'left', maxWidth: 326 }, [
    { text: details.bride, font: display(66), colour: ivory },
  ]);
  drawLine(context, { x: 24, baseline: 201.7, align: 'left', maxWidth: 326 }, [
    { text: '&', font: displayItalic(66), colour: gold },
    { text: ` ${details.groom}`, font: display(66), colour: ivory },
  ]);
  drawTurned(context, { x: 367.3, y: 70, angle: 90 }, () =>
    drawLine(context, { x: 0, baseline: 0, align: 'left', maxWidth: 400 }, [
      {
        text: 'VOWED · EDITION Nº 01',
        font: sans(9),
        colour: 'rgba(245,241,232,.85)',
        spacing: 3.6,
      },
    ]),
  );
  drawLine(context, { x: 24, baseline: 611, align: 'left', maxWidth: 150 }, [
    { text: 'ISSUE 01', font: sans(10), colour: ivory, spacing: 2.4 },
  ]);
  drawLine(context, { x: FRAME_WIDTH - 24, baseline: 608, align: 'right', maxWidth: 150 }, [
    { text: date(details, '.'), font: displayItalic(16), colour: ivory, spacing: 0.64 },
  ]);
}

function drawMonochrome(context: CanvasRenderingContext2D, details: FrameDetails): void {
  const white = '#F4F4F2';
  fillEllipse(context, { x: CENTRE, y: MIDDLE, radiusX: 0.8, radiusY: 0.7 }, [
    [0.55, 'rgba(0,0,0,0)'],
    [1, 'rgba(0,0,0,.45)'],
  ]);
  withShadow(context, SOFT_SHADOW, () => {
    drawLine(context, { x: CENTRE, baseline: 202, maxWidth: TEXT_WIDTH }, [
      {
        text: `${details.bride} + ${details.groom}`.toUpperCase(),
        font: sans(10),
        colour: white,
        spacing: 4,
      },
    ]);
    drawLine(context, { x: CENTRE, baseline: 315, maxWidth: TEXT_WIDTH }, [
      { text: initial(details.bride), font: display(128), colour: white, outline: 0.6 },
      {
        text: initial(details.groom),
        font: displayItalic(96),
        colour: white,
        gap: -18,
        outline: 0.6,
      },
    ]);
    drawLine(context, { x: CENTRE, baseline: 343, maxWidth: TEXT_WIDTH }, [
      { text: date(details, ' . '), font: sans(11), colour: white, spacing: 5.5 },
    ]);
  });
  drawTurned(context, { x: 24.6, y: 610, angle: -90 }, () =>
    drawLine(context, { x: 0, baseline: 0, align: 'left', maxWidth: 400 }, [
      { text: 'dua hati, satu janji', font: serifItalic(12), colour: 'rgba(244,244,242,.8)' },
    ]),
  );
}

function drawCinema(context: CanvasRenderingContext2D, details: FrameDetails): void {
  const amber = '#D9C7A4';
  const barHeight = 74;
  fillDown(context, 0, FRAME_HEIGHT, 'rgba(0,90,100,.2)', 'rgba(255,140,60,.14)');
  context.clearRect(0, 0, FRAME_WIDTH, barHeight);
  context.clearRect(0, FRAME_HEIGHT - barHeight, FRAME_WIDTH, barHeight);
  context.fillStyle = '#0B0B0A';
  context.fillRect(0, 0, FRAME_WIDTH, barHeight);
  context.fillRect(0, FRAME_HEIGHT - barHeight, FRAME_WIDTH, barHeight);
  drawLine(context, { x: 20, baseline: 38, align: 'left', maxWidth: 200 }, [
    { text: '●', font: mono(10), colour: '#E0563B', spacing: 1.2 },
    { text: ' SCENE 01 · TAKE 03', font: mono(10), colour: amber, spacing: 1.2 },
  ]);
  drawLine(context, { x: FRAME_WIDTH - 20, baseline: 38, align: 'right', maxWidth: 100 }, [
    { text: '24 FPS', font: mono(10), colour: amber, spacing: 1.2 },
  ]);
  drawLine(context, { x: CENTRE, baseline: 613, maxWidth: TEXT_WIDTH }, [
    {
      text: `“${names(details)} — ${date(details, '.')}”`,
      font: serifItalic(17),
      colour: '#F2E6C8',
    },
  ]);
}

function drawPostcard(context: CanvasRenderingContext2D, details: FrameDetails): void {
  const wine = '#5B1622';
  const cream = '#F3E3C9';
  // The wine card, open where the stamp shows the photo.
  context.fillStyle = wine;
  fillAround(context, [0, 0, FRAME_WIDTH, FRAME_HEIGHT], [58, 92, 274, 334]);
  context.fillStyle = '#FBF7EE';
  fillAround(context, [58, 92, 274, 334], [70, 104, 250, 310]);
  // The perforated edge of the stamp.
  context.save();
  context.beginPath();
  context.rect(52, 86, 286, 346);
  context.rect(59, 93, 272, 332);
  context.clip('evenodd');
  context.fillStyle = wine;
  fillDots(context, { left: 52, top: 86, step: 13, radius: 3.8 });
  context.restore();
  fillEllipse(
    context,
    { x: 0.2 * FRAME_WIDTH, y: 0.1 * FRAME_HEIGHT, radiusX: 0.6, radiusY: 0.4 },
    [
      [0, 'rgba(255,255,255,.07)'],
      [0.7, 'rgba(255,255,255,0)'],
    ],
  );

  drawTurned(context, { x: 310, y: 102, angle: -12 }, () => {
    context.strokeStyle = 'rgba(243,227,201,.85)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(0, 0, 45.25, 0, 2 * Math.PI);
    context.stroke();
    drawLine(context, { x: 0, baseline: -13, maxWidth: 74 }, [
      { text: 'WALIMATULURUS', font: sans(8), colour: cream, spacing: 1.6 },
    ]);
    drawLine(context, { x: 0, baseline: 6, maxWidth: 74 }, [
      {
        text: String(details.date.getFullYear()),
        font: serif(18),
        colour: cream,
        spacing: 0.9,
      },
    ]);
    drawLine(context, { x: 0, baseline: 20, maxWidth: 70 }, [
      { text: details.city.toUpperCase(), font: sans(8), colour: cream, spacing: 1.6 },
    ]);
  });
  drawTurned(context, { x: 322, y: 151, angle: -12 }, () => {
    context.strokeStyle = 'rgba(243,227,201,.7)';
    context.lineWidth = 1.2;
    context.translate(-60, -15);
    context.stroke(
      new Path2D(
        'M0 8c10-6 20 6 30 0s20 6 30 0 20 6 30 0 20 6 30 0M0 18c10-6 20 6 30 0s20 6 30 0 20 6 30 0 20 6 30 0',
      ),
    );
  });

  drawLine(context, { x: CENTRE, baseline: 539, maxWidth: TEXT_WIDTH }, [
    { text: 'with love,', font: script(40), colour: cream },
  ]);
  drawLine(context, { x: CENTRE, baseline: 567, maxWidth: TEXT_WIDTH }, [
    {
      text: `${names(details).toUpperCase()} · ${date(details, '.')}`,
      font: sans(10),
      colour: cream,
      spacing: 2.8,
    },
  ]);
}

function drawGoldenHour(context: CanvasRenderingContext2D, details: FrameDetails): void {
  const [day, month, year] = dateParts(details);
  // A light leak from the top right corner. The radius reaches the opposite corner.
  const leakX = 0.92 * FRAME_WIDTH;
  const leakY = 0.06 * FRAME_HEIGHT;
  const leak = context.createRadialGradient(
    leakX,
    leakY,
    0,
    leakX,
    leakY,
    Math.hypot(leakX, FRAME_HEIGHT - leakY),
  );
  leak.addColorStop(0, 'rgba(255,176,86,.65)');
  leak.addColorStop(0.34, 'rgba(255,140,60,.18)');
  leak.addColorStop(0.6, 'rgba(255,140,60,0)');
  fillAll(context, leak);

  // A warm shade towards the bottom left, 20 degrees off vertical.
  const angle = (200 * Math.PI) / 180;
  const halfLength =
    (FRAME_WIDTH * Math.abs(Math.sin(angle)) + FRAME_HEIGHT * Math.abs(Math.cos(angle))) / 2;
  const shade = context.createLinearGradient(
    CENTRE,
    MIDDLE,
    CENTRE + Math.sin(angle) * halfLength,
    MIDDLE - Math.cos(angle) * halfLength,
  );
  shade.addColorStop(0, 'rgba(120,40,10,0)');
  shade.addColorStop(1, 'rgba(120,40,10,.35)');
  context.globalCompositeOperation = 'multiply';
  fillAll(context, shade);
  context.globalCompositeOperation = 'source-over';
  fillEllipse(context, { x: CENTRE, y: MIDDLE, radiusX: 0.85, radiusY: 0.75 }, [
    [0.6, 'rgba(60,20,5,0)'],
    [1, 'rgba(60,20,5,.35)'],
  ]);

  withShadow(context, SOFT_SHADOW, () =>
    drawLine(context, { x: 22, baseline: 597, align: 'left', maxWidth: 244 }, [
      { text: names(details), font: script(38), colour: '#FFF1DC' },
    ]),
  );
  withShadow(context, { colour: 'rgba(255,120,30,.8)', blur: 6, offsetY: 0 }, () =>
    drawLine(context, { x: FRAME_WIDTH - 22, baseline: 599, align: 'right', maxWidth: 110 }, [
      {
        text: `${day} ${month} '${year.slice(2)}`,
        font: mono(15),
        colour: '#FF9A3C',
        spacing: 1.2,
      },
    ]),
  );
}

function names({ bride, groom }: FrameDetails): string {
  return `${bride} & ${groom}`;
}

function initial(name: string): string {
  return name.charAt(0).toUpperCase();
}

function dateParts({ date }: FrameDetails): [day: string, month: string, year: string] {
  const twoDigits = (value: number) => String(value).padStart(2, '0');
  return [twoDigits(date.getDate()), twoDigits(date.getMonth() + 1), String(date.getFullYear())];
}

function date(details: FrameDetails, separator: string): string {
  return dateParts(details).join(separator);
}

function drawLine(
  context: CanvasRenderingContext2D,
  { x, baseline, align = 'center', maxWidth }: LinePosition,
  runs: readonly TextRun[],
): void {
  const letters: { text: string; run: TextRun; x: number }[] = [];
  let width = 0;
  for (const run of runs) {
    const { text, font, spacing = 0, gap = 0 } = run;
    context.font = font;
    width += gap;
    // Safari supports `letterSpacing` only in recent versions, so spaced letters are placed one by one.
    // Measuring from the start keeps the font's kerning.
    const parts = spacing && canBeSpaced(text) ? [...text.normalize('NFC')] : [text];
    let start = '';
    parts.forEach((part, index) => {
      letters.push({
        text: part,
        run,
        x:
          width +
          context.measureText(start + part).width -
          context.measureText(part).width +
          index * spacing,
      });
      start += part;
    });
    width += context.measureText(start).width + (parts.length > 1 ? parts.length * spacing : 0);
  }

  const scale = Math.min(1, maxWidth / width);
  const share = { left: 0, center: 0.5, right: 1 }[align];
  context.save();
  context.translate(x - share * width * scale, baseline);
  context.scale(scale, scale);
  for (const letter of letters) {
    context.font = letter.run.font;
    context.fillStyle = letter.run.colour;
    context.fillText(letter.text, letter.x, 0);
    if (letter.run.outline) {
      context.strokeStyle = letter.run.colour;
      context.lineWidth = letter.run.outline;
      context.strokeText(letter.text, letter.x, 0);
    }
  }
  context.restore();
}

/** Letters of scripts such as Arabic and Tamil join together and must not be drawn one by one. */
function canBeSpaced(text: string): boolean {
  return /^[\p{Script=Latin}\p{Script=Common}]*$/u.test(text.normalize('NFC'));
}

function drawTurned(
  context: CanvasRenderingContext2D,
  { x, y, angle }: { x: number; y: number; angle: number },
  draw: () => void,
): void {
  context.save();
  context.translate(x, y);
  context.rotate((angle * Math.PI) / 180);
  draw();
  context.restore();
}

/** Canvas shadows ignore the scale of the drawing, so it is applied here. */
function withShadow(
  context: CanvasRenderingContext2D,
  { colour, blur, offsetY }: { colour: string; blur: number; offsetY: number },
  draw: () => void,
): void {
  const scale = context.canvas.width / FRAME_WIDTH;
  context.save();
  context.shadowColor = colour;
  context.shadowBlur = blur * scale;
  context.shadowOffsetY = offsetY * scale;
  draw();
  context.restore();
}

function fillAll(context: CanvasRenderingContext2D, fill: string | CanvasGradient): void {
  context.fillStyle = fill;
  context.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
}

function fillDown(
  context: CanvasRenderingContext2D,
  top: number,
  bottom: number,
  from: string,
  to: string,
): void {
  const gradient = context.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, from);
  gradient.addColorStop(1, to);
  context.fillStyle = gradient;
  context.fillRect(0, top, FRAME_WIDTH, bottom - top);
}

/** Fills the photo with an oval gradient. The radii are shares of the photo's width and height. */
function fillEllipse(
  context: CanvasRenderingContext2D,
  oval: { x: number; y: number; radiusX: number; radiusY: number },
  stops: readonly (readonly [offset: number, colour: string])[],
): void {
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  stops.forEach(([offset, colour]) => gradient.addColorStop(offset, colour));
  const radiusX = oval.radiusX * FRAME_WIDTH;
  const radiusY = oval.radiusY * FRAME_HEIGHT;
  context.save();
  context.beginPath();
  context.rect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  context.translate(oval.x, oval.y);
  context.scale(radiusX, radiusY);
  context.fillStyle = gradient;
  context.fill();
  context.restore();
}

type Box = readonly [x: number, y: number, width: number, height: number];

function fillAround(context: CanvasRenderingContext2D, outer: Box, opening: Box): void {
  context.beginPath();
  context.rect(...outer);
  context.rect(...opening);
  context.fill('evenodd');
}

function fillDots(
  context: CanvasRenderingContext2D,
  { left, top, step, radius }: { left: number; top: number; step: number; radius: number },
): void {
  context.beginPath();
  for (let y = top; y <= FRAME_HEIGHT; y += step) {
    for (let x = left; x <= FRAME_WIDTH; x += step) {
      context.moveTo(x + radius, y);
      context.arc(x, y, radius, 0, 2 * Math.PI);
    }
  }
  context.fill();
}

function strokeOval(context: CanvasRenderingContext2D, radiusX: number, radiusY: number): void {
  context.beginPath();
  context.ellipse(CENTRE, MIDDLE, radiusX, radiusY, 0, 0, 2 * Math.PI);
  context.stroke();
}

function drawCornerFlower(context: CanvasRenderingContext2D): void {
  context.lineWidth = 1.2;
  context.strokeStyle = '#B89C66';
  context.stroke(new Path2D('M4 60C4 30 30 4 60 4'));
  context.lineWidth = 1;
  context.strokeStyle = '#C9B48A';
  context.stroke(new Path2D('M14 52c6-10 16-14 22-10M24 36c-2-8 4-14 10-12M40 22c0-8 8-12 14-8'));
  context.fillStyle = '#C9B48A';
  context.beginPath();
  context.arc(36, 42, 2.5, 0, 2 * Math.PI);
  context.arc(34, 24, 2, 0, 2 * Math.PI);
  context.fill();
}
