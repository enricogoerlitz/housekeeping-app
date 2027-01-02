import { z } from 'zod';

import { recurrenceLabel } from './chores';
import {
  addDays,
  isoWeekday,
  monthName,
  parseISODate,
  startOfWeek,
  daysBetween,
  weekdayHeads,
} from './dates';
import type {
  ActivitySeries,
  ActivitySeriesException,
  ISODate,
  Id,
  MealPlanEntry,
  Member,
  MonthlyWeekdayRule,
  SeriesNote,
  SeriesRule,
  TimeOfDay,
} from './types';

// Series of activities (spec 0041, REQ-003, Entscheidung 3): a rule with start and end, and
// exceptions for single Termine. The Termine are computed here for the range on screen; nothing
// is written ahead. Every date is a calendar day ("2027-03-14") and every time a local "18:00",
// so a clock change cannot move a Termin (AC-011).

/** The rule as the database checks it (private.is_series_rule). */
export const SeriesRuleSchema: z.ZodType<SeriesRule> = z.union([
  z.strictObject({
    type: z.literal('weekly'),
    every: z.number().int().min(1).max(52),
    weekdays: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .max(7)
      .refine((days) => new Set(days).size === days.length),
  }),
  z.strictObject({ type: z.literal('monthly'), day: z.number().int().min(1).max(31) }),
  z.strictObject({
    type: z.literal('monthlyWeekday'),
    ordinal: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]),
    weekday: z.number().int().min(1).max(7),
  }),
  z.strictObject({ type: z.literal('yearly') }),
]);

/** One Termin of a series in a range. */
export interface SeriesOccurrence {
  seriesId: Id;
  /** The day the rule gives it. */
  on: ISODate;
  /** The day it stands on: `on`, or where it was moved to. */
  date: ISODate;
  slotId: Id;
  startsAt?: TimeOfDay;
  endsAt?: TimeOfDay;
  moved: boolean;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function lastDayOfMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0, 12).getDate();
}

/** Whether the rule gives a Termin on `date`, ignoring start and end. */
export function matchesRule(
  series: Pick<ActivitySeries, 'rule' | 'startsOn'>,
  date: ISODate,
): boolean {
  const { rule } = series;
  const day = parseISODate(date);
  switch (rule.type) {
    case 'weekly': {
      if (!rule.weekdays.includes(isoWeekday(date))) return false;
      const weeks = Math.round(daysBetween(startOfWeek(series.startsOn), startOfWeek(date)) / 7);
      return weeks % Math.max(1, rule.every) === 0;
    }
    case 'monthly':
      return (
        day.getDate() === Math.min(rule.day, lastDayOfMonth(day.getFullYear(), day.getMonth()))
      );
    case 'monthlyWeekday':
      return (
        isoWeekday(date) === rule.weekday &&
        monthWeekdayOptions(date).some((option) => option.ordinal === rule.ordinal)
      );
    case 'yearly': {
      const start = parseISODate(series.startsOn);
      if (day.getMonth() !== start.getMonth()) return false;
      if (day.getDate() === start.getDate()) return true;
      // AC-010: the 29th of February falls on the 28th in other years.
      return (
        start.getMonth() === 1 &&
        start.getDate() === 29 &&
        day.getDate() === 28 &&
        !isLeapYear(day.getFullYear())
      );
    }
  }
}

/** Whether `date` is a Termin of the series by its rule, start and end (before exceptions). */
export function isSeriesDay(series: ActivitySeries, date: ISODate): boolean {
  if (date < series.startsOn) return false;
  if (series.endsOn !== undefined && date > series.endsOn) return false;
  return matchesRule(series, date);
}

/**
 * The days matchesRule has to look at: once a year for a yearly series, whose history may reach back
 * many years ("Besuche", spec 0237), else every day.
 */
function* candidateDays(
  series: Pick<ActivitySeries, 'rule' | 'startsOn'>,
  first: ISODate,
  last: ISODate,
): Generator<ISODate> {
  if (series.rule.type !== 'yearly') {
    for (let date = first; date <= last; date = addDays(date, 1)) yield date;
    return;
  }
  const monthDay = series.startsOn.slice(4);
  for (let year = Number(first.slice(0, 4)); year <= Number(last.slice(0, 4)); year++) {
    // AC-010: the 29th of February falls on the 28th in other years.
    const date = `${year}${monthDay === '-02-29' && !isLeapYear(year) ? '-02-28' : monthDay}`;
    if (date >= first && date <= last) yield date;
  }
}

