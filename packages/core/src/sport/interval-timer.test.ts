import { describe, expect, it } from 'vitest';

import {
  adjustRest,
  backStation,
  circuitDurationS,
  circuitPhases,
  endTimer,
  finishedSetCountdown,
  heldSeconds,
  parseTimerRun,
  pauseTimer,
  resumeTimer,
  SET_COUNTDOWN_LEAD_S,
  setCountdownEndAt,
  setCountdownLabel,
  setCountdownView,
  skipPhase,
  startCircuit,
  startRestTimer,
  startSetCountdown,
  tickTimedSet,
  timerBarLabel,
  timerClock,
  timerCues,
  timerState,
  timerTexts,
  type CircuitConfig,
  type TimerRun,
} from './interval-timer';
import type { Workout } from '../workouts';

const T0 = 1_765_440_000_000;
const s = (seconds: number) => seconds * 1000;

const config = (patch: Partial<CircuitConfig> = {}): CircuitConfig => ({
  rounds: 1,
  stations: 1,
  workS: 45,
  restS: 15,
  roundRestS: 0,
  countdownS: 10,
  stationNames: [],
  ...patch,
});

const tabata = config({ rounds: 8, stations: 1, workS: 20, restS: 10 });

/** Phases as „kind seconds“, the way the spec writes them. */
const shape = (c: CircuitConfig) =>
  circuitPhases(c).map((phase) => `${phase.kind} ${phase.durationMs / 1000}`);

describe('rest timer (REQ-001)', () => {
  it('AC-001: starts with the chosen time and counts down from the clock', () => {
    const run = startRestTimer(90, T0, 'r1');
    expect(timerClock(timerState(run, T0).remainingMs)).toBe('1:30');
    expect(timerClock(timerState(run, T0 + s(1)).remainingMs)).toBe('1:29');
    expect(timerState(run, T0).phase?.kind).toBe('rest');
  });

  it('spec 0132, AC-032: a rest from a set knows its exercise, also after +15 s and a reload', () => {
    const source = {
      workoutId: '00000000-0000-4000-8000-000000000010',
      exerciseId: '00000000-0000-4000-8000-000000001001',
    };
    const run = adjustRest(startRestTimer(90, T0, 'r1', source), 15, T0);
    expect(run).toMatchObject({ restS: 105, source });
    expect(parseTimerRun(JSON.parse(JSON.stringify(run)))).toEqual(run);
    expect(startRestTimer(90, T0, 'r1')).not.toHaveProperty('source');
  });

  it('AC-002: +15 s and −15 s change the time left', () => {
    const run = startRestTimer(60, T0, 'r1');
    const plus = adjustRest(run, 15, T0);
    expect(timerClock(timerState(plus, T0).remainingMs)).toBe('1:15');
    const back = adjustRest(plus, -15, T0);
    expect(timerClock(timerState(back, T0).remainingMs)).toBe('1:00');
  });

  it('AC-002: +15 s stops at one hour', () => {
    const run = startRestTimer(3600, T0, 'r1');
    expect(timerState(adjustRest(run, 15, T0), T0).totalMs).toBe(s(3600));
  });

  it('AC-003: −15 s with 0:10 left ends the rest', () => {
    const run = startRestTimer(60, T0, 'r1');
    const now = T0 + s(50);
    const state = timerState(adjustRest(run, -15, now), now);
    expect(state.finished).toBe(true);
    expect(timerBarLabel(adjustRest(run, -15, now), now)).toBe('Pause vorbei');
  });

  it('AC-004: „Überspringen“ ends the rest at once', () => {
    const run = startRestTimer(90, T0, 'r1');
    expect(timerState(skipPhase(run, T0 + s(5)), T0 + s(5)).finished).toBe(true);
  });

  it('±15 s does nothing to a circuit', () => {
    const run = startCircuit(tabata, T0, 'c1');
    expect(adjustRest(run, 15, T0)).toBe(run);
  });
});

