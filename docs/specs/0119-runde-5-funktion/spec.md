---
status: freigegeben
datum: 2026-12-10
---

# 0119 — Runde 5: Einkaufen, Kalendereintrag, Bewertung

**Quelle:** UX-Review 4 (`tmp/ux-review-4/REVIEW.md`), Befunde V-02, V-03, V-04, V-05, V-20, V-21,
V-32 und V-42 (unsicher); von Enrico alle freigegeben. **Kritischer Pfad:** ja: Löschen (Aufräumen
der Einkaufsliste bei „Fertig“), Migration (`activity_series.notes`).

## Ziel

Was ich tippe und sehe, geht nicht verloren und stimmt mit dem überein, was passiert: „Fertig“ im
Laden sagt, was es von der Liste nimmt; Notiz und Kommentar überstehen Rhythmus und „Fertig“; ein
Tipp auf × an den Sternen lässt sich zurücknehmen. Die Uhrzeit eines Eintrags verhält sich ruhig
und passt zur Tageszeit.

## Nicht-Ziele

- „Fertig“ räumt anders auf als bisher (Spec 0025, AC-043: alle Erledigten gehen, auch ältere):
  nur der Hinweis ändert sich.
- Eine Notiz je einzelnem Termin einer Serie (eine Notiz gilt für die ganze Serie).
- Ein Entwurf des Kommentars, der ein Schließen ohne Netz übersteht.

## Anforderungen

**REQ-001 — „Fertig“ nennt, was es wegräumt (V-02).** Der Hinweis nach „Fertig“ zählt alle
Posten, die von der Liste gehen: die dieses Einkaufsgangs („gekauft“) und die älteren aus
„Erledigt“ („aufgeräumt“). Ohne Erledigte wird nichts gelöscht und nichts gemeldet. Offline:
offline lesend (offline wird nichts gelöscht, Hinweis wie bisher; Spec 0108, Entscheidung 5).

- AC-001: Angenommen „Brot“ und „Joghurt“ stehen von früher unter „Erledigt“, im Einkaufsgang ist
  nichts abgehakt, 14 offen · Wenn ich online „Fertig“ tippe · Dann sind beide weg Und der Hinweis
  lautet „2 aus „Erledigt“ aufgeräumt · 14 bleiben“ mit „Rückgängig“
- AC-002: Angenommen 3 im Einkaufsgang abgehakt, „Brot“ von früher erledigt, 13 offen · Wenn
  „Fertig“ · Dann lautet der Hinweis „3 gekauft · 1 aus „Erledigt“ aufgeräumt · 13 bleiben“
- AC-003: Angenommen nur im Einkaufsgang abgehakt (3), 13 offen · Dann bleibt der Hinweis „3 gekauft
  · 13 bleiben“
- AC-004: Angenommen nichts ist erledigt · Wenn „Fertig“ · Dann wird nichts gelöscht Und es gibt
  keinen Hinweis
- AC-005: Angenommen offline mit Erledigten · Wenn „Fertig“ · Dann wird nichts gelöscht Und der
  Hinweis „Abgehakte räumen wir auf, sobald du Netz hast“
- AC-006: Angenommen AC-001 · Wenn ich „Rückgängig“ tippe · Dann stehen „Brot“ und „Joghurt“ wieder
  abgehakt unter „Erledigt“

**REQ-002 — Rhythmus behält die Notiz (V-03).** Wird ein Eintrag zur Serie, übernimmt die Serie
seine Notiz; jeder Termin zeigt sie, „Serie bearbeiten“ ändert sie, und wird ein Termin wieder ein
Eintrag (bewerten, verschieben, „Einmalig“), trägt er sie. Offline: offline lesend.

- AC-007: Angenommen „Eislaufen“ heute mit der Notiz „Schlittschuhe schleifen“ · Wenn ich
  „Wöchentlich“ wähle und schließe · Dann zeigt der Termin in einer Woche die Notiz „Schlittschuhe
  schleifen“ Und im Kalender steht das Notiz-Symbol an beiden Terminen
