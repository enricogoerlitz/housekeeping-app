// Series of activities (spec 0041, REQ-003): planned with a rhythm, single Termine cancelled or
// moved, "Serie bearbeiten" for the Termine from today on. All on the diff path: one
// apply_changes call per command, so ending the old series, starting the new one and moving its
// exceptions happen together or not at all.
import {
  addDays,
  checkEntryNotes,
  planSeriesEdit,
  seriesPlanEntries,
  seriesDraftProblem,
  SeriesReminderSchema,
  type ActivitySeries,
  type ActivitySeriesException,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type SeriesChanges,
  type SeriesEditPlan,
  type TimeOfDay,
} from '@housekeeping/core';

import { splitForEaters } from './commands-plan';
import { commit, getData, newId, updateData } from './store';

export type SeriesDraft = Omit<ActivitySeries, 'id'>;

const NO_FUTURE = 'Die Serie hat keine Termine mehr.';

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

const trimmedNote = (note: string | undefined) => note?.trim() || undefined;

/** The Notiz of a series as a plan entry's (spec 0119, REQ-002); throws the field's hint. */
function cleanNotes(notes: string | undefined): string | undefined {
  if (notes === undefined) return undefined;
  const check = checkEntryNotes(notes);
  if (!check.ok) throw new Error(check.error);
  return check.value;
}

