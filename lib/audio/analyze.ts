import { fft } from "./fft";
import { freqToMidi } from "../music";

export interface Peak {
  freq: number;
  mag: number;
}

export interface MonoPitch {
  midi: number;
  freq: number;
  /** 0..1, how periodic the sound is; clean single notes score above 0.9 */
  clarity: number;
}

export interface Frame {
  /** level of the most recent ~40 ms */
  rms: number;
  silent: boolean;
  /** a new note attack was heard in this frame */
  onset: boolean;
  mono: MonoPitch | null;
  /** spectral peaks, strongest first */
  peaks: Peak[];
  maxMag: number;
  binHz: number;
}

export const FRAME_SIZE = 8192;
const SEGMENTS = 8;
const MIN_FREQ = 55;
const MAX_FREQ = 5000;

/**
 * Turns a window of microphone samples into the facts the matcher needs:
 * level, note attacks, a single-note pitch estimate (McLeod pitch method)
 * and the spectral peaks used to check several notes at once.
 */
export class FrameAnalyzer {
  private window: Float32Array;
  private re: Float32Array;
  private im: Float32Array;
  private mags: Float32Array;
  private noise = 0.002;
  private lastOnsetMs = -1e9;
  private pendingUntilMs = -1;
  /** spectra of the last few frames, to tell a new note from a wobble in level */
  private past: Float32Array[] = [];

  constructor(private sampleRate: number, private size = FRAME_SIZE) {
    this.window = new Float32Array(size);
    for (let i = 0; i < size; i++) this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
    this.re = new Float32Array(size);
    this.im = new Float32Array(size);
    this.mags = new Float32Array(size / 2);
  }

  analyze(buf: Float32Array, timeMs: number): Frame {
    const size = this.size;
    const binHz = this.sampleRate / size;

    // Level in eight equal slices, oldest first.
    const segLen = size / SEGMENTS;
    const seg = new Array<number>(SEGMENTS);
    for (let s = 0; s < SEGMENTS; s++) {
      let sum = 0;
      for (let i = s * segLen; i < (s + 1) * segLen; i++) sum += buf[i] * buf[i];
      seg[s] = Math.sqrt(sum / segLen);
    }
    const rms = Math.sqrt((seg[6] * seg[6] + seg[7] * seg[7]) / 2);

    // Slowly learn the room's background level so the gate adapts.
    // (capped, so that continuous playing is never mistaken for background)
    this.noise = Math.min(this.noise * 1.01, Math.max(rms, 0.0005), 0.006);
    const gate = Math.max(0.004, this.noise * 3);
    const silent = rms < gate;

    // Attack: the newest slices are clearly louder than those just before.
    const recent = Math.max(seg[6], seg[7]);
    const before = Math.min(seg[3], seg[4]);
    // Two ringing notes close in pitch also pulse in level, so a jump is only a
    // candidate until the spectrum shows that something new has appeared.
    if (recent > gate && recent > before * 1.4 + 0.002 && timeMs - this.lastOnsetMs > 140) {
      this.pendingUntilMs = timeMs + 140;
    }

    const frame: Frame = { rms, silent, onset: false, mono: null, peaks: [], maxMag: 0, binHz };
    if (silent) {
      this.remember(null);
      return frame;
    }

    frame.mono = this.monoPitch(buf);

    // Spectrum
    const { re, im, mags, window } = this;
    for (let i = 0; i < size; i++) { re[i] = buf[i] * window[i]; im[i] = 0; }
    fft(re, im);
    const lo = Math.max(2, Math.floor(40 / binHz));
    const hi = Math.min(size / 2 - 2, Math.ceil(MAX_FREQ / binHz));
    let maxMag = 0;
    for (let k = lo - 1; k <= hi + 1; k++) {
      const m = Math.hypot(re[k], im[k]);
      mags[k] = m;
      if (m > maxMag) maxMag = m;
    }
    frame.maxMag = maxMag;

    if (timeMs <= this.pendingUntilMs) {
      const ref = this.past.length >= 3 ? this.past[0] : null;
      let rise = 0;
      let total = 0;
      if (ref) {
        for (let k = lo; k <= hi; k++) {
          total += ref[k];
          if (mags[k] > ref[k]) rise += mags[k] - ref[k];
        }
      }
      if (!ref || rise > 0.12 * total) {
        frame.onset = true;
        this.lastOnsetMs = timeMs;
        this.pendingUntilMs = -1;
      }
    }
    this.remember(mags);
    const floor = maxMag * 0.01;
    const peaks: Peak[] = [];
    for (let k = lo; k <= hi; k++) {
      const m = mags[k];
      if (m < floor || m < mags[k - 1] || m <= mags[k + 1]) continue;
      const a = Math.log(mags[k - 1] + 1e-12);
      const b = Math.log(m + 1e-12);
      const c = Math.log(mags[k + 1] + 1e-12);
      const denom = a - 2 * b + c;
      const shift = denom === 0 ? 0 : (0.5 * (a - c)) / denom;
      peaks.push({ freq: (k + shift) * binHz, mag: m });
    }
    peaks.sort((x, y) => y.mag - x.mag);
    frame.peaks = peaks.slice(0, 48);
    return frame;
  }

