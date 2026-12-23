import { z } from 'zod';

import type { Workout } from '../workouts';
import { completeSet, setValuesOf } from './training';

// The timers of Sport (spec 0131): the Pausen-Timer (one rest) and the Zirkel-Timer (rounds of
// stations, work and rest). A run stores only when it started, how it was moved and paused; every
// state is computed from that and the clock, so it is right again after a reload, a page change
// or a locked screen (REQ-006). The clock is passed in, so all of it is pure.

export const CIRCUIT_NAME_MAX = 40;

/** Limits of the Zirkel-Timer (spec 0131, Entscheidung 2). */
export const CIRCUIT_LIMITS = {
  rounds: { min: 1, max: 99 },
  stations: { min: 1, max: 30 },
  workS: { min: 5, max: 3600 },
  restS: { min: 0, max: 3600 },
  roundRestS: { min: 0, max: 3600 },
  countdownS: { min: 0, max: 60 },
} as const;

const seconds = (limit: { min: number; max: number }) =>
  z.number().int().min(limit.min).max(limit.max);

export const CircuitConfigSchema = z.object({
  rounds: seconds(CIRCUIT_LIMITS.rounds),
  stations: seconds(CIRCUIT_LIMITS.stations),
  workS: seconds(CIRCUIT_LIMITS.workS),
  restS: seconds(CIRCUIT_LIMITS.restS),
  roundRestS: seconds(CIRCUIT_LIMITS.roundRestS),
  countdownS: seconds(CIRCUIT_LIMITS.countdownS),
  /** Optional names by station, from station 1; an empty name means none. */
  stationNames: z.array(z.string().max(CIRCUIT_NAME_MAX)).max(CIRCUIT_LIMITS.stations.max),
});
export type CircuitConfig = z.infer<typeof CircuitConfigSchema>;

/** The form of a new Zirkel-Timer. */
export const DEFAULT_CIRCUIT: CircuitConfig = {
  rounds: 3,
  stations: 6,
  workS: 45,
  restS: 15,
  roundRestS: 60,
  countdownS: 10,
  stationNames: [],
};

/** The quick starts of the Pausen-Timer (REQ-001). */
export const REST_PRESETS_S = [60, 90, 120, 180] as const;
export const REST_MAX_S = 3600;

const moments = {
  id: z.string().min(1).max(64),
  /**
   * When „Starten“ was tapped; the total time counts from here. A move inside the Vorlauf moves it
   * along, because the Vorlauf never counts (spec 0201, REQ-015).
   */
  firstStartedAt: z.number(),
  /** Where elapsed time 0 lies on the clock; „Überspringen“ and „Zurück“ move it. */
  startedAt: z.number(),
  /** Paused time before the current pause. */
  pausedMs: z.number().min(0),
  pausedAt: z.number().optional(),
  /** „Beenden“ (or −15 s past the end) before the last phase ran out. */
  endedAt: z.number().optional(),
};

export const RestSourceSchema = z.object({ workoutId: z.uuid(), exerciseId: z.uuid() });
export type RestSource = z.infer<typeof RestSourceSchema>;

/** The set a Satz-Countdown counts down (spec 0144, REQ-011). */
export const SetSourceSchema = RestSourceSchema.extend({ setId: z.uuid() });
export type SetSource = z.infer<typeof SetSourceSchema>;

/** What a finished Zirkel wrote into its training, for „Rückgängig“ (spec 0234, REQ-006). */
export const CircuitEntrySchema = z.object({
  workoutId: z.uuid(),
  line: z.string().optional(),
  durationS: z.number().optional(),
  /** The training was made for it („Als Training eintragen“). */
  created: z.boolean().optional(),
  /** Taken back: it is not entered by itself again. */
  undone: z.boolean().optional(),
});
export type CircuitEntry = z.infer<typeof CircuitEntrySchema>;

export const TimerRunSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('rest'),
    restS: z.number().int().min(1).max(REST_MAX_S),
    /** The exercise of a training whose set started it (spec 0132, Entscheidung 7). */
    source: RestSourceSchema.optional(),
    ...moments,
  }),
  z.object({
    mode: z.literal('circuit'),
    config: CircuitConfigSchema,
    /** The template's name, for the head of the full screen. */
    name: z.string().max(CIRCUIT_NAME_MAX).optional(),
    /** A Satz-Countdown: the set it ticks off when it runs out (spec 0144, REQ-011). */
    set: SetSourceSchema.optional(),
    /** The training it was started in; its time goes there at the end (spec 0234, REQ-006). */
    workoutId: z.uuid().optional(),
    entry: CircuitEntrySchema.optional(),
    ...moments,
  }),
]);
export type TimerRun = z.infer<typeof TimerRunSchema>;

