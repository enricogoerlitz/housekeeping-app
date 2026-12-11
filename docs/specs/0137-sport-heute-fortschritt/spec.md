---
status: umgesetzt
datum: 2026-12-11
---

# 0137 — Sport: Heute mit Duell und Fortschritt

**Quelle:** Konzept `docs/product/sport/README.md`, Abschnitte 10 („Messen ist erwünscht“: Duell,
Bestwerte, Serien, keine Punkte und keine Wochensieger; alle sehen alles, Filter „Nur ich“; Zahlen
sind die Bühne) und 12 (Körpergewicht für ein faires Duell); Entwürfe `bilder/phone-heute.png`,
`bilder/desk-heute.png`, `bilder/desk-fortschritt.png`. Enrico, 11.12.2026: Sport-Phasen 0–8
freigegeben; diese Spec ist Teil 1 der Auswertung (Phase „Heute mit Duell, Fortschritt“). Gesammelt
auf `feat/sport` (Skill `sammelzweig`), geht mit den anderen Sport-Specs nach `develop`.
**Kritischer Pfad:** nein (nur lesend aus dem lokalen Cache, keine Tabelle, kein Schreibweg).

## Ziel

Wer Sport öffnet, sieht auf „Heute“ sofort, wie die Woche läuft – für jede Person in ihrer Farbe:
Trainings, Minuten, Volumen, an welchen Tagen, wie viele Wochen in Folge, wie es zur Vorwoche steht
und welche Bestwerte neu sind. Unter „Fortschritt“ sieht man je Übung, wie sich das beste Gewicht,
das geschätzte 1RM und das Volumen über Wochen entwickeln, und je Person Trainings und Minuten je
Woche. Gelöst, wenn Enrico am Desktop „Bankdrücken“ über 12 Wochen für sich und Nadja als zwei
Linien sieht, am Handy im Keller ohne Netz sein Duell der Woche liest und mit „Nur ich“ nur noch
seine Zahlen sieht.

## Nicht-Ziele

- Punkte, Ranglisten, „Wochensieger“ oder ein Vorsprung einer Person vor der anderen (Konzept,
  Entscheidung 09.12.).
- Ziele, Ziellinien und Hochrechnungen (Konzept Abschnitt 11, eigene spätere Spec).
- „Als Nächstes“ aus dem Kalender auf „Heute“ (braucht Kalender in Sport, Phase 5 / Spec 0136).
- Laufen (km, Pace-Trend), Bouldern (Tops je Farbe), Muskelgruppen der Woche und das Jahr auf
  „Fortschritt“ (spätere Phasen); km im Duell, solange es keine Strecken gibt.
- Tooltips, Zoom oder Export der Diagramme; eine neue Diagramm-Bibliothek.
- Neue Tabellen oder Schreibwege; alles wird aus dem lokalen Cache berechnet.

## Anforderungen

### Heute

_Reihenfolge von „Heute“ ersetzt durch Spec 0150, REQ-010: Nicht gemacht, Als Nächstes, Training starten, Woche und Duell, Zuletzt; Bestwerte und Ziele nur mit Inhalt._

**REQ-001 — Duell der Woche.** „Heute“ zeigt für die laufende Woche (Montag bis Sonntag nach dem
Kalendertag des Geräts) je gezeigter Person in ihrer Personenfarbe: Zahl der fertigen Trainings,
Minuten, Volumen (nur wenn größer 0) und ein Tagesraster Mo–So, in dem Tage mit Training gefüllt
sind. Überschrift „Duell · KW 50“; bei einer gezeigten Person „Meine Woche · KW 50“ (ich) bzw.
„Nadjas Woche · KW 50“. Laufende Trainings zählen erst, wenn sie fertig sind; Trainings ehemaliger
Mitglieder zählen nicht. Offline: offline vollständig (aus dem Cache).

