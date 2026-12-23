import { EASE_OUT } from './dom-input';
import { cubicBezier } from './glide';

// Spec 0179: the iPhone keyboard's own motion, ahead of WebKit. Around the keyboard WebKit draws
// nothing for 40–300 ms and reports `visualViewport` late, but a Web Animation it already has runs
// on the compositor meanwhile. Made when the keyboard is asked for (the tap), with the keyboard
// height remembered from the last report and the delay learnt from the last taps, a glide moves
// with the keyboard; made at the report it started 30–50 ms late and then jumped (lab page,
// simulator 22.12.). The keyboard's curves were measured frame by frame in spec 0175.

/** A movement's duration and CSS curve. */
export interface MotionTiming {
  duration: number;
  curve: readonly [number, number, number, number];
}

/** The keyboard rising: about 350 ms, fast first and slowly settling (spec 0175). */
export const KEYBOARD_RISE: MotionTiming = { duration: 350, curve: [0.25, 0.9, 0.3, 1] };
/** The keyboard going: about 120 ms (spec 0175). */
export const KEYBOARD_SINK: MotionTiming = { duration: 120, curve: [0.1, 0.1, 0.65, 1] };

/**
 * When the keyboard starts to rise, from WebKit's report: in Safari about 20 ms after it (the field
 * was ~30 ms ahead without), installed with it (timed +20 ms the field stood ~40 ms behind, timed
 * −20 ms a window came with the keyboard but the floating field up to 130 pt ahead; simulator 22.12.).
 */
export function riseAfterReport(installed: boolean): number {
  return installed ? 0 : 20;
}

/** The keyboard going starts this long after the field lost the cursor (spec 0175). */
export function sinkDelay(installed: boolean): number {
  return installed ? 44 : 36;
}

/** The keyboard's movement now under way or coming: when it starts (`performance.now()`). */
export interface KeyboardMotion extends MotionTiming {
  rising: boolean;
  start: number;
}

/** When the keyboard has arrived (or gone). */
export function motionEnd(motion: KeyboardMotion): number {
  return motion.start + motion.duration;
}

const motionCss = (timing: MotionTiming) => `cubic-bezier(${timing.curve.join(', ')})`;

/** The readings kept, the newest last. */
const KEPT = 7;
/** A reading outside these is no keyboard coming with a tap (a field focused before, a stall). */
const SHORTEST = 20;
const LONGEST = 400;

/** The readings of ms from the tap to the keyboard's report, with `sample` taken in. */
export function learnDelay(samples: readonly number[], sample: number): number[] {
  if (!(sample >= SHORTEST && sample <= LONGEST)) return [...samples];
  return [...samples, Math.round(sample)].slice(-KEPT);
}

/**
 * The keyboard starts with its report (±10 ms, lab 22.12.): the delay from the tap is the median of
 * the last readings. None yet: no prediction, the first keyboard comes as before (spec 0179, D-02).
 */
export function predictedDelay(samples: readonly number[]): number | undefined {
  if (samples.length === 0) return undefined;
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2);
}

/** How far the keyboard is at `now` (0..1). */
function motionShare(motion: KeyboardMotion, now: number): number {
  const t = (now - motion.start) / motion.duration;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return cubicBezier(...motion.curve)(t);
}

/** Where a node gliding from `from` to `to` with the keyboard stands at `now`. */
export function motionShift(from: number, to: number, motion: KeyboardMotion, now: number): number {
  return Math.round(from + (to - from) * motionShare(motion, now));
}

const at = (y: number) => `translateY(${y}px)`;

/** The eased part of a glide: from `from` at `start` over `duration` on `curve`. */
export interface MotionTrack extends MotionTiming {
  from: number;
  start: number;
}

/**
 * A Web Animation moving a node from `from` to `to` (px) with the keyboard, made at `now`. Before
 * the keyboard starts it holds its place by a keyframe, never by a start time in the future: WebKit
 * drew the node without its shift until such a start. Made after the keyboard started it goes on
 * from where the keyboard is.
 */
export function motionAnimation(
  from: number,
  to: number,
  motion: KeyboardMotion,
  now: number,
): { keyframes: Keyframe[]; options: KeyframeAnimationOptions; track: MotionTrack } {
  const hold = Math.round(motion.start - now);
  // Spec 0218, REQ-012 (C15-02): held for the keyboard, the start is read from `motion` each time:
  // `expectKeyboard` moves it in place once the tap's task has ended (the animation itself starts
  // only when WebKit draws after that task), and whatever glides along follows it.
  const track: MotionTrack = {
    from,
    get start() {
      return motion.start;
    },
    duration: motion.duration,
    curve: motion.curve,
  };
  if (hold > 0) {
    const duration = hold + motion.duration;
    return {
      keyframes: [
        { transform: at(from), offset: 0 },
        { transform: at(from), offset: hold / duration, easing: motionCss(motion) },
        { transform: at(to), offset: 1 },
      ],
      options: { duration, fill: 'forwards' },
      track,
    };
  }
  if (hold === 0) {
    return {
      keyframes: [
        { transform: at(from), offset: 0 },
        { transform: at(to), offset: 1 },
      ],
      options: { duration: motion.duration, easing: motionCss(motion), fill: 'forwards' },
      track,
    };
  }
  const left = Math.max(0, motion.duration + hold);
  const here = motionShift(from, to, motion, now);
  return {
    keyframes: [
      { transform: at(here), offset: 0 },
      { transform: at(to), offset: 1 },
    ],
    options: {
      duration: left,
      easing: motionCss({ duration: left, curve: EASE_OUT }),
      fill: 'forwards',
    },
    track: { from: here, start: now, duration: left, curve: EASE_OUT },
  };
}
