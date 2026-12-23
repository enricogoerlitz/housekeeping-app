// Spec 0229 „Training und Termin gehören zusammen“: the shared plan that moves for everyone, the
// question when a Termin goes and where a plan hangs once its series changed. The rule that a plan
// stands on the day of its Termin lives in the database (20261223070000). Pure.
import { seriesPlanEntries } from '../activity-series';
import { choreDayLabel } from '../chore-schedule';
import { addDays, daysBetween } from '../dates';
import type { ActivitySeries, ActivitySeriesException, ISODate, MealPlanEntry } from '../types';
import type { Workout } from '../workouts';
import { groupPartners } from './together';

/**
 * REQ-005: whose trainings of the shared plan go along when it moves (`along`), and who trained
 * already, so hers stays (`staying`): those of the group on the plan's day. A done training moves
 * alone (AC-027).
 */
export function shareOfPlan<T extends Workout>(
  plan: Workout,
  workouts: readonly T[],
): { along: T[]; staying: T[] } {
  const sameDay =
    plan.status === 'planned'
      ? groupPartners(plan, workouts).filter((other) => other.date === plan.date)
      : [];
  return {
    along: sameDay.filter((other) => other.status === 'planned'),
    staying: sameDay.filter((other) => other.status !== 'planned'),
  };
}

/** AC-023, AC-025: the hint after a shared plan moved; undefined when it was nobody else's. */
export function movedAlongMessage(
  people: { along: readonly string[]; staying: readonly string[] },
  days: { from: ISODate; to: ISODate; today: ISODate },
): string | undefined {
  const day = (date: ISODate) => (date === days.today ? 'heute' : choreDayLabel(date, days.today));
  const parts = [
    ...(people.along.length > 0
      ? [`Auch für ${people.along.join(' und ')} verschoben: ${day(days.to)}`]
      : []),
    ...people.staying.map(
      (name) =>
        `${name} hat schon trainiert – das Training bleibt ${days.from === days.today ? 'heute' : `am ${day(days.from)}`}`,
    ),
  ];
  return parts.length === 0 ? undefined : parts.join(' ');
}

/** AC-018, AC-020: what hangs at a Termin that goes; `names` has one name per planned training. */
export function plannedTrainingsText(names: readonly string[], doneCount: number): string {
  const count =
    names.length === 1
      ? 'Daran hängt 1 geplantes Training'
      : `Daran hängen ${names.length} geplante Trainings`;
  const people = [...new Set(names)].join(', ');
  return `${count} (${people}).${doneCount > 0 ? ' Was schon gemacht ist, bleibt.' : ''}`;
}

/** How far after its old day a plan looks for its Termin in the changed series. */
const LOOKAHEAD_DAYS = 62;

/**
 * AC-004 (Entscheidung 10): the Termin of the changed `series` that a plan of the Termin `on`
 * belongs to from now on: the one of the same day, else the nearest from today on.
 */
export function terminAfterChange(
  on: ISODate,
  series: ActivitySeries,
  exceptions: readonly ActivitySeriesException[],
  today: ISODate,
): MealPlanEntry | undefined {
  const last = addDays(on > today ? on : today, LOOKAHEAD_DAYS);
  const distance = (entry: MealPlanEntry) =>
    Math.abs(daysBetween(entry.series?.on ?? entry.date ?? on, on));
  return seriesPlanEntries([series], exceptions, today, last).sort(
    (a, b) => distance(a) - distance(b) || (a.date ?? '').localeCompare(b.date ?? ''),
  )[0];
}
