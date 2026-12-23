import { formatShortDate, weekdayShort, addDays } from './dates';
import { normalizePastedLines, type FieldCheck } from './entry-edit';
import { householdClock } from './reminder';
import type { Id, ISODate, ItemComment, MealPlanEntry } from './types';
import { ratedTargetId, type RatableKind } from './visit-ratings';

// Spec 0098 "Kommentare": a comment beside the own stars of a visit (visit_ratings.comment) and any
// number written at a recipe, restaurant or activity (item_comments). Plain text with line breaks.

/** visit_ratings_comment_valid and trip_ratings_comment_valid (spec 0098, 0099). */
export const VISIT_COMMENT_MAX = 1000;
/** item_comments_text_valid (spec 0098, REQ-003). */
export const ITEM_COMMENT_MAX = 2000;

// The checks of the database: control characters and the invisible or direction-changing ones,
// the line break allowed.
const CONTROL_BUT_NEWLINE =
  /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;

/** The text of a comment (AC-005): trimmed, several lines; empty is none. */
export function checkComment(input: string, max: number): FieldCheck {
  const value = normalizePastedLines(input).trim();
  if (value === '') return { ok: true, value: undefined };
  if (CONTROL_BUT_NEWLINE.test(value)) return { ok: false, error: 'Ohne Steuerzeichen' };
  if ([...value].length > max) return { ok: false, error: `Höchstens ${max} Zeichen` };
  return { ok: true, value };
}

/** Only the author edits a comment (AC-011); nobody one of a member who left (spec 0109, AC-003). */
export function canChangeComment(comment: Pick<ItemComment, 'authorId'>, memberId: Id): boolean {
  return comment.authorId !== '' && comment.authorId === memberId;
}

/**
 * Deleting: the own comment by its author (spec 0098, AC-010, AC-011), one of a member who left by
 * every current member (spec 0109, AC-001), as item_comments_delete allows.
 */
export function canDeleteComment(comment: Pick<ItemComment, 'authorId'>, memberId: Id): boolean {
  if (memberId === '') return false;
  return comment.authorId === '' || comment.authorId === memberId;
}

function dateLabel(date: ISODate, today: ISODate): string {
  const year = date.slice(0, 4) === today.slice(0, 4) ? '' : date.slice(0, 4);
  return `${weekdayShort(date)} ${formatShortDate(date)}${year}`;
}

/** "heute", "gestern", otherwise "Do 3.12." (Entscheidung 3), in the household's time zone. */
export function commentTimeLabel(timestamp: string, today: ISODate, timeZone: string): string {
  const date = householdClock(new Date(timestamp), timeZone).date;
  if (date === today) return 'heute';
  if (date === addDays(today, -1)) return 'gestern';
  return dateLabel(date, today);
}

/** One line of "Kommentare" at an item. */
export interface CommentLine {
  key: string;
  /** '' when the author left the household. */
  authorId: Id;
  text: string;
  /** "heute", "gestern", "Do 3.12." for a direct comment; "Besuch am Sa 5.12." for a visit's, "Gekocht am …" for a recipe's. */
  when: string;
  /** The author's stars of the visit (visit comments only). */
  stars?: number;
  edited: boolean;
  /** The direct comment, for "Bearbeiten" and "Löschen" by its author. */
  comment?: ItemComment;
  /** The visit of a visit comment. */
  entry?: MealPlanEntry;
}

function commentTarget(comment: ItemComment, kind: RatableKind): Id | undefined {
  if (kind === 'recipe') return comment.recipeId;
  if (kind === 'restaurant') return comment.restaurantId;
  return comment.activityId;
}

/**
 * "Kommentare" of one recipe, restaurant or activity (REQ-004): the direct ones and those of its
 * visits together, newest first; a visit's comment by the day of the visit, with the stars of its
 * author ("Besuch am Sa 5.12. · ★ 4").
 */
export function itemCommentLines(input: {
  kind: RatableKind;
  itemId: Id;
  comments: readonly ItemComment[];
  entries: readonly MealPlanEntry[];
  today: ISODate;
  timeZone: string;
}): CommentLine[] {
  const { today, timeZone } = input;
  const lines: { sort: string; line: CommentLine }[] = [];
  for (const comment of input.comments) {
    if (commentTarget(comment, input.kind) !== input.itemId) continue;
    const clock = householdClock(new Date(comment.createdAt), timeZone);
    lines.push({
      sort: `${clock.date} ${clock.time}`,
      line: {
        key: comment.id,
        authorId: comment.authorId,
        text: comment.text,
        when: commentTimeLabel(comment.createdAt, today, timeZone),
        // Leaving empties the author and so moves updated_at; that is no edit (spec 0109).
        edited:
          comment.authorId !== '' && Date.parse(comment.updatedAt) > Date.parse(comment.createdAt),
        comment,
      },
    });
  }
  for (const entry of input.entries) {
    if (entry.kind !== input.kind || ratedTargetId(entry) !== input.itemId) continue;
    if (entry.date === null) continue;
    for (const [memberId, text] of Object.entries(entry.comments ?? {})) {
      const stars = entry.ratings?.[memberId];
      if (stars === undefined) continue;
      lines.push({
        // Below the direct comments of that day.
        sort: `${entry.date} `,
        line: {
          key: `${entry.id}:${memberId}`,
          authorId: memberId,
          text,
          // Spec 0208, REQ-005 (L13-05): a recipe was cooked that day, not visited.
          when: `${input.kind === 'recipe' ? 'Gekocht' : 'Besuch'} am ${dateLabel(entry.date, today)}`,
          stars,
          edited: false,
          entry,
        },
      });
    }
  }
  return lines
    .sort((a, b) => (a.sort < b.sort ? 1 : a.sort > b.sort ? -1 : 0))
    .map(({ line }) => line);
}

/**
 * Spec 0178, REQ-004 (S7-06): whether "Abbrechen" of a comment field drops something typed; only
 * spaces around the text are no change.
 */
export function commentChanged(text: string, initial: string | undefined): boolean {
  return normalizePastedLines(text).trim() !== normalizePastedLines(initial ?? '').trim();
}

/**
 * Spec 0220 (Z15-02): the hint when the page a comment was typed under is deleted elsewhere: the
 * text went with it and is named word for word, so it can be typed again (like spec 0207, REQ-014
 * for items and spec 0213, REQ-002 for chores). Nothing typed: no hint, the page says it is gone.
 */
export function commentLostMessage(title: string, typed: string | undefined): string | undefined {
  const kept = typed?.trim();
  return kept ? `„${title}“ wurde gelöscht. Nicht gespeichert: „${kept}“` : undefined;
}
