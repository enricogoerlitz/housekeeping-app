import {
  changeCircuitTemplate,
  changeTraining,
  deleteCircuitTemplate,
  deleteWorkout,
  saveWorkout,
  takeOverCircuits,
  useActiveHouseholdId,
  useCircuitTemplates,
  useCurrentMemberId,
  useToday,
} from '@housekeeping/api';
import {
  adjustRest,
  backStation,
  circuitChoices,
  circuitTemplateNamed,
  circuitTotal,
  endTimer,
  enterCircuit,
  finishedSetCountdown,
  pauseTimer,
  rememberTemplate,
  removeTemplate,
  sameCircuit,
  setCountdownEndAt,
  resumeTimer,
  skipPhase,
  takeBackCircuit,
  startCircuit,
  startRestTimer,
  startSetCountdown,
  tickTimedSet,
  timerCues,
  timerState,
  type CircuitChoice,
  type CircuitConfig,
  type CircuitEntry,
  type RestSource,
  type SetSource,
  type TimerCue,
  type TimerRun,
} from '@housekeeping/core';
import { toast, useWakeLock } from '@housekeeping/ui';
import { usePathname, useRouter } from 'expo-router';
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

import { undoAction, useOnlineOnly } from '@/features/shell/offline';
import { storedTimerRun, useSettings, type LocalSettings } from '@/lib/settings';

import { tellRefusal } from './training-change';
import { isTimerSoundUnlocked, playTimerCue, unlockTimerSound } from './timer-sound';

/** The address of the full screen. */
export const TIMER_PATH = '/sport/timer';

interface TimerContextValue {
  run?: TimerRun;
  /** The household's templates and this device's, the one started last first (spec 0234). */
  templates: CircuitChoice[];
  soundWhenMuted: boolean;
  setSoundWhenMuted: (on: boolean) => void;
  /**
   * From a tap: starts a Pausen-Timer and opens the full screen (spec 0148: never after a set).
   */
  startRest: (seconds: number, options?: { open?: boolean; source?: RestSource }) => void;
  /**
   * Spec 0144, REQ-011: the Satz-Countdown of a set „Zeit“, without leaving the Trainingsmodus; when
   * it runs out, the set is ticked off and the exercise's rest starts.
   */
  startSetCountdown: (set: SetSource, durationS: number, name: string) => void;
  /**
   * From a tap: starts a Zirkel-Timer and opens the full screen. A new name becomes a template of
   * the household (spec 0234, AC-014); `workoutId` is the training that gets its time at the end.
   */
  startCircuit: (config: CircuitConfig, name: string, workoutId?: string) => void;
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
  /** „Als Vorlage speichern“ or „Vorlage ändern“ for the household (spec 0234, REQ-004). */
  saveTemplate: (config: CircuitConfig, name: string) => void;
  removeTemplate: (template: CircuitChoice) => void;
  /** Spec 0234, REQ-006: enters the finished Zirkel into a training of the user's choice … */
  enterInto: (workoutId: string) => void;
  /** … or as a training of today. */
  enterAsTraining: () => void;
  /** „Rückgängig“ of the entry. */
  takeBackEntry: () => void;
}

const TimerContext = createContext<TimerContextValue | undefined>(undefined);

export function useSportTimer(): TimerContextValue {
  const value = useContext(TimerContext);
  if (!value) throw new Error('useSportTimer must be used inside TimerProvider');
  return value;
}

/** Writes the finished Zirkel into the training; undefined when that is gone or cannot change. */
function enterRun(run: TimerRun, workoutId: string, now: number): CircuitEntry | undefined {
  let entry: CircuitEntry | undefined;
  try {
    changeTraining(workoutId, (workout) => {
      const entered = enterCircuit(workout, run, now);
      entry = entered.entry;
      return entered.workout;
    });
  } catch {
    // A former member's training, or no household any more: it is offered on the timer instead.
    return undefined;
  }
  return entry && (entry.line !== undefined || entry.durationS !== undefined) ? entry : undefined;
}

/** Takes the entry out of its training again; one made only for it goes. */
function takeBack(entry: CircuitEntry): void {
  let untouched = false;
  const changed = changeTraining(entry.workoutId, (workout) => {
    const before = takeBackCircuit(workout, entry);
    untouched =
      entry.created === true &&
      before.note === null &&
      before.durationS === null &&
      before.exercises.length === 0 &&
      !before.capture;
    return untouched ? workout : before;
  });
  if (untouched && !changed) deleteWorkout(entry.workoutId);
}

