import { isSeriesDay, seriesPlanEntries } from '../activity-series';
import { matchMealSlot } from '../meal-slot-match';
import type {
  Activity,
  ActivitySeries,
  ActivitySeriesException,
  Id,
  ISODate,
  MealPlanEntry,
  TimeOfDay,
} from '../types';
import { workoutPerson, workoutTitle } from '../workout-labels';
import type { SportType } from '../sport-catalog';
import { SPORT_TYPES } from '../sport-types';
import { normalizeText } from '../text';
import { sortWorkouts, type Workout } from '../workouts';
import { workoutPhase, workoutPhaseLabel } from './phase';
import type { SportPersonFilter } from './progress';

// Spec 0136 "Sport: Kalender und Aktivitäten": a training at a calendar entry, sport in the
// calendar, „Alle · Nur ich“ and the week. Pure; the app reads the cache and calls these.

/** The three link fields of a training's document (REQ-001). */
export interface WorkoutLinkFields {
  planEntryId: Id | null;
  seriesId: Id | null;
  occurrenceDate: ISODate | null;
}

export const NO_LINK: WorkoutLinkFields = {
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
};

/** What a training at `entry` stores: a Termin by its series and own day, an entry by its id. */
export function entryLinkFields(entry: Pick<MealPlanEntry, 'id' | 'series'>): WorkoutLinkFields {
  return entry.series
    ? { planEntryId: null, seriesId: entry.series.seriesId, occurrenceDate: entry.series.on }
    : { planEntryId: entry.id, seriesId: null, occurrenceDate: null };
}

export function hasLink(workout: WorkoutLinkFields): boolean {
  return workout.planEntryId !== null || workout.seriesId !== null;
}

/** Whether the Termin (series, day) still exists: its rule gives the day and it is not cancelled. */
function occurrenceExists(
  seriesId: Id,
  on: ISODate,
  seriesById: ReadonlyMap<Id, ActivitySeries>,
  exceptions: readonly ActivitySeriesException[],
): boolean {
  const series = seriesById.get(seriesId);
  if (!series || !isSeriesDay(series, on)) return false;
  return !exceptions.some(
    (exception) =>
      exception.seriesId === seriesId && exception.on === on && exception.movedTo === undefined,
  );
}

/**
 * Spec 0229, REQ-002 (Entscheidung 5): a done training keeps its day when its Termin moves away; it
 * keeps the link too, so moving back fits again, but a Termin on another day does not show it.
 */
function onItsDay(workout: Pick<Workout, 'status' | 'date'>, entry: MealPlanEntry): boolean {
  return workout.status === 'planned' || workout.date === entry.date;
}

export interface SeriesContext {
  series: readonly ActivitySeries[];
  exceptions: readonly ActivitySeriesException[];
}

/**
 * REQ-001: every training at an entry or Termin, newest first. Entscheidung 9: a training whose
 * Termin no longer exists (it became a single entry, or the series was changed from that day on)
 * belongs to the entry or Termin of the same activity on that day, without writing anything.
 */
export function workoutsAtEntry<T extends Workout>(
  entry: MealPlanEntry,
  workouts: readonly T[],
  context: SeriesContext,
): T[] {
  const seriesById = new Map(context.series.map((series) => [series.id, series]));
  const found = workouts.filter((workout) => {
    if (!onItsDay(workout, entry)) return false;
    if (entry.series) {
      if (
        workout.seriesId === entry.series.seriesId &&
        workout.occurrenceDate === entry.series.on
      ) {
        return true;
      }
    } else if (workout.planEntryId === entry.id) {
      return true;
    }
    // A Termin that is gone: the same activity on its day takes it.
    if (workout.seriesId === null || workout.occurrenceDate === null) return false;
    if (entry.kind !== 'activity' || entry.date !== workout.occurrenceDate) return false;
    const origin = seriesById.get(workout.seriesId);
    if (!origin || origin.activityId !== entry.activityId) return false;
    return !occurrenceExists(
      workout.seriesId,
      workout.occurrenceDate,
      seriesById,
      context.exceptions,
    );
  });
  return sortWorkouts(found);
}

