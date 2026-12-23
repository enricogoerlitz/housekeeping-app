import { useCallback, useState } from 'react';

// Spec 0178, REQ-003 (S7-05): what was typed and not sent, per key, while the app runs.
const drafts = new Map<string, string>();

/**
 * A text field's text that outlives its page: "Kommentar schreiben" of a restaurant still holds
 * what was typed when the page opens again, until it is sent (set to ''), the app reloads or the user signs out.
 */
export function useKeptDraft(
  key: string,
): [string, (text: string | ((current: string) => string)) => void] {
  const [shown, setShown] = useState({ key, text: drafts.get(key) ?? '' });
  // Another page in the same place (a parameter changed): its own text.
  const current = shown.key === key ? shown : { key, text: drafts.get(key) ?? '' };
  if (current !== shown) setShown(current);
  const set = useCallback(
    (next: string | ((current: string) => string)) => {
      // Spec 0203, REQ-010 (T12-05): from the text kept, so several updates in one go add up.
      const text = typeof next === 'function' ? next(drafts.get(key) ?? '') : next;
      if (text === '') drafts.delete(key);
      else drafts.set(key, text);
      setShown({ key, text });
    },
    [key],
  );
  return [current.text, set];
}

/**
 * Spec 0187, REQ-001 (C10-02): signing out does not reload the page, so the texts go here, like
 * every other store of the device; the next account starts with empty fields.
 */
export function forgetKeptDrafts(): void {
  drafts.clear();
}

/**
 * Spec 0224, REQ-002: the page goes on under another key (a chat handed over to a new one): the
 * text kept under `from` goes along. Nothing typed leaves what stands under `to`.
 */
export function moveKeptDraft(from: string, to: string): void {
  const text = drafts.get(from);
  if (text === undefined) return;
  drafts.delete(from);
  drafts.set(to, text);
}

/**
 * Spec 0220 (Z15-02): the text kept under `key`, taken out: the page it belonged to is gone, so
 * its hint names the text once and the field does not bring it back.
 */
export function takeKeptDraft(key: string): string | undefined {
  const text = drafts.get(key);
  drafts.delete(key);
  return text;
}
