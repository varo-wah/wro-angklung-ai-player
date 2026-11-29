const NOTE_OFFSETS: Record<string, number> = {
  C: -9,
  "C#": -8,
  Db: -8,
  D: -7,
  "D#": -6,
  Eb: -6,
  E: -5,
  F: -4,
  "F#": -3,
  Gb: -3,
  G: -2,
  "G#": -1,
  Ab: -1,
  A: 0,
  "A#": 1,
  Bb: 1,
  B: 2,
};

export class AudioEngine {
  private muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stopAll();
  }

  private context: AudioContext | null = null;
  private bambooWave: PeriodicWave | null = null;
  private toneCache = new Map<string, string>();
  private useHtmlAudioFallback = false;
  private activeOscillators = new Set<OscillatorNode>();
  private activeHtmlAudio = new Set<HTMLAudioElement>();
  private noteVoices = new Map<string, () => void>();

  // Retain one decoded tempo. A rejected download can be retried with Play.
  private cachedInstrumental: { path: string; buffer: Promise<AudioBuffer> } | null = null;
  private instrumentalVoice: { source: AudioBufferSourceNode; gain: GainNode } | null = null;

  async prepareInstrumental(path: string) {
    const context = this.getContext();
    if (this.cachedInstrumental?.path !== path) {
      const buffer = fetch(path).then(async response => {
        if (!response.ok) throw new Error("Instrumental unavailable");
        return context.decodeAudioData(await response.arrayBuffer());
      });
      this.cachedInstrumental = { path, buffer };
    }
    const cached = this.cachedInstrumental;
    let buffer: AudioBuffer;
    try {
      buffer = await cached.buffer;
    } catch {
      if (this.cachedInstrumental === cached) this.cachedInstrumental = null;
      throw new Error("The instrumental could not load. Retry Play or turn off speaker accompaniment.");
    }
    return (offsetSeconds: number, level: number) => {
      if (this.muted || offsetSeconds >= buffer.duration) return;
      this.stopInstrumental();
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = level;
      source.connect(gain);
      gain.connect(context.destination);
      this.instrumentalVoice = { source, gain };
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (this.instrumentalVoice?.source === source) this.instrumentalVoice = null;
      };
      source.start(context.currentTime, offsetSeconds);
    };
  }

  setInstrumentalLevel(level: number): void {
    if (this.instrumentalVoice) this.instrumentalVoice.gain.gain.value = level;
  }

  stopInstrumental(): void {
    this.instrumentalVoice?.source.stop();
    this.instrumentalVoice = null;
  }

  async ensureReady(): Promise<void> {
    if (this.muted) return;
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) {
      this.useHtmlAudioFallback = true;
      await this.playHtmlTone(440, 0.03, 0.001);
      return;
    }

    const context = this.getContext(AudioContextClass);
    if (context.state === "suspended") {
      await context.resume();
    }
    this.playUnlockPulse(context);
    if (context.state === "suspended") {
      throw new Error("Browser audio is still suspended. Click Play again or check browser audio permissions.");
    }
  }

  playNote(note: string, durationSeconds: number, strength: number, voice?: "bamboo") {
    if (this.muted) return;
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || !Number.isFinite(strength)) return;
    this.noteVoices.get(note)?.();
    this.noteVoices.delete(note);
    const frequency = noteToFrequency(note);
    const toneDuration = durationSeconds;
    const level = Math.max(0, Math.min(strength, 1)) * 0.12;
    if (level === 0) return;

    if (this.useHtmlAudioFallback) {
      void this.playHtmlTone(frequency, toneDuration, level, note);
      return;
    }

    const context = this.getContext();
    if (voice === "bamboo") {
      this.playBambooLead(context, note, frequency, toneDuration, level);
      return;
    }
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(frequency, now);
    // A shaken instrument continues sounding while driven, rather than decaying
    // like a struck bell. Keep gain proportional to command strength.
    const curve = createShakeEnvelope(toneDuration, level);
    gain.gain.setValueCurveAtTime(curve, now, toneDuration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    const stop = () => { try { oscillator.stop(); } catch { /* Already ended. */ } };
    this.noteVoices.set(note, stop);
    this.activeOscillators.add(oscillator);
    oscillator.addEventListener("ended", () => {
      this.activeOscillators.delete(oscillator);
      if (this.noteVoices.get(note) === stop) this.noteVoices.delete(note);
      oscillator.disconnect();
      gain.disconnect();
    }, { once: true });
    oscillator.start(now);
    oscillator.stop(now + toneDuration);
  }

  private playBambooLead(context: AudioContext, note: string, frequency: number, duration: number, level: number): void {
    const body = context.createOscillator();
    const octave = context.createOscillator();
    if (!this.bambooWave) {
      // A hollow fundamental with a little third harmonic and very little high end.
      this.bambooWave = context.createPeriodicWave(new Float32Array(5), Float32Array.of(0, 1, 0.09, 0.17, 0.025));
    }
    body.setPeriodicWave(this.bambooWave);
    body.frequency.value = frequency;
    octave.type = "sine";
    // A slightly detuned octave tube adds motion without bending the melody pitch.
    octave.frequency.value = frequency * 2 * 2 ** (3 / 1200);
    const bodyGain = context.createGain(), octaveGain = context.createGain();
    const count = Math.max(4, Math.ceil(duration * 160) + 1);
    const bodyCurve = new Float32Array(count), octaveCurve = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const t = i * duration / (count - 1);
      const edge = Math.max(0, Math.min(1, t / Math.min(0.038, duration / 4), (duration - t) / Math.min(0.075, duration / 3)));
      const fade = edge * edge * (3 - 2 * edge);
      // Uneven shakes colour the upper tube while the body carries a continuous note.
      const shake = Math.sin(2 * Math.PI * 6.1 * t + 0.36 * Math.sin(2 * Math.PI * 1.7 * t));
      bodyCurve[i] = level * fade * (0.88 + 0.05 * shake);
      octaveCurve[i] = level * fade * (0.21 + 0.13 * Math.exp(-5 * t) + 0.07 * shake);
    }
    const now = context.currentTime;
    bodyGain.gain.setValueCurveAtTime(bodyCurve, now, duration);
    octaveGain.gain.setValueCurveAtTime(octaveCurve, now, duration);
    const stop = () => { body.stop(); octave.stop(); };
    this.noteVoices.set(note, stop);
    for (const [source, gain] of [[body, bodyGain], [octave, octaveGain]] as const) {
      source.connect(gain);
      gain.connect(context.destination);
      this.activeOscillators.add(source);
      source.onended = () => {
        this.activeOscillators.delete(source);
        if (this.noteVoices.get(note) === stop) this.noteVoices.delete(note);
        source.disconnect();
        gain.disconnect();
      };
      source.start(now);
      source.stop(now + duration);
    }
  }

  playBackingNote(note: string, duration: number, strength: number): void {
    if (this.muted || !Number.isFinite(duration) || duration <= 0 || strength <= 0) return;
    const frequency = noteToFrequency(note);
    const level = Math.min(1, strength) * 0.085;
    if (this.useHtmlAudioFallback) {
      void this.playHtmlTone(frequency, duration, level).catch(() => {});
      return;
    }
    const context = this.getContext();
    const now = context.currentTime;
    const voice = context.createOscillator();
    const gain = context.createGain();
    voice.type = "triangle";
    voice.frequency.value = frequency;
    gain.gain.setValueAtTime(0.00001, now);
    gain.gain.linearRampToValueAtTime(level, now + Math.min(0.012, duration / 4));
    gain.gain.exponentialRampToValueAtTime(Math.max(level * 0.24, 0.00001), now + duration * 0.8);
    gain.gain.exponentialRampToValueAtTime(0.00001, now + duration);
    voice.connect(gain);
    gain.connect(context.destination);
    this.activeOscillators.add(voice);
    voice.onended = () => {
      this.activeOscillators.delete(voice);
      voice.disconnect();
      gain.disconnect();
    };
    voice.start(now);
    voice.stop(now + duration);
  }

  stopAll(): void {
    this.stopInstrumental();
    for (const oscillator of this.activeOscillators) {
      try {
        oscillator.stop();
      } catch {
        // Oscillators may already have ended; emergency stop remains idempotent.
      }
    }
    this.activeOscillators.clear();
    this.noteVoices.clear();

    for (const audio of this.activeHtmlAudio) {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // A detached fallback audio element is already silent.
      }
    }
    this.activeHtmlAudio.clear();
  }

  private getContext(AudioContextClass = window.AudioContext ?? window.webkitAudioContext): AudioContext {
    if (this.context?.state === "closed") {
      this.context = null;
      this.bambooWave = null;
    }

    if (!this.context) {
      if (!AudioContextClass) {
        throw new Error("Web Audio is not supported in this browser.");
      }
      this.context = new AudioContextClass();
    }

    return this.context;
  }

  private playUnlockPulse(context: AudioContext) {
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(440, now);
    gain.gain.setValueAtTime(0.0001, now);
    oscillator.connect(gain);
    gain.connect(context.destination);
    this.activeOscillators.add(oscillator);
    oscillator.addEventListener("ended", () => this.activeOscillators.delete(oscillator), { once: true });
    oscillator.start(now);
    oscillator.stop(now + 0.02);
  }

  private async playHtmlTone(frequency: number, durationSeconds: number, level: number, note?: string): Promise<void> {
    const audio = new Audio(this.getToneDataUrl(frequency, durationSeconds, level));
    this.activeHtmlAudio.add(audio);
    const stop = () => { audio.pause(); audio.currentTime = 0; this.activeHtmlAudio.delete(audio); };
    if (note) this.noteVoices.set(note, stop);
    audio.addEventListener("ended", () => {
      this.activeHtmlAudio.delete(audio);
      if (note && this.noteVoices.get(note) === stop) this.noteVoices.delete(note);
    }, { once: true });
    try {
      await audio.play();
    } catch (error) {
      this.activeHtmlAudio.delete(audio);
      throw error;
    }
  }

  private getToneDataUrl(frequency: number, durationSeconds: number, level: number): string {
    const key = `${frequency}-${durationSeconds}-${level}`;
    const cached = this.toneCache.get(key);
    if (cached) {
      return cached;
    }

    const dataUrl = createToneDataUrl(frequency, durationSeconds, level);
    if (this.toneCache.size >= 128) this.toneCache.delete(this.toneCache.keys().next().value!);
    this.toneCache.set(key, dataUrl);
    return dataUrl;
  }
}

