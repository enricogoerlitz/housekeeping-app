// Series of activities (spec 0041, REQ-003): planned with a rhythm, single Termine cancelled or
// moved, "Serie bearbeiten" for the Termine from today on. All on the diff path: one
// apply_changes call per command, so ending the old series, starting the new one and moving its
// exceptions happen together or not at all.
import {
  addDays,
  changesSeriesKind,
  changesSeriesTarget,
  checkEntryNotes,
  entryLinkFields,
  firstSeriesDay,
  isSeriesDay,
  moveWorkoutTo,
  parseSeriesEntryId,
  planDateProblem,
  planSeriesEdit,
  planSeriesEnd,
  seriesNoteOf,
  seriesPlanEntries,
  seriesDraftProblem,
  SeriesReminderSchema,
  terminAfterChange,
  type ActivitySeries,
  type ActivitySeriesException,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type SeriesChanges,
  type SeriesDraft,
  type SeriesEditPlan,
  type SeriesNote,
  type TimeOfDay,
  type Workout,
} from '@housekeeping/core';

import { addPlanEntry, splitForEaters, type PlanEntryInput } from './commands-plan';
import { changeTraining } from './commands-training';
import { WRITE_REJECTED_MESSAGE } from './engine-context';
import {
  commit,
  commitConfirmed,
  commitSaved,
  getData,
  getState,
  isOffline,
  newId,
  OfflineError,
  updateData,
  type CommitSpec,
} from './store';
import { TransportError } from './transport';

export type { SeriesDraft };

const NO_FUTURE = 'Die Serie hat keine Termine mehr.';
const SERIES_GONE = 'Die Serie gibt es nicht mehr.';

/** The series was deleted on another device before this one knew it (spec 0162, AC-012). */
const seriesGone = (error: unknown) =>
  error instanceof TransportError &&
  error.code === '23503' &&
  error.constraint === 'activity_series_notes_series_fkey'
    ? SERIES_GONE
    : undefined;

function checkDraft(
  draft: Pick<ActivitySeries, 'rule' | 'startsOn' | 'endsOn'> &
    Partial<Pick<ActivitySeries, 'reminder'>>,
): void {
  const problem = seriesDraftProblem(draft);
  if (problem) throw new Error(problem);
  // Spec 0059, REQ-003: the form checks the text first; this keeps a refused row from going out.
  if (draft.reminder && !SeriesReminderSchema.safeParse(draft.reminder).success) {
    throw new Error('Die Erinnerung passt so nicht.');
  }
}

/**
 * Spec 0229, AC-004, AC-009 (Entscheidung 10): `change` gives the Termine of `at` a new id. Once the
 * server has them, the trainings go to the ones `next` names: a plan with its day, a done training
 * only to a Termin on its own day. Refused, they stay as they are.
 */
function withTrainings<T>(
  change: () => T,
  at: (workout: Workout) => boolean,
  next: (workout: Workout, result: T) => MealPlanEntry | undefined,
): T {
  const trainings = getData().workouts.filter(
    (workout) => workout.memberId !== null && at(workout),
  );
  if (trainings.length === 0) return change();
  const { result, saved } = commitSaved(change);
  saved.then(
    () => {
      for (const { id } of trainings) {
        changeTraining(id, (workout) => {
          const termin = next(workout, result);
          if (!termin || termin.date === null) return workout;
          if (planDateProblem(termin.date, getState().today)) return workout;
          if (workout.status !== 'planned' && workout.date !== termin.date) return workout;
          return moveWorkoutTo(workout, termin.date, entryLinkFields(termin));
        });
      }
    },
    () => undefined,
  );
  return result;
}

/** The Termin of a series now that a training of the day `on` belongs to. */
function terminOfSeries(seriesId: Id, on: ISODate, from: ISODate): MealPlanEntry | undefined {
  const data = getData();
  const series = data.activitySeries.find((candidate) => candidate.id === seriesId);
  return series && terminAfterChange(on, series, data.activitySeriesExceptions, from);
}

