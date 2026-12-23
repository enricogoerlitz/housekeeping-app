---
status: umgesetzt
datum: 2026-12-22
---

# 0191 — Zwei Geräte: keine Geister, kein stilles Überschreiben

**Quelle:** UX-Review 11, Befunde Z11-01, Z11-02, Z11-03, Z11-05, Z11-06, Z11-07, Z11-08
(`tmp/ux-review-11/zwei-personen.md`) und K11-11 (`tmp/ux-review-11/ki-agent.md`). Enrico hat alle
„sollte“- und „nice-to-have“-Befunde freigegeben. **Kritischer Pfad:** ja: Migration (zwei neue
Spalten), Sync (Rückgängig im Postausgang, Cache-Version), gemeinsames Schreiben.

## Ziel

Enrico und Nadja arbeiten oft gleichzeitig in der App. Dabei darf keine Änderung der einen Person
still verloren gehen, und es darf nichts von selbst entstehen, was niemand wollte. Gelöst ist es,
wenn ein beendeter Einkauf beendet bleibt, „Rückgängig“ nichts Fremdes überschreibt, ein offenes
Fenster die Änderungen der anderen Person zeigt und die App sagt, wer was gemacht hat.

## Nicht-Ziele

- Kein Hinweis in der Glocke und keine Ungelesen-Markierung für neue Kommentare (Z11-08, Punkt 2).
  Das ist eine neue Funktion, keine Namensfrage; sie braucht eine eigene Spec.
- Kein Zusammenführen gleichzeitiger Portionen-Änderungen („Nadja +1, ich +1 = +2“). Wer zuletzt
  speichert, gewinnt; es gibt einen Hinweis.
- Kein Name bei „Der Einkauf wurde beendet“: Das Beenden löscht den Einkaufsgang, wer es war, wird
  nicht gespeichert.
- Das Kalenderfenster beim Löschen durch die andere Person (Z11-04) gehört zu Spec 0190.
- Kein Umbau von Delta-Abgleich oder Offline-Warteschlange (Spec 0192).

## Anforderungen

### Einkauf

**REQ-001 — Ein beendeter Einkauf startet nicht von selbst neu (Z11-01).** Hat jemand anderes den
Einkaufsgang beendet, während „Einkaufen“ offen ist, startet dieses Gerät keinen neuen. Es zeigt
„Der Einkauf wurde beendet.“ mit „Neu starten“. Ein Einkaufsgang startet nur durch eine Handlung:
„Einkaufen“ öffnen oder „Neu starten“. Offline: offline vollständig (Start bleibt eine
Store-Aktion, ADR-0008 Nachtrag 2026-12-10).

- AC-001: Angenommen Enrico hat „Einkaufen“ offen und der Gang läuft · Wenn Nadja „Einkauf
  beenden“ drückt · Dann legt Enricos Gerät keinen neuen Gang an Und zeigt „Der Einkauf wurde
  beendet.“ mit „Neu starten“
- AC-002: Angenommen Enrico sieht „Der Einkauf wurde beendet.“ · Wenn er „Neu starten“ drückt ·
  Dann läuft ein neuer Gang Und der Hinweis ist weg
- AC-003: Angenommen kein Gang läuft · Wenn Enrico „Einkaufen“ öffnet · Dann startet ein Gang
  (unverändert, Spec 0108, AC-001)
- AC-004: Angenommen Enrico hat „Einkaufen“ offen und wechselt den Haushalt · Wenn im neuen
  Haushalt kein Gang läuft · Dann startet einer, wie beim Öffnen

**REQ-002 — Das Artikelfenster zeigt, dass jemand abgehakt hat (Z11-05).** Ist der Posten
inzwischen erledigt, zeigt sein offenes Fenster „Erledigt · von Nadja“ und statt „Als erledigt
markieren“ den Knopf „Wieder auf die Liste“. Offline: offline vollständig (Abhaken ist eine
Store-Aktion).

- AC-005: Angenommen Enrico hat „Milch“ offen · Wenn Nadja „Milch“ abhakt · Dann zeigt das
  Fenster „Erledigt · von Nadja“ Und den Knopf „Wieder auf die Liste“
- AC-006: Angenommen das Fenster zeigt „Erledigt“ · Wenn Enrico „Wieder auf die Liste“ drückt ·
  Dann ist „Milch“ wieder offen Und das Fenster schließt

