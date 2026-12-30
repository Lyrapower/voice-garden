export type RGB = [number, number, number];
export type Palette = [RGB, RGB, RGB, RGB];

export const DEFAULT_PALETTE = 'deep-space';

/** Colour sets, rim to core, the same names and colours as voice-garden-render. */
export const PRESETS: Record<string, string> = {
  'deep-space': '#1a2985,#1fc7f2,#eb1fb8,#ff991f',
  sunset: '#2b1b5e,#c2306f,#ff7a3d,#ffd28a',
  aurora: '#0b2a4a,#14b8a6,#7cf29a,#c4a3ff',
  ember: '#3a0c0c,#b3261e,#ff8a1f,#ffe1a8',
  ice: '#0d1b3d,#4f86c6,#a9d6ff,#f2f8ff',
};

/** Four colours as 0..1 RGB, from a preset name or four hex colours ("#" optional). null when it is neither. */
export function parsePalette(spec: string): Palette | null {
  const list = (Object.hasOwn(PRESETS, spec) ? PRESETS[spec]! : spec).split(',').map((s) => s.trim().replace(/^#/, ''));
  if (list.length !== 4 || !list.every((h) => /^[0-9a-f]{6}$/i.test(h))) return null;
  return list.map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB) as Palette;
}

/** What a link asks for: `?palette=sunset` or `?palette=0b132b,3a506b,5bc0be,f8f9fa`. Anything else gives the default. */
export function paletteFromSearch(search: string): string {
  const p = new URLSearchParams(search).get('palette');
  return p && parsePalette(p) ? p : DEFAULT_PALETTE;
}

/** The page's address with this palette in it. Other parameters stay; the default palette needs none. */
export function paletteLink(href: string, palette: string): string {
  const u = new URL(href);
  if (palette === DEFAULT_PALETTE) u.searchParams.delete('palette');
  else u.searchParams.set('palette', palette.replaceAll('#', ''));
  return u.href.replaceAll('%2C', ',');
}
