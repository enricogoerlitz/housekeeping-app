// The rows of the agent's proposal cards as logic, so what a card says is tested here and the app
// only shows it: what a declined card names (spec 0214, REQ-010, K14-07) and the day a row of the
// drafts card shows around „Rückgängig“ (spec 0210, AC-010; spec 0214, REQ-011, C14-05).

/** A row of a card as it reads: „Kaiserschmarrn“, „Sa 26.12. · Mittag“. */
export interface CardRowLine {
  title: string;
  detail: string;
}

/** Up to this many row names stand in a declined card's line. */
const NAMED_ROWS = 2;

/**
 * What a declined card took back (K14-07): one row its name and day („Kaiserschmarrn · Sa 26.12. ·
 * Mittag“), several their first names and how many more; without rows the card's own title. The
 * agent's title alone („Samstagmittag“) did not say what was declined.
 */
export function declinedSubject(title: string, rows: readonly CardRowLine[]): string {
  const [first] = rows;
  if (!first) return title;
  if (rows.length === 1) return [first.title, first.detail].filter(Boolean).join(' · ');
  const names = rows
    .slice(0, NAMED_ROWS)
    .map((row) => row.title)
    .join(', ');
  const more = rows.length - NAMED_ROWS;
  return more > 0 ? `${names} und ${more} weitere` : names;
}

/**
 * The names of „Ablehnen“ and „Zurückholen“ for screen readers: the visible word first, then the
 * subject („Ablehnen: Milch, Eier“), never „Einkaufszettel übernehmen ablehnen“ (K14-07).
 */
export function declineLabels(subject: string): { decline: string; undecline: string } {
  return { decline: `Ablehnen: ${subject}`, undecline: `Zurückholen: ${subject}` };
}

/** A row of the drafts card (spec 0123) from the tap on. */
export type DraftRowState =
  | { phase: 'open'; selected: boolean }
  /** `detail`: the day the dialog saved, when it differs from the draft's (spec 0193, AC-016). */
  | { phase: 'done'; detail?: string }
  | { phase: 'failed'; reason: string }
  /** Spec 0210, AC-010 (K13-03): the day the dialog saved stays the day taken back. */
  | { phase: 'undone'; detail?: string };

/** „Rückgängig“ of the card: every written row is taken back with the day it was saved on. */
export function undoneDraftRows(states: readonly DraftRowState[]): DraftRowState[] {
  return states.map((state) =>
    state.phase === 'done' ? { phase: 'undone', detail: state.detail } : state,
  );
}

/** The day a row shows: the one the dialog saved, also once taken back, else the draft's. */
export function draftRowDetail(state: DraftRowState, drafted: string): string {
  return (state.phase === 'done' || state.phase === 'undone') && state.detail
    ? state.detail
    : drafted;
}

/**
 * Spec 0204, AC-009 (K12-05): the agent's head names the drafted day („Lasagne am Donnerstag“);
 * once the dialog saved another day, before or after „Rückgängig“, it would contradict the row.
 */
export function draftSavedOtherDay(
  states: readonly DraftRowState[],
  drafted: readonly (string | undefined)[],
): boolean {
  return states.some(
    (state, index) =>
      (state.phase === 'done' || state.phase === 'undone') &&
      state.detail !== undefined &&
      state.detail !== '' &&
      state.detail !== drafted[index],
  );
}

/**
 * Spec 0216 (K15-01): a row of a card from "Verlauf". The card does not know whether it was
 * applied, so it says what was proposed, not what the household has now.
 */
export function proposedLine(detail: string): string {
  return detail ? `Vorgeschlagen: ${detail}` : 'Vorgeschlagen';
}