### Kalender

**REQ-003 — „Rückgängig“ überschreibt keine spätere fremde Änderung (Z11-02).** „Rückgängig“
greift nur, wenn die betroffenen Zeilen seit der eigenen Änderung unverändert sind (Vergleich des
`updated_at` vom Server). Sonst ändert es nichts und sagt „Inzwischen von Enrico geändert – nichts
rückgängig gemacht“. Das gilt für jedes „Rückgängig“ über `snapshot()`. Offline: nur online
(Rückgängig ist ein Schreiben, unverändert).

- AC-007: Angenommen Nadja hat „Suppe“ verschoben und Enrico hat sie danach verschoben · Wenn
  Nadja „Rückgängig“ drückt · Dann bleibt Enricos Tag Und Nadja liest „Inzwischen von Enrico
  geändert – nichts rückgängig gemacht“
- AC-008: Angenommen niemand hat den Eintrag seitdem geändert · Wenn Nadja „Rückgängig“ drückt ·
  Dann steht er wieder am alten Tag (unverändert)
- AC-009: Angenommen Nadja hat den Eintrag erst verschoben und dann den Koch gesetzt · Wenn sie
  „Rückgängig“ drückt · Dann wird beides zurückgenommen (die eigene zweite Änderung zählt nicht als
  fremde)
- AC-010: Angenommen Enrico hat den Eintrag inzwischen gelöscht · Wenn Nadja „Rückgängig“ drückt
  · Dann ändert sich nichts Und sie liest „Inzwischen gelöscht – nichts rückgängig gemacht“
- AC-011: Angenommen Nadjas Änderung ist noch nicht vom Server zurück · Wenn sie „Rückgängig“
  drückt · Dann wird sie wie bisher zurückgenommen
- AC-012: Angenommen die Zeile hat sich geändert, ohne dass bekannt ist, wer es war · Wenn
  „Rückgängig“ gedrückt wird · Dann steht dort „Inzwischen geändert – nichts rückgängig gemacht“

**REQ-004 — Das offene Kalenderfenster folgt fremden Änderungen (Z11-03).** Solange ich ein Feld
nicht angefasst habe, zeigt das offene Fenster den neuen Wert der anderen Person. Beim Schließen
gehen nur meine Felder an den Server; die Änderung der anderen an anderen Feldern bleibt. Hat die
andere Person dasselbe Feld geändert, gilt meins, und ich lese „Nadja hatte das gerade auch
geändert – deine Änderung gilt“. „Wer isst mit?“, Gäste, Portionen und Varianten zählen zusammen
als ein Feld, weil sie sich gegenseitig ändern. Offline: offline lesend (das Fenster folgt dem
Gerätestand; Speichern nur online, unverändert).

- AC-013: Angenommen Enrico hat „Suppe“ offen mit 4 Portionen · Wenn Nadja 6 Portionen speichert
  · Dann zeigt Enricos Fenster 6 Portionen
- AC-014: Angenommen Enrico hat den Zusatz geändert und Nadja die Portionen · Wenn Enrico schließt ·
  Dann bleiben Nadjas Portionen Und Enricos Zusatz ist gespeichert
- AC-015: Angenommen Enrico hat einen Gast hinzugefügt und Nadja die Portionen geändert · Wenn
  Enrico „Fertig“ drückt · Dann gelten Enricos Gäste und Portionen Und er liest „Nadja hatte das
  gerade auch geändert – deine Änderung gilt“
- AC-016: Angenommen Enrico tippt gerade eine Notiz · Wenn Nadja die Notiz ändert · Dann bleibt
  Enricos getippter Text im Feld

**REQ-005 — Doppelt geplant: Hinweis an den Zweiten (Z11-06).** Planen zwei dasselbe Rezept,
dasselbe Restaurant oder dieselbe Aktivität in dieselbe Mahlzeit am selben Tag, bleiben beide
Einträge. Wer als Zweites geplant hat (Zeit des Servers), liest nach dem Abgleich „„Suppe“ steht
schon am Do 24.12., Abend (von Nadja)“. Offline: offline lesend (der Hinweis kommt mit dem
Abgleich).

