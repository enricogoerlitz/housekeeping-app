import { changeTraining, useWorkouts } from '@housekeeping/api';
import {
  adjustRest,
  backStation,
  endTimer,
  finishedSetCountdown,
  pauseTimer,
  rememberTemplate,
  removeTemplate,
  restFor,
  setCountdownEndAt,
  setExerciseRest,
  resumeTimer,
  skipPhase,
  startCircuit,
  startRestTimer,
  startSetCountdown,
  tickTimedSet,
  timerCues,
  timerState,
  type CircuitConfig,
  type RestSource,
  type SetSource,
  type TimerCue,
  type TimerRun,
  type TimerTemplate,
  type Workout,
} from '@housekeeping/core';
import { useWakeLock } from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

import { useSettings } from '@/lib/settings';

import { isTimerSoundUnlocked, playTimerCue, unlockTimerSound } from './timer-sound';

/** Saves the rest of a set's exercise in its training; a training gone or read-only is left. */
function rememberRest(source: RestSource, restS: number): void {
  try {
    changeTraining(source.workoutId, (workout) =>
      setExerciseRest(workout, source.exerciseId, restS),
    );
  } catch {
    // A former member's training cannot change; the timer goes on regardless.
  }
}

// Sport's one timer (spec 0131): the run lives in the device settings, so it survives a reload and
// a page change (REQ-006); this provider in Sport's frame ticks it, plays its cues anywhere in
// Sport and keeps the screen on while it runs (REQ-008).

/** The address of the full screen. */
export const TIMER_PATH = '/sport/timer';

interface TimerContextValue {
  run?: TimerRun;
  templates: TimerTemplate[];
  soundWhenMuted: boolean;
  setSoundWhenMuted: (on: boolean) => void;
  /**
   * From a tap: starts a Pausen-Timer and opens the full screen; from a ticked set (spec 0132,
   * REQ-008) with its exercise and without leaving the Trainingsmodus (`open: false`).
   */
  startRest: (seconds: number, options?: { open?: boolean; source?: RestSource }) => void;
  /**
   * Spec 0144, REQ-011: the Satz-Countdown of a set „Zeit“, without leaving the Trainingsmodus; when
   * it runs out, the set is ticked off and the exercise's rest starts.
   */
  startSetCountdown: (set: SetSource, durationS: number, name: string) => void;
  /** From a tap: starts a Zirkel-Timer, remembers it as template, opens the full screen. */
  startCircuit: (config: CircuitConfig, name: string) => void;
  /** „Nochmal“: the same timer from the start. */
  again: () => void;
  pause: () => void;
  resume: () => void;
  skip: () => void;
  back: () => void;
  adjust: (deltaS: number) => void;
  end: () => void;
  /** „Fertig“: no timer any more. */
  clear: () => void;
  removeTemplate: (id: string) => void;
}

const TimerContext = createContext<TimerContextValue | undefined>(undefined);

export function useSportTimer(): TimerContextValue {
  const value = useContext(TimerContext);
  if (!value) throw new Error('useSportTimer must be used inside TimerProvider');
  return value;
}

const cueListeners = new Set<(cue: TimerCue) => void>();

/** The full screen lights up on a phase change; ticks are only heard. */
export function useTimerCue(listener: (cue: TimerCue) => void): void {
  useEffect(() => {
    cueListeners.add(listener);
    return () => {
      cueListeners.delete(listener);
    };
  }, [listener]);
}

function cue(kind: TimerCue): void {
  playTimerCue(kind);
  for (const listener of cueListeners) listener(kind);
}

/** The clock for a view of the timer: ticks while `ticking`, four times a second. */
export function useTimerNow(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [ticking]);
  return now;
}

