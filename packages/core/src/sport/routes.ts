// Bouldern und Klettern (spec 0144) as pure logic: which trainings have Routen, grades and their
// order, the changes of the Trainingsmodus and of „Route bearbeiten“, the summary of „Fertig“ and
// of a row, the Bestwerte and „Fortschritt“. Every change returns the whole new document, which the
// app saves through the offline queue (ADR-0024).
import { addDays } from '../dates';
import type { SportType } from '../sport-catalog';
import { sportType } from '../sport-types';
import type { Id, ISODate } from '../types';
import type { Workout } from '../workouts';
import {
  GRADE_PATTERN,
  ROUTE_ATTEMPTS_MAX,
  NOT_IN_LINE,
  ROUTE_COLORS,
  ROUTE_NOTE_MAX,
  ROUTE_RESULTS,
  ROUTES_MAX,
  type RouteResult,
  type WorkoutRoute,
} from './route-schema';
import { isEarlier } from './training';

// --- Which trainings have Routen ----------------------------------------------------------------

/** The Sportarten of the Startkatalog with the Erfassungsform „Routen“ (Entscheidung 2). */
const ROUTE_SPORT_KEYS: ReadonlySet<string> = new Set(['bouldering', 'climbing']);

/** The household's Erfassungsform decides, the Startkatalog before it is loaded. */
export function isRouteSport(sportKey: string, sportTypes: readonly SportType[]): boolean {
  const own = sportTypes.find((sport) => sport.key === sportKey);
  return own ? own.logForm === 'routes' : ROUTE_SPORT_KEYS.has(sportKey);
}

/** A training shows its Routen when its Sportart has them, or when it carries some. */
export function usesRoutes(workout: Workout, sportTypes: readonly SportType[]): boolean {
  return (workout.routes?.length ?? 0) > 0 || isRouteSport(workout.sportKey, sportTypes);
}

// --- Grades (REQ-002, Entscheidung 3) -----------------------------------------------------------

/** Fontainebleau, as the chips of Bouldern offer it. */
export const FB_GRADES = [
  '3',
  '4',
  '4+',
  '5',
  '5+',
  '6A',
  '6A+',
  '6B',
  '6B+',
  '6C',
  '6C+',
  '7A',
  '7A+',
  '7B',
  '7B+',
  '7C',
  '7C+',
  '8A',
  '8A+',
  '8B',
  '8B+',
  '8C',
  '8C+',
] as const;

/** UIAA with its French counterpart, for comparing both when climbing. */
const UIAA_FRENCH: Record<string, string> = {
  '3-': '2c',
  '3': '3a',
  '3+': '3b',
  '4-': '3c',
  '4': '4a',
  '4+': '4b',
  '5-': '4c',
  '5': '5a',
  '5+': '5b',
  '6-': '5c',
  '6': '6a',
  '6+': '6a+',
  '7-': '6b',
  '7': '6c',
  '7+': '6c+',
  '8-': '7a',
  '8': '7a+',
  '8+': '7b+',
  '9-': '7c',
  '9': '7c+',
  '9+': '8a+',
  '10-': '8b',
  '10': '8b+',
  '10+': '8c',
  '11-': '8c+',
  '11': '9a',
  '11+': '9a+',
  '12-': '9b',
  '12': '9b+',
  '12+': '9c',
};

/** UIAA, as the chips of Klettern offer it. */
export const UIAA_GRADES = [
  '3',
  '4-',
  '4',
  '4+',
  '5-',
  '5',
  '5+',
  '6-',
  '6',
  '6+',
  '7-',
  '7',
  '7+',
  '8-',
  '8',
  '8+',
  '9-',
  '9',
  '9+',
  '10-',
  '10',
  '10+',
  '11-',
  '11',
  '11+',
] as const;

const isBouldering = (sportKey: string) => sportKey === 'bouldering';

