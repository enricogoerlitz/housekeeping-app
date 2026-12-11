---
status: umgesetzt
datum: 2026-12-10
---

# 0119 — Runde 5: Einkaufen, Kalendereintrag, Bewertung

**Quelle:** UX-Review 4 (`tmp/ux-review-4/REVIEW.md`), Befunde V-02, V-03, V-04, V-05, V-20, V-21,
V-32 und V-42 (unsicher); von Enrico alle freigegeben. **Korrektur von Enrico (10.12.2026)** zum
Einkaufsgang (Spec 0108): „‚Fertig‘ ist mein Schließen-Button der View, aber nicht das Abschließen!
Wenn in der Einkaufsview alles fertig ist und nichts auf ‚später einkaufen‘ liegt, kann ‚Fertig‘
die Session beenden, ansonsten soll sie bestehen bleiben, gerne mit Button oben ‚Session beenden‘.
Ich will kurz raus aus der Einkaufsview und wieder in die Session rein.“ – „Auf dem Handy
‚Einkaufen‘ als FAB, nur mit Einkaufssymbol.“ – „Wenn man aus der Einkaufsview kommt, bitte nicht
diese Meldungen mit Rückgängig, nervt!“ Dazu V-13 (Knopfzeile der Einkaufsliste bleibt halb
stehen). **Kritischer Pfad:** ja: Löschen (Aufräumen der Einkaufsliste beim Beenden des
Einkaufsgangs), Laden-Warteschlange (Beenden offline), Migration (`activity_series.notes`).

## Ziel

Was ich tippe und sehe, geht nicht verloren und stimmt mit dem überein, was passiert: „Fertig“ im
Laden schließt nur, der Einkaufsgang läuft weiter, bis ich ihn ausdrücklich beende, und das Beenden
sagt vorher, was es von der Liste nimmt; „Einkaufen“ liegt auf dem Handy als runder Knopf unter dem
Daumen; Notiz und Kommentar überstehen Rhythmus und „Fertig“; ein
Tipp auf × an den Sternen lässt sich zurücknehmen. Die Uhrzeit eines Eintrags verhält sich ruhig
und passt zur Tageszeit.

## Nicht-Ziele

- Das Beenden räumt anders auf als bisher „Fertig“ (Spec 0025, AC-043: alle Erledigten gehen, auch
  ältere): nur die Meldung ändert sich.
- Ein Verlauf beendeter Einkaufsgänge; „Rückgängig“ für das Beenden (Spec 0108, Nicht-Ziel).
- Die Anordnung am Desktop (Knopfzeile „Einkaufen / + Aus Kalender …“ bleibt).
- Eine Notiz je einzelnem Termin einer Serie (eine Notiz gilt für die ganze Serie).
- Ein Entwurf des Kommentars, der ein Schließen ohne Netz übersteht.

## Anforderungen

**REQ-001 — „Einkauf beenden“ nennt vorher, was es wegräumt (V-02).** „Einkauf beenden“ fragt
nach, bevor es den Einkaufsgang für alle beendet; die Frage zählt alle Posten, die von der Liste
gehen: die dieses Einkaufsgangs („gekauft“) und die älteren aus „Erledigt“, und was bleibt. Ohne
Abgehakte wird nichts gelöscht. Offline: offline vollständig für das Beenden (Laden-Warteschlange),
das Aufräumen bleibt online (Spec 0108, Entscheidung 5); die Frage sagt es.

- AC-001: Angenommen „Brot“ und „Joghurt“ stehen von früher unter „Erledigt“, im Einkaufsgang ist
  nichts abgehakt, 14 offen · Wenn ich online „Einkauf beenden“ tippe · Dann fragt es „Einkauf
  beenden?“ mit „Von der Liste gehen: 2 aus „Erledigt“. 14 Posten bleiben. Der Einkauf endet für
  alle.“ · Wenn ich „Beenden“ tippe · Dann sind beide weg Und es gibt keinen Einkaufsgang mehr
- AC-002: Angenommen 3 im Einkaufsgang abgehakt, „Brot“ von früher erledigt, 13 offen · Dann lautet
  die Frage „Von der Liste gehen: 3 gekauft, 1 aus „Erledigt“. 13 Posten bleiben. …“
