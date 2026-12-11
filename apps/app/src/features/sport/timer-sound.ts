import type { TimerCue } from '@housekeeping/core';

// The tones of Sport's timer (spec 0131, REQ-008, Entscheidung 7 and 8): made with Web Audio, no
// audio file. Browsers (iOS above all) play Web Audio only after a gesture, so the tap that starts
// a timer calls `unlockTimerSound`. iPhone limits: Web Audio follows the silent switch unless the
// audio session is `playback`, which pauses other apps' music; with the screen locked the page is
// suspended and nothing sounds. Vibration where the device can (Android; Safari cannot).

type AudioContextClass = new () => AudioContext;

interface AudioSessionLike {
  type: string;
}

let context: AudioContext | undefined;

function audioClass(): AudioContextClass | undefined {
  const scope = globalThis as {
    AudioContext?: AudioContextClass;
    webkitAudioContext?: AudioContextClass;
  };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

function audioSession(): AudioSessionLike | undefined {
  return (globalThis.navigator as { audioSession?: AudioSessionLike } | undefined)?.audioSession;
}

/** Whether the device lets the page choose to sound despite the silent switch (iPhone, REQ-009). */
export function canSoundWhenMuted(): boolean {
  return audioSession() !== undefined;
}

/** Whether a tap has woken the sound since the page loaded. */
export function isTimerSoundUnlocked(): boolean {
  return context !== undefined && context.state !== 'closed';
}

/**
 * Called from the tap that starts a timer: sets the audio session, creates or wakes the context.
 * `whenMuted`: `playback` sounds despite the silent switch and pauses other music; otherwise the
 * page's default (`auto`, ambient for Web Audio), which mixes with music and obeys the switch.
 */
export function unlockTimerSound(whenMuted: boolean): void {
  try {
    const session = audioSession();
    if (session) session.type = whenMuted ? 'playback' : 'auto';
  } catch {
    // The setting is a wish; the timer runs without it.
  }
  try {
    const Audio = audioClass();
    if (!Audio) return;
    context ??= new Audio();
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    // A silent tone in the gesture keeps older iOS versions unlocked.
    tone(context, context.currentTime, 0.01, 440, 0);
  } catch {
    context = undefined;
  }
}

function tone(audio: AudioContext, at: number, seconds: number, hz: number, volume: number): void {
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = hz;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.01);
  gain.gain.linearRampToValueAtTime(0, at + seconds);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(at);
  oscillator.stop(at + seconds + 0.02);
}

/** Each cue: its tones (offset s, length s, Hz) and its vibration (ms). */
const CUES: Record<TimerCue, { tones: [number, number, number][]; vibrate: number[] }> = {
  tick: { tones: [[0, 0.12, 660]], vibrate: [60] },
  // Work: high and long; rest: low; the end: three rising tones.
  work: { tones: [[0, 0.5, 1320]], vibrate: [350] },
  rest: { tones: [[0, 0.5, 440]], vibrate: [150, 100, 150] },
  done: {
    tones: [
      [0, 0.18, 660],
      [0.25, 0.18, 880],
      [0.5, 0.4, 1320],
    ],
    vibrate: [200, 100, 200, 100, 400],
  },
};

/** Plays a cue where the device allows it; without sound the colour and the digits still say it. */
export function playTimerCue(cue: TimerCue): void {
  const shape = CUES[cue];
  try {
    if (context && context.state !== 'closed') {
      if (context.state === 'suspended') void context.resume().catch(() => undefined);
      const start = context.currentTime + 0.02;
      for (const [offset, length, hz] of shape.tones)
        tone(context, start + offset, length, hz, cue === 'tick' ? 0.25 : 0.35);
    }
  } catch {
    // No sound.
  }
  try {
    const vibrate = (
      globalThis.navigator as { vibrate?: (pattern: number[]) => boolean } | undefined
    )?.vibrate;
    vibrate?.call(globalThis.navigator, shape.vibrate);
  } catch {
    // No vibration (AC-029).
  }
}
