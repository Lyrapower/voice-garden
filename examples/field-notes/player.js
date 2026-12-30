import { createGarden } from 'voice-garden';

const canvas = document.querySelector('canvas');
const audio = document.querySelector('audio');
const status = document.querySelector('[role=status]');
const toggle = document.querySelector('#shape');
const count = 6000;
let view, context, analyser, url, frame;

function draw() {
  cancelAnimationFrame(frame);
  if (!view) return;
  view.render(audio.currentTime, audio.paused ? undefined : analyser);
  if (!audio.paused) frame = requestAnimationFrame(draw);
}

try {
  view = createGarden(canvas, { count });
  draw();
} catch {
  toggle.disabled = true;
  canvas.hidden = true;
  status.textContent = 'WebGL2 unavailable. Audio playback still works.';
}

toggle.onclick = () => {
  const ring = toggle.getAttribute('aria-pressed') === 'false';
  const xyz = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4, radius = 25 + 6 * Math.cos(i);
    xyz.set([radius * Math.cos(angle), radius * Math.sin(angle), 0], i * 3);
  }
  view.setShape(ring ? xyz : null);
  toggle.setAttribute('aria-pressed', String(ring));
  toggle.textContent = ring ? 'Spiral' : 'Ring';
  draw();
};

document.querySelector('input').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  audio.pause();
  if (url) URL.revokeObjectURL(url);
  audio.src = url = URL.createObjectURL(file);
  status.textContent = file.name;
  if (view && !context) {
    context = new AudioContext();
    analyser = context.createAnalyser();
    context.createMediaElementSource(audio).connect(analyser).connect(context.destination);
  }
  await context?.resume();
};
audio.onplay = async () => { await context?.resume(); draw(); };
audio.onpause = draw;
audio.onseeked = draw;
audio.onerror = () => { status.textContent = 'Cannot decode this file. Choose another recording.'; };
window.addEventListener('resize', draw);
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  cancelAnimationFrame(frame);
  view?.dispose();
  view = undefined;
  if (url) URL.revokeObjectURL(url);
  context?.close();
});
