import {
  useActivitiesById,
  useActivityKindsById,
  useCurrentMemberId,
  useHousehold,
  useSportColors,
  useSportTypes,
  useToday,
  useWorkouts,
  useWorkoutsAtEntry,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  entryLinkFields,
  entryPrimaryAction,
  entryTrainingAction,
  groupPartners,
  isSportCalendarEntry,
  sportKeysFromText,
  sportTypeOf,
  togetherAtEntryLabel,
  togetherRows,
  withTime,
  type MealPlanEntry,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  List,
  ListRow,
  PersonDot,
  Row,
  Stack,
  Text,
  useTheme,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';

import { IS_SPORT } from '@/lib/app-variant';
import { openOtherApp } from '@/lib/open-link';
import { usePageParams } from '@/lib/url-state';

import { AddTrainingButton } from './entry-training-add';
import { sportIcon, useMemberNames } from './sport-labels';
import { entryParams, sportCalendarUrl, sportUrl, workoutHref } from './sport-links';
import { TogetherActions } from './together';
import { useStartPlanned, useTrainingStart, type StartAtEntry } from './training-start';

/**
 * What an entry or Termin offers for my training (spec 0136, REQ-007): start today, open mine,
 * enter one afterwards; spec 0140: plan one ahead, start my planned one today. Only for an activity
 * with a Sportart or the dumbbell (AC-020; spec 0150, Entscheidung 9).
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

function useEntryTraining(
  entry: MealPlanEntry | undefined,
  title: string,
): EntryTraining | undefined {
  const activitiesById = useActivitiesById();
  const kindsById = useActivityKindsById();
  const trainings = useWorkoutsAtEntry(entry);
  const me = useCurrentMemberId();
  const today = useToday();
  const sportTypes = useSportTypes();
  // Spec 0150, Entscheidung 9: a dumbbell activity without Sportart counts too (S-10).
  if (!entry || entry.date === null || !isSportCalendarEntry(entry, activitiesById, kindsById)) {
    return undefined;
  }
  const own = (entry.activityId && activitiesById[entry.activityId]?.sportKeys) || [];
  // Spec 0155, AC-018: without a Sportart of its own, the Termin's name says it („Bouldern“).
  const sportKeys = own.length > 0 ? own : sportKeysFromText(title, sportTypes);
  const mine = trainings.find((workout) => workout.memberId === me);
  const step = entryTrainingAction(entry.date, today);
  return {
    trainings,
    // Spec 0140, AC-035: my plan at today's Termin is what „Mein Training starten“ starts.
    action: entryPrimaryAction(step, mine),
    another: mine ? step : 'none',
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

const ACTION_LABEL: Record<EntryAction, string> = {
  start: 'Mein Training starten',
  startPlanned: 'Mein Training starten',
  open: 'Mein Training öffnen',
  log: 'Training eintragen',
  plan: 'Training planen',
};

/**
 * Every training at the entry, each in its person's colour (AC-016, AC-018); spec 0201, REQ-008
 * (SH11-05, SA11-08): a group as one row, „Enrico + Nadja · Push · heute“, mine leading.
 */
function EntryTrainingList(props: {
  trainings: WorkoutListItem[];
  onOpen: (workout: WorkoutListItem) => void;
  /** Spec 0143, REQ-010: what stands under a row, e.g. „Für mich kopieren“; its trainings. */
  actions?: (lead: WorkoutListItem, members: readonly WorkoutListItem[]) => ReactNode;
  testID: string;
}) {
  const names = useMemberNames();
  const workouts = useWorkouts();
  const me = useCurrentMemberId();
  const memberIds = useHousehold().memberIds;
  const today = useToday();
  const theme = useTheme();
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
      {togetherRows(props.trainings, props.trainings, me, memberIds).flatMap((group) => {
        const workout = group.lead;
        const color = workout.memberId === null ? undefined : colors[workout.memberId];
        const sport = sportTypeOf(workout.sportKey, sportTypes);
        const actions = props.actions?.(workout, group.members);
        const sync = group.members.some((member) => member.sync === 'rejected')
          ? 'rejected'
          : group.members.some((member) => member.sync === 'pending')
            ? 'pending'
            : 'saved';
        const row = (
          <ListRow
            key={workout.id}
            title={togetherAtEntryLabel(
              group,
              names,
              sportTypes,
              today,
              groupPartners(workout, workouts).length > 0,
            )}
            leading={
              color ? (
                <PersonDot color={color} testID={`entry-training-dot-${workout.id}`} />
              ) : (
                <Icon name={sportIcon(sport.icon)} size={18} color="muted" />
              )
            }
            trailing={
              sync === 'saved' ? undefined : (
                <Text variant="small" color={sync === 'rejected' ? 'warn' : 'muted'}>
                  {sync === 'rejected' ? 'Nicht gespeichert' : 'Wird gesendet'}
                </Text>
              )
            }
            onPress={() => props.onOpen(workout)}
            testID={`entry-training-${workout.id}`}
          />
        );
        return actions
          ? [
              row,
              <View
                key={`${workout.id}-actions`}
                style={{
                  paddingHorizontal: theme.shape.list === 'hairline' ? 0 : 14,
                  paddingBottom: 10,
                }}
              >
                {actions}
              </View>,
            ]
          : [row];
      })}
    </List>
  );
}

