import { useCallback, useState } from 'react';

// Spec 0178, REQ-003 (S7-05): what was typed and not sent, per key, while the app runs.
const drafts = new Map<string, string>();

/**
 * A text field's text that outlives its page: "Kommentar schreiben" of a restaurant still holds
 * what was typed when the page opens again, until it is sent (set to '') or the app reloads.
 */
export function useKeptDraft(key: string): [string, (text: string) => void] {
  const [shown, setShown] = useState({ key, text: drafts.get(key) ?? '' });
  // Another page in the same place (a parameter changed): its own text.
  const current = shown.key === key ? shown : { key, text: drafts.get(key) ?? '' };
  if (current !== shown) setShown(current);
  const set = useCallback(
    (text: string) => {
      if (text === '') drafts.delete(key);
      else drafts.set(key, text);
      setShown({ key, text });
    },
    [key],
  );
  return [current.text, set];
}
