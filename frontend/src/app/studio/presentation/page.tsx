"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import "./presentation.css";

const cues = [
  { start: 0, title: "One angklung", speaker: "Varo → Edmund", line: "Introduce the bamboo instrument. Shake once, let it ring, then ask where the other notes come from." },
  { start: 35, title: "From one shake to the rack", speaker: "Edmund → Samuel", line: "William runs one linkage revolution. Trace the rocker and clamp, then follow one motor cable to its driver and reveal the 18 stations." },
  { start: 95, title: "Last Christmas and calibration", speaker: "William", line: "Show the shift from D major to C major. F-sharp becomes E. Point to one motor’s power setting and explain how you balance two notes." },
  { start: 140, title: "Let the rack play", speaker: "Edmund", line: "Start the rehearsed song. Give the judges 15–20 seconds to listen and stop at a musical break.", href: "/studio", action: "Open player" },
  { start: 165, title: "Human conducting", speaker: "Varo", line: "Show one cue from the Bandung clip, then give the rack a rehearsed hand cue.", href: "/studio/conduct", action: "Open Conduct" },
  { start: 195, title: "Play Along · optional", speaker: "Samuel + Edmund", line: "Samuel introduces the hand signs. Edmund holds up his angklung and plays on his cue.", href: "/studio/play-along", action: "Open Play Along" },
  { start: 220, title: "Business model", speaker: "Samuel", line: "Show the canvas. Give a buyer, a renter, and the cost of building and calibrating one rack." },
  { start: 236, title: "The next rack", speaker: "Varo", line: "Show the V2 diagram. Explain chromatic notes and how a microphone could help calibrate motor power." },
  { start: 251, title: "Impact and closing", speaker: "Edmund → Varo → team", line: "Lift the opening angklung. Give the restaurant and classroom examples, then deliver the team closing." },
];
const target = 280;
const limit = 300;
const key = "studio.presentation.timer.v1";
type Clock = { elapsed: number; started: number | null };
const initial: Clock = { elapsed: 0, started: null };
function format(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export default function PresentationPage() {
  const [clock, setClock] = useState(initial);
  const [now, setNow] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (saved && Number.isFinite(saved.elapsed) && saved.elapsed >= 0 &&
          (saved.started === null || Number.isFinite(saved.started))) setClock(saved);
    } catch { /* The timer also works when storage is unavailable. */ }
    setNow(Date.now());
    setReady(true);
  }, []);
  useEffect(() => {
    if (clock.started === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [clock.started]);
  function update(next: Clock) {
    setNow(Date.now());
    setClock(next);
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* Use in-memory state. */ }
  }
  const running = clock.started !== null;
  const seconds = Math.floor((clock.elapsed + (clock.started === null ? 0 : Math.max(0, now - clock.started))) / 1000);
  const index = cues.findLastIndex(cue => cue.start <= seconds);
  const cue = cues[index];
  const next = cues[index + 1];
  const finished = seconds >= target;

  return <section className="pitch-page">
    <h1>Presentation</h1>
    <p>Team rehearsal target 4:40 · Presentation limit 5:00</p>
    <section className="pitch-stage" aria-label="Presenter clock">
      <div><small>Elapsed</small><strong role="timer">{format(seconds)}</strong></div>
      <div aria-live="polite"><small>{finished ? "Timing" : cue.speaker}</small>
        <h2>{seconds >= limit ? "Time for questions" : finished ? "Closing buffer" : cue.title}</h2>
        <p>{finished ? "Hold the rack in view for the judges." : cue.line}</p>
        {!finished && cue.href && <Link href={cue.href}>{cue.action} ↗</Link>}
      </div>
    </section>
    <p>{finished ? (seconds >= limit ? "Presentation limit reached" : format(limit - seconds) + " until the limit") :
      format((next?.start ?? target) - seconds) + " until " + (next?.title ?? "the target finish")}</p>
    <div className="pitch-controls">
      <button disabled={!ready} onClick={() => update(clock.started === null
        ? { elapsed: clock.elapsed, started: Date.now() }
        : { elapsed: clock.elapsed + Math.max(0, Date.now() - clock.started), started: null })}>
        {running ? "Pause timer" : clock.elapsed ? "Resume timer" : "Start presentation"}</button>
      <button disabled={running || !clock.elapsed} onClick={() => update(initial)}>Reset</button>
    </div>
    <h2>Running order</h2>
    <ol>{cues.map((item, i) => <li key={item.start} aria-current={!finished && index === i ? "step" : undefined}>
      <time>{format(item.start)}–{format(cues[i + 1]?.start ?? target)}</time>
      <span>{item.title}<small>{item.speaker}</small></span>
      {item.href && <Link href={item.href}>{item.action}</Link>}
    </li>)}</ol>
  </section>;
}
