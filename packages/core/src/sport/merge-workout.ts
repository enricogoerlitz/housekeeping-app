// Spec 0223 (ADR-0024, Nachtrag 2026-12-23): two devices changed the same training. A three-way
// merge by exercise id and set id: what only one side changed stays, a set both changed is the later
// one's, and a changed set beats a deleted one. Pure; the queue and the engine decide when.
import { compareTimestamps } from '../sync-delta';
import { laterEditedAt, type Workout, type WorkoutExercise, type WorkoutSet } from '../workouts';
import { hasLink } from './calendar-link';
import type { WorkoutRoute } from './route-schema';
import { routeTitle } from './routes';
import { isWorkoutDone, settleStatus } from './training';

/** A known state of the training; null: it did not exist. */
export type WorkoutBase = Workout | null;
/** Per place (`placesOf`) when this device changed it. */
export type ChangeTimes = Record<string, string>;

/**
 * At a set, Route or exercise whose version won against another device's: „person time“ of the
 * state it replaced (Entscheidung 7), so that person's device can say so. A scalar, which every
 * app version and the database keep; it never makes two sets different.
 */
const OVERRODE = 'overrode';

/** Comparable text: keys in order, without absent ones and the mark; ticked is ticked, whenever. */
function canonical(value: unknown): string {
  return (
    JSON.stringify(value, (key, item: unknown) => {
      if (key === OVERRODE) return undefined;
      if (key === 'doneAt' && item !== undefined) return true;
      if (item === null || typeof item !== 'object' || Array.isArray(item)) return item;
      return Object.fromEntries(
        Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    }) ?? ''
  );
}
const same = (a: unknown, b: unknown) => a === b || canonical(a) === canonical(b);

// ---------- the places of a training ----------

/** The day goes with its Termin. */
const dayOf = (w: Workout): Partial<Workout> => ({
  date: w.date,
  planEntryId: w.planEntryId,
  seriesId: w.seriesId,
  occurrenceDate: w.occurrenceDate,
});
const DAY = { key: 'day', label: 'Tag', read: dayOf };

/** The fields of a training that change as one. */
const FIELDS: readonly { key: string; label: string; read: (w: Workout) => Partial<Workout> }[] = [
  { key: 'name', label: 'Name', read: (w) => ({ name: w.name }) },
  { key: 'note', label: 'Notiz', read: (w) => ({ note: w.note }) },
  { key: 'capture', label: 'Mitschrift', read: (w) => ({ capture: w.capture }) },
  { key: 'durationS', label: 'Dauer', read: (w) => ({ durationS: w.durationS }) },
  { key: 'sportKey', label: 'Sportart', read: (w) => ({ sportKey: w.sportKey }) },
  { key: 'memberId', label: 'Person', read: (w) => ({ memberId: w.memberId }) },
  DAY,
  { key: 'group', label: 'Gemeinsam', read: (w) => ({ groupId: w.groupId ?? undefined }) },
  {
    key: 'origin',
    label: 'Herkunft',
    read: (w) => ({ copiedFromId: w.copiedFromId ?? undefined }),
  },
];

/** What an exercise is: „Übung tauschen“ changes them together. */
const identityOf = (exercise: WorkoutExercise) => ({
  exerciseId: exercise.exerciseId,
  name: exercise.name,
  logType: exercise.logType,
});
const NO_DETAIL = new Set(['id', 'sets', OVERRODE, 'exerciseId', 'name', 'logType']);
const detailKeys = (exercise: WorkoutExercise | undefined) =>
  Object.keys(exercise ?? {}).filter((key) => !NO_DETAIL.has(key));

const setKey = (exerciseId: string, setId: string) => `set:${exerciseId}:${setId}`;

/** Every place of a training with its value: what a change of the document changed. */
function placesOf(workout: WorkoutBase): Map<string, unknown> {
  const places = new Map<string, unknown>();
  if (!workout) return places;
  for (const field of FIELDS) places.set(field.key, field.read(workout));
  for (const [key, value] of Object.entries(workout.track ?? {})) places.set(`track:${key}`, value);
  for (const route of workout.routes ?? []) places.set(`route:${route.id}`, route);
  for (const exercise of workout.exercises) {
    places.set(`exercise:${exercise.id}`, identityOf(exercise));
    for (const key of detailKeys(exercise)) {
      places.set(`exercise:${exercise.id}:${key}`, exercise[key]);
    }
    for (const set of exercise.sets) places.set(setKey(exercise.id, set.id), set);
  }
  return places;
}

function changedPlaces(before: WorkoutBase, after: WorkoutBase): string[] {
  const [a, b] = [placesOf(before), placesOf(after)];
  return [...new Set([...a.keys(), ...b.keys()])].filter((key) => !same(a.get(key), b.get(key)));
}

/**
 * When this device changed which place, once a waiting state (`before`, built on `base`) is
 * replaced by the next one: earlier changes keep their time (AC-010).
 */
export function changeTimes(input: {
  base: WorkoutBase;
  before: Workout;
  times?: ChangeTimes;
  after: Workout;
}): ChangeTimes {
  const times: ChangeTimes = {};
  for (const key of changedPlaces(input.base, input.before)) times[key] = input.before.editedAt;
  Object.assign(times, input.times);
  for (const key of changedPlaces(input.before, input.after)) times[key] = input.after.editedAt;
  return times;
}

const idsOf = (items: readonly { id: string }[] | undefined) => (items ?? []).map(({ id }) => id);
const orders = (workout: Workout) => [
  idsOf(workout.exercises),
  idsOf(workout.routes),
  ...workout.exercises.map((exercise) => idsOf(exercise.sets)),
];

/** The same content; who changed it and when does not count. */
export function sameTraining(a: Workout, b: Workout): boolean {
  return a.status === b.status && changedPlaces(a, b).length === 0 && same(orders(a), orders(b));
}

// ---------- merging ----------

export interface MergedWorkout {
  workout: Workout;
  /** The places where this device's change does not count, as named to the person. */
  lost: string[];
}

const hasDoubles = (workout: Workout) =>
  orders(workout).some((ids) => new Set(ids).size !== ids.length);

/**
 * Merges this device's `mine` into the server's `theirs`. `known` are the states this device built
 * on or may already have sent: a value of theirs found in one of them is no change of someone else.
 * Undefined when ids are doubled (Entscheidung 10).
 */
export function mergeWorkouts(input: {
  known: readonly WorkoutBase[];
  mine: Workout;
  theirs: Workout;
  times?: ChangeTimes;
}): MergedWorkout | undefined {
  const { theirs, times } = input;
  // A document without group or origin says nothing about them; the server keeps its own (spec 0143).
  const mine: Workout = {
    ...input.mine,
    groupId: input.mine.groupId ?? theirs.groupId,
    copiedFromId: input.mine.copiedFromId ?? theirs.copiedFromId,
  };
  // It is on the server, so one of the states sent arrived: „did not exist“ says nothing any more.
  const sent = input.known.filter((state) => state !== null);
  const known = sent.length > 0 ? sent : input.known;
  if (hasDoubles(mine) || hasDoubles(theirs)) return undefined;
  // Spec 0229, AC-035: „Rückgängig“ of a deletion while its person has made the training again with
  // what she did. Nothing tells who changed what then, so what is done beats what is open.
  const unknown = known.every((state) => state === null);
  if (unknown && isWorkoutDone(theirs) && !isWorkoutDone(mine)) {
    return { workout: theirs, lost: [] };
  }
  const lost: string[] = [];
  const mark = theirs.updatedBy ? { [OVERRODE]: `${theirs.updatedBy} ${theirs.editedAt}` } : {};
  /** The later change wins; at the same time the stored one (Entscheidung 6). */
  const mineLater = (key: string) =>
    compareTimestamps(times?.[key] ?? mine.editedAt, theirs.editedAt) > 0;

  /**
   * One place: the side that changed it; when both did, the later one. `presence` (sets, Routen,
   * exercises): what is there beats what is gone (Entscheidung 5). `won` gets a value of mine that
   * replaced a change of theirs.
   */
  function pick<T>(
    key: string,
    of: (workout: Workout) => T | undefined,
    label: () => string,
    options: { presence?: boolean; won?: (value: T | undefined) => T | undefined } = {},
  ): T | undefined {
    const [here, there] = [of(mine), of(theirs)];
    if (same(here, there)) return there;
    const before = known.map((state) => (state ? of(state) : undefined));
    if (before.some((value) => same(value, there))) return here;
    if (before.every((value) => same(value, here))) return there;
    const oneGone = options.presence && (here === undefined || there === undefined);
    if (oneGone ? here !== undefined : mineLater(key)) return options.won?.(here) ?? here;
    lost.push(label());
    return there;
  }

  /**
   * Spec 0229, REQ-002: one side trained while the other moved the plan (or its Termin moved). What
   * is done keeps the day it was done on, whoever was later; on the same day the Termin stays.
   */
  function trainedDay(): Partial<Workout> | undefined {
    const mineDone = isWorkoutDone(mine);
    if (mineDone === isWorkoutDone(theirs)) return undefined;
    if (known.some((state) => state && isWorkoutDone(state))) return undefined;
    const [done, planned] = mineDone ? [mine, theirs] : [theirs, mine];
    if (done.date === planned.date) return dayOf(hasLink(done) ? done : planned);
    if (!mineDone && !known.some((state) => state && same(dayOf(state), dayOf(mine)))) {
      lost.push(DAY.label);
    }
    return dayOf(done);
  }

  /** The merged order of `kept`: the side that moved something leads, the other's go in between. */
  function arrange(kept: ReadonlySet<string>, of: (workout: Workout) => string[], label: string) {
    const [here, there] = [of(mine), of(theirs)];
    const before = known.map((state) => (state ? of(state) : []));
    const mineMoved = !before.every((ids) => sameOrder(ids, here));
    const theirsMoved = !before.some((ids) => sameOrder(ids, there));
    const clash = mineMoved && theirsMoved && !sameOrder(here, there);
    const mineLeads = mineMoved && (!theirsMoved || (clash && mineLater('')));
    if (clash && !mineLeads) lost.push(label);
    const [lead, other] = mineLeads ? [here, there] : [there, here];
    const result = lead.filter((id) => kept.has(id));
    let previous = -1;
    for (const id of other) {
      const index = result.indexOf(id);
      if (index >= 0) previous = index;
      if (index >= 0 || !kept.has(id)) continue;
      let position = previous + 1;
      // Behind what the leading side added at the same place.
      while (position < result.length && !other.includes(result[position] ?? '')) position += 1;
      result.splice(position, 0, id);
      previous = position;
    }
    return result;
  }

  /** A set, Route or exercise as a whole, marked when it won. */
  const pickItem = <T extends object>(
    key: string,
    of: (workout: Workout) => T | undefined,
    label: () => string,
  ) => pick(key, of, label, { presence: true, won: (item) => item && { ...item, ...mark } });

  function mergeExercise(id: string, here: WorkoutExercise, there: WorkoutExercise) {
    const find = (workout: Workout) => workout.exercises.find((item) => item.id === id);
    let overrode = there[OVERRODE] === undefined ? {} : { [OVERRODE]: there[OVERRODE] };
    const field = <T>(key: string, of: (exercise: WorkoutExercise) => T | undefined) =>
      pick(
        key,
        (workout) => {
          const exercise = find(workout);
          return exercise && of(exercise);
        },
        () => there.name,
        {
          won: (value) => {
            overrode = mark;
            return value;
          },
        },
      );
    const identity = field(`exercise:${id}`, identityOf);
    const details = Object.fromEntries(
      [...new Set([...detailKeys(there), ...detailKeys(here)])]
        .map((key) => [key, field(`exercise:${id}:${key}`, (exercise) => exercise[key])] as const)
        .filter(([, value]) => value !== undefined),
    );
    const setIn = (setId: string) => (workout: Workout) =>
      find(workout)?.sets.find((set) => set.id === setId);
    const sets = new Map<string, WorkoutSet>();
    for (const setId of new Set([...idsOf(there.sets), ...idsOf(here.sets)])) {
      const [mySet, theirSet] = [setIn(setId)(mine), setIn(setId)(theirs)];
      const onlyDone =
        unknown && mySet && theirSet && !mySet.doneAt !== !theirSet.doneAt
          ? mySet.doneAt
            ? mySet
            : theirSet
          : undefined;
      const set =
        onlyDone ??
        pickItem(
          setKey(id, setId),
          setIn(setId),
          () => `${there.name}, Satz ${idsOf(there.sets).indexOf(setId) + 1}`,
        );
      if (set) sets.set(setId, set);
    }
    const order = arrange(
      new Set(sets.keys()),
      (workout) => idsOf(find(workout)?.sets),
      `${there.name}, Reihenfolge der Sätze`,
    );
    return {
      id,
      ...identity,
      ...details,
      ...overrode,
      sets: order.flatMap((setId) => sets.get(setId) ?? []),
    } as WorkoutExercise;
  }

  /** Strecke or Routen of theirs this version cannot read stay; my change of them is lost. */
  const unread = (key: 'track' | 'routes', label: string) => {
    if (!known.every((state) => same(state?.[key], mine[key]))) lost.push(label);
    return {};
  };

  function mergeTrack(): Pick<Workout, 'track'> {
    if (theirs.track === undefined) return unread('track', 'Strecke');
    if (mine.track === undefined) return { track: theirs.track };
    const keys = new Set([...Object.keys(theirs.track ?? {}), ...Object.keys(mine.track ?? {})]);
    const entries = [...keys].flatMap((key) => {
      const value = pick(
        `track:${key}`,
        (workout) => workout.track?.[key],
        () => 'Strecke',
      );
      return value === undefined ? [] : [[key, value] as const];
    });
    return { track: entries.length === 0 ? null : Object.fromEntries(entries) };
  }

  function mergeRoutes(): Pick<Workout, 'routes'> {
    if (theirs.routes === undefined) return unread('routes', 'Routen');
    if (mine.routes === undefined) return { routes: theirs.routes };
    const routes = new Map<string, WorkoutRoute>();
    for (const id of new Set([...idsOf(theirs.routes), ...idsOf(mine.routes)])) {
      const find = (workout: Workout) => workout.routes?.find((route) => route.id === id);
      const route = pickItem(`route:${id}`, find, () => {
        const there = find(theirs);
        return there ? routeTitle(there, idsOf(theirs.routes).indexOf(id)) : 'Route';
      });
      if (route) routes.set(id, route);
    }
    const order = arrange(
      new Set(routes.keys()),
      (workout) => idsOf(workout.routes),
      'Reihenfolge der Routen',
    );
    return { routes: order.flatMap((id) => routes.get(id) ?? []) };
  }

  const fields = FIELDS.map((field) =>
    field.key === 'day'
      ? (trainedDay() ?? pick(field.key, field.read, () => field.label))
      : pick(field.key, field.read, () => field.label),
  );

  const exercises = new Map<string, WorkoutExercise>();
  for (const id of new Set([...idsOf(theirs.exercises), ...idsOf(mine.exercises)])) {
    const find = (workout: Workout) => workout.exercises.find((item) => item.id === id);
    const [here, there] = [find(mine), find(theirs)];
    const merged =
      here && there
        ? mergeExercise(id, here, there)
        : pickItem(`exercise:${id}`, find, () => (there ?? here)?.name ?? '');
    if (merged) exercises.set(id, merged);
  }
  const exerciseOrder = arrange(
    new Set(exercises.keys()),
    (workout) => idsOf(workout.exercises),
    'Reihenfolge der Übungen',
  );

  // Unknown here (a newer version wrote it): it stays unknown, so the server keeps its own
  // (ADR-0024; specs 0139 and 0144).
  const { track: _track, routes: _routes, ...rest } = mine;
  const merged: Workout = {
    ...rest,
    ...Object.assign({}, ...fields),
    ...mergeTrack(),
    ...mergeRoutes(),
    exercises: exerciseOrder.flatMap((id) => exercises.get(id) ?? []),
    updatedBy: theirs.updatedBy,
    // Later than both: an editedAt names one state, and the server compares states by it.
    editedAt: laterEditedAt(theirs.editedAt, laterEditedAt(mine.editedAt, theirs.editedAt)),
  };
  return { workout: settleStatus(merged), lost: [...new Set(lost)] };
}

/** The ids both lists have, in the same order. */
function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  const common = b.filter((id) => a.includes(id));
  return a.filter((id) => common.includes(id)).every((id, index) => id === common[index]);
}