- AC-017: Angenommen Nadja hat „Suppe“ für Do Abend geplant · Wenn Enrico danach dasselbe plant ·
  Dann liest Enrico „„Suppe“ steht schon am Do 24.12., Abend (von Nadja)“ Und beide Einträge
  bleiben
- AC-018: Angenommen Enrico hat als Zweiter geplant · Wenn Nadjas Gerät abgleicht · Dann liest
  Nadja keinen Hinweis
- AC-019: Angenommen Enrico plant dasselbe zweimal selbst · Wenn abgeglichen ist · Dann kommt kein
  Hinweis
- AC-020: Angenommen der andere Eintrag ist älter als 2 Minuten, bevor ich plane · Dann kommt der
  Hinweis trotzdem (es zählt, dass meiner neu ist, nicht der andere)

### Links

**REQ-006 — Ein Link auf eine Reise eines anderen eigenen Haushalts wechselt dorthin (Z11-07).**
Wie im Kalender (Spec 0019, REQ-017): Der Haushalt wird aktiv mit „Haushalt „Test“ ist jetzt
aktiv“, dann öffnet die Reise. Offline: offline lesend.

- AC-021: Angenommen „Enrico & Nadja“ ist aktiv · Wenn ich `/reisetaschen?reise=<Reise aus „Test“>`
  öffne · Dann ist „Test“ aktiv Und die Reise ist offen
- AC-022: Angenommen die Reise gehört keinem meiner Haushalte · Wenn ich den Link öffne · Dann
  steht „Diesen Eintrag gibt es nicht mehr“ (unverändert) Und kein Haushalt wechselt

### Wer hat was gemacht

**REQ-007 — Namen einheitlich (Z11-08).** Was jemand anderes gemacht hat, trägt „von Nadja“; was
ich gemacht habe, bleibt ohne Namen oder heißt „Du“. Offline: offline lesend.

- AC-023: Angenommen Nadja hat „Milch“ abgehakt · Wenn Enrico „Erledigt“ aufklappt · Dann steht an
  „Milch“ „von Nadja“; an seinen eigenen steht kein Name
- AC-024: Angenommen Nadja hat ein Packstück gepackt · Wenn Enrico „Gepackt“ aufklappt · Dann steht
  daran „von Nadja“
- AC-025: Angenommen Nadja hat einen Kommentar geschrieben · Wenn sie ihn ansieht · Dann steht als
  Autorin „Du“, wie bei ihrer Bewertung
- AC-026: Angenommen Nadja hat den Einkauf gestartet und noch nichts abgehakt · Wenn Enrico die
  Liste ansieht · Dann steht dort „Nadja kauft gerade ein · 0 von 3“
- AC-027: Angenommen Nadja hat heute eine Aufgabe erledigt · Wenn Enrico unter „Zu tun“ schaut ·
  Dann steht an ihr „von Nadja“

### KI-Agent

**REQ-008 — Nach „Rückgängig“ sagt die Karte „Zurückgenommen“ (K11-11).** Wurde eine Änderung im
Dialog geprüft und gespeichert, nimmt das „Rückgängig“ des Hinweises die ganze Änderung zurück, und
die Karte zeigt danach „Zurückgenommen“. Offline: nur online (unverändert).

- AC-028: Angenommen „Mango-Curry“ wurde im Dialog auf Do 24.12. verschoben · Wenn ich im Hinweis
  „Rückgängig“ drücke · Dann steht es am alten Tag Und die Karte zeigt „Zurückgenommen“
- AC-029: Angenommen jemand hat den Eintrag inzwischen geändert · Wenn ich „Rückgängig“ drücke ·
  Dann bleibt die Karte bei „Übernommen“ Und der Hinweis aus REQ-003 erscheint

## Entscheidungen

1. Z11-01: Das Gerät merkt sich, dass in diesem Haushalt bei offenem „Einkaufen“ schon ein Gang
   lief. Verschwindet er, ohne dass dieses Gerät beendet hat, startet es keinen neuen, sondern
   zeigt den Hinweis mit „Neu starten“. Der Bildschirm bleibt offen, damit man im Laden nicht
   herausgeworfen wird. Ein Start, den der Server ablehnt, zeigt denselben Hinweis.