- AC-001: Angenommen KW 50 (07.–13.12.2026), heute Mi 09.12., Enrico mit „Kraft“ 58 min am Mo und 45 min
  am Mi mit 2 abgehakten Sätzen 8 × 80 kg, Nadja mit „Laufen“ 30 min am Di · Wenn Enrico „Heute“
  öffnet · Dann steht im Duell bei Enrico „2 Trainings“, „103 min“, „Volumen 1,3 t“ Und Mo und Mi
  sind in seiner Farbe gefüllt Und bei Nadja „1 Training“, „30 min“ ohne Volumen, Di gefüllt (Unit + e2e)
- AC-002: Angenommen ein laufendes Training von Enrico heute und ein Training vom So 06.12. · Dann zählen
  beide nicht zu KW 50 (Unit)
- AC-003: Angenommen ein Training eines ehemaligen Mitglieds in KW 50 · Dann erscheint es in keiner
  Zeile des Duells, aber weiter unter „Zuletzt“ (Unit)
- AC-004: Angenommen ein Haushalt nur mit Enrico · Wenn er „Heute“ öffnet · Dann heißt die Karte
  „Meine Woche · KW 50“ Und es gibt keinen Personen-Filter (Unit; ein Haushalt mit einer Person ist auf der geteilten
  lokalen DB nicht im e2e nachstellbar)
- AC-005: Angenommen in KW 50 noch kein Training · Dann zeigt jede Person „0 Trainings“, „0 min“ und
  ein leeres Raster (Unit)

**REQ-002 — Wochenserie.** Je Person zählt die Wochenserie die Wochen in Folge mit mindestens einem
fertigen Training. Die laufende Woche zählt mit, sobald sie ein Training hat; ohne eins bricht sie
die Serie noch nicht, die Serie endet dann mit der Vorwoche. Angezeigt ab 2 Wochen als „🔥 4 Wochen
in Folge“ (Flammen-Symbol, kein Emoji) neben dem Namen. Offline: offline vollständig.

- AC-006: Angenommen Enrico trainierte in KW 47, 48, 49 und 50 · Dann steht „4 Wochen in Folge“ (Unit)
- AC-007: Angenommen Enrico trainierte in KW 47, 48 und 49, in KW 50 (heute Mi) noch nicht · Dann steht
  „3 Wochen in Folge“ (Unit)
- AC-008: Angenommen Enrico trainierte in KW 46, 48 und 50 · Dann ist die Serie 1 Und es steht keine
  Serie (Unit)
- AC-009: Angenommen Enrico trainierte zuletzt in KW 48 · Wenn heute in KW 50 ist · Dann ist die Serie
  0 (Unit)

**REQ-003 — Vergleich mit der Vorwoche.** Je Person steht unter den Zahlen der Vergleich mit
derselben Spanne der Vorwoche (Montag bis zum heutigen Wochentag): „+1 Training · +65 min
ggü. Vorwoche“, „−20 min ggü. Vorwoche“ oder „wie Vorwoche“; ohne Training in beiden Spannen steht
nichts. Offline: offline vollständig.

- AC-010: Angenommen heute Mi 09.12., Enrico in KW 50 bis Mi 2 Trainings und 103 min, in KW 49 Mo–Mi
  1 Training mit 38 min und am Fr 60 min · Dann steht „+1 Training · +65 min ggü. Vorwoche“ (Unit)
- AC-011: Angenommen gleiche Zahl Trainings und Minuten · Dann steht „wie Vorwoche“ (Unit)
- AC-012: Angenommen weniger Minuten, gleiche Zahl Trainings · Dann steht „−20 min ggü. Vorwoche“ (Unit)
- AC-013: Angenommen in beiden Spannen kein Training · Dann steht kein Vergleich (Unit)