export function shakeEnvelopeAt(time: number, duration: number): number {
  const fade = Math.min(0.015, duration / 4);
  const edge = Math.max(0, Math.min(1, time / fade, (duration - time) / fade));
  return edge * (0.88 + 0.12 * Math.cos(2 * Math.PI * 16 * time));
}

export function createShakeEnvelope(duration: number, level: number): Float32Array {
  const count = Math.max(3, Math.ceil(duration * 200) + 1);
  return Float32Array.from({ length: count }, (_, i) => level * shakeEnvelopeAt(i * duration / (count - 1), duration));
}

function createToneDataUrl(frequency: number, durationSeconds: number, level: number): string {
  const sampleRate = 22050;
  const sampleCount = Math.max(1, Math.floor(durationSeconds * sampleRate));
  const bytes = new Uint8Array(44 + sampleCount * 2);
  const view = new DataView(bytes.buffer);

  writeString(bytes, 0, "RIFF");
  view.setUint32(4, 36 + sampleCount * 2, true);
  writeString(bytes, 8, "WAVE");
  writeString(bytes, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(bytes, 36, "data");
  view.setUint32(40, sampleCount * 2, true);

  for (let index = 0; index < sampleCount; index += 1) {
    const time = index / sampleRate;
    const envelope = shakeEnvelopeAt(time, durationSeconds);
    const triangle = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * frequency * time));
    const sample = triangle * level * envelope;
    view.setInt16(44 + index * 2, Math.max(-1, Math.min(1, sample)) * 32767, true);
  }

  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }

  return `data:audio/wav;base64,${window.btoa(binary)}`;
}

function writeString(bytes: Uint8Array, offset: number, text: string) {
  for (let index = 0; index < text.length; index += 1) {
    bytes[offset + index] = text.charCodeAt(index);
  }
}

export function noteToFrequency(note: string, octaveShift = 0): number {
  const match = /^([A-G](?:#|b)?)(-?\d+)$/.exec(note.trim());
  if (!match) {
    return 440;
  }

  const [, pitchClass, octaveText] = match;
  const octave = Number(octaveText);
  const semitoneOffset = NOTE_OFFSETS[pitchClass];
  if (semitoneOffset === undefined || !Number.isFinite(octave)) {
    return 440;
  }

  const semitonesFromA4 = semitoneOffset + (octave + octaveShift - 4) * 12;
  return 440 * 2 ** (semitonesFromA4 / 12);
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}
