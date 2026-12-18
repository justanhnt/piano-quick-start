import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { parseAbc, TICKS_PER_QUARTER } from "../lib/abc/parse";

const Q = TICKS_PER_QUARTER;

describe("parseAbc", () => {
  it("reads pitches, octaves and lengths", () => {
    const s = parseAbc("X:1\nT:t\nM:4/4\nL:1/4\nK:C\nC D2 e/ c'/ | G,4 |]");
    expect(s.steps.map((x) => x.notes[0].midi)).toEqual([60, 62, 76, 84, 55]);
    expect(s.steps.map((x) => x.time)).toEqual([0, Q, 3 * Q, 3.5 * Q, 4 * Q]);
    expect(s.steps.map((x) => x.bar)).toEqual([1, 1, 1, 1, 2]);
  });

  it("applies key signatures and bar-scoped accidentals", () => {
    const s = parseAbc("X:1\nL:1/4\nK:G\nF ^C C =F | F C |");
    expect(s.steps.map((x) => x.notes[0].midi)).toEqual([66, 61, 61, 65, 66, 60]);
    expect(parseAbc("X:1\nL:1/4\nK:Dm\nB").steps[0].notes[0].midi).toBe(70);
    expect(parseAbc("X:1\nL:1/4\nK:Eb\nA B E").steps.map((x) => x.notes[0].midi)).toEqual([68, 70, 63]);
  });

  it("handles chords, ties, rests, broken rhythm and triplets", () => {
    const s = parseAbc("X:1\nL:1/4\nK:C\n[CEG]2 z C- | C D>E (3FGA |");
    expect(s.steps[0].notes.map((n) => n.midi)).toEqual([60, 64, 67]);
    const tied = s.steps[1].notes[0];
    expect(tied.ticks).toBe(2 * Q);
    expect(s.steps.map((x) => x.time)).toEqual([0, 3 * Q, 5 * Q, 6.5 * Q, 7 * Q, 7 * Q + (2 * Q) / 3, 7 * Q + (4 * Q) / 3].map(Math.round));
  });

  it("assigns hands by voice and merges simultaneous notes", () => {
    const s = parseAbc("X:1\nL:1/4\nV:RH clef=treble\nV:LH clef=bass\nK:C\n[V:RH] E F G2 |\n[V:LH] C,2 G,2 |");
    expect(s.steps.length).toBe(3);
    expect(s.steps[0].notes.map((n) => [n.midi, n.hand])).toEqual([[48, "L"], [64, "R"]]);
    expect(s.steps[1].notes.map((n) => n.hand)).toEqual(["R"]);
    expect(s.steps[2].notes.map((n) => n.midi)).toEqual([55, 67]);
  });

  it("reads fingering and fills in the rest of the hand position", () => {
    const s = parseAbc("X:1\nL:1/4\nK:C\n!1!C D E !1!F G A B c");
    expect(s.steps.map((x) => x.notes[0].finger)).toEqual([1, 2, 3, 1, 2, 3, 4, 5]);
    expect(s.steps[1].notes[0].fingerInferred).toBe(true);
    const left = parseAbc("X:1\nL:1/4\nV:LH clef=bass\nK:C\n!5!C, D, E, F, G, [!5!C,!1!G,]");
    expect(left.steps.slice(0, 5).map((x) => x.notes[0].finger)).toEqual([5, 4, 3, 2, 1]);
    expect(left.steps[5].notes.map((n) => n.finger)).toEqual([5, 1]);
  });

  it("records where each note sits in the source", () => {
    const abc = "X:1\nL:1/4\nK:C\n!3!E ^F2";
    const s = parseAbc(abc);
    expect(abc.slice(s.steps[0].notes[0].charStart, s.steps[0].notes[0].charEnd)).toBe("E");
    expect(abc.slice(s.steps[1].notes[0].charStart, s.steps[1].notes[0].charEnd)).toBe("^F2");
  });

  it("rejects tunes without a key or notes", () => {
    expect(() => parseAbc("X:1\nT:x\nCDE")).toThrow();
    expect(() => parseAbc("X:1\nK:C\n")).toThrow();
  });

  // This is the check a pull request has to pass to add a song.
  it("can read every song in data/songs", () => {
    const files = readdirSync("data/songs");
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(file, "song files are named like my-song.abc").toMatch(/^[a-z0-9][a-z0-9-]{0,80}\.abc$/);
      const abc = readFileSync(`data/songs/${file}`, "utf8");
      expect(/^T:\s*\S/m.test(abc), `${file} needs a title line (T:)`).toBe(true);
      const s = parseAbc(abc);
      expect(s.warnings, file).toEqual([]);
      expect(s.steps.length, file).toBeGreaterThan(0);
    }
  });

  it("gives every note of the starter songs a finger and fills every bar", () => {
    for (const id of ["c-major-warm-up", "mary-had-a-little-lamb", "ode-to-joy", "twinkle-twinkle", "jingle-bells"]) {
      const s = parseAbc(readFileSync(`data/songs/${id}.abc`, "utf8"));
      expect(s.totalTicks % (4 * Q), id).toBe(0);
      for (const step of s.steps) for (const n of step.notes) expect(n.finger, `${id} bar ${step.bar}`).toBeGreaterThan(0);
    }
  });

  it("gives Twinkle its usual fingering", () => {
    const s = parseAbc(readFileSync("data/songs/twinkle-twinkle.abc", "utf8"));
    const rh = s.steps.flatMap((x) => x.notes.filter((n) => n.hand === "R").map((n) => n.finger)).slice(0, 14);
    expect(rh).toEqual([1, 1, 4, 4, 5, 5, 4, 4, 4, 3, 3, 2, 2, 1]);
  });
});