const trimmedNote = (note: string | undefined) => note?.trim() || undefined;

/** A Notiz as a plan entry's (spec 0071, REQ-011; spec 0162, REQ-004); throws the field's hint. */
function cleanNotes(notes: string | undefined): string | undefined {
  if (notes === undefined) return undefined;
  const check = checkEntryNotes(notes);
  if (!check.ok) throw new Error(check.error);
  return check.value;
}

/** The Notiz of a new series' first Termin (spec 0162, REQ-001); none without text or Termin. */
function firstNote(series: ActivitySeries, notes: string | undefined): SeriesNote[] {
  const on = notes === undefined ? undefined : firstSeriesDay(series);
  return notes === undefined || on === undefined
    ? []
    : [{ id: newId(), seriesId: series.id, on, notes }];
}

/**
 * "Einplanen" with a rhythm: a new series (AC-006, AC-007). A Notiz of the form goes to its first
 * Termin (spec 0162, REQ-001), in the same call. Throws the form's hint.
 */
export function createActivitySeries(draft: SeriesDraft): Id {
  checkDraft(draft);
  const notes = cleanNotes(draft.notes);
  return commit({ path: 'diff' }, () => {
    const { notes: _notes, ...plain } = draft;
    const series: ActivitySeries = { ...plain, id: newId(), note: trimmedNote(draft.note) };
    updateData((data) => ({
      ...data,
      activitySeries: [...data.activitySeries, series],
      seriesNotes: [...data.seriesNotes, ...firstNote(series, notes)],
    }));
    return series.id;
  });
}

/**
 * Spec 0162, REQ-001, REQ-003: the Notiz of the Termin `on` (its own day) of a series; emptied, the
 * Notiz is gone (AC-003). Throws the field's hint, "Die Serie gibt es nicht mehr." and OfflineError
 * before anything changes. Resolves once the server took it; rejects with "Die Serie gibt es nicht
 * mehr." when the series was deleted meanwhile (AC-012), so the window keeps the text. Nothing
 * changed resolves at once and sends nothing.
 */
export function setOccurrenceNotes(seriesId: Id, on: ISODate, notes: string): Promise<void> {
  const data = getData();
  if (!data.activitySeries.some((series) => series.id === seriesId)) throw new Error(SERIES_GONE);
  const value = cleanNotes(notes);
  const existing = seriesNoteOf(data.seriesNotes, seriesId, on);
  if (existing?.notes === value) return Promise.resolve();
  if (isOffline()) throw new OfflineError();
  const others = (current: SeriesNote[]) =>
    current.filter((note) => !(note.seriesId === seriesId && note.on === on));
  return commitConfirmed(
    {
      path: 'diff',
      maxDeletes: { activity_series_notes: 1 },
      rejectedMessage: seriesGone,
    },
    () =>
      updateData((current) => ({
        ...current,
        seriesNotes:
          value === undefined
            ? others(current.seriesNotes)
            : [
                ...others(current.seriesNotes),
                { id: existing?.id ?? newId(), seriesId, on, notes: value },
              ],
      })),
  ).catch((error: unknown) => {
    throw new Error(seriesGone(error) ?? WRITE_REJECTED_MESSAGE, { cause: error });
  });
}

function exceptionOf(seriesId: Id, on: ISODate): ActivitySeriesException | undefined {
  return getData().activitySeriesExceptions.find(
    (exception) => exception.seriesId === seriesId && exception.on === on,
  );
}

function putException(exception: ActivitySeriesException): void {
  updateData((data) => {
    const others = data.activitySeriesExceptions.filter((other) => other.id !== exception.id);
    return { ...data, activitySeriesExceptions: [...others, exception] };
  });
}