- AC-003: Angenommen nur im Einkaufsgang abgehakt (3), 1 offen · Dann „Von der Liste gehen: 3
  gekauft. 1 Posten bleibt. …“
- AC-004: Angenommen nichts ist erledigt · Dann „Abgehakt ist nichts. 14 Posten bleiben. …“ Und
  nach „Beenden“ wird nichts gelöscht
- AC-005: Angenommen offline mit Erledigten · Dann „Ohne Netz bleiben die Abgehakten unter
  „Erledigt“. Der Einkauf endet für alle.“ Und nach „Beenden“ wird nichts gelöscht Und der
  Einkaufsgang endet mit Netz beim Server
- AC-006: Angenommen AC-001 · Wenn ich „Abbrechen“ tippe · Dann bleiben „Brot“, „Joghurt“ und der
  Einkaufsgang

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

**REQ-004 — × an den Sternen lässt sich zurücknehmen (V-05).** _Abgelöst durch Spec 0146, REQ-001: das × gibt es nicht mehr._ × löscht Sterne und Kommentar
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

**REQ-009 — „Fertig“ schließt nur.** „Fertig“ in „Einkaufen“ schließt die Ansicht; der
Einkaufsgang läuft für alle weiter, mit Fortschritt, „Im Wagen“ und „ein andermal“, und nichts wird
aufgeräumt. Nur wenn nichts mehr offen ist (auch nichts „nicht da“) und nichts ein andermal ist,
beendet „Fertig“ ihn mit, wie „Einkauf beenden“, ohne Frage. Beim Verlassen erscheint keine Meldung,
auch keine mit „Rückgängig“. Offline: offline vollständig (Schließen; Beenden über die
Laden-Warteschlange, das Aufräumen entfällt dann).

- AC-025: Angenommen „Milch“ abgehakt, „Brot“ ein andermal, „Eier“ offen („1/2“) · Wenn ich
  „Fertig“ tippe · Dann bin ich auf der Einkaufsliste Und es erscheint keine Meldung Und „Milch“
  steht abgehakt unter „Erledigt“ Und beim Server läuft der Einkaufsgang
- AC-026: Angenommen dasselbe · Wenn ich „Einkaufen“ wieder öffne · Dann „1/2“, „Im Wagen (1)“ und
  „1 ein andermal“ Und Nadja sieht auf ihrem Gerät denselben Einkaufsgang
- AC-027: Angenommen alles im Einkaufsgang ist abgehakt und nichts ein andermal · Wenn „Fertig“ ·
  Dann endet der Einkaufsgang für alle Und die Abgehakten gehen von der Liste Und es erscheint keine
  Meldung
- AC-028: Angenommen „Brot“ ist ein andermal, sonst alles abgehakt, oder „Eier“ ist „nicht da“ ·
  Wenn „Fertig“ · Dann läuft der Einkaufsgang weiter
- AC-029: Angenommen offline und alles abgehakt · Wenn „Fertig“ · Dann endet der Einkaufsgang auf
  dem Gerät sofort und mit Netz beim Server Und nichts wird gelöscht

**REQ-010 — „Einkauf beenden“ oben.** Läuft ein Einkaufsgang, steht ganz oben auf der
Einkaufsliste (Handy und Desktop) die Zeile „Einkauf läuft · 1 von 3“ bzw. „Nadja (Test) kauft
gerade ein · 1 von 3“ mit dem Knopf „Beenden“ („Einkauf beenden“); in „Einkaufen“ steht „Einkauf
beenden …“ im ⋯ des Kopfs. Beides fragt wie REQ-001 und beendet für alle. Offline: offline
vollständig (Knopf bleibt aktiv, REQ-001, AC-005).

- AC-030: Angenommen Enricos Einkaufsgang läuft („1/3“) · Dann zeigt die Einkaufsliste oben „Einkauf
  läuft · 1 von 3“ mit „Beenden“ Und ohne Einkaufsgang gibt es die Zeile nicht
- AC-031: Angenommen Enrico und Nadja sind im selben Einkaufsgang · Wenn Nadja auf der Liste
  „Beenden“ und in der Frage „Beenden“ tippt · Dann gibt es beim Server keinen Einkaufsgang mehr Und
  bei Enrico verschwindet die Zeile
