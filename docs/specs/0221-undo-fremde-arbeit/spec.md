---
status: umgesetzt
datum: 2026-12-23
---

# 0221 — „Rückgängig“ schützt fremde Arbeit

**Quelle:** Sicherheits-Check über den Release-Diff (23.12.2026), drei Befunde. **Kritischer Pfad:**
ja: Löschen und Abmeldung. Kein Schema, keine RLS, keine Sync-Regel ändert sich.

## Ziel

„Rückgängig“ im Hinweis nimmt nur die eigene Handlung zurück. Hat die andere Person inzwischen am
selben Training oder Kalendereintrag gearbeitet, bleibt alles stehen, und der Hinweis sagt warum.
Nach dem Abmelden steht auf der Anmeldeseite nichts mehr aus dem Haushalt.

## Nicht-Ziele

- Kein Schutz auf dem Server: Was dieses Gerät noch nicht kennt, kann es nicht vergleichen (siehe
  Risiken).
- `auth.ts` und die Edge Functions bleiben unverändert; zwei kleine Befunde dort sind bewusst
  zurückgestellt.

## Anforderungen

**REQ-001 — „Rückgängig“ nach „Nadja dazunehmen“ und „Mitmachen“ löscht kein geändertes
Training.** Das dabei angelegte Training wird nur gelöscht, wenn sein Inhalt (Übungen, Sätze und
alle übrigen Angaben) noch so ist wie angelegt. Offline: offline vollständig (Vergleich mit dem
Cache, Löschen über die Warteschlange wie bisher).

- AC-001: Angenommen Enrico hat Nadja dazugenommen und Nadja hat Sätze eingetragen, die der Sync
  bringt, während der Hinweis steht · Wenn Enrico „Rückgängig“ drückt · Dann bleibt Nadjas Training
  mit ihren Sätzen, auch auf dem Server, Und er liest „Inzwischen von Nadja geändert – nichts
  rückgängig gemacht“
- AC-002: Angenommen niemand hat das Training geändert, der Server hat es nur bestätigt · Wenn
  Enrico „Rückgängig“ drückt · Dann ist es wieder weg (unverändert)
- AC-003: Angenommen Nadja hat das Training inzwischen gelöscht · Wenn Enrico „Rückgängig“ drückt
  · Dann ändert sich nichts Und er liest „Inzwischen gelöscht – nichts rückgängig gemacht“
- AC-004: Angenommen Enrico hat selbst Sätze in das angelegte Training eingetragen · Wenn er
  „Rückgängig“ drückt · Dann bleibt es Und er liest „Inzwischen geändert – nichts rückgängig
  gemacht“

**REQ-002 — „Rückgängig“ am Doppel-Hinweis entfernt nur den eigenen, unveränderten Eintrag.**
Offline: nur online (unverändert, Spec 0202, REQ-013).

- AC-005: Angenommen Enrico liest „„Suppe“ hat Nadja schon … geplant“ und Nadja ändert seinen
  Eintrag, während der Hinweis steht · Wenn Enrico „Rückgängig“ drückt · Dann bleibt der Eintrag
  mit ihrer Änderung Und er liest „Inzwischen von Nadja geändert – nichts rückgängig gemacht“
- AC-006: Angenommen niemand hat ihn geändert · Wenn Enrico „Rückgängig“ drückt · Dann ist nur sein
  Eintrag weg, mit dem, was er auf die Liste gesetzt hat (unverändert); Nadjas Eintrag bleibt
- AC-007: Angenommen Nadja hat seinen Eintrag inzwischen gelöscht · Wenn Enrico „Rückgängig“ drückt
  · Dann ändert sich nichts Und er liest „Inzwischen gelöscht – nichts rückgängig gemacht“
- AC-008: Angenommen Nadja hat inzwischen Reste von seinem Gericht geplant, die mit ihm gehen
  würden · Wenn Enrico „Rückgängig“ drückt · Dann bleibt beides Und er liest den Hinweis aus AC-005
- AC-009: Angenommen ein Eintrag stammt von Nadja und Enrico hat ihn nur geändert · Dann gilt er
  nicht als sein eigener: kein Doppel-Hinweis, kein „Rückgängig“ dafür

**REQ-003 — Auf der Anmeldeseite steht kein Hinweis aus dem Haushalt.** Offline: gleich.

- AC-010: Angenommen ein Hinweis mit einem Titel steht, auch von Maus oder Fokus gehalten · Wenn die
  Sitzung endet (auch erzwungen) · Dann blendet er sofort aus
- AC-011: Angenommen ein Fenster speichert noch, während die Sitzung endet · Wenn das Speichern
  danach scheitert (oder doch gelingt) · Dann erscheint kein Hinweis, auch nicht bei der nächsten
  angemeldeten Person
- AC-012: Angenommen die Sitzung läuft weiter und das Fenster wurde mit ✕ geschlossen · Wenn das
  Speichern scheitert · Dann erscheint der Hinweis mit dem Namen (unverändert, Spec 0192, REQ-005)

