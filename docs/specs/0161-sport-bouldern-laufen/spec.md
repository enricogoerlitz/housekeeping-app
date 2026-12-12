---
status: freigegeben
datum: 2026-12-12
---

# 0161 — Sport: Bouldern als Verlauf, Laufen auf einen Blick

**Quelle:** Enricos Rückmeldung zur Vorschau von Sport 2.0 am 12.12.2026 (Entscheidungen final;
offene Punkte nach eigener Empfehlung, unten unter „Entscheidungen“). **Kritischer Pfad:** ja:
Migration (Prüffunktionen `private.workout_track_valid`, `private.workout_routes_valid`), Offline-
Warteschlange der Trainings (alles schreibt weiter über `save_workout`), Edge Function mit KI
(`ai-workout-capture`, nur Schema und Prompt erweitert).

## Ziel

Beim Bouldern stehen die Routen in der Reihenfolge, in der Enrico sie geklettert hat – als Verlauf –,
er kann sie verschieben, Versuche mit − / + zählen und zu jeder Route eine kurze Notiz direkt in der
Zeile schreiben. Beim Laufen sieht und ändert er alle Werte eines Laufs direkt auf der Trainingsseite
(wie früher in seiner Tabelle), mit Kilometerzeiten und daraus berechneten Zwischenzeiten, und kann
unter „Fortschritt“ seine Läufe nach Distanzbereich gegenüberstellen. Gelöst, wenn er das auf Handy
und Desktop so vorfindet.

## Nicht-Ziele

- Satz-Zellen der Kraftübungen (Spec 0159) und das Start-Blatt / die Reihenfolge der Sportarten
  (Spec 0160): `workout-exercises.tsx`, `set-table.tsx`, `training-start.tsx`, `plan-choice.tsx`,
  `entry-trainings.tsx` und die Demo-Daten bleiben unberührt.
- Keine Tabelle mit allen Läufen auf der Trainingsseite; die Gegenüberstellung steht unter
  „Fortschritt“.
- Kein Diagramm der Läufe, keine Bestwerte nach Distanzbereich (Bestwerte bleiben die von 0139).
- Keine Kalorien je Kilometer und keine geschätzten Kalorien mehr (nur die gemessenen aktiven kcal
  des Trainings).

## Anforderungen

### Bouldern und Klettern (Routen)

**REQ-001 — Routen als Verlauf.** Die Routen eines Trainings stehen in der Reihenfolge der Liste:
die zuerst eingetragene oben, neue kommen unten dazu. Quelle: „ich trage blau, grün, gelb ein, dann
steht grün, gelb, blau da“. Offline: offline vollständig.

- AC-001: Angenommen ich lege nacheinander Blau, Grün und Gelb an · Wenn ich die Routen sehe · Dann
  stehen sie als Blau, Grün, Gelb von oben nach unten
- AC-002: Angenommen eine leere Routenliste · Wenn ich sie sehe · Dann steht „Tipp auf den Grad oder
  die Farbe deiner ersten Route.“

**REQ-002 — Routen verschieben.** Eine Route rückt mit „↑“ / „↓“ in der Zeile (Desktop) oder mit
„Nach oben“ / „Nach unten“ im Menü ⋯ (Handy) einen Platz weiter; kein Ziehen (Enrico, 12.12.). Gespeichert
wird die ganze Liste in der neuen Reihenfolge. Offline: offline vollständig.

- AC-003: Angenommen Blau, Grün, Gelb · Wenn ich Gelb an Platz 1 schiebe · Dann ist die Reihenfolge
  Gelb, Blau, Grün und die Routen behalten Werte und ids
- AC-004: Angenommen eine Route · Wenn ich sie an einen Platz außerhalb der Liste schiebe oder ihre id
  unbekannt ist · Dann bleibt die Liste unverändert
- AC-005: Angenommen das Training einer Ehemaligen · Wenn ich die Routen sehe · Dann sind Pfeile und
  Menü gesperrt

**REQ-003 — Versuche mit − / +.** Jede Route zeigt ihre Versuche mit „−“ und „+“ daneben; der Knopf
„Versuch“ entfällt, ebenso jede kurze Einblendung danach. „Top“ / „Flash“ ist ein Schalter in der
Zeile, so hoch wie „−“ / „+“ und mit etwas Abstand dahinter. Alle Zeilen stehen in festen Spalten
(Zähler und Schalter mit fester Breite), nichts springt von Zeile zu Zeile. Offline: offline vollständig.