/** AC-006: as the Sportart writes it („6A+“ when bouldering, „6a+“ when climbing); else undefined. */
export function normalizeGrade(text: string, sportKey: string): string | undefined {
  const grade = text.trim();
  if (!GRADE_PATTERN.test(grade)) return undefined;
  return isBouldering(sportKey) ? grade.toUpperCase() : grade.toLowerCase();
}

/** Fb or French: the digit, the letter in thirds, „+“ as a sixth. */
function letterValue(digit: number, letter: string, plus: boolean): number {
  return digit + (letter.toLowerCase().charCodeAt(0) - 97) / 3 + (plus ? 1 / 6 : 0);
}

/**
 * AC-007: one number for comparing grades of a Sportart. Grades with a letter are Fb or French;
 * without one, they are Fb when bouldering („5+“) and UIAA otherwise, compared via the French table.
 */
export function gradeValue(grade: string, sportKey: string): number | undefined {
  const match = GRADE_PATTERN.exec(grade.trim());
  if (!match) return undefined;
  const digit = Number(match[1]);
  const rest = match[2] ?? '';
  if (/^[a-c]/i.test(rest)) return letterValue(digit, rest[0]!, rest.endsWith('+'));
  if (isBouldering(sportKey)) return digit + (rest === '+' ? 0.5 : rest === '-' ? -0.5 : 0);
  const french = UIAA_FRENCH[`${digit}${rest}`];
  return french === undefined ? undefined : gradeValue(french, 'climbing');
}

const CHIPS_BELOW = 3;
const CHIPS = 10;

/**
 * Entscheidung 8: the grade chips of „Nächste Route“, three below to six above `around` on the
 * scale of the Sportart (the nearest grade for one of another scale), at the ends shifted.
 */
export function gradeChoices(sportKey: string, around: string | undefined): string[] {
  const scale: readonly string[] = isBouldering(sportKey) ? FB_GRADES : UIAA_GRADES;
  const fallback = isBouldering(sportKey) ? '6A' : '6';
  const target = gradeValue(around ?? fallback, sportKey) ?? gradeValue(fallback, sportKey)!;
  let centre = 0;
  scale.forEach((grade, index) => {
    const distance = Math.abs((gradeValue(grade, sportKey) ?? 0) - target);
    const best = Math.abs((gradeValue(scale[centre]!, sportKey) ?? 0) - target);
    if (distance < best - 1e-9) centre = index;
  });
  const start = Math.min(Math.max(0, centre - CHIPS_BELOW), Math.max(0, scale.length - CHIPS));
  return scale.slice(start, start + CHIPS);
}

// --- Names and labels ----------------------------------------------------------------------------

export function routeColorLabel(key: string | undefined): string | undefined {
  return ROUTE_COLORS.find((color) => color.key === key)?.label;
}

/** The label of a known result; undefined for none or one of a newer version (open). */
export function routeResultLabel(key: string | undefined): string | undefined {
  return ROUTE_RESULTS.find((result) => result.key === key)?.label;
}

/** AC-008: „6B+ · Schwarz · Die Kante“, „Blau“, else „Route 3“ by its place (from 0). */
export function routeTitle(route: WorkoutRoute, index: number): string {
  const parts = [route.grade, routeColorLabel(route.color), route.name].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : `Route ${index + 1}`;
}

const attemptsText = (count: number) => `${count} ${count === 1 ? 'Versuch' : 'Versuche'}`;

/** „Flash“, „Top · 3 Versuche“, „Top“ (unknown attempts), „2 Versuche“ (open). */
export function routeStatusText(route: WorkoutRoute): string {
  if (route.result === 'flash') return 'Flash';
  const label = routeResultLabel(route.result);
  if (label) return route.attempts > 0 ? `${label} · ${attemptsText(route.attempts)}` : label;
  return route.result ? `offen · ${attemptsText(route.attempts)}` : attemptsText(route.attempts);
}

/** A route is topped: „Top“ or „Flash“. */
export const isTopped = (route: WorkoutRoute) => route.result === 'top' || route.result === 'flash';

// --- Changes (REQ-003) ---------------------------------------------------------------------------