**REQ-004 — Neue Bestwerte.** „Heute“ zeigt die höchstens drei neuesten Bestwerte (Glossar
„Bestwert“) aus fertigen Trainings der letzten 28 Tage der gezeigten Personen, neuester zuerst:
„Bankdrücken“ mit „80 kg × 5 · Enrico · 02.12.“ und Pokal-Symbol. Ohne Bestwert fehlt die Karte am
Handy; am Desktop sagt sie „Noch keine neuen Bestwerte in den letzten 4 Wochen“. Offline: offline
vollständig.

- AC-014: Angenommen Enrico am 23.11. Bankdrücken 5 × 75 kg und am 02.12. 5 × 80 kg · Wenn er am 09.12.
  „Heute“ öffnet · Dann steht unter „Neue Bestwerte“ „Bankdrücken“ mit „80 kg × 5 · Enrico · 2.12.“
  (Unit + e2e)
- AC-015: Angenommen Bankdrücken zum ersten Mal überhaupt · Dann ist das kein Bestwert (Unit)
- AC-016: Angenommen ein Bestwert vom 05.11. · Wenn heute der 09.12. ist · Dann steht er nicht mehr da
  (Unit)
- AC-017: Angenommen fünf Bestwerte in 28 Tagen · Dann stehen die drei neuesten da (Unit)

**REQ-005 — Aufbau von „Heute“.** „Heute“ behält Leiste des laufenden Trainings, Hinweis auf ein
vergessenes Training, Schnellstart, Timer und „Zuletzt“. Desktop (Entwurf `desk-heute.png`): oben
Duell und Neue Bestwerte nebeneinander, darunter Schnellstart und Timer, dann „Trainingszeit ·
letzte 8 Wochen“ (Balken je Person und Woche, umschaltbar „Minuten · Trainings“) neben „Zuletzt“.
Handy (Entwurf `phone-heute.png`): Duell, Schnellstart, Timer, Neue Bestwerte, Zuletzt; ohne
Balken. Offline: offline vollständig.

> Ersetzt durch 0155 (REQ-009): Umschalter „Trainings · Minuten“, „Trainings“ zuerst; Minuten auch aus den Haken-Zeiten abgeleitet.

- AC-018: Angenommen Desktop 1440 px · Wenn Enrico „Heute“ öffnet · Dann stehen „Duell“ und „Neue
  Bestwerte“ in einer Reihe Und „Trainingszeit · letzte 8 Wochen“ steht neben „Zuletzt“ (e2e)
- AC-019: Angenommen Desktop · Wenn Enrico bei „Trainingszeit“ „Trainings“ wählt · Dann zeigen die
  Balken die Zahl der Trainings je Woche statt Minuten (e2e)
- AC-020: Angenommen Handy · Wenn Enrico „Heute“ öffnet · Dann stehen Duell, Schnellstart, Timer und
  „Zuletzt“ untereinander Und es gibt keine Balken (e2e)
- AC-021: Angenommen ein Haushalt ohne ein einziges Training · Dann zeigt „Heute“ das Duell mit Nullen,
  keine Bestwerte-Karte am Handy und „Noch keine Trainings“ mit „Training starten“ (Nullen: Unit AC-005; leerer Haushalt im e2e
  nicht nachstellbar)

### Personen-Filter

**REQ-006 — „Alle · Nur ich · Nadja“.** Auf „Heute“ und „Fortschritt“ wählt ein Filter, wessen Zahlen
stehen: „Alle“, „Nur ich“ oder eine andere Person mit Namen. Desktop als Chips rechts oben, Handy als
Knopf „Alle ▾“ über dem Titel. Er gilt für beide Seiten, startet auf „Alle“ und bleibt je
angemeldeter Person auf dem Gerät gemerkt, auch nach Neustart. Mit nur einer Person im Haushalt gibt
es ihn nicht. Verlässt die gewählte Person den Haushalt, gilt wieder „Alle“. Offline: offline
vollständig (Gerät).

- AC-022: Angenommen Enrico und Nadja · Wenn Enrico auf „Heute“ „Nur ich“ wählt · Dann zeigt das Duell
  „Meine Woche“ nur mit Enrico Und „Neue Bestwerte“ nur seine Und „Fortschritt“ zeigt auch nur ihn
  (e2e)