describe('phase sequence (REQ-003)', () => {
  it('AC-009: 2 rounds × 2 stations with a round rest', () => {
    expect(shape(config({ rounds: 2, stations: 2, workS: 20, restS: 10, roundRestS: 30 }))).toEqual(
      [
        'countdown 10',
        'work 20',
        'rest 10',
        'work 20',
        'roundRest 30',
        'work 20',
        'rest 10',
        'work 20',
      ],
    );
  });

  it('AC-010: Tabata is 8 × work 20 and 7 × rest 10, no rest at the end', () => {
    const phases = shape(tabata);
    expect(phases.filter((p) => p === 'work 20')).toHaveLength(8);
    expect(phases.filter((p) => p === 'rest 10')).toHaveLength(7);
    expect(phases.at(-1)).toBe('work 20');
  });

  it('AC-011: no rest and no countdown leave out those phases', () => {
    expect(shape(config({ stations: 3, restS: 0, countdownS: 0, workS: 30 }))).toEqual([
      'work 30',
      'work 30',
      'work 30',
    ]);
  });

  it('phases carry their round and station', () => {
    const phases = circuitPhases(config({ rounds: 2, stations: 2, workS: 20, restS: 10 }));
    expect(phases.map((p) => `${p.kind}:${p.round}/${p.station}`)).toEqual([
      'countdown:1/1',
      'work:1/1',
      'rest:1/1',
      'work:1/2',
      'rest:1/2',
      'work:2/1',
      'rest:2/1',
      'work:2/2',
    ]);
  });

  it('AC-005: the duration leaves out the countdown', () => {
    expect(
      circuitDurationS(
        config({ rounds: 3, stations: 6, workS: 45, restS: 15, roundRestS: 60, countdownS: 10 }),
      ),
    ).toBe(19 * 60 + 15);
  });
});

describe('controls (REQ-004)', () => {
  // 1 round × 6 stations, 45/15, countdown 10: work n starts at 10 + (n−1)·60.
  const circuit = config({ stations: 6, workS: 45, restS: 15 });
  const workStart = (n: number) => T0 + s(10 + (n - 1) * 60);

  it('AC-012: „Zurück“ in station 3 restarts station 2', () => {
    const run = startCircuit(circuit, T0, 'c1');
    const now = workStart(3) + s(20);
    const state = timerState(backStation(run, now), now);
    expect(state.phase?.kind).toBe('work');
    expect(state.station).toBe(2);
    expect(state.remainingMs).toBe(s(45));
  });

  it('AC-013: „Zurück“ in the rest after station 3 restarts station 3', () => {
    const run = startCircuit(circuit, T0, 'c1');
    const now = workStart(3) + s(50);
    expect(timerState(run, now).phase?.kind).toBe('rest');
    const state = timerState(backStation(run, now), now);
    expect([state.phase?.kind, state.station, state.remainingMs]).toEqual(['work', 3, s(45)]);
  });

  it('AC-013: „Zurück“ in the first work restarts it', () => {
    const run = startCircuit(circuit, T0, 'c1');
    const now = workStart(1) + s(30);
    const state = timerState(backStation(run, now), now);
    expect([state.station, state.remainingMs]).toEqual([1, s(45)]);
  });

  it('AC-014: a paused timer keeps its time, and runs on from there', () => {
    const run = startCircuit(circuit, T0, 'c1');
    const pausedAt = workStart(2) + s(15);
    const paused = pauseTimer(run, pausedAt);
    expect(timerClock(timerState(paused, pausedAt + s(120)).remainingMs)).toBe('0:30');
    expect(timerState(paused, pausedAt + s(120)).paused).toBe(true);
    const resumed = resumeTimer(paused, pausedAt + s(120));
    expect(timerClock(timerState(resumed, pausedAt + s(120)).remainingMs)).toBe('0:30');
    expect(timerClock(timerState(resumed, pausedAt + s(125)).remainingMs)).toBe('0:25');
  });

  it('pausing twice or resuming a running timer changes nothing', () => {
    const run = startCircuit(circuit, T0, 'c1');
    expect(resumeTimer(run, T0 + s(3))).toBe(run);
    const paused = pauseTimer(run, T0 + s(3));
    expect(pauseTimer(paused, T0 + s(9))).toBe(paused);
  });

  it('„Überspringen“ goes to the start of the next phase, also while paused', () => {
    const run = pauseTimer(startCircuit(circuit, T0, 'c1'), workStart(1) + s(5));
    const now = workStart(1) + s(60);
    const state = timerState(skipPhase(run, now), now);
    expect([state.phase?.kind, state.station, state.remainingMs, state.paused]).toEqual([
      'rest',
      1,
      s(15),
      true,
    ]);
  });

  it('AC-015: „Überspringen“ in the last work finishes the circuit', () => {
    const run = startCircuit(circuit, T0, 'c1');
    const now = workStart(6) + s(5);
    expect(timerState(skipPhase(run, now), now).finished).toBe(true);
  });

  it('„Beenden“ finishes with the time so far', () => {
    const run = startCircuit(circuit, T0, 'c1');
    const state = timerState(endTimer(run, T0 + s(100)), T0 + s(500));
    expect(state.finished).toBe(true);
    // Without the 10 s Vorlauf (spec 0201, REQ-015).
    expect(state.totalTimeMs).toBe(s(90));
  });

  it('controls do nothing once finished', () => {
    const run = endTimer(startCircuit(circuit, T0, 'c1'), T0 + s(30));
    expect(skipPhase(run, T0 + s(40))).toBe(run);
    expect(backStation(run, T0 + s(40))).toBe(run);
    expect(pauseTimer(run, T0 + s(40))).toBe(run);
    expect(endTimer(run, T0 + s(40))).toBe(run);
  });
});

