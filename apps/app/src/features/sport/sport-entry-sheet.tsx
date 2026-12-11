import {
  useActivitiesById,
  useActivitySeries,
  useActivitySeriesExceptions,
  useCurrentMemberId,
  useHousehold,
  useMembersById,
  usePlanEntries,
  useRecipesById,
  useRestaurantsById,
} from '@housekeeping/api';
import {
  formatPickerDate,
  peopleLabel,
  seriesPlanEntries,
  withTime,
  type MealPlanEntry,
} from '@housekeeping/core';
import { Button, GroupLabel, Icon, Row, Sheet, Stack, Text, toast } from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import type { OpenedEntry } from '@/features/calendar/calendar-mode';
import { entryEndTime, entryTime, entryTitle } from '@/features/meal-plan/labels';
import { openLink } from '@/lib/open-link';
import { usePageParams } from '@/lib/url-state';

import {
  ACTION_LABEL,
  EntryTrainingList,
  trainingPageHref,
  useEntryTraining,
  type EntryAction,
  type EntryTraining,
} from './entry-trainings';
import { entryParams, homeCalendarUrl } from './sport-links';
import { TogetherActions } from './together';
import { useStartPlanned, useTrainingStart } from './training-start';
import { useWorkoutSheet } from './workout-sheet';

/** The entry or Termin in the address, as the calendar shows it; undefined when gone. */
function useOpenedEntry(opened: OpenedEntry): MealPlanEntry | undefined {
  const entries = usePlanEntries();
  const seriesList = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  if ('entryId' in opened) return entries.find((entry) => entry.id === opened.entryId);
  const series = seriesList.find((candidate) => candidate.id === opened.seriesId);
  if (!series) return undefined;
  const moved = exceptions.find(
    (exception) => exception.seriesId === series.id && exception.on === opened.on,
  )?.movedTo;
  const date = moved ?? opened.on;
  return seriesPlanEntries([series], exceptions, date, date).find(
    (entry) => entry.series?.on === opened.on,
  );
}

/**
 * An entry or Termin in Sport (spec 0136, REQ-005): name, day, time and who is there; at a sport
 * activity „Mein Training starten / öffnen“ or „Training eintragen“ in the head and every training
 * at it; „Aktivität“ and „In Zuhause bearbeiten ↗“. Changing the entry stays in Zuhause
 * (Entscheidung 2). `starten=1` in the address does the training action at once (AC-019).
 */
export function SportEntrySheet(props: {
  opened: OpenedEntry;
  onClose: () => void;
  suspended: boolean;
}) {
  const entry = useOpenedEntry(props.opened);
  const router = useRouter();
  const household = useHousehold();
  const membersById = useMembersById();
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const entries = usePlanEntries();
  const me = useCurrentMemberId();
  const start = useTrainingStart();
  const startPlanned = useStartPlanned();
  const workoutSheet = useWorkoutSheet();
  const address = usePageParams('kalender');
  const name = entry
    ? entryTitle(entry, recipesById, entries, restaurantsById, activitiesById)
    : '';
  const training = useEntryTraining(entry, name);

  // A page opened from here stands above the window (it stays in the address, spec 0106); the
  // sheets „Training starten“ and „Training eintragen“ take its place.
  const run = (training: EntryTraining, kind: EntryAction) => {
    if (kind === 'open') {
      if (training.mine) router.push(trainingPageHref(training.mine, me));
      return;
    }
    if (kind === 'startPlanned') {
      if (training.mine) startPlanned(training.mine.id);
      return;
    }
    props.onClose();
    if (kind === 'start') start.open(training.sportKey, training.atEntry);
    else
      workoutSheet.open({
        sportKey: training.sportKey,
        date: training.atEntry.date,
        link: training.atEntry.link,
        // Spec 0140, AC-007: a Termin ahead plans the training there.
        plan: kind === 'plan',
      });
  };

  // AC-017: a Termin of a series that is not there (an unknown entry closes in the calendar).
  const missing = entry === undefined && !('entryId' in props.opened);
  const { onClose } = props;
  const told = useRef(false);
  useEffect(() => {
    if (!missing || told.current) return;
    told.current = true;
    toast.show({ message: 'Diesen Eintrag gibt es nicht mehr' });
    onClose();
  }, [missing, onClose]);

  // AC-019: from Zuhause's „Mein Training starten“, once.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || address.params.starten !== '1' || !training) return;
    started.current = true;
    address.replace({ starten: undefined });
    if (training.action !== 'none') run(training, training.action);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the entry is known
  }, [training === undefined, address.params.starten]);

  if (!entry) return null;
  const slotName = household.mealSlots.find((slot) => slot.id === entry.slotId)?.name ?? '';
  const when = withTime(
    [entry.date ? formatPickerDate(entry.date) : '', slotName].filter(Boolean).join(' · '),
    entryTime(entry),
    entryEndTime(entry),
  );
  const people =
    entry.kind === 'text' || entry.kind === 'leftovers'
      ? ''
      : peopleLabel(entry.eaterIds, entry.guests, membersById);
  const primary =
    training && training.action !== 'none'
      ? {
          label: ACTION_LABEL[training.action],
          icon:
            training.action === 'start' || training.action === 'startPlanned'
              ? ('play' as const)
              : training.action === 'plan'
                ? ('calendar-plus' as const)
                : undefined,
          onPress: () => run(training, training.action as EntryAction),
          testID: 'sport-entry-action',
        }
      : undefined;

  return (
    <Sheet
      visible
      suspended={props.suspended}
      onClose={props.onClose}
      title={name}
      size="m"
      testID="sport-entry-sheet"
      actions={primary ? { primary, cancel: null } : undefined}
    >
      <Stack gap={16}>
        <Stack gap={6}>
          <Row gap={8}>
            <Icon name="calendar-days" size={18} color="muted" />
            <Text testID="sport-entry-when">{when}</Text>
          </Row>
          {people ? (
            <Row gap={8}>
              <Icon name="users" size={18} color="muted" />
              <Text testID="sport-entry-people">{people}</Text>
            </Row>
          ) : null}
        </Stack>
        {training ? (
          <Stack gap={8}>
            <GroupLabel>Trainings</GroupLabel>
            <EntryTrainingList
              trainings={training.trainings}
              onOpen={(workout) => router.push(trainingPageHref(workout, me))}
              // Spec 0143, REQ-010: under every training of another person.
              actions={(workout) =>
                workout.memberId !== null && workout.memberId !== me ? (
                  <TogetherActions workout={workout} testID={`sport-entry-${workout.id}`} />
                ) : undefined
              }
              testID="sport-entry-trainings"
            />
            {training.another !== 'none' ? (
              <Row>
                <Button
                  label="Noch ein Training"
                  icon="plus"
                  variant="link"
                  size="sm"
                  onPress={() => run(training, training.another as 'start' | 'log' | 'plan')}
                  testID="sport-entry-another"
                />
              </Row>
            ) : null}
          </Stack>
        ) : null}
        <Row wrap gap={8}>
          {entry.kind === 'activity' && entry.activityId ? (
            <Button
              label="Aktivität"
              icon="chevron-right"
              variant="secondary"
              size="sm"
              onPress={() => router.push(`/sport/kalender/aktivitaet/${entry.activityId}` as Href)}
              testID="sport-entry-activity"
            />
          ) : null}
          <Button
            label="In Zuhause bearbeiten"
            icon="external-link"
            variant="secondary"
            size="sm"
            onPress={() => openLink(homeCalendarUrl(entryParams(entry)))}
            testID="sport-entry-home"
          />
        </Row>
      </Stack>
    </Sheet>
  );
}