- AC-023: Angenommen Enrico wählte „Nur ich“ · Wenn er die Seite neu lädt · Dann ist „Nur ich“ noch
  gewählt (e2e)
- AC-024: Angenommen der Filter steht auf eine Person, die nicht mehr Mitglied ist, oder auf einen
  unbekannten Wert · Dann gilt „Alle“ (Unit)

### Fortschritt

**REQ-007 — Übung über die Zeit.** „Fortschritt“ zeigt je Übung mit abgehakten Sätzen im Zeitraum (als
Chips, die mit den meisten Trainings zuerst; die erste ist gewählt) eine Linie je gezeigter Person in
ihrer Farbe, umschaltbar: „Gewicht“ (schwerster abgehakter Satz je Training), „1RM geschätzt“
(Epley, je Training der höchste Wert, als Schätzung beschriftet), „Volumen“ (Balken je Woche) und
„× Körpergewicht“ (geschätztes 1RM geteilt durch das Körpergewicht, nur wenn eine gezeigte Person
Gewichtseinträge hat). Darüber je Person der letzte Wert groß und die Änderung seit Beginn des
Zeitraums („80 kg · +7,5 kg seit 16.9.“). Daneben (Handy: darunter) die Tabelle „Trainings mit
Bankdrücken“: Datum, Sätze, Bestes (Bestwert mit Stern), Person. Übungen nach Wiederholungen, Zeit
oder Strecke zeigen nur ihren besten Wert je Training („Wiederholungen“, „Zeit“, „Strecke“); Übungen
nach Versuchen erscheinen nicht. Offline: offline vollständig.

- AC-025: Angenommen Enrico mit Bankdrücken 8 × 72,5 (23.11.), 8 × 75 (27.11.), 5 × 80 (02.12.) · Wenn er
  „Fortschritt“ öffnet · Dann ist „Bankdrücken“ gewählt Und „Gewicht“ zeigt eine Linie mit drei Punkten
  Und groß „80 kg“ mit „+7,5 kg seit 23.11.“ (Unit + e2e)
- AC-026: Angenommen 5 × 80 kg · Wenn „1RM geschätzt“ gewählt ist · Dann ist der Wert „≈ 93,5 kg“
  (80 × (1 + 5/30), auf 0,5 kg gerundet) Und die Karte sagt „geschätzt nach Epley“ (Unit + e2e)
- AC-027: Angenommen ein Satz mit 1 Wiederholung · Dann ist das 1RM das Gewicht selbst; mit 0 oder mehr
  als 12 Wiederholungen zählt der Satz nicht für das 1RM (Unit)
- AC-028: Angenommen Enrico mit Bankdrücken in KW 48 (2 Trainings, 1 200 kg + 900 kg) und KW 49 (keins)
  · Wenn „Volumen“ gewählt ist · Dann zeigt KW 48 einen Balken „2,1 t“ und KW 49 keinen (Unit + e2e)
- AC-029: Angenommen Enrico mit Gewichtseintrag 80 kg am 01.12. und 1RM ≈ 93,5 kg am 02.12. · Wenn
  „× Körpergewicht“ gewählt ist · Dann ist der Wert „1,17 ×“ Und ohne jeden Gewichtseintrag gibt es den
  Schalter nicht (Unit + e2e)
- AC-030: Angenommen „Alle“, Enrico und Nadja mit Bankdrücken · Dann zeigt das Diagramm zwei Linien in
  ihren Farben auf einer gemeinsamen Achse Und die Tabelle hat die Spalte „Person“ (e2e)
- AC-031: Angenommen keine Übung mit abgehakten Sätzen im Zeitraum · Dann steht „Noch keine Übungen in
  diesem Zeitraum“ mit dem Hinweis, im Trainingsmodus Sätze abzuhaken (Unit)