/** AC-008: "Termin absagen": only this Termin goes, the others stay. */
export function cancelOccurrence(seriesId: Id, on: ISODate): void {
  const existing = exceptionOf(seriesId, on);
  commit({ path: 'diff' }, () => putException({ id: existing?.id ?? newId(), seriesId, on }));
}

/** "Termin verschieben": this Termin on another day, optionally another Tageszeit and Uhrzeit. */
export function moveOccurrence(
  seriesId: Id,
  on: ISODate,
  to: { date: ISODate; slotId?: Id; startsAt?: TimeOfDay; endsAt?: TimeOfDay },
): void {
  const existing = exceptionOf(seriesId, on);
  commit({ path: 'diff' }, () =>
    putException({
      id: existing?.id ?? newId(),
      seriesId,
      on,
      movedTo: to.date,
      slotId: to.slotId,
      startsAt: to.startsAt,
      endsAt: to.endsAt,
    }),
  );
}

/**
 * The Termin `on` of a series as the plan entry it becomes, with the portions and variants of its
 * people; undefined once the series or the Termin is gone.
 */
function terminOf(seriesId: Id, on: ISODate): MealPlanEntry | undefined {
  const data = getData();
  const series = data.activitySeries.find((candidate) => candidate.id === seriesId);
  if (!series) return undefined;
  const existing = exceptionOf(seriesId, on);
  // The day it stands on, also one before its own (spec 0237, AC-006).
  const day = existing?.movedTo ?? on;
  const termin = seriesPlanEntries(
    [series],
    existing ? [existing] : [],
    day,
    day,
    data.seriesNotes,
  ).find((entry) => entry.series?.on === on);
  if (termin?.kind !== 'recipe' || !termin.recipeId) return termin;
  const split = splitForEaters(termin.recipeId, termin.eaterIds, termin.guests);
  // Without anyone "dabei" it stays the one portion the calendar shows.
  return split.portions > 0
    ? { ...termin, portions: split.portions, variants: split.variants }
    : termin;
}

/**
 * The plan entry behind an id the calendar shows: a stored one, or a Termin of a series under its
 * computed id (spec 0237, REQ-002).
 */
export function plannedEntryOf(id: Id): MealPlanEntry | undefined {
  const stored = getData().planEntries.find((entry) => entry.id === id);
  const key = stored ? undefined : parseSeriesEntryId(id);
  return stored ?? (key && terminOf(key.seriesId, key.on));
}

/**
 * addPlanEntry, also for "Reste" of a Termin of a series: that Termin becomes a plan entry in the
 * same call, so the leftovers have a dish to refer to (spec 0237, AC-016).
 */
export function addPlanEntryOf(input: PlanEntryInput): Id {
  const source = input.leftoversOfEntryId && parseSeriesEntryId(input.leftoversOfEntryId);
  if (!source) return addPlanEntry(input);
  return commit({ path: 'diff', maxDeletes: { activity_series_notes: 1 } }, () =>
    addPlanEntry({ ...input, leftoversOfEntryId: adoptOccurrence(source.seriesId, source.on) }),
  );
}

/**
 * Makes a Termin of a series a plan entry of its own and takes it out of the series, in one call:
 * what happens when it is rated, marked "Nicht gemacht" or put on the shopping list (spec 0071,
 * REQ-007; spec 0237, REQ-002: never as a step of its own). Returns the new entry's id.
 */
