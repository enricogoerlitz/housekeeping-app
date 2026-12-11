import { useEquipment, useExercises, useToday, useWorkouts } from '@housekeeping/api';
import {
  addExercise,
  bodyPartLabel,
  exerciseLogType,
  lastTimeLabel,
  lastTimeOf,
  moveExercise,
  offersExtraWeight,
  progressionSettings,
  raiseLabel,
  raiseOpenSets,
  removeExercise,
  setExerciseNote,
  tickAllSets,
  toggleAddedWeight,
  WORKOUT_EXERCISES_MAX,
  type Workout,
  type WorkoutExercise,
} from '@housekeeping/core';
import {
  Button,
  EmptyState,
  Icon,
  Menu,
  Row,
  Stack,
  Surface,
  Text,
  useTheme,
} from '@housekeeping/ui';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { confirmFirst } from '@/features/shell/confirm-dialog';

import { ExercisePicker } from './exercise-picker';
import { useNoteSheet, type NoteRequest } from './note-sheet';
import { SetTable, type TrainingChange } from './set-table';

export type { TrainingChange } from './set-table';

/** What ⋯ of an exercise offers (REQ-006). */
type ExerciseAction = 'note' | 'tickAll' | 'addedWeight' | 'up' | 'down' | 'delete';

/**
 * The exercises of a training (spec 0148, REQ-005, REQ-006, REQ-009): one card per exercise with
 * its head (name, body part, „+2,5 kg“, ⋯), its Notiz and its set table; „Übung hinzufügen“ below.
 * `ticks` for a training up to today (REQ-013); a plan or a Vorlage has no ✓. `readOnly` for a
 * former member's training (spec 0132, AC-047) or a Vorlage offline.
 */
export function WorkoutExercises(props: {
  workout: Workout;
  ticks: boolean;
  readOnly: boolean;
  /** „Im Studio“: bigger rows (REQ-008). */
  large?: boolean;
  onChange: TrainingChange;
}) {
  const { workout } = props;
  const [picking, setPicking] = useState(false);
  const notes = useNoteSheet('note-sheet');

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
        props.readOnly ? (
          <Text color="muted" testID="workout-no-exercises">
            Keine Übungen erfasst
          </Text>
        ) : (
          <EmptyState
            icon="dumbbell"
            title="Noch keine Übung"
            text="Such eine Übung aus dem Katalog oder leg eine neue an."
            testID="training-no-exercise"
          >
            {addButton}
          </EmptyState>
        )
      ) : (
        <>
          {workout.exercises.map((exercise, index) => (
            <ExerciseCard
              key={exercise.id}
              workout={workout}
              exercise={exercise}
              first={index === 0}
              last={index === workout.exercises.length - 1}
              ticks={props.ticks}
              readOnly={props.readOnly}
              large={props.large === true}
              onChange={props.onChange}
              onNote={notes.open}
            />
          ))}
          {addButton}
        </>
      )}
      <ExercisePicker
        visible={picking}
        memberId={workout.memberId}
        onClose={() => setPicking(false)}
        onPick={(choices) => {
          setPicking(false);
          props.onChange((current) =>
            choices.reduce(
              (next, choice) => addExercise(next, choice, crypto.randomUUID()),
              current,
            ),
          );
        }}
      />
      {notes.sheet}
    </Stack>
  );
}

function ExerciseCard(props: {
  workout: Workout;
  exercise: WorkoutExercise;
  first: boolean;
  last: boolean;
  ticks: boolean;
  readOnly: boolean;
  large: boolean;
  onChange: TrainingChange;
  onNote: (request: NoteRequest) => void;
}) {
  const { exercise } = props;
  const catalog = useExercises();
  const bodyPart = useMemo(() => {
    const own = catalog.find((item) => item.id === exercise.exerciseId);
    const first = own?.bodyParts[0];
    return first ? bodyPartLabel(first) : undefined;
  }, [catalog, exercise.exerciseId]);

  return (
    <Surface testID={`exercise-${exercise.id}`}>
      <Stack gap={props.large ? 14 : 10}>
        <Row gap={8}>
          <Text
            variant={props.large ? 'heading' : 'cardTitle'}
            style={{ flex: 1 }}
            numberOfLines={2}
          >
            {exercise.name}
          </Text>
          {bodyPart ? <Tag label={bodyPart} /> : null}
          {props.readOnly ? null : (
            <ExerciseTools
              workout={props.workout}
              exercise={exercise}
              ticks={props.ticks}
              large={props.large}
              position={{ first: props.first, last: props.last }}
              onChange={props.onChange}
              onNote={props.onNote}
            />
          )}
        </Row>
        <ExerciseBody
          workout={props.workout}
          exercise={exercise}
          ticks={props.ticks}
          readOnly={props.readOnly}
          large={props.large}
          onChange={props.onChange}
          onNote={props.onNote}
        />
      </Stack>
    </Surface>
  );
}

/** Opens the Notiz of an exercise (REQ-006). */
function editExerciseNote(props: {
  exercise: WorkoutExercise;
  onChange: TrainingChange;
  onNote: (request: NoteRequest) => void;
}) {
  const { exercise } = props;
  props.onNote({
    title: `Notiz zu ${exercise.name}`,
    initial: exercise.note ?? '',
    save: (text) => props.onChange((current) => setExerciseNote(current, exercise.id, text)),
  });
}

/**
 * „+2,5 kg“ and ⋯ of one exercise in one training (REQ-006): Notiz, Alle Sätze abhaken,
 * Zusatzgewicht, nach oben/unten (with `position`), Übung löschen after the dialog. Spec 0151: also
 * one person's table in a training of several (`person`: „… bei Nadja löschen?“), without moving.
 */
