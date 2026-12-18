import type { Frame } from "../audio/analyze";
import { findPeak, isExplained, notePresent, unexplainedNote } from "../audio/presence";
import { midiToFreq } from "../music";

export type MatchEvent = { type: "note"; midi: number } | { type: "wrong"; midi: number };

const CLARITY = 0.88;
const STABLE_FRAMES = 3;

/**
 * Decides, frame by frame, which notes the microphone heard for the step the
 * learner is on. A note only counts after a fresh attack, so a key that is
 * still ringing from the previous step can never be mistaken for a new one.
 *
 * - One expected note: a clean single-pitch reading names the note played,
 *   right or wrong. When the reading is muddied by notes still ringing, the
 *   spectrum is checked for the expected note instead.
 * - Several expected notes: each one is confirmed in the spectrum; a strong
 *   sound that fits none of them is reported as a wrong note.
 */
export class MicMatcher {
  private expected: number[] = [];
  private ringing: number[] = [];
  private explain: number[] = [];
  private armed = false;
  private armedFrames = 0;
  private wrongArmed = false;
  private wrongAge = 0;
  private emitted = new Set<number>();
  private presentRun = new Map<number, number>();
  private absentRun = new Map<number, number>();
  private wentAbsent = new Set<number>();
  private stableMidi: number | null = null;
  private stableRun = 0;
  private lastEmitted: number | null = null;
  private strayMidi: number | null = null;
  private strayRun = 0;
  private frameNo = 0;
  /** notes played recently enough that they may still be sounding */
  private history: { midi: number; frame: number }[] = [];

  /** Call whenever the step changes. `ringing` = notes of the step just played. */
  setStep(expected: number[], ringing: number[] = []) {
    for (const midi of ringing) this.remember(midi);
    this.history = this.history.filter((h) => this.frameNo - h.frame < 100);
    this.expected = expected;
    this.ringing = [...new Set(this.history.map((h) => h.midi))];
    this.explain = [...expected, ...this.ringing];
    this.armed = false;
    this.armedFrames = 0;
    this.wrongArmed = false;
    this.emitted.clear();
    this.presentRun.clear();
    this.absentRun.clear();
    this.wentAbsent.clear();
    this.strayMidi = null;
    this.strayRun = 0;
  }

  private remember(midi: number) {
    this.history = this.history.filter((h) => h.midi !== midi);
    this.history.push({ midi, frame: this.frameNo });
  }

  private flagWrong(midi: number, events: MatchEvent[]) {
    events.push({ type: "wrong", midi });
    // it keeps ringing, so it must not be reported again on the next attack
    this.remember(midi);
    if (!this.explain.includes(midi)) { this.ringing.push(midi); this.explain.push(midi); }
    this.wrongArmed = false;
  }

  /** Forget everything heard so far (use after the app itself made sound). */
  reset() {
    this.history = [];
    this.setStep(this.expected, []);
    this.stableMidi = null;
    this.stableRun = 0;
    this.lastEmitted = null;
  }