describe('state from the clock (REQ-006, REQ-007)', () => {
  it('AC-020: a run read back from storage shows the same state', () => {
    const run = startCircuit(config({ stations: 6 }), T0, 'c1');
    const stored: unknown = JSON.parse(JSON.stringify(run));
    const now = T0 + s(10 + 60 + 15);
    const read = parseTimerRun(stored);
    expect(read).toEqual(run);
    expect(timerState(read as TimerRun, now)).toEqual(timerState(run, now));
    expect(timerClock(timerState(run, now).remainingMs)).toBe('0:30');
  });

  it('AC-021: after 40 s with the screen locked the state is as if it had not been', () => {
    const run = startCircuit(tabata, T0, 'c1');
    const state = timerState(run, T0 + s(10 + 30 + 10));
    expect([state.phase?.kind, state.round, timerClock(state.remainingMs)]).toEqual([
      'work',
      2,
      '0:10',
    ]);
  });

  it('AC-022: a damaged stored run is no run', () => {
    expect(parseTimerRun(undefined)).toBeUndefined();
    expect(parseTimerRun('kaputt')).toBeUndefined();
    expect(parseTimerRun({ mode: 'rest', id: 'x', restS: -5 })).toBeUndefined();
    const run = startCircuit(tabata, T0, 'c1');
    expect(parseTimerRun({ ...run, config: { ...tabata, rounds: 0 } })).toBeUndefined();
  });

  // Spec 0201, REQ-015 (SH11-06) replaces AC-025 of spec 0131 („4:00“ counted the Vorlauf).
  it('AC-033 (spec 0201): Tabata 8 × 20/10 with countdown 10 takes 3:50 without its countdown', () => {
    const run = startCircuit(tabata, T0, 'c1');
    const state = timerState(run, T0 + s(300));
    expect(state.finished).toBe(true);
    expect(timerClock(state.totalTimeMs)).toBe('3:50');
  });

  it('AC-033: 1 round × 5 s with 10 s countdown says „Gesamtzeit 0:05“; during the countdown 0:00', () => {
    const one = config({ workS: 5, restS: 0, roundRestS: 0, countdownS: 10 });
    const run = startCircuit(one, T0, 'c1');
    expect(timerState(run, T0 + s(4)).totalTimeMs).toBe(0);
    const state = timerState(run, T0 + s(60));
    expect(state.finished).toBe(true);
    expect(timerClock(state.totalTimeMs)).toBe('0:05');
  });

  it('total time leaves out paused time and the countdown, skips in the work shorten it', () => {
    let run = startCircuit(tabata, T0, 'c1');
    run = pauseTimer(run, T0 + s(5));
    run = resumeTimer(run, T0 + s(65));
    run = skipPhase(run, T0 + s(66)); // skips the 4 s of countdown left: not counted either way
    expect(timerState(run, T0 + s(1000)).totalTimeMs).toBe(s(230));
    let skipped = startCircuit(tabata, T0, 'c2');
    skipped = skipPhase(skipped, T0 + s(15)); // 15 s of the first work left
    expect(timerState(skipped, T0 + s(1000)).totalTimeMs).toBe(s(215));
  });

  it('AC-024: the rest names the next station; round and station of the rest', () => {
    const run = startCircuit(
      config({
        rounds: 3,
        stations: 6,
        stationNames: ['Kniebeuge', 'Liegestütze', 'Burpees', 'Plank'],
      }),
      T0,
      'c1',
    );
    const state = timerState(run, T0 + s(10 + 2 * 60 + 50));
    expect([state.phase?.kind, state.round, state.station, state.nextStation]).toEqual([
      'rest',
      1,
      3,
      4,
    ]);
  });

  it('the round rest names station 1 of the next round', () => {
    const run = startCircuit(config({ rounds: 2, stations: 2, roundRestS: 60 }), T0, 'c1');
    const state = timerState(run, T0 + s(10 + 45 + 15 + 45 + 5));
    expect([state.phase?.kind, state.round, state.nextStation]).toEqual(['roundRest', 1, 1]);
  });

  it('a clock before the start reads as the start', () => {
    const run = startRestTimer(90, T0, 'r1');
    expect(timerState(run, T0 - s(30)).remainingMs).toBe(s(90));
  });
});

