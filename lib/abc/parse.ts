/**
 * A small ABC-notation reader that turns a tune into "steps" a learner plays
 * one at a time: every moment where at least one new note starts, with the
 * notes of both hands, their fingering and their position in the ABC source.
 *
 * Sheet rendering is done by abcjs; this parser exists so that hands, fingering
 * and timing are fully under our control (and testable on the server).
 *
 * Supported: headers T C M L Q K V, two (or more) voices via V: lines or inline
 * [V:..], notes with accidentals/octaves/lengths, rests, chords, ties, tuplets,
 * broken rhythm, key signatures and modes, bar-scoped accidentals, fingering
 * decorations !1!..!5!. Repeats are read straight through (not expanded).
 */

export const TICKS_PER_WHOLE = 20160;
export const TICKS_PER_QUARTER = TICKS_PER_WHOLE / 4;

export type Hand = "R" | "L";

export interface StepNote {
  midi: number;
  hand: Hand;
  /** 1 = thumb … 5 = little finger */
  finger?: number;
  /** true when the finger was worked out from nearby markings, not written in the ABC */
  fingerInferred?: boolean;
  ticks: number;
  charStart: number;
  charEnd: number;
}

export interface Step {
  index: number;
  /** start time in ticks from the beginning of the tune */
  time: number;
  /** 1-based bar number */
  bar: number;
  notes: StepNote[];
}

export interface ParsedSong {
  title: string;
  composer: string;
  meter: string;
  key: string;
  /** quarter notes per minute */
  qpm: number;
  steps: Step[];
  totalTicks: number;
  noteCount: { R: number; L: number };
  warnings: string[];
}

interface RawNote extends StepNote {
  time: number;
  bar: number;
  diatonic: number;
  voice: number;
}

interface VoiceState {
  id: string;
  index: number;
  props: string;
  time: number;
  bar: number;
  barStart: number;
  barAcc: Map<string, number>;
  ties: Map<number, RawNote>;
  tuplet: { left: number; num: number; den: number } | null;
  brokenNext: number;
  last: { notes: RawNote[]; dur: number } | null;
  fingers: number[];
}

const LETTER_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const LETTER_INDEX: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const MAJOR_FIFTHS: Record<string, number> = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, "C#": 7,
  F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7,
};
const MODE_SHIFT: Record<string, number> = {
  maj: 0, ion: 0, mix: -1, dor: -2, min: -3, aeo: -3, m: -3, phr: -4, loc: -5, lyd: 1,
};
const SHARP_ORDER = "FCGDAEB";
const FLAT_ORDER = "BEADGCF";

