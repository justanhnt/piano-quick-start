import { midiToFreq } from "../music";

let shared: AudioContext | null = null;

export function audioContext(): AudioContext {
  if (!shared) shared = new AudioContext({ latencyHint: "interactive" });
  if (shared.state === "suspended") void shared.resume();
  return shared;
}

/** A soft plucked tone, enough to hear what a key or a passage sounds like. */
export function playNote(midi: number, seconds = 0.9, delay = 0, volume = 0.22) {
  const ctx = audioContext();
  const t0 = ctx.currentTime + delay;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.25, seconds) + 0.4);
  gain.connect(ctx.destination);
  const freq = midiToFreq(midi);
  for (const [type, mult, level] of [["triangle", 1, 1], ["sine", 2, 0.35], ["sine", 3, 0.12]] as const) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq * mult;
    g.gain.value = level;
    osc.connect(g).connect(gain);
    osc.start(t0);
    osc.stop(t0 + Math.max(0.25, seconds) + 0.45);
  }
}

/** Metronome tick; the first beat of a bar is higher. */
export function playClick(accent = false) {
  const ctx = audioContext();
  const t0 = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = accent ? 1760 : 1175;
  gain.gain.setValueAtTime(accent ? 0.16 : 0.1, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + 0.06);
}
