import { useCurrentMemberId, useExercises, useToday, useWorkouts } from '@housekeeping/api';
import {
  addExerciseFromLastTime,
  bodyPartLabel,
  groupExerciseCards,
  joinExercise,
  ticksOnEntry,
  WORKOUT_EXERCISES_MAX,
  type GroupExerciseCard,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  openKeyboardNow,
  PersonBadge,
  Row,
  Stack,
  Surface,
  Text,
} from '@housekeeping/ui';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { ExercisePicker } from './exercise-picker';
import { useNoteSheet } from './note-sheet';
import { changeOrTell } from './training-change';
import type { GroupPerson, TrainingGroup } from './training-group';
import {
  ExerciseBody,
  ExerciseName,
  ExerciseTools,
  Tag,
  ToastFree,
  WorkoutExercises,
} from './workout-exercises';

/**
 * The exercises of a training of several people (spec 0151, REQ-002, REQ-003). „Alle“: one card per
 * exercise with a table per person of the group (colour dot, name, ⋯ for that person),
 * each writing into that person's own training through the offline queue; who does not have it
 * yet has „Mitmachen“. „Übung hinzufügen“ adds to my training (Entscheidung 5). One person chosen:
 * her training as a training of its own.
 */
export function GroupExercises(props: { group: TrainingGroup; large?: boolean }) {
  const { group } = props;
  const today = useToday();
  const workouts = useWorkouts();
  const catalog = useExercises();
  const myId = useCurrentMemberId();
  const cards = useMemo(() => groupExerciseCards(group.workouts ?? []), [group.workouts]);
  const [picking, setPicking] = useState(false);
  const notes = useNoteSheet('note-sheet');
  const large = props.large === true;

  if (group.shown) {
    const { workout } = group.shown;
    return (
      <WorkoutExercises
        workout={workout}
        ticks={ticksOnEntry(workout, today)}
        readOnly={false}
        large={large}
        // Spec 0200, REQ-009 (SH11-09): her toasts and labels name her in the filter too.
        person={group.shown.name}
        onChange={(change) => changeOrTell(workout.id, change)}
      />
    );
  }

  const target = group.target;
  const me = group.people.find((person) => person.workout.id === target.id);
  const full = target.exercises.length >= WORKOUT_EXERCISES_MAX;
  const bodyPartOf = (card: GroupExerciseCard) => {
    const exerciseId = card.rows[0]?.exercise.exerciseId;
    const first = catalog.find((item) => item.id === exerciseId)?.bodyParts[0];
    return first ? bodyPartLabel(first) : undefined;
  };
  // AC-012 to AC-014: her exercise into my training with my values of last time.
  const join = (person: GroupPerson, card: GroupExerciseCard) => {
    const exercise = card.rows[0]?.exercise;
    if (!exercise) return;
    changeOrTell(person.workout.id, (current) =>
      joinExercise(current, exercise, workouts, () => crypto.randomUUID()),
    );
  };

  return (
    <Stack gap={12}>
      {cards.map((card) => {
        const bodyPart = bodyPartOf(card);
        return (
          <Surface key={card.key} testID={`group-exercise-${card.key}`}>
            <Stack gap={large ? 14 : 12}>
              <Row gap={8}>
                <ExerciseName
                  name={card.name}
                  exerciseId={card.rows[0]?.exercise.exerciseId}
                  large={large}
                />
                {bodyPart ? <Tag label={bodyPart} /> : null}
              </Row>
              {group.people.map((person) => {
                const row = card.rows.find((item) => item.workout.id === person.workout.id);
                const ticks = ticksOnEntry(person.workout, today);
                if (!row) {
                  return (
                    <View
                      key={person.workout.id}
                      testID={`group-join-row-${person.workout.id}-${card.key}`}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                    >
                      <PersonName person={person} muted />
                      <View style={{ flex: 1 }} />
                      <Button
                        label="Mitmachen"
                        icon="plus"
                        variant="secondary"
                        size="sm"
                        // Spec 0154, AC-015 (R-30): an action, not a statement.
                        accessibilityLabel={
                          person.memberId === myId
                            ? `Bei ${card.name} mitmachen`
                            : `${person.name} bei ${card.name} mitmachen lassen`
                        }
                        disabled={person.workout.exercises.length >= WORKOUT_EXERCISES_MAX}
                        onPress={() => join(person, card)}
                        testID={`group-join-${person.workout.id}-${card.key}`}
                      />
                    </View>
                  );
                }
                const change = (next: Parameters<typeof changeOrTell>[1]) =>
                  changeOrTell(row.workout.id, next);
                return (
                  <View
                    key={person.workout.id}
                    testID={`group-row-${row.workout.id}-${row.exercise.id}`}
                    style={{ gap: 6 }}
                  >
                    <Row gap={8}>
                      <PersonName person={person} />
                      <View style={{ flex: 1 }} />
                      <ExerciseTools
                        workout={row.workout}
                        exercise={row.exercise}
                        ticks={ticks}
                        large={large}
                        person={person.name}
                        onChange={change}
                        onNote={notes.open}
                      />
                    </Row>
                    <ExerciseBody
                      workout={row.workout}
                      exercise={row.exercise}
                      ticks={ticks}
                      readOnly={false}
                      large={large}
                      person={person.name}
                      onChange={change}
                      onNote={notes.open}
                    />
                  </View>
                );
              })}
            </Stack>
          </Surface>
        );
      })}
      {cards.length === 0 ? (
        <Text color="muted" testID="training-no-exercise">
          Noch keine Übung. Jeder fügt seine eigenen hinzu, die anderen machen mit.
        </Text>
      ) : null}
      <ToastFree>
        <Button
          label="Übung hinzufügen"
          icon="plus"
          variant="secondary"
          full
          disabled={full}
          hint={full ? `Höchstens ${WORKOUT_EXERCISES_MAX} Übungen` : `Für ${me?.name ?? 'dich'}`}
          onPress={() => {
            // Spec 0170, AC-003 (SP-19, F-01): the search has the cursor, so the keyboard comes now.
            openKeyboardNow();
            setPicking(true);
          }}
          testID="training-add-exercise"
        />
      </ToastFree>
      <ExercisePicker
        visible={picking}
        memberId={target.memberId}
        taken={target.exercises}
        onClose={() => setPicking(false)}
        onPick={(choices) => {
          setPicking(false);
          // Spec 0154, AC-003: each with the sets of my last time.
          changeOrTell(target.id, (current) =>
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

/** The colour dot and first name of a person in the group. */
function PersonName(props: { person: GroupPerson; muted?: boolean }) {
  const { person } = props;
  return (
    <Row gap={8}>
      {person.color ? (
        <PersonBadge
          color={person.color}
          name={person.name}
          testID={`group-badge-${person.workout.id}`}
        />
      ) : (
        <Icon name="user" size={20} color="muted" />
      )}
      <Text variant="smallStrong" color={props.muted ? 'muted' : undefined}>
        {person.name}
      </Text>
    </Row>
  );
}
