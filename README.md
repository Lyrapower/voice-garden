[![Make a sound and watch it become a galaxy: 100,000 particles moving with music over a night sky](docs/hero.webp)](https://lyrapower.github.io/voice-garden/)

# Voice Garden

**Make a sound. Watch it become a galaxy.**

**[Try without a microphone](https://lyrapower.github.io/voice-garden/#btn-demo)** · **[Make a silent postcard](https://lyrapower.github.io/voice-garden/#postcard)** · [Render an offline video](https://github.com/Lyrapower/voice-garden-render)

A Three.js visualizer turns sound into motion across 100,000 particles. Start with the outlined button. Nothing plays until you press it.

### Put it in your own player

[**Open Field Notes**](https://lyrapower.github.io/voice-garden/field-notes/) · [Install the engine](ENGINE.md) · [Player source](examples/field-notes/player.js)

Bring an existing Web Audio analyser or level values. Draw into a canvas, or add a particle layer to your Three.js scene. Your player keeps control of the audio, timing and permissions.

```js
import { createGarden } from 'voice-garden'
const garden = createGarden(canvas)
// In your existing animation loop
garden.render(audio.currentTime, analyser)
```

### Pick a colour, send the link

<p align="center">
<a href="https://lyrapower.github.io/voice-garden/"><img src="docs/look-deep-space.jpg" width="19%" alt="deep-space: cyan and magenta arms around a gold core"></a>
<a href="https://lyrapower.github.io/voice-garden/?palette=sunset"><img src="docs/look-sunset.jpg" width="19%" alt="sunset: rose and peach"></a>
<a href="https://lyrapower.github.io/voice-garden/?palette=aurora"><img src="docs/look-aurora.jpg" width="19%" alt="aurora: teal and green with a lilac core"></a>
<a href="https://lyrapower.github.io/voice-garden/?palette=ember"><img src="docs/look-ember.jpg" width="19%" alt="ember: red and amber"></a>
<a href="https://lyrapower.github.io/voice-garden/?palette=ice"><img src="docs/look-ice.jpg" width="19%" alt="ice: pale blue and white"></a>
</p>

Tap any picture to open that garden. The dots at the bottom of the page switch colours, and the address follows, so what you see is what you share. Your own four colours work too, rim to core: [`?palette=0b132b,3a506b,5bc0be,f8f9fa`](https://lyrapower.github.io/voice-garden/?palette=0b132b,3a506b,5bc0be,f8f9fa).

### Try it in 30 seconds

1. Open the garden. It is already moving: no account, no microphone, no server.
2. Press **▶ Play demo track**, or **Mic on** and hum. Move the pointer to look around.
3. **Snapshot → Save PNG** keeps the frame. Only the picture is saved or shared, never your audio.

<sub>The film above is this field driven by the demo track, rendered with [voice-garden-render](https://github.com/Lyrapower/voice-garden-render).</sub>

**Try a listening experiment.** Keep the camera still. Play the demo, pause it, then play it again. Watch the glow on sharp beats and the colour as the sound brightens. The spiral keeps moving even in silence. [See how audio drives the field](src/Controller.ts).

## Run locally

```bash
git clone https://github.com/Lyrapower/voice-garden && cd voice-garden
npm install
npm run dev
```

## Why

Most audio visualizers are bars and waveforms. Voice Garden treats sound more like weather: pitch, loudness and rhythm push 50k–200k particles around a slowly turning spiral, a nebula that breathes with the sound. You can look around it, record it and replay it. It runs entirely in the browser, with no server and no upload.

## Features

- **100k particles in one draw call.** One `InstancedMesh` draws camera-facing quads. The vertex shader lays them out as three logarithmic spiral arms that turn as one pattern while the particles stream inward along them, with curl-noise turbulence on top. Light trails, an Unreal bloom pass and a light chromatic aberration finish the image (WebGL2). Behind it, a night sky (stars, faint nebula, the limb of a planet) is computed once into a texture, no image files; the controls float over it as frosted glass.
- **Colour from the sound.** A deep-space palette (navy, cyan, magenta, gold) runs from the rim to the core and leans warmer as the sound gets brighter (spectral centroid); loudness and onsets push brightness and glow.
- **Moves on its own, plays a demo track, listens to the microphone.** With no input a built-in generator keeps it moving. **▶ Play demo track** plays a 28-second dream-trance loop made entirely from code ([CC0](#license)) through the same analysis, looped sample-exactly with Web Audio. [Meyda](https://meyda.js.org/) extracts loudness (RMS), spectral centroid, dominant frequency and onsets ("beats") from Web Audio; these drive density, flow strength and colour.
- **Record and replay sessions.** A session is saved as mono WAV plus particle keyframes in IndexedDB, on your device only. Replaying drives the field from the recording. **Record session** is in the Garden panel (top right).
- **Live controls.** A settings panel for colours, dispersion, particle size, flow speed, audio reactivity, bloom, colour drift and particle count.
- **Latency overlay.** Shows FPS and the audio-to-visual delay, so you can check the ≤ 80 ms target on your machine.
- **Optional live stream.** It can also follow an external pitch stream over WebSocket or HTTP (see [Configuration](#configuration)).

Want a video instead of a live view? [**voice-garden-render**](https://github.com/Lyrapower/voice-garden-render) renders any audio file into an MP4 of this field, frame by frame, from the command line, in five palettes. It is also an agent skill: `npx skills add Lyrapower/voice-garden-render`, then ask your agent for a music video.

## How it works

```mermaid
flowchart LR
  mic[Microphone] --> wa[Web Audio + Meyda<br/>RMS · centroid · pitch · onsets]
  demo[Demo track] --> wa
  live["Live stream (optional)<br/>ws :8787/live"] --> ctl
  gen[Built-in generator<br/>when no stream] --> ctl
  wa --> ctl[Controller<br/>smoothing · coherence]
  ctl --> u[Shader uniforms]
  u --> field[InstancedMesh field<br/>spiral + curl noise in the vertex shader]
  field --> post[Trails + bloom + chromatic aberration] --> screen[Canvas]
  wa -. record .-> idb[(IndexedDB<br/>WAV + keyframes)]
  idb -. replay .-> u
```

`coherence = 1 - min(|voiceFreq - streamFreq|, 8000) / 8000`, clamped to `[0, 1]`, is blended with loudness and drives how tightly the field holds together.

## Configuration

| Setting | Range | Default | What it changes |
| --- | --- | --- | --- |
| palette | five presets, or four hex colours in the link | deep-space | colours from rim to core |
| dispersion | 0.5–3 | 0.7 | size of the spiral |
| particleSize | 0.5–3 | 0.6 | quad size |
| flowSpeed | 0.1–2 | 1 | how fast the spiral turns and the particles stream |
| audioReactivity | 0–1 | 0.7 | how much the microphone moves the field |
| bloomIntensity | 0–3 | 1 | glow |
| colorShiftSpeed | 0–2 | 1 | colour drift over time |
| particleCount | 50k–200k | 100k | number of particles |

**Live stream.** Under `npm run dev` the field also looks for a server on port 8787: first WebSocket `ws://<host>:8787/live`, then HTTP polling of `/api/telemetry`. Each message is one JSON object:

```json
{ "t": 12.3, "aiFreq": 440, "aiAmplitude": 0.2 }
```

With no server, a built-in generator supplies similar samples at 20 Hz, so the page always works on its own. A built site (`npm run build`, the hosted demo) skips the port 8787 probes; build with `VITE_LIVE=1` or add `?live` to the URL to turn them on.

## Tests

```bash
npm test             # vitest: keyframe interpolation, coherence and controller bounds, WAV encoding, loop points
npm run build        # type-check (strict) and build into dist/
```

## Build and deploy

```bash
npm run build        # dist/ for any static host
npm run build:pages  # dist/ for GitHub Pages under /voice-garden/
npm run zip          # build and pack dist/ into garden-dist.zip
```

Every push to `main` runs the tests and deploys the demo with [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

## Roadmap

- Share the rest of the settings (flow, glow, size) in the link too
- MIDI and OSC input alongside the microphone
- A WebGPU compute path for 1M+ particles
- Export a recorded session straight to video (today: [voice-garden-render](https://github.com/Lyrapower/voice-garden-render))

## Contributing

Issues and pull requests are welcome. Issues labelled [`good first issue`](https://github.com/Lyrapower/voice-garden/labels/good%20first%20issue) are small and self-contained; questions and show-and-tell go in [Discussions](https://github.com/Lyrapower/voice-garden/discussions). Please run `npm test` and `npm run build` before opening a pull request.

**Is the garden running in your player, page or show?** [Tell us where](https://github.com/Lyrapower/voice-garden/issues/new?template=using-it.yml), even if you stopped.

## License

[MIT](LICENSE). `public/demo-track.mp3` is generated from code by [`scripts/make-demo-track.py`](scripts/make-demo-track.py) (numpy, scipy and ffmpeg, only needed to regenerate it) and is CC0.

## More by Lyrapower

Playable in the browser: [蟒行记 MangXingJi](https://lyrapower.github.io/Lyrapower/mangxingji/) (learn Python in five-minute sessions) · [地球Online · 玩家指南](https://lyrapower.github.io/Lyrapower/earth-online-guide/) (seven Chinese classics, bilingual, narrated) · [Night Shift · 港城夜班](https://lyrapower.github.io/Lyrapower/night-shift/) · [all works](https://lyrapower.github.io/Lyrapower/)

## Make a postcard

Choose **Snapshot** while the garden is moving. Preview the rendered frame and
choose **Save PNG**. On browsers with file sharing, **Share** opens the system
share sheet with one PNG. No microphone permission is needed. Audio, saved
sessions and interface controls are excluded. Cancelling leaves the preview
available. Close it to discard the temporary image URL.

To exercise the built app locally, install Playwright for Python, Chromium and
Pillow, then run these commands from the repository root (two terminals).

```sh
npm run build:pages
npm run preview -- --base=/voice-garden/ --host 127.0.0.1 --port 5280 --strictPort
```

```sh
python3 scripts/snapshot_smoke.py
```

The smoke test decodes real WebGL downloads at two sizes. It simulates the
native share API and a failed encoder. Device share sheets need separate checks.
