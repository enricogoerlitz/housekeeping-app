import { useExercises, useToday, useWorkouts } from '@housekeeping/api';
import {
  addExerciseFromLastTime,
  allAsPlanned,
  bodyPartLabel,
  exerciseLogType,
  lastTimeDay,
  lastTimeNotes,
  lastTimeOf,
  moveExercise,
  offersExtraWeight,
  removeExercise,
  setExerciseNote,
  setPlan,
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
  openKeyboardNow,
  Row,
  Stack,
  Surface,
  Text,
  useTheme,
  useToastAvoid,
  WIDE_GUTTER,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, View, type HostInstance } from 'react-native';

import { confirmFirst } from '@/features/shell/confirm-dialog';

import { exerciseHref } from './exercise-links';
import { ExercisePicker } from './exercise-picker';
import { LastNotes } from './last-notes';
import { useNoteSheet, type NoteRequest } from './note-sheet';
import { setPlanEditing } from './plan-editing';
import { openSetEntry, SetCells, type TrainingChange } from './set-cells';

export type { TrainingChange } from './set-cells';

/** On wide screens a training keeps a table's width, so a row reads at one glance. */
export const BOOK_WIDTH = { width: '100%', maxWidth: 880, alignSelf: 'center' } as const;
/** Spec 0154, AC-012: the page of a training or a Vorlage, centred in that width. */
export const BOOK_PAGE_MAX_WIDTH = BOOK_WIDTH.maxWidth + 2 * WIDE_GUTTER;

/** What ⋯ of an exercise offers (REQ-006). */
type ExerciseAction =
  'note' | 'enter' | 'allPlanned' | 'editPlan' | 'addedWeight' | 'up' | 'down' | 'delete';

/**
 * The exercises of a training (spec 0148, REQ-005, REQ-006, REQ-009): one card per exercise with
 * its head (name, body part, ⋯), its Notiz and its set cells (spec 0159); „Übung hinzufügen“ below.
 * `ticks` for a training up to today (REQ-013); a plan or a Vorlage has no ✓. `readOnly` for a
 * former member's training (spec 0132, AC-047) or a Vorlage offline.
 */
