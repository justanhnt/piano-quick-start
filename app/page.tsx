import Link from "next/link";
import { listSongs } from "@/lib/songs/store";

const HANDS = { both: "Both hands", R: "Right hand", L: "Left hand" };

export default async function Home() {
  const songs = await listSongs();
  return (
    <div className="page">
      <section className="hero">
        <p className="eyebrow">Step by step · hand by hand</p>
        <h1>Play it right,<br /><em>one note at a time.</em></h1>
        <p className="lede">
          Pick a song. The page shows which key, which hand and which finger comes next, listens to your
          piano through the microphone, and only moves on when you play the right notes.
        </p>
        <ul className="legend">
          <li><span className="dot dot-l" /> Left hand</li>
          <li><span className="dot dot-r" /> Right hand</li>
        </ul>
      </section>

      <section>
        <div className="section-head">
          <h2>Songs</h2>
          <Link href="/songs/new" className="button button-ghost">Add a song</Link>
        </div>
        {songs.length === 0 ? (
          <p className="empty">No songs yet. <Link href="/songs/new">Add the first one.</Link></p>
        ) : (
          <ol className="song-list">
            {songs.map((song, i) => (
              <li key={song.id} style={{ animationDelay: `${i * 60}ms` }}>
                <Link href={`/songs/${song.id}`} className="song-card">
                  <span className="song-no">{String(i + 1).padStart(2, "0")}</span>
                  <span className="song-main">
                    <span className="song-title">{song.title}</span>
                    <span className="song-by">{song.composer || "Unknown"}</span>
                  </span>
                  <span className="song-meta">
                    {song.level && <span className="tag">{song.level}</span>}
                    <span className={`tag tag-${song.hands}`}>{HANDS[song.hands]}</span>
                    <span className="song-count">{song.bars} bars · {song.steps} steps</span>
                  </span>
                  <span className="song-go" aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