- AC-006: Angenommen eine offene Route mit 2 Versuchen · Wenn ich „+“ tippe · Dann hat sie 3 Versuche
  und es erscheint keine Meldung
- AC-007: Angenommen eine Route mit 0 Versuchen · Wenn ich „−“ tippe · Dann bleibt es bei 0 („−“ ist
  gesperrt); bei 999 ist „+“ gesperrt
- AC-008: Angenommen eine Route mit Flash (1 Versuch) · Wenn ich „+“ tippe · Dann ist sie Top mit 2
  Versuchen
- AC-009: Angenommen eine offene Route mit 3 Versuchen · Wenn ich „Top“ tippe · Dann ist sie Top mit
  3 Versuchen; mit 0 oder 1 Versuch wird sie Flash mit 1 Versuch
- AC-010: Angenommen eine Route mit Top · Wenn ich „Top“ noch einmal tippe · Dann ist sie wieder
  offen und behält ihre Versuche

**REQ-004 — Notiz je Route in der Zeile.** Jede Route hat eine einzeilige Notiz, in der Zeile als
gedämpfter Text hinter Grad und Farbe („Gelb · Überhang links“, eine Zeile, gekürzt). Hinzufügen oder
ändern über das Menü ⋯ der Zeile („Notiz hinzufügen“ / „Notiz ändern“), das ein Blatt mit einem
einzeiligen Feld öffnet; „Speichern“ oder Enter speichert, Schließen oder Escape bricht ab (Enrico,
12.12.: kein dauernd sichtbares Eingabefeld, kein Stift). Offline: offline vollständig.

- AC-011: Angenommen die Route Gelb · Wenn ich in ⋯ „Notiz hinzufügen“ wähle, „Überhang links“ schreibe
  und speichere · Dann steht „Gelb · Überhang links“ als Text in der Zeile und die Route hat die Notiz
- AC-034: Angenommen die Route Gelb mit der Notiz „alt“ · Wenn ich in ⋯ „Notiz ändern“ wähle, „neu“
  schreibe und Escape drücke · Dann bleibt „alt“
- AC-012: Angenommen eine Route mit Notiz · Wenn ich das Feld leere · Dann hat sie keine Notiz mehr
- AC-013: Angenommen ein Text über 120 Zeichen oder mit Steuerzeichen · Wenn ich ihn speichere · Dann
  wird er abgelehnt und die alte Notiz steht wieder da
- AC-014: Angenommen eine Route mit der Notiz „x“ · Wenn ich sie über „Route bearbeiten“ ändere ·
  Dann bleibt die Notiz erhalten

### Laufen (Strecke)

**REQ-005 — Alle Werte eines Laufs auf der Seite.** Die Strecke zeigt ihre Werte als kompaktes Raster
direkt auf der Trainingsseite, jeder Wert dort änderbar (kein Dialog): Zeit, Strecke (km), Pace
(berechnet), Puls Ø, Puls max, Watt, Schritte/min, Schrittlänge (m), aktive kcal, Höhenmeter, Ziel
(Freitext), dazu Belastung und Distanzbereich. Quelle: „Ich will beim Lauftraining alles sehen“.
Offline: offline vollständig.

- AC-015: Angenommen ein Lauf ohne Werte · Wenn ich die Seite öffne · Dann stehen alle Felder leer da,
  ohne „Noch keine Strecke“ und ohne „Bearbeiten“
- AC-016: Angenommen ein Lauf · Wenn ich Zeit „28:30“ und Strecke „5,2“ eintrage · Dann zeigt Pace
  „5:29 /km“ und die Dauer des Trainings ist 1710 s
- AC-017: Angenommen ein Lauf · Wenn ich Watt „240“, Schrittlänge „1,05“ und Ziel „Ø 7'30'' 5 km“
  eintrage · Dann hat die Strecke `watts` 240, `strideCm` 105 und `goal` „Ø 7'30'' 5 km“
- AC-018: Angenommen ein Lauf · Wenn ich Puls „300“, Watt „abc“ oder Schrittlänge „5“ eintrage · Dann
  wird der Wert mit Grund abgelehnt und der alte steht wieder da
- AC-019: Angenommen ein Lauf mit Strecke 5,2 km · Wenn ich das Feld Strecke leere · Dann hat die
  Strecke keine Distanz mehr; ohne jeden Wert ist die Strecke `null`
- AC-020: Angenommen Strecke, Zeit und Schritte/min, aber keine Schrittlänge · Wenn ich die Seite
  sehe · Dann steht die berechnete Schrittlänge „≈ 1,09“ neben der Beschriftung, nicht als graue
  Zahl im leeren Feld (0157: leere Felder ohne Beispielzahlen)