export function adoptOccurrence(seriesId: Id, on: ISODate, id: Id = newId()): Id {
  const data = getData();
  if (!data.activitySeries.some((candidate) => candidate.id === seriesId))
    throw new Error('Die Serie gibt es nicht mehr.');
  const termin = terminOf(seriesId, on);
  if (!termin) throw new Error('Diesen Termin gibt es nicht mehr.');
  const existing = exceptionOf(seriesId, on);
  const siblings = data.planEntries.filter(
    (entry) => entry.date === termin.date && entry.slotId === termin.slotId,
  );
  // Spec 0162, AC-004: the Notiz of the Termin goes to the entry.
  const note = seriesNoteOf(data.seriesNotes, seriesId, on);
  return commit({ path: 'diff', maxDeletes: { activity_series_notes: note ? 1 : 0 } }, () => {
    const { series: _series, ...plain } = termin;
    const entry: MealPlanEntry = {
      ...plain,
      id,
      sort: siblings.length,
    };
    updateData((current) => ({
      ...current,
      planEntries: [...current.planEntries, entry],
      seriesNotes: current.seriesNotes.filter((candidate) => candidate.id !== note?.id),
    }));
    putException({ id: existing?.id ?? newId(), seriesId, on });
    return entry.id;
  });
}

/** The other activity, recipe or restaurant in `changes`; another kind is refused (spec 0239). */
function targetOf(series: ActivitySeries, changes: SeriesChanges): SeriesChanges {
  if (changesSeriesKind(series, changes)) throw new Error('Die Serie behält ihre Art.');
  if (!changesSeriesTarget(series, changes)) return {};
  if (series.recipeId) return { recipeId: changes.recipeId };
  return series.restaurantId
    ? { restaurantId: changes.restaurantId }
    : { activityId: changes.activityId };
}

/** What the form of "Serie bearbeiten" may change on the Termin that becomes single. */
export type SingleChanges = Partial<
  Pick<
    MealPlanEntry,
    | 'slotId'
    | 'startsAt'
    | 'endsAt'
    | 'note'
    | 'notes'
    | 'eaterIds'
    | 'guests'
    | 'activityId'
    | 'recipeId'
    | 'restaurantId'
  >
>;

/**
 * Spec 0097, REQ-002: "Einmalig" in "Serie bearbeiten". The Termin of `on` becomes a plain entry
 * with the form's values; the series ends the day before (its earlier Termine and their stars
 * stay) or, with no Termin left before, goes; exceptions from `on` on go with it. One call.
 */