  private remember(mags: Float32Array | null) {
    const copy = this.past.length >= 3 ? this.past.shift()! : new Float32Array(this.size / 2);
    if (mags) copy.set(mags);
    else copy.fill(0);
    this.past.push(copy);
  }

  /** McLeod pitch method on the most recent half of the window. */
  private monoPitch(buf: Float32Array): MonoPitch | null {
    const decimate = this.sampleRate > 30000 ? 2 : 1;
    const sr = this.sampleRate / decimate;
    const n = 2048;
    const x = new Float32Array(n);
    const start = buf.length - n * decimate;
    if (decimate === 2) for (let i = 0; i < n; i++) x[i] = 0.5 * (buf[start + 2 * i] + buf[start + 2 * i + 1]);
    else for (let i = 0; i < n; i++) x[i] = buf[start + i];

    const maxTau = Math.min(n >> 1, Math.ceil(sr / MIN_FREQ));
    const nsdf = new Float32Array(maxTau + 1);
    for (let tau = 0; tau <= maxTau; tau++) {
      let acf = 0;
      let energy = 0;
      for (let j = 0, end = n - tau; j < end; j++) {
        const p = x[j];
        const q = x[j + tau];
        acf += p * q;
        energy += p * p + q * q;
      }
      nsdf[tau] = energy > 0 ? (2 * acf) / energy : 0;
    }

    // Highest point of each positive lobe after the first zero crossing.
    const candidates: number[] = [];
    let tau = 1;
    while (tau < maxTau && nsdf[tau] > 0) tau++;
    while (tau < maxTau) {
      while (tau < maxTau && nsdf[tau] <= 0) tau++;
      let best = -1;
      while (tau < maxTau && nsdf[tau] > 0) {
        if (best < 0 || nsdf[tau] > nsdf[best]) best = tau;
        tau++;
      }
      if (best > 0 && tau < maxTau) candidates.push(best);
      else if (best > 0 && nsdf[best] > nsdf[best - 1] && best + 1 <= maxTau && nsdf[best] >= nsdf[best + 1]) candidates.push(best);
    }
    if (!candidates.length) return null;
    let top = 0;
    for (const c of candidates) top = Math.max(top, nsdf[c]);
    const pick = candidates.find((c) => nsdf[c] >= 0.9 * top)!;
    const a = nsdf[pick - 1];
    const b = nsdf[pick];
    const c = nsdf[Math.min(pick + 1, maxTau)];
    const denom = a - 2 * b + c;
    const shift = denom === 0 ? 0 : (0.5 * (a - c)) / denom;
    const freq = sr / (pick + shift);
    if (!(freq >= MIN_FREQ && freq <= MAX_FREQ)) return null;
    return { midi: Math.round(freqToMidi(freq)), freq, clarity: b };
  }
}
