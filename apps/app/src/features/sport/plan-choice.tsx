import {
  addTrainingEntry,
  useActivitiesById,
  useActivityKindsById,
  useHousehold,
} from '@housekeeping/api';
import {
  activityChoices,
  entryChoiceDefault,
  entryChoiceProblem,
  entryLinkFields,
  isSportCalendarEntry,
  NEW_ENTRY,
  OFFLINE_NEW_ENTRY,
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

import { useDayEntries, useEntryName } from './workout-calendar';

/** „Neue Aktivität“ among the activities of „Neuer Termin“. */
const NEW_ACTIVITY = 'new';

export interface EntryChoiceState {
  /** The sport Termine of the day as chips and „Neuer Termin“ last (spec 0158, REQ-005). */
  options: { value: string; label: string }[];
  chosen: string | undefined;
  choose: (value: string) => void;
  /** „Neuer Termin“: the household's sport activities and „Neue Aktivität“ (REQ-006). */
  activities: { value: string; label: string }[];
  activity: string | undefined;
  chooseActivity: (value: string) => void;
  newName: string;
  setNewName: (name: string) => void;
  newSportKeys: string[];
  setNewSportKeys: (keys: string[]) => void;
  time: TimeOfDay | undefined;
  setTime: (time: TimeOfDay | undefined) => void;
  /** Why the button is off (REQ-005, REQ-007); undefined when it can go. */
  problem: string | undefined;
  /** The link of the chosen Termin; a new one is written first (online, REQ-006). */
  resolve: () => Promise<WorkoutLinkFields>;
  offline: boolean;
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
  const chosen =
    picked !== undefined &&
    (picked === NEW_ENTRY || candidates.some((entry) => entry.id === picked))
      ? picked
      : fallback;

  const choices = activityChoices(Object.values(activitiesById), sportKey ?? '');
  const [pickedActivity, setActivity] = useState<string>();
  const activity = pickedActivity ?? choices[0]?.id ?? NEW_ACTIVITY;
  const [newName, setNewName] = useState('');
  const [typedKeys, setNewSportKeys] = useState<string[]>();
  const newSportKeys = typedKeys ?? (sportKey ? [sportKey] : []);
  const [typedTime, setTime] = useState<TimeOfDay | undefined | null>(null);
  const time =
    typedTime === null
      ? input.startsNow
        ? startTimeOfDay(new Date().toISOString(), household.timeZone)
        : undefined
      : typedTime;

  const problem =
    entryChoiceProblem(chosen, candidates.length, !online.disabled) ??
    (chosen === NEW_ENTRY && activity === NEW_ACTIVITY && newName.trim() === ''
      ? 'Gib der Aktivität einen Namen'
      : undefined);

  const resolve = async (): Promise<WorkoutLinkFields> => {
    if (chosen !== NEW_ENTRY) {
      const entry = candidates.find((candidate) => candidate.id === chosen);
      if (!entry) throw new Error('Wähl einen Termin');
      return entryLinkFields(entry);
    }
    if (online.disabled) throw new Error(OFFLINE_NEW_ENTRY);
    const { link } = await addTrainingEntry({
      date,
      ...(activity === NEW_ACTIVITY
        ? { newActivity: { name: newName.trim(), sportKeys: newSportKeys } }
        : { activityId: activity }),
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
      { value: NEW_ENTRY, label: 'Neuer Termin' },
    ],
    chosen,
    choose: setPicked,
    activities: [
      ...choices.map((choice) => ({ value: choice.id, label: choice.name })),
      { value: NEW_ACTIVITY, label: 'Neue Aktivität' },
    ],
    activity,
    chooseActivity: setActivity,
    newName,
    setNewName,
    newSportKeys,
    setNewSportKeys,
    time,
    setTime,
    problem,
    resolve,
    offline: online.disabled,
  };
}

/**
 * „Termin“ (spec 0158, REQ-005 to REQ-007): the day's sport Termine and „Neuer Termin“; that one
 * asks for the activity (or a new one with its Sportarten) and an optional Uhrzeit. Offline only an
 * existing Termin, with the hint.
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
        {choice.offline && (creating || choice.options.length === 1) ? (
          <Text variant="small" color="muted" testID={`${testIDPrefix}-entry-offline`}>
            {OFFLINE_NEW_ENTRY}
          </Text>
        ) : null}
      </Stack>
      {creating && !choice.offline ? (
        <Stack gap={12}>
          <Stack gap={8}>
            <GroupLabel>Aktivität</GroupLabel>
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
              <ActivitySportField
                sportKeys={choice.newSportKeys}
                onChange={choice.setNewSportKeys}
              />
            </>
          ) : null}
          <TimeField
            label="Uhrzeit"
            {...TIME_FIELD_WORDS}
            optional
            value={choice.time}
            onChange={(time) => choice.setTime(time as TimeOfDay | undefined)}
            testID={`${testIDPrefix}-entry-time`}
          />
        </Stack>
      ) : null}
    </Stack>
  );
}