- AC-008: Angenommen die Serie „Eislaufen“ · Wenn ich in „Serie bearbeiten“ die Notiz auf
  „Handschuhe“ ändere und speichere · Dann zeigen die Termine ab heute „Handschuhe“
- AC-009: Angenommen die Serie „Eislaufen“ mit Notiz · Wenn ich einen Termin verschiebe, bewerte oder
  in „Serie bearbeiten“ „Einmalig“ speichere · Dann trägt der entstandene Eintrag die Notiz
- AC-010: Angenommen eine Notiz mit mehr als 1000 Zeichen oder Steuerzeichen, ein fremder Haushalt
  oder niemand angemeldet · Wenn sie an eine Serie geschrieben wird · Dann lehnt der Server ab

**REQ-003 — „Fertig“ speichert den Kommentar-Entwurf (V-04).** Steht im Eintragsfenster ein
getippter, nicht gespeicherter Kommentar, speichert jedes Schließen ihn mit (wie die übrigen
Felder, Spec 0021, REQ-009). Ein geleerter Entwurf löscht nichts; Löschen bleibt „Speichern“ mit
leerem Feld. Offline: offline lesend (das Fenster schließt nur, wie bisher).

- AC-011: Angenommen „Pizza Roma“ gestern mit meinen 4 Sternen · Wenn ich „Kommentar“ wähle,
  „Sehr lecker“ tippe und „Fertig“ · Dann steht nach erneutem Öffnen „Du · Sehr lecker“
- AC-012: Angenommen der Entwurf ist zu lang · Wenn „Fertig“ · Dann bleibt das Fenster offen mit dem
  Hinweis am Feld Und ein zweites Schließen schließt mit „Nicht gespeichert: Kommentar“
- AC-013: Angenommen ich leere den Entwurf eines bestehenden Kommentars oder ändere nichts · Wenn
  „Fertig“ · Dann bleibt der Kommentar, wie er war, und nichts wird gesendet

**REQ-004 — × an den Sternen lässt sich zurücknehmen (V-05).** × löscht Sterne und Kommentar
sofort und zeigt „Bewertung gelöscht“ mit „Rückgängig“; „Rückgängig“ bringt beides in einem Aufruf
zurück. Gilt für Kalendereintrag (Spec 0098) und Reise (Spec 0099). Offline: offline lesend.

- AC-014: Angenommen meine 4 Sterne mit „Sehr lecker“ an „Pizza Roma“ · Wenn ich × tippe · Dann
  sind Sterne und Kommentar weg Und der Hinweis „Bewertung gelöscht“ mit „Rückgängig“ · Wenn ich
  „Rückgängig“ tippe · Dann stehen 4 Sterne und „Sehr lecker“ wieder da
- AC-015: Angenommen meine 5 Sterne mit „Traumhaft“ an der Reise „Ostsee“ · Wenn × und „Rückgängig“
  · Dann stehen 5 Sterne und „Traumhaft“ wieder da
- AC-016: Angenommen der Eintrag wurde inzwischen gelöscht · Wenn „Rückgängig“ · Dann passiert
  nichts, ohne Fehler

**REQ-005 — Die Tageszeit folgt der Uhrzeit (V-20).** Wähle ich eine Uhrzeit, wird die Tageszeit
gewählt, in die sie fällt: ab 17:00 „Abend“, ab 11:00 „Mittag“, sonst „Vormittag“ (der Kochbeginn
der Tageszeiten, `slotStartTime`). Gilt im Eintragsfenster, in „Hinzufügen“, beim Verschieben eines
Termins und in „Serie bearbeiten“. Offline: offline lesend.

- AC-017: Angenommen „Bouldern“ steht unter „Abend“ · Wenn ich die Uhrzeit 10:00 wähle · Dann steht
  „Bouldern“ unter „Vormittag“ Und der Chip „Vormittag“ ist gewählt