2. Z11-02: Vergleich über `updated_at`, wie vorgegeben. Das Gerät merkt sich je eigener Änderung
   den `updated_at` der Zeilen, sobald der Abgleich sie bestätigt hat. Beim „Rückgängig“ zählt je
   Zeile die jüngste eigene Änderung; weicht der Serverstand davon ab, wird nichts zurückgenommen,
   auch keine andere Zeile derselben Handlung (alles oder nichts). Ist die eigene Änderung noch
   nicht bestätigt, gilt „Rückgängig“ wie bisher.
3. Z11-02, Z11-03: Damit der Name genannt werden kann, bekommt `meal_plan_entries` die Spalte
   `updated_by` (vom Server gesetzt). Andere Tabellen haben sie nicht; dort lautet der Hinweis
   ohne Namen. Habe ich selbst auf einem anderen Gerät geändert, steht ebenfalls kein Name.
4. Z11-03: Die Hinweise „hatte das gerade auch geändert“ kommen nur, wenn ich dasselbe Feld
   geändert habe; das Erinnerungsfeld folgt nicht (es hat seinen eigenen Speicherweg).
5. Z11-05: Statt eines Toasts steht der Zustand im Fenster selbst; er bleibt sichtbar, solange das
   Fenster offen ist.
6. Z11-06: Erlaubt, wie bisher. Der Hinweis kommt nur für eigene Einträge, die höchstens 2 Minuten
   alt sind, einmal je Eintrag. Leftovers und Freitext zählen nicht.
7. Z11-07: Automatischer Wechsel mit Toast wie im Kalender, kein Rückfrage-Dialog (eine Regel für
   alle Links).
8. Z11-08: „von Nadja“ nur bei anderen. Eigene Haken und Packstücke bleiben ohne Namen (sonst
   stünde an fast jeder Zeile „von dir“). Der Name im Banner kommt aus der neuen Spalte
   `shopping_runs.started_by`.
9. K11-11: Das „Rückgängig“ nach „Speichern“ eines geprüften Vorschlags nimmt alles zurück, was
   dieses „Speichern“ geschrieben hat (ein `snapshot()` davor), nicht nur das Verschieben.

## Daten

- Neu `meal_plan_entries.updated_by uuid`: wer die Zeile zuletzt angelegt oder geändert hat. Gesetzt
  nur vom Trigger `private.stamp_plan_entry_editor` (Aufrufer, wenn Mitglied des Haushalts und kein
  Folge-Trigger), Fremdschlüssel auf `household_members` mit `on delete set null`, kein Grant zum
  Schreiben.
- Neu `shopping_runs.started_by uuid default auth.uid()`: wer den Gang gestartet hat. Fremdschlüssel
  wie oben.
- Beide kommen über `sync_pull` (`to_jsonb`) auf die Geräte. Cache-Version 46 → 47.
- Personenbezogen: nur die Mitglieds-ID, wie `checked_by` und `packed_by`. Verlässt jemand den
  Haushalt, wird sie `null`.

## Risiken

| Risiko                                                         | Gegenmaßnahme                                              | Test                                         |
| -------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------- |
| Client setzt `updated_by`/`started_by` auf jemand anderen      | Kein Spalten-Grant, Trigger überschreibt                   | pgTAP `plan_entry_editor.test.sql`           |
| Mitglied eines fremden Haushalts sieht die Namen               | RLS der Tabellen unverändert; FK nur auf eigene Mitglieder | pgTAP `plan_entry_editor.test.sql`           |
| Abgemeldeter Aufrufer (anon)                                   | Keine Grants, Trigger setzt nichts ohne Mitgliedschaft     | pgTAP `plan_entry_editor.test.sql`           |
| Austritt löst FK-Fehler aus (Trigger setzt Austretenden)       | Nur bei Mitgliedschaft und `pg_trigger_depth() = 1`        | pgTAP `plan_entry_editor.test.sql`           |
| „Rückgängig“ verweigert fälschlich (eigene Folgeänderung)      | Je Zeile zählt die jüngste eigene Änderung                 | Vitest `undo-guard.test.ts` AC-009           |
| „Rückgängig“ verliert Änderung im Zeitfenster vor dem Abgleich | Bekannte Grenze (Bestätigung ≈ 1 s); vorher galt es immer  | Vitest AC-011                                |
| Fenster übernimmt fremden Wert in ein angefasstes Feld         | Folgen nur bei unangefassten Feldern                       | Vitest `entry-changes.test.ts` AC-016        |
| Alter Cache ohne neue Spalten                                  | Cache-Version 47, voller Abgleich                          | Vitest `backend.test.ts` (Cache-Version)     |
| Geisterlauf durch Hin- und Herwechseln des Bildschirms         | Start nur bei Fokus ohne gesehenen Gang dieses Haushalts   | Vitest `shopping-mode.test.ts` AC-001–AC-004 |