## Entscheidungen

1. Verglichen wird der Inhalt ohne `editedAt` und `updatedBy` (`changedSince` in
   `packages/core/src/undo-guard.ts`), zusätzlich darf niemand anderes zuletzt geändert haben. Das
   Training läuft über die Offline-Warteschlange, der Doppel-Hinweis entsteht erst nach dem Planen;
   `snapshot()` (Spec 0191) greift deshalb bei beiden nicht. Die Texte sind die aus 0191.
2. Auch eine eigene spätere Änderung hält „Rückgängig“ auf (AC-004), anders als 0191, AC-009: Hier
   wird gelöscht, nicht zurückgestellt; im Zweifel bleibt die Arbeit stehen.
3. Ein nur verknüpftes Training wird wie bisher nur aus der Gruppe genommen (Spec 0201,
   Entscheidung 9); dabei geht kein Satz verloren, also ohne Prüfung.
4. Ersetzt das „Akzeptiert“ in den Risiken von Spec 0151 (angelegtes Training wird auch gelöscht,
   wenn Nadja es geändert hat).
5. Der gescheiterte Speichervorgang erkennt das Ende der Sitzung an `deviceSession()` (ein Objekt je
   Anmeldung), das die API dafür nach außen gibt.

## Daten

Gelesen wird der Cache, gelöscht wird höchstens weniger als bisher. Kein neues Feld, keine
Migration.

## Risiken

| Risiko                                                                     | Gegenmaßnahme                                                                                                     | Test                                          |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Partnerin hat geändert, der Sync bringt es, während der Hinweis steht      | Vergleich beim Drücken mit dem Cache von jetzt                                                                    | api AC-001, AC-005, AC-008                    |
| Partnerin hat gelöscht                                                     | „Inzwischen gelöscht“, keine Schreibaktion                                                                        | api AC-003, AC-007                            |
| Verweigert fälschlich, weil der Server das Dokument anders zurückgibt      | Schlüssel-Reihenfolge, fehlend, `null` und leere Liste gelten als gleich                                          | core `undo-guard.test.ts`, api AC-002, AC-006 |
| Nadjas Änderung ist noch nicht auf diesem Gerät (offline, Sekundenbereich) | Akzeptiert wie Spec 0191, AC-011: Das Gerät kann nur vergleichen, was es kennt; ein Schutz bräuchte eine neue RPC | –                                             |
| Ein Hinweis verhindert beim Schließen das Leeren des Geräts                | `toast.hide()` läuft als Letztes in `clearDeviceStores`; die `onExpire` der App setzen nur Merker zurück          | Quelltext-Test AC-010                         |
| Hinweis der abgemeldeten Person bei der nächsten                           | Vergleich der Sitzung von damals und jetzt                                                                        | Quelltext-Test AC-011, Browser                |

Security-Check über den Diff (Zugriff, Löschen, Abmeldung, Browser): ein Befund „niedrig“, behoben
(ein nach dem Abmelden noch gelungenes Speichern hätte Titel genannt, jetzt AC-011). Hinweise:
`deviceSession()` gibt der App auch den Speicher des Geräts, sie nutzt nur die Gleichheit; späte
Hinweise außerhalb von `useHeldSave` (Artikel, Posten, Reise) sind hier nicht geprüft.

## Umsetzung

- [x] 1. Core: `changedSince` (AC-001, AC-002, AC-004)
- [x] 2. Api: `undoJoin`, `plannedEntryUndo` (AC-001 bis AC-008)
- [x] 3. App: Doppel-Hinweis, `clearDeviceStores`, `useHeldSave` (AC-009 bis AC-012)
- [x] Nachweis: `pnpm format:check && pnpm check` grün, `/security-check`, Browser

## Nachweis

Rot vorher, Logs in `tmp/ux-review-16/fix-0221/red/`: `core.log` (5), `api.log` (8), `app.log` (4),
`app-late-success.log`, `signout-browser.log` (Hinweis mit Titel und später Hinweis auf der
Anmeldeseite).

Grün danach gegen den eigenen Dev-Server (Port 8124) und die lokale Datenbank, Skripte in
`tmp/ux-review-16/fix-0221/`; Desktop hell und Pixel 7 dunkel:

| Anforderung | Prüfung                                                                           | Läufe |
| ----------- | --------------------------------------------------------------------------------- | ----- |
| REQ-001     | Nadja dazunehmen; Sätze kommen per Sync, unverändert, gelöscht; Datenbank geprüft | 6/6   |
| REQ-002     | Doppel-Hinweis; Notiz von Nadja, unverändert, gelöscht; Datenbank geprüft         | 6/6   |
| REQ-003     | Abmelden mit stehendem Hinweis; spätes Scheitern abgemeldet und angemeldet        | 6/6   |

Nadjas Änderungen kamen dabei per SQL in ihrem Namen, nicht von einem zweiten Browser. Testdaten mit
Präfix F0221 danach gelöscht.