export function ExerciseTools(props: {
  workout: Workout;
  exercise: WorkoutExercise;
  ticks: boolean;
  large: boolean;
  /** Its place in the training; without it there is no „Nach oben/unten“. */
  position?: { first: boolean; last: boolean };
  /** The person whose table it is, in a training of several. */
  person?: string;
  onChange: TrainingChange;
  onNote: (request: NoteRequest) => void;
}) {
  const { workout, exercise, person } = props;
  const catalog = useExercises();
  const equipment = useEquipment();
  // AC-019: „+2,5 kg“ with the step of the exercise (spec 0140), when an open set has a value.
  const step = progressionSettings(exercise, catalog, equipment).step;
  const raise = step === undefined ? undefined : raiseLabel(exercise.logType ?? '', step);
  const raised = step === undefined ? workout : raiseOpenSets(workout, exercise.id, step);
  const weightOffered = offersExtraWeight(exerciseLogType(exercise));
  const of = person ? ` bei ${person}` : '';

  const act = (action: ExerciseAction) => {
    switch (action) {
      case 'note':
        editExerciseNote(props);
        return;
      case 'tickAll':
        props.onChange((current) => tickAllSets(current, exercise.id, new Date().toISOString()));
        return;
      case 'addedWeight':
        props.onChange((current) => toggleAddedWeight(current, exercise.id));
        return;
      case 'up':
      case 'down':
        props.onChange((current) => moveExercise(current, exercise.id, action === 'up' ? -1 : 1));
        return;
      case 'delete':
        // AC-018: an exercise goes only after the dialog.
        confirmFirst({
          title: `„${exercise.name}“${of} löschen?`,
          message:
            exercise.sets.length > 0
              ? `Mit ${exercise.sets.length === 1 ? 'einem Satz' : `${exercise.sets.length} Sätzen`}.`
              : undefined,
          confirmLabel: 'Löschen',
          needsNetwork: false,
          onConfirm: () => {
            props.onChange((current) => removeExercise(current, exercise.id).workout);
          },
          testID: 'exercise-delete',
        });
    }
  };

  const allTicked = exercise.sets.every((set) => set.doneAt !== undefined);
  return (
    <>
      {!raise || raised === workout ? null : (
        <Button
          label={raise}
          variant="secondary"
          size="sm"
          accessibilityLabel={`Offene Sätze von ${exercise.name}${of} um ${raise.slice(1)} erhöhen`}
          onPress={() => props.onChange((current) => raiseOpenSets(current, exercise.id, step!))}
          testID={`exercise-raise-${exercise.id}`}
        />
      )}
      <Menu<ExerciseAction>
        trigger="icon"
        icon="ellipsis"
        iconSize={props.large ? 44 : 36}
        label="Mehr"
        accessibilityLabel={`Mehr zu ${exercise.name}${of}`}
        options={[
          { value: 'note', label: exercise.note ? 'Notiz ändern' : 'Notiz' },
          ...(props.ticks
            ? [
                {
                  value: 'tickAll' as const,
                  label: 'Alle Sätze abhaken',
                  disabled: exercise.sets.length === 0 || allTicked,
                },
              ]
            : []),
          ...(weightOffered
            ? [
                {
                  value: 'addedWeight' as const,
                  label: exercise.addedWeight ? 'Ohne Zusatzgewicht' : 'Zusatzgewicht',
                },
              ]
            : []),
          ...(props.position
            ? [
                { value: 'up' as const, label: 'Nach oben', disabled: props.position.first },
                { value: 'down' as const, label: 'Nach unten', disabled: props.position.last },
              ]
            : []),
          { value: 'delete', label: 'Übung löschen' },
        ]}
        onChange={act}
        testID={`exercise-more-${exercise.id}`}
      />
    </>
  );
}

/**
 * Below the head of an exercise: its Notiz, its set table and „Letztes Mal“ of the training's
 * person (spec 0151, AC-010: in a training of several, each person's own).
 */
export function ExerciseBody(props: {
  workout: Workout;
  exercise: WorkoutExercise;
  ticks: boolean;
  readOnly: boolean;
  large: boolean;
  /** Read before „Satz 1“, e.g. „Nadja“. */
  person?: string;
  onChange: TrainingChange;
  onNote: (request: NoteRequest) => void;
}) {
  const { workout, exercise } = props;
  const workouts = useWorkouts();
  const today = useToday();
  const lastTime = useMemo(
    () => lastTimeOf(workouts, workout, exercise),
    [workouts, workout, exercise],
  );
  return (
    <>
      {exercise.note ? (
        <NoteLine
          text={exercise.note}
          label={`Notiz zu ${exercise.name}`}
          disabled={props.readOnly}
          onPress={() => editExerciseNote(props)}
          testID={`exercise-note-${exercise.id}`}
        />
      ) : null}
      <SetTable
        workout={workout}
        exercise={exercise}
        ticks={props.ticks}
        readOnly={props.readOnly}
        large={props.large}
        person={props.person}
        onChange={props.onChange}
        onNote={props.onNote}
      />
      {lastTime ? (
        <Text variant="small" color="muted" testID={`exercise-last-${exercise.id}`}>
          {lastTimeLabel(lastTime, today)}
        </Text>
      ) : null}
    </>
  );
}

/** A Notiz under a head; a tap changes it. */
export function NoteLine(props: {
  text: string;
  label: string;
  disabled?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${props.label}: ${props.text}`}
      disabled={props.disabled}
      onPress={props.onPress}
      style={{ minHeight: 32, justifyContent: 'center' }}
    >
      <Row gap={6}>
        <Icon name="sticky-note" size={16} color="muted" />
        <Text color="muted" style={{ flex: 1 }} testID={props.testID}>
          {props.text}
        </Text>
      </Row>
    </Pressable>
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
