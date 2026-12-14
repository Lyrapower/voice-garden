import { expect, it, vi } from 'vitest';
import { AudioCapture } from '../src/AudioCapture';
import type { LatencyProbe } from '../src/Latency';

it('finishes on the backend that began the take when worklet setup resolves late', () => {
  const capture = new AudioCapture({} as LatencyProbe);
  const proc = { connect: vi.fn(), onaudioprocess: null as any };
  const worklet = { start: vi.fn(), stopAndConcat: vi.fn(() => null) };
  Object.assign(capture, {
    ctx: { sampleRate: 48000, createScriptProcessor: () => proc,
      createGain: () => ({ gain: {}, connect: vi.fn() }) },
    gain: { connect: vi.fn() }, workletRecorder: worklet,
  });
  capture.startWavCapture();
  const sample = new Float32Array([0.25, -0.5]);
  proc.onaudioprocess({ inputBuffer: { getChannelData: () => sample } });
  Object.assign(capture, { workletReady: true });
  expect(capture.stopWavCaptureAndConcat()).toEqual({ samples: sample, sampleRate: 48000 });
  expect(worklet.stopAndConcat).not.toHaveBeenCalled();
  capture.startWavCapture();
  capture.stopWavCaptureAndConcat();
  expect(worklet.start).toHaveBeenCalledOnce();
  expect(worklet.stopAndConcat).toHaveBeenCalledOnce();
  expect(capture.stopWavCaptureAndConcat()).toBeNull();
  expect(worklet.stopAndConcat).toHaveBeenCalledOnce();
});