/**
 * AC-026: the entry or Termin a training hangs at, as the calendar shows it (a moved Termin on its
 * new day); for a Termin that is gone the entry of its activity on that day (Entscheidung 9).
 */
export function linkedEntry(
  workout: WorkoutLinkFields & Pick<Workout, 'status' | 'date'>,
  context: SeriesContext & { entries: readonly MealPlanEntry[] },
): MealPlanEntry | undefined {
  const entry = entryOfLink(workout, context);
  return entry && onItsDay(workout, entry) ? entry : undefined;
}

function entryOfLink(
  workout: WorkoutLinkFields,
  context: SeriesContext & { entries: readonly MealPlanEntry[] },
): MealPlanEntry | undefined {
  if (workout.planEntryId !== null) {
    return context.entries.find((entry) => entry.id === workout.planEntryId);
  }
  const { seriesId, occurrenceDate: on } = workout;
  if (seriesId === null || on === null) return undefined;
  const origin = context.series.find((series) => series.id === seriesId);
  if (!origin) return undefined;
  const moved = context.exceptions.find(
    (exception) => exception.seriesId === seriesId && exception.on === on,
  )?.movedTo;
  const day = moved ?? on;
  const termin = seriesPlanEntries([origin], context.exceptions, day, day).find(
    (entry) => entry.series?.on === on,
  );
  if (termin) return termin;
  const sameDay = [
    ...context.entries.filter((entry) => entry.date === on),
    ...seriesPlanEntries(context.series, context.exceptions, on, on),
  ];
  return sameDay.find(
    (entry) => entry.kind === 'activity' && entry.activityId === origin.activityId,
  );
}

/** AC-016: „Nadja · Beine · läuft“, a training in the window of its entry. */
export function trainingAtEntryLabel(
  workout: Workout,
  namesById: Record<string, string>,
  sportTypes: readonly SportType[],
  /** Spec 0155, REQ-001: today's without a tick is „heute“, a missed plan „nicht gemacht“. */
  today: ISODate,
  /** Spec 0143, AC-033: gone through together with another training („· gemeinsam“). */
  together = false,
): string {
  const label = `${workoutPerson(workout, namesById)} · ${atEntryState(workout, sportTypes, today)}`;
  return together ? `${label} · gemeinsam` : label;
}

/** „Push · heute“: the title and state of a training at its entry. */
export function atEntryState(
  workout: Workout,
  sportTypes: readonly SportType[],
  today: ISODate,
): string {
  const phase = workoutPhase(workout, today);
  // Spec 0170, REQ-013 (SP-22): ticked today it may still go on, so „heute“.
  const state =
    phase === 'done' ? (workout.date === today ? 'heute' : 'fertig') : workoutPhaseLabel(phase);
  return `${workoutTitle(workout, sportTypes)} · ${state}`;
}

/** REQ-009: the trainings at entries and Termine of an activity, newest first. */
export function workoutsAtActivity<T extends Workout>(
  activityId: Id,
  workouts: readonly T[],
  context: { entries: readonly MealPlanEntry[]; series: readonly ActivitySeries[] },
): T[] {
  const entries = new Set(
    context.entries.filter((entry) => entry.activityId === activityId).map((entry) => entry.id),
  );
  const series = new Set(
    context.series.filter((item) => item.activityId === activityId).map((item) => item.id),
  );
  return sortWorkouts(
    workouts.filter(
      (workout) =>
        (workout.planEntryId !== null && entries.has(workout.planEntryId)) ||
        (workout.seriesId !== null && series.has(workout.seriesId)),
    ),
  );
}

/** Spec 0130, Entscheidung 3: an activity with at least one Sportart is sport. */
export function isSportActivity(activity: Pick<Activity, 'sportKeys'> | undefined): boolean {
  return (activity?.sportKeys?.length ?? 0) > 0;
}

