import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { VIVA_INSTRUMENTAL_ID } from "../../lib/speakerPart";
import covers from "./albumCovers.json";
import type { StudioSnapshot } from "./runtime/studioController";

type Release = { artist: string; album: string; artwork: string; url: string };
const releases: Record<string, Release> = covers;

export function AlbumCover({ id, children }: { id?: string | null; children: ReactNode }) {
  const release = id ? releases[id] : undefined;
  const [failedUrl, setFailedUrl] = useState("");
  if (!release || release.artwork === failedUrl) return <>{children}</>;
  return <img className="record-cover" loading="lazy" alt="" src={release.artwork} onError={() => setFailedUrl(release.artwork)} />;
}

type DisplaySong = { id: string; title: string };

export function DisplayCover({ song, playing, children }: { song?: DisplaySong; playing: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="display-cover" aria-haspopup="dialog" disabled={!song}
      aria-label={`Open song display for ${song?.title ?? "selected song"}`} title="Open song display" onClick={() => setOpen(true)}>
      <AlbumCover id={song?.id}>{children}</AlbumCover>
    </button>
    {open && createPortal(<SongDisplay song={song} playing={playing} onClose={() => setOpen(false)} />, document.body)}
  </>;
}

function SongDisplay({ song, playing, onClose }: { song?: DisplaySong; playing: boolean; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failedUrl, setFailedUrl] = useState("");
  const [failedLargeUrl, setFailedLargeUrl] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState("");
  const enteredFullscreen = useRef(false);
  const release = song ? releases[song.id] : undefined;
  const artwork = release && release.artwork !== failedUrl ? release.artwork : undefined;
  const largeCover = artwork?.replace("/300x300bb.", "/900x900bb.");
  const cover = largeCover === failedLargeUrl ? artwork : largeCover;
  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    const sync = () => {
      setFullscreen(!!document.fullscreenElement);
      if (!document.fullscreenElement) enteredFullscreen.current = false;
    };
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      if (enteredFullscreen.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  async function toggleFullscreen() {
    setFullscreenError("");
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        enteredFullscreen.current = true;
        await document.documentElement.requestFullscreen();
        if (!dialog.current?.open && document.fullscreenElement) await document.exitFullscreen();
      }
    } catch { setFullscreenError("Fullscreen is unavailable in this browser."); }
  }

  return <dialog ref={dialog} className="song-display" aria-label="Song display" onClose={onClose}>
    {artwork && <div className="song-display-wash" aria-hidden="true" style={{ backgroundImage: `url("${artwork}")` }} />}
    <header className="song-display-top">
      <span className="song-display-brand"><span className="display-mark" aria-hidden="true"><i /><i /><i /></span>angklobot</span>
      <div className="song-display-tools">
        {document.fullscreenEnabled && <button type="button" onClick={() => void toggleFullscreen()}>{fullscreen ? "Exit fullscreen" : "Fullscreen"}</button>}
        <button type="button" autoFocus onClick={() => dialog.current?.close()} aria-label="Close song display">Close</button>
      </div>
    </header>
    {fullscreenError && <p role="status">{fullscreenError}</p>}
    <div className="song-display-main">
      <div className="song-display-sleeve">
        {cover ? <img src={cover} alt={release?.album} onError={() => {
          if (cover === artwork) setFailedUrl(cover);
          else setFailedLargeUrl(cover);
        }} /> :
          <span className="display-mark display-mark-large" aria-label="Angklobot"><i /><i /><i /></span>}
      </div>
      <div className="song-display-caption">
        <span className="song-display-state">{playing ? "Now playing" : "Selected song"}</span>
        <h1>{song?.title || "Choose a song"}</h1>
        {release && <a href={release.url} target="_blank" rel="noreferrer" title={release.artwork.startsWith("/") ? "View artwork source" : "View recording on Apple Music"}>{release.artist}</a>}
      </div>
    </div>
  </dialog>;
}

export function SpeakerBacking({ state, change }: { state: StudioSnapshot; change(value: boolean): void }) {
  if (!state.hasSpeakerPart) return null;
  const instrumental = state.selectedSongId === VIVA_INSTRUMENTAL_ID;
  const busy = state.playback === "playing" || state.playback === "starting";
  return <label className="speaker-backing">
    <input type="checkbox" checked={state.speakerBacking} disabled={busy} onChange={event => change(event.target.checked)} />
    <span>{instrumental ? "Instrumental backing" : "Speaker accompaniment"}
      <small>{busy ? "Pause to change the arrangement." : instrumental ? "Strings, bass and drums · angklung on lead" : "Angklung on melody · speaker on backing"}</small>
    </span>
  </label>;
}