export function singleFromSeries(seriesId: Id, on: ISODate, changes: SingleChanges): Id {
  const data = getData();
  const series = data.activitySeries.find((candidate) => candidate.id === seriesId);
  if (!series) throw new Error('Die Serie gibt es nicht mehr.');
  const target = targetOf(series, changes);
  const own = data.activitySeriesExceptions.filter((exception) => exception.seriesId === seriesId);
  const existing = own.find((exception) => exception.on === on);
  const day = existing?.movedTo ?? on;
  const termin = seriesPlanEntries(
    [{ ...series, ...target }],
    existing ? [existing] : [],
    day,
    day,
    data.seriesNotes,
  ).find((entry) => entry.series?.on === on);
  if (!termin) throw new Error('Diesen Termin gibt es nicht mehr.');
  const endsOld = addDays(on, -1);
  const kept = own.filter((exception) => exception.on < on);
  const earlier =
    endsOld >= series.startsOn &&
    seriesPlanEntries([{ ...series, endsOn: endsOld }], kept, series.startsOn, endsOld).length > 0;
  const gone = own.filter((exception) => !kept.includes(exception));
  // Spec 0162, AC-004: the Notizen from this Termin on go (this one into the entry); without an
  // earlier Termin the series takes them all along (cascade, not sent).
  const goneNotes = data.seriesNotes.filter(
    (candidate) => candidate.seriesId === seriesId && candidate.on >= on,
  );
  const note = changes.note === undefined ? termin.note : changes.note.trim() || undefined;
  const notes = changes.notes === undefined ? termin.notes : cleanNotes(changes.notes);
  const eaterIds = changes.eaterIds ?? termin.eaterIds;
  const guests = changes.guests ?? termin.guests;
  const split =
    termin.kind === 'recipe' && termin.recipeId
      ? splitForEaters(termin.recipeId, eaterIds, guests)
      : undefined;
  const slotId = changes.slotId ?? termin.slotId;
  const siblings = data.planEntries.filter(
    (entry) => entry.date === termin.date && entry.slotId === slotId,
  );
  const change = () =>
    commit(
      {
        path: 'diff',
        maxDeletes: {
          activity_series: earlier ? 0 : 1,
          activity_series_exceptions: earlier ? gone.length : own.length,
          activity_series_notes: earlier ? goneNotes.length : 0,
        },
      },
      () => {
        const { series: _series, ...plain } = termin;
        const timed = plain.kind === 'restaurant' || plain.kind === 'activity';
        const entry: MealPlanEntry = {
          ...plain,
          id: newId(),
          slotId,
          note,
          notes,
          eaterIds,
          guests,
          startsAt: timed ? ('startsAt' in changes ? changes.startsAt : plain.startsAt) : undefined,
          endsAt: timed ? ('endsAt' in changes ? changes.endsAt : plain.endsAt) : undefined,
          portions: split?.portions ?? plain.portions,
          variants: split?.variants ?? [],
          sort: siblings.length,
        };
        updateData((current) => ({
          ...current,
          planEntries: [...current.planEntries, entry],
          activitySeries: earlier
            ? current.activitySeries.map((candidate) =>
                candidate.id === seriesId
                  ? {
                      ...candidate,
                      endsOn:
                        candidate.endsOn !== undefined && candidate.endsOn < endsOld
                          ? candidate.endsOn
                          : endsOld,
                    }
                  : candidate,
              )
            : current.activitySeries.filter((candidate) => candidate.id !== seriesId),
          activitySeriesExceptions: current.activitySeriesExceptions.filter((exception) =>
            earlier ? !gone.includes(exception) : exception.seriesId !== seriesId,
          ),
          seriesNotes: current.seriesNotes.filter((candidate) =>
            earlier ? !goneNotes.includes(candidate) : candidate.seriesId !== seriesId,
          ),
        }));
        return entry.id;
      },
    );
  return withTrainings(
    change,
    (workout) => workout.seriesId === seriesId && workout.occurrenceDate === on,
    (_workout, id) => getData().planEntries.find((entry) => entry.id === id),
  );
}

/** Takes back "absagen" or "verschieben": the Termin is as the rule gives it again. */
export function restoreOccurrence(seriesId: Id, on: ISODate): void {
  const existing = exceptionOf(seriesId, on);
  if (!existing) return;
  commit({ path: 'diff', maxDeletes: { activity_series_exceptions: 1 } }, () =>
    updateData((data) => ({
      ...data,
      activitySeriesExceptions: data.activitySeriesExceptions.filter(
        (exception) => exception.id !== existing.id,
      ),
    })),
  );
}

/**
 * AC-009: "Serie bearbeiten" changes the Termine from `today` on, or from a later Termin (spec 0239,
 * REQ-003); what is before keeps its values. A series that has not started is changed as a whole.
 * Throws when no Termin is left.
 */
