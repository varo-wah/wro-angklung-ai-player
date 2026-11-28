import type { LoadedSong, SongNote } from "./songTypes";

export const VIVA_INSTRUMENTAL_ID = "viva_la_vida";

// Both mixes are rendered in the rack's key at the two Studio performance tempos.
export function instrumentalPath(songId: string | null, tempo: "normal" | "slower"): string | null {
  if (songId !== VIVA_INSTRUMENTAL_ID) return null;
  return tempo === "slower" ? "/songs/backing/viva_la_vida_slower.m4a" : "/songs/backing/viva_la_vida.m4a";
}

export const isSpeakerNote = (note: SongNote) => note.role === "accompaniment" || note.role === "support";

export function songTimeScale(song: LoadedSong, tempo: "normal" | "slower") {
  const baseTempo = song.performance_profile?.tempo_bpm ?? song.tempo_bpm;
  return song.tempo_bpm / baseTempo * (tempo === "slower" ? 1.25 : 1);
}

export function buildSpeakerPart(song: LoadedSong, tempo: "normal" | "slower"): SongNote[] {
  const scale = songTimeScale(song, tempo);
  return song.notes.filter(isSpeakerNote).map(note => ({
    ...note, start: note.start * scale, duration: note.duration * scale,
  }));
}
