"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { parseAbc, ticksToMs, TICKS_PER_QUARTER, TICKS_PER_WHOLE, type Step } from "@/lib/abc/parse";
import type { Frame } from "@/lib/audio/analyze";
import { startMic, type MicHandle } from "@/lib/audio/mic";
import { playClick, playNote } from "@/lib/audio/synth";
import { midiToName } from "@/lib/music";
import { PracticeEngine, type HandMode, type NoteResult } from "@/lib/practice/engine";
import { MicMatcher } from "@/lib/practice/matcher";
import type { Song } from "@/lib/songs/store";
import Hands from "./Hands";
import Keyboard, { type KeyTarget } from "./Keyboard";
import Sheet from "./Sheet";

type MicState = "off" | "starting" | "on" | "blocked";
type MidiState = "off" | "on" | "none" | "unsupported";
/** follow = the song runs at a set pace and you play along; practice = it waits and listens */
type Mode = "follow" | "practice";

const HAND_LABEL: Record<HandMode, string> = { both: "Both hands", L: "Left hand", R: "Right hand" };

export default function Practice({ song }: { song: Song }) {
  const parsed = useMemo(() => parseAbc(song.abc), [song.abc]);
  const available: HandMode[] = parsed.noteCount.R && parsed.noteCount.L ? ["both", "L", "R"] : parsed.noteCount.L ? ["L"] : ["R"];

  const [mode, setMode] = useState<Mode>("follow");
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [hands, setHands] = useState<HandMode>(available[0]);
  const [anyOctave, setAnyOctave] = useState(false);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const engine = useMemo(() => new PracticeEngine(parsed.steps, { hands, anyOctave }), [parsed, hands, anyOctave]);
  const engineRef = useRef(engine);
  engineRef.current = engine;

  const matcher = useRef<MicMatcher | null>(null);
  if (!matcher.current) matcher.current = new MicMatcher();
  const syncMatcher = useCallback(() => {
    const e = engineRef.current;
    matcher.current!.setStep(e.current?.notes.map((n) => n.midi) ?? [], e.previous?.notes.map((n) => n.midi) ?? []);
  }, []);
  useEffect(() => {
    matcher.current!.reset();
    syncMatcher();
  }, [engine, syncMatcher]);

  const [feedback, setFeedback] = useState<{ result: NoteResult; midi: number; n: number } | null>(null);
  const feedbackCount = useRef(0);
  const muteUntil = useRef(0);

  const play = useCallback((midi: number, kind: "note" | "wrong") => {
    if (modeRef.current !== "practice") return;
    const e = engineRef.current;
    const before = e.pos;
    const result = kind === "note" ? e.noteOn(midi) : e.wrong(midi);
    if (result === "idle" || result === "duplicate") return;
    if (e.pos !== before) syncMatcher();
    setFeedback({ result, midi, n: ++feedbackCount.current });
    bump();
  }, [syncMatcher]);

  const move = (pos: number) => {
    engine.goto(pos);
    matcher.current!.reset();
    syncMatcher();
    setFeedback(null);
    bump();
  };

  // ---- microphone ----
  const [mic, setMic] = useState<MicState>("off");
  const micHandle = useRef<MicHandle | null>(null);
  const meter = useRef<HTMLSpanElement>(null);
  const [heard, setHeard] = useState<number | null>(null);
  const heardRef = useRef<number | null>(null);
  const wasMuted = useRef(false);

  const onFrame = useCallback((frame: Frame) => {
    if (meter.current) meter.current.style.transform = `scaleX(${Math.min(1, Math.sqrt(frame.rms) * 2.2).toFixed(3)})`;
    if (modeRef.current !== "practice" || performance.now() < muteUntil.current) {
      wasMuted.current = true;
      return;
    }
    if (wasMuted.current) {
      wasMuted.current = false;
      matcher.current!.reset();
      syncMatcher();
    }
    const note = frame.mono && frame.mono.clarity >= 0.88 ? frame.mono.midi : null;
    if (note !== heardRef.current && (note !== null || frame.silent)) {
      heardRef.current = note;
      setHeard(note);
    }
    for (const ev of matcher.current!.push(frame)) play(ev.midi, ev.type);
  }, [play, syncMatcher]);

  const toggleMic = async () => {
    if (mic === "on") {
      micHandle.current?.stop();
      micHandle.current = null;
      setMic("off");
      setHeard(null);
      return;
    }
    setMic("starting");
    try {
      matcher.current!.reset();
      syncMatcher();
      micHandle.current = await startMic(onFrame);
      setMic("on");
    } catch {
      setMic("blocked");
    }
  };
  useEffect(() => () => { micHandle.current?.stop(); }, []);

  // ---- MIDI keyboard ----
  const [midi, setMidi] = useState<MidiState>("off");
  const midiAccess = useRef<MIDIAccess | null>(null);
  const connectMidi = async () => {
    if (!("requestMIDIAccess" in navigator)) return setMidi("unsupported");
    try {
      const access = await navigator.requestMIDIAccess();
      midiAccess.current = access;
      const attach = () => {
        let count = 0;
        access.inputs.forEach((input) => {
          count++;
          input.onmidimessage = (msg) => {
            const d = msg.data;
            if (d && (d[0] & 0xf0) === 0x90 && d[2] > 0) play(d[1], "note");
          };
        });
        setMidi(count ? "on" : "none");
      };
      access.onstatechange = attach;
      attach();
    } catch {
      setMidi("unsupported");
    }
  };
  useEffect(() => () => {
    midiAccess.current?.inputs.forEach((input) => { input.onmidimessage = null; });
  }, []);

  // ---- follow mode: the song runs at a chosen pace ----
  const [pace, setPace] = useState(() => Math.max(30, Math.round((parsed.qpm * 0.7) / 5) * 5));
  const [withSound, setWithSound] = useState(true);
  const [withClick, setWithClick] = useState(true);
  const [followPos, setFollowPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [countIn, setCountIn] = useState<number | null>(null);
  const live = useRef({ pace, withSound, withClick });
  live.current = { pace, withSound, withClick };
  const clock = useRef<{ timer: number } | null>(null);

  const [beatsPerBar, beatUnit] = song.meter.split("/").map(Number);
  const beatTicks = TICKS_PER_WHOLE / (beatUnit || 4);
  const barTicks = beatTicks * (beatsPerBar || 4);

  const stopFollow = useCallback(() => {
    if (clock.current) window.clearInterval(clock.current.timer);
    clock.current = null;
    setPlaying(false);
    setCountIn(null);
  }, []);

  const startFollow = () => {
    const steps = engine.steps;
    if (!steps.length) return;
    const from = Math.min(followPos, steps.length - 1);
    const startTick = steps[from].time;
    // one bar of clicks before the first note, on the song's own beat grid
    let tick = startTick - barTicks;
    let nextBeat = Math.ceil(tick / beatTicks - 1e-9) * beatTicks;
    let nextStep = from;
    let last = performance.now();
    const end = steps[steps.length - 1].time + Math.max(...steps[steps.length - 1].notes.map((n) => n.ticks));
    const run = () => {
      const now = performance.now();
      tick += ((now - last) * live.current.pace * TICKS_PER_QUARTER) / 60000;
      last = now;
      while (nextBeat <= tick) {
        const counting = nextBeat < startTick;
        const inBar = ((nextBeat % barTicks) + barTicks) % barTicks;
        if (counting || live.current.withClick) playClick(inBar === 0);
        if (counting) setCountIn(Math.round((startTick - nextBeat) / beatTicks));
        nextBeat += beatTicks;
      }
      while (nextStep < steps.length && steps[nextStep].time <= tick) {
        setCountIn(null);
        setFollowPos(nextStep);
        if (live.current.withSound) {
          for (const n of steps[nextStep].notes) playNote(n.midi, ticksToMs(n.ticks, live.current.pace) / 1000);
        }
        nextStep++;
      }
      if (tick >= end) {
        stopFollow();
        setFollowPos(0);
      }
    };
    clock.current = { timer: window.setInterval(run, 20) };
    setPlaying(true);
    run();
  };

  useEffect(() => {
    stopFollow();
    setFollowPos(0);
  }, [engine, stopFollow]);
  useEffect(() => stopFollow, [stopFollow]);

  const switchMode = (next: Mode) => {
    if (next === mode) return;
    stopFollow();
    if (next === "follow" && mic === "on") void toggleMic();
    setFeedback(null);
    setMode(next);
  };
  const following = mode === "follow";

  // ---- what to show ----
  const shown: Step | undefined = following ? engine.steps[followPos] : engine.current;
  const hits = following ? new Set<number>() : engine.hits;
  const targets: KeyTarget[] = (shown?.notes ?? []).map((n) => ({ midi: n.midi, hand: n.hand, finger: n.finger, hit: hits.has(n.midi) }));
  const wrong = !following && feedback?.result === "wrong" ? engine.lastWrong : null;

  const [low, high] = useMemo(() => {
    let min = 127;
    let max = 0;
    for (const s of parsed.steps) for (const n of s.notes) { min = Math.min(min, n.midi); max = Math.max(max, n.midi); }
    let lo = Math.floor((min - 1) / 12) * 12;
    let hi = Math.ceil((max + 2) / 12) * 12 - 1;
    while (hi - lo + 1 < 36) { if (hi - max <= min - lo) hi += 12; else lo -= 12; }
    return [Math.max(21, lo), Math.min(108, hi)];
  }, [parsed]);

  const pressKey = (m: number) => {
    playNote(m, 0.7);
    if (following) return;
    muteUntil.current = performance.now() + 700;
    play(m, "note");
  };

  const total = engine.steps.length;
  const position = following ? followPos : Math.min(engine.pos, total);
  const remaining = engine.remaining();
  let message = "";
  if (following) {
    message = countIn !== null ? `Get ready… ${countIn}`
      : playing ? "Play along — each key lights up when it is due."
      : "Set your pace, press Play, and follow the lit keys. Nothing is marked here.";
  } else if (feedback?.result === "wrong") {
    message = `That was ${midiToName(feedback.midi)} — find ${remaining.map((n) => midiToName(n.midi)).join(" and ")}.`;
  } else if (feedback?.result === "hit") {
    message = `Good. Now add ${remaining.map((n) => `${midiToName(n.midi)} (${n.hand === "R" ? "right" : "left"} hand)`).join(" and ")}.`;
  } else if (feedback?.result === "advance") message = "Yes! Next one.";
  else if (shown && shown.notes.length > 1) message = "Play these together.";
  else if (shown) message = mic === "on" || midi === "on" ? "Play this note on your piano." : "Play this note — on your piano with the microphone on, or tap the key below.";

  const trouble = useMemo(() => {
    if (!engine.done) return [];
    const bars = new Map<number, { count: number; first: number }>();
    engine.steps.forEach((s, i) => {
      const k = engine.stepMistakes[i];
      if (!k) return;
      const b = bars.get(s.bar) ?? { count: 0, first: i };
      b.count += k;
      bars.set(s.bar, b);
    });
    return [...bars.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, engine.done]);

  const notice = following ? ""
    : mic === "blocked" ? "The microphone is not available. Allow it for this page in your browser, or tap the keys."
    : midi === "none" ? "No MIDI keyboard found yet. Plug one in and it connects by itself."
    : midi === "unsupported" ? "This browser cannot use MIDI keyboards. The microphone works everywhere."
    : "";

  // Everything sits in one screen: header, controls, sheet beside the step
  // panel, and the keyboard along the bottom. Only the sheet scrolls.
  return (
    <div className="practice">
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={position} aria-label="Song progress">
        <span style={{ width: `${(position / Math.max(1, total)) * 100}%` }} />
      </div>

      <div className="practice-head">
        <div className="head-title">
          <Link href="/" className="back" aria-label="All songs">←</Link>
          <div>
            <h1>{song.title}</h1>
            <p className="byline">
              {song.composer && <>{song.composer} · </>}{song.meter} · key of {song.key} · ♩ = {song.qpm}
            </p>
          </div>
        </div>
        {available.length > 1 && (
          <div className="segmented" role="group" aria-label="Which hands">
            {available.map((h) => (
              <button key={h} type="button" className={`seg seg-${h}`} aria-pressed={hands === h} onClick={() => { setHands(h); setFeedback(null); }}>
                {HAND_LABEL[h]}
              </button>
            ))}
          </div>
        )}
        <div className="modes" role="group" aria-label="Mode">
          <button type="button" className="mode" aria-pressed={following} onClick={() => switchMode("follow")} title="The song runs at your pace. Watch the keys and play with it.">
            Follow along
          </button>
          <button type="button" className="mode" aria-pressed={!following} onClick={() => switchMode("practice")} title="It hears your piano and waits until each note is right.">
            Practise &amp; listen
          </button>
        </div>
        <dl className="stats" aria-label="Progress">
          <div><dt>Step</dt><dd>{Math.min(position + 1, total)}<small>/{total}</small></dd></div>
          {following ? (
            <div><dt>Pace</dt><dd>{pace}<small> bpm</small></dd></div>
          ) : (
            <>
              <div><dt>Slips</dt><dd className={engine.mistakes ? "has-slips" : ""}>{engine.mistakes}</dd></div>
              <div><dt>Clean</dt><dd>{engine.accuracy()}<small>%</small></dd></div>
            </>
          )}
        </dl>
      </div>

      <div className="toolbar">
        {following ? (
          <>
            <div className="tool-group">
              <button type="button" className={`button ${playing ? "button-live" : ""}`} onClick={playing ? stopFollow : startFollow}>
                {playing ? "❚❚ Pause" : followPos > 0 ? "▶ Continue" : "▶ Play"}
              </button>
              <label className="pace">
                <span>Pace</span>
                <input
                  type="range" min={30} max={Math.max(160, Math.ceil((song.qpm * 1.25) / 5) * 5)} step={5}
                  value={pace} onChange={(e) => setPace(Number(e.target.value))}
                  aria-valuetext={`${pace} beats per minute`}
                />
                <output>{pace} bpm</output>
              </label>
              <button type="button" className="link-button tempo-reset" onClick={() => setPace(song.qpm)} disabled={pace === song.qpm}>
                Song tempo ({song.qpm})
              </button>
            </div>
            <div className="tool-group">
              <label className="check">
                <input type="checkbox" checked={withClick} onChange={(e) => setWithClick(e.target.checked)} />
                Metronome
              </label>
              <label className="check">
                <input type="checkbox" checked={withSound} onChange={(e) => setWithSound(e.target.checked)} />
                Play the notes
              </label>
            </div>
          </>
        ) : (
          <div className="tool-group">
            <button type="button" className={`button ${mic === "on" ? "button-live" : ""}`} onClick={toggleMic} disabled={mic === "starting"} aria-pressed={mic === "on"}>
              <span className="mic-dot" aria-hidden="true" />
              {mic === "on" ? "Listening" : mic === "starting" ? "Starting…" : "Listen to my piano"}
            </button>
            {mic === "on" && (
              <span className="mic-read">
                <span className="meter" aria-hidden="true"><span ref={meter} /></span>
                <span className="heard" aria-live="off">{heard !== null ? midiToName(heard) : "—"}</span>
              </span>
            )}
            <button type="button" className="button button-ghost" onClick={connectMidi} disabled={midi === "on"}>
              {midi === "on" ? "MIDI connected" : "Use MIDI keyboard"}
            </button>
            <label className="check">
              <input type="checkbox" checked={anyOctave} onChange={(e) => setAnyOctave(e.target.checked)} />
              Any octave counts
            </label>
          </div>
        )}
      </div>

      <div className="stage">
        <Sheet
          hideTitle
          abc={song.abc}
          now={(shown?.notes ?? []).map((n) => ({ charStart: n.charStart, hand: n.hand }))}
          doneBefore={shown ? Math.min(...shown.notes.map((n) => n.charStart)) : engine.done ? Infinity : 0}
        />
        <div className="side">
          {engine.done && !following ? (
            <section className="finish" aria-live="polite">
              <p className="eyebrow">Finished</p>
              <h2>{engine.mistakes === 0 ? "Not a single slip." : `${engine.accuracy()}% of steps clean.`}</h2>
              <p>
                {engine.mistakes === 0
                  ? "That was every note, in order, first time. Try it with both hands or at a steadier pulse."
                  : `${engine.mistakes} wrong ${engine.mistakes === 1 ? "note" : "notes"} along the way. The spots below are worth another go.`}
              </p>
              <div className="finish-actions">
                <button type="button" className="button" onClick={() => { engine.restart(); move(0); }}>Play it again</button>
                {trouble.map(([bar, info]) => (
                  <button key={bar} type="button" className="button button-ghost" onClick={() => move(info.first)}>
                    Bar {bar} · {info.count} {info.count === 1 ? "slip" : "slips"}
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <>
            <section className={`step-card${feedback?.result === "wrong" && !following ? " is-wrong" : ""}`} key={feedback?.result === "wrong" ? feedback.n : "card"}>
              <p className="eyebrow">Bar {shown?.bar ?? "–"} · step {Math.min(position + 1, total)}</p>
              <div className="step-notes">
                {(shown?.notes ?? []).map((n) => (
                  <span key={n.midi} className={`step-note note-${n.hand}${hits.has(n.midi) ? " is-hit" : ""}`}>
                    <b>{midiToName(n.midi)}</b>
                    <small>{n.hand === "R" ? "right" : "left"}{n.finger ? ` · ${n.finger}` : ""}</small>
                  </span>
                ))}
              </div>
              <p className={`step-message${countIn !== null ? " is-count" : ""}`} aria-live="polite">{message}</p>
              {notice && <p className="step-notice" role="status">{notice}</p>}
              <div className="step-actions">
                {following ? (
                  <>
                    <button type="button" className="link-button" onClick={() => setFollowPos(Math.max(0, followPos - 1))} disabled={playing || followPos === 0}>← Back</button>
                    <button type="button" className="link-button" onClick={() => { stopFollow(); setFollowPos(0); }} disabled={followPos === 0 && !playing}>Start over</button>
                    <button type="button" className="link-button" onClick={() => setFollowPos(Math.min(total - 1, followPos + 1))} disabled={playing || followPos >= total - 1}>Next →</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="link-button" onClick={() => move(engine.pos - 1)} disabled={engine.pos === 0}>← Back</button>
                    <button type="button" className="link-button" onClick={() => { engine.restart(); move(0); }}>Start over</button>
                    <button type="button" className="link-button" onClick={() => move(engine.pos + 1)}>Skip →</button>
                  </>
                )}
              </div>
            </section>
              <Hands notes={shown?.notes ?? []} hits={hits} show={hands} />
            </>
          )}
        </div>
      </div>

      <Keyboard low={low} high={high} targets={targets} wrong={wrong} onPress={pressKey} anyOctave={anyOctave} />
    </div>
  );
}
