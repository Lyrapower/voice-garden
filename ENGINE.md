# Voice Garden for developers

[Open Field Notes](https://lyrapower.github.io/voice-garden/field-notes/) and choose a local recording. Pause, seek or switch from the spiral to a ring. Your browser handles the file. The player never uploads it.

## Add particles to an existing player

Use a browser bundler with WebGL2. Install the ES module archive from GitHub Pages with the tested Three.js peer. The package is distributed directly, with no registry release.

```sh
npm install https://lyrapower.github.io/voice-garden/voice-garden-0.1.0.tgz three@0.170.0
# TypeScript projects
npm install -D @types/three@0.170.0
```

Give the canvas CSS dimensions independent of its drawing buffer, e.g. `<canvas style="width:100%;height:320px"></canvas>`. In a module:

```js
import { createGarden } from 'voice-garden'

const garden = createGarden(document.querySelector('canvas'))
garden.render(0, { level: 0.6, brightness: 0.3 })
```

To follow a playing sound, pass the existing Web Audio analyser on every frame:

```js
// Call inside your player's existing draw loop.
garden.render(audio.currentTime, analyser)
// On unmount, stop your loop first, then call garden.dispose().
```

The host owns file decoding, user gestures, audio permissions, playback and the clock. Connect a media element to a single MediaElementAudioSourceNode, then wire it through an AnalyserNode to the destination. Cross-origin media needs CORS. See the [complete player](https://github.com/Lyrapower/voice-garden/blob/main/examples/field-notes/player.js) for the connection, source replacement and cleanup. The package has no built-in network, storage, microphone or recording side effects.

## Add a layer to a Three.js scene

```js
import { createGardenLayer, Backdrop } from 'voice-garden'

const layer = createGardenLayer(12000)
scene.add(layer.mesh)
const sky = new Backdrop() // optional
sky.bake(renderer, canvas.clientWidth, canvas.clientHeight)
scene.add(sky.mesh)

function draw(seconds, level) {
  layer.update(seconds, camera, { level })
  renderer.render(scene, camera)
}
// When leaving the scene: layer.dispose() and sky.dispose()
```

The field is centered on the origin. Start around (0, 68, 105) looking at (0, 0, 0), with a 52° perspective camera. Re-bake the sky after a viewport resize. The host can use its own composer and camera. Keep the renderer and canvas alive across frames.

| Input | Contract |
| --- | --- |
| `createGarden(canvas, { count, pixelRatio })` | Dedicated canvas. Defaults to 24,000 particles and ratio 1. Ratio must be positive and at most 2. Zero-sized layouts skip drawing. |
| `createGardenLayer(count)` | 1,000–200,000 particles, fixed allocation. Use a lower count on mobile. |
| `render(seconds, signal)` or `update(seconds, camera, signal)` | Elapsed seconds. Pass an AnalyserNode, normalized level and optional brightness, or omit the signal for silence. Values clamp to 0–1. Nonfinite features throw. |
| `setShape(xyz, mix = 1)` | On either API, give one finite local XYZ triple per particle in a Float32Array. The layer copies it. Blend from 0 (spiral) to 1 (target). Pass null to reset. |
| `dispose()` | Safe to repeat. Release owned resources and detach the layer. Recreate after disposal. |
| `encodeWavMono(samples, sampleRate)` | Convert host-provided mono Float32 PCM to a 16-bit WAV Blob. |

With an analyser, level is the time-domain RMS multiplied by three and clamped. Brightness is the normalized centroid of byte spectrum magnitudes. Neither is a pitch or musical tempo estimate. When WebGL2 is unavailable, keep ordinary audio controls available. The demo shows this fallback.

## Why these boundaries exist

[LOVE SIGNAL at f06ea62](https://github.com/zjiaquan20/love-signal/blob/f06ea62eb588f2a6452644d6e029644f4e64a094/github-love-signal/index.html) loads [love.js](https://github.com/zjiaquan20/love-signal/blob/f06ea62eb588f2a6452644d6e029644f4e64a094/github-love-signal/src/love.js), with its own recording UI, letter timing, gallery, storage, analyser and render loop. It imports four local modules for the particle field, sky, capture and WAV conversion. Its entry point patches shader strings five times and reserves target/role arrays for 200,000 particles even when starting with 28,000 or 52,000.

A similar host can pass its existing analyser or computed features and supply sampled glyph positions through setShape. It retains its recorder and application logic. Custom particle roles, colors and fragment effects still require custom rendering. This example demonstrates an integration path, without claiming a migration by the downstream author.

## Reproduce the integration

From the Voice Garden checkout run `npm ci`, `npm test`, then `npm run build:pages` on Linux with Chrome installed (set CHROME_BIN for a custom executable). For packaging alone run `npm run engine`. The tarball lands in dist. Store your lockfile and archive for reproducible installs.

The browser check installs the tarball outside the checkout, builds Field Notes, checks declarations, then reads pixels at fixed time with a real Web Audio signal. It also exercises custom targets, bad inputs, independent scene resources, WAV playback, replacement, decode errors and remounting. Use `GARDEN_LIVE=1 node scripts/check-engine.mjs` outside CI to check the deployed archive. Field Notes is a test consumer built here, separate from evidence about independent adoption.