/** A template of this device is the household's now; its place in the list stays (last started). */
const movedHome = (deviceId: string, id: string | undefined) => (current: LocalSettings) => {
  const usedAt = current.timerTemplates.find((template) => template.id === deviceId)?.usedAt;
  return {
    timerTemplates: removeTemplate(current.timerTemplates, deviceId),
    ...(id !== undefined && usedAt !== undefined
      ? {
          circuitUses: {
            ...current.circuitUses,
            [id]: Math.max(usedAt, current.circuitUses[id] ?? 0),
          },
        }
      : {}),
  };
};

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
  const { timerRun: run, timerTemplates: own, circuitUses, timerSoundWhenMuted, update } = settings;
  const household = useCircuitTemplates();
  const me = useCurrentMemberId();
  const today = useToday();
  const online = useOnlineOnly();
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
    // On this device first, so it is never lost; from there to the household (spec 0234, AC-014).
    const bringHome = (config: CircuitConfig, name: string, arrived?: () => void) => {
      const list = rememberTemplate(own, { name, config }, Date.now(), crypto.randomUUID());
      update({ timerTemplates: list });
      if (online.disabled || !name.trim()) return;
      void takeOverCircuits(list.slice(0, 1), (deviceId, id) => {
        update(movedHome(deviceId, id));
        arrived?.();
      });
    };
    const startOne = (config: CircuitConfig, name: string, workoutId?: string) => {
      const now = Date.now();
      unlockTimerSound(timerSoundWhenMuted);
      update({ timerRun: startCircuit(config, now, crypto.randomUUID(), name, workoutId) });
      const known = circuitTemplateNamed(household, name);
      if (known) update({ circuitUses: { ...circuitUses, [known.id]: now } });
      // Other settings today do not change the household's template; this device remembers them.
      if (!known || !sameCircuit(known.config, config)) bringHome(config, known ? '' : name);
    };
    const enter = (workoutId: string) => {
      if (!run) return;
      const entry = enterRun(run, workoutId, Date.now());
      if (entry) update({ timerRun: { ...run, entry } as TimerRun });
      else toast.show({ message: 'Dieses Training lässt sich nicht ändern.' });
    };
    return {
      run,
      templates: circuitChoices(household, own, circuitUses),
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
      startCircuit: (config, name, workoutId) => {
        startOne(config, name, workoutId);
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
              : startCircuit(run.config, now, crypto.randomUUID(), run.name, run.workoutId),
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
        if (changed !== run) update({ timerRun: changed });
      },
      end: () => change(endTimer),
      clear: () => update({ timerRun: undefined }),
      saveTemplate: (config, name) => {
        const known = circuitTemplateNamed(household, name);
        if (!known) {
          bringHome(config, name, () =>
            toast.show({ message: `Vorlage „${name.trim()}“ gespeichert` }),
          );
          return;
        }
        try {
          const undo = changeCircuitTemplate(known.id, config);
          toast.show({
            message: `Vorlage „${known.name}“ geändert`,
            actionLabel: 'Rückgängig',
            onAction: undoAction(undo),
          });
        } catch (caught) {
          tellRefusal(caught, 'Die Vorlage ließ sich nicht ändern.');
        }
      },
      removeTemplate: (template) => {
        if (template.source !== 'household') {
          update({ timerTemplates: removeTemplate(own, template.id) });
          return;
        }
        try {
          const undo = deleteCircuitTemplate(template.id);
          toast.show({
            message: `Vorlage „${template.name}“ gelöscht`,
            actionLabel: 'Rückgängig',
            onAction: undoAction(undo),
          });
        } catch (caught) {
          tellRefusal(caught, 'Die Vorlage ließ sich nicht löschen.');
        }
      },
      enterInto: enter,
      enterAsTraining: () => {
        if (!run || !me) return;
        try {
          const created = saveWorkout({
            memberId: me,
            sportKey: 'functional',
            name: (run.mode === 'circuit' && run.name) || null,
            date: today,
            durationS: null,
            note: null,
          });
          const entry = enterRun(run, created.id, Date.now());
          if (entry)
            update({ timerRun: { ...run, entry: { ...entry, created: true } } as TimerRun });
        } catch (caught) {
          tellRefusal(caught, 'Das ließ sich nicht eintragen.');
        }
      },
      takeBackEntry: () => {
        if (run?.mode !== 'circuit' || !run.entry) return;
        try {
          takeBack(run.entry);
        } catch (caught) {
          tellRefusal(caught, 'Das ließ sich nicht zurücknehmen.');
          return;
        }
        update({ timerRun: { ...run, entry: { ...run.entry, undone: true } } });
      },
    };
  }, [
    run,
    own,
    household,
    circuitUses,
    timerSoundWhenMuted,
    update,
    router,
    me,
    today,
    online.disabled,
  ]);

  return (
    <TimerContext.Provider value={value}>
      {props.children}
      {/* A changed run is looked at afresh: its own ticker from where it stands now. */}
      <TimerTicker key={run ? `${runVersion(run)}:${woken}` : 'none'} run={run} />
      {run?.mode === 'circuit' && run.set ? (
        <SetCountdownEnd key={runVersion(run)} run={run} />
      ) : null}
      {run?.mode === 'circuit' && run.workoutId && !run.entry ? (
        <CircuitEnd key={runVersion(run)} run={run} workoutId={run.workoutId} />
      ) : null}
      {settings.timerTemplatesTaken ? null : <TemplateTakeover />}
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
 * Spec 0144, AC-036; spec 0148, AC-016: when a Satz-Countdown runs out by itself (also away from
 * the training's page or after a reload), the set is ticked off once and the timer ends; no rest
 * follows (spec 0148, Entscheidung 8). „Beenden“ ticks nothing. A training that cannot change (a
 * former member's, or gone) only ends the countdown.
 */
function SetCountdownEnd(props: { run: TimerRun }) {
  const { run } = props;
  const { update } = useSettings();
  useEffect(() => {
    if (run.mode !== 'circuit' || !run.set || run.endedAt !== undefined) return;
    if (run.pausedAt !== undefined) return;
    const complete = () => {
      const set = finishedSetCountdown(run, Date.now());
      if (!set) return;
      try {
        changeTraining(set.workoutId, (workout) =>
          tickTimedSet(workout, set, new Date(setCountdownEndAt(run)).toISOString()),
        );
      } catch {
        // A training that cannot change only ends the countdown.
      }
      update({ timerRun: undefined });
    };
    const wait = Math.max(0, setCountdownEndAt(run) - Date.now());
    const timer = setTimeout(complete, wait);
    return () => clearTimeout(timer);
  }, [run, update]);
  return null;
}

/**
 * Spec 0234, REQ-006: a Zirkel started in a training enters its time and a line there when it ran to
 * its end, also away from the timer or after a reload, and once: what the device has stored says
 * whether another tab did it already (AC-025). „Beenden“ enters nothing by itself.
 */
function CircuitEnd(props: { run: TimerRun; workoutId: string }) {
  const { run, workoutId } = props;
  const { update } = useSettings();
  const pathname = usePathname();
  const elsewhere = useRef(false);
  useEffect(() => {
    elsewhere.current = pathname !== TIMER_PATH;
  }, [pathname]);
  useEffect(() => {
    if (run.endedAt !== undefined || run.pausedAt !== undefined) return;
    let gone = false;
    const complete = async () => {
      const stored = await storedTimerRun();
      if (gone || stored?.mode !== 'circuit' || stored.id !== run.id) return;
      if (stored.entry) {
        update({ timerRun: stored });
        return;
      }
      const now = Math.max(Date.now(), setCountdownEndAt(run));
      if (circuitTotal(run, now) === undefined) return;
      const entry = enterRun(run, workoutId, now);
      if (!entry) return;
      const entered = { ...run, entry } as TimerRun;
      update({ timerRun: entered });
      if (!elsewhere.current) return;
      toast.show({
        message: 'Zirkel im Training eingetragen',
        actionLabel: 'Rückgängig',
        onAction: () => {
          takeBack(entry);
          update((current) =>
            current.timerRun?.id === run.id
              ? { timerRun: { ...entered, entry: { ...entry, undone: true } } as TimerRun }
              : {},
          );
        },
      });
    };
    const wait = Math.max(0, setCountdownEndAt(run) - Date.now());
    const timer = setTimeout(() => void complete(), wait);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [run, workoutId, update]);
  return null;
}

/**
 * Spec 0234, REQ-005: brings the templates this device stored before to the household, once and
 * quietly. What does not arrive stays here and is tried again with the next connection or start.
 */
function TemplateTakeover() {
  const { timerTemplates, update } = useSettings();
  const online = useOnlineOnly();
  const householdId = useActiveHouseholdId();
  const latest = useRef(timerTemplates);
  useEffect(() => {
    latest.current = timerTemplates;
  }, [timerTemplates]);
  const busy = useRef(false);
  useEffect(() => {
    if (online.disabled || busy.current) return;
    busy.current = true;
    void takeOverCircuits(latest.current, (deviceId, id) => update(movedHome(deviceId, id)))
      .then((complete) => {
        if (complete) update({ timerTemplatesTaken: true });
      })
      .finally(() => {
        busy.current = false;
      });
  }, [online.disabled, householdId, update]);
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
