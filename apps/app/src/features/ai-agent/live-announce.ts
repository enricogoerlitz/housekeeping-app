const MAX_LENGTH = 400;

interface AnnounceTurn {
  role: 'user' | 'assistant';
  text: string;
  status: string;
  loaded?: boolean;
}

/**
 * What the hidden live region says (Spec 0194, REQ-011, Y11-18): the text of the last answer, but
 * only once it is complete - never token by token while it streams, and not for a chat that was
 * just opened from "Verlauf".
 */
export function answerToAnnounce(turns: readonly AnnounceTurn[]): string | undefined {
  const last = turns[turns.length - 1];
  if (!last || last.role !== 'assistant' || last.status !== 'done' || last.loaded) return undefined;
  const text = last.text.trim();
  if (!text) return undefined;
  return text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH)}…` : text;
}
