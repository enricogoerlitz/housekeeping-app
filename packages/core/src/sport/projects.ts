// Bouldern and Klettern in „Fortschritt“ (spec 0233, REQ-007 to REQ-009): what goes per grade, and
// the open projects — the same route tried in several trainings, found again by its name or its
// mark „Projekt“, as each training only stores its own list.
import { normalizeText } from '../text';
import type { Id, ISODate } from '../types';
import type { Workout } from '../workouts';
import type { WorkoutRoute } from './route-schema';
import { gradeValue, isTopped, routeTitle, routeValuesOf, type RouteValues } from './routes';
import { isEarlier } from './training';

const isTried = (route: WorkoutRoute) => route.attempts > 0 || isTopped(route);

const ownSessions = (workouts: readonly Workout[], memberId: Id, sportKey: string): Workout[] =>
  workouts.filter(
    (workout) =>
      workout.status === 'done' &&
      workout.memberId === memberId &&
      workout.sportKey === sportKey &&
      (workout.routes?.length ?? 0) > 0,
  );

export interface GradeRow {
  key: string;
  grade?: string;
  /** For routes without a grade. */
  color?: string;
  /** Top and Flash. */
  tops: number;
  flashes: number;
  /** Tried ones, topped or not. */
  routes: number;
}

/** AC-018, AC-019: per grade, the hardest first; routes without one per colour below. */
export function gradeRows(
  workouts: readonly Workout[],
  memberId: Id,
  sportKey: string,
  from: ISODate,
): GradeRow[] {
  const rows = new Map<string, GradeRow>();
  for (const workout of ownSessions(workouts, memberId, sportKey)) {
    if (workout.date < from) continue;
    for (const route of workout.routes ?? []) {
      if (!isTried(route)) continue;
      const { grade, color } = route;
      const key = grade ? `g:${grade}` : color ? `c:${color}` : 'none';
      const row = rows.get(key) ?? {
        key,
        ...(grade ? { grade } : color ? { color } : {}),
        tops: 0,
        flashes: 0,
        routes: 0,
      };
      row.routes += 1;
      if (isTopped(route)) row.tops += 1;
      if (route.result === 'flash') row.flashes += 1;
      rows.set(key, row);
    }
  }
  const rank = (row: GradeRow) => (row.grade ? 0 : row.color ? 1 : 2);
  const value = (row: GradeRow) => (row.grade ? (gradeValue(row.grade, sportKey) ?? 0) : 0);
  return [...rows.values()].sort(
    (a, b) =>
      rank(a) - rank(b) || value(b) - value(a) || b.tops - a.tops || a.key.localeCompare(b.key),
  );
}

/**
 * Entscheidung 7: how a route is found again: by its name, else by grade and colour. The latter two
 * alone start no project (AC-022): in many gyms a colour is a grade, and every blue 6A would be one.
 */
const projectKey = (route: WorkoutRoute): string =>
  route.name ? `n:${normalizeText(route.name)}` : `g:${route.grade ?? ''}:${route.color ?? ''}`;
const isProject = (route: WorkoutRoute) => !!route.name || route.result === 'project';

export interface OpenProject {
  key: string;
  /** „6B+ · Schwarz · Die Kante“, as last written down. */
  title: string;
  color?: string;
  /** What „Nächste Route“ adds: the same route without its attempts. */
  values: Partial<RouteValues>;
  attempts: number;
  trainings: number;
  since: ISODate;
  last: ISODate;
  /** The training it was last tried in. */
  workoutId: Id;
}

/**
 * AC-020 to AC-022: the routes tried and not topped since, last tried first, then the most tried.
 * A top closes a
 * project; tried again later, it counts from there. `from`: only those tried since then, their
 * attempts still in full.
 */
export function openProjects(
  workouts: readonly Workout[],
  memberId: Id,
  sportKey: string,
  from?: ISODate,
): OpenProject[] {
  const sessions = ownSessions(workouts, memberId, sportKey).sort((a, b) =>
    isEarlier(a, b) ? -1 : isEarlier(b, a) ? 1 : 0,
  );
  const open = new Map<string, OpenProject>();
  for (const workout of sessions) {
    for (const route of workout.routes ?? []) {
      const key = projectKey(route);
      if (isTopped(route)) {
        open.delete(key);
        continue;
      }
      if (!isProject(route) || !isTried(route)) continue;
      const known = open.get(key);
      const { attempts: _attempts, result: _result, ...values } = routeValuesOf(route);
      open.set(key, {
        key,
        title: routeTitle(route.name ? { ...route, name: route.name.trim() } : route, 0),
        ...(route.color ? { color: route.color } : {}),
        // Without a name the mark is what makes it a project, so it goes along.
        values: route.name ? values : { ...values, result: 'project' },
        attempts: (known?.attempts ?? 0) + route.attempts,
        trainings: (known?.trainings ?? 0) + (known?.workoutId === workout.id ? 0 : 1),
        since: known?.since ?? workout.date,
        last: workout.date,
        workoutId: workout.id,
      });
    }
  }
  return [...open.values()]
    .filter((project) => !from || project.last >= from)
    .sort((a, b) => b.last.localeCompare(a.last) || b.attempts - a.attempts);
}

/** REQ-009: how many sessions back „Nächste Route“ looks for projects, and how many it offers. */
const PROJECT_SESSIONS = 4;
const PROJECT_CHOICES = 6;

/** AC-023, AC-024: the open projects of the last sessions before this training, not in it yet. */
export function projectChoices(workouts: readonly Workout[], current: Workout): OpenProject[] {
  const { memberId, sportKey } = current;
  if (memberId === null) return [];
  const sessions = ownSessions(workouts, memberId, sportKey)
    .filter((workout) => workout.id !== current.id && isEarlier(workout, current))
    .sort((a, b) => (isEarlier(a, b) ? 1 : isEarlier(b, a) ? -1 : 0));
  const recent = new Set(sessions.slice(0, PROJECT_SESSIONS).map((workout) => workout.id));
  const here = new Set((current.routes ?? []).map(projectKey));
  return openProjects(sessions, memberId, sportKey)
    .filter((project) => recent.has(project.workoutId) && !here.has(project.key))
    .slice(0, PROJECT_CHOICES);
}
