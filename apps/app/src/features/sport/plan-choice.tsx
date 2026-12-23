import {
  addTrainingEntry,
  useActivitiesById,
  useActivityKindsById,
  useHousehold,
  useSportTypes,
} from '@housekeeping/api';
import {
  activityChoices,
  defaultEntryActivity,
  entryChoiceDefault,
  entryChoiceProblem,
  entryLinkFields,
  isSportCalendarEntry,
  NEW_ENTRY,
  NO_ENTRY,
  NO_LINK,
  OFFLINE_NO_ENTRY,
  sportTypeOf,
  startTimeOfDay,
  TIME_FIELD_WORDS,
  withTime,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type TimeOfDay,
  type WorkoutLinkFields,
} from '@housekeeping/core';
import { ChoiceChips, GroupLabel, Stack, Text, TextField, TimeField } from '@housekeeping/ui';
import { useState } from 'react';

import { ActivitySportField } from '@/features/activities/activity-sport-field';
import { useOnlineOnly } from '@/features/shell/offline';

import { useDayEntries, useEntryName } from './day-entries';

/** From this many activities on „Aktivität“ gets a name filter (spec 0160, REQ-001). */
const ACTIVITY_SEARCH_FROM = 8;

/** „Neue Aktivität“ among the activities of „Neuer Termin“. */
const NEW_ACTIVITY = 'new';

export interface EntryChoiceState {
  /**
   * The sport Termine of the day as chips and „Neuer Termin“ last (spec 0158, REQ-005); offline
   * „Ohne Termin“ instead (spec 0229, REQ-006).
   */
  options: { value: string; label: string }[];
  chosen: string | undefined;
  /** „Neuer Termin“ is chosen: `resolve` writes one. */
  creating: boolean;
  choose: (value: string) => void;
  /** „Neuer Termin“: the household's sport activities and „Neue Aktivität“ (REQ-006). */
  activities: { value: string; label: string }[];
  activity: string | undefined;
  chooseActivity: (value: string) => void;
  /** Spec 0160, REQ-001: a name filter for a household with many activities. */
  activityQuery: string;
  setActivityQuery: (query: string) => void;
  /** Whether the filter field is shown (more than `ACTIVITY_SEARCH_FROM` activities). */
  searchable: boolean;
  newName: string;
  setNewName: (name: string) => void;
  newSportKeys: string[];
  setNewSportKeys: (keys: string[]) => void;
  time: TimeOfDay | undefined;
  /** The time was set by hand, not offered. */
  timeTouched: boolean;
  setTime: (time: TimeOfDay | undefined) => void;
  /** The activity of a new Termin, and why it cannot be used yet. */
  newEntry: { activityId: Id } | { newActivity: { name: string; sportKeys: string[] } };
  newEntryName: string;
  newEntryProblem: string | undefined;
  /** Why the button is off (REQ-005); undefined when it can go. */
  problem: string | undefined;
  /** The link of the chosen Termin; a new one is written first (online, REQ-006). */
  resolve: () => Promise<WorkoutLinkFields>;
}

/**
 * The Termin of a training on `date` (spec 0158, REQ-005 to REQ-007; replaces „Ohne Termin“ of spec
 * 0140, Entscheidung 10): the day's sport Termine, the asked one or the only fitting one chosen
 * (`entryChoiceDefault`), or „Neuer Termin“ with an activity, a new one included. A choice by hand
 * stays while the day keeps that Termin. `people` are „dabei“ at a new entry.
 */
