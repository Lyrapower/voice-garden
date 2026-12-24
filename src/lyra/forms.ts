// Every formation is the same N particles in a different place.
// Index order is random, so drawing the first n gives an even, thinner version.
export const N = 60000;
export const W = 256;
export const ROWS = Math.ceil(N / W);

/** Row in the data texture for each formation. */
export const F = { ring: 0, galaxy: 1, skin: 2, bone: 3, page: 4, edited: 5, lattice: 6, lyra: 7 } as const;
export const FORMS = 8;

export type RGB = [number, number, number];
export const CHAMPAGNE: RGB = [238, 205, 160];
export const LAVENDER: RGB = [172, 164, 245];
const TEAL: RGB = [96, 205, 208];
const ROSE: RGB = [236, 122, 130];
const ALERT: RGB = [255, 84, 92];
const PEARL: RGB = [236, 232, 246];

export interface FormData {
  /** xyz position, w = layer for the lattice or a packed normal for the body. */
  pos: Float32Array;
  /** rgb colour, a = brightness. */
  col: Uint8Array;
}

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mix = (a: RGB, b: RGB, t: number): RGB => {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};

const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Sites of a tetrahedral stack: layer l holds l(l+1)/2 sites, so 5 layers hold 35. */
export function latticeSites(layers: number): { x: number; y: number; z: number; layer: number }[] {
  const out = [];
  const a = 0.42;
  for (let i = 0; i < layers; i++)
    for (let j = 0; j <= i; j++)
      for (let k = 0; k <= i - j; k++)
        out.push({
          x: a * (k + j / 2 - i / 2),
          y: 0.86 - i * a * Math.sqrt(2 / 3),
          z: a * (Math.sqrt(3) / 2) * (j - i / 3),
          layer: i,
        });
  return out;
}

export function latticeBonds(sites: ReturnType<typeof latticeSites>): [number, number][] {
  const out: [number, number][] = [];
  for (let a = 0; a < sites.length; a++)
    for (let b = a + 1; b < sites.length; b++) {
      const p = sites[a]!, q = sites[b]!;
      if (Math.abs(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) - 0.42) < 1e-6) out.push([a, b]);
    }
  return out;
}

/** The brightest stars of Lyra: right ascension and declination in degrees (J2000), magnitude. */
export const LYRA_STARS = [
  { name: 'Vega', ra: 279.235, dec: 38.784, mag: 0.03 },
  { name: 'Epsilon', ra: 281.085, dec: 39.67, mag: 3.9 },
  { name: 'Zeta', ra: 281.193, dec: 37.605, mag: 4.3 },
  { name: 'Delta', ra: 283.626, dec: 36.899, mag: 4.3 },
  { name: 'Sheliak', ra: 282.52, dec: 33.363, mag: 3.5 },
  { name: 'Sulafat', ra: 284.736, dec: 32.69, mag: 3.25 },
];
export const LYRA_LINES: [number, number][] = [[0, 1], [0, 2], [1, 2], [2, 3], [3, 5], [5, 4], [4, 2]];
const M57 = { ra: 283.396, dec: 33.029 };

/** Sky seen from the ground: east is to the left. */
export function skyXY(ra: number, dec: number): [number, number] {
  return [(-(ra - 282) * Math.cos((dec * Math.PI) / 180)) / 3.7, (dec - 36.15) / 3.7];
}

type Put = (i: number, x: number, y: number, z: number, w: number, c: RGB, b: number) => void;

