import { describe, expect, it } from 'vitest';
import { DEFAULT_PALETTE, PRESETS, paletteFromSearch, paletteLink, parsePalette } from '../src/palettes';

describe('palettes', () => {
  it('reads every preset as four colours in 0..1', () => {
    for (const name of Object.keys(PRESETS)) {
      const p = parsePalette(name)!;
      expect(p).toHaveLength(4);
      expect(p.flat().every((v) => v >= 0 && v <= 1)).toBe(true);
    }
  });
  it('reads four hex colours, with or without #', () => {
    expect(parsePalette('000000,ffffff,#ff0000,00ff00')).toEqual([[0, 0, 0], [1, 1, 1], [1, 0, 0], [0, 1, 0]]);
  });
  it.each(['neon', '', 'ff0000,00ff00,0000ff', 'ff0000,00ff00,0000ff,red', 'constructor', '__proto__'])('refuses %j', (s) => {
    expect(parsePalette(s)).toBeNull();
    expect(paletteFromSearch('?palette=' + s)).toBe(DEFAULT_PALETTE);
  });
  it('round-trips through a link and keeps other parameters', () => {
    const base = 'https://example.com/voice-garden/?live=1';
    for (const p of ['sunset', '0b132b,3a506b,5bc0be,f8f9fa']) {
      const link = paletteLink(base, p);
      expect(paletteFromSearch(new URL(link).search)).toBe(p);
      expect(link).toContain('live=1');
    }
    expect(paletteLink(base + '&palette=ice', DEFAULT_PALETTE)).toBe(base);
  });
});