export function useEntryChoice(input: {
  date: ISODate;
  seriesId: Id | null;
  sportKey?: string;
  preset?: { date: ISODate; link: WorkoutLinkFields };
  people: Id[];
  /** „Training starten“ today: a new entry gets the time of now. */
  startsNow?: boolean;
}): EntryChoiceState {
  const activitiesById = useActivitiesById();
  const kindsById = useActivityKindsById();
  const sportTypes = useSportTypes();
  const household = useHousehold();
  const nameOf = useEntryName();
  const online = useOnlineOnly();
  const { date, preset, sportKey } = input;
  const candidates = useDayEntries(date).filter(
    (entry) => entry.date === date && isSportCalendarEntry(entry, activitiesById, kindsById),
  );
  const [picked, setPicked] = useState<string>();
  const fallback = entryChoiceDefault({
    candidates,
    preset: preset && preset.date === date ? preset.link : undefined,
    seriesId: input.seriesId,
    sportKey,
    activitiesById,
    online: !online.disabled,
  });
  // Without network there is no new Termin; the training goes without one and gets it later.
  const otherwise = online.disabled ? NO_ENTRY : NEW_ENTRY;
  const chosen =
    picked !== undefined &&
    (picked === otherwise || candidates.some((entry) => entry.id === picked))
      ? picked
      : fallback;

  const everyActivity = Object.values(activitiesById);
  const sportName = sportKey ? sportTypeOf(sportKey, sportTypes).name : '';
  const [activityQuery, setActivityQuery] = useState('');
  const choices = activityChoices(everyActivity, sportKey ?? '', activityQuery);
  const [pickedActivity, setActivity] = useState<string>();
  // Spec 0170, AC-013 (SP-05): an activity with the Sportart, else „Neue Aktivität“ named as the
  // Sportart, never another sport's; a picked one stays even if the filter hides it.
  const activity =
    pickedActivity ??
    defaultEntryActivity(everyActivity, sportKey ?? '', sportName) ??
    NEW_ACTIVITY;
  const pickedHidden =
    pickedActivity !== undefined &&
    pickedActivity !== NEW_ACTIVITY &&
    !choices.some((choice) => choice.id === pickedActivity);
  const shownChoices = pickedHidden
    ? [...choices, ...everyActivity.filter((item) => item.id === pickedActivity)]
    : choices;
  const [typedName, setNewName] = useState<string>();
  const newName = typedName ?? sportName;
  const [typedKeys, setNewSportKeys] = useState<string[]>();
  const newSportKeys = typedKeys ?? (sportKey ? [sportKey] : []);
  const [typedTime, setTime] = useState<TimeOfDay | undefined | null>(null);
  const time =
    typedTime === null
      ? input.startsNow
        ? startTimeOfDay(new Date().toISOString(), household.timeZone)
        : undefined
      : typedTime;

  const newEntryProblem =
    activity === NEW_ACTIVITY && newName.trim() === ''
      ? 'Gib der Aktivität einen Namen'
      : undefined;
  const problem =
    entryChoiceProblem(chosen, !online.disabled) ??
    (chosen === NEW_ENTRY ? newEntryProblem : undefined);
  const newEntry =
    activity === NEW_ACTIVITY
      ? { newActivity: { name: newName.trim(), sportKeys: newSportKeys } }
      : { activityId: activity };

  const resolve = async (): Promise<WorkoutLinkFields> => {
    if (chosen === NO_ENTRY) return NO_LINK;
    if (chosen !== NEW_ENTRY) {
      const entry = candidates.find((candidate) => candidate.id === chosen);
      if (!entry) throw new Error('Wähl einen Termin');
      return entryLinkFields(entry);
    }
    const { link } = await addTrainingEntry({
      date,
      ...newEntry,
      ...('activityId' in newEntry ? { sportKey: sportKey ?? '' } : {}),
      ...(time === undefined ? {} : { startsAt: time }),
      eaterIds: input.people,
    });
    return link;
  };

  return {
    options: [
      ...candidates.map((entry: MealPlanEntry) => ({
        value: entry.id,
        label: withTime(nameOf(entry), entry.startsAt),
      })),
      { value: otherwise, label: online.disabled ? 'Ohne Termin' : 'Neuer Termin' },
    ],
    chosen,
    creating: chosen === NEW_ENTRY,
    choose: setPicked,
    activities: [
      ...shownChoices.map((choice) => ({ value: choice.id, label: choice.name })),
      { value: NEW_ACTIVITY, label: 'Neue Aktivität' },
    ],
    activity,
    chooseActivity: setActivity,
    activityQuery,
    setActivityQuery,
    searchable: everyActivity.length > ACTIVITY_SEARCH_FROM,
    newName,
    setNewName,
    newSportKeys,
    setNewSportKeys,
    time,
    timeTouched: typedTime !== null,
    setTime,
    newEntry,
    newEntryName:
      activity === NEW_ACTIVITY ? newName.trim() : (activitiesById[activity]?.name ?? ''),
    newEntryProblem,
    problem,
    resolve,
  };
}

