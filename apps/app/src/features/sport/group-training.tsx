import {
  useCurrentMemberId,
  useSportColors,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  activePartnerRests,
  addExercise,
  groupExerciseCards,
  lastTimeOf,
  removeExercise,
  removeSet,
  restLines,
  restoreExercise,
  timerState,
  WORKOUT_EXERCISES_MAX,
  type GroupExerciseCard,
  type GroupExerciseRow,
  type PersonRest,
  type Workout,
  type WorkoutExercise,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  IconButton,
  PersonBadge,
  PersonDot,
  Row,
  Stack,
  Surface,
  Text,
  toast,
  useTheme,
} from '@housekeeping/ui';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useSettings } from '@/lib/settings';

import { ExercisePicker } from './exercise-picker';
import { SetEditor, type SetEditorRequest } from './set-editor';
import { firstName, useMemberNames } from './sport-labels';
import { changeOrTell } from './training-change';
import { useSportTimer } from './timer-context';
import { applySetEdit, ExerciseSets, Tag } from './workout-exercises';

// Spec 0143, REQ-007 and REQ-008: the Trainingsmodus of several people. Every row writes into its
// person's own training through the offline queue; their rests run beside mine on this device.

/** „Enrico · Nadja“ with their colours, under the head of a training in a group. */
export function GroupPeople(props: { workouts: readonly Workout[] }) {
  const names = useMemberNames();
  const colors = useSportColors();
  return (
    <Row gap={12} wrap>
      {props.workouts.map((workout) => {
        const id = workout.memberId;
        if (id === null) return null;
        const color = colors[id];
        return (
          <Row key={workout.id} gap={6}>
            {color ? <PersonDot color={color} /> : null}
            <Text variant="small" color="muted" testID={`training-person-${id}`}>
              {firstName(names[id] ?? '')}
            </Text>
          </Row>
        );
      })}
    </Row>
  );
}

/**
 * The exercises of all running trainings of the group: one card per exercise with a row per
 * person, „nur Nadja“ where one alone has it (AC-023). A tap ticks the set off in that person's
 * training (AC-024); „Übung hinzufügen“ adds it to all, the bin removes it from all (Rückgängig).
 */
