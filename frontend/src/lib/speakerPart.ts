import type { LoadedSong, SongNote } from "./songTypes";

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
