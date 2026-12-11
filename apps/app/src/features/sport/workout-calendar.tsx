import {
  moveTraining,
  useActivitiesById,
  useActivitySeries,
  useActivitySeriesExceptions,
  useHousehold,
  usePlanEntries,
  useRecipesById,
  useRestaurantsById,
  useToday,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  addDays,
  choreDayLabel,
  entriesForDay,
  hasLink,
  linkedEntry,
  seriesPlanEntries,
  type ISODate,
  type MealPlanEntry,
} from '@housekeeping/core';
import { Button, GroupLabel, Icon, ListRow, Row, Sheet, Stack, Text } from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { entryTitle } from '@/features/meal-plan/labels';
import { usePageParams } from '@/lib/url-state';

import { DayChoice } from './day-choice';
import { EntryChoice, useEntryChoice } from './plan-choice';
import { entryParams } from './sport-links';

/** The entries and Termine of a day, as the calendar orders them. */
export function useDayEntries(date: ISODate): MealPlanEntry[] {
  const entries = usePlanEntries();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const household = useHousehold();
  return useMemo(
    () =>
      entriesForDay(
        [
          ...entries.filter((entry) => entry.date === date),
          ...seriesPlanEntries(series, exceptions, date, date),
        ],
        date,
        household.mealSlots.map((slot) => slot.id),
      ),
    [entries, series, exceptions, household.mealSlots, date],
  );
}

/** „McFit“: what an entry is called (with its Zusatz). */
export function useEntryName(): (entry: MealPlanEntry) => string {
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const entries = usePlanEntries();
  return (entry) => entryTitle(entry, recipesById, entries, restaurantsById, activitiesById);
}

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
  const entries = usePlanEntries();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const nameOf = useEntryName();
  const today = useToday();
  const linked = hasLink(workout)
    ? linkedEntry(workout, { entries, series, exceptions })
    : undefined;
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
      {props.readOnly ? null : (
        <Row>
          <Button
            label={linked ? 'Termin ändern' : 'Termin wählen'}
            icon={linked ? 'calendar-days' : 'calendar-plus'}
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

/**
 * „Termin ändern“ (spec 0158, REQ-009): the day and the Termin of that day, a new one if need be;
 * „Übernehmen“ moves only this training (Entscheidung 10). Offline an existing Termin only.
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
  const termin = useEntryChoice({
    date,
    seriesId: workout.seriesId,
    sportKey: workout.sportKey,
    preset: { date: workout.date, link: workout },
    people: workout.memberId === null ? [] : [workout.memberId],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const apply = async () => {
    setError(undefined);
    setBusy(true);
    try {
      const link = await termin.resolve();
      moveTraining(workout.id, date, link);
      props.onClose();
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
            quick={[
              { date: today, label: 'Heute' },
              { date: addDays(today, 1), label: 'Morgen' },
              { date: addDays(today, -1), label: 'Gestern' },
            ]}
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