- AC-032: Angenommen ich bin in „Einkaufen“ · Wenn ⋯ › „Einkauf beenden …“ und „Beenden“ · Dann
  endet der Einkaufsgang Und ich bin auf der Einkaufsliste

**REQ-011 — „Einkaufen“ als runder Knopf auf dem Handy (V-13).** Auf dem Handy ersetzt ein runder
Knopf unten rechts über „Was fehlt?“ die Knopfzeile „Einkaufen / + Aus Kalender …“: nur das
Einkaufssymbol, für Screenreader „Einkaufen“. „Aus Kalender …“ steht im ⋯ der Einkaufsliste und
als Knopf im Leerzustand; ⋯ steht im Kopf neben der Zeile mit den Gerichten. Desktop bleibt, wie er
ist. Offline: offline vollständig („Aus Kalender …“ wie bisher nur online).

- AC-033: Angenommen Handy, 3 Posten offen · Dann steht unten rechts der runde Knopf „Einkaufen“ Und
  es gibt keine Knopfzeile über der Liste · Wenn ich ihn tippe · Dann öffnet „Einkaufen“
- AC-034: Angenommen Handy · Wenn ⋯ › „Aus Kalender …“ · Dann öffnet der Vorratscheck Und bei leerer
  Liste steht „Aus Kalender …“ als Knopf im Leerzustand
- AC-035: Angenommen nichts ist offen oder die Tastatur ist offen · Dann gibt es den runden Knopf
  nicht
- AC-036: Angenommen Handy · Wenn ich die Liste 20–40 pt nach oben schiebe und loslasse · Dann
  steht keine Knopfzeile halb unter dem Kopf

## Entscheidungen

1. **V-02:** Das Beenden räumt weiter alle Erledigten auf (Spec 0025, AC-043, „auch Brot“; Spec
   0108, Entscheidung 5: Aufräumen online); geändert wird nur die Meldung, damit sie nennt, was
   geht. Grund: AC-043 ist bewusst so; ein Beenden, das ältere Erledigte stehen lässt, würde
   „Erledigt“ auf Dauer füllen. Frage und Löschen kommen aus einer reinen Funktion
   (`endRunPrompt`), die dieselbe Menge zählt, die `clearCheckedItems` löscht. Seit Enricos
   Korrektur gilt das für „Einkauf beenden“ statt für „Fertig“ (Entscheidung 7).
2. **V-03:** neue Spalte `activity_series.notes` mit denselben Regeln wie
   `meal_plan_entries.notes`; Termine tragen sie wie `note`. Ein Termin hat keine eigene Notiz;
   geändert wird sie in „Serie bearbeiten“ (ab heute, Spec 0041, AC-009).
3. **V-04:** nur ein nicht leerer, geänderter Entwurf wird beim Schließen gespeichert; Löschen eines
   Kommentars bleibt ausdrücklich („Speichern“ leer), damit ein versehentliches Leeren nichts
   löscht.
4. **V-05: Rückgängig statt Rückfrage.** Sterne setzen und ändern geht in der App ohne Rückfrage mit
   „Rückgängig“ („Wie war’s?“, Termin bewerten); eine Rückfrage für ein × wäre ein Umweg-Klick.
   „Rückgängig“ bringt den Kommentar mit, also geht nichts verloren. Seit Spec 0120, REQ-003
   zeigen Setzen und Ändern der Sterne kein „Rückgängig“ mehr; das × bleibt so.
5. **V-20:** Grenzen aus `slotStartTime` (Vormittag 8, Mittag 11, Abend 17), keine neuen Zahlen;
   vor 8 Uhr Vormittag. Ergänzt Spec 0085, Entscheidung 3: eine vorhandene Uhrzeit sortiert weiter
   nur innerhalb ihrer Tageszeit; nur das Wählen einer Uhrzeit wählt die Tageszeit mit.
6. **V-32:** „bis“ wird erst beim Tippen auf seine leere Stunde vorbelegt, nicht beim Wählen der
   Uhrzeit: „bis“ bleibt freiwillig, gespeichert wird es nur, wenn man es angefasst hat. Vorbelegt
   wird beim Fokus, nicht bei `pointerdown`: eine Änderung bei `pointerdown` hielt Safari auf dem
   iPhone davon ab, das Rad beim ersten Tippen zu öffnen. Ein Fokus per Tab belegt nichts vor.
