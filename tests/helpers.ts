import { FRAME_SIZE, FrameAnalyzer, type Frame } from "../lib/audio/analyze";
import { midiToFreq } from "../lib/music";

export const SR = 48000;

/** A plucked-string-like tone: decaying overtones, slightly sharp like a piano's. */
export function addTone(out: Float32Array, midi: number, startSec: number, amp = 0.3, seconds = 2.5) {
  const f0 = midiToFreq(midi);
  const start = Math.floor(startSec * SR);
  const len = Math.min(out.length - start, Math.floor(seconds * SR));
  const release = Math.min(480, len);
  for (let h = 1; h <= 8; h++) {
    const f = h * f0 * Math.sqrt(1 + 0.0003 * h * h);
    if (f > 9000) break;
    const a = amp / Math.pow(h, 1.3);
    const decay = 1.2 + 0.6 * h;
    const w = (2 * Math.PI * f) / SR;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const attack = Math.min(1, i / 240);
      const tail = Math.min(1, (len - i) / release);
      out[start + i] += a * attack * tail * Math.exp(-decay * t) * Math.sin(w * i + h);
    }
  }
}

/**
 * Notes ring on for 2.5 s as if the pedal were down (the hard case for the
 * listener), except that striking a key again restarts that string.
 */
export function render(notes: { t: number; midi: number; amp?: number }[], seconds: number): Float32Array {
  const out = new Float32Array(Math.floor(seconds * SR));
  let seed = 7;
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    out[i] = (seed / 4294967296 - 0.5) * 0.002; // room noise
  }
  for (const n of notes) {
    const again = notes.filter((o) => o.midi === n.midi && o.t > n.t).reduce((min, o) => Math.min(min, o.t), Infinity);
    addTone(out, n.midi, n.t, n.amp, Math.min(2.5, again - n.t));
  }
  return out;
}

/** Slides the analysis window over audio the way the browser polls the microphone. */
export function* frames(audio: Float32Array, hopMs = 33): Generator<{ frame: Frame; timeMs: number }> {
  const analyzer = new FrameAnalyzer(SR);
  const hop = Math.floor((hopMs / 1000) * SR);
  const buf = new Float32Array(FRAME_SIZE);
  for (let end = hop; end <= audio.length; end += hop) {
    buf.fill(0);
    const from = Math.max(0, end - FRAME_SIZE);
    buf.set(audio.subarray(from, end), FRAME_SIZE - (end - from));
    const timeMs = (end / SR) * 1000;
    yield { frame: analyzer.analyze(buf, timeMs), timeMs };
  }
}
