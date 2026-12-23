---
status: umgesetzt
datum: 2026-12-23
---

# 0233 — Sport: Fortschritt beantwortet die echten Fragen

**Quelle:** Sport-Test 23.12.2026, Lücken „Auswertung je Sportart“, „Tops je Grad, Projekt über Wochen“ und
„Wann habe ich zuletzt Beine trainiert?“; Konzept `docs/product/sport/README.md`, Abschnitt 10; Enrico hat die
Gestaltung freigegeben. **Kritischer Pfad:** nein (nur lesend aus dem lokalen Cache, keine Tabelle, keine Migration).

## Ziel

Wer „Fortschritt“ am Handy öffnet, sieht ohne Zeilen zu lesen: wie oft, wie weit und wie lange je Sportart, diese
Woche, diesen Monat, dieses Jahr. Ein Tipp auf die Sportart beantwortet ihre Frage: Laufen „Werde ich schneller?“,
Bouldern „Welche Grade gehen?“, Kraft „Wann waren zuletzt die Beine dran?“.

## Nicht-Ziele

- Punkte, Ranglisten, Wochensieger, Jahresrückblick mit Geschichten.
- Ziele je Sportart oder auf Zeit (eigene Spec), Vorhersagen, Tooltips, neue Diagramm-Bibliothek.
- Kilometer verschiedener Sportarten zusammenzählen.

## Anforderungen

### Alle Sportarten

**REQ-001 — Wahl der Sportart.** Oben auf der Seite stehen „Überblick“ und die Sportarten, die die gezeigten Personen
schon gemacht haben. Offline: offline vollständig (gilt für alle Anforderungen).

- AC-001: Angenommen Enrico lief in den letzten 12 Wochen 20-mal, boulderte 10-mal und wanderte vor einem Jahr ·
  Wenn er „Fortschritt“ öffnet · Dann stehen „Überblick, Laufen, Bouldern, Wandern“ da, keine andere Sportart
- AC-002: Angenommen ein geplantes Schwimmen und ein Tennis-Training eines ehemaligen Mitglieds · Dann stehen
  weder „Schwimmen“ noch „Tennis“ zur Wahl
- AC-003: Angenommen Adresse `/sport/fortschritt?sportart=running` · Dann ist „Laufen“ gewählt; eine Sportart, die
  die gezeigte Person nie gemacht hat, zeigt den „Überblick“

**REQ-002 — Woche, Monat, Jahr.** Je Person stehen drei Spalten „Woche · Monat · Jahr“: im „Überblick“ je Sportart
Trainings und darunter Kilometer (Strecke) oder Zeit, in einer Sportart Trainings, Kilometer (nur Strecke), Zeit
und beim Bouldern und Klettern Tops.

- AC-004: Angenommen Läufe am Mo 21.12. (5,2 km), Fr 11.12. (8 km) und 3.2. (10 km), heute Mi 23.12.2026 · Dann
  Laufen: Woche 1 · 5,2 km, Monat 2 · 13,2 km, Jahr 3 · 23,2 km
- AC-005: Angenommen heute ist Fr 1.1.2027 und ein Lauf war am Do 31.12.2026 · Dann zählt er zur Woche, nicht zum
  Monat und nicht zum Jahr
- AC-006: Angenommen ein geplantes, ein fremdes und ein Training eines ehemaligen Mitglieds · Dann zählt keines
- AC-007: Angenommen ein Lauf mit 5 km und eine Radtour mit 30 km · Dann steht nirgends auf der Seite „35 km“
- AC-008: Angenommen Krafttraining mit 2 000 m auf dem Rudergerät · Dann zeigt Krafttraining Zeit, keine Kilometer

**REQ-003 — Das Jahr.** Im „Überblick“ steht das Jahr: Balken „Trainings je Monat“ je Person in ihrer Farbe und
ihre Summe. Mit ‹ und › geht es in frühere Jahre, soweit es Trainings gibt; dort steht auch die Summe je Sportart
(die des laufenden Jahres steht darüber in der Spalte „Jahr“).

- AC-009: Angenommen Trainings am 31.12.2025 und 1.1.2026 · Dann zählt das erste zu Dezember 2025, das zweite zu
  Januar 2026
- AC-010: Angenommen das erste Training war 2025, heute ist 2026 · Dann geht es bis 2025 zurück, nicht weiter und
  nicht über 2026 hinaus
- AC-031: Angenommen „1 Jahr“ ist gewählt · Dann zeigt das Diagramm einer Sportart zwölf Monate statt 52 Wochen

### Laufen und andere Strecken

**REQ-004 — Werde ich schneller?** Je Person die Ø-Pace der letzten 4 Wochen (bei „4 Wochen“ der letzten 2), der
Vergleich mit der Zeit davor im Zeitraum und die Linie dazu, oben schneller. Der Distanzbereich filtert Linie und
Liste. Radfahren zeigt km/h, Schwimmen min/100 m.