/**
 * The Termine of a series from…to (both inclusive), by date: the rule's days without the
 * cancelled ones, a moved one on its new day (also when its own day lies outside the range).
 * Exceptions of other series and of days the rule does not give are ignored.
 */
export function seriesOccurrences(
  series: ActivitySeries,
  exceptions: readonly ActivitySeriesException[],
  from: ISODate,
  to: ISODate,
): SeriesOccurrence[] {
  if (from > to) return [];
  const own = exceptions.filter((exception) => exception.seriesId === series.id);
  const changed = new Set(own.map((exception) => exception.on));
  const result: SeriesOccurrence[] = [];
  const first = from > series.startsOn ? from : series.startsOn;
  const last = series.endsOn !== undefined && series.endsOn < to ? series.endsOn : to;
  for (const date of candidateDays(series, first, last)) {
    if (changed.has(date) || !matchesRule(series, date)) continue;
    result.push({
      seriesId: series.id,
      on: date,
      date,
      slotId: series.slotId,
      startsAt: series.startsAt,
      endsAt: series.endsAt,
      moved: false,
    });
  }
  for (const exception of own) {
    const target = exception.movedTo;
    if (target === undefined || target < from || target > to) continue;
    if (!isSeriesDay(series, exception.on)) continue;
    result.push({
      seriesId: series.id,
      on: exception.on,
      date: target,
      slotId: exception.slotId ?? series.slotId,
      startsAt: exception.startsAt ?? series.startsAt,
      endsAt: exception.endsAt ?? series.endsAt,
      moved: true,
    });
  }
  return result.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * The first day a Termin of any series can stand on, at the latest `today`: the earliest start, or
 * the day before it that a Termin was moved to. Where the history begins (spec 0237, AC-014).
 */
export function historyStart(
  seriesList: readonly ActivitySeries[],
  exceptions: readonly ActivitySeriesException[],
  today: ISODate,
): ISODate {
  if (seriesList.length === 0) return today;
  return [
    ...seriesList.map((series) => series.startsOn),
    ...exceptions.flatMap((exception) => exception.movedTo ?? []),
  ].reduce((first, day) => (day < first ? day : first), today);
}

/** The id a Termin carries as a plan entry: series and its own day. */
export function seriesEntryId(seriesId: Id, on: ISODate): string {
  return `${seriesId}:${on}`;
}

/** Series and day of a Termin's id; undefined for the id of a stored entry (spec 0237). */
export function parseSeriesEntryId(id: Id): { seriesId: Id; on: ISODate } | undefined {
  const match = /^(.+):(\d{4}-\d{2}-\d{2})$/.exec(id);
  return match?.[1] && match[2] ? { seriesId: match[1], on: match[2] } : undefined;
}

/** A plan entry computed from a series (it has no row of its own). */
export function isSeriesEntry(entry: Pick<MealPlanEntry, 'series'>): boolean {
  return entry.series !== undefined;
}

/** What a series plans: an activity, a recipe or a restaurant (spec 0071, REQ-007). */
export function seriesTarget(
  series: Pick<ActivitySeries, 'activityId' | 'recipeId' | 'restaurantId'>,
):
  | { kind: 'activity'; activityId: Id }
  | { kind: 'recipe'; recipeId: Id }
  | { kind: 'restaurant'; restaurantId: Id } {
  if (series.recipeId) return { kind: 'recipe', recipeId: series.recipeId };
  if (series.restaurantId) return { kind: 'restaurant', restaurantId: series.restaurantId };
  return { kind: 'activity', activityId: series.activityId ?? '' };
}

/** The Notiz of the Termin `on` of a series (spec 0162, REQ-001); undefined when it has none. */
export function seriesNoteOf(
  notes: readonly SeriesNote[],
  seriesId: Id,
  on: ISODate,
): SeriesNote | undefined {
  return notes.find((note) => note.seriesId === seriesId && note.on === on);
}

/**
 * The Termine of every series from…to as activity entries of the plan, so the calendar shows them
 * like planned activities (with Zusatz, time and people), each with its own Notiz (spec 0162).
 */
export function seriesPlanEntries(
  seriesList: readonly ActivitySeries[],
  exceptions: readonly ActivitySeriesException[],
  from: ISODate,
  to: ISODate,
  notes: readonly SeriesNote[] = [],
): MealPlanEntry[] {
  const byTermin = new Map(
    notes.map((note) => [seriesEntryId(note.seriesId, note.on), note.notes]),
  );
  return seriesList.flatMap((series) =>
    seriesOccurrences(series, exceptions, from, to).map((occurrence) => {
      const id = seriesEntryId(series.id, occurrence.on);
      const text = byTermin.get(id);
      return {
        id,
        date: occurrence.date,
        slotId: occurrence.slotId,
        ...seriesTarget(series),
        note: series.note,
        ...(text === undefined ? {} : { notes: text }),
        eaterIds: series.eaterIds,
        guests: series.guests,
        // A recipe Termin cooks a portion per person (spec 0071, REQ-007).
        portions: series.recipeId ? Math.max(1, series.eaterIds.length + series.guests) : 0,
        variants: [],
        sort: 0,
        startsAt: occurrence.startsAt,
        endsAt: occurrence.endsAt,
        // Spec 0059, REQ-003: counted from the day it stands on, so a moved Termin reminds from there.
        reminder: series.reminder,
        series: { seriesId: series.id, on: occurrence.on },
      };
    }),
  );
}

/**
 * The days from…to (both inclusive) with a plan entry or a Termin of a series (spec 0084, REQ-002):
 * the dots of the year, the same days the week and the month show.
 */
export function plannedDays(
  entries: readonly MealPlanEntry[],
  seriesList: readonly ActivitySeries[],
  exceptions: readonly ActivitySeriesException[],
  from: ISODate,
  to: ISODate,
): Set<ISODate> {
  const days = new Set<ISODate>();
  for (const entry of entries)
    if (entry.date !== null && entry.date >= from && entry.date <= to) days.add(entry.date);
  for (const series of seriesList)
    for (const occurrence of seriesOccurrences(series, exceptions, from, to))
      days.add(occurrence.date);
  return days;
}

// Long enough for a yearly Termin (also the 28th after a 29th) and "alle 52 Wochen".
const SEARCH_DAYS = 800;

function nextSeriesDay(
  series: Pick<ActivitySeries, 'rule' | 'startsOn' | 'endsOn'>,
  from: ISODate,
): ISODate | undefined {
  const start = from > series.startsOn ? from : series.startsOn;
  for (let step = 0; step < SEARCH_DAYS; step++) {
    const date = addDays(start, step);
    if (series.endsOn !== undefined && date > series.endsOn) return undefined;
    if (matchesRule(series, date)) return date;
  }
  return undefined;
}

/** The first Termin of a series by its rule: where the Notiz of a new series goes (spec 0162). */
export function firstSeriesDay(
  series: Pick<ActivitySeries, 'rule' | 'startsOn' | 'endsOn'>,
): ISODate | undefined {
  return nextSeriesDay(series, series.startsOn);
}

/**
 * A new series as "Hinzufügen", "Wiederholen" and the KI-Agent write it. `notes` is not kept at the
 * series: it becomes the Notiz of its first Termin (spec 0162, REQ-001).
 */
export type SeriesDraft = Omit<ActivitySeries, 'id'> & { notes?: string };

/**
 * What "Serie bearbeiten" may change; the start stays, and the kind of the target: a restaurant only
 * becomes another restaurant (spec 0239, REQ-003).
 */
export type SeriesChanges = Partial<Omit<ActivitySeries, 'id' | 'startsOn'>>;

const TARGET_KEYS = ['activityId', 'recipeId', 'restaurantId'] as const;

/** Whether `changes` name another activity, recipe or restaurant than the series has. */
export function changesSeriesTarget(series: ActivitySeries, changes: SeriesChanges): boolean {
  return TARGET_KEYS.some((key) => changes[key] !== undefined && changes[key] !== series[key]);
}

/** Whether `changes` would turn the series into one of another kind. */
export function changesSeriesKind(series: ActivitySeries, changes: SeriesChanges): boolean {
  return TARGET_KEYS.some((key) => changes[key] !== undefined && series[key] === undefined);
}

export type SeriesEditPlan =
  /** The series has not started yet: change it as a whole. */
  | { kind: 'update'; changes: SeriesChanges }
  /** Not started yet, with another target: `next` takes its place with everything it has. */
  | {
      kind: 'replace';
      next: Omit<ActivitySeries, 'id'>;
      movedExceptionIds: Id[];
      movedNoteIds: Id[];
    }
  /**
   * End the series yesterday (later for a Termin brought forward to a past day) and start `next` (none when the new end lies before it) for the
   * Termine from today on; the exceptions and Notizen (spec 0162, AC-005) of those Termine move to
   * `next`.
   */
  | {
      kind: 'split';
      endsOld: ISODate;
      /** Days of the old series up to `endsOld` which do not stay there (spec 0239, AC-008). */
      cancelOld: ISODate[];
      next?: Omit<ActivitySeries, 'id'>;
      /** Exceptions `next` needs of its own for days up to `endsOld`. */
      nextExceptions: Omit<ActivitySeriesException, 'id' | 'seriesId'>[];
      movedExceptionIds: Id[];
      movedNoteIds: Id[];
    }
  /** No Termin from today on: nothing is left to change. */
  | { kind: 'ended' };

/**
 * From which day "Serie bearbeiten" can apply besides today (spec 0239, AC-009): the opened Termin
 * `on`, when another one still comes before it; otherwise today, which is the same.
 */
export function seriesEditStart(
  series: ActivitySeries,
  exceptions: readonly ActivitySeriesException[],
  on: ISODate,
  today: ISODate,
): ISODate {
  const cancelled = new Set(
    exceptions
      .filter((exception) => exception.seriesId === series.id && exception.movedTo === undefined)
      .map((exception) => exception.on),
  );
  let next = nextSeriesDay(series, today);
  while (next !== undefined && next < on && cancelled.has(next)) {
    next = nextSeriesDay(series, addDays(next, 1));
  }
  return next !== undefined && next < on ? on : today;
}

/**
 * "Serie bearbeiten" changes only the Termine from `today` on (AC-009), which is a later day when it
 * shall apply from a later Termin (spec 0239, `seriesEditStart`). The new series starts that day;
 * "alle N Wochen" starts in the week of its next Termin so its weeks stay, and a yearly series on
 * its next Termin so its day stays.
 */
export function planSeriesEdit(
  series: ActivitySeries,
  exceptions: readonly ActivitySeriesException[],
  changes: SeriesChanges,
  today: ISODate,
  notes: readonly SeriesNote[] = [],
): SeriesEditPlan {
  // Brought forward to a day before: it stays as it was, though its own day is still to come.
  const own = exceptions.filter((exception) => exception.seriesId === series.id);
  const stays = new Set(
    own
      .filter(
        ({ on, movedTo }) =>
          on >= today && movedTo !== undefined && movedTo < today && isSeriesDay(series, on),
      )
      .map(({ on }) => on),
  );
  if (today <= series.startsOn && stays.size === 0) {
    if (!changesSeriesTarget(series, changes)) return { kind: 'update', changes };
    const { id, ...same } = series;
    return {
      kind: 'replace',
      next: { ...same, ...changes },
      movedExceptionIds: own.map((row) => row.id),
      movedNoteIds: notes.filter((row) => row.seriesId === id).map((row) => row.id),
    };
  }
  const from = today > series.startsOn ? today : series.startsOn;
  const upcoming = nextSeriesDay(series, from);
  if (upcoming === undefined) return { kind: 'ended' };
  let startsOn = from;
  if (series.rule.type === 'yearly') startsOn = upcoming;
  else if (series.rule.type === 'weekly' && series.rule.every > 1) {
    const week = startOfWeek(upcoming);
    startsOn = week > from ? week : from;
  }
  const { id: _id, ...rest } = series;
  const next: Omit<ActivitySeries, 'id'> = { ...rest, ...changes, startsOn };
  const endsBefore = next.endsOn !== undefined && next.endsOn < startsOn;
  const endsOld = [...stays].reduce((last, on) => (on > last ? on : last), addDays(today, -1));
  const cancelOld: ISODate[] = [];
  for (let on = nextSeriesDay(series, from); on !== undefined && on <= endsOld;) {
    if (!stays.has(on)) cancelOld.push(on);
    on = nextSeriesDay(series, addDays(on, 1));
  }
  return {
    kind: 'split',
    endsOld,
    cancelOld,
    next: endsBefore ? undefined : next,
    nextExceptions: endsBefore
      ? []
      : own
          .filter(({ on }) => on >= today && on <= endsOld)
          .map(({ id: _own, seriesId: _old, ...exception }) =>
            stays.has(exception.on) ? { on: exception.on } : exception,
          ),
    movedExceptionIds: endsBefore
      ? []
      : own.filter(({ on }) => on >= today && on > endsOld).map(({ id }) => id),
    movedNoteIds: endsBefore
      ? []
      : notes
          .filter((note) => note.seriesId === series.id && note.on >= today && !stays.has(note.on))
          .map((note) => note.id),
  };
}

/** What "Serie löschen" does (spec 0239). */
export type SeriesEndPlan =
  /** Nothing past, or nothing from today on (`past`: only past ones): the series goes as a whole. */
  | { kind: 'delete'; past: boolean }
  | {
      kind: 'end';
      endsOn: ISODate;
      /** Days up to `endsOn` whose Termin is not past: they are cancelled. */
      cancel: ISODate[];
      goneExceptionIds: Id[];
      goneNoteIds: Id[];
    };

/**
 * "Serie löschen" takes the Termine from today on, by the day each one stands on; the past ones stay.
 * The series ends yesterday, or later for a Termin brought forward to a past day.
 */
export function planSeriesEnd(
  series: ActivitySeries,
  exceptions: readonly ActivitySeriesException[],
  notes: readonly SeriesNote[],
  today: ISODate,
): SeriesEndPlan {
  const own = exceptions.filter((exception) => exception.seriesId === series.id);
  const yesterday = addDays(today, -1);
  const past = new Set(
    seriesOccurrences(series, own, historyStart([series], own, today), yesterday).map(
      ({ on }) => on,
    ),
  );
  const changed = new Set(own.map((exception) => exception.on));
  const movedOn = own.filter(
    ({ on, movedTo }) => movedTo !== undefined && movedTo >= today && isSeriesDay(series, on),
  );
  let next = nextSeriesDay(series, today);
  while (next !== undefined && changed.has(next)) next = nextSeriesDay(series, addDays(next, 1));
  if (past.size === 0 || (next === undefined && movedOn.length === 0)) {
    return { kind: 'delete', past: past.size > 0 };
  }
  let endsOn = [...past].reduce((last, on) => (on > last ? on : last), yesterday);
  if (series.endsOn !== undefined && series.endsOn < endsOn) endsOn = series.endsOn;
  const cancel = new Set(movedOn.map(({ on }) => on).filter((on) => on <= endsOn));
  for (let on = nextSeriesDay(series, today); on !== undefined && on <= endsOn;) {
    if (!past.has(on)) cancel.add(on);
    on = nextSeriesDay(series, addDays(on, 1));
  }
  return {
    kind: 'end',
    endsOn,
    cancel: [...cancel].sort(),
    goneExceptionIds: own.filter(({ on }) => on > endsOn).map(({ id }) => id),
    goneNoteIds: notes
      .filter((note) => note.seriesId === series.id && note.on > endsOn)
      .map(({ id }) => id),
  };
}

/** Why a series cannot be saved, in the words of the form; undefined when it can. */
export function seriesDraftProblem(
  series: Pick<ActivitySeries, 'rule' | 'startsOn' | 'endsOn'>,
): string | undefined {
  const { rule } = series;
  if (rule.type === 'weekly') {
    if (rule.weekdays.length === 0) return 'Wähl mindestens einen Wochentag.';
    if (!Number.isInteger(rule.every) || rule.every < 1 || rule.every > 52) {
      return 'Alle 1 bis 52 Wochen.';
    }
  }
  if (rule.type === 'monthly' && (rule.day < 1 || rule.day > 31)) return 'Ein Tag von 1 bis 31.';
  if (series.endsOn !== undefined && series.endsOn < series.startsOn) {
    return '„Bis“ liegt vor dem Start.';
  }
  return undefined;
}

type MonthWeekday = Omit<MonthlyWeekdayRule, 'type'>;

/**
 * Which "n-ter Wochentag" a day is (spec 0074, AC-003): the 4.12. is the first Friday; the 25.12.
 * the fourth and the last; the 29.12. only the last (never "the fifth").
 */
export function monthWeekdayOptions(day: ISODate): MonthWeekday[] {
  const date = parseISODate(day);
  const weekday = isoWeekday(day);
  const nth = Math.ceil(date.getDate() / 7);
  const options: MonthWeekday[] = [];
  if (nth <= 4) options.push({ ordinal: nth as 1 | 2 | 3 | 4, weekday });
  if (date.getDate() + 7 > lastDayOfMonth(date.getFullYear(), date.getMonth())) {
    options.push({ ordinal: -1, weekday });
  }
  return options;
}

const ORDINAL_WORDS: Record<MonthWeekday['ordinal'], string> = {
  1: 'ersten',
  2: 'zweiten',
  3: 'dritten',
  4: 'vierten',
  [-1]: 'letzten',
};

/** "am ersten Freitag", "am letzten Dienstag". */
export function monthWeekdayLabel(option: MonthWeekday): string {
  return `am ${ORDINAL_WORDS[option.ordinal]} ${weekdayHeads(true)[option.weekday - 1] ?? ''}`;
}

/**
 * "wöchentlich Di", "alle 2 Wochen Mo, Do", "monatlich am 15.", "monatlich am ersten Freitag",
 * "jährlich am 14. März".
 */
export function seriesRuleLabel(rule: SeriesRule, startsOn: ISODate): string {
  if (rule.type === 'monthlyWeekday') return `monatlich ${monthWeekdayLabel(rule)}`;
  if (rule.type !== 'yearly') return recurrenceLabel(rule);
  const start = parseISODate(startsOn);
  return `jährlich am ${start.getDate()}. ${monthName(start.getMonth())}`;
}

/** AC-014: "Enrico + 2", "Enrico, Nadja", "2 Gäste"; "" when nobody is named. */
export function peopleLabel(
  eaterIds: readonly Id[],
  guests: number,
  membersById: Record<Id, Member | undefined>,
): string {
  const names = eaterIds.flatMap((id) => membersById[id]?.name ?? []);
  if (names.length === 0) {
    if (guests <= 0) return '';
    return guests === 1 ? '1 Gast' : `${guests} Gäste`;
  }
  return guests > 0 ? `${names.join(', ')} + ${guests}` : names.join(', ');
}

/** "Rhythmus" when planning an activity (REQ-003). */
export type RepeatKind = 'none' | 'weekly' | 'monthly' | 'yearly';

export const REPEAT_OPTIONS: readonly { value: RepeatKind; label: string }[] = [
  { value: 'none', label: 'Einmalig' },
  { value: 'weekly', label: 'Wöchentlich' },
  { value: 'monthly', label: 'Monatlich' },
  { value: 'yearly', label: 'Jährlich' },
];

/** The fields of "Rhythmus"; `until` undefined = "dauerhaft". */
export interface RepeatDraft {
  kind: RepeatKind;
  /** "alle N Wochen". */
  every: number;
  weekdays: number[];
  /** "am Tag X". */
  monthDay: number;
  /** "Monatlich" on a weekday instead of the day (spec 0074, REQ-001); undefined = "am Tag X". */
  monthWeekday?: MonthWeekday;
  until?: ISODate;
}

/** "Einmalig"; for the others the chosen day gives weekday and day of month. */
export function defaultRepeat(day: ISODate): RepeatDraft {
  return {
    kind: 'none',
    every: 1,
    weekdays: [isoWeekday(day)],
    monthDay: parseISODate(day).getDate(),
  };
}

/** The rule of the draft; undefined for "Einmalig". A yearly series takes the date of its start. */
export function repeatRule(repeat: RepeatDraft): SeriesRule | undefined {
  switch (repeat.kind) {
    case 'none':
      return undefined;
    case 'weekly':
      return {
        type: 'weekly',
        every: repeat.every,
        weekdays: [...new Set(repeat.weekdays)].sort((a, b) => a - b),
      };
    case 'monthly':
      return repeat.monthWeekday
        ? { type: 'monthlyWeekday', ...repeat.monthWeekday }
        : { type: 'monthly', day: repeat.monthDay };
    case 'yearly':
      return { type: 'yearly' };
  }
}

/**
 * Spec 0178, REQ-001 (F7-02): whether the Notiz field of a Termin holds something other than its
 * stored Notiz; undefined is the closed field.
 */
export function occurrenceNotesChanged(
  draft: string | undefined,
  stored: string | undefined,
): boolean {
  return draft !== undefined && draft.trim() !== (stored ?? '').trim();
}