/** A stored run, or none when it is missing or damaged (AC-022). */
export function parseTimerRun(raw: unknown): TimerRun | undefined {
  const result = TimerRunSchema.safeParse(raw);
  return result.success ? result.data : undefined;
}

export type PhaseKind = 'countdown' | 'work' | 'rest' | 'roundRest';

export interface TimerPhase {
  kind: PhaseKind;
  durationMs: number;
  /** The round and station of the work, or of the work a rest follows. */
  round: number;
  station: number;
}

/** Countdown → work → rest → … → round rest (or the rest when it is 0) → …; 0 s phases fall out. */
export function circuitPhases(config: CircuitConfig): TimerPhase[] {
  const phases: TimerPhase[] = [];
  const add = (kind: PhaseKind, durationS: number, round: number, station: number) => {
    if (durationS > 0) phases.push({ kind, durationMs: durationS * 1000, round, station });
  };
  add('countdown', config.countdownS, 1, 1);
  for (let round = 1; round <= config.rounds; round += 1) {
    for (let station = 1; station <= config.stations; station += 1) {
      add('work', config.workS, round, station);
      const lastOfRound = station === config.stations;
      if (lastOfRound && round === config.rounds) continue;
      if (lastOfRound && config.roundRestS > 0) add('roundRest', config.roundRestS, round, station);
      else add('rest', config.restS, round, station);
    }
  }
  return phases;
}

/** How long a circuit takes without its countdown (AC-005). */
export function circuitDurationS(config: CircuitConfig): number {
  return (
    circuitPhases(config)
      .filter((phase) => phase.kind !== 'countdown')
      .reduce((sum, phase) => sum + phase.durationMs, 0) / 1000
  );
}

export function runPhases(run: TimerRun): TimerPhase[] {
  if (run.mode === 'circuit') return circuitPhases(run.config);
  return [{ kind: 'rest', durationMs: run.restS * 1000, round: 1, station: 1 }];
}

const fresh = (id: string, now: number) => ({
  id,
  firstStartedAt: now,
  startedAt: now,
  pausedMs: 0,
});

export function startRestTimer(
  restS: number,
  now: number,
  id: string,
  source?: RestSource,
): TimerRun {
  return {
    mode: 'rest',
    restS: Math.min(REST_MAX_S, Math.max(1, restS)),
    ...(source ? { source } : {}),
    ...fresh(id, now),
  };
}

export function startCircuit(
  config: CircuitConfig,
  now: number,
  id: string,
  name = '',
  workoutId?: string,
): TimerRun {
  return {
    mode: 'circuit',
    config,
    ...(name.trim() ? { name: name.trim() } : {}),
    ...(workoutId ? { workoutId } : {}),
    ...fresh(id, now),
  };
}

/** The moment the run is looked at: its end, its pause, or now. */
const reference = (run: TimerRun, now: number) => run.endedAt ?? run.pausedAt ?? now;

function elapsedOf(run: TimerRun, now: number): number {
  // A clock that went back before the start reads as the start.
  return Math.max(0, reference(run, now) - run.startedAt - run.pausedMs);
}

function phaseAt(phases: TimerPhase[], elapsed: number): { index: number; start: number } {
  let start = 0;
  for (let index = 0; index < phases.length; index += 1) {
    const end = start + phases[index]!.durationMs;
    if (elapsed < end) return { index, start };
    start = end;
  }
  return { index: phases.length, start };
}

export interface TimerState {
  phases: TimerPhase[];
  /** The phase running; undefined once finished. */
  phase?: TimerPhase;
  phaseIndex: number;
  remainingMs: number;
  elapsedMs: number;
  totalMs: number;
  finished: boolean;
  paused: boolean;
  round: number;
  rounds: number;
  station: number;
  stations: number;
  /** The station of the next work, while a countdown or a rest runs. */
  nextStation?: number;
  /**
   * From „Starten“ to the end without paused time and without the Vorlauf (Entscheidung 6 of spec
   * 0131, the Vorlauf left out by spec 0201, REQ-015).
   */
  totalTimeMs: number;
}