**REQ-006 — Kilometerzeiten und Zwischenzeiten.** Unter den Werten stehen die Kilometer „1. km, 2. km …“
mit ihrer Zeit, je einer eintragbar und entfernbar; der letzte darf ein Rest unter 1 km sein. Daraus
berechnet: die Zeit bei 3, 5, 7, 10, 15, 20 und 21,1 km, soweit die Kilometer reichen. Offline:
offline vollständig.

- AC-021: Angenommen ein Lauf über 3,55 km · Wenn ich vier Kilometerzeiten eintrage · Dann sind die
  ersten drei je 1000 m und der vierte 550 m lang, und ein fünfter Kilometer wird nicht mehr
  angeboten
- AC-022: Angenommen Kilometer 6:20, 10:28, 9:44, 11:49 · Wenn ich die Zwischenzeiten sehe · Dann
  steht „3 km 26:32“ und keine bei 5 km
- AC-023: Angenommen 22 Kilometer zu je 6:00 · Wenn ich die Zwischenzeiten sehe · Dann steht
  „21,1 km 2:06:36“
- AC-024: Angenommen eine Kilometerzeit „abc“ oder „0:00“ · Wenn ich sie speichere · Dann wird sie
  abgelehnt; eine geleerte Zeit entfernt den Kilometer

**REQ-007 — Distanzbereich.** Jeder Lauf hat einen aus der Strecke abgeleiteten Bereich: unter 3 km,
3–7 km, 7–12 km, über 12 km; er wird nicht gespeichert. Offline: offline vollständig.

- AC-025: Angenommen 3,55 km, 7 km, 12 km und 12,1 km · Wenn der Bereich berechnet wird · Dann ist er
  3–7, 7–12, 7–12 und über 12 km; 2,5 km ist „unter 3 km“, ohne Strecke gibt es keinen

**REQ-008 — Läufe gegenüberstellen.** Unter „Fortschritt“ steht „Läufe“: die Läufe der gezeigten
Personen im Zeitraum, neueste zuerst, je mit Tag, Zeit, Strecke, Pace, Puls Ø, Schritte/min und kcal,
filterbar nach Distanzbereich; ein Tipp öffnet den Lauf. Offline: offline vollständig (aus dem Cache).

- AC-026: Angenommen Läufe über 3,5 km und 10 km im Zeitraum · Wenn ich „7–12 km“ wähle · Dann steht
  nur der 10-km-Lauf da
- AC-027: Angenommen nur Läufe im Bereich 3–7 km · Wenn ich die Filter sehe · Dann gibt es „Alle“ und
  „3–7 km“, keine leeren Bereiche
- AC-028: Angenommen keine Läufe mit Strecke im Zeitraum, oder nur geplante · Wenn ich „Fortschritt“
  öffne · Dann gibt es den Abschnitt „Läufe“ nicht

**REQ-009 — Mit KI ausfüllen liest die neuen Werte.** Die Mitschrift liest aus Screenshots (Apple
Fitness) auch Watt und Schrittlänge eines Laufs und trägt sie ein. Offline: nur online (KI); offline
bleibt die eigene Lesung wie bisher.

- AC-029: Angenommen die KI liefert `avgPowerW` 240 und `strideLengthM` 1,05 · Wenn die Lesung
  übernommen wird · Dann hat die Strecke `watts` 240 und `strideCm` 105
- AC-030: Angenommen die KI liefert `avgPowerW` 5000 oder `strideLengthM` 9 · Wenn die Lesung
  übernommen wird · Dann fehlt der Wert, der Rest wird übernommen

**REQ-010 — Die Datenbank prüft die neuen Werte.** `save_workout` und die Tabelle nehmen `watts`
(0–2000), `strideCm` (30–300), `goal` (1–80 Zeichen, eine Zeile) in der Strecke und `note` (1–120
Zeichen, eine Zeile) in einer Route und lehnen alles andere ab. Offline: — (Server).

- AC-031: Angenommen ein Lauf mit `watts` 240, `strideCm` 105, `goal` „Ø 7'30'' 5km“ · Wenn Enrico ihn
  speichert · Dann ist er gespeichert
- AC-032: Angenommen `watts` 2001, `strideCm` 20, `goal` leer oder mit Zeilenumbruch, oder eine Route
  mit `note` über 120 Zeichen · Wenn er speichert · Dann `invalid_workout`
- AC-033: Angenommen ein Mitglied eines fremden Haushalts oder ein Abgemeldeter · Wenn er einen Lauf
  in Enricos Haushalt speichert · Dann wird er abgewiesen (wie 0139)