- AC-011: Angenommen im Zeitraum davor 10 km in 60:00 und zuletzt 10 km in 55:00, je zwei Läufe · Dann „Ø 5:30 /km“
  und „30 s schneller als davor“
  (bis 2 s je km, 1 s je 100 m oder 0,2 km/h Unterschied: „etwa so schnell wie davor“)
- AC-012: Angenommen nur ein Lauf in den letzten 4 Wochen · Dann steht kein Vergleich, sondern der Ø des Zeitraums
- AC-013: Angenommen ein Lauf mit Belastung „Intervalle“ · Dann zählt er nicht zur Pace, und die Seite sagt das
- AC-014: Angenommen mehr als 40 Läufe im Zeitraum · Dann zeigt die Linie den Ø je Woche

**REQ-005 — Bestzeiten.** Je Person die schnellsten 5 und 10 km überhaupt und im Zeitraum, dazu die längste
Strecke; ein Tipp öffnet das Training. Andere Strecken zeigen nur die längste.

- AC-015: Angenommen 8 km in 40:00 im Mai und 5 km in 26:00 im Dezember · Wenn „12 Wochen“ gewählt ist · Dann
  „5 km“: überhaupt 25:00 (Mai), im Zeitraum 26:00
- AC-016: Angenommen kein Lauf war 10 km lang · Dann fehlt die Zeile „10 km“

**REQ-006 — Alle Läufe.** Die Liste zeigt zuerst 10 Läufe, „Mehr zeigen“ je 30 weitere, bis alle da sind; auch für
Radfahren, Schwimmen, Wandern und Spaziergang.

- AC-017: Angenommen 98 Läufe im Zeitraum · Wenn ich „Mehr zeigen“ tippe · Dann stehen 40 da und der Knopf nennt
  „58 weitere“; am Ende stehen alle 98 da

### Bouldern und Klettern

**REQ-007 — Welche Grade gehen?** Je Person eine Zeile je Grad, der schwerste oben: Balken (Flash kräftig, übrige
Tops heller), „4 Tops · 1 Flash“; ein Grad ohne Top steht mit „noch kein Top“ da. Routen ohne Grad stehen je Farbe.

- AC-018: Angenommen 6A Flash, 6A Top, 6B+ ohne Top im Zeitraum · Dann „6B+ noch kein Top“ über „6A 2 Tops · 1 Flash“
- AC-019: Angenommen Klettern mit „7-“ und „6a+“ · Dann steht „7-“ über „6a+“ (UIAA und Französisch verglichen)

**REQ-008 — Offene Projekte.** Routen mit Namen oder dem Ergebnis „Projekt“, die noch nicht
getoppt sind, mit allen Versuchen über die Wochen.

- AC-020: Angenommen „Die Kante“ 6B+ am 11.12. mit 4 und am 18.12. mit 3 Versuchen, kein Top · Dann „7 Versuche in
  2 Trainings, seit 11.12.“
- AC-021: Angenommen „Die Kante“ wird am 23.12. getoppt · Dann ist sie kein offenes Projekt mehr
- AC-022: Angenommen eine offene Route „6A · Blau“ ohne Namen und ohne „Projekt“ · Dann ist sie kein offenes Projekt
  (nächste Woche wäre jede blaue 6A dieselbe)

**REQ-009 — Projekt im Training weiterführen.** Im Training stehen bei „Nächste Route“ die offenen Projekte der
letzten vier Einheiten dieser Sportart und Person als Chips.

- AC-023: Angenommen „Die Kante“ 6B+ Schwarz ist seit letzter Woche offen · Wenn ich im heutigen Bouldern den Chip
  tippe · Dann steht die Route mit Name, Grad und Farbe und 0 Versuchen da, und der Chip ist weg
- AC-024: Angenommen kein offenes Projekt · Dann sieht „Nächste Route“ aus wie bisher

### Kraft

**REQ-010 — Körperteile.** Je Person und Körperteil der letzte Tag und die Sätze dieser Woche, über alle Sportarten.
Ein Tipp klappt die Übungen auf, ein Tipp auf die Übung öffnet ihre Seite.

- AC-025: Angenommen Kniebeuge am Mo 21.12. mit 3 Sätzen und Beinpresse am 11.12. · Dann am Mi 23.12. „Beine · vor
  2 Tagen · 3 Sätze“
- AC-026: Angenommen eine Übung gehört zu Brust und Arme · Dann zählt sie bei beiden
- AC-027: Angenommen eine Übung steht nicht mehr im Katalog · Dann zählt sie unter „Ohne Körperteil“
- AC-028: Angenommen noch nie Schultern trainiert · Dann steht „Schultern · noch nie“ da

**REQ-011 — Übungen.** Diagramm und Tabelle je Übung (Spec 0137) stehen bei den Sportarten mit Übungen, die Auswahl
in einer Zeile.

- AC-029: Angenommen Bankdrücken nur im Krafttraining · Wenn „Functional“ gewählt ist · Dann fehlt Bankdrücken in
  der Auswahl

### Schnell genug