export function timerState(run: TimerRun, now: number): TimerState {
  const phases = runPhases(run);
  const totalMs = phases.reduce((sum, phase) => sum + phase.durationMs, 0);
  const elapsedMs = elapsedOf(run, now);
  const finished = run.endedAt !== undefined || elapsedMs >= totalMs;
  const at = phaseAt(phases, elapsedMs);
  const phase = finished ? undefined : phases[at.index];
  const shown = phase ?? phases[phases.length - 1];
  const nextWork =
    phase && phase.kind !== 'work'
      ? phases.slice(at.index + 1).find((candidate) => candidate.kind === 'work')
      : undefined;
  return {
    phases,
    phase,
    phaseIndex: at.index,
    remainingMs: phase ? at.start + phase.durationMs - elapsedMs : 0,
    elapsedMs,
    totalMs,
    finished,
    paused: !finished && run.pausedAt !== undefined,
    round: shown?.round ?? 1,
    rounds: run.mode === 'circuit' ? run.config.rounds : 1,
    station: shown?.station ?? 1,
    stations: run.mode === 'circuit' ? run.config.stations : 1,
    ...(nextWork ? { nextStation: nextWork.station } : {}),
    totalTimeMs: Math.max(
      0,
      Math.min(elapsedMs, totalMs) -
        Math.min(elapsedMs, countdownMs(phases)) +
        run.startedAt -
        run.firstStartedAt,
    ),
  };
}

const countdownMs = (phases: readonly TimerPhase[]) =>
  phases[0]?.kind === 'countdown' ? phases[0].durationMs : 0;

/**
 * Moves the run so that `elapsed` is where it stands now (or at its pause). A move from inside the
 * Vorlauf takes the start of the total time along: the Vorlauf is no part of it.
 */
function moveTo(run: TimerRun, elapsed: number, now: number): TimerRun {
  const startedAt = reference(run, now) - run.pausedMs - elapsed;
  const inCountdown = elapsedOf(run, now) < countdownMs(runPhases(run));
  return {
    ...run,
    startedAt,
    ...(inCountdown ? { firstStartedAt: run.firstStartedAt + startedAt - run.startedAt } : {}),
  };
}

export function pauseTimer(run: TimerRun, now: number): TimerRun {
  if (run.pausedAt !== undefined || timerState(run, now).finished) return run;
  return { ...run, pausedAt: now };
}

export function resumeTimer(run: TimerRun, now: number): TimerRun {
  if (run.pausedAt === undefined) return run;
  const { pausedAt, ...rest } = run;
  return { ...rest, pausedMs: run.pausedMs + Math.max(0, now - pausedAt) };
}

/** „Überspringen“: to the start of the next phase; past the last one the run is finished. */
export function skipPhase(run: TimerRun, now: number): TimerRun {
  const state = timerState(run, now);
  if (state.finished) return run;
  return moveTo(run, state.elapsedMs + state.remainingMs, now);
}

/** „Zurück“: to the start of the work before this phase, or of this phase when there is none. */
export function backStation(run: TimerRun, now: number): TimerRun {
  const state = timerState(run, now);
  if (state.finished) return run;
  const starts = state.phases.map((_, index) =>
    state.phases.slice(0, index).reduce((sum, phase) => sum + phase.durationMs, 0),
  );
  let target = state.phaseIndex;
  for (let index = state.phaseIndex - 1; index >= 0; index -= 1) {
    if (state.phases[index]!.kind === 'work') {
      target = index;
      break;
    }
  }
  return moveTo(run, starts[target] ?? 0, now);
}

/** −15 s / +15 s of the Pausen-Timer; below the time already run the rest is over (AC-003). */
export function adjustRest(run: TimerRun, deltaS: number, now: number): TimerRun {
  if (run.mode !== 'rest' || timerState(run, now).finished) return run;
  const restS = Math.min(REST_MAX_S, run.restS + deltaS);
  if (restS * 1000 <= elapsedOf(run, now)) return endTimer(run, now);
  return { ...run, restS };
}

/** „Beenden“: finished with the time so far. */
export function endTimer(run: TimerRun, now: number): TimerRun {
  if (timerState(run, now).finished) return run;
  return { ...run, endedAt: now };
}

// --- Satz-Countdown (spec 0144, REQ-011, Entscheidung 11) ----------------------------------------

/** The Vorlauf of a Satz-Countdown: time to get into the plank. */
export const SET_COUNTDOWN_LEAD_S = 5;