## Entscheidungen

1. Routen ohne Umkehrung in Listenreihenfolge (ersetzt Spec 0144, Entscheidung 7 „Neueste zuerst“).
2. Verschieben nur mit Pfeilen, keine Liste zum Ordnen mit Griff (Enrico, 12.12.: Ziehen nicht nötig).
   Auf dem Handy stehen die Pfeile im Menü ⋯, damit − / + / Top in die Zeile passen. Die Notiz öffnet
   das einzeilige Notiz-Blatt statt eines Felds in der Zeile, weil das Menü den Fokus beim Schließen
   auf seinen Auslöser zurücksetzt. Jede Bewegung speichert das ganze Training (ADR-0024).
3. Versuche zählt nur − / +; „Top“ zählt keinen Versuch dazu (bei 0 oder 1 wird es Flash mit 1).
   Grund: mit − / + zählt Enrico selbst, ein zusätzlicher Versuch beim Top würde doppelt zählen.
   Ersetzt Spec 0144, AC-010 („Versuch“, „Top“ zählt mit). Ergebnis „Projekt“ und „Nicht geschafft“
   bleiben in „Route bearbeiten“ (Tipp auf Grad/Farbe); dort bleibt auch der Name.
4. Notiz je Route als neuer Schlüssel `note` (1–120 Zeichen, eine Zeile), nicht der Name: der Name
   („Die Kante“) ist auf 40 Zeichen begrenzt und bezeichnet die Route, die Notiz beschreibt den
   Versuch.
5. Strecke als Raster auf der Seite (ersetzt Spec 0139, REQ-009 „Noch keine Strecke“ + „Bearbeiten“
   und REQ-004: die Strecken-Felder im Blatt „Training bearbeiten“ entfallen; dort steht bei einer
   Strecken-Sportart keine Dauer mehr, die Zeit steht auf der Seite). Jede Zelle speichert beim
   Verlassen; der Chip „Dauer“ im Kopf entfällt bei einer Strecken-Sportart (keine doppelte Eingabe).
6. Neue Werte als skalare Schlüssel im bestehenden jsonb `workouts.track` (`watts`, `strideCm`, `goal`)
   und in einer Route (`note`), die Prüffunktionen bekommen ihre Grenzen. Grund: dieselbe Form wie 0149
   `unsure` und 0154 Plan-Felder, keine neue Spalte, keine Sync-Änderung; ganze Zentimeter statt
   Dezimalmeter, weil die Datenbank nur ganze Zahlen prüft (`workout_int_between`). Der Cache bleibt
   gültig (gleiche Spalten, alte Geräte behielten unbekannte Schlüssel schon) – keine Erhöhung von
   `CACHE_VERSION`.
7. Schrittlänge: gemessen (`strideCm`, aus Apple Fitness), sonst aus Pace und Schritte/min berechnet
   als Platzhalter (0139, AC-011 bleibt als Berechnung).
8. Kilometerzeiten: die bestehenden Teilstrecken `splits`. Eine eingetragene Kilometerzeit bekommt
   1000 m, der Kilometer hinter der Strecke den Rest (3,55 km → 4. km = 550 m). Von der KI gelesene
   Teilstrecken behalten ihre Länge.
9. Zwischenzeiten (3/5/7/10/15/20/21,1 km) linear innerhalb der Teilstrecke, die die Marke enthält;
   nur soweit die Teilstrecken reichen.
10. Distanzbereich: [0, 3) „unter 3 km“, [3, 7) „3–7 km“, [7, 12] „7–12 km“, (12, ∞) „über 12 km“ –
    wie Enricos Tabelle (7 km → 7–12, 12 km → 7–12); in `core` berechnet, nie gespeichert.
11. „Läufe“ unter „Fortschritt“ nur für die Sportart Laufen (`running`), erledigte mit Strecke, im
    Zeitraum und für die Personen der Seite; höchstens 30 Zeilen. Handy: zwei Zeilen je Lauf; breit:
    Spalten.
12. Notiz des Laufs ist die Notiz des Trainings (Kopf), kein neues Feld.
13. Geschätzte Kalorien (Gewicht × km, 0139 Entscheidung 7) entfallen: Enrico will nur die aktiven kcal
    des Trainings, nichts „je km“.
14. KI: `CaptureRunSchema` bekommt `avgPowerW` (0–2000) und `strideLengthM` (0–3); der Prompt nennt sie
    („Durchschn. Leistung“, „Durchschn. Schrittlänge“). Die Evals bleiben unverändert (ihre Bilder
    zeigen weder Watt noch Schrittlänge).

