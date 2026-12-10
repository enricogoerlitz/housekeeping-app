// "Kommentare" (spec 0098): the comment beside the own stars of a visit over its own RPC
// (set_visit_comment), and comments written at a recipe, restaurant or activity as rows of
// item_comments (apply_changes; the server sets the author, only she changes or deletes them).
import {
  canChangeComment,
  canDeleteComment,
  checkComment,
  ITEM_COMMENT_MAX,
  VISIT_COMMENT_MAX,
  type Id,
  type ItemComment,
  type MealPlanEntry,
  type RatableKind,
} from '@housekeeping/core';

import { commit, getData, getState, newId, nowISO, updateData } from './store';

const EMPTY = 'Schreib etwas, bevor du sendest.';
const GONE = 'Diesen Kommentar gibt es nicht mehr.';
const NOT_YOURS = 'Nur wer ihn geschrieben hat, kann den Kommentar ändern.';
const NO_STARS = 'Kommentieren kannst du, sobald du Sterne gegeben hast.';

/** The recipe (also a collection), restaurant or activity a comment is written at. */
export interface CommentTarget {
  kind: RatableKind;
  id: Id;
}

function cleanText(text: string, max: number): string | undefined {
  const check = checkComment(text, max);
  if (!check.ok) throw new Error(check.error);
  return check.value;
}

function targetFields(
  target: CommentTarget,
): Pick<ItemComment, 'recipeId' | 'restaurantId' | 'activityId'> {
  if (target.kind === 'recipe') return { recipeId: target.id };
  if (target.kind === 'restaurant') return { restaurantId: target.id };
  return { activityId: target.id };
}

/**
 * "Kommentar schreiben" (REQ-003, AC-008): a new comment of the signed-in member at the item,
 * shown at once. Throws before sending: empty, too long, control characters, OfflineError.
 * Returns its id.
 */
export function addItemComment(target: CommentTarget, text: string): Id {
  const value = cleanText(text, ITEM_COMMENT_MAX);
  if (value === undefined) throw new Error(EMPTY);
  const me = getState().currentMemberId;
  return commit({ path: 'diff' }, () => {
    const id = newId();
    const now = nowISO();
    const comment: ItemComment = {
      id,
      ...targetFields(target),
      authorId: me,
      text: value,
      createdAt: now,
      updatedAt: now,
    };
    updateData((data) => ({ ...data, itemComments: [...data.itemComments, comment] }));
    return id;
  });
}

function ownComment(id: Id): ItemComment {
  const comment = getData().itemComments.find((candidate) => candidate.id === id);
  if (!comment) throw new Error(GONE);
  if (!canChangeComment(comment, getState().currentMemberId)) throw new Error(NOT_YOURS);
  return comment;
}

/**
 * "Bearbeiten" of an own comment (AC-009): the new text at once; "bearbeitet" once the server set
 * its updated_at (a diff never writes it).
 */
export function updateItemComment(id: Id, text: string): void {
  const comment = ownComment(id);
  const value = cleanText(text, ITEM_COMMENT_MAX);
  if (value === undefined) throw new Error(EMPTY);
  if (value === comment.text) return;
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      itemComments: data.itemComments.map((candidate) =>
        candidate.id === id ? { ...candidate, text: value } : candidate,
      ),
    })),
  );
}

/**
 * "Löschen" of an own comment (AC-010) or one of a member who left (spec 0109, AC-001), after the
 * question in the app.
 */
export function deleteItemComment(id: Id): void {
  const comment = getData().itemComments.find((candidate) => candidate.id === id);
  if (!comment) throw new Error(GONE);
  if (!canDeleteComment(comment, getState().currentMemberId)) throw new Error(NOT_YOURS);
  commit({ path: 'diff', maxDeletes: { item_comments: 1 } }, () =>
    updateData((data) => ({
      ...data,
      itemComments: data.itemComments.filter((candidate) => candidate.id !== id),
    })),
  );
}

/**
 * The comment beside the own stars of a visit (REQ-001, AC-001); empty removes it. Throws before
 * sending without own stars (AC-002), when too long (AC-005) and offline.
 */
export function setVisitComment(entry: Pick<MealPlanEntry, 'id'>, text: string): void {
  const value = cleanText(text, VISIT_COMMENT_MAX);
  const me = getState().currentMemberId;
  const current = getData().planEntries.find((candidate) => candidate.id === entry.id);
  if (current?.ratings?.[me] === undefined) throw new Error(NO_STARS);
  const previous = current.comments?.[me] ?? null;
  if ((value ?? null) === previous) return;
  commit(
    {
      path: 'rpc',
      send: (transport) => transport.setVisitComment(entry.id, value ?? null),
      inverse: (transport) => transport.setVisitComment(entry.id, previous),
    },
    () =>
      updateData((data) => ({
        ...data,
        planEntries: data.planEntries.map((candidate) => {
          if (candidate.id !== entry.id) return candidate;
          const { [me]: _old, ...others } = candidate.comments ?? {};
          return {
            ...candidate,
            comments: value === undefined ? others : { ...others, [me]: value },
          };
        }),
      })),
  );
}