  push(frame: Frame): MatchEvent[] {
    const events: MatchEvent[] = [];
    this.frameNo++;
    if (!this.expected.length) return events;
    if (frame.onset) {
      this.stableMidi = null;
      this.stableRun = 0;
      this.presentRun.clear();
      this.armed = true;
      this.armedFrames = 0;
      this.wrongArmed = true;
      this.wrongAge = 0;
      this.strayRun = 0;
    }
    if (frame.silent) {
      this.stableMidi = null;
      this.stableRun = 0;
      this.presentRun.clear();
      this.lastEmitted = null;
      return events;
    }
    if (this.armed) this.armedFrames++;

    const mono = frame.mono && frame.mono.clarity >= CLARITY ? frame.mono.midi : null;
    if (mono !== null && mono === this.stableMidi) this.stableRun++;
    else { this.stableMidi = mono; this.stableRun = mono === null ? 0 : 1; }

    // Presence of each expected note.
    for (const e of this.expected) {
      if (notePresent(e, frame, this.explain)) {
        this.presentRun.set(e, (this.presentRun.get(e) ?? 0) + 1);
        this.absentRun.set(e, 0);
      } else {
        this.presentRun.set(e, 0);
        const run = (this.absentRun.get(e) ?? 0) + 1;
        this.absentRun.set(e, run);
        if (run >= 2) this.wentAbsent.add(e);
      }
    }

    // A strong sound that belongs to no allowed note.
    const stray = unexplainedNote(frame, this.explain);
    if (stray !== null && stray === this.strayMidi) this.strayRun++;
    else { this.strayMidi = stray; this.strayRun = stray === null ? 0 : 1; }
    if (this.wrongArmed && ++this.wrongAge > 24) this.wrongArmed = false;

    if (this.expected.length === 1) this.single(frame, mono, events);
    else this.several(events);
    return events;
  }

  private single(frame: Frame, mono: number | null, events: MatchEvent[]) {
    const e = this.expected[0];
    if (mono !== null && this.stableRun >= STABLE_FRAMES) {
      // A new pitch that has held for a while counts as an attack even if the
      // level jump was too soft to notice.
      if (!this.armed && this.stableRun === 6 && mono !== this.lastEmitted) {
        const p = findPeak(frame, midiToFreq(mono));
        if (p && p.mag >= frame.maxMag * 0.1 && !isExplained(p.freq, this.ringing, frame.binHz)) this.armed = true;
      }
      if (this.armed) {
        const gap = Math.abs(mono - e);
        // Octave slips of the pitch reading: trust the spectrum.
        const slip = (gap === 12 || gap === 19 || gap === 24) && notePresent(e, frame, [e]);
        if (mono === e || slip) {
          events.push({ type: "note", midi: e });
          this.lastEmitted = mono;
          this.armed = false;
          this.wrongArmed = false;
          return;
        }
        // A different pitch only counts as a wrong note when there is real
        // energy at it that the notes still ringing cannot account for.
        const peak = findPeak(frame, midiToFreq(mono));
        const real = peak !== null && peak.mag >= frame.maxMag * 0.1;
        const fresh = real && !isExplained(peak.freq, this.explain, frame.binHz);
        const dominant = real && this.stableRun >= 6 && peak.mag >= frame.maxMag * 0.5 && !(this.presentRun.get(e) ?? 0);
        if (fresh || dominant) {
          this.lastEmitted = mono;
          this.armed = false;
          this.flagWrong(mono, events);
          return;
        }
      }
    }
    if (!this.armed || this.armedFrames < 4) return;
    // No clean reading (other notes still ringing): fall back on the spectrum.
    if (this.wrongArmed && this.strayRun >= 4 && this.strayMidi !== null) {
      this.armed = false;
      this.flagWrong(this.strayMidi, events);
      return;
    }
    if ((this.presentRun.get(e) ?? 0) >= 3 && this.strayMidi === null) {
      events.push({ type: "note", midi: e });
      this.lastEmitted = e;
      this.armed = false;
      this.wrongArmed = false;
    }
  }

  private several(events: MatchEvent[]) {
    for (const e of this.expected) {
      // a note that was silent and now sounds is as good as an attack, unless it
      // was merely fading in and out from an earlier step
      if (this.wentAbsent.has(e) && !this.ringing.includes(e) && (this.presentRun.get(e) ?? 0) >= 2) this.armed = true;
    }
    if (this.armed) {
      for (const e of this.expected) {
        if (!this.emitted.has(e) && (this.presentRun.get(e) ?? 0) >= 2) {
          this.emitted.add(e);
          events.push({ type: "note", midi: e });
        }
      }
    }
    if (this.wrongArmed && this.strayRun >= 4 && this.strayMidi !== null) {
      this.flagWrong(this.strayMidi, events);
    }
  }
}