describe('cues (REQ-008)', () => {
  /** Cues of a run ticking every 250 ms from `from` to `to`. */
  function ticking(run: TimerRun, from: number, to: number) {
    const phases = timerState(run, from).phases;
    const cues: string[] = [];
    let previous = timerState(run, from).elapsedMs;
    for (let now = from + 250; now <= to; now += 250) {
      const elapsed = timerState(run, now).elapsedMs;
      cues.push(...timerCues(phases, previous, elapsed));
      previous = elapsed;
    }
    return cues;
  }

  it('AC-027: three ticks, then the low tone of the rest', () => {
    const run = startCircuit(tabata, T0, 'c1');
    expect(ticking(run, T0 + s(10 + 16), T0 + s(10 + 20))).toEqual([
      'tick',
      'tick',
      'tick',
      'rest',
    ]);
  });

  it('work starts with its own tone after the countdown', () => {
    const run = startCircuit(tabata, T0, 'c1');
    expect(ticking(run, T0 + s(6), T0 + s(10))).toEqual(['tick', 'tick', 'tick', 'work']);
  });

  it('the end of the last phase sounds „done“', () => {
    const run = startRestTimer(60, T0, 'r1');
    expect(ticking(run, T0 + s(56), T0 + s(61))).toEqual(['tick', 'tick', 'tick', 'done']);
  });

  it('AC-028: a jump (lock, skip) plays nothing for the time jumped', () => {
    const phases = circuitPhases(tabata);
    expect(timerCues(phases, s(5), s(45))).toEqual([]);
    expect(timerCues(phases, s(5), s(5))).toEqual([]);
    expect(timerCues(phases, s(9), s(8))).toEqual([]);
  });

  it('a phase of 3 s or less gets no tick at its own start', () => {
    const phases = circuitPhases(config({ stations: 2, workS: 5, restS: 2, countdownS: 0 }));
    // Rest 5–7 s: ticks at 6 s only; 5 s is the start of the rest.
    expect(timerCues(phases, s(4.9), s(6.5))).toEqual(['rest', 'tick']);
  });
});

describe('bar (REQ-010)', () => {
  it('AC-032: a circuit with 8 rounds in round 3', () => {
    const run = startCircuit(tabata, T0, 'c1');
    // Round 3 work starts at 10 + 2·30 = 70 s; 0:23 left of a 20 s work is impossible, use rest.
    expect(timerBarLabel(run, T0 + s(70 + 5))).toBe('Zirkel · Runde 3/8 · 0:15');
    const long = startCircuit(config({ rounds: 8, workS: 60 }), T0, 'c2');
    expect(timerBarLabel(long, T0 + s(10 + 2 * 75 + 37))).toBe('Zirkel · Runde 3/8 · 0:23');
  });

  it('AC-032: one round shows the station, the countdown says so', () => {
    const run = startCircuit(config({ stations: 6 }), T0, 'c1');
    expect(timerBarLabel(run, T0 + s(3))).toBe('Zirkel · Vorlauf · 0:07');
    expect(timerBarLabel(run, T0 + s(10 + 3 * 60 + 22))).toBe('Zirkel · Station 4/6 · 0:23');
  });

  it('a rest timer, paused', () => {
    const run = pauseTimer(startRestTimer(90, T0, 'r1'), T0 + s(18));
    expect(timerBarLabel(run, T0 + s(60))).toBe('Pause · 1:12 · angehalten');
  });

  it('AC-034: a finished circuit', () => {
    const run = startCircuit(tabata, T0, 'c1');
    expect(timerBarLabel(run, T0 + s(400))).toBe('Zirkel · Geschafft');
  });

  it('clock texts', () => {
    expect(timerClock(0)).toBe('0:00');
    expect(timerClock(1)).toBe('0:01');
    expect(timerClock(s(59.2))).toBe('1:00');
    expect(timerClock(s(3725))).toBe('1:02:05');
  });
});

