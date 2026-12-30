import * as THREE from 'three';
import { createParticleInstancedField, applyInstancedLiveUniforms } from './ParticleField';

export { Backdrop } from './Backdrop.js';
export { encodeWavMono } from './wavEncoder.js';

export type Signal = { level: number; brightness?: number } | AnalyserNode;
export interface GardenLayer {
  readonly mesh: THREE.InstancedMesh;
  update(seconds: number, camera: THREE.Camera, signal?: Signal): void;
  setShape(xyz: Float32Array | null, mix?: number): void;
  dispose(): void;
}
export interface Garden {
  render(seconds: number, signal?: Signal): void;
  setShape: GardenLayer['setShape'];
  dispose(): void;
}

function unit(value: number) {
  if (!Number.isFinite(value)) throw new TypeError('Expected a finite signal or blend');
  return Math.min(1, Math.max(0, value));
}

function checkCount(count: number) {
  if (!Number.isInteger(count) || count < 1000 || count > 200000)
    throw new RangeError('Expected 1000–200000 particles');
}

/** A scene layer. The caller owns the camera, audio graph, renderer and clock. */
export function createGardenLayer(count = 24000): GardenLayer {
  checkCount(count);
  const field = createParticleInstancedField(count, count);
  const { mesh, material } = field;
  const shape = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  mesh.geometry.setAttribute('gardenTarget', shape);
  material.defines = { GARDEN_TARGET: 1 };
  const blend = { value: 0 };
  material.uniforms.uTargetMix = blend;
  const eye = new THREE.Vector3();
  let wave = new Float32Array(0);
  let bins = new Uint8Array(0);
  let disposed = false;
  function active() {
    if (disposed) throw new Error('Voice Garden layer disposed');
  }
  return {
    mesh,
    setShape(xyz, mix = 1) {
      active();
      if (xyz === null) { blend.value = 0; return; }
      const weight = unit(mix);
      if (!(xyz instanceof Float32Array) || xyz.length !== 3 * count ||
          !xyz.every(Number.isFinite)) throw new RangeError('Expected one finite XYZ triple per particle');
      shape.set(xyz);
      shape.needsUpdate = true;
      blend.value = weight;
    },
    update(seconds, camera, signal = { level: 0 }) {
      active();
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > 1e9)
        throw new RangeError('Expected elapsed seconds');
      let level = 0, brightness = 0;
      if ('getFloatTimeDomainData' in signal) {
        if (wave.length !== signal.fftSize) {
          wave = new Float32Array(signal.fftSize);
          bins = new Uint8Array(signal.frequencyBinCount);
        }
        signal.getFloatTimeDomainData(wave);
        signal.getByteFrequencyData(bins);
        let sum = 0, energy = 0, moment = 0;
        for (const sample of wave) sum += sample * sample;
        for (const [i, value] of bins.entries()) {
          energy += value;
          moment += i * value;
        }
        level = unit(Math.sqrt(sum / wave.length) * 3);
        brightness = energy ? unit(moment / energy / bins.length) : 0;
      } else {
        level = unit(signal.level);
        brightness = unit(signal.brightness ?? 0);
      }
      camera.getWorldPosition(eye);
      mesh.worldToLocal(eye);
      applyInstancedLiveUniforms(material, {
        u_time: seconds, u_audioRMS: level, u_colorShift: 3 * brightness,
        u_density: 1 + level * 0.35, u_coherence: 0.9,
        u_spectralCentroid: 0, u_dominantFreq: 0, u_beat: 0,
      }, { dispersion: 0.7, particleSize: 1.4 + level, flowSpeed: 1 }, eye);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mesh.removeFromParent();
      field.dispose();
    },
  };
}

const mounted = new WeakSet<HTMLCanvasElement>();

/** Draw on a dedicated, CSS-sized canvas. No global event listeners or hidden animation loop. */
export function createGarden(canvas: HTMLCanvasElement, { count = 24000, pixelRatio = 1 } = {}): Garden {
  checkCount(count);
  if (!Number.isFinite(pixelRatio) || pixelRatio <= 0 || pixelRatio > 2)
    throw new RangeError('Expected 0 < pixelRatio <= 2');
  if (mounted.has(canvas)) throw new Error('Canvas already mounted');
  const context = canvas.getContext('webgl2', { alpha: true });
  if (!context || context.isContextLost()) throw new Error('WebGL2 unavailable');
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true });
  const camera = new THREE.PerspectiveCamera(52, 1, 0.5, 1000);
  const scene = new THREE.Scene();
  const layer = createGardenLayer(count);
  scene.add(layer.mesh);
  let disposed = false;
  mounted.add(canvas);
  return {
    setShape: layer.setShape,
    render(seconds, signal) {
      if (disposed) throw new Error('Voice Garden disposed');
      if (context.isContextLost()) throw new Error('WebGL2 context lost');
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const width = Math.max(1, Math.floor(w * pixelRatio));
      const height = Math.max(1, Math.floor(h * pixelRatio));
      if (canvas.width !== width || canvas.height !== height)
        renderer.setSize(width, height, false);
      camera.aspect = w / h;
      camera.position.set(0, 0.65, 1).normalize().multiplyScalar(125 / Math.max(0.25, Math.min(1, camera.aspect)));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      layer.update(seconds, camera, signal);
      renderer.render(scene, camera);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      layer.dispose();
      renderer.dispose();
      mounted.delete(canvas);
    },
  };
}