/** REQ-004, Entscheidung 4: an entry of an activity with a Sportart. */
export function isSportEntry(
  entry: Pick<MealPlanEntry, 'kind' | 'activityId'>,
  activitiesById: Readonly<Record<Id, Activity | undefined>>,
): boolean {
  return (
    entry.kind === 'activity' &&
    entry.activityId !== undefined &&
    isSportActivity(activitiesById[entry.activityId])
  );
}

/**
 * REQ-007: start today, enter afterwards, nothing without a day; spec 0140, Entscheidung 11: plan
 * ahead (replaces Entscheidung 10 of spec 0136, „nothing ahead“).
 */
export function entryTrainingAction(
  date: ISODate | null,
  today: ISODate,
): 'start' | 'log' | 'plan' | 'none' {
  if (date === null) return 'none';
  if (date > today) return 'plan';
  return date === today ? 'start' : 'log';
}

/** Spec 0160, REQ-004 (Enrico): what every list of Sportarten starts with, in this order. */
const SPORT_KEY_FIRST: readonly string[] = ['strength', 'running', 'functional', 'bouldering'];

/** The keys in the fixed order (`SPORT_KEY_FIRST`, then the catalogue's); unknown keys stay last. */
export function orderSportKeys(keys: readonly string[]): string[] {
  const rank = (key: string) => {
    const first = SPORT_KEY_FIRST.indexOf(key);
    if (first >= 0) return first;
    const index = SPORT_TYPES.findIndex((sport) => sport.key === key);
    return SPORT_KEY_FIRST.length + (index < 0 ? SPORT_TYPES.length : index);
  };
  return [...new Set(keys)].sort((a, b) => rank(a) - rank(b));
}

/** AC-025: the Sportarten of the activity first, then the others in the fixed order, each once. */
export function startSportKeys(
  activityKeys: readonly string[],
  allKeys: readonly string[],
): string[] {
  return [...new Set([...activityKeys, ...orderSportKeys(allKeys)])];
}

/** REQ-010: the trainings of the person chosen in Sport's filter (spec 0137), all with „Alle“. */
export function filterWorkoutsByPerson<T extends Pick<Workout, 'memberId'>>(
  workouts: readonly T[],
  filter: SportPersonFilter,
): T[] {
  return filter === 'all'
    ? [...workouts]
    : workouts.filter((workout) => workout.memberId === filter);
}

/** AC-026: the sport entries and Termine of the training's day. */
export function linkCandidates(
  workout: Pick<Workout, 'date'>,
  dayEntries: readonly MealPlanEntry[],
  activitiesById: Readonly<Record<Id, Activity | undefined>>,
): MealPlanEntry[] {
  return dayEntries.filter(
    (entry) => entry.date === workout.date && isSportEntry(entry, activitiesById),
  );
}

/**
 * AC-027, spec 0160 REQ-001: every activity of the household for „Neuer Termin“: sport with this
 * Sportart first, other sport next, the rest last, each by name; `query` filters by name.
 */
export function activityChoices(
  activities: readonly Activity[],
  sportKey: string,
  query = '',
): Activity[] {
  const needle = query.trim().toLocaleLowerCase('de');
  const named = activities.filter((activity) =>
    activity.name.toLocaleLowerCase('de').includes(needle),
  );
  const byName = (a: Activity, b: Activity) => a.name.localeCompare(b.name, 'de');
  const rank = (activity: Activity) =>
    activity.sportKeys?.includes(sportKey) ? 0 : isSportActivity(activity) ? 1 : 2;
  return [...named].sort((a, b) => rank(a) - rank(b) || byName(a, b));
}

/**
 * Spec 0160, Entscheidung 2: a training at an activity without a Sportart gives it the training's
 * one, so it counts as sport from then on. undefined = leave the activity as it is.
 */
export function sportKeysForTraining(
  activity: Activity | undefined,
  sportKey: string,
): string[] | undefined {
  if (!activity || sportKey === '' || isSportActivity(activity)) return undefined;
  return [sportKey];
}

/**
 * Entscheidung 14: the Tageszeit of a new entry from the start time („09:30“) through the usual
 * names of the household's Tageszeiten; without a match the last one.
 */