export function editActivitySeries(id: Id, changes: SeriesChanges, today: ISODate): SeriesEditPlan {
  const data = getData();
  const series = data.activitySeries.find((candidate) => candidate.id === id);
  if (!series) throw new Error(NO_FUTURE);
  targetOf(series, changes);
  const clean: SeriesChanges = {
    ...changes,
    ...('note' in changes ? { note: trimmedNote(changes.note) } : {}),
  };
  checkDraft({ ...series, ...clean });
  const plan = planSeriesEdit(
    series,
    data.activitySeriesExceptions,
    clean,
    today,
    data.seriesNotes,
  );
  if (plan.kind === 'ended') throw new Error(NO_FUTURE);
  const replaced = plan.kind === 'replace';
  // A delete of a missing row is no error: deleted on another device, the series would come back as
  // `next`. The update before it is refused then (`row_not_found`), and nothing is written.
  const send: Extract<CommitSpec<unknown>, { path: 'diff' }>['send'] = replaced
    ? (transport, householdId, ops) =>
        transport.applyChanges(householdId, [
          {
            kind: 'patch',
            table: 'activity_series',
            id,
            changes: { ends_on: series.endsOn ?? null },
          },
          ...ops,
        ])
    : undefined;
  const change = () =>
    commit({ path: 'diff', maxDeletes: { activity_series: replaced ? 1 : 0 }, send }, () => {
      if (plan.kind === 'update') {
        updateData((current) => ({
          ...current,
          activitySeries: current.activitySeries.map((candidate) =>
            candidate.id === id ? { ...candidate, ...plan.changes } : candidate,
          ),
        }));
        return id;
      }
      const next = plan.next ? { ...plan.next, id: newId() } : undefined;
      if (plan.kind === 'split') {
        for (const on of plan.cancelOld) {
          putException({ id: exceptionOf(id, on)?.id ?? newId(), seriesId: id, on });
        }
        for (const exception of next ? plan.nextExceptions : []) {
          putException({ ...exception, id: newId(), seriesId: next?.id ?? id });
        }
      }
      const moved = new Set(plan.movedExceptionIds);
      const movedNotes = new Set(plan.movedNoteIds);
      updateData((current) => ({
        ...current,
        activitySeries: [
          ...(plan.kind === 'replace'
            ? current.activitySeries.filter((candidate) => candidate.id !== id)
            : current.activitySeries.map((candidate) =>
                candidate.id === id ? { ...candidate, endsOn: plan.endsOld } : candidate,
              )),
          ...(next ? [next] : []),
        ],
        activitySeriesExceptions: next
          ? current.activitySeriesExceptions.map((exception) =>
              moved.has(exception.id) ? { ...exception, seriesId: next.id } : exception,
            )
          : current.activitySeriesExceptions,
        // Spec 0162, AC-005: the Notizen of the Termine from today on go with them.
        seriesNotes: next
          ? current.seriesNotes.map((note) =>
              movedNotes.has(note.id) ? { ...note, seriesId: next.id } : note,
            )
          : current.seriesNotes,
      }));
      return next?.id;
    });
  withTrainings(
    change,
    ({ seriesId, occurrenceDate }) =>
      seriesId === id &&
      occurrenceDate !== null &&
      occurrenceDate >= today &&
      // The one of a Termin that stays in the old series stays with it.
      (plan.kind !== 'split' ||
        occurrenceDate > plan.endsOld ||
        plan.cancelOld.includes(occurrenceDate)),
    (workout, seriesId) =>
      seriesId === undefined || workout.occurrenceDate === null
        ? undefined
        : terminOfSeries(seriesId, workout.occurrenceDate, today),
  );
  return plan;
}

/**
 * "Serie löschen" (spec 0239): the Termine from today on go, the past ones stay with their Notizen.
 * A series without a past Termin, or with none from today on, goes as a whole. `keepPast`: the person
 * was told that the past stays; a series another device ended meanwhile is then left as it is.
 */