export function TimerProvider(props: { children: ReactNode }) {
  const settings = useSettings();
  const router = useRouter();
  const { timerRun: run, timerTemplates: templates, timerSoundWhenMuted, update } = settings;
  const running = run !== undefined;

  // After a reload the browser lets the page sound and hold the screen on only after a gesture:
  // the first touch anywhere wakes both again, without a button of its own.
  const [woken, setWoken] = useState(0);
  useEffect(() => {
    if (!running || Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (isTimerSoundUnlocked()) return;
    // WebKit counts the end of a touch as the gesture, not its start.
    const events = ['touchend', 'pointerup'] as const;
    const stop = () => {
      for (const event of events) document.removeEventListener(event, wake, { capture: true });
    };
    const wake = () => {
      stop();
      unlockTimerSound(timerSoundWhenMuted);
      setWoken((count) => count + 1);
    };
    for (const event of events) document.addEventListener(event, wake, { capture: true });
    return stop;
  }, [running, timerSoundWhenMuted]);

  const value = useMemo<TimerContextValue>(() => {
    const change = (next: (current: TimerRun, now: number) => TimerRun) => {
      if (!run) return;
      const changed = next(run, Date.now());
      if (changed !== run) update({ timerRun: changed });
    };
    const open = (started: TimerRun) => {
      unlockTimerSound(timerSoundWhenMuted);
      update({ timerRun: started });
      router.push(TIMER_PATH);
    };
    const startOne = (config: CircuitConfig, name: string) => {
      const now = Date.now();
      unlockTimerSound(timerSoundWhenMuted);
      update({
        timerRun: startCircuit(config, now, crypto.randomUUID(), name),
        timerTemplates: rememberTemplate(templates, { name, config }, now, crypto.randomUUID()),
      });
    };
    return {
      run,
      templates,
      soundWhenMuted: timerSoundWhenMuted,
      setSoundWhenMuted: (on) => update({ timerSoundWhenMuted: on }),
      startRest: (seconds, options) => {
        const started = startRestTimer(seconds, Date.now(), crypto.randomUUID(), options?.source);
        if (options?.open === false) {
          unlockTimerSound(timerSoundWhenMuted);
          update({ timerRun: started });
        } else open(started);
      },
      startSetCountdown: (set, durationS, name) => {
        unlockTimerSound(timerSoundWhenMuted);
        update({
          timerRun: startSetCountdown(durationS, Date.now(), crypto.randomUUID(), set, name),
        });
      },
      startCircuit: (config, name) => {
        startOne(config, name);
        router.push(TIMER_PATH);
      },
      again: () => {
        if (!run) return;
        unlockTimerSound(timerSoundWhenMuted);
        const now = Date.now();
        update({
          timerRun:
            run.mode === 'rest'
              ? startRestTimer(run.restS, now, crypto.randomUUID(), run.source)
              : startCircuit(run.config, now, crypto.randomUUID(), run.name),
        });
      },
      pause: () => change(pauseTimer),
      resume: () => {
        // The tap that resumes may also have to wake the sound after a reload.
        unlockTimerSound(timerSoundWhenMuted);
        change(resumeTimer);
      },
      skip: () => change(skipPhase),
      back: () => change(backStation),
      adjust: (deltaS) => {
        if (!run) return;
        const changed = adjustRest(run, deltaS, Date.now());
        if (changed === run) return;
        update({ timerRun: changed });
        // Spec 0132, AC-032: the exercise keeps the rest chosen for it in this training.
        if (
          changed.mode === 'rest' &&
          run.mode === 'rest' &&
          changed.source &&
          changed.restS !== run.restS
        ) {
          rememberRest(changed.source, changed.restS);
        }
      },
      end: () => change(endTimer),
      clear: () => update({ timerRun: undefined }),
      removeTemplate: (id) => update({ timerTemplates: removeTemplate(templates, id) }),
    };
  }, [run, templates, timerSoundWhenMuted, update, router]);

  return (
    <TimerContext.Provider value={value}>
      {props.children}
      {/* A changed run is looked at afresh: its own ticker from where it stands now. */}
      <TimerTicker key={run ? `${runVersion(run)}:${woken}` : 'none'} run={run} />
      {run?.mode === 'circuit' && run.set ? (
        <SetCountdownEnd key={runVersion(run)} run={run} />
      ) : null}
    </TimerContext.Provider>
  );
}

/**
 * Plays the cues of the running timer and keeps the screen on until it is finished. Any change of
 * the run (a skip, a pause, a new start) starts from where it stands: no tones for a jump
 * (AC-028); neither after a locked screen, whose gap `timerCues` leaves silent (AC-021).
 */
function TimerTicker(props: { run?: TimerRun }) {
  const { run } = props;
  const [finished, setFinished] = useState(() =>
    run ? timerState(run, Date.now()).finished : false,
  );
  useEffect(() => {
    if (!run) return;
    let state = timerState(run, Date.now());
    if (state.finished || state.paused) return;
    let previous = state.elapsedMs;
    const timer = setInterval(() => {
      state = timerState(run, Date.now());
      for (const kind of timerCues(state.phases, previous, state.elapsedMs)) cue(kind);
      previous = state.elapsedMs;
      if (state.finished) {
        setFinished(true);
        clearInterval(timer);
      }
    }, 200);
    return () => clearInterval(timer);
  }, [run]);
  useWakeLock(run !== undefined && !finished);
  return null;
}

/**
 * Spec 0144, AC-033, AC-036: when a Satz-Countdown runs out by itself (also while away from the
 * Trainingsmodus or before a reload), the set is ticked off once and the run becomes the exercise's
 * rest from the countdown's end; „Beenden“ ticks nothing. A training that cannot change (a former
 * member's, or gone) only ends the countdown.
 */
function SetCountdownEnd(props: { run: TimerRun }) {
  const { run } = props;
  const { update } = useSettings();
  const workouts = useWorkouts();
  // The newest list for the rest, without starting the wait anew on every sync.
  const latest = useRef(workouts);
  useEffect(() => {
    latest.current = workouts;
  }, [workouts]);
  useEffect(() => {
    if (run.mode !== 'circuit' || !run.set || run.endedAt !== undefined) return;
    if (run.pausedAt !== undefined) return;
    const complete = () => {
      const set = finishedSetCountdown(run, Date.now());
      if (!set) return;
      const endAt = setCountdownEndAt(run);
      let ticked: Workout | undefined;
      try {
        changeTraining(set.workoutId, (workout) => {
          ticked = tickTimedSet(workout, set, new Date(endAt).toISOString());
          return ticked;
        });
      } catch {
        ticked = undefined;
      }
      const exercise = ticked?.exercises.find((candidate) => candidate.id === set.exerciseId);
      if (!ticked || !exercise) {
        update({ timerRun: undefined });
        return;
      }
      const restS = restFor(latest.current, ticked, exercise);
      update({
        timerRun: startRestTimer(restS, endAt, crypto.randomUUID(), {
          workoutId: set.workoutId,
          exerciseId: set.exerciseId,
        }),
      });
    };
    const wait = Math.max(0, setCountdownEndAt(run) - Date.now());
    const timer = setTimeout(complete, wait);
    return () => clearTimeout(timer);
  }, [run, update]);
  return null;
}

/** What makes a run another one for the ticker: a start, a move, a pause, an end, a new length. */
function runVersion(run: TimerRun): string {
  return [
    run.id,
    run.startedAt,
    run.pausedAt ?? '',
    run.endedAt ?? '',
    run.mode === 'rest' ? run.restS : '',
  ].join(':');
}
