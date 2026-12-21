import { describe, expect, it } from 'vitest';

import {
  ARRIVE_CURVE,
  cappedShare,
  cubicBezier,
  glide,
  glideStep,
  GLIDE_MAX_STEP_MS,
  LEAVE_CURVE,
  MAX_FRAME_MOVE,
} from './glide';

/** A frame scheduler the test drives: `run(now)` plays the waiting frame. */
function frames() {
  let waiting: ((now: number) => void) | undefined;
  return {
    schedule: (frame: (now: number) => void) => {
      waiting = frame;
      return () => {
        waiting = undefined;
      };
    },
    run(now: number) {
      const frame = waiting;
      waiting = undefined;
      frame?.(now);
    },
    get pending() {
      return waiting !== undefined;
    },
  };
}

describe('glideStep', () => {
  it('AC-001: a stalled frame advances the glide by one step at most', () => {
    expect(glideStep(0, 0, 16)).toBe(16);
    expect(glideStep(16, 16, 216)).toBe(16 + GLIDE_MAX_STEP_MS);
    expect(glideStep(10, 50, 40)).toBe(10);
  });
});

describe('cubicBezier', () => {
  it('matches the ends and the shape of the curves', () => {
    const linear = cubicBezier(0, 0, 1, 1);
    expect(linear(0.3)).toBeCloseTo(0.3, 3);
    expect(LEAVE_CURVE(0)).toBe(0);
    expect(LEAVE_CURVE(1)).toBe(1);
    expect(LEAVE_CURVE(0.5)).toBeGreaterThan(0.5);
    // AC-002: the window leaves evenly: after a sixth of the time not even a tenth of the way.
    expect(LEAVE_CURVE(1 / 6)).toBeLessThan(0.1);
    // The arrival is front-loaded: past half the way after a sixth.
    expect(ARRIVE_CURVE(1 / 6)).toBeGreaterThan(0.5);
  });
});

describe('glide', () => {
  it('AC-001: plays every step even when the page stalls between frames', () => {
    const clock = frames();
    const shares: number[] = [];
    let done = false;
    glide(
      {
        duration: 300,
        easing: (t) => t,
        onFrame: (share) => shares.push(share),
        onDone: () => {
          done = true;
        },
      },
      clock.schedule,
      () => 0,
    );
    // The page is busy for 200 ms before the first frame.
    clock.run(200);
    expect(shares[0]).toBeCloseTo(GLIDE_MAX_STEP_MS / 300, 5);
    let now = 200;
    while (clock.pending) {
      now += 16;
      clock.run(now);
    }
    expect(done).toBe(true);
    expect(shares.at(-1)).toBe(1);
    expect(shares.length).toBeGreaterThanOrEqual(8);
    for (let i = 1; i < shares.length; i++) {
      expect(shares[i]).toBeGreaterThan(shares[i - 1] ?? 0);
    }
  });

  it('stops without finishing', () => {
    const clock = frames();
    let done = false;
    const stop = glide(
      {
        duration: 100,
        onFrame: () => undefined,
        onDone: () => {
          done = true;
        },
      },
      clock.schedule,
      () => 0,
    );
    clock.run(16);
    stop();
    clock.run(500);
    expect(done).toBe(false);
    expect(clock.pending).toBe(false);
  });

  it('ends at once without a duration', () => {
    const clock = frames();
    const shares: number[] = [];
    glide({ duration: 0, onFrame: (share) => shares.push(share) }, clock.schedule, () => 0);
    clock.run(5);
    expect(shares).toEqual([1]);
  });

  it('spec 0167, AC-012: with a distance, no frame moves more than MAX_FRAME_MOVE, and it still ends at 1', () => {
    const clock = frames();
    const shares: number[] = [];
    let done = false;
    glide(
      {
        duration: 250,
        // Front-loaded like a window's arrival.
        easing: ARRIVE_CURVE,
        distance: 400,
        onFrame: (share) => shares.push(share),
        onDone: () => {
          done = true;
        },
      },
      clock.schedule,
      () => 0,
    );
    let now = 0;
    while (clock.pending) {
      // Safari draws seldom while the keyboard comes.
      now += 80;
      clock.run(now);
    }
    expect(done).toBe(true);
    expect(shares.at(-1)).toBe(1);
    let before = 0;
    for (const share of shares) {
      expect((share - before) * 400).toBeLessThanOrEqual(MAX_FRAME_MOVE + 1e-9);
      before = share;
    }
  });
});

describe('cappedShare', () => {
  it('spec 0167, AC-008: a share that would jump further than MAX_FRAME_MOVE goes that far only', () => {
    // 474 → 208 pt of a 702 pt slide in one frame (simulator, 21.12.).
    expect(cappedShare(0.325, 0.7, 702)).toBeCloseTo(0.325 + MAX_FRAME_MOVE / 702, 6);
    expect(cappedShare(0.3, 0.35, 702)).toBe(0.35);
    // Nothing to move: at its end.
    expect(cappedShare(0.2, 0.5, 0)).toBe(0.5);
    expect(MAX_FRAME_MOVE).toBe(80);
  });
});
