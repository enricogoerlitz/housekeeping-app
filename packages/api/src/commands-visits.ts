// "Besuchsbewertung" (spec 0079): the stars of one plan entry, per person over their own RPC. The
// first rating is taken over to the recipe, restaurant or activity (core withVisitRating, the same
// rule as set_visit_rating). A Termin of a series becomes a plan entry on the way.
import {
  canRateVisit,
  checkComment,
  isHalfStar,
  VISIT_COMMENT_MAX,
  ratedTargetId,
  withVisitRating,
  type Id,
  type MealPlanEntry,
  type RatedItem,
} from '@housekeeping/core';

import { sendable } from './changes';
import { adoptOccurrence } from './commands-activity-series';
import { updatePlanEntry } from './commands-plan';
import { INVALID_STARS } from './commands-restaurants';
import { commit, getData, getState, nowISO, snapshot, updateData } from './store';
import { TransportError, type ChangeOp } from './transport';

const NOT_THERE = 'Das kannst du nicht bewerten.';
const VISIT_CHANGED =
  'Der Eintrag wurde zwischendurch geändert – bitte schau noch einmal und bewerte dann';

const rejectedMessage = (error: unknown) =>
  error instanceof TransportError && error.code === 'visit_changed' ? VISIT_CHANGED : undefined;

/** The tables adoptOccurrence writes; the rest of the change is set_visit_rating's. */
const ADOPT_TABLES = new Set([
  'meal_plan_entries',
  'activity_series_exceptions',
  'activity_series_notes',
]);

/** Shows the stars at the entry and, when they are taken over, at its recipe or place. */
function applyVisitRating(entryId: Id, stars: number | null): void {
  const me = getState().currentMemberId;
  updateData((data) => {
    const entry = data.planEntries.find((candidate) => candidate.id === entryId);
    if (!entry) return data;
    const target = ratedTargetId(entry);
    let rated = entry;
    const rate = <T extends RatedItem & { ratedAt?: Record<Id, string> }>(items: T[]): T[] =>
      items.map((item) => {
        if (item.id !== target) return item;
        const next = withVisitRating(item, entry, me, stars);
        rated = next.entry;
        if (next.item === item) return item;
        return { ...next.item, ratedAt: { ...item.ratedAt, [me]: nowISO() } };
      });
    const next = {
      ...data,
      recipes: entry.kind === 'recipe' ? rate(data.recipes) : data.recipes,
      restaurants: entry.kind === 'restaurant' ? rate(data.restaurants) : data.restaurants,
      activities: entry.kind === 'activity' ? rate(data.activities) : data.activities,
    };
    return {
      ...next,
      planEntries: data.planEntries.map((candidate) =>
        candidate.id === entryId ? rated : candidate,
      ),
    };
  });
}

/**
 * Rates one visit for the signed-in member, or takes the stars back with null (REQ-001, REQ-005).
 * Throws before sending: stars outside the half steps, a visit she cannot rate (later, "Nicht
 * gemacht", not among the eaters) and OfflineError. A Termin of a series is taken over as a plan
 * entry in the same call (Entscheidung 5). Returns "Rückgängig": the stars of before (review
 * 03.12., finding 17).
 */
export function rateVisit(entry: MealPlanEntry, stars: number | null): () => void {
  return rateOne(entry, stars).undo;
}

/**
 * The window of "Wie war's?" (spec 0098, REQ-002, AC-006): rates the visit, then sets the comment
 * beside the new stars (a Termin of a series as the plan entry it became); an empty comment adds
 * none. Throws before sending, like rateVisit and for a comment too long. Returns "Rückgängig" of
 * the stars, which takes the comment along.
 */
export function rateVisitWithComment(
  entry: MealPlanEntry,
  stars: number,
  comment: string,
): () => void {
  const check = checkComment(comment, VISIT_COMMENT_MAX);
  if (!check.ok) throw new Error(check.error);
  return rateOne(entry, stars, check.value).undo;
}