**REQ-008 — Trainings und Minuten je Person.** „Fortschritt“ zeigt „Trainings je Woche“ als Balken je
Woche des Zeitraums und je gezeigter Person, umschaltbar „Minuten · Trainings“, mit der Summe des
Zeitraums je Person („Enrico 24 Trainings · 1 260 min“). Offline: offline vollständig.

- AC-032: Angenommen 12 Wochen, Enrico 3 Trainings in KW 50 mit 140 min · Dann hat die Woche „jetzt“
  einen Balken in seiner Farbe Und darüber steht seine Summe über die 12 Wochen (Unit + e2e)

**REQ-009 — Zeitraum.** „4 Wochen · 12 Wochen · 6 Monate · 1 Jahr“ (Standard „12 Wochen“) wählt die
Wochen bis einschließlich der laufenden (4, 12, 26, 52). Offline: offline vollständig.

- AC-033: Angenommen ein Bankdrücken-Training vor 20 Wochen · Wenn „12 Wochen“ gewählt ist · Dann fehlt
  es in Linie und Tabelle Und mit „6 Monate“ ist es da (Unit + e2e)

**REQ-010 — Weg zu „Körper“.** „Fortschritt“ hat die Karte „Körper“ mit dem letzten Gewicht je
gezeigter Person („Enrico 81,9 kg · 5.12.“, sonst „noch kein Gewicht“) und „Körper öffnen ›“, die
die Seite „Körper“ (Spec 0133) öffnet. Offline: offline vollständig.

- AC-034: Angenommen Desktop · Wenn Enrico auf „Fortschritt“ „Körper öffnen“ wählt · Dann öffnet
  „Körper“ (e2e)

### Navigation

> Ersetzt durch 0152 (REQ-001): Seitenleiste ohne Gruppe „Auswertung“, „Fortschritt“ ist einer der fünf Einträge; Handy-Leiste „Heute · Trainings · ⊕ · Kalender · Fortschritt“.

**REQ-011 — „Fortschritt“ finden.** Desktop und Tablet: Seitenleiste, Gruppe „Auswertung“, über
„Körper“. Handy: Tab „Fortschritt“ in der Leiste „Heute · Trainings · ⊕ · Fortschritt“; „Körper“
bleibt zusätzlich in den Einstellungen. Adresse `/sport/fortschritt`. Offline: offline vollständig.

- AC-035: Angenommen Desktop in Sport · Wenn ich in der Seitenleiste „Fortschritt“ wähle · Dann öffnet
  „Fortschritt“ Und der Eintrag ist markiert (e2e)
- AC-036: Angenommen Handy · Wenn ich den Tab „Fortschritt“ tippe · Dann öffnet „Fortschritt“ Und der
  Tab ist gewählt (e2e)

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico nicht erreichbar; Empfehlungen des Agenten, im
Vorschau-Test prüfen):

1. **Woche Montag–Sonntag nach dem Tag des Trainings** (`date`, Kalendertag des Geräts, Spec 0132,
   Entscheidung 22), nicht nach Start- oder Abhak-Zeit: so zählt ein Training dort, wo es in der
   Liste steht.
2. **Nur fertige Trainings zählen**; ein laufendes hat noch keine Dauer, und „Fertig“ ist der Moment,
   in dem es zählt.
3. **Wochenserie (Regel):** Wochen in Folge mit mindestens einem fertigen Training; die laufende Woche
   bricht die Serie nicht, solange sie läuft. Sonst wäre jeden Montag früh die Serie „weg“. Angezeigt
   ab 2 Wochen; „1 Woche in Folge“ sagt nichts. Begriff „Wochenserie“, weil „Serie“ im Glossar die
   wiederkehrenden Termine des Kalenders meint.
4. **Vergleich mit derselben Spanne der Vorwoche** statt der ganzen Vorwoche: am Mittwoch gegen eine
   ganze Woche zu verlieren, entmutigt; am Sonntag ist es die ganze Woche.
