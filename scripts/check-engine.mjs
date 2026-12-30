// Exercise the shipped tarball in a clean host, outside the source tree.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { preview } from 'vite';

const host = mkdtempSync(join(tmpdir(), 'field-notes-'));
const archive = resolve('dist/voice-garden-0.1.0.tgz');
let browser, server;
function npm(...args) {
  execFileSync('npm', args, { cwd: host, stdio: 'inherit', timeout: 120000 });
}
try {
  cpSync('examples/field-notes', host, { recursive: true, filter: path => !/\/(node_modules|dist|package-lock.json)$/.test(path) });
  const manifest = join(host, 'package.json');
  const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
  if (process.env.CI || !process.env.GARDEN_LIVE) {
    pkg.dependencies['voice-garden'] = 'file:' + archive;
    writeFileSync(manifest, JSON.stringify(pkg));
  }
  npm('install', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline');
  const installed = join(host, 'node_modules/voice-garden');
  assert(!readFileSync(join(installed, 'index.js'), 'utf8').match(/getUserMedia|indexedDB|WebSocket|fetch\(|localStorage|requestAnimationFrame/));
  npm('run', 'build');
  writeFileSync(join(host, 'types.ts'), `import { createGarden, createGardenLayer, Backdrop } from 'voice-garden';
declare const canvas: HTMLCanvasElement, tap: AnalyserNode;
const garden = createGarden(canvas);
garden.render(1, tap);
garden.render(2, { level: 0.5 });
// @ts-expect-error arbitrary signal objects must fail type checking
garden.render(2, { volume: 0.5 });
createGardenLayer().dispose();
new Backdrop().dispose();
`);
  execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '--strict', '--noEmit',
    '--moduleResolution', 'bundler', '--module', 'esnext', '--target', 'es2022',
    join(host, 'types.ts')], { stdio: 'inherit' });
  cpSync(join(host, 'dist'), 'dist/field-notes', { recursive: true });
  // A second page tests the plain ES module with no bundler or framework.
  for (const [src, dest] of [['voice-garden/index.js', 'garden.js'], ['three/build/three.module.js', 'three.js']])
    cpSync(join(host, 'node_modules', src), join(host, 'dist', dest));
  writeFileSync(join(host, 'dist/probe.html'), '<script type="importmap">{"imports":{"three":"./three.js"}}</script>');
  server = await preview({ root: host, configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 740 }, permissions: [] });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && /shader|WebGL/i.test(m.text())) errors.push(m.text()); });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(base) || url.startsWith('blob:')) return route.continue();
    errors.push(url);
    return route.abort();
  });
  await page.goto(base + 'probe.html');
  const results = await page.evaluate(async () => {
    const { createGarden, createGardenLayer, Backdrop, encodeWavMono } = await import('./garden.js');
    const THREE = await import('three');
    function rejects(fn) {
      try { fn(); } catch { return; }
      throw Error('Invalid input accepted');
    }
    const c = document.body.appendChild(document.createElement('canvas'));
    c.style.cssText = 'width:256px;height:192px';
    rejects(() => createGarden(c, { count: -1 }));
    rejects(() => createGarden(c, { pixelRatio: Infinity }));
    rejects(() => createGarden({ getContext: () => null }));
    const view = createGarden(c, { count: 3000 });
    rejects(() => createGarden(c));
    rejects(() => view.render(-1));
    rejects(() => view.render(0, { level: NaN }));
    rejects(() => view.setShape(new Float32Array(2)));
    rejects(() => view.setShape(new Float32Array(9000).fill(Infinity)));
    const gl = c.getContext('webgl2');
    function pixels(input) {
      view.render(1, input);
      const data = new Uint8Array(c.width * c.height * 4);
      gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      if (gl.getError()) throw Error('WebGL readback failed');
      let total = 0;
      for (let i = 0; i < data.length; i += 4) total += data[i] + data[i+1] + data[i+2];
      return total;
    }
    const ac = new AudioContext();
    const input = ac.createConstantSource(), tap = ac.createAnalyser(), mute = ac.createGain();
    mute.gain.value = 0;
    input.connect(tap).connect(mute).connect(ac.destination);
    await ac.resume();
    const quiet = pixels(tap);
    input.offset.value = 0.25;
    input.start();
    await new Promise(r => setTimeout(r, 180));
    const loud = pixels(tap);
    tap.fftSize = 512;
    if (pixels(tap) <= quiet) throw Error('FFT resize failed');
    const high = pixels({ level: 1 });
    if (pixels({ level: 100 }) !== high || pixels({ level: -1 }) !== quiet) throw Error('Signal bounds');
    view.setShape(new Float32Array(9000));
    const focused = pixels({ level: 1 });
    view.setShape(null);
    if (!(quiet > 0 && loud > quiet && focused !== high && pixels({ level: 1 }) === high))
      throw Error(JSON.stringify({ quiet, loud, focused, high }));
    c.style.width = '180px';
    view.render(0);
    if (c.width !== 180) throw Error('Resize failed');
    view.dispose(); view.dispose();
    rejects(() => view.render(0));
    rejects(() => view.setShape(null));
    if (ac.state !== 'running') throw Error('Host audio closed');
    input.stop(); await ac.close();
    const next = createGarden(c, { count: 3000 });
    next.render(0);
    next.dispose();
    const layer = createGardenLayer(1200);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 1, 500);
    camera.position.z = 120;
    scene.add(layer.mesh);
    const renderer = new THREE.WebGLRenderer();
    const sky = new Backdrop();
    const other = new THREE.WebGLRenderTarget(64, 64);
    renderer.setRenderTarget(other);
    rejects(() => sky.bake(renderer, NaN, 100));
    sky.bake(renderer, 256, 192);
    sky.setOrbit(0.1);
    if (renderer.getRenderTarget() !== other) throw Error('Lost host render target');
    scene.add(sky.mesh);
    renderer.setRenderTarget(null);
    other.dispose();
    const sentinel = new THREE.Group();
    scene.add(sentinel);
    layer.update(1, camera, { level: 0.7 });
    renderer.render(scene, camera);
    if (renderer.info.render.calls < 1 || layer.mesh.instanceMatrix.count !== 1200) throw Error('Host layer missing');
    sky.dispose(); sky.dispose();
    rejects(() => sky.bake(renderer, 10, 10));
    layer.dispose(); layer.dispose();
    if (scene.children.length !== 1 || scene.children[0] !== sentinel) throw Error('Host scene damaged');
    renderer.dispose();
    const blob = encodeWavMono(new Float32Array(8000), 8000);
    if (blob.size !== 16044) throw Error('WAV size');
    return { quiet, loud, focused, high };
  });
  console.log('Fixed-time RGB sums', results);
  await page.goto(base);
  const upload = page.locator('input');
  const wav = Buffer.alloc(44 + 32000);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length-8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length-44, 40);
  for (let i = 44; i < wav.length; i += 2) wav.writeInt16LE((i * 3571 % 8192) - 4096, i);
  for (const name of ['first.wav', 'second.wav']) {
    await upload.setInputFiles({ name, mimeType: 'audio/wav', buffer: wav });
    await page.waitForFunction(() => document.querySelector('audio').readyState >= 2);
    await page.evaluate(() => document.querySelector('audio').play());
    await page.waitForFunction(() => document.querySelector('audio').currentTime > 0.05);
    await page.evaluate(() => document.querySelector('audio').pause());
    await page.locator('#shape').click();
    assert.equal(await page.locator('#shape').getAttribute('aria-pressed'), String(name === 'first.wav'));
  }
  await upload.setInputFiles({ name: 'invalid.wav', mimeType: 'audio/wav', buffer: Buffer.from('invalid') });
  await page.getByText(/Cannot decode/).waitFor();
  await page.reload();
  assert.equal(await page.locator('audio').getAttribute('src'), null);
  assert.deepEqual(errors, []);
  if (process.env.GARDEN_APP_SMOKE === '1') {
    const app = await preview({ root: process.cwd(), configFile: false, base: '/voice-garden/',
      preview: { host: '127.0.0.1', port: 0 } });
    try {
      await page.unroute('**/*');
      await page.goto(app.resolvedUrls.local[0]);
      await page.locator('#postcard:enabled').waitFor();
      await page.waitForFunction(() => document.querySelector('canvas')?.width > 0);
      assert.deepEqual(errors, []);
    } finally {
      await app.close();
    }
  }
  console.log('Isolated host: local playback, replacement, shape toggle and reload verified');
} finally {
  await browser?.close();
  await server?.close();
  rmSync(host, { recursive: true, force: true });
}
