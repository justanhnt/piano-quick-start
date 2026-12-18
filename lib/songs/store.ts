import { promises as fs } from "node:fs";
import path from "node:path";
import { parseAbc } from "../abc/parse";
import { readLevel, SONG_ID } from "./format";

/**
 * The song library is the folder data/songs: one .abc file per song, read when
 * the site is built. Adding a song means adding a file there (by pull request).
 */
const DIR = path.join(process.cwd(), "data", "songs");

export interface SongSummary {
  id: string;
  title: string;
  composer: string;
  level: string;
  meter: string;
  key: string;
  qpm: number;
  steps: number;
  hands: "both" | "R" | "L";
  bars: number;
}

export interface Song extends SongSummary {
  abc: string;
}

export function describe(id: string, abc: string): Song {
  const parsed = parseAbc(abc);
  const { R, L } = parsed.noteCount;
  return {
    id,
    abc,
    title: parsed.title,
    composer: parsed.composer,
    level: readLevel(abc),
    meter: parsed.meter,
    key: parsed.key,
    qpm: Math.round(parsed.qpm),
    steps: parsed.steps.length,
    hands: R && L ? "both" : L ? "L" : "R",
    bars: parsed.steps.length ? parsed.steps[parsed.steps.length - 1].bar : 0,
  };
}

export async function listSongs(): Promise<SongSummary[]> {
  const files = (await fs.readdir(DIR)).filter((f) => f.endsWith(".abc") && SONG_ID.test(f.slice(0, -4)));
  const songs: SongSummary[] = [];
  for (const file of files) {
    const { abc: _abc, ...summary } = describe(file.slice(0, -4), await fs.readFile(path.join(DIR, file), "utf8"));
    songs.push(summary);
  }
  return songs.sort((a, b) => a.steps - b.steps);
}

export async function getSong(id: string): Promise<Song | null> {
  if (!SONG_ID.test(id)) return null;
  try {
    return describe(id, await fs.readFile(path.join(DIR, `${id}.abc`), "utf8"));
  } catch {
    return null;
  }
}