/** "Einplanen" with a rhythm: a new series (AC-006, AC-007). Throws the form's hint. */
export function createActivitySeries(draft: SeriesDraft): Id {
  checkDraft(draft);
  const notes = cleanNotes(draft.notes);
  return commit({ path: 'diff' }, () => {
    const series: ActivitySeries = {
      ...draft,
      id: newId(),
      note: trimmedNote(draft.note),
      ...(notes === undefined ? {} : { notes }),
    };
    updateData((data) => ({ ...data, activitySeries: [...data.activitySeries, series] }));
    return series.id;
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
 * Spec 0071, REQ-007: "Übernehmen" makes a Termin of a recipe or restaurant series a real plan
 * entry (shopping list, history and "Wie war's?" see it from then on) and takes it out of the
 * series, in one call. Returns the new entry's id.
 */
export function adoptOccurrence(seriesId: Id, on: ISODate): Id {
  const data = getData();
  const series = data.activitySeries.find((candidate) => candidate.id === seriesId);
  if (!series) throw new Error('Die Serie gibt es nicht mehr.');
  const existing = exceptionOf(seriesId, on);
  const termin = seriesPlanEntries(
    [series],
    existing ? [existing] : [],
    on,
    existing?.movedTo ?? on,
  ).find((entry) => entry.series?.on === on);
  if (!termin) throw new Error('Diesen Termin gibt es nicht mehr.');
  const split =
    termin.kind === 'recipe' && termin.recipeId
      ? splitForEaters(termin.recipeId, termin.eaterIds, termin.guests)
      : undefined;
  const siblings = data.planEntries.filter(
    (entry) => entry.date === termin.date && entry.slotId === termin.slotId,
  );
  return commit({ path: 'diff' }, () => {
    const { series: _series, ...plain } = termin;
    const entry: MealPlanEntry = {
      ...plain,
      id: newId(),
      portions: split?.portions ?? termin.portions,
      variants: split?.variants ?? [],
      sort: siblings.length,
    };
    updateData((current) => ({ ...current, planEntries: [...current.planEntries, entry] }));
    putException({ id: existing?.id ?? newId(), seriesId, on });
    return entry.id;
  });
}

/** What the form of "Serie bearbeiten" may change on the Termin that becomes single. */
export type SingleChanges = Partial<
  Pick<MealPlanEntry, 'slotId' | 'startsAt' | 'endsAt' | 'note' | 'notes' | 'eaterIds' | 'guests'>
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
  const own = data.activitySeriesExceptions.filter((exception) => exception.seriesId === seriesId);
  const existing = own.find((exception) => exception.on === on);
  const termin = seriesPlanEntries(
    [series],
    existing ? [existing] : [],
    on,
    existing?.movedTo ?? on,
  ).find((entry) => entry.series?.on === on);
  if (!termin) throw new Error('Diesen Termin gibt es nicht mehr.');
  const endsOld = addDays(on, -1);
  const kept = own.filter((exception) => exception.on < on);
  const earlier =
    endsOld >= series.startsOn &&
    seriesPlanEntries([{ ...series, endsOn: endsOld }], kept, series.startsOn, endsOld).length > 0;
  const gone = own.filter((exception) => !kept.includes(exception));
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
  return commit(
    {
      path: 'diff',
      maxDeletes: {
        activity_series: earlier ? 0 : 1,
        activity_series_exceptions: earlier ? gone.length : own.length,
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
      }));
      return entry.id;
    },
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
 * AC-009: "Serie bearbeiten" changes the Termine from today on; the past keeps its values. A
 * series that has not started is changed as a whole. Throws when no Termin is left.
 */
export function editActivitySeries(id: Id, changes: SeriesChanges, today: ISODate): SeriesEditPlan {
  const data = getData();
  const series = data.activitySeries.find((candidate) => candidate.id === id);
  if (!series) throw new Error(NO_FUTURE);
  const clean: SeriesChanges = {
    ...changes,
    ...('note' in changes ? { note: trimmedNote(changes.note) } : {}),
    // Spec 0119, REQ-002: an emptied Notiz removes it.
    ...('notes' in changes ? { notes: cleanNotes(changes.notes) } : {}),
  };
  checkDraft({ ...series, ...clean });
  const plan = planSeriesEdit(series, data.activitySeriesExceptions, clean, today);
  if (plan.kind === 'ended') throw new Error(NO_FUTURE);
  commit({ path: 'diff' }, () => {
    if (plan.kind === 'update') {
      updateData((current) => ({
        ...current,
        activitySeries: current.activitySeries.map((candidate) =>
          candidate.id === id ? { ...candidate, ...plan.changes } : candidate,
        ),
      }));
      return;
    }
    const next = plan.next ? { ...plan.next, id: newId() } : undefined;
    const moved = new Set(plan.movedExceptionIds);
    updateData((current) => ({
      ...current,
      activitySeries: [
        ...current.activitySeries.map((candidate) =>
          candidate.id === id ? { ...candidate, endsOn: plan.endsOld } : candidate,
        ),
        ...(next ? [next] : []),
      ],
      activitySeriesExceptions: next
        ? current.activitySeriesExceptions.map((exception) =>
            moved.has(exception.id) ? { ...exception, seriesId: next.id } : exception,
          )
        : current.activitySeriesExceptions,
    }));
  });
  return plan;
}

/** "Serie löschen": every Termin goes, past ones too; its exceptions go with it. */
export function deleteActivitySeries(id: Id): void {
  commit({ path: 'diff', maxDeletes: { activity_series: 1 } }, () =>
    updateData((data) => ({
      ...data,
      activitySeries: data.activitySeries.filter((series) => series.id !== id),
      activitySeriesExceptions: data.activitySeriesExceptions.filter(
        (exception) => exception.seriesId !== id,
      ),
    })),
  );
}

/**
 * "Wiederholen" at a planned recipe, restaurant or activity (spec 0070, AC-050): a series from the
 * entry's day with its target, Tageszeit, time, Zusatz and who is there; the entry itself goes, in
 * one apply_changes call. Throws for an entry without a day or of another kind.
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
    // Spec 0119, REQ-002: the Notiz goes along with the entry.
    ...(entry.notes ? { notes: entry.notes } : {}),
    eaterIds: entry.eaterIds,
    guests: entry.guests,
  };
  checkDraft(draft);
  return commit({ path: 'diff', maxDeletes: { meal_plan_entries: 1 } }, () => {
    const series: ActivitySeries = { ...draft, id: newId(), note: trimmedNote(draft.note) };
    updateData((data) => ({
      ...data,
      activitySeries: [...data.activitySeries, series],
      planEntries: data.planEntries.filter((candidate) => candidate.id !== entryId),
    }));
    return series.id;
  });
}