**REQ-012 — Viele Trainings.** Die Seite rechnet auch mit 600 Trainings je Person ohne spürbare Pause.

- AC-030: Angenommen zwei Personen mit je 600 Trainings · Dann braucht jede Auswertung im Test unter 100 ms

## Entscheidungen

1. **Anordnung:** Zwei wurden in der App gebaut und verglichen: (A) Überblick plus eine Sportart auf einmal, (B) alle
   Sportarten untereinander, die häufigste zuerst. Es wurde A. In B stehen drei Sportarten auf rund neun
   Handy-Seiten, die Wahl des Zeitraums wiederholt sich, und die zweite Sportart findet nur, wer lange rollt. In A
   ist jede Antwort einen Tipp entfernt, und der Überblick zeigt alles auf einen Blick.
2. Der erste Reiter heißt „Training“ statt „Übungen“; sein Wert in der Adresse bleibt. Die Sportart steht in der
   Adresse (`sportart`), damit „Zurück“ aus einem Training wieder bei ihr landet. „Überblick“ statt „Alles“, weil
   daneben „Alle“ die Personen meint.
3. Reihenfolge der Sportarten: Trainings der letzten 12 Wochen, dann alle; im Überblick je Person ihre eigene.
4. Keine Zahl steht zweimal da: Das laufende Jahr zeigt seine Summen je Sportart nur in der Spalte „Jahr“. Die
   Karte „Körper“ entfällt, der Reiter „Körper“ steht direkt darüber (ersetzt Spec 0137, REQ-010).
5. Kilometer gibt es nur innerhalb einer Sportart, auch im Wochen-Diagramm; auf „Heute“ zählt es Trainings und
   Minuten (ersetzt dort Spec 0139, AC-039).
6. Bestzeiten rechnen wie „Neue Bestwerte“ (Spec 0139, Entscheidung 9): die Ø-Pace eines Laufs von mindestens 5 oder
   10 km. Beide Stellen zeigen darum dieselbe Zeit.
7. Ein Projekt erkennt die App am Namen; ohne Namen nur mit dem Ergebnis „Projekt“ über Grad und Farbe. Nur Grad und
   Farbe reichen nicht: In vielen Hallen ist die Farbe der Grad. Der Chip nimmt die Notiz nicht mit.
8. „Kardio“ ist als Körperteil nicht dabei: Danach plant niemand seinen Split; die Sportart zeigt es. Eine Übung mit
   mehreren Körperteilen zählt bei jedem. Ändert man den Körperteil im Katalog, ändert sich auch die Vergangenheit.
9. „Läufe“ filtert man über ein Menü statt über Chips, damit die Pace am Handy höher steht: bei einer
   Person ohne Rollen zu sehen, bei „Alle“ auf einem kleinen iPhone in Safari knapp darunter. Wandern und
   Spaziergang zeigen keine Pace.
10. „Routen“ (Summenzeile je Person, Spec 0144, AC-022) ersetzt die Tabelle je Grad.

## Daten

Gelesen: `workouts`, `exercises` (Körperteile), `sport_types`, `sport_goals`, `weight_entries` aus dem lokalen Cache.
Entfällt: Schreiben, Schema-Änderungen, neue personenbezogene Daten. Die Projekt-Chips fügen eine Route über den
vorhandenen Weg ein (Warteschlange, ADR-0024).

## Umsetzung

- [x] 1. Core: Summen je Zeitraum, Jahr, gemachte Sportarten (AC-001, AC-002, AC-004 – AC-010)
- [x] 2. Core: Pace-Trend, Bestzeiten, Liste je Sportart (AC-011 – AC-017)
- [x] 3. Core: Grade, Projekte, Körperteile (AC-018 – AC-029)
- [x] 4. Seite: zwei Anordnungen in der App verglichen, eine gebaut
- [x] 5. Chip bei „Nächste Route“ (AC-023, AC-024)
- [x] 6. Tempo mit 2 × 600 Trainings (AC-030)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; WebKit iPhone 15, Pixel 7, 360 px, Desktop, hell und dunkel

## Nachweis

Rot zuerst: `tmp/sport-3/fix-0233/red/`. Tests: `packages/core/src/sport/fortschritt-0233.test.ts` (AC-001 – AC-031),
`navigation-0152.test.ts` (AC-003), `charts.test.tsx` (AC-018).

Bilder mit rund 670 erfundenen Trainings, die nur im Browser in die Antwort des Abgleichs kamen (nicht in der
Datenbank): `tmp/sport-3/fix-0233/shots/`, darunter beide Anordnungen. Der Chip lief gegen die lokale Datenbank
(getippt, gespeichert, danach gelöscht).

| Prüfung (2 Personen, 1 266 Trainings, Entwicklungs-Build, Chromium) | Dauer      |
| ------------------------------------------------------------------- | ---------- |
| Wechsel der Sportart bis zum nächsten Bild                          | 42 – 84 ms |
| Zeitraum auf „1 Jahr“                                               | 66 ms      |

**Nicht geprüft:** echtes iPhone und Simulator, installierte App.