/** What „Route bearbeiten“ and the chips set; absent values are none. */
export interface RouteValues {
  grade?: string;
  color?: string;
  name?: string;
  attempts: number;
  result?: string;
}

const VALUE_KEYS = ['grade', 'color', 'name', 'attempts', 'result'] as const;

function mapRoute(
  workout: Workout,
  routeId: string,
  change: (route: WorkoutRoute) => WorkoutRoute,
): Workout {
  const routes = workout.routes;
  const index = routes?.findIndex((route) => route.id === routeId) ?? -1;
  const current = routes?.[index];
  if (!routes || !current) return workout;
  const next = [...routes];
  next[index] = change(current);
  return { ...workout, routes: next };
}

const clampAttempts = (count: number) =>
  Math.min(ROUTE_ATTEMPTS_MAX, Math.max(0, Math.round(count)));

/**
 * AC-009, AC-012: a new open route at the end (spec 0161: shown last, as the Verlauf); at most 100. A list this version
 * cannot read (absent) is left alone, so it is not overwritten.
 */
export function addRoute(workout: Workout, values: Partial<RouteValues>, id: string): Workout {
  if (!workout.routes || workout.routes.length >= ROUTES_MAX) return workout;
  const route: WorkoutRoute = {
    id,
    ...defined(values),
    attempts: clampAttempts(values.attempts ?? 0),
  };
  return { ...workout, routes: [...workout.routes, route] };
}

function defined(values: Partial<RouteValues>): Partial<RouteValues> {
  const out: Partial<RouteValues> = {};
  for (const key of VALUE_KEYS) {
    const value = values[key];
    if (value !== undefined && value !== '') Object.assign(out, { [key]: value });
  }
  return out;
}

/**
 * Spec 0161, AC-006 – AC-008: one attempt more or less, 0 to 999; more than one makes a Flash a
 * Top. At a limit the training stays as it is.
 */
export function stepRouteAttempts(workout: Workout, routeId: string, delta: 1 | -1): Workout {
  const route = workout.routes?.find((each) => each.id === routeId);
  if (!route || clampAttempts(route.attempts + delta) === route.attempts) return workout;
  return mapRoute(workout, routeId, (current) => {
    const attempts = clampAttempts(current.attempts + delta);
    return {
      ...current,
      attempts,
      ...(current.result === 'flash' && attempts > 1 ? { result: 'top' } : {}),
    };
  });
}

/**
 * Spec 0161, AC-009, AC-010 (Entscheidung 3): „Top“ as a switch. It counts no attempt: a route
 * with more than one is a Top, with 0 or 1 a Flash with one; a topped route is open again.
 */
export function toggleRouteTop(workout: Workout, routeId: string): Workout {
  return mapRoute(workout, routeId, (route) => {
    if (isTopped(route)) {
      const { result: _result, ...open } = route;
      return open;
    }
    return route.attempts > 1
      ? { ...route, result: 'top' }
      : { ...route, attempts: 1, result: 'flash' };
  });
}

/**
 * Spec 0161, AC-011 – AC-013: the one-line Notiz of a route, trimmed; blank is none. Undefined
 * when the text is refused (over 120 characters, a line break or an invisible character).
 */
export function setRouteNote(workout: Workout, routeId: string, text: string): Workout | undefined {
  const route = workout.routes?.find((each) => each.id === routeId);
  if (!route) return workout;
  const note = text.trim();
  if (note === '') {
    if (route.note === undefined) return workout;
    return mapRoute(workout, routeId, ({ note: _note, ...rest }) => rest);
  }
  if ([...note].length > ROUTE_NOTE_MAX || NOT_IN_LINE.test(note)) return undefined;
  if (route.note === note) return workout;
  return mapRoute(workout, routeId, (current) => ({ ...current, note }));
}

