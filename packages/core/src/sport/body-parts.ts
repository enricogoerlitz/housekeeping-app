// „Wann habe ich zuletzt Beine trainiert?“ (spec 0233, REQ-010): per Körperteil and person the last
// day and the sets of this week, over all Sportarten. The Körperteile stand at the exercise of the
// catalogue, so changing them there changes the past too.
import { addDays, daysBetween, formatShortDate, startOfWeek } from '../dates';
import { BODY_PARTS, type BodyPart, type Exercise } from '../sport-catalog';
import { normalizeText } from '../text';
import type { Id, ISODate } from '../types';
import type { Workout } from '../workouts';

export interface BodyPartState {
  /** None: never trained. */
  last?: ISODate;
  weekSets: number;
}

export interface BodyPartExercise {
  key: string;
  name: string;
  /** Only while it is in the catalogue: its page. */
  exerciseId?: Id;
  members: Record<Id, BodyPartState>;
}

export interface BodyPartRow {
  key: BodyPart | 'none';
  label: string;
  members: Record<Id, BodyPartState>;
  /** The last trained first. */
  exercises: BodyPartExercise[];
}

/** AC-028: always there, so an untrained one is seen; the others only when trained. */
const MAIN: ReadonlySet<string> = new Set(['chest', 'back', 'shoulders', 'arms', 'core', 'legs']);

function count(state: BodyPartState, date: ISODate, sets: number, inWeek: boolean) {
  if (state.last === undefined || date > state.last) state.last = date;
  if (inWeek) state.weekSets += sets;
}

/** AC-025 to AC-028. Kardio is no Körperteil one plans by: its Sportart shows it (Entscheidung 8). */
export function bodyPartRows(
  workouts: readonly Workout[],
  catalog: readonly Exercise[],
  memberIds: readonly Id[],
  today: ISODate,
): BodyPartRow[] {
  const byId = new Map(catalog.map((exercise) => [exercise.id, exercise]));
  const byName = new Map(catalog.map((exercise) => [normalizeText(exercise.name), exercise]));
  const monday = startOfWeek(today);
  const sunday = addDays(monday, 6);
  const states = () =>
    Object.fromEntries(memberIds.map((id): [Id, BodyPartState] => [id, { weekSets: 0 }]));
  const parts: { key: BodyPart | 'none'; label: string }[] = [
    ...BODY_PARTS.filter((part) => part.key !== 'cardio'),
    { key: 'none', label: 'Ohne Körperteil' },
  ];
  const rows = parts.map(({ key, label }) => ({
    key,
    label,
    members: states(),
    exercises: new Map<string, BodyPartExercise>(),
  }));
  const byPart = new Map<string, (typeof rows)[number]>(rows.map((row) => [row.key, row]));

  for (const workout of workouts) {
    const { memberId, date } = workout;
    if (workout.status !== 'done' || memberId === null || !memberIds.includes(memberId)) continue;
    const inWeek = date >= monday && date <= sunday;
    for (const exercise of workout.exercises) {
      const sets = exercise.sets.filter((set) => set.doneAt).length;
      if (sets === 0) continue;
      const name = normalizeText(exercise.name);
      const known =
        (exercise.exerciseId ? byId.get(exercise.exerciseId) : undefined) ?? byName.get(name);
      const keys = known && known.bodyParts.length > 0 ? new Set(known.bodyParts) : ['none'];
      for (const part of keys) {
        const row = byPart.get(part);
        if (!row) continue;
        count(row.members[memberId]!, date, sets, inWeek);
        const key = known?.id ?? name;
        const entry = row.exercises.get(key) ?? {
          key,
          name: known?.name ?? exercise.name.trim(),
          ...(known ? { exerciseId: known.id } : {}),
          members: states(),
        };
        count(entry.members[memberId]!, date, sets, inWeek);
        row.exercises.set(key, entry);
      }
    }
  }

  const newest = (exercise: BodyPartExercise) =>
    memberIds.reduce((last, id) => {
      const own = exercise.members[id]?.last ?? '';
      return own > last ? own : last;
    }, '');
  return rows
    .filter((row) => MAIN.has(row.key) || row.exercises.size > 0)
    .map((row) => ({
      ...row,
      exercises: [...row.exercises.values()].sort(
        (a, b) => newest(b).localeCompare(newest(a)) || a.name.localeCompare(b.name, 'de'),
      ),
    }));
}

const DAYS_COUNTED = 13;

/** „heute“, „gestern“, „vor 5 Tagen“, from two weeks on „am 9.12.“, „noch nie“. */
export function bodyPartDayText(last: ISODate | undefined, today: ISODate): string {
  if (last === undefined) return 'noch nie';
  const days = daysBetween(last, today);
  if (days <= 0) return 'heute';
  if (days === 1) return 'gestern';
  if (days <= DAYS_COUNTED) return `vor ${days} Tagen`;
  const year = last.slice(0, 4);
  return `am ${formatShortDate(last)}${year === today.slice(0, 4) ? '' : year}`;
}