export function GroupExercises(props: {
  workouts: readonly WorkoutListItem[];
  onTicked: (workout: Workout, exercise: WorkoutExercise) => void;
}) {
  const me = useCurrentMemberId();
  const names = useMemberNames();
  const cards = useMemo(() => groupExerciseCards(props.workouts), [props.workouts]);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<{
    request: SetEditorRequest;
    workoutId: string;
    opening: number;
  }>();
  const [editorVisible, setEditorVisible] = useState(false);

  const remove = (card: GroupExerciseCard) => {
    const restores = card.rows.flatMap((row) => {
      const removed = removeExercise(row.workout, row.exercise.id).removed;
      return removed ? [{ workoutId: row.workout.id, removed }] : [];
    });
    for (const row of card.rows) {
      changeOrTell(row.workout.id, (current) => removeExercise(current, row.exercise.id).workout);
    }
    toast.show({
      message: `„${card.name}“ entfernt`,
      actionLabel: 'Rückgängig',
      onAction: () => {
        for (const { workoutId, removed } of restores) {
          changeOrTell(workoutId, (current) => restoreExercise(current, removed));
        }
      },
    });
  };

  const full = props.workouts.every((workout) => workout.exercises.length >= WORKOUT_EXERCISES_MAX);
  return (
    <Stack gap={12}>
      {cards.map((card) => {
        const only = card.only ? firstName(names[card.only] ?? '') : undefined;
        return (
          <Surface key={card.key} testID={`group-exercise-${card.key}`}>
            <Stack gap={12}>
              <Row gap={8}>
                <Text variant="cardTitle" style={{ flex: 1 }} numberOfLines={2}>
                  {card.name}
                </Text>
                {only ? <Tag label={`nur ${only}`} testID={`group-only-${card.key}`} /> : null}
                <IconButton
                  icon="trash"
                  label={`${card.name} entfernen`}
                  hint={card.rows.length > 1 ? 'Übung bei allen entfernen' : 'Übung entfernen'}
                  variant="plain"
                  size={36}
                  color="muted"
                  onPress={() => remove(card)}
                  testID={`group-remove-${card.key}`}
                />
              </Row>
              {card.rows.map((row) => (
                <GroupRow
                  key={row.workout.id}
                  row={row}
                  onTicked={props.onTicked}
                  onEdit={(request) => {
                    setEditing((before) => ({
                      request,
                      workoutId: row.workout.id,
                      opening: (before?.opening ?? 0) + 1,
                    }));
                    setEditorVisible(true);
                  }}
                />
              ))}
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
        hint={
          full ? `Höchstens ${WORKOUT_EXERCISES_MAX} Übungen` : 'Für alle, die gerade trainieren'
        }
        onPress={() => setPicking(true)}
        testID="training-add-exercise"
      />
      <ExercisePicker
        visible={picking}
        memberId={me}
        onClose={() => setPicking(false)}
        onPick={(choice) => {
          setPicking(false);
          for (const workout of props.workouts) {
            if (workout.exercises.length >= WORKOUT_EXERCISES_MAX) continue;
            changeOrTell(workout.id, (current) =>
              addExercise(current, choice, crypto.randomUUID()),
            );
          }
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
            changeOrTell(editing.workoutId, (current) =>
              applySetEdit(current, editing.request, values, done),
            );
          }}
          onDelete={() => {
            setEditorVisible(false);
            const { exerciseId, setId } = editing.request;
            if (!setId) return;
            changeOrTell(editing.workoutId, (current) => removeSet(current, exerciseId, setId));
          }}
        />
      ) : null}
    </Stack>
  );
}

/** One person's sets of an exercise: their colour, their tiles and `+`, with their weights. */
function GroupRow(props: {
  row: GroupExerciseRow;
  onTicked: (workout: Workout, exercise: WorkoutExercise) => void;
  onEdit: (request: SetEditorRequest) => void;
}) {
  const { workout, exercise } = props.row;
  const workouts = useWorkouts();
  const names = useMemberNames();
  const colors = useSportColors();
  const lastTime = useMemo(
    () => lastTimeOf(workouts, workout, exercise),
    [workouts, workout, exercise],
  );
  const id = workout.memberId ?? '';
  const name = firstName(names[id] ?? '');
  const color = colors[id];
  return (
    <View
      testID={`group-row-${workout.id}-${exercise.id}`}
      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}
    >
      <View style={{ minHeight: 56, justifyContent: 'center' }}>
        {color ? (
          <PersonBadge color={color} name={name} testID={`group-badge-${workout.id}`} />
        ) : (
          <Icon name="user" size={20} color="muted" />
        )}
      </View>
      <ExerciseSets
        workout={workout}
        exercise={exercise}
        mode="live"
        readOnly={false}
        lastTime={lastTime}
        person={name}
        onChange={(change) => changeOrTell(workout.id, change)}
        onTicked={(ticked) => props.onTicked(workout, ticked)}
        onEdit={props.onEdit}
      />
    </View>
  );
}

/**
 * REQ-008: the rests of the group's people on this device, the shorter first: mine is the timer of
 * spec 0131 (a tap opens it), the others' stand beside it (AC-027, AC-028).
 */
export function useGroupRests(
  workouts: readonly Workout[],
  now: number,
): { memberId: string; text: string; timer: boolean }[] {
  const timer = useSportTimer();
  const { timerRests } = useSettings();
  const names = useMemberNames();
  const people = workouts.flatMap((workout) =>
    workout.memberId === null
      ? []
      : [{ memberId: workout.memberId, name: firstName(names[workout.memberId] ?? '') }],
  );
  const nameOf = (memberId: string) =>
    people.find((person) => person.memberId === memberId)?.name ?? '';
  const rests: PersonRest[] = [];
  const run = timer.run;
  let timerMember: string | undefined;
  if (run?.mode === 'rest') {
    const state = timerState(run, now);
    const owner = workouts.find((workout) => workout.id === run.source?.workoutId)?.memberId;
    if (!state.finished && owner) {
      timerMember = owner;
      rests.push({ memberId: owner, name: nameOf(owner), remainingMs: state.remainingMs });
    }
  }
  for (const rest of activePartnerRests(timerRests, now)) {
    if (rest.memberId === timerMember) continue;
    if (!people.some((person) => person.memberId === rest.memberId)) continue;
    rests.push({
      memberId: rest.memberId,
      name: nameOf(rest.memberId),
      remainingMs: rest.endsAt - now,
    });
  }
  return restLines(rests, people).map((line) => ({
    ...line,
    timer: line.memberId === timerMember,
  }));
}

/** Another person's rest, beside my timer: no button, it only says who rests how long. */
export function PartnerRestChip(props: { text: string; testID: string }) {
  const theme = useTheme();
  return (
    <View
      testID={props.testID}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 44,
        paddingHorizontal: 14,
        borderRadius: theme.shape.radius.chip,
        borderWidth: 1,
        borderColor: theme.colors.border,
      }}
    >
      <Icon name="timer" size={16} color="muted" />
      <Text variant="smallStrong" style={{ fontVariant: ['tabular-nums'] }}>
        {props.text}
      </Text>
    </View>
  );
}