/** AC-033: a Zirkel of one station: Vorlauf, then the set's time (5 s to 1 h). */
export function startSetCountdown(
  durationS: number,
  now: number,
  id: string,
  set: SetSource,
  name: string,
): TimerRun {
  const { workS } = CIRCUIT_LIMITS;
  const title = name.trim().slice(0, CIRCUIT_NAME_MAX);
  const config: CircuitConfig = {
    rounds: 1,
    stations: 1,
    workS: Math.min(workS.max, Math.max(workS.min, Math.round(durationS))),
    restS: 0,
    roundRestS: 0,
    countdownS: SET_COUNTDOWN_LEAD_S,
    stationNames: title ? [title] : [],
  };
  return {
    mode: 'circuit',
    config,
    ...(title ? { name: title } : {}),
    set,
    ...fresh(id, now),
  };
}

/** What the set's tile shows while its countdown runs; undefined for any other run or set. */
export function setCountdownView(
  run: TimerRun | undefined,
  setId: string,
  now: number,
): { phase: 'countdown' | 'work'; remainingMs: number } | undefined {
  if (!run || run.mode !== 'circuit' || run.set?.setId !== setId) return undefined;
  const state = timerState(run, now);
  if (state.finished || !state.phase) return undefined;
  return {
    phase: state.phase.kind === 'countdown' ? 'countdown' : 'work',
    remainingMs: state.remainingMs,
  };
}

/** AC-033: „Gleich: Plank 0:05“ in the Vorlauf, then „Plank 0:42“. */
export function setCountdownLabel(run: TimerRun, now: number): string | undefined {
  if (run.mode !== 'circuit' || !run.set) return undefined;
  const view = setCountdownView(run, run.set.setId, now);
  if (!view) return undefined;
  const name = run.name ?? 'Satz';
  const clock = timerClock(view.remainingMs);
  return view.phase === 'countdown' ? `Gleich: ${name} ${clock}` : `${name} ${clock}`;
}

/** AC-034: whole seconds of work so far („Stopp“), at least 1 once the work began. */
export function heldSeconds(run: TimerRun, now: number): number {
  if (run.mode !== 'circuit') return 0;
  const lead = run.config.countdownS * 1000;
  const work = Math.min(elapsedOf(run, now), lead + run.config.workS * 1000) - lead;
  return work <= 0 ? 0 : Math.max(1, Math.floor(work / 1000));
}

/** AC-033, AC-035, AC-036: the set of a countdown that ran out by itself (not „Beenden“). */
export function finishedSetCountdown(run: TimerRun, now: number): SetSource | undefined {
  if (run.mode !== 'circuit' || !run.set || run.endedAt !== undefined) return undefined;
  return timerState(run, now).finished ? run.set : undefined;
}

/**
 * AC-034, AC-036: ticks the counted set off at `now` (with the held time after „Stopp“), only while
 * it is open, so a second look or a set taken back meanwhile changes nothing.
 */
export function tickTimedSet(
  workout: Workout,
  set: SetSource,
  now: string,
  durationS?: number,
): Workout {
  const exercise = workout.exercises.find((candidate) => candidate.id === set.exerciseId);
  const current = exercise?.sets.find((candidate) => candidate.id === set.setId);
  if (!current || current.doneAt !== undefined) return workout;
  // Spec 0154, REQ-017: the time it was to run stays its plan.
  const held = durationS === undefined ? undefined : { ...setValuesOf(current), durationS };
  return completeSet(workout, set.exerciseId, set.setId, held, now);
}

/** When the countdown runs out on the clock, paused time included (AC-036). */
export function setCountdownEndAt(run: TimerRun): number {
  const total = runPhases(run).reduce((sum, phase) => sum + phase.durationMs, 0);
  return run.startedAt + run.pausedMs + total;
}

/**
 * Spec 0234, AC-024: the seconds of a Zirkel that ran to its end („Geschafft“); undefined while it
 * runs, after „Beenden“, for a Satz-Countdown and when most of it was skipped.
 */
export function circuitTotal(run: TimerRun, now: number): number | undefined {
  if (run.mode !== 'circuit' || run.set || run.endedAt !== undefined) return undefined;
  const state = timerState(run, now);
  if (!state.finished) return undefined;
  const totalS = Math.round(state.totalTimeMs / 1000);
  return totalS * 2 >= circuitDurationS(run.config) ? totalS : undefined;
}

export type TimerCue = 'tick' | 'work' | 'rest' | 'done';

/**
 * The cues between two looks at the run (REQ-008): 3, 2, 1 s before a phase ends a tick, at its
 * end the tone of what comes next. A gap of more than 2 s (a locked screen, a skip) plays nothing
 * (AC-021, AC-028): late tones would only confuse.
 */
export const CUE_MAX_GAP_MS = 2000;