- AC-018: Angenommen „Bouldern“ unter „Vormittag“ · Wenn 12:30 · Dann „Mittag“; Wenn 19:00 · Dann
  „Abend“
- AC-019: Angenommen „Bouldern“ um 10:00 unter „Vormittag“ · Wenn ich die Uhrzeit entferne · Dann
  bleibt „Vormittag“ Und eine Tageszeit, die der Tag nicht erlaubt (Reste vor ihrem Gericht) oder
  ein unbekannter Tageszeit-Name bleibt unverändert

**REQ-006 — Beim Schließen bleibt die Uhrzeit stehen (V-21).** Das ausfahrende Fenster zeigt die
gewählte Uhrzeit bis zuletzt. Offline: offline vollständig (nur Anzeige).

- AC-020: Angenommen Uhrzeit „19 : 30“ bis „22 : 00“ · Wenn das Fenster ausfährt · Dann zeigt die
  Kopie „19 : 30“ und „22 : 00“, nicht „– : 00“

**REQ-007 — Ruhige Zeitfelder, „bis“ startet bei Start + 1 h (V-32).** Das ✕ einer Uhrzeit hat
seinen Platz, auch wenn noch keine gewählt ist, damit nichts springt. Tippe ich auf die leere
Stunde von „bis“, steht „bis“ auf Uhrzeit + 1 h (wie im Kalender des iPhones); ✕ nimmt es wieder
weg. Offline: offline lesend.

- AC-021: Angenommen Uhrzeit leer · Wenn ich 19 wähle · Dann bleiben „bis“ und die Felder an ihrem
  Platz
- AC-022: Angenommen Uhrzeit 19:30, „bis“ leer · Wenn ich auf die Stunde von „bis“ tippe · Dann
  steht „bis“ auf „20 : 30“
- AC-023: Angenommen Uhrzeit 23:30 · Dann startet „bis“ bei „0 : 30“ Und ohne Uhrzeit bleibt „bis“
  beim Tippen leer

**REQ-008 — Einrückung der Notiz (V-42, unsicher).** Erst nachstellen; nur wenn es sich zeigt:
Listen und Absätze der Notiz stehen bündig wie in DESIGN.md. Offline: offline vollständig.

- AC-024: Angenommen die Notiz „Absatz“ und darunter „- Punkt“ · Dann beginnen Absatz und
  Aufzählungszeichen an derselben Kante

## Entscheidungen

1. **V-02:** „Fertig“ räumt weiter alle Erledigten auf (Spec 0025, AC-043, „auch Brot“; Spec 0108,
   Entscheidung 5: Aufräumen online, „Rückgängig“ holt nur die Posten); geändert wird nur der
   Hinweis, damit er nennt, was geht. Grund: AC-043 ist bewusst so; ein „Fertig“, das ältere
   Erledigte stehen lässt, würde „Erledigt“ auf Dauer füllen. Hinweis und Löschen kommen aus einer
   reinen Funktion (`finishOutcome`), die dieselbe Menge zählt, die `clearCheckedItems` löscht.
   Ändert den Hinweis von Spec 0025, AC-043, wenn Ältere dabei sind.
2. **V-03:** neue Spalte `activity_series.notes` mit denselben Regeln wie
   `meal_plan_entries.notes`; Termine tragen sie wie `note`. Ein Termin hat keine eigene Notiz;
   geändert wird sie in „Serie bearbeiten“ (ab heute, Spec 0041, AC-009).
3. **V-04:** nur ein nicht leerer, geänderter Entwurf wird beim Schließen gespeichert; Löschen eines
   Kommentars bleibt ausdrücklich („Speichern“ leer), damit ein versehentliches Leeren nichts
   löscht.
4. **V-05: Rückgängig statt Rückfrage.** Sterne setzen und ändern geht in der App ohne Rückfrage mit
   „Rückgängig“ („Wie war’s?“, Termin bewerten); eine Rückfrage für ein × wäre ein Umweg-Klick.
   „Rückgängig“ bringt den Kommentar mit, also geht nichts verloren.
