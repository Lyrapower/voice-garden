import * as THREE from 'three';

/**
 * Variant of Backdrop (branch studies-sky): the nebula and the planet's limb come from two glsl-studies
 * volume studies (MIT) instead of the procedural wisps and blue rim. Everything else is the same as Backdrop.
 *
 * A night-sky backdrop behind the field: a starfield with a faint galactic band and dust, soft nebula colour in the
 * field's palette, and the limb of a planet at the bottom of the screen with a thin atmosphere. Everything is computed
 * once per size into a texture (no image files, nothing to license), then drawn each frame as a full-screen quad at
 * the far plane, panned a little as the camera orbits so the sky has some depth.
 */

const bakeVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const bakeFrag = /* glsl */ `
precision highp float;
precision highp int;
varying vec2 vUv;
uniform vec2 uSize;   // texture size in pixels
uniform float uAspect; // width / height of the baked texture

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p) { float n = h21(p); return vec2(n, h21(p + n)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
vec3 stars(vec2 p, float cells, float density, float seed) {
  vec2 g = p * cells;
  vec2 id = floor(g);
  vec3 col = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = id + vec2(x, y);
    float r = h21(c + seed);
    if (r > density) continue;
    vec2 pos = c + h22(c + seed * 1.7);
    float d = length(g - pos) * (uSize.y / cells);
    float b = pow(h21(c + seed * 3.1), 14.0) * 1.1 + 0.025;
    float temp = h21(c + seed * 5.3);
    vec3 tint = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.86, 0.7), smoothstep(0.55, 1.0, temp));
    col += tint * b * exp(-d * d / (0.35 + 1.2 * b));
  }
  return col;
}

// ---- adapted from gokayfem/glsl-studies (MIT, (c) 2026 Gokay Aydogan): volumes/lib/00_common.glsl,
// ---- volumes/examples/experiment_common.glsl, volumes/lib/38_nebula_pair.glsl, volumes/lib/40_night_limb_airglow.glsl
float sq(float x) { return x * x; }
float bell(float x, float width) { return exp(-sq(x / width)); }
float lattice(vec3 cell) {
  uvec3 c = uvec3(ivec3(cell));
  uint h = c.x * 1597334677u + c.y * 3812015801u + c.z * 2798796415u;
  h = (h ^ (h >> 16u)) * 2246822519u;
  return float((h ^ (h >> 13u)) >> 8u) / 16777216.;
}
float grain(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  vec4 a = vec4(lattice(i), lattice(i + vec3(0, 1, 0)), lattice(i + vec3(0, 0, 1)), lattice(i + vec3(0, 1, 1)));
  i.x += 1.;
  vec4 b = vec4(lattice(i), lattice(i + vec3(0, 1, 0)), lattice(i + vec3(0, 0, 1)), lattice(i + vec3(0, 1, 1)));
  vec4 v = mix(a, b, f.x);
  return mix(mix(v.x, v.y, f.y), mix(v.z, v.w, f.y), f.z);
}
float billow(vec3 p) { return .56 * grain(p) + .29 * grain(p * 2.07 + 3.1) + .15 * grain(p * 4.19 - 2.8); }
vec3 segmentWeight(vec3 sigma, float ds) {
  vec3 x = sigma * ds;
  vec3 exact = (1. - exp(-x)) / max(sigma, vec3(1.e-20));
  return mix(exact, ds * (1. - .5 * x + x * x / 6.), lessThan(x, vec3(.002)));
}
float dustDensity(vec3 p) {
  vec3 q = p - vec3(-.42, -.05, 0.);
  float lane = bell(q.y + .14 * sin(5. * q.x + 2. * q.z), .095);
  return (.20 + 2. * sq(billow(4.6 * p)) + .85 * lane) * exp(-3.4 * dot(q, q));
}
// Nebula pair (study 38): a dusty reflection nebula lit by a star, beside the star's emitting shell.
// Returns radiance in .rgb and the mean transmittance of the dust in .a (it dims the stars behind it).
vec4 nebulaPair(vec2 uv) {
  const int steps = 48;
  const int lightSteps = 5;
  vec3 star = vec3(.28, .12, .04), L = vec3(0.), T = vec3(1.);
  float dz = 2. / float(steps);
  for (int j = 0; j < steps; j++) {
    vec3 p = vec3(uv, 1. - dz * (float(j) + .5));
    float clump = .2 + 2. * sq(billow(4.6 * p));
    float dust = dustDensity(p);
    float r = length(p - star);
    float ion = clump * bell(r - .51, .16);
    vec3 k = dust * vec3(.85, 1.25, 1.9);
    float column = 0.;
    for (int m = 0; m < lightSteps; m++) column += dustDensity(mix(p, star, (float(m) + .5) / float(lightSteps)));
    vec3 direct = exp(-vec3(.85, 1.25, 1.9) * column * r / float(lightSteps));
    vec3 reflected = direct * dust * vec3(.12, .43, 1.35) / (.13 + r * r);
    vec3 emitted = ion * vec3(2.2, .13, .30);
    L += T * segmentWeight(k, dz) * (reflected + emitted);
    T *= exp(-k * dz);
  }
  L += T * vec3(6., 5., 4.) * bell(length(uv - star.xy), .012);
  return vec4(L, dot(T, vec3(1. / 3.)));
}
// Night limb airglow (study 40), seen from far away: line-of-sight emission through two thin shells above
// the planet, the green oxygen line lower and the red line higher, with a gravity-wave ripple along the limb.
// b = projected distance from the planet centre, R = planet radius, ang = position angle along the limb.
vec3 airglow(float b, float R, float ang) {
  const int steps = 40;
  // heights compressed from the study's close-up so the layers hug the limb at this distance
  float hG = .010, wG = .0035, hR = .022, wR = .007;
  float top = R + hR + 3. * wR;
  if (b >= top) return vec3(0.);
  float sMax = sqrt(top * top - b * b);
  float sMin = b < R ? sqrt(R * R - b * b) : -sMax;  // over the disk only the near side is visible
  float ds = (sMax - sMin) / float(steps);
  float wave = .76 + .24 * sin(12. * ang);
  vec3 L = vec3(0.);
  for (int j = 0; j < steps; j++) {
    float s = sMin + (float(j) + .5) * ds;
    float h = sqrt(b * b + s * s) - R;
    float shift = .0012 * sin(8. * ang + 4. * s / R);
    L += ds * (vec3(.11, 1.7, .46) * bell(h - hG - shift, wG) + vec3(.93, .11, .08) * bell(h - hR - .5 * shift, wR));
  }
  return L * wave;
}

void main() {
  vec2 p = vec2(vUv.x * uAspect, vUv.y);

  vec3 col = mix(vec3(0.025, 0.030, 0.070), vec3(0.040, 0.050, 0.110), smoothstep(1.0, 0.0, vUv.y));
  float band = exp(-pow((p.y - 0.62 + (p.x - 0.5 * uAspect) * 0.28) * 3.2, 2.0));
  float dust = smoothstep(0.42, 0.75, fbm(p * 7.0 + 3.0));
  float glow = fbm(p * 2.5) * band;
  col += vec3(0.110, 0.120, 0.180) * glow * (1.0 - 0.75 * dust);
  float bandBoost = 1.0 + 2.5 * band * (1.0 - dust);
  vec3 starfield = stars(p, 160.0, 0.10 * bandBoost, 1.0) * 0.8 + stars(p, 60.0, 0.10, 7.0) * 1.1 + stars(p, 18.0, 0.12, 13.0) * 1.4;

  // nebula pair in the upper left, in place of the procedural wisps; its dust dims the stars behind it
  vec2 nc = vec2(0.20 * uAspect, 0.76);
  float nScale = 0.19;
  vec2 nuv = (p - nc) / nScale;
  vec3 neb = vec3(0.);
  float nT = 1.;
  if (dot(nuv, nuv) < 1.6) {
    vec4 n = nebulaPair(nuv);
    float fade = 1. - smoothstep(.9, 1.26, length(nuv));
    neb = n.rgb * fade;
    nT = mix(1., n.a, fade);
  }
  neb = neb / (1. + neb);   // the study's exposure curve, before it joins the display-encoded sky
  col = col * mix(1., nT, .6) + starfield * nT + pow(neb, vec3(1. / 2.2)) * .5;

  // the planet below, as before, with airglow at its limb in place of the old blue rim
  vec2 c = vec2(0.62 * uAspect, -2.42);
  float R = 2.55;
  float d = length(p - c);
  vec2 nrm = (p - c) / max(d, 1e-4);
  if (d < R) {
    float z = sqrt(max(0.0, 1.0 - (d / R) * (d / R)));
    vec3 n3 = normalize(vec3(nrm * (d / R), z));
    vec3 sun = normalize(vec3(0.85, 0.45, -0.85));
    float lit = smoothstep(0.0, 0.35, dot(n3, sun));
    float clouds = fbm(p * 9.0 + vec2(0.0, 3.0));
    vec3 surf = mix(vec3(0.010, 0.014, 0.030), vec3(0.040, 0.055, 0.100), clouds);
    surf += vec3(0.22, 0.30, 0.45) * lit * (0.5 + 0.5 * clouds);
    col = surf;
  }
  float ang = atan(nrm.x, nrm.y);
  vec3 ag = airglow(d, R, ang) * (d < R ? 0.3 : 4.0);
  col += pow(ag / (1. + ag), vec3(1. / 2.2)) * 0.55;
  // the old thin blue rim and glow stay on the sunlit side, under the airglow
  float edge = d - R;
  float side = smoothstep(-0.6, 0.9, nrm.x);
  vec3 atm = mix(vec3(0.10, 0.20, 0.55), vec3(0.35, 0.65, 1.0), side);
  col += atm * exp(-abs(edge) * 160.0) * (0.10 + 0.45 * side);
  col += atm * exp(-max(edge, 0.0) * 14.0) * 0.16 * step(0.0, edge);

  gl_FragColor = vec4(col, 1.0);
}
`;

const showVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.99999, 1.0); }
`;

const showFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform float uPan;   // 0..1 across the extra width
uniform float uSpan;  // visible fraction of the baked width
void main() {
  vec2 uv = vec2(uPan * (1.0 - uSpan) + vUv.x * uSpan, vUv.y);
  // the bake is authored as on-screen (sRGB) colour; the composer works in linear light and encodes at the end
  gl_FragColor = vec4(pow(texture2D(uTex, uv).rgb, vec3(2.2)), 1.0);
}
`;

/** Extra width baked on each side, so the sky can pan as the camera orbits. */
const OVERSCAN = 1.35;

export class BackdropStudies {
  readonly mesh: THREE.Mesh;
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly show: THREE.ShaderMaterial;

  constructor() {
    this.show = new THREE.ShaderMaterial({
      vertexShader: showVert,
      fragmentShader: showFrag,
      uniforms: { uTex: { value: null }, uPan: { value: 0.5 }, uSpan: { value: 1 / OVERSCAN } },
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.show);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }

  /** Bake the sky for a viewport of w x h CSS pixels. Cheap enough to redo on resize. */
  bake(renderer: THREE.WebGLRenderer, w: number, h: number): void {
    const scale = Math.min(1.5, renderer.getPixelRatio());
    const H = Math.max(256, Math.min(1600, Math.round(h * scale)));
    const W = Math.max(256, Math.min(4096, Math.round(w * scale * OVERSCAN)));
    this.target?.dispose();
    this.target = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false });
    const mat = new THREE.ShaderMaterial({
      vertexShader: bakeVert,
      fragmentShader: bakeFrag,
      uniforms: { uSize: { value: new THREE.Vector2(W, H) }, uAspect: { value: W / H } },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    const scene = new THREE.Scene();
    scene.add(quad);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prev);
    mat.dispose();
    quad.geometry.dispose();
    this.show.uniforms.uTex!.value = this.target.texture;
  }

  /** Pan slowly with the camera's orbit angle (radians): four orbits sweep the sky across and back. Slow enough that
   * the trail pass does not smear the stars into dashes. */
  setOrbit(angle: number): void {
    this.show.uniforms.uPan!.value = 0.5 + 0.5 * Math.sin(angle * 0.25);
  }
}