/**
 * „Termin“ (spec 0158, REQ-005 to REQ-007): the day's sport Termine and „Neuer Termin“; that one
 * asks for the activity (or a new one with its Sportarten) and an optional Uhrzeit. Offline an
 * existing Termin or none, with the hint (spec 0229, REQ-006).
 */
export function EntryChoice(props: { choice: EntryChoiceState; testIDPrefix: string }) {
  const { choice, testIDPrefix } = props;
  const creating = choice.chosen === NEW_ENTRY;
  return (
    <Stack gap={12}>
      <Stack gap={8}>
        <GroupLabel>Termin</GroupLabel>
        <ChoiceChips
          label="Termin"
          value={choice.chosen ?? ''}
          onChange={choice.choose}
          options={choice.options}
          testID={`${testIDPrefix}-entry`}
        />
        {/* Spec 0200, REQ-012 (SA11-05): why „Starten“ is grey, where the choice is. */}
        {choice.chosen === undefined ? (
          <Text variant="small" color="warn" testID={`${testIDPrefix}-entry-missing`}>
            Wähl einen Termin
          </Text>
        ) : null}
        {choice.chosen === NO_ENTRY ? (
          <Text variant="small" color="muted" testID={`${testIDPrefix}-entry-offline`}>
            {OFFLINE_NO_ENTRY}
          </Text>
        ) : null}
      </Stack>
      {creating ? <NewEntryFields choice={choice} testIDPrefix={testIDPrefix} /> : null}
    </Stack>
  );
}

/**
 * The activity (or a new one with its Sportarten) and the Uhrzeit of „Neuer Termin“; spec 0235:
 * also of the new Termine of several days, which show their usual `time`.
 */
export function NewEntryFields(props: {
  choice: EntryChoiceState;
  testIDPrefix: string;
  time?: TimeOfDay;
  timeHint?: string;
}) {
  const { choice, testIDPrefix } = props;
  return (
    <Stack gap={12}>
      <Stack gap={8}>
        <GroupLabel>Aktivität</GroupLabel>
        {choice.searchable ? (
          <TextField
            label="Aktivität suchen"
            placeholder="z. B. McFit"
            value={choice.activityQuery}
            onChangeText={choice.setActivityQuery}
            testID={`${testIDPrefix}-activity-search`}
          />
        ) : null}
        <ChoiceChips
          label="Aktivität"
          value={choice.activity ?? ''}
          onChange={choice.chooseActivity}
          options={choice.activities}
          testID={`${testIDPrefix}-activity`}
        />
      </Stack>
      {choice.activity === NEW_ACTIVITY ? (
        <>
          <TextField
            label="Name der Aktivität"
            placeholder="z. B. John Reed"
            value={choice.newName}
            onChangeText={choice.setNewName}
            maxLength={80}
            testID={`${testIDPrefix}-activity-name`}
          />
          <ActivitySportField sportKeys={choice.newSportKeys} onChange={choice.setNewSportKeys} />
        </>
      ) : null}
      <TimeField
        label="Uhrzeit"
        {...TIME_FIELD_WORDS}
        optional
        hint={props.timeHint}
        value={'time' in props ? props.time : choice.time}
        onChange={(time) => choice.setTime(time as TimeOfDay | undefined)}
        testID={`${testIDPrefix}-entry-time`}
      />
    </Stack>
  );
}
