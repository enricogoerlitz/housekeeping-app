import {
  useActivitiesById,
  useCurrentMemberId,
  useRunningWorkout,
  useSportColors,
  useSportTypes,
  useToday,
  useWorkoutsAtEntry,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  entryLinkFields,
  entryTrainingAction,
  isSportEntry,
  sportTypeOf,
  trainingAtEntryLabel,
  withTime,
  type MealPlanEntry,
} from '@housekeeping/core';
import { Button, Icon, List, ListRow, PersonDot, Row, Stack, Text } from '@housekeeping/ui';
import type { Href } from 'expo-router';

import { openLink } from '@/lib/open-link';

import { sportIcon, useMemberNames } from './sport-labels';
import { entryParams, sportCalendarUrl, sportUrl } from './sport-links';
import { trainingHref, workoutHref, type StartAtEntry } from './training-start';

/**
 * What an entry or Termin offers for my training (spec 0136, REQ-007): start today, open mine,
 * enter one afterwards; spec 0140: plan one ahead, start my planned one today. Only for an activity
 * with a Sportart (AC-020).
 */
export type EntryAction = 'start' | 'startPlanned' | 'open' | 'log' | 'plan';

export interface EntryTraining {
  trainings: WorkoutListItem[];
  /** The primary: „Mein Training starten“, „… öffnen“, „Training eintragen“, „… planen“, or none. */
  action: EntryAction | 'none';
  /** „Noch ein Training“ beside „Mein Training öffnen“: start today, enter on a past day, plan. */
  another: 'start' | 'log' | 'plan' | 'none';
  mine: WorkoutListItem | undefined;
  /** What „Training starten“ and „Training eintragen“ get: link, Sportarten, label. */
  atEntry: StartAtEntry;
  sportKey: string | undefined;
}

export function useEntryTraining(
  entry: MealPlanEntry | undefined,
  title: string,
): EntryTraining | undefined {
  const activitiesById = useActivitiesById();
  const trainings = useWorkoutsAtEntry(entry);
  const me = useCurrentMemberId();
  const today = useToday();
  // A running training of mine: „Starten“ would lead into it (spec 0132), so no „Noch ein Training“.
  const running = useRunningWorkout() !== undefined;
  if (!entry || entry.date === null || !isSportEntry(entry, activitiesById)) return undefined;
  const sportKeys = (entry.activityId && activitiesById[entry.activityId]?.sportKeys) || [];
  const mine = trainings.find((workout) => workout.memberId === me);
  const step = entryTrainingAction(entry.date, today);
  // Spec 0140, AC-035: my plan at today's Termin is what „Mein Training starten“ starts.
  const myPlan = step === 'start' && mine?.status === 'planned';
  return {
    trainings,
    action: step === 'none' ? 'none' : myPlan ? 'startPlanned' : mine ? 'open' : step,
    another: mine && !(step === 'start' && running) ? step : 'none',
    mine,
    atEntry: {
      link: entryLinkFields(entry),
      date: entry.date,
      sportKeys,
      label: `Für „${withTime(title, entry.startsAt)}“`,
    },
    sportKey: sportKeys[0],
  };
}

/** Where a training opens: the Trainingsmodus while it runs and is mine, else its page. */
export function trainingPageHref(workout: WorkoutListItem, me: string): Href {
  return workout.status === 'running' && workout.memberId === me
    ? trainingHref(workout.id)
    : workoutHref(workout.id);
}

export const ACTION_LABEL: Record<EntryAction, string> = {
  start: 'Mein Training starten',
  startPlanned: 'Mein Training starten',
  open: 'Mein Training öffnen',
  log: 'Training eintragen',
  plan: 'Training planen',
};

/** Every training at the entry, each in its person's colour (AC-016, AC-018). */
export function EntryTrainingList(props: {
  trainings: WorkoutListItem[];
  onOpen: (workout: WorkoutListItem) => void;
  testID: string;
}) {
  const names = useMemberNames();
  const colors = useSportColors();
  const sportTypes = useSportTypes();
  if (props.trainings.length === 0) {
    return (
      <Text color="muted" testID={`${props.testID}-empty`}>
        Noch kein Training an diesem Termin
      </Text>
    );
  }
  return (
    <List testID={props.testID}>
      {props.trainings.map((workout) => {
        const color = workout.memberId === null ? undefined : colors[workout.memberId];
        const sport = sportTypeOf(workout.sportKey, sportTypes);
        return (
          <ListRow
            key={workout.id}
            title={trainingAtEntryLabel(workout, names, sportTypes)}
            leading={
              color ? (
                <PersonDot color={color} testID={`entry-training-dot-${workout.id}`} />
              ) : (
                <Icon name={sportIcon(sport.icon)} size={18} color="muted" />
              )
            }
            trailing={
              workout.sync === 'saved' ? undefined : (
                <Text variant="small" color={workout.sync === 'rejected' ? 'warn' : 'muted'}>
                  {workout.sync === 'rejected' ? 'Nicht gespeichert' : 'Wird gesendet'}
                </Text>
              )
            }
            onPress={() => props.onOpen(workout)}
            testID={`entry-training-${workout.id}`}
          />
        );
      })}
    </List>
  );
}

/**
 * „Training“ in Zuhause's window of an entry or Termin of a sport activity (spec 0136, REQ-006):
 * the action and every training; each tap opens Sport (another address, Entscheidung 3), whose
 * calendar does „Mein Training starten“ at once (`starten=1`, AC-019). Nothing without a Sportart.
 */
export function HomeEntryTraining(props: { entry: MealPlanEntry | undefined; title: string }) {
  const training = useEntryTraining(props.entry, props.title);
  const me = useCurrentMemberId();
  const { entry } = props;
  if (!training || !entry) return null;
  const openWorkout = (workout: WorkoutListItem) =>
    openLink(sportUrl(String(trainingPageHref(workout, me))));
  const act = () => {
    if (training.action === 'open' && training.mine) openWorkout(training.mine);
    else openLink(sportCalendarUrl({ ...entryParams(entry), starten: '1' }));
  };
  return (
    <Stack gap={8}>
      <Text variant="smallStrong">Training</Text>
      {training.action === 'none' ? null : (
        <Row>
          <Button
            label={ACTION_LABEL[training.action]}
            icon={
              training.action === 'start' || training.action === 'startPlanned'
                ? 'play'
                : 'external-link'
            }
            variant="secondary"
            onPress={act}
            testID="entry-training-action"
          />
        </Row>
      )}
      <EntryTrainingList
        trainings={training.trainings}
        onOpen={openWorkout}
        testID="entry-trainings"
      />
    </Stack>
  );
}