describe('full screen texts (REQ-007)', () => {
  const names = ['Kniebeuge', 'Liegestütze', 'Burpees', 'Plank'];
  const circuit = config({ rounds: 3, stations: 6, stationNames: names });

  it('AC-024: the rest after station 3 names „Plank“ next', () => {
    const run = startCircuit(circuit, T0, 'c1', 'Beine');
    expect(timerTexts(run, T0 + s(10 + 2 * 60 + 50))).toEqual({
      title: 'Zirkel · Beine',
      phase: 'Pause',
      station: undefined,
      where: 'Runde 1/3 · Station 3/6',
      next: 'Als Nächstes: Plank',
      spoken: 'Pause, noch 10 Sekunden',
    });
  });

  it('a work shows its station name; a station without one its number next', () => {
    const run = startCircuit(circuit, T0, 'c1');
    expect(timerTexts(run, T0 + s(10 + 60 + 5))).toMatchObject({
      title: 'Zirkel-Timer',
      phase: 'Arbeit',
      station: 'Liegestütze',
      next: undefined,
    });
    expect(timerTexts(run, T0 + s(10 + 4 * 60 + 50)).next).toBe('Als Nächstes: Station 6');
  });

  it('the countdown, the round rest and a single station', () => {
    const run = startCircuit(config({ rounds: 2, roundRestS: 60 }), T0, 'c1');
    expect(timerTexts(run, T0 + s(2))).toMatchObject({ phase: 'Vorlauf', where: 'Runde 1/2' });
    expect(timerTexts(run, T0 + s(60)).phase).toBe('Rundenpause');
    expect(timerTexts(run, T0 + s(60)).next).toBeUndefined();
  });

  it('a rest timer and the ends', () => {
    const rest = startRestTimer(90, T0, 'r1');
    expect(timerTexts(rest, T0 + s(5))).toMatchObject({
      title: 'Pausen-Timer',
      phase: 'Pause',
      spoken: 'Pause, noch 1 Minute 25 Sekunden',
    });
    expect(timerTexts(rest, T0 + s(5)).where).toBeUndefined();
    expect(timerTexts(rest, T0 + s(100)).phase).toBe('Pause vorbei');
    const run = startCircuit(tabata, T0, 'c1');
    expect(timerTexts(run, T0 + s(400)).phase).toBe('Geschafft');
    expect(timerTexts(endTimer(run, T0 + s(30)), T0 + s(40)).phase).toBe('Beendet');
  });
});