function ring(put: Put) {
  const r = rng(57);
  // Radial filaments, fixed for the whole ring, so gas gathers into strands instead of even noise.
  const strands = Array.from({ length: 150 }, () => ({ a: r() * Math.PI * 2, r0: 0.6 + r() * 0.2, len: 0.12 + r() ** 2 * 0.5, bend: (r() - 0.5) * 0.7, w: 0.006 + r() * 0.012 }));
  for (let i = 0; i < N; i++) {
    const k = r();
    let a = r() * Math.PI * 2;
    if (k < 0.06) {
      put(i, (r() - 0.5) * 6, (r() - 0.5) * 3.6, -r() * 1.6, 0, mix(PEARL, LAVENDER, r()), 0.22 + r() ** 6);
      continue;
    }
    if (k < 0.063) {
      // The white dwarf that lit it.
      put(i, gauss(r) * 0.009, gauss(r) * 0.009, 0, 0, PEARL, 0.34);
      continue;
    }
    let rad: number, b: number;
    if (k < 0.27) {
      rad = 0.2 + r() ** 0.6 * 0.5;
      a += Math.sin(rad * 14 + a * 2) * 0.12;
      b = 0.14 + 0.46 * ((rad - 0.2) / 0.5) ** 2;
    } else if (k < 0.62) {
      const knot = 0.5 + 0.5 * Math.sin(a * 7 + 1.3) * Math.sin(a * 3 - 0.7);
      rad = 0.79 + gauss(r) * (0.035 + 0.045 * knot);
      b = 0.46 + 0.5 * knot * r();
    } else if (k < 0.9) {
      const s = strands[Math.floor(r() * strands.length)]!, u = r();
      rad = s.r0 + s.len * u;
      a = s.a + s.bend * u * u + gauss(r) * s.w * (1 + u * 2);
      b = 0.95 * (1 - u * 0.72);
    } else {
      rad = 0.98 + Math.abs(gauss(r)) * 0.24;
      b = 0.2;
    }
    const c = rad < 0.74 ? mix(TEAL, CHAMPAGNE, (rad - 0.6) / 0.16) : rad < 0.98 ? mix(CHAMPAGNE, ROSE, (rad - 0.79) / 0.17) : mix(ROSE, LAVENDER, (rad - 0.98) / 0.24);
    put(i, Math.cos(a) * rad * 1.2, Math.sin(a) * rad * 0.94, gauss(r) * (0.1 + 0.16 * Math.max(0, 1 - rad)), 0, c, b);
  }
}

function galaxy(put: Put) {
  const r = rng(3);
  for (let i = 0; i < N; i++) {
    const core = r() < 0.16;
    const d = core ? 0.02 + Math.abs(gauss(r)) * 0.13 : 0.1 + Math.min(1.7, -Math.log(1 - r() * 0.985) * 0.42 + r() * 0.35);
    const arm = Math.floor(r() * 3) * ((Math.PI * 2) / 3);
    const loose = r() < 0.2 ? 1.1 : 0.17 + d * 0.12;
    const a = arm - Math.log(d + 0.09) * 1.9 + gauss(r) * loose;
    const c = d < 0.3 ? mix(PEARL, CHAMPAGNE, d / 0.3) : d < 0.8 ? mix(CHAMPAGNE, LAVENDER, (d - 0.3) / 0.45) : mix(LAVENDER, TEAL, (d - 0.8) / 0.45);
    put(i, Math.cos(a) * d, gauss(r) * (core ? 0.05 * Math.exp(-d * 4) : 0.022), Math.sin(a) * d, d, c, core ? 0.3 : (0.34 + r() ** 8) * Math.min(1, 1.9 - d));
  }
}

/** Unit normal to one float: two 11-bit octahedral coordinates. */
export function packNormal(ox: number, oy: number): number {
  return Math.round((ox * 0.5 + 0.5) * 2047) * 2048 + Math.round((oy * 0.5 + 0.5) * 2047);
}

export const BODY_SCALE = 1.24;
/** body.bin holds the skin points, then the bone points: int16 xyz and an int8 normal, 8 bytes each. */
const SKIN = 24000;
export const points = (raw: ArrayBuffer, bone: boolean) => (bone ? new DataView(raw, SKIN * 8) : new DataView(raw, 0, SKIN * 8));