export function WorkoutExercises(props: {
  workout: Workout;
  ticks: boolean;
  readOnly: boolean;
  /** „Im Studio“: bigger rows (REQ-008). */
  large?: boolean;
  /** Spec 0200, REQ-009 (SH11-09): the person shown alone in a training of several. */
  person?: string;
  onChange: TrainingChange;
}) {
  const { workout } = props;
  const workouts = useWorkouts();
  const [picking, setPicking] = useState(false);
  const notes = useNoteSheet('note-sheet');

  const full = workout.exercises.length >= WORKOUT_EXERCISES_MAX;
  const addButton = props.readOnly ? null : (
    <ToastFree>
      <Button
        label="Übung hinzufügen"
        icon="plus"
        variant="secondary"
        full
        disabled={full}
        hint={full ? `Höchstens ${WORKOUT_EXERCISES_MAX} Übungen` : undefined}
        onPress={() => {
          // Spec 0170, AC-003 (SP-19, F-01): the search has the cursor, so the keyboard comes now.
          openKeyboardNow();
          setPicking(true);
        }}
        testID="training-add-exercise"
      />
    </ToastFree>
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
              person={props.person}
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
        taken={workout.exercises}
        onClose={() => setPicking(false)}
        onPick={(choices) => {
          setPicking(false);
          // Spec 0154, AC-003: each with the sets of its last time.
          props.onChange((current) =>
            choices.reduce(
              (next, choice) =>
                addExerciseFromLastTime(next, choice, workouts, () => crypto.randomUUID()),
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
  person?: string;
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
          <ExerciseName name={exercise.name} exerciseId={exercise.exerciseId} large={props.large} />
          {bodyPart ? <Tag label={bodyPart} /> : null}
          {props.readOnly ? null : (
            <ExerciseTools
              workout={props.workout}
              exercise={exercise}
              ticks={props.ticks}
              large={props.large}
              position={{ first: props.first, last: props.last }}
              person={props.person}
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
          person={props.person}
          onChange={props.onChange}
          onNote={props.onNote}
        />
      </Stack>
    </Surface>
  );
}

/**
 * Spec 0200, REQ-009 (SH11-08): „Übung hinzufügen“ stays clear of the toast at the bottom, as
 * „Nächstes Mal planen“ does (spec 0170, AC-017).
 */
export function ToastFree(props: { children: ReactNode }) {
  const own = useRef<HostInstance>(null);
  useToastAvoid(own);
  return <View ref={own}>{props.children}</View>;
}

/** Opens the Notiz of an exercise (REQ-006). */
function editExerciseNote(props: {
  workout: Workout;
  exercise: WorkoutExercise;
  onChange: TrainingChange;
  onNote: (request: NoteRequest) => void;
}) {
  const { exercise } = props;
  props.onNote({
    workoutId: props.workout.id,
    title: `Notiz zu ${exercise.name}`,
    initial: exercise.note ?? '',
    save: (text) => props.onChange((current) => setExerciseNote(current, exercise.id, text)),
  });
}

/**
 * ⋯ of one exercise in one training (REQ-006): Notiz, „Alle wie geplant“ and „Plan
 * ändern“ (spec 0154, REQ-017),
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
  const { exercise, person } = props;
  const weightOffered = offersExtraWeight(exerciseLogType(exercise));
  const of = person ? ` bei ${person}` : '';

  const act = (action: ExerciseAction) => {
    switch (action) {
      case 'note':
        editExerciseNote(props);
        return;
      case 'enter':
        openSetEntry(exercise.id);
        return;
      case 'allPlanned':
        props.onChange((current) => allAsPlanned(current, exercise.id, new Date().toISOString()));
        return;
      case 'editPlan':
        setPlanEditing(exercise.id, true);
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

  const open = exercise.sets.filter((set) => set.doneAt === undefined);
  return (
    <>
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
                // Spec 0159, REQ-002: other values for the next open set, or a new one.
                { value: 'enter' as const, label: 'Satz eintragen' },
                {
                  value: 'allPlanned' as const,
                  label: 'Alle wie geplant',
                  disabled: !open.some((set) => setPlan(set) !== undefined),
                },
                // REQ-005: „+“ in plan mode adds planned sets, so the plan opens with every set done too.
                { value: 'editPlan' as const, label: 'Plan ändern' },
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
 * Below the head of an exercise: its Notiz, its set cells (spec 0159) and „Letztes Mal“ of the training's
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
      <SetCells
        workout={workout}
        exercise={exercise}
        ticks={props.ticks}
        readOnly={props.readOnly}
        large={props.large}
        person={props.person}
        onChange={props.onChange}
      />
      {/* Spec 0154, AC-010: only the day; the values stand in „Zuletzt“. */}
      {lastTime ? (
        <View>
          <Text variant="small" color="muted" testID={`exercise-last-${exercise.id}`}>
            {lastTimeDay(lastTime, today)}
          </Text>
          <LastNotes
            notes={lastTimeNotes(lastTime)}
            exercise={exercise.name}
            testID={`exercise-last-notes-${exercise.id}`}
          />
        </View>
      ) : null}
    </>
  );
}

/**
 * The name in the head of an exercise card; one of the catalogue leads to its page with Bestwert
 * and Letzte Male (spec 0154, AC-009). Not „Im Studio“, which leaves nothing.
 */
export function ExerciseName(props: { name: string; exerciseId?: string | null; large: boolean }) {
  const router = useRouter();
  const catalog = useExercises();
  const known = !props.large && catalog.some((item) => item.id === props.exerciseId);
  const title = (
    <Text
      variant={props.large ? 'heading' : 'cardTitle'}
      numberOfLines={2}
      style={{ flexShrink: 1 }}
    >
      {props.name}
    </Text>
  );
  if (!known || !props.exerciseId) return <View style={{ flex: 1 }}>{title}</View>;
  const id = props.exerciseId;
  return (
    <View style={{ flex: 1, alignItems: 'flex-start' }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${props.name}, Verlauf öffnen`}
        onPress={() => router.push(exerciseHref(id))}
        hitSlop={8}
        testID={`exercise-name-${id}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          minHeight: 36,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        {title}
        <Icon name="chevron-right" size={16} color="muted" />
      </Pressable>
    </View>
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
