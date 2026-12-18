import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseAbc, ticksToMs, type Step } from "../lib/abc/parse";
import { notePresent } from "../lib/audio/presence";
import { PracticeEngine, type HandMode } from "../lib/practice/engine";
import { MicMatcher } from "../lib/practice/matcher";
import { frames, render } from "./helpers";

function lastFrame(notes: number[]) {
  const audio = render(notes.map((midi) => ({ t: 0.05, midi })), 0.5);
  let last;
  for (const f of frames(audio)) last = f.frame;
  return last!;
}

describe("single-note pitch", () => {
  it("names every note from A1 to C7", () => {
    for (let midi = 33; midi <= 96; midi++) {
      const frame = lastFrame([midi]);
      expect(frame.mono?.midi, `midi ${midi}`).toBe(midi);
      expect(frame.mono!.clarity).toBeGreaterThan(0.88);
    }
  });
});

describe("notePresent", () => {
  it("confirms each note of a two-hand step", () => {
    const frame = lastFrame([48, 64]);
    expect(notePresent(48, frame, [48, 64])).toBe(true);
    expect(notePresent(64, frame, [48, 64])).toBe(true);
  });
  it("notices a missing hand", () => {
    expect(notePresent(48, lastFrame([64]), [48, 64])).toBe(false);
    expect(notePresent(64, lastFrame([48]), [48, 64])).toBe(false);
  });
  it("is not fooled by neighbours or by the octave below", () => {
    expect(notePresent(60, lastFrame([61]), [60])).toBe(false);
    expect(notePresent(48, lastFrame([47]), [48])).toBe(false);
    expect(notePresent(36, lastFrame([35]), [36])).toBe(false);
    expect(notePresent(60, lastFrame([48]), [60])).toBe(false);
    expect(notePresent(67, lastFrame([48]), [67])).toBe(false);
  });
  it("confirms three-note chords", () => {
    const frame = lastFrame([48, 55, 64]);
    for (const m of [48, 55, 64]) expect(notePresent(m, frame, [48, 55, 64])).toBe(true);
    expect(notePresent(52, frame, [48, 52, 55, 64])).toBe(false);
  });
});

/** Plays `performance` into the microphone pipeline and reports how practice went. */
function practise(steps: Step[], hands: HandMode, performance: { t: number; midi: number }[], seconds: number) {
  const engine = new PracticeEngine(steps, { hands, anyOctave: false });
  const matcher = new MicMatcher();
  const sync = () =>
    matcher.setStep(engine.current?.notes.map((n) => n.midi) ?? [], engine.previous?.notes.map((n) => n.midi) ?? []);
  sync();
  const wrong: number[] = [];
  const advancedAt: number[] = [];
  for (const { frame, timeMs } of frames(render(performance, seconds))) {
    for (const ev of matcher.push(frame)) {
      const before = engine.pos;
      const result = ev.type === "note" ? engine.noteOn(ev.midi) : engine.wrong(ev.midi);
      if (result === "wrong") wrong.push(ev.midi);
      if (engine.pos !== before) { advancedAt.push(timeMs); sync(); }
    }
  }
  return { engine, wrong, advancedAt };
}

function perform(steps: Step[], qpm: number, hands: HandMode = "both") {
  const notes: { t: number; midi: number }[] = [];
  for (const s of steps) {
    for (const n of s.notes) {
      if (hands === "both" || n.hand === hands) notes.push({ t: 0.3 + ticksToMs(s.time, qpm) / 1000, midi: n.midi });
    }
  }
  return notes;
}

const song = (id: string) => parseAbc(readFileSync(`data/songs/${id}.abc`, "utf8"));

describe("practising through the microphone", () => {
  for (const id of ["mary-had-a-little-lamb", "c-major-warm-up", "ode-to-joy", "twinkle-twinkle", "jingle-bells"]) {
    for (const hands of ["both", "R", "L"] as const) {
      const s = song(id);
      if (hands === "L" && !s.noteCount.L) continue;
      it(`follows a clean performance of ${id} (${hands})`, () => {
        const notes = perform(s.steps, s.qpm, hands);
        const { engine, wrong } = practise(s.steps, hands, notes, notes[notes.length - 1].t + 1.5);
        expect(wrong).toEqual([]);
        expect(engine.done).toBe(true);
      });
    }
  }

  it("keeps up with a clean performance step by step", () => {
    const s = song("ode-to-joy");
    const notes = perform(s.steps, s.qpm);
    const { advancedAt } = practise(s.steps, "both", notes, notes[notes.length - 1].t + 1.5);
    s.steps.forEach((step, i) => {
      const played = 300 + ticksToMs(step.time, s.qpm);
      expect(advancedAt[i] - played, `step ${i}`).toBeGreaterThan(0);
      expect(advancedAt[i] - played, `step ${i}`).toBeLessThan(260);
    });
  });

  it("catches a wrong note in a melody and waits for the right one", () => {
    const s = song("mary-had-a-little-lamb");
    // E D C … played as E D# (wrong) D C …
    const notes = [{ t: 0.3, midi: 64 }, { t: 1.0, midi: 63 }, { t: 1.7, midi: 62 }, { t: 2.4, midi: 60 }];
    const { engine, wrong } = practise(s.steps, "R", notes, 3.6);
    expect(wrong).toEqual([63]);
    expect(engine.pos).toBe(3);
    expect(engine.stepMistakes[1]).toBe(1);
  });

  it("does not advance on a repeated note until it is struck again", () => {
    const s = parseAbc("X:1\nL:1/4\nK:C\nE E E E");
    const { engine } = practise(s.steps, "R", [{ t: 0.3, midi: 64 }], 2.5);
    expect(engine.pos).toBe(1);
    const again = practise(s.steps, "R", [0.3, 0.8, 1.3].map((t) => ({ t, midi: 64 })), 2.5);
    expect(again.engine.pos).toBe(3);
  });

  it("waits when one hand is missing and flags a wrong note in a two-hand step", () => {
    const s = parseAbc("X:1\nL:1/4\nV:RH\nV:LH clef=bass\nK:C\n[V:RH] E G |\n[V:LH] C, C, |");
    const oneHand = practise(s.steps, "both", [{ t: 0.3, midi: 64 }], 2);
    expect(oneHand.engine.pos).toBe(0);
    expect([...oneHand.engine.hits]).toEqual([64]);
    expect(oneHand.wrong).toEqual([]);

    const slip = practise(s.steps, "both", [{ t: 0.3, midi: 48 }, { t: 0.3, midi: 65 }], 2);
    expect(slip.engine.pos).toBe(0);
    expect(slip.wrong).toEqual([65]);
  });

  it("rejects the right note in the wrong octave", () => {
    const s = parseAbc("X:1\nL:1/4\nK:C\nc D");
    const { engine, wrong } = practise(s.steps, "R", [{ t: 0.3, midi: 60 }], 2);
    expect(engine.pos).toBe(0);
    expect(wrong).toEqual([60]);
  });

  it("ignores silence and background noise", () => {
    const s = song("mary-had-a-little-lamb");
    const { engine, wrong } = practise(s.steps, "R", [], 3);
    expect(engine.pos).toBe(0);
    expect(wrong).toEqual([]);
  });
});