export function timerCues(phases: TimerPhase[], fromMs: number, toMs: number): TimerCue[] {
  if (toMs <= fromMs || toMs - fromMs > CUE_MAX_GAP_MS) return [];
  const inWindow = (at: number) => at > fromMs && at <= toMs;
  const cues: { at: number; cue: TimerCue }[] = [];
  let start = 0;
  phases.forEach((phase, index) => {
    const end = start + phase.durationMs;
    for (const before of [3000, 2000, 1000]) {
      const at = end - before;
      if (at > start && inWindow(at)) cues.push({ at, cue: 'tick' });
    }
    if (inWindow(end)) {
      const next = phases[index + 1];
      cues.push({
        at: end,
        cue: next === undefined ? 'done' : next.kind === 'work' ? 'work' : 'rest',
      });
    }
    start = end;
  });
  return cues.sort((a, b) => a.at - b.at).map((entry) => entry.cue);
}

/** „0:23“, „1:02:05“: whole seconds, rounded up while counting down. */
export function timerClock(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** The bar over the tab bar (REQ-010): „Zirkel · Runde 3/8 · 0:23“. */
export function timerBarLabel(run: TimerRun, now: number): string {
  const state = timerState(run, now);
  if (run.mode === 'rest') {
    if (state.finished) return 'Pause vorbei';
    return withPause(`Pause · ${timerClock(state.remainingMs)}`, state.paused);
  }
  const counting = setCountdownLabel(run, now);
  if (counting) return withPause(counting, state.paused);
  if (state.finished) return 'Zirkel · Geschafft';
  const where =
    state.phase?.kind === 'countdown'
      ? 'Vorlauf'
      : state.rounds > 1
        ? `Runde ${state.round}/${state.rounds}`
        : `Station ${state.station}/${state.stations}`;
  return withPause(`Zirkel · ${where} · ${timerClock(state.remainingMs)}`, state.paused);
}

const withPause = (label: string, paused: boolean) => (paused ? `${label} · angehalten` : label);

const PHASE_NAMES: Record<PhaseKind, string> = {
  countdown: 'Vorlauf',
  work: 'Arbeit',
  rest: 'Pause',
  roundRest: 'Rundenpause',
};

function spokenTime(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  const parts = [
    minutes > 0 ? `${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'}` : '',
    rest > 0 || minutes === 0 ? `${rest} ${rest === 1 ? 'Sekunde' : 'Sekunden'}` : '',
  ];
  return parts.filter(Boolean).join(' ');
}

export interface TimerTexts {
  /** The head: „Pausen-Timer“, „Zirkel-Timer“ or „Zirkel · Beine“. */
  title: string;
  /** „Arbeit“, „Pause“, …, or the end: „Geschafft“, „Beendet“, „Pause vorbei“. */
  phase: string;
  /** The name of the station at work. */
  station?: string;
  /** „Runde 1/3 · Station 3/6“; only for a running circuit. */
  where?: string;
  /** In a countdown or rest: „Als Nächstes: Plank“. */
  next?: string;
  /** What a screen reader hears for the digits. */
  spoken: string;
}

/** The words of the full screen (REQ-007, AC-024). */
export function timerTexts(run: TimerRun, now: number): TimerTexts {
  const state = timerState(run, now);
  const title =
    run.mode === 'rest'
      ? 'Pausen-Timer'
      : run.set
        ? `Satz · ${run.name ?? 'Countdown'}`
        : run.name
          ? `Zirkel · ${run.name}`
          : 'Zirkel-Timer';
  if (state.finished || !state.phase) {
    const phase =
      run.mode === 'rest' ? 'Pause vorbei' : run.endedAt !== undefined ? 'Beendet' : 'Geschafft';
    return { title, phase, spoken: phase };
  }
  const phase = PHASE_NAMES[state.phase.kind];
  const spoken = `${phase}, noch ${spokenTime(state.remainingMs)}`;
  if (run.mode === 'rest') return { title, phase, spoken };
  const nameOf = (station: number) => run.config.stationNames[station - 1]?.trim() || undefined;
  const where = [
    state.rounds > 1 ? `Runde ${state.round}/${state.rounds}` : '',
    state.stations > 1 ? `Station ${state.station}/${state.stations}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const next =
    state.nextStation === undefined
      ? undefined
      : (nameOf(state.nextStation) ??
        (state.stations > 1 ? `Station ${state.nextStation}` : undefined));
  return {
    title,
    phase,
    station: state.phase.kind === 'work' ? nameOf(state.station) : undefined,
    where: where || undefined,
    next: next ? `Als Nächstes: ${next}` : undefined,
    spoken,
  };
}