function keySignature(text: string): Record<string, number> {
  const sig: Record<string, number> = {};
  const m = /^\s*([A-G])([#b]?)\s*([A-Za-z]*)/.exec(text);
  if (!m) return sig;
  const tonic = m[1] + m[2];
  let mode = m[3].toLowerCase();
  if (mode === "m") mode = "m";
  else mode = mode.slice(0, 3);
  const shift = MODE_SHIFT[mode] ?? 0;
  const fifths = (MAJOR_FIFTHS[tonic] ?? 0) + shift;
  for (let i = 0; i < Math.abs(fifths) && i < 7; i++) {
    if (fifths > 0) sig[SHARP_ORDER[i]] = 1;
    else sig[FLAT_ORDER[i]] = -1;
  }
  return sig;
}

function parseFraction(text: string): [number, number] | null {
  const m = /(\d+)\s*\/\s*(\d+)/.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  const d = Number(m[2]);
  return d > 0 && n > 0 ? [n, d] : null;
}

function parseTempo(text: string): number | null {
  const withBeat = /(\d+)\s*\/\s*(\d+)\s*=\s*(\d+(?:\.\d+)?)/.exec(text);
  if (withBeat) {
    const beat = Number(withBeat[1]) / Number(withBeat[2]);
    return Number(withBeat[3]) * beat * 4;
  }
  const plain = /(?:^|[\s=])(\d+(?:\.\d+)?)\s*$/.exec(text.replace(/"[^"]*"/g, " ").trim());
  return plain ? Number(plain[1]) : null;
}

export class AbcError extends Error {}

export function parseAbc(abc: string): ParsedSong {
  const warnings: string[] = [];
  let title = "";
  let composer = "";
  let meter = "4/4";
  let meterFrac: [number, number] = [4, 4];
  let unit: [number, number] | null = null;
  let qpm: number | null = null;
  let keyText = "C";
  let keySig: Record<string, number> = {};
  let inBody = false;

  const voices: VoiceState[] = [];
  const raw: RawNote[] = [];
  let voice: VoiceState | null = null;

  const getVoice = (decl: string): VoiceState => {
    const m = /^\s*(\S+)\s*(.*)$/.exec(decl);
    const id = m ? m[1] : "1";
    const props = m ? m[2] : "";
    let v = voices.find((x) => x.id === id);
    if (!v) {
      v = {
        id, index: voices.length, props, time: 0, bar: 1, barStart: 0,
        barAcc: new Map(), ties: new Map(), tuplet: null, brokenNext: 1, last: null, fingers: [],
      };
      voices.push(v);
    } else if (props) {
      v.props += " " + props;
    }
    return v;
  };

  const unitTicks = () => {
    const u = unit ?? (meterFrac[0] / meterFrac[1] < 0.75 ? [1, 16] : [1, 8]);
    return (TICKS_PER_WHOLE * u[0]) / u[1];
  };

  const setMeter = (text: string) => {
    const t = text.trim();
    if (t === "C") { meter = "4/4"; meterFrac = [4, 4]; }
    else if (t === "C|") { meter = "2/2"; meterFrac = [2, 2]; }
    else {
      const f = parseFraction(t);
      if (f) { meter = `${f[0]}/${f[1]}`; meterFrac = f; }
    }
  };

  const applyField = (letter: string, value: string) => {
    switch (letter) {
      case "T": if (!title) title = value.trim(); break;
      case "C": if (!composer) composer = value.trim(); break;
      case "M": setMeter(value); break;
      case "L": { const f = parseFraction(value); if (f) unit = f; break; }
      case "Q": { const q = parseTempo(value); if (q && qpm === null) qpm = q; break; }
      case "K":
        keyText = value.trim().split(/\s+/)[0] || "C";
        keySig = keySignature(value);
        if (inBody && voice) voice.barAcc.clear();
        inBody = true;
        break;
      case "V": voice = getVoice(value); break;
    }
  };

  const readLength = (text: string, i: number): { mult: number; next: number } => {
    const m = /^(\d*)(\/*)(\d*)/.exec(text.slice(i, i + 12))!;
    let mult = m[1] ? Number(m[1]) : 1;
    if (m[2]) mult /= m[3] ? Number(m[3]) * Math.pow(2, m[2].length - 1) : Math.pow(2, m[2].length);
    return { mult, next: i + (m[2] ? m[0].length : m[1].length) };
  };

  const readPitch = (text: string, i: number, v: VoiceState) => {
    const m = /^(\^\^|\^|__|_|=)?([A-Ga-g])([,']*)/.exec(text.slice(i, i + 16));
    if (!m) return null;
    const letter = m[2].toUpperCase();
    let octave = m[2] === letter ? 4 : 5;
    for (const c of m[3]) octave += c === "," ? -1 : 1;
    const accKey = letter + octave;
    let acc: number;
    if (m[1]) {
      acc = m[1] === "^^" ? 2 : m[1] === "^" ? 1 : m[1] === "__" ? -2 : m[1] === "_" ? -1 : 0;
      v.barAcc.set(accKey, acc);
    } else {
      acc = v.barAcc.get(accKey) ?? keySig[letter] ?? 0;
    }
    return {
      midi: 12 * (octave + 1) + LETTER_SEMITONE[letter] + acc,
      diatonic: octave * 7 + LETTER_INDEX[letter],
      next: i + m[0].length,
    };
  };

  /** Adds a note/chord/rest group to the current voice. */
  const commit = (
    v: VoiceState,
    pitches: { midi: number; diatonic: number; start: number; end: number; finger?: number; tie: boolean }[],
    mult: number,
  ) => {
    let dur = unitTicks() * mult * v.brokenNext;
    v.brokenNext = 1;
    if (v.tuplet) {
      dur = (dur * v.tuplet.num) / v.tuplet.den;
      if (--v.tuplet.left <= 0) v.tuplet = null;
    }
    dur = Math.round(dur);
    const group: RawNote[] = [];
    const nextTies = new Map<number, RawNote>();
    for (const p of pitches) {
      const tied = v.ties.get(p.midi);
      let note: RawNote;
      if (tied) {
        tied.ticks += dur;
        note = tied;
      } else {
        note = {
          midi: p.midi, hand: "R", finger: p.finger, ticks: dur,
          charStart: p.start, charEnd: p.end, time: v.time, bar: v.bar,
          diatonic: p.diatonic, voice: v.index,
        };
        raw.push(note);
        group.push(note);
      }
      if (p.tie) nextTies.set(p.midi, note);
    }
    v.ties = nextTies;
    v.last = { notes: group, dur };
    v.time += dur;
    v.fingers = [];
  };

  const parseMusic = (text: string, base: number) => {
    if (!voice) voice = getVoice("1");
    let v: VoiceState = voice;
    let i = 0;
    const n = text.length;
    while (i < n) {
      const c = text[i];
      if (c === "%") break;
      if (c === " " || c === "\t" || c === "\\" || c === "\r") { i++; continue; }
      if (c === '"') { const j = text.indexOf('"', i + 1); i = j < 0 ? n : j + 1; continue; }
      if (c === "!" || c === "+") {
        const j = text.indexOf(c, i + 1);
        if (j < 0) { i++; continue; }
        const name = text.slice(i + 1, j);
        if (/^[1-5]$/.test(name)) v.fingers.push(Number(name));
        i = j + 1;
        continue;
      }
      if (c === "{") { const j = text.indexOf("}", i + 1); i = j < 0 ? n : j + 1; continue; }
      if (c === "[") {
        const field = /^\[([A-Za-z]):([^\]]*)\]/.exec(text.slice(i));
        if (field) {
          applyField(field[1], field[2]);
          if (field[1] === "V" && voice) v = voice;
          i += field[0].length;
          continue;
        }
        const next = text[i + 1];
        if (next === "|" || next === undefined) { i++; continue; }
        if (/[0-9]/.test(next)) { i++; while (i < n && /[0-9,\-]/.test(text[i])) i++; continue; }
        // chord
        const close = text.indexOf("]", i + 1);
        if (close < 0) { warnings.push(`Unclosed chord at character ${base + i}`); i++; continue; }
        const outerFingers = v.fingers;
        v.fingers = [];
        const pitches: Parameters<typeof commit>[1] = [];
        let j = i + 1;
        let innerMult = 1;
        while (j < close) {
          const ch = text[j];
          if (ch === "!") {
            const k = text.indexOf("!", j + 1);
            if (k < 0 || k > close) { j++; continue; }
            const name = text.slice(j + 1, k);
            if (/^[1-5]$/.test(name)) v.fingers.push(Number(name));
            j = k + 1;
            continue;
          }
          const p = readPitch(text, j, v);
          if (!p) { j++; continue; }
          const len = readLength(text, p.next);
          innerMult = len.mult;
          let end = len.next;
          let tie = false;
          if (text[end] === "-") { tie = true; end++; }
          pitches.push({ midi: p.midi, diatonic: p.diatonic, start: base + j, end: base + end, finger: v.fingers.shift(), tie });
          j = end;
        }
        const len = readLength(text, close + 1);
        let end = len.next;
        if (text[end] === "-") { for (const p of pitches) p.tie = true; end++; }
        pitches.forEach((p, k) => { if (p.finger === undefined) p.finger = outerFingers[k]; });
        if (pitches.length) commit(v, pitches, len.mult * innerMult);
        i = end;
        continue;
      }
      if (c === "|" || c === ":" || c === "]") {
        let j = i;
        while (j < n && (text[j] === "|" || text[j] === ":" || text[j] === "]" || (text[j] === "[" && text[j + 1] === "|"))) j++;
        while (j < n && /[0-9,\-]/.test(text[j])) j++; // ending numbers such as |1 and :|2
        if (j === i) j = i + 1;
        if (v.time > v.barStart) { v.bar++; v.barStart = v.time; }
        v.barAcc.clear();
        i = j;
        continue;
      }
      if (c === "(") {
        const t = /^\((\d)(?::(\d?))?(?::(\d?))?/.exec(text.slice(i, i + 8));
        if (t) {
          const p = Number(t[1]);
          const q = t[2] ? Number(t[2]) : p === 2 || p === 4 || p === 8 ? 3 : 2;
          const r = t[3] ? Number(t[3]) : p;
          v.tuplet = { left: r, num: q, den: p };
          i += t[0].length;
        } else i++;
        continue;
      }
      if (c === ">" || c === "<") {
        let k = 0;
        while (text[i + k] === c) k++;
        const small = 1 / Math.pow(2, k);
        const prevFactor = c === ">" ? 2 - small : small;
        const nextFactor = c === ">" ? small : 2 - small;
        if (v.last) {
          const delta = Math.round(v.last.dur * prevFactor) - v.last.dur;
          for (const note of v.last.notes) note.ticks += delta;
          v.time += delta;
          v.brokenNext = nextFactor;
        }
        i += k;
        continue;
      }
      if (c === "z" || c === "x") {
        const len = readLength(text, i + 1);
        commit(v, [], len.mult);
        i = len.next;
        continue;
      }
      if (c === "Z" || c === "X") {
        const len = readLength(text, i + 1);
        const barTicks = (TICKS_PER_WHOLE * meterFrac[0]) / meterFrac[1];
        commit(v, [], (len.mult * barTicks) / unitTicks());
        i = len.next;
        continue;
      }
      const p = readPitch(text, i, v);
      if (p) {
        const len = readLength(text, p.next);
        let end = len.next;
        let tie = false;
        if (text[end] === "-") { tie = true; end++; }
        const finger = v.fingers[0];
        commit(v, [{ midi: p.midi, diatonic: p.diatonic, start: base + i, end: base + end, finger, tie }], len.mult);
        i = end;
        continue;
      }
      i++; // slurs, shorthand decorations and anything else we don't need
    }
  };

  let offset = 0;
  for (const line of abc.split("\n")) {
    const base = offset;
    offset += line.length + 1;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("%")) continue;
    const field = /^([A-Za-z]):(.*)$/.exec(trimmed);
    if (field) {
      const value = field[2].replace(/%.*$/, "");
      if (inBody && !"VKMLQ".includes(field[1])) continue; // lyrics etc.
      applyField(field[1], value);
      continue;
    }
    if (!inBody) continue;
    parseMusic(line, base);
  }

  if (!inBody) throw new AbcError("The tune needs a K: (key) line before the notes, for example K:C.");
  if (raw.length === 0) throw new AbcError("No notes were found after the K: line.");

  // Which hand plays each voice.
  const used = voices.filter((v) => raw.some((r) => r.voice === v.index));
  const handOf = new Map<number, Hand>();
  used.forEach((v, order) => {
    const label = `${v.id} ${v.props}`.toLowerCase();
    let hand: Hand;
    if (/\b(lh|left)\b|name="?(lh|left)/.test(label)) hand = "L";
    else if (/\b(rh|right)\b|name="?(rh|right)/.test(label)) hand = "R";
    else if (/clef=("?)bass/.test(label)) hand = "L";
    else if (/clef=("?)treble/.test(label)) hand = "R";
    else hand = order === 0 ? "R" : "L";
    handOf.set(v.index, hand);
  });
  if (used.length > 2) warnings.push("More than two voices: extra voices are assigned to a hand by clef or order.");
  for (const r of raw) r.hand = handOf.get(r.voice) ?? "R";

  raw.sort((a, b) => a.time - b.time || a.midi - b.midi);
  inferFingering(raw);

  const steps: Step[] = [];
  for (const r of raw) {
    let step = steps[steps.length - 1];
    if (!step || step.time !== r.time) {
      step = { index: steps.length, time: r.time, bar: r.bar, notes: [] };
      steps.push(step);
    }
    if (step.notes.some((x) => x.midi === r.midi)) continue;
    const { midi, hand, finger, fingerInferred, ticks, charStart, charEnd } = r;
    const note: StepNote = { midi, hand, ticks, charStart, charEnd };
    if (finger !== undefined) note.finger = finger;
    if (fingerInferred) note.fingerInferred = true;
    step.notes.push(note);
  }

  const noteCount = { R: 0, L: 0 };
  for (const s of steps) for (const x of s.notes) noteCount[x.hand]++;

  return {
    title: title || "Untitled",
    composer,
    meter,
    key: keyText,
    qpm: qpm ?? 100,
    steps,
    totalTicks: Math.max(...voices.map((v) => v.time), 0),
    noteCount,
    warnings,
  };
}

/**
 * Fills in fingers that are not written out. Each hand remembers which finger
 * sits on which note; an unmarked note reuses that, or is reached by counting
 * note-steps from the nearest remembered note (a five-finger position). A
 * written finger that contradicts the remembered position means the hand moved.
 */
function inferFingering(notes: RawNote[]) {
  for (const hand of ["R", "L"] as const) {
    const memory = new Map<number, { finger: number; diatonic: number }>();
    for (const note of notes) {
      if (note.hand !== hand) continue;
      if (note.finger !== undefined) {
        const known = memory.get(note.midi);
        const clash = [...memory.entries()].some(([m, k]) => m !== note.midi && k.finger === note.finger);
        if ((known && known.finger !== note.finger) || clash) memory.clear();
        memory.set(note.midi, { finger: note.finger, diatonic: note.diatonic });
        continue;
      }
      const known = memory.get(note.midi);
      if (known) {
        note.finger = known.finger;
        note.fingerInferred = true;
        continue;
      }
      let best: { finger: number; diatonic: number } | null = null;
      for (const k of memory.values()) {
        if (!best || Math.abs(k.diatonic - note.diatonic) < Math.abs(best.diatonic - note.diatonic)) best = k;
      }
      if (!best) continue;
      const distance = note.diatonic - best.diatonic;
      const finger = hand === "R" ? best.finger + distance : best.finger - distance;
      if (finger >= 1 && finger <= 5 && ![...memory.values()].some((k) => k.finger === finger)) {
        note.finger = finger;
        note.fingerInferred = true;
        memory.set(note.midi, { finger, diatonic: note.diatonic });
      }
    }
  }
}

export function ticksToMs(ticks: number, qpm: number): number {
  return (ticks / TICKS_PER_QUARTER) * (60000 / qpm);
}