export function slotForStartTime<T extends { name: string }>(
  slots: readonly T[],
  time: string,
): T | undefined {
  const hour = Number(time.slice(0, 2));
  const name = hour < 11 ? 'vormittag' : hour < 14 ? 'mittag' : hour < 17 ? 'nachmittag' : 'abend';
  return matchMealSlot(slots, name) ?? slots[slots.length - 1];
}

/**
 * Entscheidung 14: the Uhrzeit of a new entry is the start of the training in the household's time
 * zone, down to five minutes (entries take only five-minute steps); none without a start. Spec
 * 0148: the start is its first ticked set (`firstDoneAt`).
 */
export function startTimeOfDay(startedAt: string | null, timeZone: string): TimeOfDay | undefined {
  if (startedAt === null) return undefined;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(startedAt));
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '00';
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? '0');
  return `${hour}:${String(minute - (minute % 5)).padStart(2, '0')}`;
}

// --- One calendar (spec 0158) ------------------------------------------------------------------

/**
 * Spec 0158, Entscheidung 12: the trainings of every entry or Termin of a shown period, grouped by
 * their link once; the same result as `workoutsAtEntry` for each entry.
 */
export function trainingIndex<T extends Workout>(
  workouts: readonly T[],
  context: SeriesContext,
): (entry: MealPlanEntry) => T[] {
  const seriesById = new Map(context.series.map((series) => [series.id, series]));
  const byKey = new Map<string, T[]>();
  // A training whose Termin is gone belongs to the same activity on that day (0136, Entscheidung 9).
  const orphans: T[] = [];
  const add = (key: string, workout: T) => {
    const list = byKey.get(key);
    if (list) list.push(workout);
    else byKey.set(key, [workout]);
  };
  for (const workout of workouts) {
    if (workout.planEntryId !== null) add(`e:${workout.planEntryId}`, workout);
    else if (workout.seriesId !== null && workout.occurrenceDate !== null) {
      add(`s:${workout.seriesId}|${workout.occurrenceDate}`, workout);
      if (
        !occurrenceExists(workout.seriesId, workout.occurrenceDate, seriesById, context.exceptions)
      ) {
        orphans.push(workout);
      }
    }
  }
  return (entry) => {
    const direct = (
      byKey.get(entry.series ? `s:${entry.series.seriesId}|${entry.series.on}` : `e:${entry.id}`) ??
      []
    ).filter((workout) => onItsDay(workout, entry));
    const adopted =
      entry.kind === 'activity'
        ? orphans.filter(
            (workout) =>
              workout.occurrenceDate === entry.date &&
              onItsDay(workout, entry) &&
              seriesById.get(workout.seriesId ?? '')?.activityId === entry.activityId &&
              !direct.includes(workout),
          )
        : [];
    return direct.length === 0 && adopted.length === 0 ? [] : sortWorkouts([...direct, ...adopted]);
  };
}

/** REQ-003: „Enrico · Push“, a group „Enrico + Nadja · Push“ (one row per group, spec 0155). */
export function calendarTrainingLine(
  row: { lead: Workout; members: readonly Workout[]; hidden?: readonly Id[] },
  namesById: Readonly<Record<string, string>>,
  sportTypes: readonly SportType[] = [],
): string {
  const people = row.members.map((workout) => workoutPerson(workout, { ...namesById })).join(' + ');
  return `${people} · ${workoutTitle(row.lead, sportTypes)}`;
}

/** REQ-005: „Neuer Termin“ among the Termine of the day. */
export const NEW_ENTRY = 'new';

/** Spec 0229, REQ-006: „Ohne Termin“ in its place without network. */
export const NO_ENTRY = 'none';

/** Spec 0229, REQ-006: offline a training starts without a Termin (replaces spec 0158, REQ-007). */
export const OFFLINE_NO_ENTRY = 'Offline – den Termin wählst du später auf der Trainingsseite.';

