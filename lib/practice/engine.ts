import type { Step, StepNote } from "../abc/parse";

export type HandMode = "both" | "R" | "L";

export interface EngineOptions {
  hands: HandMode;
  /** accept the right note name in any octave (handy on short keyboards) */
  anyOctave: boolean;
}

export type NoteResult = "hit" | "advance" | "done" | "wrong" | "duplicate" | "idle";

/**
 * Wait-mode practice: the song stands still on the current step until every
 * note of that step has been played. Wrong notes are counted, never advanced.
 */
export class PracticeEngine {
  readonly steps: Step[];
  pos = 0;
  hits = new Set<number>();
  mistakes = 0;
  stepMistakes: number[];
  lastWrong: number | null = null;

  constructor(allSteps: Step[], private options: EngineOptions) {
    this.steps = allSteps
      .map((s) => ({ ...s, notes: s.notes.filter((n) => options.hands === "both" || n.hand === options.hands) }))
      .filter((s) => s.notes.length > 0);
    this.stepMistakes = new Array(this.steps.length).fill(0);
  }

  get done(): boolean {
    return this.pos >= this.steps.length;
  }

  get current(): Step | undefined {
    return this.steps[this.pos];
  }

  get previous(): Step | undefined {
    return this.steps[this.pos - 1];
  }

  /** Notes of the current step that still have to be played. */
  remaining(): StepNote[] {
    return (this.current?.notes ?? []).filter((n) => !this.hits.has(n.midi));
  }

  private matches(note: StepNote, midi: number): boolean {
    return this.options.anyOctave ? (note.midi - midi) % 12 === 0 : note.midi === midi;
  }

  noteOn(midi: number): NoteResult {
    const step = this.current;
    if (!step) return "idle";
    const target = step.notes.find((n) => !this.hits.has(n.midi) && this.matches(n, midi));
    if (!target) {
      if (step.notes.some((n) => this.matches(n, midi))) return "duplicate";
      return this.wrong(midi);
    }
    this.lastWrong = null;
    this.hits.add(target.midi);
    if (this.hits.size < step.notes.length) return "hit";
    this.pos++;
    this.hits = new Set();
    return this.done ? "done" : "advance";
  }

  wrong(midi: number): NoteResult {
    if (this.done) return "idle";
    this.mistakes++;
    this.stepMistakes[this.pos]++;
    this.lastWrong = midi;
    return "wrong";
  }

  goto(pos: number) {
    this.pos = Math.max(0, Math.min(this.steps.length, pos));
    this.hits = new Set();
    this.lastWrong = null;
  }

  restart() {
    this.goto(0);
    this.mistakes = 0;
    this.stepMistakes.fill(0);
  }

  /** Share of steps played without a single wrong note, 0..100. */
  accuracy(): number {
    const played = Math.min(this.pos, this.steps.length);
    if (!played) return 100;
    let clean = 0;
    for (let i = 0; i < played; i++) if (this.stepMistakes[i] === 0) clean++;
    return Math.round((clean / played) * 100);
  }
}
