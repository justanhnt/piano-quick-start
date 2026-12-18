import { freqToMidi, midiToFreq } from "../music";
import type { Frame, Peak } from "./analyze";

function tolerance(freq: number, binHz: number, cents: number): number {
  return Math.max(freq * (Math.pow(2, cents / 1200) - 1), 0.8 * binHz);
}

export function findPeak(frame: Frame, freq: number, cents = 40): Peak | null {
  const tol = tolerance(freq, frame.binHz, cents);
  let best: Peak | null = null;
  for (const p of frame.peaks) {
    if (Math.abs(p.freq - freq) <= tol && (!best || p.mag > best.mag)) best = p;
  }
  return best;
}

/** Is this frequency one of the first overtones of any of the given notes? */
export function isExplained(freq: number, midis: readonly number[], binHz: number): boolean {
  for (const midi of midis) {
    const f0 = midiToFreq(midi);
    const h = Math.round(freq / f0);
    if (h < 1 || h > 10) continue;
    // Piano strings run a little sharp on high overtones, so allow more there.
    if (Math.abs(freq - h * f0) <= tolerance(h * f0, binHz, h >= 5 ? 55 : 42)) return true;
  }
  return false;
}

/**
 * Is `midi` sounding in this frame? `explain` lists the notes that are allowed
 * to be sounding (the expected ones and those still ringing): energy that
 * belongs to none of them sitting at a sub-multiple of this note means a lower
 * note is being played instead, and we are only hearing its overtone.
 */
export function notePresent(midi: number, frame: Frame, explain: readonly number[]): boolean {
  if (frame.silent || !frame.peaks.length) return false;
  const f0 = midiToFreq(midi);
  const found: (Peak | null)[] = [];
  let count = 0;
  for (let h = 1; h <= 6; h++) {
    const f = h * f0;
    const p = f < 4800 ? findPeak(frame, f, h >= 5 ? 50 : 40) : null;
    found.push(p);
    if (p) count++;
  }
  const h1 = found[0];
  const lowOk = f0 < 150 && found[1] && found[2];
  if (!h1 && !lowOk) return false;
  if (count < (f0 > 1500 ? 1 : 2)) return false;
  const strongest = Math.max(found[0]?.mag ?? 0, found[1]?.mag ?? 0, found[2]?.mag ?? 0);
  if (strongest < frame.maxMag * 0.02) return false;

  const ref = h1?.mag ?? strongest;
  for (const ratio of [1 / 2, 3 / 2, 1 / 3, 2 / 3, 4 / 3]) {
    const f = f0 * ratio;
    if (f < 45) continue;
    const p = findPeak(frame, f, 35);
    if (p && p.mag >= ref * 0.3 && !isExplained(p.freq, explain, frame.binHz)) return false;
  }
  return true;
}

/** The lowest strong sound that none of the allowed notes accounts for, as a MIDI note. */
export function unexplainedNote(frame: Frame, explain: readonly number[]): number | null {
  if (frame.silent) return null;
  let lowest: Peak | null = null;
  for (const p of frame.peaks) {
    if (p.mag < frame.maxMag * 0.25) break;
    if (isExplained(p.freq, explain, frame.binHz)) continue;
    if (!lowest || p.freq < lowest.freq) lowest = p;
  }
  return lowest ? Math.round(freqToMidi(lowest.freq)) : null;
}
