"use client";

import type { Hand, StepNote } from "@/lib/abc/parse";
import { midiToName } from "@/lib/music";

// Right hand seen from above, thumb on the left. The left hand is its mirror.
const FINGERS = [
  { n: 1, x: 24, top: 104, bottom: 172, w: 25, tilt: -32 },
  { n: 2, x: 64, top: 34, bottom: 140, w: 23, tilt: -5 },
  { n: 3, x: 93, top: 16, bottom: 140, w: 23, tilt: 0 },
  { n: 4, x: 122, top: 30, bottom: 140, w: 23, tilt: 5 },
  { n: 5, x: 150, top: 62, bottom: 146, w: 21, tilt: 12 },
];

function HandDrawing({ hand, notes, hits, muted }: { hand: Hand; notes: StepNote[]; hits: Set<number>; muted: boolean }) {
  const flip = (x: number) => (hand === "L" ? 180 - x : x);
  const side = hand === "L" ? -1 : 1;
  const active = new Map<number, StepNote>();
  for (const n of notes) if (n.finger) active.set(n.finger, n);
  const resting = notes.length === 0;

  return (
    <div className={`hand hand-${hand}${muted ? " hand-muted" : ""}${resting ? " hand-rest" : ""}`}>
      <div className="hand-head">
        <span className="hand-name">{hand === "L" ? "Left hand" : "Right hand"}</span>
        <span className="hand-notes">
          {muted ? "not practised" : resting ? "rest" : notes.map((n) => (
            <b key={n.midi} className={hits.has(n.midi) ? "is-hit" : ""}>{midiToName(n.midi)}</b>
          ))}
        </span>
      </div>
      <svg viewBox="0 0 180 214" role="img" aria-label={
        resting ? `${hand === "L" ? "Left" : "Right"} hand rests`
          : `${hand === "L" ? "Left" : "Right"} hand plays ${notes.map((n) => `${midiToName(n.midi)}${n.finger ? ` with finger ${n.finger}` : ""}`).join(" and ")}`
      }>
        <rect className="palm" x={flip(46) - (hand === "L" ? 118 : 0)} y="112" width="118" height="92" rx="34" />
        {FINGERS.map((f) => {
          const note = active.get(f.n);
          const cx = flip(f.x);
          const cls = note ? (hits.has(note.midi) ? "finger finger-hit" : "finger finger-on") : "finger";
          return (
            <g key={f.n} transform={`rotate(${f.tilt * side} ${cx} ${f.bottom})`} className={cls}>
              <rect x={cx - f.w / 2} y={f.top} width={f.w} height={f.bottom - f.top} rx={f.w / 2} />
              <text x={cx} y={f.top + 19} textAnchor="middle">{f.n}</text>
            </g>
          );
        })}
      </svg>
      <p className="hand-tip">
        {muted ? "\u00a0" : resting ? "Keep it relaxed" : notes.map((n) =>
          n.finger ? `${FINGER_NAMES[n.finger]} (${n.finger}) on ${midiToName(n.midi)}` : `${midiToName(n.midi)}`,
        ).join(" + ")}
      </p>
    </div>
  );
}

const FINGER_NAMES = ["", "Thumb", "Index", "Middle", "Ring", "Little"];

export default function Hands({ notes, hits, show, children }: {
  notes: StepNote[];
  hits: Set<number>;
  show: "both" | Hand;
  children?: React.ReactNode;
}) {
  const drawing = (hand: Hand) => (
    <HandDrawing
      hand={hand}
      notes={show === "both" || show === hand ? notes.filter((n) => n.hand === hand) : []}
      hits={hits}
      muted={show !== "both" && show !== hand}
    />
  );
  return (
    <div className="hands">
      {drawing("L")}
      {children}
      {drawing("R")}
    </div>
  );
}
