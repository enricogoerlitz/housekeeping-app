import {
  linkTraining,
  planTrainingEntry,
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
  activityChoices,
  choreDayLabel,
  entriesForDay,
  entryLinkFields,
  hasLink,
  linkCandidates,
  linkedEntry,
  seriesPlanEntries,
  withTime,
  type ISODate,
  type MealPlanEntry,
} from '@housekeeping/core';
import {
  Button,
  GroupLabel,
  Icon,
  List,
  ListRow,
  Row,
  Sheet,
  Stack,
  Text,
  toast,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { entryTitle } from '@/features/meal-plan/labels';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';
import { usePageParams } from '@/lib/url-state';

import { entryParams } from './sport-links';

/** Spec 0136, AC-028: „Neu eintragen“ needs the network. */
const OFFLINE_PLAN_HINT = 'Offline – zum Eintragen brauchst du Netz';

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
 * The calendar on a training's page (spec 0136, REQ-008): „Kalender: McFit · Di 8.12. · 18:00 ›“
 * with a link, else „Im Kalender eintragen“ when there is something to choose; after „Fertig“
 * (`eintragen=1`) the question opens by itself, once.
 */
export function WorkoutCalendar(props: { workout: WorkoutListItem; readOnly: boolean }) {
  const { workout } = props;
  const router = useRouter();
  const address = usePageParams('trainingseinheit');
  const entries = usePlanEntries();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const activitiesById = useActivitiesById();
  const nameOf = useEntryName();
  const today = useToday();
  const dayEntries = useDayEntries(workout.date);
  const linked = hasLink(workout)
    ? linkedEntry(workout, { entries, series, exceptions })
    : undefined;
  const candidates = linkCandidates(workout, dayEntries, activitiesById);
  const choices = activityChoices(Object.values(activitiesById), workout.sportKey);
  // AC-029: nothing to hang it at and nothing to enter: no question.
  const canAsk =
    !props.readOnly && !hasLink(workout) && (candidates.length > 0 || choices.length > 0);

  // After „Fertig“ the question stands at once; the parameter leaves, so it asks only once.
  const [asking, setAsking] = useState(() => address.params.eintragen === '1' && canAsk);
  const { replace } = address;
  const asked = address.params.eintragen === '1';
  useEffect(() => {
    if (asked) replace({ eintragen: undefined });
  }, [asked, replace]);

  if (linked) {
    return (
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
    );
  }
  if (!canAsk) return null;
  return (
    <>
      <Row>
        <Button
          label="Im Kalender eintragen"
          icon="calendar-plus"
          variant="secondary"
          size="sm"
          onPress={() => setAsking(true)}
          testID="workout-calendar-add"
        />
      </Row>
      {asking ? (
        <LinkSheet
          workout={workout}
          candidates={candidates}
          choices={choices.map((activity) => ({ id: activity.id, name: activity.name }))}
          nameOf={nameOf}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </>
  );
}

/**
 * „Im Kalender eintragen?“ (REQ-008): hang it at a sport Termin of its day (offline too), enter a
 * new one with an activity (online), or „Nein danke“.
 */
function LinkSheet(props: {
  workout: WorkoutListItem;
  candidates: MealPlanEntry[];
  choices: { id: string; name: string }[];
  nameOf: (entry: MealPlanEntry) => string;
  onClose: () => void;
}) {
  const online = useOnlineOnly();
  const [busy, setBusy] = useState(false);
  const attach = (entry: MealPlanEntry) => {
    try {
      linkTraining(props.workout.id, entryLinkFields(entry));
      props.onClose();
    } catch (caught) {
      toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
    }
  };
  const plan = async (activityId: string) => {
    setBusy(true);
    try {
      await planTrainingEntry(props.workout.id, activityId);
      props.onClose();
    } catch (caught) {
      toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      visible
      onClose={props.onClose}
      title="Im Kalender eintragen?"
      size="m"
      testID="workout-calendar-sheet"
    >
      <Stack gap={20}>
        {props.candidates.length > 0 ? (
          <List testID="workout-calendar-candidates">
            {props.candidates.map((entry) => (
              <ListRow
                key={entry.id}
                title={`An „${withTime(props.nameOf(entry), entry.startsAt)}“ hängen`}
                onPress={() => attach(entry)}
                testID={`workout-calendar-attach-${entry.id}`}
              />
            ))}
          </List>
        ) : null}
        {props.choices.length > 0 ? (
          <Stack gap={8}>
            <GroupLabel>Neu eintragen</GroupLabel>
            {online.disabled ? (
              <Text variant="small" color="warn" testID="workout-calendar-offline">
                {OFFLINE_PLAN_HINT}
              </Text>
            ) : null}
            <Row wrap gap={8}>
              {props.choices.map((activity) => (
                <Button
                  key={activity.id}
                  label={activity.name}
                  icon="calendar-plus"
                  variant="secondary"
                  size="sm"
                  disabled={online.disabled || busy}
                  hint={online.disabled ? OFFLINE_PLAN_HINT : undefined}
                  onPress={() => void plan(activity.id)}
                  testID={`workout-calendar-new-${activity.id}`}
                />
              ))}
            </Row>
          </Stack>
        ) : null}
        <Row>
          <Button
            label="Nein danke"
            variant="ghost"
            onPress={props.onClose}
            testID="workout-calendar-no"
          />
        </Row>
      </Stack>
    </Sheet>
  );
}
