"use client";

import { useMemo, useState } from "react";
import { parseAbc, type ParsedSong } from "@/lib/abc/parse";
import { prepareAbc, slugify } from "@/lib/songs/format";
import Sheet from "./Sheet";

const TEMPLATE = `X:1
T:My Song
C:Composer
M:4/4
L:1/4
Q:1/4=90
%%score {RH | LH}
V:RH clef=treble
V:LH clef=bass
K:C
[V:RH] !1!C D E F | G2 G2 |]
[V:LH] !5!C,4 | !1!G,2 !5!C,2 |]
`;

const REPO = process.env.NEXT_PUBLIC_REPO_URL ?? "";
const BRANCH = process.env.NEXT_PUBLIC_REPO_BRANCH || "main";

export default function SongForm({ taken }: { taken: string[] }) {
  const [abc, setAbc] = useState(TEMPLATE);
  const [level, setLevel] = useState("Beginner");
  const [copied, setCopied] = useState(false);

  const check = useMemo((): { song?: ParsedSong; error?: string } => {
    try {
      return { song: parseAbc(abc) };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "This ABC could not be read." };
    }
  }, [abc]);

  const fingered = check.song
    ? check.song.steps.reduce((n, s) => n + s.notes.filter((x) => x.finger).length, 0)
    : 0;
  const total = check.song ? check.song.noteCount.R + check.song.noteCount.L : 0;

  const file = useMemo(() => prepareAbc(abc, level), [abc, level]);
  const slug = check.song ? slugify(check.song.title) : "";
  const fileName = `${slug || "song"}.abc`;
  const clash = slug !== "" && taken.includes(slug);
  const ready = Boolean(check.song) && slug !== "" && !clash;
  // GitHub opens its "new file" editor with the name and content filled in;
  // for people without write access it forks the project and offers a pull request.
  const prUrl = REPO
    ? `${REPO}/new/${BRANCH}/data/songs?filename=${encodeURIComponent(fileName)}&value=${encodeURIComponent(file)}`
    : "";

  const download = () => {
    const url = URL.createObjectURL(new Blob([file], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };
  const copy = async () => {
    await navigator.clipboard.writeText(file);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <form className="song-form" onSubmit={(e) => e.preventDefault()}>
      <div className="form-col">
        <label className="field">
          <span>ABC notation</span>
          <textarea
            value={abc}
            onChange={(e) => setAbc(e.target.value)}
            spellCheck={false}
            rows={16}
            aria-describedby="abc-status"
          />
        </label>
        <label className="field field-inline">
          <span>Level</span>
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            <option>First steps</option>
            <option>Beginner</option>
            <option>Improver</option>
            <option>Intermediate</option>
          </select>
        </label>

        <details className="abc-help">
          <summary>How to write it</summary>
          <ul>
            <li><code>T:</code> title, <code>C:</code> composer, <code>M:</code> metre, <code>L:</code> note length, <code>Q:</code> tempo, <code>K:</code> key (required, last).</li>
            <li>One voice per hand: <code>V:RH clef=treble</code> and <code>V:LH clef=bass</code>, then start each line with <code>[V:RH]</code> or <code>[V:LH]</code>. With one voice, everything is the right hand.</li>
            <li><code>C</code> is middle C, <code>c</code> the C above, <code>C,</code> the C below. <code>^F</code> sharp, <code>_B</code> flat, <code>z</code> rest, <code>[CEG]</code> chord, <code>C2</code> twice as long, <code>C/</code> half as long.</li>
            <li>Fingers: put <code>!1!</code>…<code>!5!</code> before a note (1 = thumb). Mark the first note and every place the hand moves; the notes in between are worked out for you.</li>
          </ul>
        </details>
      </div>

      <div className="form-col">
        <div className="preview">
          <span className="preview-label">Preview</span>
          <Sheet abc={abc} follow={false} />
        </div>
        <div id="abc-status" className={`abc-status${check.error ? " is-bad" : ""}`} role="status">
          {check.error ? (
            <p>{check.error}</p>
          ) : check.song && (
            <>
              <p>
                <strong>{check.song.title}</strong> · {check.song.steps.length} steps ·{" "}
                <span className="txt-r">{check.song.noteCount.R} right-hand</span> ·{" "}
                <span className="txt-l">{check.song.noteCount.L} left-hand</span> notes
              </p>
              <p className="muted">
                {fingered === total
                  ? "Every note has a finger."
                  : fingered === 0
                    ? "No fingering yet — learners will see the hand and key, but not which finger."
                    : `${total - fingered} of ${total} notes have no finger; add a marking where the hand moves.`}
              </p>
              {check.song.warnings.map((w) => <p key={w} className="muted">{w}</p>)}
            </>
          )}
        </div>
        {clash && (
          <p className="form-error" role="alert">
            The library already has a song saved as {fileName}. Change the title (T:) to give this one its own file.
          </p>
        )}
        <div className="send">
          <p className="send-name">File: <code>data/songs/{fileName}</code></p>
          <div className="send-actions">
            {prUrl && ready ? (
              <a className="button" href={prUrl} target="_blank" rel="noreferrer">Open a pull request on GitHub</a>
            ) : prUrl ? (
              <button className="button" type="button" disabled>Open a pull request on GitHub</button>
            ) : null}
            <button className={`button${prUrl ? " button-ghost" : ""}`} type="button" onClick={download} disabled={!ready}>Download {fileName}</button>
            <button className="button button-ghost" type="button" onClick={copy} disabled={!ready}>{copied ? "Copied" : "Copy ABC"}</button>
          </div>
          <p className="muted">
            {prUrl
              ? "GitHub opens with the file filled in. Choose “Propose changes” and then “Create pull request”. A check reads the tune automatically; the song goes live when the request is merged."
              : "Add the file to the data/songs folder of the project on GitHub and open a pull request. The song goes live when it is merged."}
          </p>
        </div>
      </div>
    </form>
  );
}