## Daten

Schreibt: `workouts.track` (neue Schlüssel `watts`, `strideCm`, `goal`), `workouts.routes` (Schlüssel
`note`, neue Reihenfolge), `workouts.duration_s` (Zeit). Migration `…_workouts_run_route_values.sql`:
`create or replace` von `private.workout_track_valid` und `private.workout_routes_valid` (additiv, nichts
entfällt, kein Vertragskopf). Keine neuen personenbezogenen Daten außer Trainingswerten der Person.
Entfällt: geschätzte kcal, Formular `TrackForm`/`TrackFields`, `routeAttempt`.

## Risiken

| Risiko                                                   | Gegenmaßnahme                                                   | Test                                      |
| -------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------- |
| Ungültige Werte gelangen über die API in die Tabelle     | Prüffunktionen mit Grenzen, `save_workout` und Check-Constraint | pgTAP `workouts_track`, `workouts_routes` |
| Fremder Haushalt / Abgemeldeter schreibt einen Lauf      | unverändert RLS und `save_workout` (0139)                       | pgTAP `workouts_track` (bestehend)        |
| App nimmt, was der Server ablehnt → Training „abgelehnt“ | gleiche Grenzen in `track-schema.ts`/`route-schema.ts`          | Vitest `track`, `routes`                  |
| KI liefert Unsinn                                        | Grenzen in `trackOfRun`, Wert fällt weg                         | Vitest `capture` (AC-030)                 |

## Umsetzung

- [x] 1. Core Routen: Reihenfolge, `moveRoute`, `stepRouteAttempts`, `toggleRouteTop`, `setRouteNote`,
      Schema `note` (AC-001, AC-003, AC-004, AC-006 – AC-014)
- [x] 2. Core Strecke: Schema, Zellen lesen/eintragen, Kilometer, Zwischenzeiten, Distanzbereich,
      Läufe-Vergleich; Formular und Schätzung weg (AC-015 – AC-028)
- [x] 3. KI-Schema, Prompt, `trackOfRun` (AC-029, AC-030)
- [x] 4. Migration + pgTAP (AC-031 – AC-033)
- [x] 5. UI: `InlineField` (in `controls.tsx`), Notiz-Blatt einzeilig, Routenliste mit Pfeilen und ⋯,
      Strecke inline, „Läufe“ in Fortschritt, Blatt ohne Strecke, e2e `rundgang-sport-routen-0144` und
      `rundgang-sport-0148` angepasst (nicht ausgeführt)
- [x] 6. Selbsttest Handy (Simulator) und Desktop (Playwright), hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, `pnpm exec supabase test db`

## Nachweis

- **Rot zuerst (12.12.2026):** Vitest `packages/core/src/sport/bouldern-laufen-0161.test.ts` 27 rot /
  2 grün vor dem Code; pgTAP `workouts_run_route_values` 13 von 21 rot vor der Migration; Vitest
  `packages/ui/src/inline-field.test.tsx` rot (Komponente fehlte).
- **Grün:** `pnpm format:check && pnpm check` Exit 0 (20/20 Aufgaben; core 3802, ui 2376, api 1473,
  edge 614 Tests; Abdeckung ui 96 % Zeilen); `node scripts/with-env.mjs pnpm build:web` Exit 0;
  `pnpm exec supabase test db` PASS (94 Dateien, 4125 Tests, darunter `workouts_run_route_values`,
  `workouts_track`, `workouts_routes`).
- **Selbsttest:** Desktop (Playwright, 1440 px, hell/dunkel): drei Routen, Gelb mit ↑ an Platz 1, Notiz
  über ⋯ → Blatt gesichert, Escape behält die alte Notiz, − / + ohne Meldung, Top/Flash gleich hoch
  in fester Spalte; Lauf mit Werten inline, Kilometerzeiten, Zwischenzeiten, Meldung „Watt 0 bis
  2 000“ bei ungültigem Wert; „Läufe“ mit Bereichsfilter. Handy (iPhone 18 Pro Max, Simulator,
  hell/dunkel): Routenzeilen bündig, Pfeile in ⋯, Notiz-Blatt mit Tastatur, Lauf-Seite und „Läufe“
  zweizeilig. Bilder in `tmp/0161/shots/` (nicht eingecheckt).
- **e2e:** `rundgang-sport-routen-0144` und `rundgang-sport-0148` angepasst, nicht ausgeführt (läuft
  einmal vor dem Release).
