"use client";

import { useEffect, useRef, useState } from "react";
import { ConductView } from "@/features/conduct/ConductView";
import { PlayAlong } from "@/features/studio/PlayAlong";
import { useStudio } from "@/features/studio/runtime/useStudio";
import { songTimeScale } from "@/lib/speakerPart";
import "../conduct/conduct.css";
import "./presentation.css";

const carol = "we_wish_you_a_merry_christmas";
const titles = ["Hear the angklung", "Your turn to conduct", "Play together"];
const cover = "/songs/artwork/christmas-carols.webp";

export default function PresentationPage() {
  const { snapshot, actions, outputLabel } = useStudio();
  const latest = useRef(actions);
  latest.current = actions;
  const previousTempo = useRef<"normal" | "slower" | null>(null);
  const ownsOutput = useRef(false);
  const [slide, setSlide] = useState(0);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(20);
  const [done, setDone] = useState(false);
  const [autoReplay, setAutoReplay] = useState(false);
  const selected = snapshot.selectedSongId === carol;
  const song = selected ? snapshot.song : null;
  // The arrangement changes from “Christmas wishes” to “Good tidings” at beat 24.
  const excerpt = song ? 24 * 60 / song.tempo_bpm * songTimeScale(song, snapshot.preferences.tempo)
    : 24 * 60 / 130 * (snapshot.preferences.tempo === "slower" ? 1.25 : 1);
  const available = snapshot.catalog.some(entry => entry.id === carol);
  const playing = selected && snapshot.playback === "playing";
  function restoreTempo() {
    const tempo = previousTempo.current;
    previousTempo.current = null;
    if (tempo !== null) latest.current.setTempo(tempo);
  }
  useEffect(() => {
    if (slide !== 2) return;
    if (snapshot.preferences.tempo !== "slower" && previousTempo.current === null) {
      previousTempo.current = snapshot.preferences.tempo;
      latest.current.setTempo("slower");
    }
  }, [slide, snapshot.preferences.tempo]);
  function play() {
    ownsOutput.current = true;
    setDone(false);
    void latest.current.playSong(carol);
  }
  useEffect(() => () => {
    if (ownsOutput.current) latest.current.stop();
    restoreTempo();
  }, []);
  useEffect(() => {
    if (slide === 1 || !ownsOutput.current || !playing) return;
    const timer = window.setTimeout(() => {
      latest.current.stop();
      setDone(true);
    }, Math.max(0, excerpt - snapshot.positionSeconds) * 1000);
    return () => clearTimeout(timer);
  }, [slide, playing, excerpt, snapshot.positionSeconds]);
  useEffect(() => {
    if (slide !== 1) return;
    if (snapshot.conductReady && deadline === null) setDeadline(Date.now() + 20_000);
    if (!snapshot.conductReady && deadline !== null) {
      setDeadline(null);
      setRemaining(20);
    }
  }, [slide, snapshot.conductReady, deadline]);
  useEffect(() => {
    if (slide !== 1 || deadline === null || !snapshot.conductReady) return;
    const tick = () => {
      const left = Math.max(0, (deadline - Date.now()) / 1000);
      setRemaining(left);
      if (left === 0) {
        latest.current.stop();
        setDone(false);
        setSlide(2);
        setAutoReplay(true);
      }
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [slide, deadline, snapshot.conductReady]);
  useEffect(() => {
    if (slide === 2 && autoReplay && snapshot.preferences.tempo === "slower") {
      setAutoReplay(false);
      ownsOutput.current = true;
      void latest.current.playSong(carol);
    }
  }, [slide, autoReplay, snapshot.preferences.tempo]);
  function go(next: number) {
    latest.current.stop();
    ownsOutput.current = true;
    setAutoReplay(false);
    setDeadline(null);
    setRemaining(20);
    setDone(false);
    if (slide === 2) restoreTempo();
    setSlide(next);
    if (next === 1 && !selected) void latest.current.selectSong(carol);
  }
  return <section className="carol-demo" aria-label="Christmas demo slideshow">
    <header><span>Slide {slide + 1} of 3 · {outputLabel}</span><h1>{titles[slide]}</h1></header>
    <div className="carol-stage">
      <img src={cover} alt="Vintage illustrated Christmas Carols cover" />
      <div><h2>We Wish You a Merry Christmas</h2>
        <p>{slide === 1 ? "Start the camera and enable conducting. Follow the opening melody with your hand." :
          slide === 2 ? "Follow the hand signs at 104 BPM." : "Listen to the opening refrain, then advance when you’re ready."}</p>
        {slide === 1 ? <strong role="timer">{Math.ceil(remaining)} seconds</strong> :
          <button disabled={!available || (slide === 2 && snapshot.preferences.tempo !== "slower") || snapshot.playback === "starting"} onClick={() => {
            if (playing) { latest.current.stop(); setDone(false); } else play();
          }}>{playing ? "Stop excerpt" : done ? "Replay excerpt" : "Play excerpt"}</button>}
        {done && <p role="status">Refrain complete.</p>}
      </div>
    </div>
    {selected && snapshot.schedule && (slide === 2 || (slide === 1 && deadline !== null)) &&
      <PlayAlong schedule={snapshot.schedule} seconds={slide === 1 ? (20 - remaining) * excerpt / 20 : snapshot.positionSeconds}
        playback={slide === 1 ? "playing" : done ? "ended" : snapshot.playback} />}
    {slide === 1 && <ConductView />}
    {snapshot.error && <p role="alert">{snapshot.error}</p>}
    <footer>
      {slide > 0 && <button onClick={() => go(slide - 1)}>Back</button>}
      {slide < 2 ? <button onClick={() => go(slide + 1)}>{slide === 1 ? "Skip to replay" : "Next · Conduct"}</button>
        : <button onClick={() => go(0)}>Restart demo</button>}
    </footer>
  </section>;
}