`/security-check` (22.12.): keine Befunde, zwei Hinweise. Die Sperre von „Rückgängig“ ist Schutz vor
Versehen, keine Zugriffskontrolle (jedes Mitglied darf die Zeile ohnehin ändern). Ändert künftig der
Trigger einer anderen Tabelle Planeinträge im Namen der aufrufenden Person, bleibt `updated_by` bei
der vorigen Person (`pg_trigger_depth() > 1`): bei neuen solchen Triggern beachten.

## Umsetzung

- [x] 1. Migration `updated_by`, `started_by`, pgTAP rot → grün (REQ-003, REQ-007, Risiken)
- [x] 2. Core: `undoConflict`, `undoRefusedMessage` (AC-007–AC-012), `followEntryDraft`,
      `entryConflicts` (AC-013–AC-016), `runJoinStep` (AC-001–AC-004), `duplicatePlanHint`
      (AC-017–AC-020), `doneByLabel`, `activeShopper` mit Starter (AC-023–AC-027)
- [x] 3. API: Mapping `updatedBy`, `createdAt`, `startedBy`; Cache 47; Rückgängig prüft (Engine)
- [x] 4. App: Einkaufen, Artikelfenster, Kalenderfenster, Doppelt-Hinweis, Reise-Link, Namen,
      KI-Karte
- [x] 5. Prüfung mit zwei Browser-Kontexten (Enrico, Nadja), hell/dunkel, Handy/Desktop
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün,
      `pnpm exec supabase test db` grün, `/security-check` auf dem Diff

## Nachweis

- Tests zuerst rot, Logs in `tmp/ux-review-11/fix-0191/red/`: pgTAP (`updated_by` fehlte), Core (16
  failed), API Rückgängig (4 failed), eigenes mit Enter gespeichertes Feld (1 failed); dann grün.
- `pnpm format:check && pnpm check` grün (Core 3973, API und UI grün), `pnpm build:web` grün,
  `pnpm exec supabase test db` grün (98 Dateien, 4243 Tests). Angepasst: drei bestehende
  pgTAP-Vergleiche ignorieren die neue Spalte `updated_by` (`recipe_deletion`,
  `restaurants_and_activities`, `visit_ratings`). Sync: nur `engine-pull.ts` (`settle`) und
  `engine-queue.ts` geändert, nicht `sync-delta.ts` oder die Offline-Warteschlange.
- Playwright mit zwei Kontexten (Test-Enrico, Test-Nadja), Haushalt „F0191 Zwei“, Desktop hell,
  Android-Format dunkel; Bilder in `tmp/ux-review-11/fix-0191/shots/`:

| Befund | Stand     | Läufe | Beleg                                                                                           |
| ------ | --------- | ----- | ----------------------------------------------------------------------------------------------- |
| Z11-01 | behoben   | 2/2   | `04-e-ended`, `32-e-phone-ended`; 30 s danach kein neuer Gang in der DB                         |
| Z11-02 | behoben   | 1/1   | „Inzwischen von Nadja (Test) geändert …“, Zeile unverändert; ohne Fremdänderung nimmt es zurück |
| Z11-03 | behoben   | 2/2   | Fenster zeigt Nadjas 5 Portionen; gleiches Feld: Hinweis, meine 6 gelten                        |
| Z11-05 | behoben   | 2/2   | `06-e-sheet-checked`, `33-e-phone-sheet` („Erledigt · von Nadja“)                               |
| Z11-06 | behoben   | 1/1   | `11-e-hint`                                                                                     |
| Z11-07 | behoben   | 1/1   | `20-e-trip` (Wechsel mit Hinweis, Reise offen)                                                  |
| Z11-08 | behoben   | 1/1   | Erledigt-Liste, Packliste, Kommentar „Du“, „Zu tun“, Einkaufs-Hinweis                           |
| K11-11 | teilweise | 0/0   | Nur Code und Typprüfung: der KI-Agent antwortet lokal nicht                                     |
