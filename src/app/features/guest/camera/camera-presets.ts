/**
 * The 8 wedding photography presets. `filter` is a CSS filter string: it is used for the live
 * <video> preview AND for CanvasRenderingContext2D.filter when the photo is captured, so the
 * saved photo matches what the guest saw. Each preset has its own artistic palette.
 */
export interface Preset {
  id: number;
  name: string;
  filter: string;
  note: string;
  palette: [string, string, string];
  /** Extra decoration on the thumbnail only. */
  thumbShadow: string;
}

export const PRESETS: Preset[] = [
  {
    id: 0,
    name: 'Original',
    filter: 'none',
    note: 'True colour, nothing added',
    palette: ['#F7F3E9', '#222320', '#9C9686'],
    thumbShadow: '',
  },
  {
    id: 1,
    name: 'Signature',
    filter: 'saturate(1.04) contrast(1.03) brightness(1.03)',
    note: 'Fine border, script names, monogram',
    palette: ['#F7F3E9', '#C7A66D', '#303B2D'],
    thumbShadow: 'inset 0 0 0 3px #000, inset 0 0 0 4.5px #F7F3E9',
  },
  {
    id: 2,
    name: 'Heritage',
    filter: 'sepia(.38) saturate(.78) contrast(.94) brightness(1.05)',
    note: 'Embossed ivory card, oval portrait',
    palette: ['#EFE6D3', '#B89C66', '#4A3F2C'],
    thumbShadow: 'inset 0 0 0 7px #EFE6D3',
  },
  {
    id: 3,
    name: 'Editorial',
    filter: 'contrast(1.12) saturate(.8) brightness(.93)',
    note: 'Magazine cover typography',
    palette: ['#141414', '#F5F1E8', '#BFA67A'],
    thumbShadow: 'inset 0 14px 10px -6px rgba(0,0,0,.6)',
  },
  {
    id: 4,
    name: 'Monochrome',
    filter: 'grayscale(1) contrast(1.2) brightness(1.03)',
    note: 'Black and white with a monogram',
    palette: ['#0F0F0F', '#7A7A7A', '#F4F4F2'],
    thumbShadow: '',
  },
  {
    id: 5,
    name: 'Cinema',
    filter: 'contrast(1.18) saturate(1.15) sepia(.16) hue-rotate(-10deg) brightness(.95)',
    note: 'Teal-amber grade, letterbox',
    palette: ['#0B0B0A', '#2F5A5E', '#E0A15A'],
    thumbShadow: 'inset 0 10px 0 #0B0B0A, inset 0 -10px 0 #0B0B0A',
  },
  {
    id: 6,
    name: 'Postcard',
    filter: 'saturate(1.08) contrast(1.05) sepia(.12)',
    note: 'Perforated stamp on wine card',
    palette: ['#5B1622', '#FBF7EE', '#E9C98F'],
    thumbShadow: 'inset 0 0 0 7px #5B1622',
  },
  {
    id: 7,
    name: 'Golden Hour',
    filter: 'sepia(.35) saturate(1.35) brightness(1.06) contrast(1.02) hue-rotate(-8deg)',
    note: 'Warm film tones, light leak',
    palette: ['#F2A65A', '#7A3E1D', '#FFE7C2'],
    thumbShadow: 'inset -8px 8px 18px rgba(255,170,80,.55)',
  },
];

/** Default preset when the camera opens. */
export const DEFAULT_PRESET = 1;
