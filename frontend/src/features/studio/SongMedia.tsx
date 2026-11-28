import { useState, type ReactNode } from "react";
import covers from "./albumCovers.json";
import type { StudioSnapshot } from "./runtime/studioController";

type Release = { artist: string; album: string; artwork: string; url: string };
const releases: Record<string, Release> = covers;

export function AlbumCover({ id, children, link = false }: { id?: string | null; children: ReactNode; link?: boolean }) {
  const release = id ? releases[id] : undefined;
  const [failedUrl, setFailedUrl] = useState("");
  if (!release || release.artwork === failedUrl) return <>{children}</>;
  const cover = <img className="record-cover" loading={link ? "eager" : "lazy"} alt={link ? release.album : ""}
    src={release.artwork} onError={() => setFailedUrl(release.artwork)} />;
  return link ? <a className="record-link" href={release.url} target="_blank" rel="noreferrer"
    aria-label={release.artist + " · " + release.album + " on Apple Music"} title={release.artist + " · " + release.album}>{cover}</a> : cover;
}

export function SpeakerBacking({ state, change }: { state: StudioSnapshot; change(value: boolean): void }) {
  if (!state.hasSpeakerPart) return null;
  const busy = state.playback === "playing" || state.playback === "starting";
  return <label className="speaker-backing">
    <input type="checkbox" checked={state.speakerBacking} disabled={busy} onChange={event => change(event.target.checked)} />
    <span>Speaker accompaniment<small>{busy ? "Pause to change the arrangement." : "Angklung on melody · speaker on backing"}</small></span>
  </label>;
}
