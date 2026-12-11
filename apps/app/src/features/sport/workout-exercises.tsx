import { useExercises, useToday, useWorkouts } from '@housekeeping/api';
import {
  addExercise,
  addSet,
  bestSetId,
  bodyPartLabel,
  exerciseLogType,
  lastTimeLabel,
  lastTimeOf,
  nextSetValues,
  removeExercise,
  removeSet,
  restoreExercise,
  setLabel,
  setValuesOf,
  toggleSet,
  updateSet,
  WORKOUT_EXERCISES_MAX,
  WORKOUT_SETS_MAX,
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

/** A change of the training, saved as a whole document (spec 0132, REQ-013). */
export type TrainingChange = (change: (workout: Workout) => Workout) => void;

/**
 * The exercises of a training with their sets (spec 0132, REQ-003 to REQ-007): one card per
 * exercise with its sets as tiles, `+`, „Letztes Mal“ and the Bestwert frame. In the Trainingsmodus
 * (`live`) a tap ticks a set off or takes it back and holding opens „Satz bearbeiten“; in the view of
 * a training a tap opens it (Entscheidung 6). `readOnly` for a former member's training (AC-047).
 */
export function WorkoutExercises(props: {
  workout: Workout;
  mode: 'live' | 'review';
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
        props.mode === 'live' ? (
          <EmptyState
            icon="dumbbell"
            title="Noch keine Übung"
            text="Such eine Übung aus dem Katalog oder leg eine neue an."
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
            const { exerciseId, setId } = editing.request;
            const wasDone = editing.request.done;
            props.onChange((current) => {
              const id = setId ?? crypto.randomUUID();
              let next = setId
                ? updateSet(current, exerciseId, id, values)
                : addSet(current, exerciseId, id, values);
              if (done !== (setId ? wasDone : false)) {
                next = toggleSet(next, exerciseId, id, new Date().toISOString());
              }
              return next;
            });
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

function ExerciseCard(props: {
  workout: Workout;
  exercise: WorkoutExercise;
  mode: 'live' | 'review';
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
  const logType = exerciseLogType(exercise);
  const lastTime = useMemo(
    () => lastTimeOf(workouts, workout, exercise),
    [workouts, workout, exercise],
  );
  const best = useMemo(() => bestSetId(workouts, workout, exercise), [workouts, workout, exercise]);
  const bodyPart = useMemo(() => {
    const own = catalog.find((item) => item.id === exercise.exerciseId);
    const first = own?.bodyParts[0];
    return first ? bodyPartLabel(first) : undefined;
  }, [catalog, exercise.exerciseId]);

  const edit = (set: WorkoutSet | undefined) =>
    props.onEdit({
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      logType,
      setId: set?.id,
      values: set ? setValuesOf(set) : undefined,
      done: set?.doneAt !== undefined,
    });

  const toggle = (set: WorkoutSet) => {
    const ticking = set.doneAt === undefined;
    haptic('check');
    props.onChange((current) => toggleSet(current, exercise.id, set.id, new Date().toISOString()));
    // AC-034: taking a set back starts no rest.
    if (ticking) props.onTicked?.(exercise);
  };

  const more = () => {
    const values = nextSetValues(exercise, lastTime);
    if (!values) {
      edit(undefined);
      return;
    }
    props.onChange((current) => addSet(current, exercise.id, crypto.randomUUID(), values));
  };

  const fullSets = exercise.sets.length >= WORKOUT_SETS_MAX;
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
        <Row gap={8} wrap>
          {exercise.sets.map((set, index) => (
            <SetTile
              key={set.id}
              set={set}
              index={index}
              logType={logType}
              best={set.id === best}
              mode={props.mode}
              readOnly={props.readOnly}
              onToggle={() => toggle(set)}
              onEdit={() => edit(set)}
            />
          ))}
          {props.readOnly || fullSets ? null : (
            <AddSetTile name={exercise.name} onPress={more} testID={`set-add-${exercise.id}`} />
          )}
        </Row>
        {lastTime ? (
          <Text variant="small" color="muted" testID={`exercise-last-${exercise.id}`}>
            {lastTimeLabel(lastTime, today)}
          </Text>
        ) : null}
      </Stack>
    </Surface>
  );
}

function Tag(props: { label: string }) {
  const theme = useTheme();
  return (
    <View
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
  mode: 'live' | 'review';
  readOnly: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const theme = useTheme();
  const { set } = props;
  const done = set.doneAt !== undefined;
  const label = setLabel(set, props.logType);
  const live = props.mode === 'live';
  const spoken = `Satz ${props.index + 1}: ${label.value} ${label.unit}${props.best ? ', Bestwert' : ''}`;
  return (
    <Pressable
      testID={`set-${set.id}`}
      disabled={props.readOnly}
      accessibilityRole={live ? 'checkbox' : 'button'}
      aria-checked={live ? done : undefined}
      accessibilityLabel={spoken}
      accessibilityHint={live ? 'Tippen hakt ab, Halten bearbeitet' : 'Satz bearbeiten'}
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
            borderStyle: done ? 'solid' : 'dashed',
            borderColor: props.best
              ? theme.colors.accent
              : done
                ? theme.colors.surfaceRaised
                : theme.colors.checkLine,
            backgroundColor: done ? theme.colors.surfaceRaised : 'transparent',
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
        color={done ? 'text' : 'muted'}
        style={{ fontVariant: ['tabular-nums'] }}
        numberOfLines={1}
      >
        {label.value}
      </Text>
      <Text
        variant="small"
        color={props.best ? 'accent' : 'muted'}
        testID={props.best ? `set-best-${set.id}` : undefined}
      >
        {props.best ? 'Bestwert' : label.unit}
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