7. **„Fertig“ schließt nur (Enrico, 10.12.).** Ersetzt Spec 0108, REQ-002 („endet nur mit
   ‚Fertig‘“, AC-008–AC-010 mit „Fertig“) und Spec 0025, AC-043 („Fertig“ räumt auf, Hinweis mit
   „Rückgängig“) sowie Spec 0102, AC-006 (Hinweis nach „Fertig“). Beendet wird mit „Einkauf
   beenden“; „Fertig“ beendet nur mit, wenn im Einkaufsgang nichts mehr offen ist: dann gibt es
   nichts mehr zu tun, und die Liste soll danach aufgeräumt sein. Offen heißt nicht abgehakt, also
   auch „nicht da“ und „ein andermal“ (von mir entschieden: wer etwas nicht bekommen hat, will es
   vielleicht im selben Einkaufsgang woanders holen).
8. **„Einkauf beenden“ fragt nach, statt „Rückgängig“ anzubieten.** Es löscht Posten (wie jedes
   Löschen in der App, Spec 0036, Entscheidung 1) und beendet den Einkaufsgang für alle;
   „Rückgängig“ könnte nur die Posten zurückholen, nicht den Einkaufsgang mit seinem Beginn (Spec
   0108, Nicht-Ziel). Die Frage ist die Meldung von V-02; danach kommt keine weitere.
9. **Wo „Einkauf beenden“ steht:** als Zeile ganz oben auf der Einkaufsliste, nur solange ein
   Einkaufsgang läuft; sie ersetzt dort die Zeile „… kauft gerade ein“ (Spec 0006, AC-011) und
   zeigt auch den eigenen Einkaufsgang. In „Einkaufen“ im ⋯ neben „Fertig“, damit „Fertig“ der
   eine Weg hinaus bleibt. Offline bleibt der Knopf aktiv: Beenden geht über die
   Laden-Warteschlange, die Frage sagt, dass die Abgehakten bleiben.
10. **Runder Knopf ohne Zahl:** der rote Kreis bedeutet in der App „neu, schau hin“ (Auswahl,
    Glocke); den Fortschritt zeigt die Zeile oben. Ohne Offenes gibt es nichts einzukaufen, der Knopf
    fehlt dann (bisher: ausgegraut). „Aus Kalender …“ ins ⋯ (Handy): im Kopf ist neben
    „Einkaufsliste“ und den drei Symbolen kein Platz für einen weiteren Knopf; im Leerzustand, wo es
    der nächste Schritt ist, steht es als Knopf. Ohne Knopfzeile über der Liste ist V-13 behoben.

## Daten

- Neu: `activity_series.notes text` (1–1000 Zeichen, keine Steuerzeichen, wie
  `meal_plan_entries.notes`), Grant für insert/update, Eintrag in der Liste von `apply_changes`.
  Cache: neue, leere Spalte, ganze Zeilen werden abgelegt, daher kein neuer `CACHE_VERSION`.
- Gelöscht wird wie bisher: beim Beenden des Einkaufsgangs die erledigten Posten (`clear_checked_items`), bei × die
  eigenen Sterne mit Kommentar (`set_visit_rating`, `set_trip_rating`). Keine personenbezogenen
  Daten neu.

## Risiken

