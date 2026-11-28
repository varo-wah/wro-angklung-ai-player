import type { SongNote } from "./songTypes";
import type { ActuatorCommand } from "./types";

type PlaybackCallbacks = {
  onCommand: (command: ActuatorCommand) => void;
  onTimeUpdate: (elapsedSeconds: number) => void;
  onComplete: () => void;
  onSpeakerNote?: (note: SongNote, remaining: number) => void;
};

export class PlaybackEngine {
  private timers: number[] = [];
  private startedAtMs = 0;
  private elapsedBeforeStartMs = 0;
  private frameId: number | null = null;
  private sessionId = 0;

  constructor(
    private readonly commands: ActuatorCommand[],
    private readonly totalDurationSeconds: number,
    private readonly callbacks: PlaybackCallbacks,
    private readonly speakerNotes: readonly SongNote[] = [],
  ) {}

  play(fromSeconds: number) {
    const sessionId = ++this.sessionId;
    this.clearTimers();
    this.elapsedBeforeStartMs = fromSeconds * 1000;
    this.startedAtMs = performance.now();
    const fromMs = fromSeconds * 1000;

    for (const command of this.commands) {
      const commandMs = command.start_time_seconds * 1000;
      if (commandMs < fromMs) {
        continue;
      }

      const timer = window.setTimeout(() => {
        if (sessionId === this.sessionId) {
          this.callbacks.onCommand(command);
        }
      }, commandMs - fromMs);
      this.timers.push(timer);
    }

    for (const note of this.speakerNotes) {
      const start = Math.max(note.start, fromSeconds);
      const remaining = note.start + note.duration - start;
      if (remaining <= 0) continue;
      this.timers.push(window.setTimeout(() => {
        if (sessionId === this.sessionId) this.callbacks.onSpeakerNote?.(note, remaining);
      }, (start - fromSeconds) * 1000));
    }

    const completeMs = Math.max(0, this.totalDurationSeconds * 1000 - fromMs);
    this.timers.push(
      window.setTimeout(() => {
        if (sessionId === this.sessionId) {
          this.callbacks.onTimeUpdate(this.totalDurationSeconds);
          this.callbacks.onComplete();
        }
      }, completeMs),
    );

    this.tick(sessionId);
  }

  pause(): number {
    const elapsedMs = this.currentElapsedMs();
    this.sessionId += 1;
    this.clearTimers();
    this.stopFrame();
    return elapsedMs / 1000;
  }

  stop() {
    this.sessionId += 1;
    this.clearTimers();
    this.stopFrame();
    this.elapsedBeforeStartMs = 0;
    this.callbacks.onTimeUpdate(0);
  }

  private tick(sessionId: number) {
    if (sessionId !== this.sessionId) {
      return;
    }
    this.callbacks.onTimeUpdate(Math.min(this.currentElapsedMs() / 1000, this.totalDurationSeconds));
    this.frameId = window.requestAnimationFrame(() => this.tick(sessionId));
  }

  private currentElapsedMs(): number {
    return this.elapsedBeforeStartMs + performance.now() - this.startedAtMs;
  }

  private clearTimers() {
    for (const timer of this.timers) {
      window.clearTimeout(timer);
    }
    this.timers = [];
  }

  private stopFrame() {
    if (this.frameId !== null) {
      window.cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
  }
}
