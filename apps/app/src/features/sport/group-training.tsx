import { useSportColors, useToday, type WorkoutListItem } from '@housekeeping/api';
import {
  addExercisesOnce,
  groupExerciseCards,
  removeExercise,
  tickAllSets,
  ticksOnEntry,
  WORKOUT_EXERCISES_MAX,
  type GroupExerciseCard,
} from '@housekeeping/core';
import { Button, Icon, Menu, PersonBadge, Row, Stack, Surface, Text } from '@housekeeping/ui';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { confirmFirst } from '@/features/shell/confirm-dialog';

import { ExercisePicker } from './exercise-picker';
import { useNoteSheet } from './note-sheet';
import { SetTable } from './set-table';
import { firstName, useMemberNames } from './sport-labels';
import { changeOrTell } from './training-change';
import { Tag } from './workout-exercises';

/**
 * A training of several people (spec 0143, REQ-007; spec 0148, REQ-011, AC-029): one card per
 * exercise with a set table per person, each writing into that person's own training through the
 * offline queue; „nur Nadja“ where one alone has it. No rests. „Übung hinzufügen“ adds to all, ⋯
 * „Übung löschen“ removes from all after the dialog. The full version comes with spec 0151.
 */
export function GroupExercises(props: {
  /** The trainings of the group, mine first. */
  workouts: readonly WorkoutListItem[];
  large?: boolean;
}) {
  const names = useMemberNames();
  const colors = useSportColors();
  const today = useToday();
  const cards = useMemo(() => groupExerciseCards(props.workouts), [props.workouts]);
  const [picking, setPicking] = useState(false);
  const notes = useNoteSheet('note-sheet');
  const first = props.workouts[0];

  const remove = (card: GroupExerciseCard) =>
    confirmFirst({
      title: `„${card.name}“ löschen?`,
      message: card.rows.length > 1 ? 'Bei allen, die sie im Training haben.' : undefined,
      confirmLabel: 'Löschen',
      needsNetwork: false,
      onConfirm: () => {
        for (const row of card.rows) {
          changeOrTell(
            row.workout.id,
            (current) => removeExercise(current, row.exercise.id).workout,
          );
        }
      },
      testID: 'exercise-delete',
    });

  const full = props.workouts.every((workout) => workout.exercises.length >= WORKOUT_EXERCISES_MAX);
  return (
    <Stack gap={12}>
      {cards.map((card) => {
        const only = card.only ? firstName(names[card.only] ?? '') : undefined;
        const open = card.rows.some((row) => row.exercise.sets.some((set) => !set.doneAt));
        const ticks = first ? ticksOnEntry(first, today) : false;
        return (
          <Surface key={card.key} testID={`group-exercise-${card.key}`}>
            <Stack gap={12}>
              <Row gap={8}>
                <Text variant="cardTitle" style={{ flex: 1 }} numberOfLines={2}>
                  {card.name}
                </Text>
                {only ? <Tag label={`nur ${only}`} testID={`group-only-${card.key}`} /> : null}
                <Menu<'tickAll' | 'delete'>
                  trigger="icon"
                  icon="ellipsis"
                  label="Mehr"
                  accessibilityLabel={`Mehr zu ${card.name}`}
                  options={[
                    ...(ticks
                      ? [
                          {
                            value: 'tickAll' as const,
                            label: 'Alle Sätze abhaken',
                            disabled: !open,
                          },
                        ]
                      : []),
                    { value: 'delete', label: 'Übung löschen' },
                  ]}
                  onChange={(action) => {
                    if (action === 'delete') {
                      remove(card);
                      return;
                    }
                    const now = new Date().toISOString();
                    for (const row of card.rows) {
                      changeOrTell(row.workout.id, (current) =>
                        tickAllSets(current, row.exercise.id, now),
                      );
                    }
                  }}
                  testID={`group-more-${card.key}`}
                />
              </Row>
              {card.rows.map((row) => {
                const id = row.workout.memberId ?? '';
                const name = firstName(names[id] ?? '');
                const color = colors[id];
                return (
                  <View
                    key={row.workout.id}
                    testID={`group-row-${row.workout.id}-${row.exercise.id}`}
                    style={{ gap: 6 }}
                  >
                    <Row gap={8}>
                      {color ? (
                        <PersonBadge
                          color={color}
                          name={name}
                          testID={`group-badge-${row.workout.id}`}
                        />
                      ) : (
                        <Icon name="user" size={20} color="muted" />
                      )}
                      <Text variant="smallStrong">{name}</Text>
                    </Row>
                    <SetTable
                      workout={row.workout}
                      exercise={row.exercise}
                      ticks={ticksOnEntry(row.workout, today)}
                      readOnly={false}
                      large={props.large}
                      person={name}
                      onChange={(change) => changeOrTell(row.workout.id, change)}
                      onNote={notes.open}
                    />
                  </View>
                );
              })}
            </Stack>
          </Surface>
        );
      })}
      <Button
        label="Übung hinzufügen"
        icon="plus"
        variant="secondary"
        full
        disabled={full}
        hint={full ? `Höchstens ${WORKOUT_EXERCISES_MAX} Übungen` : 'Für alle im Training'}
        onPress={() => setPicking(true)}
        testID="training-add-exercise"
      />
      <ExercisePicker
        visible={picking}
        memberId={first?.memberId ?? null}
        onClose={() => setPicking(false)}
        onPick={(choices) => {
          setPicking(false);
          for (const workout of props.workouts) {
            if (workout.exercises.length >= WORKOUT_EXERCISES_MAX) continue;
            // AC-029: a planned copy may have followed the first change already (spec 0143).
            changeOrTell(workout.id, (current) =>
              addExercisesOnce(current, choices, () => crypto.randomUUID()),
            );
          }
        }}
      />
      {notes.sheet}
    </Stack>
  );
}