/** Spec 0161, AC-003, AC-004: the route at `toIndex` (0-based); outside the list nothing moves. */
export function moveRoute(workout: Workout, routeId: string, toIndex: number): Workout {
  const routes = workout.routes;
  const from = routes?.findIndex((route) => route.id === routeId) ?? -1;
  if (!routes || from < 0 || toIndex < 0 || toIndex >= routes.length || toIndex === from) {
    return workout;
  }
  const next = routes.filter((route) => route.id !== routeId);
  next.splice(toIndex, 0, routes[from]!);
  return { ...workout, routes: next };
}

/** AC-011: new values; keeps the id and fields of newer versions. */
export function updateRoute(workout: Workout, routeId: string, values: RouteValues): Workout {
  return mapRoute(workout, routeId, (route) => {
    const kept: Record<string, unknown> = { ...route };
    for (const key of VALUE_KEYS) delete kept[key];
    return {
      ...(kept as WorkoutRoute),
      ...defined(values),
      attempts: clampAttempts(values.attempts),
    } as WorkoutRoute;
  });
}

/** AC-011 (Entscheidung 5): „Flash“ is one attempt; no result is open. */
export function withRouteResult(values: RouteValues, result: RouteResult | undefined): RouteValues {
  const { result: _before, ...rest } = values;
  if (result === undefined) return rest;
  return { ...rest, result, ...(result === 'flash' ? { attempts: 1 } : {}) };
}

/** AC-011: more than one attempt makes a Flash a Top. */
export function withRouteAttempts(values: RouteValues, attempts: number): RouteValues {
  const count = clampAttempts(attempts);
  return {
    ...values,
    attempts: count,
    ...(values.result === 'flash' && count > 1 ? { result: 'top' } : {}),
  };
}

export interface RemovedRoute {
  route: WorkoutRoute;
  index: number;
}

/** AC-013: without the route, and what „Rückgängig“ needs. */
export function removeRoute(
  workout: Workout,
  routeId: string,
): { workout: Workout; removed?: RemovedRoute } {
  const index = workout.routes?.findIndex((route) => route.id === routeId) ?? -1;
  const route = workout.routes?.[index];
  if (!workout.routes || !route) return { workout };
  return {
    workout: { ...workout, routes: workout.routes.filter((item) => item.id !== routeId) },
    removed: { route, index },
  };
}

/** „Rückgängig“: back in its place, unless it is there already. */
export function restoreRoute(workout: Workout, removed: RemovedRoute): Workout {
  if (!workout.routes || workout.routes.some((route) => route.id === removed.route.id)) {
    return workout;
  }
  const routes = [...workout.routes];
  routes.splice(Math.min(removed.index, routes.length), 0, removed.route);
  return { ...workout, routes: routes.slice(0, ROUTES_MAX) };
}

/** The values „Route bearbeiten“ starts with. */
export function routeValuesOf(route: WorkoutRoute): RouteValues {
  const values: RouteValues = { attempts: route.attempts };
  if (route.grade !== undefined) values.grade = route.grade;
  if (route.color !== undefined) values.color = route.color;
  if (route.name !== undefined) values.name = route.name;
  if (route.result !== undefined) values.result = route.result;
  return values;
}

/**
 * Entscheidung 8: the grade the chips of „Nächste Route“ centre on: the newest route with a grade,
 * else the hardest top of the person's previous training of the Sportart, else none (the default).
 */
export function nextRouteGrade(workouts: readonly Workout[], current: Workout): string | undefined {
  const own = [...(current.routes ?? [])].reverse().find((route) => route.grade !== undefined);
  if (own?.grade) return own.grade;
  const previous = workouts
    .filter(
      (workout) =>
        workout.id !== current.id &&
        workout.memberId === current.memberId &&
        workout.sportKey === current.sportKey &&
        isEarlier(workout, current) &&
        hardestGrade(workout.routes ?? [], current.sportKey) !== undefined,
    )
    .sort((a, b) => (isEarlier(a, b) ? 1 : -1))[0];
  return previous ? hardestGrade(previous.routes ?? [], current.sportKey) : undefined;
}

// --- Summary (REQ-004, REQ-005) ------------------------------------------------------------------

