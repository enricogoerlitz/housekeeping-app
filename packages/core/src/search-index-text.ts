import type { SearchIndexReply } from './search-index';

// Spec 0078, REQ-005: the state of the agent's search in words, for the line in the agent and for
// "Einstellungen → KI".

const missing = (status: SearchIndexReply) => status.total - status.current;

/** The line above the agent's chat; none while everything is current. `start` offers the button. */
export function searchIndexHint(
  status: SearchIndexReply | undefined,
  running: boolean,
): { text: string; start: boolean } | undefined {
  if (!status || missing(status) === 0) return undefined;
  const count = missing(status);
  const one = count === 1;
  return running
    ? {
        text: one ? '1 Eintrag wird vorbereitet …' : `${count} Einträge werden vorbereitet …`,
        start: false,
      }
    : {
        text: one ? '1 Eintrag fehlt in der Suche' : `${count} Einträge fehlen in der Suche`,
        start: true,
      };
}

/** "808 von 808 aktuell" (AC-010). */
export function searchIndexSummary(status: SearchIndexReply): string {
  return status.total === 0
    ? 'Noch keine Einträge'
    : `${status.current} von ${status.total} aktuell`;
}

/** The last error of an entry that is still missing; codes of `_shared/embeddings.ts`. */
export function searchIndexError(status: SearchIndexReply): string | undefined {
  const { lastError } = status;
  if (lastError === null) return undefined;
  if (lastError === 'timeout')
    return 'Letzter Fehler: Der KI-Dienst hat nicht rechtzeitig geantwortet.';
  if (lastError === 'foundry_429') return 'Letzter Fehler: Der KI-Dienst ist gerade ausgelastet.';
  const code = /^foundry_(\d{3})$/.exec(lastError)?.[1];
  return code
    ? `Letzter Fehler: Der KI-Dienst hat mit Fehler ${code} geantwortet.`
    : 'Letzter Fehler: Der KI-Dienst hat nicht richtig geantwortet.';
}