export function deleteActivitySeries(
  id: Id,
  today: ISODate,
  { keepPast = false }: { keepPast?: boolean } = {},
): void {
  const data = getData();
  const series = data.activitySeries.find((candidate) => candidate.id === id);
  if (!series) return;
  const plan = planSeriesEnd(series, data.activitySeriesExceptions, data.seriesNotes, today);
  if (plan.kind === 'delete') {
    if (keepPast && plan.past) return;
    commit({ path: 'diff', maxDeletes: { activity_series: 1 } }, () =>
      updateData((current) => ({
        ...current,
        activitySeries: current.activitySeries.filter((candidate) => candidate.id !== id),
        activitySeriesExceptions: current.activitySeriesExceptions.filter(
          (exception) => exception.seriesId !== id,
        ),
        seriesNotes: current.seriesNotes.filter((note) => note.seriesId !== id),
      })),
    );
    return;
  }
  const goneExceptions = new Set(plan.goneExceptionIds);
  const goneNotes = new Set(plan.goneNoteIds);
  commit(
    {
      path: 'diff',
      maxDeletes: {
        activity_series_exceptions: goneExceptions.size,
        activity_series_notes: goneNotes.size,
      },
    },
    () => {
      for (const on of plan.cancel) {
        putException({ id: exceptionOf(id, on)?.id ?? newId(), seriesId: id, on });
      }
      updateData((current) => ({
        ...current,
        activitySeries: current.activitySeries.map((candidate) =>
          candidate.id === id ? { ...candidate, endsOn: plan.endsOn } : candidate,
        ),
        activitySeriesExceptions: current.activitySeriesExceptions.filter(
          (exception) => !goneExceptions.has(exception.id),
        ),
        seriesNotes: current.seriesNotes.filter((note) => !goneNotes.has(note.id)),
      }));
    },
  );
}

/**
 * "Wiederholen" at a planned recipe, restaurant or activity (spec 0070, AC-050): a series from the
 * entry's day with its target, Tageszeit, time, Zusatz and who is there; the entry itself goes, in
 * one apply_changes call. An entry with PDFs stays with them, its day comes out of the series
 * (spec 0238, AC-006). Throws for an entry without a day or of another kind.
 */
export function repeatPlanEntry(entryId: Id, rule: ActivitySeries['rule'], endsOn?: ISODate): Id {
  const entry = getData().planEntries.find((candidate) => candidate.id === entryId);
  if (!entry) throw new Error('Den Eintrag gibt es nicht mehr.');
  if (entry.date === null)
    throw new Error('Ein vorgemerkter Eintrag hat keinen Tag zum Wiederholen.');
  const target =
    entry.kind === 'recipe' && entry.recipeId
      ? { recipeId: entry.recipeId }
      : entry.kind === 'restaurant' && entry.restaurantId
        ? { restaurantId: entry.restaurantId }
        : entry.kind === 'activity' && entry.activityId
          ? { activityId: entry.activityId }
          : undefined;
  if (!target) throw new Error('Nur Rezepte, Restaurants und Aktivitäten lassen sich wiederholen.');
  const draft: SeriesDraft = {
    ...target,
    rule,
    startsOn: entry.date,
    ...(endsOn ? { endsOn } : {}),
    slotId: entry.slotId,
    ...(entry.startsAt ? { startsAt: entry.startsAt } : {}),
    ...(entry.endsAt ? { endsAt: entry.endsAt } : {}),
    note: entry.note,
    eaterIds: entry.eaterIds,
    guests: entry.guests,
  };
  checkDraft(draft);
  const { date } = entry;
  if (entry.files?.length) {
    return commit({ path: 'diff' }, () => {
      const series: ActivitySeries = { ...draft, id: newId(), note: trimmedNote(draft.note) };
      updateData((data) => ({ ...data, activitySeries: [...data.activitySeries, series] }));
      if (isSeriesDay(series, date)) putException({ id: newId(), seriesId: series.id, on: date });
      return series.id;
    });
  }
  const change = () =>
    commit({ path: 'diff', maxDeletes: { meal_plan_entries: 1 } }, () => {
      const series: ActivitySeries = { ...draft, id: newId(), note: trimmedNote(draft.note) };
      updateData((data) => ({
        ...data,
        activitySeries: [...data.activitySeries, series],
        // Spec 0162, REQ-001: the Notiz goes along with the entry, to the first Termin.
        seriesNotes: [...data.seriesNotes, ...firstNote(series, entry.notes)],
        planEntries: data.planEntries.filter((candidate) => candidate.id !== entryId),
      }));
      return series.id;
    });
  return withTrainings(
    change,
    (workout) => workout.planEntryId === entryId,
    (_workout, seriesId) => terminOfSeries(seriesId, date, date),
  );
}