/** The hardest topped grade (Top or Flash; only Flash with `flashOnly`); undefined without one. */
export function hardestGrade(
  routes: readonly WorkoutRoute[],
  sportKey: string,
  flashOnly = false,
): string | undefined {
  return hardestRoute(routes, sportKey, flashOnly)?.grade;
}

function hardestRoute(
  routes: readonly WorkoutRoute[],
  sportKey: string,
  flashOnly: boolean,
): (WorkoutRoute & { value: number }) | undefined {
  let best: (WorkoutRoute & { value: number }) | undefined;
  for (const route of routes) {
    if (flashOnly ? route.result !== 'flash' : !isTopped(route)) continue;
    const value = route.grade === undefined ? undefined : gradeValue(route.grade, sportKey);
    if (value !== undefined && (!best || value > best.value)) best = { ...route, value };
  }
  return best;
}

export interface RouteSummary {
  routes: number;
  /** Top and Flash. */
  tops: number;
  flashes: number;
  hardest?: string;
}

/** AC-014, AC-015: what „Fertig“ shows. */
export function routeSummary(workout: Workout): RouteSummary {
  const routes = workout.routes ?? [];
  const hardest = hardestGrade(routes, workout.sportKey);
  return {
    routes: routes.length,
    tops: routes.filter(isTopped).length,
    flashes: routes.filter((route) => route.result === 'flash').length,
    ...(hardest !== undefined ? { hardest } : {}),
  };
}

const topsText = (count: number) => `${count} ${count === 1 ? 'Top' : 'Tops'}`;