/**
 * „Training“ in Zuhause's window of an entry or Termin of a sport activity (spec 0136, REQ-006):
 * the action and every training; each tap opens Sport (another address, Entscheidung 3), whose
 * calendar does „Mein Training starten“ at once (`starten=1`, AC-019). Nothing without a Sportart.
 */
function HomeEntryTraining(props: { entry: MealPlanEntry | undefined; title: string }) {
  const training = useEntryTraining(props.entry, props.title);
  const activitiesById = useActivitiesById();
  const today = useToday();
  const { entry } = props;
  if (!entry) return null;
  // Spec 0160, REQ-002: every activity entry from today on can take a training; one without a
  // Sportart takes it from the first one added.
  const addable = entry.kind === 'activity' && entry.date !== null && entry.date >= today;
  if (!training) {
    return addable ? (
      <Stack gap={8}>
        <Text variant="smallStrong">Training</Text>
        <AddTrainingButton
          entry={entry}
          sportKeys={(entry.activityId && activitiesById[entry.activityId]?.sportKeys) || []}
        />
      </Stack>
    ) : null;
  }
  const openWorkout = (workout: WorkoutListItem) =>
    openOtherApp(sportUrl(String(workoutHref(workout.id))));
  const act = () => {
    if (training.action === 'open' && training.mine) openWorkout(training.mine);
    else openOtherApp(sportCalendarUrl({ ...entryParams(entry), starten: '1' }));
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
      {addable ? <AddTrainingButton entry={entry} sportKeys={training.atEntry.sportKeys} /> : null}
    </Stack>
  );
}

/**
 * Spec 0158, REQ-004: the trainings in the window of an entry or Termin. Zuhause reads them and
 * opens Sport; Sport, which shows the same window, does everything its own window did (spec 0136,
 * REQ-005; spec 0143): start, open, plan, enter, „Noch ein Training“ and „Mitmachen“ under the
 * others' trainings. `onClose` closes the window before „Training starten“ opens.
 */
export function EntryTrainingSection(props: {
  entry: MealPlanEntry | undefined;
  title: string;
  onClose: () => void;
}) {
  return IS_SPORT ? (
    <SportEntryTraining entry={props.entry} title={props.title} onClose={props.onClose} />
  ) : (
    <HomeEntryTraining entry={props.entry} title={props.title} />
  );
}

function SportEntryTraining(props: {
  entry: MealPlanEntry | undefined;
  title: string;
  onClose: () => void;
}) {
  const training = useEntryTraining(props.entry, props.title);
  const router = useRouter();
  const me = useCurrentMemberId();
  const start = useTrainingStart();
  const startPlanned = useStartPlanned();
  const address = usePageParams('kalender');
  const { onClose } = props;

  // A page opened from here stands above the window (it stays in the address, spec 0106); the
  // sheet „Training starten“ takes its place, with the Termin's day and link.
  const run = (current: EntryTraining, kind: EntryAction) => {
    if (kind === 'open') {
      if (current.mine) router.push(workoutHref(current.mine.id));
      return;
    }
    if (kind === 'startPlanned') {
      if (current.mine) startPlanned(current.mine.id);
      return;
    }
    onClose();
    start.open(current.sportKey, current.atEntry);
  };

  // Spec 0136, AC-019: „Mein Training starten“ from Zuhause (`starten=1`), once.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || address.params.starten !== '1' || !training) return;
    started.current = true;
    address.replace({ starten: undefined });
    if (training.action !== 'none') run(training, training.action);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the entry is known
  }, [training === undefined, address.params.starten]);

  if (!training) return null;
  return (
    <Stack gap={8}>
      <Text variant="smallStrong">Trainings</Text>
      {/* Spec 0170, REQ-013 (SP-22): my training's row below opens it; no second way. */}
      {training.action === 'none' || training.action === 'open' ? null : (
        <Row>
          <Button
            label={ACTION_LABEL[training.action]}
            icon={
              training.action === 'start' || training.action === 'startPlanned'
                ? 'play'
                : training.action === 'plan'
                  ? 'calendar-plus'
                  : undefined
            }
            variant="secondary"
            onPress={() => run(training, training.action as EntryAction)}
            testID="sport-entry-action"
          />
        </Row>
      )}
      <EntryTrainingList
        trainings={training.trainings}
        onOpen={(workout) => router.push(workoutHref(workout.id))}
        // Spec 0143, REQ-010: under every training of others; spec 0201, REQ-008 (SH11-05): none
        // under a training I am in already.
        actions={(workout, members) =>
          workout.memberId !== null && members.every((member) => member.memberId !== me) ? (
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
  );
}