describe('Satz-Countdown (spec 0144, REQ-011)', () => {
  const source = {
    workoutId: '11111111-1111-4111-8111-111111111111',
    exerciseId: '22222222-2222-4222-8222-222222222222',
    setId: '33333333-3333-4333-8333-333333333333',
  };
  const plank = () => startSetCountdown(45, T0, 'run-1', source, 'Plank');

  it('AC-033: 5 s Vorlauf, then the set time as one station, named after the exercise', () => {
    const run = plank();
    expect(run).toMatchObject({
      mode: 'circuit',
      set: source,
      name: 'Plank',
      config: {
        rounds: 1,
        stations: 1,
        workS: 45,
        restS: 0,
        roundRestS: 0,
        countdownS: SET_COUNTDOWN_LEAD_S,
        stationNames: ['Plank'],
      },
    });
    expect(SET_COUNTDOWN_LEAD_S).toBe(5);
    expect(parseTimerRun(JSON.parse(JSON.stringify(run)))).toEqual(run);
    // Short or long sets stay within the Zirkel-Timer's limits.
    expect(startSetCountdown(2, T0, 'r', source, 'X')).toMatchObject({ config: { workS: 5 } });
    expect(startSetCountdown(7200, T0, 'r', source, 'X')).toMatchObject({
      config: { workS: 3600 },
    });
  });

  it('AC-033: the tile and the chip show „Gleich: Plank 0:05“, then „Plank 0:42“', () => {
    const run = plank();
    expect(setCountdownView(run, source.setId, T0)).toEqual({
      phase: 'countdown',
      remainingMs: s(5),
    });
    expect(setCountdownLabel(run, T0)).toBe('Gleich: Plank 0:05');
    expect(setCountdownView(run, source.setId, T0 + s(5))).toEqual({
      phase: 'work',
      remainingMs: s(45),
    });
    expect(setCountdownLabel(run, T0 + s(8))).toBe('Plank 0:42');
    expect(timerBarLabel(run, T0 + s(8))).toBe('Plank 0:42');
    expect(timerTexts(run, T0 + s(8)).title).toBe('Satz · Plank');
    // Another set, a rest or a finished countdown shows nothing.
    expect(setCountdownView(run, 'other', T0)).toBeUndefined();
    expect(setCountdownView(run, source.setId, T0 + s(50))).toBeUndefined();
    expect(setCountdownView(startRestTimer(90, T0, 'r'), source.setId, T0)).toBeUndefined();
    expect(setCountdownView(undefined, source.setId, T0)).toBeUndefined();
    expect(setCountdownLabel(startRestTimer(90, T0, 'r'), T0)).toBeUndefined();
  });

  it('AC-033: ran out on its own after 50 s: the set to tick, and when it ended', () => {
    const run = plank();
    expect(finishedSetCountdown(run, T0 + s(49))).toBeUndefined();
    expect(finishedSetCountdown(run, T0 + s(50))).toEqual(source);
    expect(setCountdownEndAt(run)).toBe(T0 + s(50));
    // A pause of 10 s moves the end.
    const paused = resumeTimer(pauseTimer(run, T0 + s(10)), T0 + s(20));
    expect(finishedSetCountdown(paused, T0 + s(55))).toBeUndefined();
    expect(setCountdownEndAt(paused)).toBe(T0 + s(60));
    // A Zirkel without a set is no set countdown.
    expect(finishedSetCountdown(startCircuit(config(), T0, 'c'), T0 + s(3600))).toBeUndefined();
  });

  it('AC-034: „Stopp“ after 30 s of work holds 0:30', () => {
    const run = plank();
    expect(heldSeconds(run, T0 + s(35))).toBe(30);
    expect(heldSeconds(run, T0 + s(5) + 400)).toBe(1);
    expect(heldSeconds(run, T0 + s(90))).toBe(45);
    expect(heldSeconds(run, T0 + s(2))).toBe(0);
  });

  it('AC-035: „Beenden“ ticks nothing', () => {
    const ended = endTimer(plank(), T0 + s(20));
    expect(finishedSetCountdown(ended, T0 + s(60))).toBeUndefined();
    expect(setCountdownView(ended, source.setId, T0 + s(21))).toBeUndefined();
  });

  it('AC-034, AC-036: ticks the open set once, with the held time; a done or gone set stays', () => {
    const workout: Workout = {
      id: source.workoutId,
      householdId: '44444444-4444-4444-8444-444444444444',
      memberId: '55555555-5555-4555-8555-555555555555',
      sportKey: 'mat',
      name: null,
      date: '2026-12-11',
      status: 'planned',
      durationS: null,
      note: null,
      capture: null,
      exercises: [
        {
          id: source.exerciseId,
          name: 'Plank',
          logType: 'time',
          sets: [{ id: source.setId, durationS: 45 }],
        },
      ],
      editedAt: '2026-12-11T08:00:00.000Z',
      planEntryId: null,
      seriesId: null,
      occurrenceDate: null,
    };
    const at = '2026-12-11T08:01:00.000Z';
    const ran = tickTimedSet(workout, source, at);
    // Spec 0154, REQ-017: the time it was to run stays its plan.
    expect(ran.exercises[0]?.sets[0]).toEqual({
      id: source.setId,
      durationS: 45,
      planDurationS: 45,
      doneAt: at,
    });
    // Ticking again leaves it as it is (never takes it back).
    expect(tickTimedSet(ran, source, '2026-12-11T08:02:00.000Z')).toBe(ran);
    const held = tickTimedSet(workout, source, at, 30);
    expect(held.exercises[0]?.sets[0]).toEqual({
      id: source.setId,
      durationS: 30,
      planDurationS: 45,
      doneAt: at,
    });
    expect(tickTimedSet(workout, { ...source, setId: 'gone' }, at)).toBe(workout);
  });

  it('AC-036: after a reload the stored run still reads as ran out, so it is ticked', () => {
    const stored = parseTimerRun(JSON.parse(JSON.stringify(plank())));
    expect(stored && finishedSetCountdown(stored, T0 + s(3600))).toEqual(source);
  });
});
