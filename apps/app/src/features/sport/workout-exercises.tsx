import { useExercises, useToday, useWorkouts } from '@housekeeping/api';
import {
  addExercise,
  addSet,
  addTargetSet,
  bestSetId,
  bodyPartLabel,
  exerciseLogType,
  heldSeconds,
  lastTimeLabel,
  lastTimeOf,
  nextSetValues,
  nextTargetValues,
  removeExercise,
  removeSet,
  restoreExercise,
  setCountdownView,
  setTileLabel,
  setValuesOf,
  targetValuesOf,
  tickTimedSet,
  timerClock,
  toggleSet,
  updateSet,
  updateTargets,
  WORKOUT_EXERCISES_MAX,
  WORKOUT_SETS_MAX,
  type LastTime,
  type SetValues,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '@housekeeping/core';
import {
  Button,
  EmptyState,
  haptic,
  Icon,
  IconButton,
  keyboardFocusRing,
  Row,
  Stack,
  Surface,
  Text,
  toast,
  useTheme,
} from '@housekeeping/ui';
import { useMemo, useState } from 'react';
import { Platform, Pressable, View, type ViewStyle } from 'react-native';

import { ExercisePicker } from './exercise-picker';
import { SetEditor, type SetEditorRequest } from './set-editor';
import { useSportTimer, useTimerNow } from './timer-context';

/** A change of the training, saved as a whole document (spec 0132, REQ-013). */
export type TrainingChange = (change: (workout: Workout) => Workout) => void;

/** `plan`: a planned training; a tap opens its Soll (spec 0140, AC-006). */
type ExercisesMode = 'live' | 'review' | 'plan';

/**
 * The exercises of a training with their sets (spec 0132, REQ-003 to REQ-007): one card per
 * exercise with its sets as tiles, `+`, „Letztes Mal“ and the Bestwert frame. In the Trainingsmodus
 * (`live`) a tap ticks a set off or takes it back and holding opens „Satz bearbeiten“; in the view of
 * a training a tap opens it (Entscheidung 6). `readOnly` for a former member's training (AC-047).
 * Spec 0140: in a planned training (`plan`) `+` and the editor write the Soll; a tile shows Soll and
 * Ist (REQ-004).
 */
export function WorkoutExercises(props: {
  workout: Workout;
  mode: ExercisesMode;
  readOnly: boolean;
  onChange: TrainingChange;
  /** A set was ticked off (live only): the rest starts (REQ-008). */
  onTicked?: (exercise: WorkoutExercise) => void;
}) {
  const { workout } = props;
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<{ request: SetEditorRequest; opening: number }>();
  const [editorVisible, setEditorVisible] = useState(false);
  const openEditor = (request: SetEditorRequest) => {
    setEditing((before) => ({ request, opening: (before?.opening ?? 0) + 1 }));
    setEditorVisible(true);
  };

  const remove = (exercise: WorkoutExercise) => {
    const restore = removeExercise(workout, exercise.id).removed;
    if (!restore) return;
    props.onChange((current) => removeExercise(current, exercise.id).workout);
    toast.show({
      message: `„${exercise.name}“ entfernt`,
      actionLabel: 'Rückgängig',
      onAction: () => props.onChange((current) => restoreExercise(current, restore)),
    });
  };

  const full = workout.exercises.length >= WORKOUT_EXERCISES_MAX;
  const addButton = props.readOnly ? null : (
    <Button
      label="Übung hinzufügen"
      icon="plus"
      variant="secondary"
      full
      disabled={full}
      hint={full ? `Höchstens ${WORKOUT_EXERCISES_MAX} Übungen` : undefined}
      onPress={() => setPicking(true)}
      testID="training-add-exercise"
    />
  );

  return (
    <Stack gap={12}>
      {workout.exercises.length === 0 ? (
        props.mode !== 'review' ? (
          <EmptyState
            icon="dumbbell"
            title="Noch keine Übung"
            text={
              props.mode === 'plan'
                ? 'Füg Übungen hinzu und trag ihre Soll-Sätze ein.'
                : 'Such eine Übung aus dem Katalog oder leg eine neue an.'
            }
            testID="training-no-exercise"
          >
            {addButton}
          </EmptyState>
        ) : (
          <Text color="muted" testID="workout-no-exercises">
            Keine Übungen erfasst
          </Text>
        )
      ) : (
        workout.exercises.map((exercise) => (
          <ExerciseCard
            key={exercise.id}
            workout={workout}
            exercise={exercise}
            mode={props.mode}
            readOnly={props.readOnly}
            onChange={props.onChange}
            onTicked={props.onTicked}
            onEdit={openEditor}
            onRemove={() => remove(exercise)}
          />
        ))
      )}
      {workout.exercises.length > 0 || props.mode === 'review' ? addButton : null}
      <ExercisePicker
        visible={picking}
        memberId={workout.memberId}
        onClose={() => setPicking(false)}
        onPick={(choice) => {
          setPicking(false);
          props.onChange((current) => addExercise(current, choice, crypto.randomUUID()));
        }}
      />
      {editing ? (
        <SetEditor
          key={editing.opening}
          visible={editorVisible}
          request={editing.request}
          onClose={() => setEditorVisible(false)}
          onSave={(values, done) => {
            setEditorVisible(false);
            props.onChange((current) => applySetEdit(current, editing.request, values, done));
          }}
          onDelete={() => {
            setEditorVisible(false);
            const { exerciseId, setId } = editing.request;
            if (setId) props.onChange((current) => removeSet(current, exerciseId, setId));
          }}
        />
      ) : null}
    </Stack>
  );
}

/** „Satz bearbeiten“ saved: the Soll of a plan, else the set with its Ist and its tick. */
export function applySetEdit(
  current: Workout,
  request: SetEditorRequest,
  values: SetValues,
  done: boolean,
): Workout {
  const { exerciseId, setId } = request;
  if (request.plan) {
    return setId
      ? updateTargets(current, exerciseId, setId, values)
      : addTargetSet(current, exerciseId, crypto.randomUUID(), values);
  }
  const id = setId ?? crypto.randomUUID();
  const next = setId
    ? updateSet(current, exerciseId, id, values)
    : addSet(current, exerciseId, id, values);
  return done !== (setId ? request.done : false)
    ? toggleSet(next, exerciseId, id, new Date().toISOString())
    : next;
}

function ExerciseCard(props: {
  workout: Workout;
  exercise: WorkoutExercise;
  mode: ExercisesMode;
  readOnly: boolean;
  onChange: TrainingChange;
  onTicked?: (exercise: WorkoutExercise) => void;
  onEdit: (request: SetEditorRequest) => void;
  onRemove: () => void;
}) {
  const { workout, exercise } = props;
  const workouts = useWorkouts();
  const catalog = useExercises();
  const today = useToday();
  const lastTime = useMemo(
    () => lastTimeOf(workouts, workout, exercise),
    [workouts, workout, exercise],
  );
  const bodyPart = useMemo(() => {
    const own = catalog.find((item) => item.id === exercise.exerciseId);
    const first = own?.bodyParts[0];
    return first ? bodyPartLabel(first) : undefined;
  }, [catalog, exercise.exerciseId]);

  return (
    <Surface testID={`exercise-${exercise.id}`}>
      <Stack gap={12}>
        <Row gap={8}>
          <Text variant="cardTitle" style={{ flex: 1 }} numberOfLines={2}>
            {exercise.name}
          </Text>
          {bodyPart ? <Tag label={bodyPart} /> : null}
          {props.readOnly ? null : (
            <IconButton
              icon="trash"
              label={`${exercise.name} entfernen`}
              hint="Übung entfernen"
              variant="plain"
              size={36}
              color="muted"
              onPress={props.onRemove}
              testID={`exercise-remove-${exercise.id}`}
            />
          )}
        </Row>
        <ExerciseSets
          workout={workout}
          exercise={exercise}
          mode={props.mode}
          readOnly={props.readOnly}
          lastTime={lastTime}
          onChange={props.onChange}
          onTicked={props.onTicked}
          onEdit={props.onEdit}
        />
        {lastTime ? (
          <Text variant="small" color="muted" testID={`exercise-last-${exercise.id}`}>
            {lastTimeLabel(lastTime, today)}
          </Text>
        ) : null}
      </Stack>
    </Surface>
  );
}

/**
 * The sets of one exercise in one training as tiles with `+` (spec 0132): in the Trainingsmodus a
 * tap ticks off or starts the Satz-Countdown, holding edits. Spec 0143: also one person's row in
 * the Trainingsmodus of several people, each in its own training.
 */
export function ExerciseSets(props: {
  workout: Workout;
  exercise: WorkoutExercise;
  mode: ExercisesMode;
  readOnly: boolean;
  lastTime: LastTime | undefined;
  onChange: TrainingChange;
  onTicked?: (exercise: WorkoutExercise) => void;
  onEdit: (request: SetEditorRequest) => void;
  /** Read before „Satz 1: …“, e.g. „Nadja“. */
  person?: string;
}) {
  const { workout, exercise, lastTime } = props;
  const workouts = useWorkouts();
  const logType = exerciseLogType(exercise);
  const best = useMemo(() => bestSetId(workouts, workout, exercise), [workouts, workout, exercise]);

  const planning = props.mode === 'plan';
  const edit = (set: WorkoutSet | undefined) =>
    props.onEdit({
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      logType,
      setId: set?.id,
      // Spec 0140: a planned training edits the Soll; holding a started Soll-Satz edits its Ist,
      // which is the Soll until then (AC-014).
      values: set ? (planning ? targetValuesOf(set) : setValuesOf(set)) : undefined,
      done: set?.doneAt !== undefined,
      plan: planning,
    });

  // Spec 0144, REQ-011: an open set „Zeit“ counts down instead of being ticked at once.
  const timer = useSportTimer();
  const counting =
    props.mode === 'live' &&
    timer.run?.mode === 'circuit' &&
    timer.run.set?.workoutId === workout.id &&
    timer.run.set.exerciseId === exercise.id;
  const now = useTimerNow(counting);
  const countdown = (set: WorkoutSet) =>
    counting ? setCountdownView(timer.run, set.id, now) : undefined;

  const countDown = (set: WorkoutSet): boolean => {
    // Spec 0140: an open Soll-Satz counts down its Soll.
    const seconds = set.durationS ?? targetValuesOf(set).durationS;
    if (logType !== 'time' || set.doneAt !== undefined || seconds === undefined) return false;
    const at = new Date().getTime();
    const run = timer.run;
    const view = setCountdownView(run, set.id, at);
    const source = { workoutId: workout.id, exerciseId: exercise.id, setId: set.id };
    if (!run || !view) {
      timer.startSetCountdown(source, seconds, exercise.name);
      return true;
    }
    // AC-035: a tap in the Vorlauf stops it; the set stays open.
    if (view.phase === 'countdown') {
      timer.clear();
      return true;
    }
    // AC-034: „Stopp“ during the work: ticked with the time held, then the rest.
    const held = heldSeconds(run, at);
    haptic('check');
    props.onChange((current) => tickTimedSet(current, source, new Date().toISOString(), held));
    props.onTicked?.(exercise);
    return true;
  };

  const toggle = (set: WorkoutSet) => {
    if (countDown(set)) return;
    const ticking = set.doneAt === undefined;
    haptic('check');
    props.onChange((current) => toggleSet(current, exercise.id, set.id, new Date().toISOString()));
    // AC-034: taking a set back starts no rest.
    if (ticking) props.onTicked?.(exercise);
  };

  const more = () => {
    const values = planning
      ? nextTargetValues(exercise, lastTime)
      : nextSetValues(exercise, lastTime);
    if (!values) {
      edit(undefined);
      return;
    }
    props.onChange((current) =>
      planning
        ? addTargetSet(current, exercise.id, crypto.randomUUID(), values)
        : addSet(current, exercise.id, crypto.randomUUID(), values),
    );
  };

  const fullSets = exercise.sets.length >= WORKOUT_SETS_MAX;
  return (
    <Row gap={8} wrap style={{ flex: 1 }}>
      {exercise.sets.map((set, index) => (
        <SetTile
          key={set.id}
          set={set}
          index={index}
          logType={logType}
          best={set.id === best}
          countdown={countdown(set)}
          timed={
            logType === 'time' && (set.durationS ?? targetValuesOf(set).durationS) !== undefined
          }
          mode={props.mode}
          readOnly={props.readOnly}
          person={props.person}
          onToggle={() => toggle(set)}
          onEdit={() => edit(set)}
        />
      ))}
      {props.readOnly || fullSets ? null : (
        <AddSetTile
          name={props.person ? `${exercise.name} von ${props.person}` : exercise.name}
          onPress={more}
          testID={`set-add-${exercise.id}`}
        />
      )}
    </Row>
  );
}

/** A small label in a card's head: a body part, or „nur Nadja“ (spec 0143). */
export function Tag(props: { label: string; testID?: string }) {
  const theme = useTheme();
  return (
    <View
      testID={props.testID}
      style={{
        backgroundColor: theme.colors.surfaceSunken,
        borderRadius: theme.shape.radius.chip,
        paddingHorizontal: 10,
        paddingVertical: 3,
      }}
    >
      <Text variant="small" color="muted">
        {props.label}
      </Text>
    </View>
  );
}

/** No text selection or callout menu while holding a tile in the browser. */
const NO_SELECT = (
  Platform.OS === 'web' ? { userSelect: 'none', WebkitTouchCallout: 'none' } : {}
) as ViewStyle;

const TILE_MIN_WIDTH = 76;
const TILE_MIN_HEIGHT = 56;

function SetTile(props: {
  set: WorkoutSet;
  index: number;
  logType: string;
  best: boolean;
  /** Spec 0144, REQ-011: its Satz-Countdown runs. */
  countdown?: { phase: 'countdown' | 'work'; remainingMs: number };
  /** An open set „Zeit“ with a time: a tap starts its countdown. */
  timed: boolean;
  mode: ExercisesMode;
  readOnly: boolean;
  /** Spec 0143: whose set, in the Trainingsmodus of several people. */
  person?: string;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const theme = useTheme();
  const { set, countdown } = props;
  const done = set.doneAt !== undefined;
  const live = props.mode === 'live';
  // Spec 0140, REQ-004: an open Soll-Satz says „Soll“, a ticked one that differs shows its Soll;
  // spec 0144, REQ-011: a running Satz-Countdown shows its time.
  const label = countdown
    ? {
        value: timerClock(countdown.remainingMs),
        unit: countdown.phase === 'countdown' ? 'gleich' : 'läuft',
        target: undefined,
        spoken: `${countdown.phase === 'countdown' ? 'beginnt in' : 'noch'} ${timerClock(countdown.remainingMs)}`,
      }
    : setTileLabel(set, props.logType);
  const spoken = `${props.person ? `${props.person}, ` : ''}Satz ${props.index + 1}: ${label.spoken}${props.best && !countdown ? ', Bestwert' : ''}`;
  const hint = !live
    ? 'Satz bearbeiten'
    : countdown
      ? countdown.phase === 'countdown'
        ? 'Tippen bricht den Countdown ab'
        : 'Tippen stoppt und hakt mit der gehaltenen Zeit ab'
      : props.timed && !done
        ? 'Tippen startet den Countdown, Halten bearbeitet'
        : 'Tippen hakt ab, Halten bearbeitet';
  return (
    <Pressable
      testID={`set-${set.id}`}
      disabled={props.readOnly}
      accessibilityRole={live ? 'checkbox' : 'button'}
      aria-checked={live ? done : undefined}
      accessibilityLabel={spoken}
      accessibilityHint={hint}
      accessibilityActions={live ? [{ name: 'longpress', label: 'Satz bearbeiten' }] : undefined}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'longpress') props.onEdit();
      }}
      onPress={live ? props.onToggle : props.onEdit}
      onLongPress={live ? props.onEdit : undefined}
      delayLongPress={450}
      style={(state) => {
        const { focused } = state as { focused?: boolean };
        return [
          {
            minWidth: TILE_MIN_WIDTH,
            minHeight: TILE_MIN_HEIGHT,
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: theme.shape.radius.tile,
            borderWidth: 2,
            borderStyle: done || countdown ? 'solid' : 'dashed',
            borderColor:
              props.best || countdown
                ? theme.colors.accent
                : done
                  ? theme.colors.surfaceRaised
                  : theme.colors.checkLine,
            backgroundColor: countdown
              ? theme.colors.accentSoft
              : done
                ? theme.colors.surfaceRaised
                : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: state.pressed ? 0.7 : 1,
          },
          NO_SELECT,
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      <Text
        variant="bodyStrong"
        color={countdown ? 'accent' : done ? 'text' : 'muted'}
        style={{ fontVariant: ['tabular-nums'] }}
        numberOfLines={1}
        testID={countdown ? `set-countdown-${set.id}` : undefined}
      >
        {label.value}
      </Text>
      <Text
        variant="small"
        color={props.best || countdown ? 'accent' : 'muted'}
        numberOfLines={1}
        testID={
          props.best ? `set-best-${set.id}` : label.target ? `set-target-${set.id}` : undefined
        }
      >
        {props.best && !countdown ? 'Bestwert' : (label.target ?? label.unit)}
      </Text>
    </Pressable>
  );
}

function AddSetTile(props: { name: string; onPress: () => void; testID: string }) {
  const theme = useTheme();
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={`Satz zu ${props.name} hinzufügen`}
      onPress={props.onPress}
      style={(state) => {
        const { focused } = state as { focused?: boolean };
        return [
          {
            minWidth: TILE_MIN_WIDTH,
            minHeight: TILE_MIN_HEIGHT,
            borderRadius: theme.shape.radius.tile,
            borderWidth: 2,
            borderStyle: 'dashed',
            borderColor: theme.colors.border,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: state.pressed ? 0.7 : 1,
          },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      <Icon name="plus" size={22} color="muted" />
    </Pressable>
  );
}
