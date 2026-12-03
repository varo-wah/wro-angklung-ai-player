import { useMemo } from "react";
import type { ActuatorSchedule } from "@/lib/types";

const names = ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si", "Do tinggi"];

function Sign({ pitch, label }: { pitch?: string; label: string }) {
  // C4 is middle Do; the rack also has C5 and C6. Print the exact octave for the player.
  const index = pitch?.startsWith("C") && Number(pitch.slice(1)) > 4 ? 7 : "CDEFGAB".indexOf(pitch?.[0] ?? "?");
  const x = index % 2 ? 185 : 14;
  const y = [7, 139, 274, 407][Math.floor(index / 2)];
  return <div className="join-sign"><span>{label}</span>
    {index >= 0 && <><div role="img" aria-label={names[index] + " hand sign"} style={{
      backgroundPosition: (100*x/205) + "% " + (100*y/445) + "%"
    }}/><strong>{names[index]}</strong><small>{pitch}</small></>}
  </div>;
}

export function PlayAlong({ schedule, seconds, playback }: {
  schedule: ActuatorSchedule; seconds: number; playback: string;
}) {
  const melody = useMemo(() => schedule.commands.filter(command => command.cue_duration_seconds !== undefined), [schedule]);
  const nextIndex = melody.findIndex(command => command.start_time_seconds > seconds + 0.00001);
  const previous = melody[(nextIndex < 0 ? melody.length : nextIndex) - 1];
  const sounding = playback === "playing" && previous &&
    seconds < previous.start_time_seconds + (previous.cue_duration_seconds ?? 0);
  const ready = playback === "idle" || playback === "starting";
  const next = ready ? melody[0] : playback === "ended" ? undefined : melody[nextIndex];
  const label = ready ? "Get ready" : playback === "paused" ? "Paused" : playback === "ended" ? "Finished" : sounding ? "Play now" : "Rest";
  return <section className="join-panel" aria-label="Play along hand signs">
    <Sign label={label} pitch={sounding ? previous.note : undefined}/>
    <Sign label={next ? "Up next" : "Release"} pitch={next?.note}/>
  </section>;
}
