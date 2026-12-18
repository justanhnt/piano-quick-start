import SongForm from "@/components/SongForm";
import { listSongs } from "@/lib/songs/store";

export const metadata = { title: "Add a song · Piano Quick Start" };

export default async function NewSongPage() {
  const taken = (await listSongs()).map((s) => s.id);
  return (
    <div className="page">
      <section className="hero hero-small">
        <p className="eyebrow">Song library</p>
        <h1>Add a song</h1>
        <p className="lede">
          Songs live as ABC files in the project on GitHub. Write or paste a tune here, check the preview, then
          send it as a pull request. Once it is merged, the song appears on this site.
        </p>
      </section>
      <SongForm taken={taken} />
    </div>
  );
}