/**
 * REQ-005, Entscheidung 7: the Termin chosen at first: the asked one, that of the series, the only
 * one with the Sportart (spec 0170: by its activity or its name), the only one of the day for a
 * training without a Sportart yet; else with one Termin or none „Neuer Termin“, offline „Ohne
 * Termin“ (spec 0229, REQ-006).
 */
export function entryChoiceDefault(input: {
  candidates: readonly MealPlanEntry[];
  preset?: WorkoutLinkFields;
  seriesId: Id | null;
  sportKey?: string;
  activitiesById: Readonly<Record<Id, Activity | undefined>>;
  online: boolean;
}): string | undefined {
  const { candidates, preset, seriesId, sportKey } = input;
  const asked = preset
    ? candidates.find((entry) => {
        const link = entryLinkFields(entry);
        return (
          link.planEntryId === preset.planEntryId &&
          link.seriesId === preset.seriesId &&
          link.occurrenceDate === preset.occurrenceDate
        );
      })
    : undefined;
  if (asked) return asked.id;
  const ofSeries = candidates.find(
    (entry) => seriesId !== null && entry.series?.seriesId === seriesId,
  );
  if (ofSeries) return ofSeries.id;
  // Spec 0170, REQ-004 (SP-05): a Termin is chosen by itself only when it is of the training's
  // Sportart, never another sport's or one that names none („Eislaufen“ for a Krafttraining).
  const fitting = candidates.filter(
    (entry) => sportKey !== undefined && fitsSport(entry, sportKey, input.activitiesById),
  );
  if (fitting.length === 1) return fitting[0]?.id;
  const only = candidates.length === 1 ? candidates[0] : undefined;
  if (only && sportKey === undefined) return only.id;
  // Spec 0200, REQ-012 (SA11-05): with a Sportart and no fitting Termin, also among several of other
  // sports, a new one (replaces spec 0170, Entscheidung 15); several fitting ones stay a choice.
  if (candidates.length <= 1 || (sportKey !== undefined && fitting.length === 0)) {
    return input.online ? NEW_ENTRY : NO_ENTRY;
  }
  return undefined;
}

/**
 * Spec 0155, Entscheidung 7: word starts that name a Sportart, beyond its own name. „McFit“, „Gym“
 * and „Fitness“ stand for Krafttraining.
 */
const SPORT_WORDS: Readonly<Record<string, readonly string[]>> = {
  strength: ['kraft', 'gym', 'fitness', 'mcfit', 'hantel'],
  cardio: ['kardio', 'cardio', 'crosstrainer', 'ergometer'],
  functional: ['functional', 'crossfit', 'hiit'],
  mat: ['matte', 'core', 'pilates'],
  mobility: ['mobility', 'dehnen', 'stretching', 'gymnastik'],
  running: ['lauf', 'jogg', 'running'],
  cycling: ['radfahr', 'fahrrad', 'radtour', 'rennrad', 'bike', 'mtb'],
  swimming: ['schwimm', 'swim'],
  hiking: ['wander'],
  walking: ['spazier'],
  bouldering: ['boulder'],
  climbing: ['kletter'],
  tennis: ['tennis'],
  table_tennis: ['tischtennis'],
  badminton: ['badminton'],
  yoga: ['yoga'],
  class: ['kurs'],
};

/**
 * Spec 0155, AC-018: the Sportarten a Termin's name points to, in the order they appear: a word
 * starting with a sport word above or with the name of one of the household's Sportarten (word
 * starts only, so „Tischtennis“ is not „Tennis“; the longest stem wins). None for „Kino“.
 */
export function sportKeysFromText(text: string, sportTypes: readonly SportType[] = []): string[] {
  const words = normalizeText(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0);
  const stems: [string, string][] = [
    ...Object.entries(SPORT_WORDS).flatMap(([key, list]) =>
      list.map((stem): [string, string] => [key, stem]),
    ),
    ...[...SPORT_TYPES, ...sportTypes].flatMap((sport): [string, string][] => {
      const first = normalizeText(sport.name).split(/[^a-z0-9]+/)[0] ?? '';
      return first.length >= 4 ? [[sport.key, first.replace(/(en|n)$/, '')]] : [];
    }),
  ];
  const keys: string[] = [];
  for (const word of words) {
    // The longest stem wins: „Gymnastik“ is not „Gym“.
    let best: [string, string] | undefined;
    for (const candidate of stems) {
      if (word.startsWith(candidate[1]) && candidate[1].length > (best?.[1].length ?? 0)) {
        best = candidate;
      }
    }
    if (best && !keys.includes(best[0])) keys.push(best[0]);
  }
  return keys;
}

