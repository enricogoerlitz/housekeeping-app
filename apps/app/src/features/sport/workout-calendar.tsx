import {
  moveTrainingWithTermin,
  useActivitySeries,
  useActivitySeriesExceptions,
  usePlanEntries,
  useToday,
  useWorkouts,
  useWorkoutsAtEntry,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  choreDayLabel,
  hasLink,
  linkedEntry,
  NEW_ENTRY,
  shareOfPlan,
  sportQuickDays,
  terminOnlyFor,
  type ISODate,
  type MealPlanEntry,
} from '@housekeeping/core';
import { Button, GroupLabel, Icon, ListRow, Row, Sheet, Stack, Text } from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { usePageParams } from '@/lib/url-state';

import { DayChoice } from './day-choice';
import { useEntryName } from './day-entries';
import { EntryChoice, useEntryChoice } from './plan-choice';
import { useTellMovedAlong } from './moved-along';
import { entryParams } from './sport-links';

/**
 * The calendar on a training's page (spec 0136, REQ-008; spec 0158, REQ-009): „Kalender: McFit ·
 * Di 8.12. · 18:00 ›“ opens the calendar there, „Termin ändern“ moves the training to another day
 * and Termin; a training without one (old data, or its entry was deleted) shows „Termin wählen“.
 * After „Fertig“ (`eintragen=1`) that question opens by itself, once.
 */
export function WorkoutCalendar(props: { workout: WorkoutListItem; readOnly: boolean }) {
  const { workout } = props;
  const router = useRouter();
  const address = usePageParams('trainingseinheit');
  const nameOf = useEntryName();
  const today = useToday();
  const linked = useLinkedEntry(workout);
  const [asking, setAsking] = useState(
    () => address.params.eintragen === '1' && !props.readOnly && !linked,
  );
  // The parameter leaves, so it asks only once.
  const { replace } = address;
  const asked = address.params.eintragen === '1';
  useEffect(() => {
    if (asked) replace({ eintragen: undefined });
  }, [asked, replace]);

  return (
    <Stack gap={8}>
      {linked ? (
        <ListRow
          title={`Kalender: ${[
            nameOf(linked),
            linked.date ? choreDayLabel(linked.date, today) : undefined,
            linked.startsAt,
          ]
            .filter(Boolean)
            .join(' · ')} ›`}
          leading={<Icon name="calendar-days" size={20} color="muted" />}
          onPress={() => router.push({ pathname: '/sport/kalender', params: entryParams(linked) })}
          testID="workout-calendar"
        />
      ) : null}
      {/* Spec 0200, REQ-015 (SA11-13): with a Termin the day chip in the head is the one way to
          change it; „Termin wählen“ stays for a training without one. */}
      {props.readOnly || linked ? null : (
        <Row>
          <Button
            label="Termin wählen"
            icon="calendar-plus"
            variant="secondary"
            size="sm"
            onPress={() => setAsking(true)}
            testID="workout-calendar-change"
          />
        </Row>
      )}
      {asking ? (
        <TerminSheet workout={workout} date={workout.date} onClose={() => setAsking(false)} />
      ) : null}
    </Stack>
  );
}

/** The entry or Termin a training hangs at, if any. */
function useLinkedEntry(workout: WorkoutListItem): MealPlanEntry | undefined {
  const entries = usePlanEntries();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  return hasLink(workout) ? linkedEntry(workout, { entries, series, exceptions }) : undefined;
}

/**
 * Spec 0170, AC-022 (SP-27): the name of the Termin that stays in the calendar when this training
 * goes and no other one hangs at it. Spec 0201, REQ-006: a Termin made for this training only goes
 * with it online (`goes`, „am Mi 23.12.“); offline it stays as before.
 */
export function useTerminLeftAlone(
  workout: WorkoutListItem,
  online: boolean,
): { name: string; goes?: { name: string; day: string } } | undefined {
  const linked = useLinkedEntry(workout);
  const nameOf = useEntryName();
  const today = useToday();
  const at = useWorkoutsAtEntry(linked);
  if (!linked || at.some((other) => other.id !== workout.id)) return undefined;
  const name = nameOf(linked);
  return online && linked.date !== null && terminOnlyFor(linked, [workout], at)
    ? { name, goes: { name, day: choreDayLabel(linked.date, today) } }
    : { name };
}

/**
 * „Termin ändern“ (spec 0158, REQ-009): the day and the Termin of that day, a new one if need be;
 * „Übernehmen“ moves the training, a shared plan for everyone in it (spec 0229, REQ-005). Offline
 * an existing Termin or none.
 * „Auf heute verschieben“ opens it with today.
 */
export function TerminSheet(props: {
  workout: WorkoutListItem;
  date: ISODate;
  onClose: () => void;
}) {
  const { workout } = props;
  const today = useToday();
  const [date, setDate] = useState<ISODate>(props.date);
  const { along } = shareOfPlan(workout, useWorkouts());
  const tellMoved = useTellMovedAlong();
  const termin = useEntryChoice({
    date,
    seriesId: workout.seriesId,
    sportKey: workout.sportKey,
    preset: { date: workout.date, link: workout },
    people: [workout, ...along].flatMap(({ memberId }) => (memberId === null ? [] : [memberId])),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const apply = async () => {
    setError(undefined);
    setBusy(true);
    try {
      const link = await termin.resolve();
      // Spec 0201, REQ-006: the Termin made for this training only goes along.
      const moved = moveTrainingWithTermin(workout.id, date, link, {
        created: termin.chosen === NEW_ENTRY,
      });
      props.onClose();
      tellMoved(moved, workout.date);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Das ging nicht.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      visible
      onClose={props.onClose}
      title={hasLink(workout) ? 'Termin ändern' : 'Termin wählen'}
      size="m"
      testID="workout-calendar-sheet"
      actions={{
        primary: {
          label: 'Übernehmen',
          icon: 'check',
          onPress: () => void apply(),
          disabled: termin.problem !== undefined || busy,
          hint: termin.problem,
          testID: 'workout-calendar-apply',
        },
      }}
    >
      <Stack gap={20}>
        <Stack gap={8}>
          <GroupLabel>Tag</GroupLabel>
          <DayChoice
            today={today}
            value={date}
            onChange={setDate}
            // Spec 0200, REQ-014 (SA11-17): the chips of every Sport sheet, the training's day its own.
            quick={sportQuickDays(today, { past: true, suggested: props.date })}
            past
            testIDPrefix="workout-calendar-day"
          />
        </Stack>
        <EntryChoice choice={termin} testIDPrefix="workout-calendar" />
        {error ? (
          <Text variant="small" color="warn" testID="workout-calendar-error">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  );
}