5. **Kein Vorsprung zwischen Personen.** Der Entwurf `phone-heute.png` zeigt „Enrico +65 min“; das wäre
   ein Wochensieger. Stattdessen vergleicht jede Person sich mit ihrer eigenen Vorwoche (ersetzt diese
   Zeile des Entwurfs).
6. **Volumen = Wiederholungen × kg der abgehakten Sätze** (wie „Fertig“, `workoutTotals`), ab 1 000 kg
   in t. Steht nur, wenn größer 0 – Laufen hat kein Volumen.
7. **1RM nach Epley** (Gewicht × (1 + Wiederholungen/30)), bei 1 Wiederholung das Gewicht selbst; nur
   Sätze mit 1–12 Wiederholungen, darüber ist die Formel zu ungenau. Auf 0,5 kg gerundet, immer mit „≈“
   und „geschätzt nach Epley“.
8. **„× Körpergewicht“** teilt das geschätzte 1RM durch den letzten Gewichtseintrag am oder vor dem Tag
   des Trainings, sonst den ersten danach (Konzept Abschnitt 12: faires Duell). Zwei Nachkommastellen.
9. **Neue Bestwerte:** genau der Bestwert des Trainingsmodus (`bestSetId`, Glossar), aus fertigen
   Trainings der letzten 28 Tage, höchstens drei. Keine eigene Regel, damit „Heute“ und der Rahmen im
   Training nie widersprechen.
10. **Personen-Filter als kleiner, übernehmbarer Baustein:** Wert `all` oder eine Mitglieds-ID, in
    `packages/core` (`sportPersonFilter`, `peopleShown`), gemerkt in den lokalen Einstellungen
    (`sportPersonFilters`, je angemeldeter Person), Komponente `SportPersonFilter`. Spec 0136 baut
    parallel den Filter für alle Sport-Seiten; wer zuletzt zusammenführt, nimmt einen von beiden
    und stellt den anderen darauf um. Zusätzlich zu „Alle · Nur ich“ stehen die anderen Personen mit
    Namen da (Konzept Abschnitt 10, Entwurf `desk-heute.png`).
11. **Ehemalige Mitglieder** fehlen in Duell, Diagrammen und Filter (keine Person, keine Farbe); ihre
    Trainings stehen weiter unter „Zuletzt“ und unter „Trainings“.
12. **Diagramme ohne neue Bibliothek:** `LineChart` (mehrere Linien, gemeinsame Achse) und `WeekBars`
    (Balken je Woche und Person) in `packages/ui`, mit `react-native-svg` wie `TrendLine`; Farben nur
    aus Personenfarben und Tokens. Keine Tooltips: die Tabelle daneben nennt die Werte.
13. **Navigation:** Am Desktop steht „Fortschritt“ in der Gruppe „Auswertung“ (wie Spec 0133,
    Entscheidung 13, angekündigt), nicht bei „Heute“ und „Trainings“ – sonst stünde es zweimal. Am
    Handy wird es ein Tab wie im Entwurf: „Heute · Trainings · ⊕ · Fortschritt“; „Kalender“ kommt mit
    Spec 0136 als fünfter dazu, dann steht ⊕ in der Mitte. Bereich `fortschritt`.
14. **„Trainingszeit · letzte 8 Wochen“ nur am Desktop** (Entwurf); am Handy steht dasselbe unter
    „Fortschritt“. Umschalter „Minuten · Trainings“ ohne „km“ (keine Strecken, Nicht-Ziel).
15. **Übungen werden über Personen zusammengefasst**, wenn sie dieselbe Übung sind (Katalog-Bezug, sonst
    Name; wie „Letztes Mal“), damit „Bankdrücken“ von Enrico und Nadja eine Auswahl ist.
16. **Zeitraum** gilt für Linie, Tabelle und Balken, nicht für Bestwerte (die vergleichen immer mit
    allem Früheren). Er wird nicht gemerkt (Standard 12 Wochen wie im Entwurf).
