import {
  assignmentLabel,
  choreDayLabel,
  choreTurnText,
  recurrenceLabel,
  type Chore,
  type ChoreAway,
  type ChoreEvent,
  type ISODate,
} from '@housekeeping/core';
import type { IconName } from '@housekeeping/ui';

/** "Aufwand leicht", "mittel", "groß", like the choice in the form (spec 0196, REQ-009). */
function effortLabel(effort: number): string {
  return `Aufwand ${effort <= 1 ? 'leicht' : effort === 2 ? 'mittel' : 'groß'}`;
}

/** "Fr 27.11.", in another year "Mi 20.1.2027" (spec 0026, AC-019). */
export function dayWithDate(iso: ISODate, today: ISODate): string {
  return choreDayLabel(iso, today);
}

/**
 * The first line of an opened chore: "wöchentlich Fr · Enrico · Aufwand mittel" (AC-049); alternating
 * with whose turn it is, standing in for someone away: "abwechselnd, dran: Nadja (für Enrico,
 * unterwegs)" (spec 0026, AC-045); with several Durchgänge "abwechselnd, dran: Enrico (1 von 2)"
 * (spec 0206, AC-015).
 */
export function choreFacts(
  chore: Chore,
  today: ISODate,
  away: ChoreAway,
  events: readonly ChoreEvent[],
): string {
  const assignment = assignmentLabel(chore.assignment, [...away.members]);
  const turn = choreTurnText(chore, today, away, events);
  return [
    recurrenceLabel(chore.recurrence),
    turn ? `${assignment}, ${turn}` : assignment,
    effortLabel(chore.effort),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The symbol of a history entry (AC-058): done or skipped. */
export function eventIcon(event: ChoreEvent): IconName {
  return event.kind === 'skipped' ? 'arrow-right' : 'check';
}

/** "erledigt" or "übersprungen", for screen readers and the entry's window. */
export function eventKindLabel(event: ChoreEvent): string {
  return event.kind === 'skipped' ? 'übersprungen' : 'erledigt';
}

/** What the screen reader says after a tap on a chore's check box (spec 0011, Plattformen). */
export function checkAnnouncement(chore: Chore, checked: boolean): string {
  return checked ? `${chore.title} abgehakt` : 'Haken entfernt';
}
