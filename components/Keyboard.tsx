"use client";

import { isBlackKey, midiToName } from "@/lib/music";
import type { Hand } from "@/lib/abc/parse";

export interface KeyTarget {
  midi: number;
  hand: Hand;
  finger?: number;
  hit: boolean;
}

export default function Keyboard({ low, high, targets, wrong, onPress, anyOctave }: {
  low: number;
  high: number;
  targets: KeyTarget[];
  wrong: number | null;
  onPress: (midi: number) => void;
  anyOctave?: boolean;
}) {
  const whites: number[] = [];
  for (let m = low; m <= high; m++) if (!isBlackKey(m)) whites.push(m);
  const width = 100 / whites.length;

  const key = (midi: number, black: boolean, left?: number) => {
    const target = targets.find((t) => t.midi === midi);
    const ghost = !target && anyOctave ? targets.find((t) => (t.midi - midi) % 12 === 0 && !t.hit) : undefined;
    const classes = ["key", black ? "key-black" : "key-white"];
    if (target) classes.push(target.hit ? "key-hit" : `key-${target.hand}`);
    else if (ghost) classes.push(`key-ghost-${ghost.hand}`);
    if (wrong === midi) classes.push("key-wrong");
    const label = target
      ? `${midiToName(midi)}, ${target.hand === "R" ? "right" : "left"} hand${target.finger ? `, finger ${target.finger}` : ""}`
      : midiToName(midi);
    return (
      <button
        key={midi}
        type="button"
        className={classes.join(" ")}
        style={black ? { left: `${left}%`, width: `${width * 0.62}%` } : { width: `${width}%` }}
        aria-label={label}
        onPointerDown={(e) => { e.preventDefault(); onPress(midi); }}
      >
        {target && !target.hit && (
          <span className="key-badge">{target.finger ?? (target.hand === "R" ? "R" : "L")}</span>
        )}
        {target?.hit && <span className="key-badge">✓</span>}
        {!black && (midi % 12 === 0 || target) && <span className="key-name">{midiToName(midi)}</span>}
      </button>
    );
  };

  const blacks: React.ReactNode[] = [];
  whites.forEach((w, i) => {
    const b = w + 1;
    if (b <= high && isBlackKey(b)) blacks.push(key(b, true, (i + 1) * width - width * 0.31));
  });

  return (
    <div className="keyboard" role="group" aria-label="Piano keyboard">
      {whites.map((w) => key(w, false))}
      {blacks}
    </div>
  );
}