/** AC-017: „4 Tops · 2 Flash · schwerster 6B+“, „3 Routen · kein Top“; none without routes. */
export function routeSummaryText(workout: Workout): string | undefined {
  const summary = routeSummary(workout);
  if (summary.routes === 0) return undefined;
  if (summary.tops === 0) {
    return `${summary.routes} ${summary.routes === 1 ? 'Route' : 'Routen'} · kein Top`;
  }
  return [
    topsText(summary.tops),
    summary.flashes > 0 ? `${summary.flashes} Flash` : undefined,
    summary.hardest ? `schwerster ${summary.hardest}` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
}

// --- Bestwerte (REQ-006, Entscheidung 9) ---------------------------------------------------------

export type RouteBestKind = 'hardestTop' | 'hardestFlash';

export interface RouteBest {
  kind: RouteBestKind;
  label: string;
  value: string;
  /** The route that set it (the frame). */
  routeId: string;
}

const BEST_KINDS: { kind: RouteBestKind; label: string; flashOnly: boolean }[] = [
  { kind: 'hardestTop', label: 'Schwerster Top', flashOnly: false },
  { kind: 'hardestFlash', label: 'Schwerster Flash', flashOnly: true },
];

/**
 * AC-018 – AC-020: the Bestwerte this training sets against the person's earlier ones; only a
 * done one counts (spec 0148: as soon as a route has an attempt).
 */
export function newRouteBests(workouts: readonly Workout[], current: Workout): RouteBest[] {
  const routes = current.routes ?? [];
  const counts = current.status === 'done';
  if (!counts || current.memberId === null || routes.length === 0) return [];
  const earlier = workouts.filter(
    (workout) =>
      workout.id !== current.id &&
      workout.memberId === current.memberId &&
      workout.sportKey === current.sportKey &&
      workout.status === 'done' &&
      (workout.routes?.length ?? 0) > 0 &&
      isEarlier(workout, current),
  );
  const sport = sportType(current.sportKey).name;
  const bests: RouteBest[] = [];
  for (const { kind, label, flashOnly } of BEST_KINDS) {
    const best = hardestRoute(routes, current.sportKey, flashOnly);
    if (!best?.grade) continue;
    const previous = earlier
      .map((workout) => hardestRoute(workout.routes ?? [], current.sportKey, flashOnly)?.value)
      .filter((value): value is number => value !== undefined);
    if (previous.length > 0 && best.value > Math.max(...previous) + 1e-9) {
      bests.push({ kind, label: `${label} · ${sport}`, value: best.grade, routeId: best.id });
    }
  }
  return bests;
}

export interface RecentRouteBest {
  workout: Workout;
  best: RouteBest;
  memberId: Id;
}

/** AC-021: the Bestwerte of Routen of the last 28 days of the people shown, newest first. */
export function recentRouteBests(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  today: ISODate,
  days = 28,
): RecentRouteBest[] {
  const from = addDays(today, 1 - days);
  const found: RecentRouteBest[] = [];
  for (const workout of workouts) {
    const memberId = workout.memberId;
    if (memberId === null || !memberIds.includes(memberId)) continue;
    if (workout.date < from || workout.date > today) continue;
    for (const best of newRouteBests(workouts, workout)) found.push({ workout, best, memberId });
  }
  return found.sort((a, b) =>
    isEarlier(a.workout, b.workout) ? 1 : isEarlier(b.workout, a.workout) ? -1 : 0,
  );
}

// --- Fortschritt (REQ-007) ------------------------------------------------------------------------

export interface RouteProgressRow {
  memberId: Id;
  sportKey: string;
  trainings: number;
  tops: number;
  flashes: number;
  hardest?: string;
}

const inRange = (workout: Workout, memberIds: readonly Id[], from: ISODate) =>
  workout.status === 'done' &&
  workout.memberId !== null &&
  memberIds.includes(workout.memberId) &&
  workout.date >= from &&
  (workout.routes?.length ?? 0) > 0;

/** AC-022, AC-023: per person (in the order given) and Sportart, the Routen in the range. */
export function routeProgress(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  from: ISODate,
): RouteProgressRow[] {
  const rows = new Map<string, RouteProgressRow & { routes: WorkoutRoute[] }>();
  for (const workout of workouts) {
    if (!inRange(workout, memberIds, from)) continue;
    const key = `${workout.memberId}:${workout.sportKey}`;
    const row = rows.get(key) ?? {
      memberId: workout.memberId!,
      sportKey: workout.sportKey,
      trainings: 0,
      tops: 0,
      flashes: 0,
      routes: [],
    };
    const summary = routeSummary(workout);
    row.trainings += 1;
    row.tops += summary.tops;
    row.flashes += summary.flashes;
    row.routes.push(...(workout.routes ?? []));
    rows.set(key, row);
  }
  return [...rows.values()]
    .sort(
      (a, b) =>
        memberIds.indexOf(a.memberId) - memberIds.indexOf(b.memberId) ||
        a.sportKey.localeCompare(b.sportKey),
    )
    .map(({ routes, ...row }) => {
      const hardest = hardestGrade(routes, row.sportKey);
      return { ...row, ...(hardest !== undefined ? { hardest } : {}) };
    });
}

/** „7 Tops · 3 Flash · schwerster 6B+“ for a row of „Fortschritt“. */
export function routeProgressText(row: RouteProgressRow): string {
  return [
    topsText(row.tops),
    `${row.flashes} Flash`,
    row.hardest ? `schwerster ${row.hardest}` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
}

export interface RouteSession {
  workout: Workout;
  memberId: Id;
  text: string;
}

/** AC-022: the trainings with Routen in the range, newest first. */
export function routeSessions(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  from: ISODate,
): RouteSession[] {
  return workouts
    .filter((workout) => inRange(workout, memberIds, from))
    .sort((a, b) => (isEarlier(a, b) ? 1 : isEarlier(b, a) ? -1 : 0))
    .map((workout) => ({ workout, memberId: workout.memberId!, text: routeSessionText(workout) }));
}

/** AC-022: „4 Tops · 6B+“ for a training in „Fortschritt“; „3 Routen · kein Top“ without a top. */
function routeSessionText(workout: Workout): string {
  const summary = routeSummary(workout);
  if (summary.tops === 0) return routeSummaryText(workout) ?? '';
  return [topsText(summary.tops), summary.hardest].filter(Boolean).join(' · ');
}
