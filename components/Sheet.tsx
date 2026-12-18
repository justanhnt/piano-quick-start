"use client";

import { useEffect, useRef } from "react";
import type { Hand } from "@/lib/abc/parse";

export interface SheetMark {
  charStart: number;
  hand: Hand;
}

interface Glyph {
  start: number;
  end: number;
  elems: SVGElement[];
}

/** Sheet music drawn by abcjs, with the notes to play now picked out per hand. */
/**
 * Blanks the title and composer lines without changing any character
 * positions, so the page heading is not printed a second time in the score.
 */
function withoutTitle(abc: string): string {
  return abc.replace(/^[TC]:.*$/gm, (line) => "%" + " ".repeat(line.length - 1));
}

export default function Sheet({ abc: source, now = [], doneBefore = 0, follow = true, hideTitle = false }: {
  abc: string;
  hideTitle?: boolean;
  now?: SheetMark[];
  /** notes starting before this source position are drawn as already played */
  doneBefore?: number;
  follow?: boolean;
}) {
  const abc = hideTitle ? withoutTitle(source) : source;
  const host = useRef<HTMLDivElement>(null);
  const glyphs = useRef<Glyph[]>([]);
  const latest = useRef({ now, doneBefore, follow });
  latest.current = { now, doneBefore, follow };

  const paint = () => {
    const { now, doneBefore, follow } = latest.current;
    let first: SVGElement | null = null;
    for (const g of glyphs.current) {
      const mark = now.find((m) => m.charStart >= g.start && m.charStart < g.end);
      for (const el of g.elems) {
        el.classList.toggle("now-R", mark?.hand === "R");
        el.classList.toggle("now-L", mark?.hand === "L");
        el.classList.toggle("played", !mark && g.start < doneBefore);
        if (mark && !first) first = el;
      }
    }
    if (follow && first && host.current) {
      const box = host.current.getBoundingClientRect();
      const r = first.getBoundingClientRect();
      if (r.top < box.top + 30 || r.bottom > box.bottom - 30) {
        host.current.scrollBy({ top: r.top - box.top - box.height / 3, behavior: "smooth" });
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    void import("abcjs").then((mod) => {
      const abcjs = mod.default ?? mod;
      if (cancelled || !host.current) return;
      const target = host.current.firstElementChild as HTMLElement;
      let tunes;
      try {
        tunes = abcjs.renderAbc(target, abc, {
          add_classes: true,
          responsive: "resize",
          staffwidth: 860,
          paddingtop: 6,
          paddingbottom: 6,
          paddingleft: 0,
          paddingright: 0,
        });
      } catch {
        target.textContent = "";
        return;
      }
      const found: Glyph[] = [];
      for (const line of tunes[0]?.lines ?? []) {
        for (const staff of line.staff ?? []) {
          for (const voice of staff.voices ?? []) {
            for (const el of voice as unknown as { el_type?: string; rest?: unknown; startChar?: number; endChar?: number; abselem?: { elemset?: SVGElement[] } }[]) {
              if (el.el_type !== "note" || el.rest || el.startChar === undefined || !el.abselem?.elemset) continue;
              found.push({ start: el.startChar, end: el.endChar ?? el.startChar + 1, elems: el.abselem.elemset });
            }
          }
        }
      }
      glyphs.current = found;
      paint();
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abc]);

  useEffect(paint);

  return (
    <div className="sheet" ref={host}>
      <div />
    </div>
  );
}