| Risiko                                                    | Gegenmaßnahme                                                           | Test                                                    |
| --------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------- |
| Beenden löscht mehr, als die Frage sagt                   | Frage und Löschen aus derselben Menge (`endRunPrompt`, alle Erledigten) | Core `shopping-mode.test.ts` (AC-001–AC-005)            |
| Beenden löscht offline oder ohne Erledigte                | `endRunPrompt` löscht nur online und nur mit Erledigten                 | Core (AC-004, AC-005)                                   |
| Versehentliches Beenden löscht ohne Weg zurück            | Frage vor dem Beenden, „Abbrechen“ lässt alles (Entscheidung 8)         | e2e (AC-006, AC-031)                                    |
| Während die Frage offen ist, hakt jemand ab oder Netz weg | `endShoppingRunAsAsked` zählt beim „Beenden“ neu; anders → neue Frage   | API `commands-shopping-run` (Risiken, AC-005)           |
| „Fertig“ beendet still, obwohl noch etwas offen ist       | `finishEndsRun`: nur ohne einen nicht abgehakten Posten                 | Core (AC-027, AC-028)                                   |
| Fremder Haushalt / abgemeldet beendet einen Einkaufsgang  | bestehende Prüfung in `end_shopping_run`                                | pgTAP `shopping_runs.test.sql` (Spec 0108, AC-016)      |
| Fremder Haushalt / abgemeldet räumt eine Liste auf        | bestehende Prüfung in `clear_checked_items`                             | pgTAP `store_rpcs.test.sql` (AC-011, AC-005, bestehend) |
| × verliert den Kommentar endgültig                        | „Rückgängig“ setzt Sterne und Kommentar in einem Aufruf                 | API `commands-visits`, `commands-trips` (AC-014–AC-016) |
| Notiz einer Serie: fremder Haushalt, abgemeldet, ungültig | RLS von `activity_series`, Grant nur Spalte, Prüfung wie bei Einträgen  | pgTAP `activity_series_notes.test.sql` (AC-010)         |
| Migration bricht ältere Geräte                            | nur neue, leere Spalte; ältere Apps schreiben sie nie                   | `schema_lint`, Core `sync-diff`                         |

## Umsetzung

- [x] 1. V-02: `endRunPrompt` in Core, „Einkauf beenden“ fragt damit (AC-001–AC-006)
- [x] 2. V-03: Migration `activity_series_notes`, pgTAP, Core/API/App (AC-007–AC-010)
- [x] 3. V-04: Kommentar-Entwurf beim Schließen (AC-011–AC-013)
- [x] 4. V-05: „Bewertung gelöscht“ mit „Rückgängig“ samt Kommentar (AC-014–AC-016)
- [x] 5. V-20: `slotForTime` in Core, vier Formulare (AC-017–AC-019)
- [x] 6. V-21: Kopie übernimmt die gewählten Werte der Auswahllisten (AC-020)
- [x] 7. V-32: Platz für ✕, „bis“ startet bei Uhrzeit + 1 h (AC-021–AC-023)
- [x] 8. V-42 nachstellen (AC-024)
- [x] 9. „Fertig“ schließt nur, `finishEndsRun` (AC-025–AC-029)
- [x] 10. „Einkauf beenden“ auf der Liste und im ⋯ von „Einkaufen“ (AC-030–AC-032)
- [x] 11. Runder Knopf „Einkaufen“ auf dem Handy, „Aus Kalender …“ im ⋯ (AC-033–AC-036)
- [x] 12. Specs 0025, 0102, 0108 und Glossar markieren
- [x] Nachweis: `pnpm format && pnpm check` grün, `pnpm exec supabase test db`, e2e eigene Konfiguration

## Nachweis

- **Rot zuerst, dann grün (Unit, pgTAP):**
  - Core `shopping-mode.test.ts`: erst 7 rot (V-02-Hinweis), nach Enricos Korrektur 9 rot
    (`endRunPrompt`, `finishEndsRun` fehlen), danach 29/29 grün.
  - Core `prep.test.ts` (`slotForTime`) 3 rot, `activity-series.test.ts` (AC-007) 1 rot.
  - UI `sheet-exit.test.tsx` (V-21) 1 rot, `time-field.test.tsx` (V-32) 5 rot, dazu „Tab belegt
    nichts vor“ 1 rot, danach 18/18 grün.
  - API `commands-visits.backend.test.ts` (AC-014: „expected undefined to be ‚Sehr lecker‘“) rot,
    `commands-activity-series.backend.test.ts` 4 rot, `commands-shopping-run.backend.test.ts`
    (Beenden wie gefragt, neu zählen) 3 rot, danach 16/16 grün.
  - pgTAP `activity_series_notes.test.sql`: rot gegen eine Variante ohne Spalte (11/11), danach
    11/11 grün, `schema_lint` grün.
