import {
  checkTrainingPlan,
  planTraining,
  useActivitySeries,
  useActivitySeriesExceptions,
  useSportTypes,
  useToday,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  addDays,
  choreDayLabel,
  nextSeriesEntry,
  nextTimeDay,
  nextTimeExercises,
  workoutTitle,
  type ISODate,
} from '@housekeeping/core';
import { Button, GroupLabel, Row, Sheet, Stack, Text, useToastAvoid } from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { View, type HostInstance } from 'react-native';

import { DayChoice } from './day-choice';
import { useSheetOpening } from './sheet-opening';
import { EntryChoice, useEntryChoice } from './plan-choice';
import { workoutHref } from './sport-links';

/**
 * „Nächstes Mal planen“ (spec 0150, REQ-008): opened from ⋯ and the end of a training's page.
 * `open()` shows the sheet, `sheet` is rendered by the page.
 */
export function useNextTime(workout: WorkoutListItem): {
  open: () => void;
  sheet: ReactNode;
} {
  const { shown, open, close } = useSheetOpening();
  return {
    open: () => open(undefined),
    sheet: shown ? (
      <NextTimeSheet
        key={shown.opening}
        visible={shown.visible}
        workout={workout}
        onClose={close}
      />
    ) : null,
  };
}

/**
 * Spec 0155, REQ-008 (R-31): the button at the end of the page stands once the training is done;
 * until then „Nächstes Mal planen“ is in ⋯, so it is never in both places.
 */
export function nextTimeAtEnd(workout: Pick<WorkoutListItem, 'status' | 'memberId'>): boolean {
  return workout.memberId !== null && workout.status === 'done';
}

/** The button at the end of the page (AC-019); none at a former member's training (AC-020). */
export function NextTimeButton(props: { workout: WorkoutListItem; onPress: () => void }) {
  // Spec 0170, AC-017 (SP-12): a toast stands above the button, not on it.
  const own = useRef<HostInstance>(null);
  useToastAvoid(own);
  if (!nextTimeAtEnd(props.workout)) return null;
  return (
    <View ref={own}>
      <Row>
        <Button
          label="Nächstes Mal planen"
          icon="calendar-plus"
          variant="secondary"
          onPress={props.onPress}
          testID="workout-page-next-time"
        />
      </Row>
    </View>
  );
}

const count = (n: number) => (n === 1 ? '1 Übung' : `${n} Übungen`);

/**
 * AC-019: the day (the series' next Termin, else a week on) and the Termin of that day; „Planen“
 * copies the training with the same exercises and values as open sets, no raise, and opens it.
 */
function NextTimeSheet(props: { visible: boolean; workout: WorkoutListItem; onClose: () => void }) {
  const { workout } = props;
  const router = useRouter();
  const today = useToday();
  const sportTypes = useSportTypes();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const seriesDay = workout.seriesId
    ? (nextSeriesEntry(workout.seriesId, series, exceptions, today)?.date ?? undefined)
    : undefined;
  const initial = nextTimeDay(workout, today, seriesDay);
  const [date, setDate] = useState<ISODate>(initial);
  // Spec 0158, REQ-008: the plan hangs at a Termin of its new day, a new one if need be.
  const termin = useEntryChoice({
    date,
    seriesId: workout.seriesId,
    sportKey: workout.sportKey,
    people: workout.memberId === null ? [] : [workout.memberId],
  });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const quick = [
    { date: addDays(today, 1), label: 'Morgen' },
    ...(initial !== addDays(today, 1)
      ? [{ date: initial, label: choreDayLabel(initial, today) }]
      : []),
  ];

  const plan = async () => {
    if (workout.memberId === null) return;
    try {
      const input = {
        sportKey: workout.sportKey,
        name: workout.name,
        date,
        memberId: workout.memberId,
        // Spec 0155, AC-021: only what was done; an exercise without a tick with all its sets.
        exercises: nextTimeExercises(workout),
      };
      checkTrainingPlan(input);
      setBusy(true);
      const link = await termin.resolve();
      const copy = planTraining({ ...input, link });
      props.onClose();
      router.push(workoutHref(copy.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Das Planen ging nicht.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title="Nächstes Mal planen"
      size="s"
      testID="next-time-sheet"
      actions={{
        primary: {
          label: 'Planen',
          icon: 'calendar-plus',
          onPress: () => void plan(),
          disabled: termin.problem !== undefined || busy,
          hint: termin.problem,
          testID: 'next-time-plan',
        },
      }}
    >
      <Stack gap={20}>
        <Stack gap={4}>
          <Text variant="bodyStrong">{workoutTitle(workout, sportTypes)}</Text>
          <Text color="muted" testID="next-time-summary">
            {workout.exercises.length > 0
              ? `${count(workout.exercises.length)} · dieselben Werte, offen zum Abhaken`
              : 'Ohne Übungen'}
          </Text>
        </Stack>
        <Stack gap={8}>
          <GroupLabel>Tag</GroupLabel>
          <DayChoice
            today={today}
            value={date}
            onChange={setDate}
            quick={quick}
            past={false}
            testIDPrefix="next-time-day"
          />
        </Stack>
        <EntryChoice choice={termin} testIDPrefix="next-time" />
        {error ? (
          <Text variant="small" color="warn" testID="next-time-error">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  );
}
