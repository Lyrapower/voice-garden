import { F, FORMS, N, ROWS, W, type FormData } from './forms';

const VERT = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uPos, uCol;
uniform ivec4 uForm;          // a, a alternate, b, b alternate
uniform vec2 uAlt;            // how far each side is into its alternate
uniform float uMix, uTime, uLevel, uBass, uLayers, uPx, uAspect, uDrift, uScale, uHover;
uniform mat3 uRa, uRb;
uniform vec2 uOff, uPointer;
uniform vec4 uMark;           // xyz in body space, w = age in seconds, < 0 when there is none
out vec4 vCol;
ivec2 cell(int f){ return ivec2(gl_VertexID % ${W}, f * ${ROWS} + gl_VertexID / ${W}); }
vec3 unoct(float w){
  vec2 e = vec2(floor(w / 2048.), mod(w, 2048.)) / 2047. * 2. - 1.;
  vec3 n = vec3(e, 1. - abs(e.x) - abs(e.y));
  if(n.z < 0.) n.xy = (1. - abs(n.yx)) * vec2(n.x >= 0. ? 1. : -1., n.y >= 0. ? 1. : -1.);
  return normalize(n);
}
float h(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
void form(int f, mat3 R, float k, out vec3 p, out vec3 c, out float b, out float s){
  vec4 q = texelFetch(uPos, cell(f), 0); vec4 t = texelFetch(uCol, cell(f), 0);
  p = q.xyz; c = t.rgb; b = t.a; s = 1.;
  if(f == ${F.ring}){
    float a = atan(p.y, p.x), l = length(p.xy);
    float far = smoothstep(.1, .3, l); p.xy *= 1. + far * (.018 * sin(a * 5. + uTime * .7) + .02 * sin(l * 9. - uTime * .9));
    p.z += far * .05 * sin(a * 3. - uTime * .5);
    b *= .8 + .3 * sin(a * 2. + uTime * .6);
  } else if(f == ${F.galaxy}){
    float a = uTime * .22 / (.35 + q.w), ca = cos(a * .35 + uTime * .05), sa = sin(a * .35 + uTime * .05);
    ca = cos(uTime * .09); sa = sin(uTime * .09);
    p.xz = mat2(ca, sa, -sa, ca) * p.xz;
    p.y += sin(q.w * 9. - uTime * 3.) * (.012 + .3 * uBass) * smoothstep(.05, .5, q.w);
    p.xz *= 1. + .16 * uBass;
    b *= .84 + .75 * uLevel;
  } else if(f == ${F.skin} || f == ${F.bone}){
    vec3 n = R * unoct(q.w); float rim = 1. - abs(n.z);
    float up = .5 + .5 * n.y;
    b *= smoothstep(-.12, .1, n.z) * (.14 + 1.55 * rim * rim + .28 * up);
    if(f == ${F.bone}) b *= .8;
    float scan = smoothstep(.05, 0., abs(p.y - (mod(uTime * .28, 3.4) - 1.7)));
    b += b * scan * 1.4;
    if(uMark.w >= 0.){
      float d = distance(p, uMark.xyz), wave = uMark.w * .34;
      float glow = smoothstep(.085, .0, d) * (1.3 + .5 * sin(uTime * 3.));
      float pulse = smoothstep(.03, 0., abs(d - wave)) * max(0., 1. - uMark.w * .8);
      c = mix(c, vec3(1., .62, .42), clamp(glow + pulse, 0., 1.)); b += (glow * .9 + pulse * .8) * smoothstep(-.1, .2, n.z); s += glow * .7;
    }
  } else if(f == ${F.edited}){
    b *= 1. + q.w * .25 * sin(uTime * 4.);
  } else if(f == ${F.lattice}){
    float on = smoothstep(q.w, q.w + 1., uLayers); b *= on; p.y -= (1. - on) * .35 + (5. - uLayers) * .172;
  } else if(f == ${F.lyra}){
    b *= .75 + .4 * sin(uTime * (1. + h(float(gl_VertexID)) * 2.) + h(float(gl_VertexID) + 3.) * 6.28);
  }
  p = R * p;
}
void main(){
  float id = float(gl_VertexID), r = h(id + .5);
  vec3 p, c, p2, c2; float b, b2, s, s2;
  form(uForm.x, uRa, 0., p, c, b, s);
  if(uAlt.x > 0.){ form(uForm.y, uRa, 0., p2, c2, b2, s2); float k = smoothstep(r * .5, r * .5 + .5, uAlt.x); p = mix(p, p2, k); c = mix(c, c2, k); b = mix(b, b2, k); s = mix(s, s2, k); }
  if(uMix > 0.){
    vec3 q, d; float e, g; form(uForm.z, uRb, 0., q, d, e, g);
    if(uAlt.y > 0.){ form(uForm.w, uRb, 0., p2, c2, b2, s2); q = mix(q, p2, uAlt.y); d = mix(d, c2, uAlt.y); e = mix(e, b2, uAlt.y); }
    float k = smoothstep(r * .45, r * .45 + .55, uMix), arc = sin(k * 3.14159);
    vec3 f = mix(p, q, k);
    vec3 sw = vec3(sin(f.y * 4. + uTime * .5 + r * 5.), cos(f.z * 4. + uTime * .4 + r * 4.), sin(f.x * 4. + r * 6.));
    float a = arc * .8; f.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * f.xz;
    p = f + sw * arc * .26 * uDrift; c = mix(c, d, k); b = mix(b, e, k) * (1. - .35 * arc); s = mix(s, g, k);
  }
  p *= uScale;
  float w = 3.6 - p.z;
  vec2 xy = p.xy * 3.6 / w;
  vec2 dp = xy + uOff * vec2(uAspect, 1.) - uPointer; float near = exp(-dot(dp, dp) * 26.) * uHover;
  xy += normalize(dp + 1e-4) * near * .085; b *= 1. + near * .9;
  gl_Position = vec4(xy.x / uAspect + uOff.x, xy.y + uOff.y, 0., 1.);
  gl_PointSize = clamp(uPx * s * (.75 + .5 * r) * 3.6 / w * (.8 + b * .5), 1., 26.);
  vCol = vec4(c, b);
}`;

const FRAG = `#version 300 es
precision mediump float; in vec4 vCol; out vec4 o; uniform float uGain;
void main(){ vec2 d = gl_PointCoord * 2. - 1.; float r = dot(d, d); if(r > 1.) discard;
  float a = exp(-r * 3.2) * vCol.a * uGain; o = vec4(vCol.rgb * a, a); }`;

export type Mat3 = [number, number, number, number, number, number, number, number, number];

/** Rotation: yaw about y, then pitch about x (column-major). */
export function rotation(yaw: number, pitch: number): Mat3 {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy];
}

export function turn(m: Mat3, x: number, y: number, z: number): [number, number, number] {
  return [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];
}

export interface Frame {
  form: [number, number, number, number];
  alt: [number, number];
  mix: number; time: number; level: number; bass: number; layers: number;
  drift: number; scale: number; hover: number;
  ra: Mat3; rb: Mat3;
  off: [number, number]; pointer: [number, number];
  mark: [number, number, number, number];
  count: number;
}

export class Field {
  private gl: WebGL2RenderingContext;
  private u: Record<string, WebGLUniformLocation | null> = {};
  aspect = 1;
  private px = 2;

  constructor(private canvas: HTMLCanvasElement, data: FormData) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    if (gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 2) throw new Error('No vertex textures');
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    gl.useProgram(p);
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i)!.name;
      this.u[name] = gl.getUniformLocation(p, name);
    }
    gl.bindVertexArray(gl.createVertexArray());
    const tex = (unit: number, internal: number, type: number, d: ArrayBufferView) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, W, ROWS * FORMS, 0, gl.RGBA, type, d);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    };
    tex(0, gl.RGBA32F, gl.FLOAT, data.pos);
    tex(1, gl.RGBA8, gl.UNSIGNED_BYTE, data.col);
    gl.uniform1i(this.u.uPos!, 0);
    gl.uniform1i(this.u.uCol!, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.clearColor(0, 0, 0, 0);
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1;
    const d = Math.min(devicePixelRatio || 1, w > 1600 ? 1.5 : 2);
    this.canvas.width = Math.round(w * d);
    this.canvas.height = Math.round(h * d);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.aspect = w / h;
    this.px = Math.max(1.9, Math.min(w, h) / 330) * d;
  }

  draw(f: Frame) {
    const { gl, u } = this;
    gl.uniform4iv(u.uForm!, f.form);
    gl.uniform2fv(u.uAlt!, f.alt);
    gl.uniform1f(u.uMix!, f.mix);
    gl.uniform1f(u.uTime!, f.time);
    gl.uniform1f(u.uLevel!, f.level);
    gl.uniform1f(u.uBass!, f.bass);
    gl.uniform1f(u.uLayers!, f.layers);
    gl.uniform1f(u.uPx!, this.px);
    gl.uniform1f(u.uAspect!, this.aspect);
    gl.uniform1f(u.uDrift!, f.drift);
    gl.uniform1f(u.uScale!, f.scale);
    gl.uniform1f(u.uHover!, f.hover);
    gl.uniformMatrix3fv(u.uRa!, false, f.ra);
    gl.uniformMatrix3fv(u.uRb!, false, f.rb);
    gl.uniform2fv(u.uOff!, f.off);
    gl.uniform2fv(u.uPointer!, f.pointer);
    gl.uniform4fv(u.uMark!, f.mark);
    gl.uniform1f(u.uGain!, f.count < N ? 1.25 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, f.count);
  }
}