function body(put: Put, raw: ArrayBuffer | null, bone: boolean) {
  const v = raw ? points(raw, bone) : null;
  const count = v ? v.byteLength / 8 : 0;
  const r = rng(bone ? 12 : 11);
  for (let i = 0; i < N; i++) {
    if (!v) {
      put(i, 0, (r() - 0.5) * 2, 0, 0, LAVENDER, 0);
      continue;
    }
    const o = (i % count) * 8;
    const j = i < count ? 0 : bone ? 0.005 : 0.011;
    const x = v.getInt16(o, true) / 32000 + (r() - 0.5) * j;
    const y = v.getInt16(o + 2, true) / 32000 + (r() - 0.5) * j;
    const z = v.getInt16(o + 4, true) / 32000 + (r() - 0.5) * j;
    const c = bone ? mix(PEARL, CHAMPAGNE, 0.35) : mix(TEAL, LAVENDER, 0.35 + y * 0.7);
    put(i, x * BODY_SCALE, y * BODY_SCALE, z * BODY_SCALE, packNormal(v.getInt8(o + 6) / 127, v.getInt8(o + 7) / 127), c, bone ? 0.36 : 0.42);
  }
}

export const INVOICE = ['Invoice 0417', 'Deliver by 12 January', 'Total due 1,280.00'];
export const TAMPERED = ['Invoice 0417', 'Deliver by 12 January', 'Total due 7,280.00'];

interface Ink { pts: [number, number][]; box: [number, number, number, number] | null }

/** Draw the document on a hidden canvas and collect the inked pixels. */
function ink(lines: string[], family: string): Ink {
  const c = document.createElement('canvas');
  c.width = 900;
  c.height = 620;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return { pts: [], box: null };
  g.fillStyle = '#fff';
  g.textBaseline = 'alphabetic';
  const ys = [165, 300, 490];
  const px = [92, 58, 78];
  let box: Ink['box'] = null;
  lines.forEach((t, i) => {
    g.font = `${px[i]}px ${family}`;
    g.fillText(t, 78, ys[i]!);
    if (i === 2) {
      const x = 78 + g.measureText('Total due ').width;
      box = [x - 4, 400, x + g.measureText('7').width + 1, 520];
    }
  });
  const d = g.getImageData(0, 0, 900, 620).data;
  const pts: [number, number][] = [];
  for (let y = 0; y < 620; y++) for (let x = 0; x < 900; x++) if (d[(y * 900 + x) * 4 + 3]! > 110) pts.push([x, y]);
  return { pts, box };
}

function page(putA: Put, putB: Put, family: string) {
  const r = rng(41);
  const a = ink(INVOICE, family), b = ink(TAMPERED, family);
  const inBox = (p: [number, number]) => !!a.box && p[0] >= a.box[0] && p[0] <= a.box[2] && p[1] >= a.box[1] && p[1] <= a.box[3];
  const digit = b.pts.filter(inBox);
  const S = 1 / 390;
  const at = (p: [number, number]): [number, number] => [(p[0] - 450 + r() - 0.5) * S, (310 - p[1] + r() - 0.5) * S];
  for (let i = 0; i < N; i++) {
    const k = r();
    if (k < 0.8 && a.pts.length) {
      const p = a.pts[Math.floor(r() * a.pts.length)]!;
      const [x, y] = at(p), z = gauss(r) * 0.008;
      putA(i, x, y, z, 0, CHAMPAGNE, 0.34);
      if (inBox(p) && digit.length) {
        const [u, v] = at(digit[Math.floor(r() * digit.length)]!);
        putB(i, u, v, 0.05 + z, 1, ALERT, 0.34);
      } else putB(i, x, y, z, 0, CHAMPAGNE, 0.28);
    } else {
      // Sheet: edges first, then a very thin fill.
      const edge = k < 0.93, s = Math.floor(r() * 4), t = r() * 2 - 1;
      const x = edge ? (s < 2 ? t : s === 2 ? -1 : 1) * 1.17 : t * 1.17;
      const y = edge ? (s < 2 ? (s ? -1 : 1) : t) * 0.8 : (r() * 2 - 1) * 0.8;
      const n = gauss(r) * 0.004;
      putA(i, x + n, y + n, -0.03, 0, LAVENDER, edge ? 0.45 : 0.12);
      putB(i, x + n, y + n, -0.03, 0, LAVENDER, edge ? 0.45 : 0.12);
    }
  }
}

