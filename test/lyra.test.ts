import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BODY_SCALE, INVOICE, LYRA_LINES, LYRA_STARS, TAMPERED, latticeBonds, latticeSites, packNormal, points, skyXY } from '../src/lyra/forms';
import { rotation, turn } from '../src/lyra/field';
import { sha256 } from '../src/lyra/hash';
import { stage } from '../src/lyra/stage';
import { zh } from '../src/lyra/zh';

const html = readFileSync('lyra/index.html', 'utf8');

describe('lattice', () => {
  it('stacks to 1, 4, 10, 20, 35 sites', () => {
    expect([1, 2, 3, 4, 5].map((n) => latticeSites(n).length)).toEqual([1, 4, 10, 20, 35]);
  });
  it('joins only nearest neighbours: 6 bonds per small tetrahedron', () => {
    expect(latticeBonds(latticeSites(2)).length).toBe(6);
    expect(latticeBonds(latticeSites(5)).length).toBe(6 * 20);
  });
});

describe('sky', () => {
  it('puts Vega north-west of Sulafat, as seen from the ground', () => {
    const at = (n: string) => { const s = LYRA_STARS.find((x) => x.name === n)!; return skyXY(s.ra, s.dec); };
    expect(at('Vega')[0]).toBeGreaterThan(at('Sulafat')[0]);
    expect(at('Vega')[1]).toBeGreaterThan(at('Sulafat')[1]);
    expect(LYRA_LINES.flat().every((i) => i < LYRA_STARS.length)).toBe(true);
  });
});

describe('scroll', () => {
  const c = [0, 1000, 2500, 4000];
  it('holds each formation, never goes backwards, and ends on the last', () => {
    expect(stage(-50, c)).toBe(0);
    expect(stage(300, c)).toBe(0);
    expect(stage(700, c)).toBe(1);
    expect(stage(9999, c)).toBe(3);
    let last = 0;
    for (let y = 0; y < 4200; y += 7) { const v = stage(y, c); expect(v).toBeGreaterThanOrEqual(last); last = v; }
  });
});

describe('file check', () => {
  it('matches a known SHA-256 and catches the changed digit', async () => {
    expect(await sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await sha256(INVOICE.join('\n'))).not.toBe(await sha256(TAMPERED.join('\n')));
    const a = INVOICE.join('\n'), b = TAMPERED.join('\n');
    expect([...a].filter((x, i) => x !== b[i]).length).toBe(1);
  });
});

describe('body points', () => {
  it('has 24,000 skin and 16,000 bone points of a standing figure', () => {
    expect(statSync('public/lyra/body.bin').size).toBe(40000 * 8);
    const f = readFileSync('public/lyra/body.bin');
    const raw = f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer;
    for (const bone of [false, true]) {
      const v = points(raw, bone);
      let lo = 9, hi = -9;
      for (let o = 0; o < v.byteLength; o += 8) { const y = (v.getInt16(o + 2, true) / 32000) * BODY_SCALE; lo = Math.min(lo, y); hi = Math.max(hi, y); }
      expect(hi - lo).toBeGreaterThan(1.9);
      expect(Math.max(hi, -lo)).toBeLessThan(1.2);
    }
  });
  it('packs a normal into a float without losing bits, and rotation keeps length', () => {
    for (const w of [packNormal(-1, -1), packNormal(1, 1), packNormal(0.3, -0.7)]) expect(Math.fround(w)).toBe(w);
    expect(Math.hypot(...turn(rotation(1.1, -0.4), 1, 2, 3))).toBeCloseTo(Math.hypot(1, 2, 3), 10);
  });
});

describe('page', () => {
  it('has Chinese for every translated string', () => {
    const keys = [...html.matchAll(/data-t="([^"]+)"/g)].map((m) => m[1]!);
    expect(keys.length).toBeGreaterThan(30);
    expect(keys.filter((k) => !zh[k])).toEqual([]);
  });
  it('credits the body model', () => {
    for (const s of ['Z-Anatomy', 'BodyParts3D', 'CC BY-SA 4.0']) { expect(html).toContain(s); expect(zh.foot).toContain(s); }
  });
});