- **e2e** (`tmp/0119/pw.config.ts`, Dev-Server Port 8136, ohne Reset, Projekt `phone`, eigene
  Haushalte „Runde5 …“ bzw. „E2E Einkaufsgang …“, danach gelöscht):
  - Gegen den alten Code rot: V-02 („0 gekauft · 1 bleiben“), V-03, V-04, V-32 (Versatz x181/y0 →
    x29/y46). Nach der Korrektur gegen den Stand davor: „Fertig“ schließt nur (AC-025),
    `list-from-plan` noch da (AC-033), keine Zeile `list-run` (AC-027) und die Zwei-Geräte-Prüfung
    (AC-031) rot, 3/3.
  - Danach grün: `rundgang-runde5-0119` 7/7 (AC-001–AC-007, AC-011, AC-014, AC-017, AC-021,
    AC-022, AC-025–AC-035); `rundgang-einkaufsgang-0108` 2/2 mit Enrico und Nadja auf zwei
    Geräten: Nadjas „Fertig“ schließt nur, der Einkaufsgang bleibt bei beiden (Server: eine Zeile),
    Nadjas „Beenden“ auf der Liste beendet ihn für beide; `rundgang-handy` „spec 0119, AC-033“ bei
    375/390/402 px 3/3; `kommentare-0098`, `reisen-bewerten-0099`, `kalender-bewerten-0079`,
    `besuche-0079` grün.
  - Dafür liest `e2e/helpers.ts` die Adresse des zweiten Geräts aus `E2E_BASE_URL` (sonst wie
    bisher Port 8790).
  - Nicht gelaufen, weil sie die Demodaten neu laden (`freshSeed`): `rundgang-liste`,
    `rundgang-einkauf`, `rundgang-dauerposten`, `rundgang-backend-anmeldung` und Spec 0096/0097;
    angepasst (Hilfsfunktion `openFromPlan`, „Fertig“ ohne Hinweis, Rückfrage beim Beenden).
- **iPhone-Simulator** (iPhone 17 Pro, Safari, hell und dunkel):
  - V-21: Video vorher zeigt „– : 00“ und „bis – : 00“ in der ausfahrenden Kopie, nachher 19:30
    und 22:00 (`tmp/0119/sim/v21-before.mp4`, `v21-after.mp4`).
  - V-32: mit `pointerdown` belegte der erste Tipp „bis“ vor, öffnete aber das Rad nicht; beim
    Fokus öffnet das Rad beim ersten Tipp auf „20“ (19:30 + 1 h) (Entscheidung 6).
  - V-05 dunkel: × zeigt „Bewertung gelöscht · Rückgängig“; V-04: „Du · Sehr lecker“ nach
    „Speichern“.
  - Einkaufsliste: runder Knopf über „Was fehlt?“, ⋯ rechts neben den Gerichten mit „Aus
    Kalender …“, Zeile „Einkauf läuft · 0 von 14 · Beenden“; in „Einkaufen“ ⋯ › „Einkauf beenden …“
    mit der Rückfrage; „Fertig“ ohne Meldung. Desktop (1440 × 900): Zeile über der unveränderten
    Knopfzeile.
- **V-42** nicht nachstellbar: in der Notiz des Heute-Fensters stehen Absätze mit dem Feldeinzug
  (bewusst, Review 03.12., #39), Aufzählungszeichen hängen einheitlich; im Eintragsfenster ist die
  Notiz ein reines Textfeld (`tmp/0119/v42-today.png`).
- **V-13** behoben: auf dem Handy gibt es keine Knopfzeile mehr über der Liste (REQ-011).
- **Migration** `20261210113558_activity_series_notes` lokal mit `supabase migration up`
  angewendet (geteilte Datenbank, kein Reset).
- **Security-Check** (Diff, `security-auditor`): keine Befunde kritisch/hoch/mittel. `apply_changes`
  ist bis auf „notes“ in den beiden Listen von `activity_series` zeilengleich zur Vorgängerin.
  Befund „niedrig“: „Beenden“ löschte, was beim Bestätigen abgehakt war, nicht was die Frage
  nannte; Hinweis: Netz weg zwischen Frage und Bestätigung. Beides behoben mit
  `endShoppingRunAsAsked` (zählt neu, fragt bei Abweichung erneut), Risiken-Zeile oben.
- `pnpm format && pnpm check` grün (20/20 Aufgaben; beim ersten Lauf unter Last 2 Zeit-Tests in
  `photos-remote.backend.test.ts` rot, einzeln 46/46 grün und im zweiten Lauf grün).