function lattice(put: Put) {
  const r = rng(35);
  const sites = latticeSites(5), bonds = latticeBonds(sites);
  const tone = (l: number) => mix(CHAMPAGNE, LAVENDER, l / 4);
  for (let i = 0; i < N; i++) {
    if (r() < 0.62) {
      const s = sites[i % 35]!;
      const u = r() * 2 - 1, a = r() * Math.PI * 2, q = Math.sqrt(1 - u * u), R = 0.074 * (r() < 0.7 ? 1 : Math.cbrt(r()));
      const n = [Math.cos(a) * q, u, Math.sin(a) * q] as const;
      put(i, s.x + n[0] * R, s.y + n[1] * R, s.z + n[2] * R, s.layer, mix(tone(s.layer), PEARL, Math.max(0, n[1]) * 0.7), 0.3 + 0.4 * Math.max(0, n[1]));
    } else {
      const [p, q] = bonds[Math.floor(r() * bonds.length)]!;
      const A = sites[p]!, B = sites[q]!, t = 0.17 + r() * 0.66, j = 0.0035;
      put(i, A.x + (B.x - A.x) * t + gauss(r) * j, A.y + (B.y - A.y) * t + gauss(r) * j, A.z + (B.z - A.z) * t + gauss(r) * j, Math.max(A.layer, B.layer), LAVENDER, 0.3);
    }
  }
}

function constellation(put: Put) {
  const r = rng(88);
  const P = LYRA_STARS.map((s) => skyXY(s.ra, s.dec));
  const [mx, my] = skyXY(M57.ra, M57.dec);
  for (let i = 0; i < N; i++) {
    const k = r();
    if (k < 0.3) {
      const w = r() * 2.9;
      const s = w < 1.4 ? 0 : 1 + Math.floor(((w - 1.4) / 1.5) * 5);
      const [x, y] = P[Math.min(5, s)]!, big = s === 0 ? 0.05 : 0.026;
      // Four-point flare on Vega.
      if (s === 0 && r() < 0.3) {
        const t = gauss(r) * 0.13, v = r() < 0.5;
        put(i, x + (v ? t : gauss(r) * 0.004), y + (v ? gauss(r) * 0.004 : t), 0, 0, PEARL, 0.5);
      } else put(i, x + gauss(r) * big, y + gauss(r) * big, gauss(r) * big, 0, s === 0 ? mix(PEARL, LAVENDER, 0.4) : s === 5 || s === 4 ? PEARL : CHAMPAGNE, 0.34);
    } else if (k < 0.44) {
      const [a, b] = LYRA_LINES[Math.floor(r() * LYRA_LINES.length)]!, t = r();
      put(i, P[a]![0] + (P[b]![0] - P[a]![0]) * t, P[a]![1] + (P[b]![1] - P[a]![1]) * t, 0, 0, LAVENDER, 0.2);
    } else if (k < 0.47) {
      const a = r() * 6.283, R = 0.034 + gauss(r) * 0.004;
      put(i, mx + Math.cos(a) * R * 1.18, my + Math.sin(a) * R * 0.92, 0, 0, ROSE, 0.45);
    } else {
      // Milky Way haze across the field.
      const u = (r() - 0.5) * 6.4, h = gauss(r) * 0.62;
      put(i, u * 0.86 - h * 0.5, u * -0.5 + h * 0.86 + 0.1, -0.5 - r() * 1.4, 0, mix(LAVENDER, TEAL, r()), 0.06 + 0.6 * r() ** 22);
    }
  }
}

export function build(raw: ArrayBuffer | null, family: string): FormData {
  const pos = new Float32Array(W * ROWS * FORMS * 4);
  const col = new Uint8Array(W * ROWS * FORMS * 4);
  const put = (form: number): Put => (i, x, y, z, w, c, b) => {
    const o = (form * W * ROWS + i) * 4;
    pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; pos[o + 3] = w;
    col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2]; col[o + 3] = Math.max(0, Math.min(255, b * 255));
  };
  ring(put(F.ring));
  galaxy(put(F.galaxy));
  body(put(F.skin), raw, false);
  body(put(F.bone), raw, true);
  page(put(F.page), put(F.edited), family);
  lattice(put(F.lattice));
  constellation(put(F.lyra));
  return { pos, col };
}