17. **Vorname in engen Spalten:** Raster des Duells und Spalte „Person“ der Tabelle zeigen nur den
    ersten Namensteil („Enrico“ statt „Enrico (Test)“), damit die Spalte am Handy nicht umbricht;
    Überschriften und Filter zeigen den vollen Namen.

## Daten

Liest nur den lokalen Cache: `workouts` (fertige Trainings, Übungen, Sätze), Mitglieder und
Personenfarben, `weight_entries` (Spec 0133). Schreibt nichts in die Datenbank. Neu nur in den
lokalen Einstellungen des Geräts: `sportPersonFilters` (je angemeldeter Person `all` oder eine
Mitglieds-ID), ungültige Werte fallen auf „Alle“ zurück. Keine Schema-Änderung, keine
Cache-Version.

## Umsetzung

- [x] 1. core `sport/progress.ts`: Wochen, Duell, Wochenserie, Vorwoche, 1RM, Bestwerte, Übungen,
      Verlauf, Wochen-Volumen, × Körpergewicht, Personen-Filter – Tests zuerst, rot gezeigt (AC-001
      bis AC-017, AC-024 bis AC-029, AC-032, AC-033)
- [x] 2. ui: `LineChart`, `WeekBars` mit Tests (AC-028, AC-030, AC-032)
- [x] 3. app: lokale Einstellung, `SportPersonFilter`, Duell-Karte, Bestwerte-Karte, Aufbau „Heute“
      (AC-001, AC-004, AC-014, AC-018 bis AC-023)
- [x] 4. app: Seite „Fortschritt“, Navigation, Bereich `fortschritt` (AC-025 bis AC-036)
- [x] 5. Glossar: Duell der Woche, Wochenserie, Volumen, geschätztes 1RM, Fortschritt (Seite),
      Personen-Filter
- [x] 6. e2e `rundgang-sport-fortschritt-0137.spec.ts` (eigene Konfiguration unter `tmp/0137/`)
- [x] 7. Selbsttest: Playwright Desktop und Handy, hell und dunkel; iPhone-Simulator hell und dunkel
- [x] Nachweis: `pnpm format && pnpm check` grün, `pnpm build:web` grün

## Nachweis

11.12.2026, Branch `feat/0137-sport-heute-fortschritt`:

- **Rot → grün:** `progress.test.ts` rot (Modul fehlte), dann 30 grün; AC-023-Parser und die
  Text-Helfer je rot, dann 33 grün. `url-params.test.ts` „0137 AC-035, AC-036“ rot, dann grün.
  `chart-layout.test.ts` und `charts.test.tsx` rot (Module fehlten), dann grün; Punkt-Test in
  `choice.test.tsx` rot, dann grün.
- `pnpm format && pnpm check` grün (Lint, Typen, knip, alle Unit-Tests mit Abdeckungsgrenze);
  `pnpm build:web` grün.
- e2e `rundgang-sport-fortschritt-0137.spec.ts` mit eigener Konfiguration `tmp/0137/pw.config.ts`
  (Port 8881, ohne DB-Reset, Testdaten „Sport0137 …“ vorher und nachher gelöscht): 6/6 grün
  (Desktop und Handy je 3).
- Selbsttest: Playwright Desktop 1440 und Handy, hell und dunkel; iPhone-Simulator (iPhone Air,
  Safari) „Heute“ und „Fortschritt“ hell und dunkel, Filter-Menü und „Nur ich“ („Meine Woche“).
  Gefunden und behoben: Duell-Karte lief am Handy über den Rand, Metrik-Chips liefen über,
  Namen „Enrico (Test)“ brachen die Raster-Spalte um (Entscheidung 17).
- Nicht automatisiert: AC-004 und AC-021 als Seite (Ein-Personen- und leerer Haushalt sind auf der
  geteilten lokalen DB nicht nachstellbar); die Logik dahinter ist per Unit geprüft.
