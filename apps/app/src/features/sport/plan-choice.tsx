import { useActivitiesById, useToday } from '@housekeeping/api';
import {
  addDays,
  choreDayLabel,
  entryLinkFields,
  linkCandidates,
  NO_LINK,
  PLAN_DAYS_AHEAD,
  preferredPlanEntry,
  withTime,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type WorkoutLinkFields,
} from '@housekeeping/core';
import { ChoiceChips, GroupLabel, Stack } from '@housekeeping/ui';
import { useState } from 'react';

import { DateChips } from '@/features/chores/date-chips';

import { useDayEntries, useEntryName } from './workout-calendar';

/** „Ohne Termin“ among the Termine of the chosen day (spec 0140, Entscheidung 10). */
const NO_ENTRY = 'none';

export interface PlanChoiceState {
  today: ISODate;
  date: ISODate;
  setDate: (date: ISODate) => void;
  /** The Termine of the chosen day as chips, „Ohne Termin“ last. */
  options: { value: string; label: string }[];
  chosen: string;
  choose: (value: string) => void;
  link: WorkoutLinkFields;
  /** „Fr 18.12. · McFit 18:00 · nächster Termin der Serie“ in short. */
  description: string;
}

/** The entry `link` points to, among the Termine of its day. */
const isLinked = (entry: MealPlanEntry, link: WorkoutLinkFields) =>
  link.planEntryId !== null
    ? entry.id === link.planEntryId
    : link.seriesId !== null &&
      entry.series?.seriesId === link.seriesId &&
      entry.series.on === link.occurrenceDate;

/**
 * The day and Termin of a plan (spec 0140, REQ-009; spec 0142, Entscheidung 10): the day starts at
 * `initialDate`; on the chosen day the Termin of `preset` (where the plan comes from) on its day,
 * else the first sport Termin (that of `seriesId` first), or „Ohne Termin“. `seriesDay` is the
 * series' next Termin, named „nächster Termin der Serie“ while it is chosen.
 */
export function usePlanChoice(input: {
  initialDate: ISODate;
  seriesId: Id | null;
  seriesDay?: ISODate;
  preset?: { date: ISODate; link: WorkoutLinkFields };
}): PlanChoiceState {
  const today = useToday();
  const activitiesById = useActivitiesById();
  const nameOf = useEntryName();
  const [date, setDay] = useState<ISODate>(input.initialDate);
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const candidates = linkCandidates({ date }, useDayEntries(date), activitiesById);
  const { preset } = input;
  const preferred =
    (preset && preset.date === date
      ? candidates.find((entry) => isLinked(entry, preset.link))
      : undefined) ?? preferredPlanEntry(candidates, input.seriesId);
  const chosen =
    picked !== undefined && (picked === NO_ENTRY || candidates.some((entry) => entry.id === picked))
      ? picked
      : (preferred?.id ?? NO_ENTRY);
  const entry = candidates.find((candidate) => candidate.id === chosen);
  const fromSeries = input.seriesDay !== undefined && input.seriesDay === date;
  return {
    today,
    date,
    setDate: (day) => {
      setDay(day);
      setPicked(undefined);
    },
    options: [
      ...candidates.map((candidate) => ({
        value: candidate.id,
        label: withTime(nameOf(candidate), candidate.startsAt),
      })),
      { value: NO_ENTRY, label: 'Ohne Termin' },
    ],
    chosen,
    choose: setPicked,
    link: entry ? entryLinkFields(entry) : NO_LINK,
    description: [
      choreDayLabel(date, today),
      entry ? withTime(nameOf(entry), entry.startsAt) : 'Ohne Termin',
      fromSeries && entry?.series ? 'nächster Termin der Serie' : undefined,
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

/** Day chips (today up to a year ahead, `min` for an overdue plan) and the Termine of the day. */
export function PlanChoice(props: {
  plan: PlanChoiceState;
  testIDPrefix: string;
  min?: ISODate;
  days?: number;
  disabled?: boolean;
}) {
  const { plan } = props;
  return (
    <Stack gap={12}>
      <DateChips
        today={plan.today}
        value={plan.date}
        onChange={(value) => {
          if (value) plan.setDate(value);
        }}
        min={props.min ?? plan.today}
        max={addDays(plan.today, PLAN_DAYS_AHEAD)}
        days={props.days}
        disabled={props.disabled}
        testIDPrefix={`${props.testIDPrefix}-day`}
      />
      {/* Spec 0142, AC-015: „Termin“ named above its chips, „Ohne Termin“ alone on a free day. */}
      <Stack gap={8}>
        <GroupLabel>Termin</GroupLabel>
        <ChoiceChips
          label="Termin"
          value={plan.chosen}
          onChange={plan.choose}
          options={plan.options}
          testID={`${props.testIDPrefix}-entry`}
        />
      </Stack>
    </Stack>
  );
}