5. **V-20:** Grenzen aus `slotStartTime` (Vormittag 8, Mittag 11, Abend 17), keine neuen Zahlen;
   vor 8 Uhr Vormittag. Ergänzt Spec 0085, Entscheidung 3: eine vorhandene Uhrzeit sortiert weiter
   nur innerhalb ihrer Tageszeit; nur das Wählen einer Uhrzeit wählt die Tageszeit mit.
6. **V-32:** „bis“ wird erst beim Tippen auf seine leere Stunde vorbelegt, nicht beim Wählen der
   Uhrzeit: „bis“ bleibt freiwillig, gespeichert wird es nur, wenn man es angefasst hat.

## Daten

- Neu: `activity_series.notes text` (1–1000 Zeichen, keine Steuerzeichen, wie
  `meal_plan_entries.notes`), Grant für insert/update, Eintrag in der Liste von `apply_changes`.
  Cache: neue, leere Spalte, ganze Zeilen werden abgelegt, daher kein neuer `CACHE_VERSION`.
- Gelöscht wird wie bisher: bei „Fertig“ die erledigten Posten (`clear_checked_items`), bei × die
  eigenen Sterne mit Kommentar (`set_visit_rating`, `set_trip_rating`). Keine personenbezogenen
  Daten neu.

## Risiken

| Risiko                                                    | Gegenmaßnahme                                                              | Test                                                    |
| --------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------- |
| „Fertig“ löscht mehr, als der Hinweis sagt                | Hinweis und Löschen aus derselben Menge (`finishOutcome`, alle Erledigten) | Core `shopping-mode.test.ts` (AC-001–AC-005)            |
| „Fertig“ löscht offline oder ohne Erledigte               | `finishOutcome` löscht nur online und nur mit Erledigten                   | Core (AC-004, AC-005)                                   |
| Fremder Haushalt / abgemeldet räumt eine Liste auf        | bestehende Prüfung in `clear_checked_items`                                | pgTAP `store_rpcs.test.sql` (AC-011, AC-005, bestehend) |
| „Rückgängig“ verliert Posten                              | `snapshot()` vor dem Aufräumen, `restore_cleared_items`                    | pgTAP `restore_cleared_items.test.sql` (bestehend), e2e |
| × verliert den Kommentar endgültig                        | „Rückgängig“ setzt Sterne und Kommentar in einem Aufruf                    | API `commands-visits`, `commands-trips` (AC-014–AC-016) |
| Notiz einer Serie: fremder Haushalt, abgemeldet, ungültig | RLS von `activity_series`, Grant nur Spalte, Prüfung wie bei Einträgen     | pgTAP `activity_series_notes.test.sql` (AC-010)         |
| Migration bricht ältere Geräte                            | nur neue, leere Spalte; ältere Apps schreiben sie nie                      | `schema_lint`, Core `sync-diff`                         |

## Umsetzung

- [ ] 1. V-02: `finishOutcome` in Core, „Fertig“ nutzt es (AC-001–AC-006)
- [ ] 2. V-03: Migration `activity_series_notes`, pgTAP, Core/API/App (AC-007–AC-010)
- [ ] 3. V-04: Kommentar-Entwurf beim Schließen (AC-011–AC-013)
- [ ] 4. V-05: „Bewertung gelöscht“ mit „Rückgängig“ samt Kommentar (AC-014–AC-016)
- [ ] 5. V-20: `slotForTime` in Core, vier Formulare (AC-017–AC-019)
- [ ] 6. V-21: Kopie übernimmt die gewählten Werte der Auswahllisten (AC-020)
- [ ] 7. V-32: Platz für ✕, „bis“ startet bei Uhrzeit + 1 h (AC-021–AC-023)
- [ ] 8. V-42 nachstellen (AC-024)
- [ ] Nachweis: `pnpm format && pnpm check` grün, `pnpm exec supabase test db`, e2e eigene Konfiguration

## Nachweis