// ---------- what the people hear ----------

/**
 * AC-007: the places of `after` where another device's version newly replaced one of `userId`
 * (Entscheidung 7), compared with what this device had before. Not where one of its `own` states,
 * waiting or just saved, has the same value: then nothing of this person's was replaced.
 */
export function overriddenLabels(
  userId: string,
  before: Workout,
  after: Workout,
  own: readonly Workout[] = [],
): string[] {
  const markOf = (item: MarkedItem | undefined) => {
    const mark = item?.value[OVERRODE];
    return typeof mark === 'string' && mark.startsWith(`${userId} `) ? mark : undefined;
  };
  const had = markedItems(before);
  const mine = own.map(markedItems);
  return [...markedItems(after)].flatMap(([key, item]) => {
    const mark = markOf(item);
    if (mark === undefined || mark === markOf(had.get(key))) return [];
    return mine.some((state) => same(state.get(key)?.value, item.value)) ? [] : [item.label];
  });
}

interface MarkedItem {
  value: Record<string, unknown>;
  label: string;
}

/** The items of a training that can carry the mark: sets, Routen, exercises without their sets. */
function markedItems(workout: Workout): Map<string, MarkedItem> {
  const items = new Map<string, MarkedItem>();
  for (const { sets, ...exercise } of workout.exercises) {
    items.set(`exercise:${exercise.id}`, { value: exercise, label: exercise.name });
    sets.forEach((set, index) =>
      items.set(setKey(exercise.id, set.id), {
        value: set,
        label: `${exercise.name}, Satz ${index + 1}`,
      }),
    );
  }
  (workout.routes ?? []).forEach((route, index) =>
    items.set(`route:${route.id}`, { value: route, label: routeTitle(route, index) }),
  );
  return items;
}
