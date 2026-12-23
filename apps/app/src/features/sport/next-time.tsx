import {
  checkTrainingPlan,
  nextTimePlan,
  planNextTimeTogether,
  useActivitySeries,
  useActivitySeriesExceptions,
  useSportTypes,
  useToday,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  nextSeriesEntry,
  nextTimeDay,
  sportQuickDays,
  nextTimeSummary,
  workoutTitle,
  type ISODate,
} from '@housekeeping/core';
import { Button, GroupLabel, Row, Sheet, Stack, Text, useToastAvoid } from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { View, type HostInstance } from 'react-native';

import { DayChoice } from './day-choice';
import { DaysCalendar, DaysTermine, planDaysLabel, useDaysPlan } from './plan-days';
import { useSheetOpening } from './sheet-opening';
import { EntryChoice, useEntryChoice } from './plan-choice';
import { workoutHref } from './sport-links';
import { useTrainingGroup } from './training-group';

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
  // Spec 0201, REQ-007 (SH11-04): a training gone through together plans for every person of it,
  // each with her own values; the page's training first.
  const group = useTrainingGroup(workout);
  // A training alone has a group without people (useTrainingGroup): then only the page's training.
  const parts =
    group && group.people.length > 1
      ? [
          ...group.people.filter((person) => person.workout.id === workout.id),
          ...group.people.filter((person) => person.workout.id !== workout.id),
        ].map((person) => ({ name: person.name, workout: person.workout }))
      : [{ name: '', workout }];
  const [date, setDate] = useState<ISODate>(initial);
  // Spec 0158, REQ-008: the plan hangs at a Termin of its new day, a new one if need be.
  const memberIds = parts.flatMap((part) =>
    part.workout.memberId === null ? [] : [part.workout.memberId],
  );
  const { seriesId, sportKey } = workout;
  const termin = useEntryChoice({ date, seriesId, sportKey, people: memberIds });
  // Spec 0235: the same copies on several days.
  const [dayByHand, setDayByHand] = useState(false);
  const [several, setSeveral] = useState(false);
  const days = useDaysPlan({
    open: several,
    setOpen: setSeveral,
    chosenDay: dayByHand ? date : undefined,
    termin,
    seriesId,
    sportKey,
    name: workout.name,
    memberIds,
  });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  // Spec 0200, REQ-014 (SA11-17): the chips of every Sport sheet, the suggested day its own.
  const quick = sportQuickDays(today, { past: false, suggested: initial });

  const problem = several ? days.problem : termin.problem;

  const plan = async () => {
    if (workout.memberId === null || busy) return;
    setError(undefined);
    try {
      if (several) {
        setBusy(true);
        const made = nextTimePlan(parts.map((part) => part.workout.id));
        if (await days.run(made, workoutTitle(workout, sportTypes))) props.onClose();
        return;
      }
      // Spec 0158: checked before a new Termin is entered, so none stays for a refused plan.
      for (const part of parts) {
        if (part.workout.memberId === null) continue;
        checkTrainingPlan({ sportKey: workout.sportKey, date, memberId: part.workout.memberId });
      }
      setBusy(true);
      const link = await termin.resolve();
      // Spec 0155, AC-021: only what was done; an exercise without a tick with all its sets.
      const [copy] = planNextTimeTogether(
        parts.map((part) => part.workout.id),
        { date, link },
      );
      props.onClose();
      if (copy) router.push(workoutHref(copy.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Das Planen ging nicht.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={props.visible}
      onClose={() => {
        days.leave();
        props.onClose();
      }}
      title="Nächstes Mal planen"
      size={several ? 'l' : 's'}
      testID="next-time-sheet"
      actions={{
        primary: {
          label: several ? planDaysLabel(days) : 'Planen',
          icon: 'calendar-plus',
          onPress: () => void plan(),
          disabled: problem !== undefined || busy,
          hint: problem,
          testID: 'next-time-plan',
        },
      }}
    >
      <Stack gap={20}>
        <Stack gap={4}>
          <Text variant="bodyStrong">{workoutTitle(workout, sportTypes)}</Text>
          <Text color="muted" testID="next-time-summary">
            {nextTimeSummary(
              parts.map((part) => ({
                name: part.name,
                exercises: part.workout.exercises.length,
              })),
            )}
          </Text>
        </Stack>
        <Stack gap={8}>
          <GroupLabel>Tag</GroupLabel>
          <DayChoice
            today={today}
            value={date}
            onChange={(next) => {
              setDayByHand(true);
              setDate(next);
            }}
            quick={quick}
            past={false}
            several={{
              ...days.several,
              children: <DaysCalendar days={days} testIDPrefix="next-time" />,
            }}
            testIDPrefix="next-time-day"
          />
        </Stack>
        {several ? (
          <DaysTermine
            days={days}
            termin={termin}
            withValues={parts.some((part) => part.workout.exercises.length > 0)}
            busy={busy}
            error={error}
            testIDPrefix="next-time"
          />
        ) : (
          <EntryChoice choice={termin} testIDPrefix="next-time" />
        )}
        {error && !several ? (
          <Text variant="small" color="warn" testID="next-time-error">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  );
}
