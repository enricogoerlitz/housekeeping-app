import { describe, expect, it } from 'vitest';

import type { SearchIndexReply } from './search-index';
import { searchIndexError, searchIndexHint, searchIndexSummary } from './search-index-text';

const status = (current: number, more: Partial<SearchIndexReply> = {}): SearchIndexReply => ({
  total: 808,
  current,
  open: 808 - current,
  running: 0,
  failed: 0,
  lastError: null,
  embedded: 0,
  ...more,
});

describe('the state of the search (REQ-005)', () => {
  it('AC-011: while it runs, the line says what is prepared; current: no line', () => {
    expect(searchIndexHint(status(796), true)).toEqual({
      text: '12 Einträge werden vorbereitet …',
      start: false,
    });
    expect(searchIndexHint(status(807), true)?.text).toBe('1 Eintrag wird vorbereitet …');
    expect(searchIndexHint(status(808), true)).toBeUndefined();
    expect(searchIndexHint(undefined, true)).toBeUndefined();
  });

  it('REQ-005: not running and something missing: the line offers to start', () => {
    expect(searchIndexHint(status(796), false)).toEqual({
      text: '12 Einträge fehlen in der Suche',
      start: true,
    });
    expect(searchIndexHint(status(807), false)?.text).toBe('1 Eintrag fehlt in der Suche');
    expect(searchIndexHint(status(808), false)).toBeUndefined();
  });

  it('AC-010: the settings always say "808 von 808 aktuell"', () => {
    expect(searchIndexSummary(status(808))).toBe('808 von 808 aktuell');
    expect(searchIndexSummary(status(0, { total: 0, open: 0 }))).toBe('Noch keine Einträge');
  });

  it('the last error in words, never an unknown code', () => {
    expect(searchIndexError(status(808))).toBeUndefined();
    expect(searchIndexError(status(796, { lastError: 'timeout' }))).toBe(
      'Letzter Fehler: Der KI-Dienst hat nicht rechtzeitig geantwortet.',
    );
    expect(searchIndexError(status(796, { lastError: 'foundry_429' }))).toBe(
      'Letzter Fehler: Der KI-Dienst ist gerade ausgelastet.',
    );
    expect(searchIndexError(status(796, { lastError: 'foundry_500' }))).toBe(
      'Letzter Fehler: Der KI-Dienst hat mit Fehler 500 geantwortet.',
    );
    expect(searchIndexError(status(796, { lastError: 'what ever' }))).toBe(
      'Letzter Fehler: Der KI-Dienst hat nicht richtig geantwortet.',
    );
  });
});