/**
 * Spec 0170, REQ-004 (SP-05): the Termin is of the training's Sportart: by its activity's
 * Sportarten, else by its name („Bouldern“, spec 0155, AC-018). A Termin that says nothing about
 * its Sportart („Eislaufen“ without one) does not fit by itself either.
 */
function fitsSport(
  entry: MealPlanEntry,
  sportKey: string | undefined,
  activitiesById: Readonly<Record<Id, Activity | undefined>>,
): boolean {
  if (sportKey === undefined) return true;
  const activity = entry.activityId === undefined ? undefined : activitiesById[entry.activityId];
  if (!activity) return false;
  const own = activity.sportKeys ?? [];
  return (own.length > 0 ? own : sportKeysFromText(activity.name)).includes(sportKey);
}

/**
 * Spec 0170, REQ-004 (SP-05): the activity „Neuer Termin“ starts with: the first by name with the
 * training's Sportart; undefined = „Neue Aktivität“ (named as the Sportart), never another sport.
 */
export function defaultEntryActivity(
  activities: readonly Activity[],
  sportKey: string,
  /** The Sportart's name: an activity of that name is taken rather than made a second time. */
  sportName?: string,
): Id | undefined {
  const fitting = activityChoices(activities, sportKey).find((activity) =>
    activity.sportKeys?.includes(sportKey),
  );
  const key = sportName === undefined ? undefined : normalizeText(sportName);
  return (fitting ?? activities.find((activity) => normalizeText(activity.name) === key))?.id;
}

/**
 * REQ-005: why the button is off; undefined when the chosen Termin can be used: a new one only with
 * network, none only without (spec 0229, REQ-006).
 */
export function entryChoiceProblem(
  chosen: string | undefined,
  online: boolean,
): string | undefined {
  return chosen === undefined || chosen === (online ? NO_ENTRY : NEW_ENTRY)
    ? 'Wähl einen Termin'
    : undefined;
}

/**
 * Spec 0201, REQ-006 (SA11-04, SH11-13): the Termin was there for the trainings that go only, so
 * moving or deleting them takes it along: a single activity entry (no series) at which no other
 * training hangs, with at most their people „dabei“ (spec 0229, Entscheidung 7: of a shared plan
 * several), no guests and nothing of its own (no Notiz, Zusatz, Erinnerung, Sterne or Kommentare). A
 * Termin someone made by hand with more on it always stays (Entscheidung 4).
 */
export function terminOnlyFor(
  entry: MealPlanEntry,
  going: readonly Pick<Workout, 'id' | 'memberId'>[],
  atEntry: readonly Pick<Workout, 'id'>[],
): boolean {
  if (entry.kind !== 'activity' || entry.series !== undefined) return false;
  if (atEntry.some((other) => !going.some((workout) => workout.id === other.id))) return false;
  if (entry.eaterIds.some((id) => !going.some((workout) => workout.memberId === id))) return false;
  if (entry.guests > 0) return false;
  const own = (record: Readonly<Record<string, unknown>> | undefined) =>
    Object.keys(record ?? {}).length > 0;
  return (
    !entry.notes?.trim() &&
    !entry.note?.trim() &&
    entry.reminder === undefined &&
    !own(entry.ratings) &&
    !own(entry.comments)
  );
}

/** REQ-009 „Termin ändern“: the training on another day at another entry or Termin. */
export function moveWorkoutTo<T extends Workout>(
  workout: T,
  date: ISODate,
  link: WorkoutLinkFields,
): T {
  return { ...workout, date, ...link };
}