/** Shows the own comment of a visit; undefined removes it. */
function applyVisitComment(entryId: Id, comment: string | undefined): void {
  const me = getState().currentMemberId;
  updateData((data) => ({
    ...data,
    planEntries: data.planEntries.map((candidate) => {
      if (candidate.id !== entryId) return candidate;
      const { [me]: _old, ...others } = candidate.comments ?? {};
      return {
        ...candidate,
        comments: comment === undefined ? others : { ...others, [me]: comment },
      };
    }),
  }));
}

/**
 * The stars of one visit, and with `comment` (spec 0098, REQ-002) the comment in the same call, so
 * both are one transaction on the server.
 */
function rateOne(
  entry: MealPlanEntry,
  stars: number | null,
  comment?: string,
): { undo: () => void; entryId: Id } {
  const { currentMemberId: me, today } = getState();
  if (stars !== null) {
    if (!isHalfStar(stars)) throw new Error(INVALID_STARS);
    if (!canRateVisit(entry, me, today)) throw new Error(NOT_THERE);
  }
  const target = { kind: entry.kind, id: ratedTargetId(entry) ?? null };
  if (entry.series) {
    if (stars === null) return { undo: () => undefined, entryId: entry.id };
    const { seriesId, on } = entry.series;
    const adopted = commit(
      {
        path: 'rpc',
        send: (transport, { householdId, ops, result }) =>
          transport.rateOccurrence(
            householdId,
            sendable(ops.filter((op) => ADOPT_TABLES.has(op.table))) as ChangeOp[],
            result,
            stars,
            target,
            ...(comment === undefined ? [] : [comment]),
          ),
        rejectedMessage,
      },
      () => {
        const id = adoptOccurrence(seriesId, on);
        applyVisitRating(id, stars);
        if (comment !== undefined) applyVisitComment(id, comment);
        return id;
      },
    );
    return {
      undo: () => {
        const taken = getData().planEntries.find((candidate) => candidate.id === adopted);
        if (taken) rateVisit(taken, null);
      },
      entryId: adopted,
    };
  }
  const before = getData().planEntries.find((candidate) => candidate.id === entry.id);
  const previous = before?.ratings?.[me] ?? null;
  // Taking the stars back takes the comment too; "Rückgängig" brings it back (spec 0119, REQ-004).
  const previousComment = previous === null ? undefined : before?.comments?.[me];
  commit(
    {
      path: 'rpc',
      send: (transport) =>
        comment === undefined
          ? transport.setVisitRating(entry.id, stars, target)
          : transport.setVisitRating(entry.id, stars, target, comment),
      inverse: (transport) => transport.setVisitRating(entry.id, previous, target),
      rejectedMessage,
    },
    () => {
      applyVisitRating(entry.id, stars);
      if (comment !== undefined) applyVisitComment(entry.id, comment);
    },
  );
  return {
    undo: () => {
      const current = getData().planEntries.find((candidate) => candidate.id === entry.id);
      if (!current) return;
      if (previous !== null && stars === null && previousComment !== undefined) {
        rateOne(current, previous, previousComment);
      } else rateVisit(current, previous);
    },
    entryId: entry.id,
  };
}

/**
 * "Nicht gemacht" in "Wie war's?": marks the entry; a Termin of a series becomes a plan entry that
 * did not happen, so it stays in the calendar. Returns "Rückgängig".
 */
export function markVisitNotDone(entry: MealPlanEntry): () => void {
  const { series } = entry;
  if (!series) {
    updatePlanEntry(entry.id, { notDone: true });
    return () => updatePlanEntry(entry.id, { notDone: false });
  }
  const undo = snapshot();
  // The Notiz of the Termin goes over to the entry (spec 0162, AC-004).
  commit({ path: 'diff', maxDeletes: { activity_series_notes: 1 } }, () => {
    updatePlanEntry(adoptOccurrence(series.seriesId, series.on), { notDone: true });
  });
  return undo;
}
