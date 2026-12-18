/** File name (without .abc) for a song title. */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export const SONG_ID = /^[a-z0-9][a-z0-9-]{0,80}$/;

export function readLevel(abc: string): string {
  return /^%\s*level:\s*(.+)$/im.exec(abc)?.[1].trim() ?? "";
}

/**
 * Tidies ABC for the library: an X: line first, and the level kept in a
 * comment line ("% level: Beginner") so it stays out of the printed score.
 */
export function prepareAbc(abc: string, level: string): string {
  let out = abc.replace(/\r\n?/g, "\n").trim() + "\n";
  if (!/^X:/m.test(out)) out = `X:1\n${out}`;
  out = out.replace(/^%\s*level:.*\n/gim, "");
  const clean = level.replace(/[\r\n]+/g, " ").trim();
  if (clean) {
    if (/^T:.*$/m.test(out)) out = out.replace(/^(T:.*)$/m, (t) => `${t}\n% level: ${clean}`);
    else out = out.replace(/^(X:.*)$/m, (x) => `${x}\n% level: ${clean}`);
  }
  return out;
}
