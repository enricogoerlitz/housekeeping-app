import { compareTimestamps } from './sync-delta';
import { collapseSpaces } from './text';
import type { Id, SavedPrompt } from './types';

// Spec 0101: prompts of the AI Agent saved under a title, for the whole household.

export const SAVED_PROMPT_TITLE_MAX = 80;
export const SAVED_PROMPT_MAX = 8000;
/** The preview line never carries the whole prompt; the row cuts it to its width anyway. */
const PREVIEW_MAX = 160;

/** Characters the check constraints of `saved_prompts` refuse in both columns (line breaks aside). */
const INVISIBLE =
  /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
const LINE_BREAKS = /\r\n?|[\u2028\u2029]/g;

export interface SavedPromptDraft {
  title: string;
  prompt: string;
}

/** Characters as Postgres' `char_length` counts them (code points, not UTF-16 units). */
const length = (text: string): number => [...text].length;

/**
 * What is saved: the title trimmed on one line; the prompt as typed, with its line breaks at the
 * start and end too (review 07.12.: "schau dir das an:" and a blank line), only tabs as spaces. Both
 * without the invisible characters the database refuses.
 */
export function cleanSavedPromptDraft(draft: SavedPromptDraft): SavedPromptDraft {
  const title = draft.title
    .replace(LINE_BREAKS, ' ')
    .replace(/[\t\n\u000b\u000c]/g, ' ')
    .replace(INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim();
  const prompt = draft.prompt.replace(LINE_BREAKS, '\n').replace(/\t/g, ' ').replace(INVISIBLE, '');
  return { title, prompt };
}

/** AC-006: what keeps "Speichern" from sending, per field. */
export function savedPromptErrors(draft: SavedPromptDraft): { title?: string; prompt?: string } {
  const { title, prompt } = cleanSavedPromptDraft(draft);
  const errors: { title?: string; prompt?: string } = {};
  if (title === '') errors.title = 'Bitte einen Titel eintragen';
  else if (length(title) > SAVED_PROMPT_TITLE_MAX)
    errors.title = `Höchstens ${SAVED_PROMPT_TITLE_MAX} Zeichen`;
  if (prompt.trim() === '') errors.prompt = 'Bitte einen Prompt eintragen';
  // Like the constraint, char_length(btrim(prompt)): btrim drops only spaces at the ends.
  else if (length(prompt.replace(/^ +| +$/g, '')) > SAVED_PROMPT_MAX)
    errors.prompt = `Höchstens ${SAVED_PROMPT_MAX} Zeichen`;
  return errors;
}

/** REQ-002: the start of the prompt on one line, under its title. */
export function savedPromptPreview(prompt: string): string {
  return [...collapseSpaces(prompt)].slice(0, PREVIEW_MAX).join('');
}

/** Spec 0146: whether `member` pinned the prompt (pins are per person). */
export function isSavedPromptPinned(prompt: SavedPrompt, member: Id): boolean {
  return prompt.pins?.[member] !== undefined;
}

/**
 * AC-002: the prompts of a filter chip ('all', 'mine' or a member's id), by title. Spec 0146,
 * AC-009–AC-011: the ones `me` pinned come first, the latest pin first.
 */
export function filterSavedPrompts(
  prompts: readonly SavedPrompt[],
  filter: string,
  me: Id,
): SavedPrompt[] {
  const authorId = filter === 'mine' ? me : filter;
  const byTitle = (a: SavedPrompt, b: SavedPrompt) =>
    a.title.localeCompare(b.title, 'de', { sensitivity: 'base' });
  return prompts
    .filter((prompt) => filter === 'all' || prompt.authorId === authorId)
    .sort((a, b) => {
      const pinnedA = a.pins?.[me];
      const pinnedB = b.pins?.[me];
      if (pinnedA !== undefined && pinnedB !== undefined) {
        return compareTimestamps(pinnedB, pinnedA) || byTitle(a, b);
      }
      if (pinnedA !== undefined) return -1;
      if (pinnedB !== undefined) return 1;
      return byTitle(a, b);
    });
}

export interface SavedPromptFilter {
  /** 'all', 'mine' or the id of another member. */
  value: string;
  label: string;
}

/** AC-002: "Alle", "Meine" and one chip per other member of the household with her name. */
export function savedPromptFilters(
  memberIds: readonly Id[],
  me: Id,
  nameOf: (memberId: Id) => string,
): SavedPromptFilter[] {
  return [
    { value: 'all', label: 'Alle' },
    { value: 'mine', label: 'Meine' },
    ...memberIds
      .filter((memberId) => memberId !== me)
      .map((memberId) => ({ value: memberId, label: nameOf(memberId) || 'Mitglied' })),
  ];
}

/**
 * AC-003, AC-004: the prompt into the input field — an empty field takes it as it is, otherwise it
 * follows what stands there after a blank line.
 */
export function insertSavedPrompt(input: string, prompt: string): string {
  const before = input.trimEnd();
  return before.trim() === '' ? prompt : `${before}\n\n${prompt}`;
}
