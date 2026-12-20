export type PhotoFilter =
  | 'original'
  | 'signature'
  | 'heritage'
  | 'editorial'
  | 'monochrome'
  | 'cinema'
  | 'postcard'
  | 'golden_hour';

/**
 * The 8 wedding photography presets. `filter` is a CSS filter string: the live <video> preview
 * uses it directly and photo-filter.ts applies it to the saved photo, so both look the same.
 * Each preset has its own artistic palette.
 */
export interface Preset {
  id: number;
  /** The preset's name in the backend. An event's package lists the ones guests may use. */
  key: PhotoFilter;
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
    key: 'original',
    name: 'Original',
    filter: 'none',
    note: 'True colour, nothing added',
    palette: ['#F7F3E9', '#222320', '#9C9686'],
    thumbShadow: '',
  },
  {
    id: 1,
    key: 'signature',
    name: 'Signature',
    filter: 'saturate(1.04) contrast(1.03) brightness(1.03)',
    note: 'Fine border, script names, monogram',
    palette: ['#F7F3E9', '#C7A66D', '#303B2D'],
    thumbShadow: 'inset 0 0 0 3px #000, inset 0 0 0 4.5px #F7F3E9',
  },
  {
    id: 2,
    key: 'heritage',
    name: 'Heritage',
    filter: 'sepia(.38) saturate(.78) contrast(.94) brightness(1.05)',
    note: 'Embossed ivory card, oval portrait',
    palette: ['#EFE6D3', '#B89C66', '#4A3F2C'],
    thumbShadow: 'inset 0 0 0 7px #EFE6D3',
  },
  {
    id: 3,
    key: 'editorial',
    name: 'Editorial',
    filter: 'contrast(1.12) saturate(.8) brightness(.93)',
    note: 'Magazine cover typography',
    palette: ['#141414', '#F5F1E8', '#BFA67A'],
    thumbShadow: 'inset 0 14px 10px -6px rgba(0,0,0,.6)',
  },
  {
    id: 4,
    key: 'monochrome',
    name: 'Monochrome',
    filter: 'grayscale(1) contrast(1.2) brightness(1.03)',
    note: 'Black and white with a monogram',
    palette: ['#0F0F0F', '#7A7A7A', '#F4F4F2'],
    thumbShadow: '',
  },
  {
    id: 5,
    key: 'cinema',
    name: 'Cinema',
    filter: 'contrast(1.18) saturate(1.15) sepia(.16) hue-rotate(-10deg) brightness(.95)',
    note: 'Teal-amber grade, letterbox',
    palette: ['#0B0B0A', '#2F5A5E', '#E0A15A'],
    thumbShadow: 'inset 0 10px 0 #0B0B0A, inset 0 -10px 0 #0B0B0A',
  },
  {
    id: 6,
    key: 'postcard',
    name: 'Postcard',
    filter: 'saturate(1.08) contrast(1.05) sepia(.12)',
    note: 'Perforated stamp on wine card',
    palette: ['#5B1622', '#FBF7EE', '#E9C98F'],
    thumbShadow: 'inset 0 0 0 7px #5B1622',
  },
  {
    id: 7,
    key: 'golden_hour',
    name: 'Golden Hour',
    filter: 'sepia(.35) saturate(1.35) brightness(1.06) contrast(1.02) hue-rotate(-8deg)',
    note: 'Warm film tones, light leak',
    palette: ['#F2A65A', '#7A3E1D', '#FFE7C2'],
    thumbShadow: 'inset -8px 8px 18px rgba(255,170,80,.55)',
  },
];

export const ALL_PHOTO_FILTERS: readonly PhotoFilter[] = PRESETS.map((preset) => preset.key);

/** The preset selected when the camera opens, if the event includes it. */
export const DEFAULT_PRESET: PhotoFilter = 'signature';

export function cssFilterOf(filter: PhotoFilter): string {
  return PRESETS.find((preset) => preset.key === filter)?.filter ?? 'none';
}
