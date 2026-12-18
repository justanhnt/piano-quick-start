import { notFound } from "next/navigation";
import Practice from "@/components/Practice";
import { getSong, listSongs } from "@/lib/songs/store";

type Props = { params: Promise<{ id: string }> };

// One static page per file in data/songs.
export const dynamicParams = false;
export async function generateStaticParams() {
  return (await listSongs()).map((song) => ({ id: song.id }));
}

export async function generateMetadata({ params }: Props) {
  const song = await getSong((await params).id);
  return { title: song ? `${song.title} · Piano Quick Start` : "Song not found" };
}

export default async function SongPage({ params }: Props) {
  const song = await getSong((await params).id);
  if (!song) notFound();
  return <Practice key={song.id} song={song} />;
}
