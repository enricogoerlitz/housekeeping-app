import { describe, expect, it } from 'vitest';

import {
  riseAfterReport,
  KEYBOARD_RISE,
  KEYBOARD_SINK,
  learnDelay,
  motionAnimation,
  motionShift,
  predictedDelay,
  type KeyboardMotion,
} from './keyboard-motion';

// Spec 0179: the iPhone keyboard's own motion, ahead of WebKit. A glide made when the keyboard is
// asked for (the tap) runs on the compositor when WebKit draws nothing; made at the report it
// started 30–50 ms late and then jumped (lab, simulator 22.12.).

const rise = (start: number): KeyboardMotion => ({ rising: true, start, ...KEYBOARD_RISE });

describe('keyboard motion', () => {
  it('AC-001: the delay from the tap to the keyboard is the median of the last readings', () => {
    let samples: number[] = [];
    for (const sample of [118, 103, 121, 138, 117]) samples = learnDelay(samples, sample);
    expect(predictedDelay(samples)).toBe(118);
  });

  it('AC-001: without a reading there is no prediction; the first keyboard comes as before', () => {
    expect(predictedDelay([])).toBeUndefined();
  });

  it('AC-001: a reading that is no keyboard coming (a field focused long before) is not learnt', () => {
    expect(learnDelay([110], 900)).toEqual([110]);
    expect(learnDelay([110], -5)).toEqual([110]);
  });

  it('AC-001: only the last readings count', () => {
    let samples: number[] = [];
    for (let i = 0; i < 20; i++) samples = learnDelay(samples, 100 + i);
    expect(samples).toHaveLength(7);
    expect(samples.at(-1)).toBe(119);
  });

  it('AC-002: a glide made before the keyboard starts holds its place until then, on the compositor', () => {
    const { keyframes, options } = motionAnimation(0, -300, rise(1100), 1000);
    expect(keyframes).toEqual([
      { transform: 'translateY(0px)', offset: 0 },
      {
        transform: 'translateY(0px)',
        offset: 100 / 450,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
      },
      { transform: 'translateY(-300px)', offset: 1 },
    ]);
    // No start time in the future: WebKit drew the element without its shift until then.
    expect(options).toEqual({ duration: 450, fill: 'forwards' });
  });

  it('AC-002: made at the keyboard start, it is the plain curve', () => {
    const { keyframes, options } = motionAnimation(
      -250,
      0,
      { rising: false, start: 50, ...KEYBOARD_SINK },
      50,
    );
    expect(keyframes).toEqual([
      { transform: 'translateY(-250px)', offset: 0 },
      { transform: 'translateY(0px)', offset: 1 },
    ]);
    expect(options).toEqual({
      duration: 120,
      easing: 'cubic-bezier(0.1, 0.1, 0.65, 1)',
      fill: 'forwards',
    });
  });

  it('AC-002: made after the keyboard started, it goes on from where the keyboard is, not from the start', () => {
    const motion = rise(1000);
    const { keyframes, options } = motionAnimation(0, -300, motion, 1100);
    const here = motionShift(0, -300, motion, 1100);
    expect(here).toBeLessThan(-150);
    expect(keyframes[0]).toEqual({ transform: `translateY(${here}px)`, offset: 0 });
    expect(keyframes.at(-1)).toEqual({ transform: 'translateY(-300px)', offset: 1 });
    expect(options.duration).toBe(250);
  });

  it('AC-002: made after the keyboard arrived, it stands at its end', () => {
    expect(motionShift(0, -300, rise(1000), 2000)).toBe(-300);
    expect(motionAnimation(0, -300, rise(1000), 2000).options.duration).toBe(0);
  });

  it('AC-002: by the clock it stands at its start until the keyboard moves', () => {
    expect(motionShift(10, -300, rise(1100), 1000)).toBe(10);
  });

  it('AC-013: in Safari the keyboard starts ~20 ms after its report, installed with it', () => {
    // Simulator 22.12.: timed +20 ms the floating field stood ~40 ms behind the keyboard in the
    // installed app, both in step in Safari.
    expect(riseAfterReport(false)).toBe(20);
    expect(riseAfterReport(true)).toBe(0);
  });
});

describe('spec 0218, REQ-012 (C15-02): a glide made in the tap follows the moved start', () => {
  it('AC-023: the tap task took 150 ms: the track starts 150 ms later and stands at its start', () => {
    const engine = rise(1100);
    const { track } = motionAnimation(0, -300, engine, 1000);
    // `afterTask` in keyboard.web.ts moves the predicted start in place.
    engine.start += 150;
    expect(track.start).toBe(1250);
    const along: KeyboardMotion = { rising: true, ...track };
    expect(motionShift(track.from, -300, along, 1250)).toBe(0);
  });

  it('AC-023: made after the keyboard started, the track keeps its own start', () => {
    const engine = rise(900);
    const { track } = motionAnimation(0, -300, engine, 1000);
    engine.start += 150;
    expect(track.start).toBe(1000);
  });
});
