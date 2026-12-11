import { useActivitiesById, useActivityKindsById } from '@housekeeping/api';
import {
  entryLinkFields,
  isSportCalendarEntry,
  NO_LINK,
  withTime,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type WorkoutLinkFields,
} from '@housekeeping/core';
import { ChoiceChips, GroupLabel, Stack } from '@housekeeping/ui';
import { useState } from 'react';

import { useDayEntries, useEntryName } from './workout-calendar';

/** „Ohne Termin“ among the Termine of the chosen day (spec 0140, Entscheidung 10). */
const NO_ENTRY = 'none';

export interface TerminChoiceState {
  /** The sport Termine of the day as chips, „Ohne Termin“ last; empty without any (S-16). */
  options: { value: string; label: string }[];
  chosen: string;
  choose: (value: string) => void;
  link: WorkoutLinkFields;
}

/** The entry `link` points to, among the Termine of its day. */
const isLinked = (entry: MealPlanEntry, link: WorkoutLinkFields) =>
  link.planEntryId !== null
    ? entry.id === link.planEntryId
    : link.seriesId !== null &&
      entry.series?.seriesId === link.seriesId &&
      entry.series.on === link.occurrenceDate;

/**
 * The Termin of a new training on `date` (spec 0150, REQ-004; spec 0140, Entscheidung 10): the
 * Termin of `preset` on its day, else that of `seriesId`, else the first Termin of an activity with
 * the training's Sportart, else none (Entscheidung 12). The day's sport Termine (Sportart or
 * dumbbell, Entscheidung 9) are offered. A choice by hand stays while the day keeps that Termin.
 */
export function useTerminChoice(input: {
  date: ISODate;
  seriesId: Id | null;
  sportKey?: string;
  preset?: { date: ISODate; link: WorkoutLinkFields };
}): TerminChoiceState {
  const activitiesById = useActivitiesById();
  const kindsById = useActivityKindsById();
  const nameOf = useEntryName();
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const { date, preset } = input;
  const candidates = useDayEntries(date).filter(
    (entry) => entry.date === date && isSportCalendarEntry(entry, activitiesById, kindsById),
  );
  const { seriesId, sportKey } = input;
  const preferred =
    (preset && preset.date === date
      ? candidates.find((entry) => isLinked(entry, preset.link))
      : undefined) ??
    candidates.find((entry) => seriesId !== null && entry.series?.seriesId === seriesId) ??
    candidates.find(
      (entry) =>
        sportKey !== undefined &&
        entry.activityId !== undefined &&
        (activitiesById[entry.activityId]?.sportKeys ?? []).includes(sportKey),
    );
  const chosen =
    picked !== undefined && (picked === NO_ENTRY || candidates.some((entry) => entry.id === picked))
      ? picked
      : (preferred?.id ?? NO_ENTRY);
  const entry = candidates.find((candidate) => candidate.id === chosen);
  return {
    options:
      candidates.length === 0
        ? []
        : [
            ...candidates.map((candidate) => ({
              value: candidate.id,
              label: withTime(nameOf(candidate), candidate.startsAt),
            })),
            { value: NO_ENTRY, label: 'Ohne Termin' },
          ],
    chosen,
    choose: setPicked,
    link: entry ? entryLinkFields(entry) : NO_LINK,
  };
}

/** AC-011, AC-012: „Termin“ with the day's sport Termine; nothing on a day without any. */
export function TerminChoice(props: { choice: TerminChoiceState; testIDPrefix: string }) {
  const { choice } = props;
  if (choice.options.length === 0) return null;
  return (
    <Stack gap={8}>
      <GroupLabel>Termin</GroupLabel>
      <ChoiceChips
        label="Termin"
        value={choice.chosen}
        onChange={choice.choose}
        options={choice.options}
        testID={`${props.testIDPrefix}-entry`}
      />
    </Stack>
  );
}
