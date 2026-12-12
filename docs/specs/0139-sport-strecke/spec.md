---
status: umgesetzt
datum: 2026-12-11
---

# 0139 — Sport: Strecke und Laufen

**Quelle:** Sport-Phase 4, Teil 2 „Strecke und Laufen“ (`tmp/sport-plan/PLAN.md`, Phase 4 und Punkt
26 „Einheiten“); Konzept `docs/product/sport/README.md`, Abschnitte 4 (Grundform „Strecke“), 5
(Sportarten mit `log_form` `distance`: Laufen, Radfahren, Schwimmen, Wandern, Spaziergang), 6
(„Laufen und andere Strecken“) und 13 (Apple Fitness → Screenshots + KI); Entwurf
`docs/product/sport/bilder/phone-lauf.png`. Enrico, 11.12.2026: Phasen 0–8 freigegeben, beim Bauen
nicht erreichbar – Unklares entscheidet der Agent und hält es unter „Entscheidungen“ fest. Baut auf
0111 (Dokument, Offline-Warteschlange, ADR-0024), 0130 (Sportarten mit Erfassungsform), 0132
(Trainingsmodus, Einheiten), 0135 (Mitschrift, KI `ai-workout-capture`) und 0137 (Bestwerte,
Fortschritt). Gesammelt auf `feat/sport` (Skill `sammelzweig`). **Kritischer Pfad:** ja: Migration
(Dokument und Prüfung der Datenbank), Sync und Offline-Warteschlange, Edge Function.

## Ziel

Nach dem Morgenlauf lege ich zwei Screenshots aus Apple Fitness in die Mitschrift, tippe
„Eintragen“, und das Training „Laufen“ zeigt 8,2 km in 46:30, die Pace 5:40 /km, Puls, Höhenmeter
und die Kilometer-Teilstrecken. In der Liste steht „8,2 km · 5:40 /km“, auf „Heute“ erscheint meine
schnellste 5 km als neuer Bestwert, und „Fortschritt“ zeigt meine Kilometer je Woche neben Nadjas.
Ohne Screenshot trage ich Distanz und Zeit bei „Fertig“ selbst ein, auch ohne Netz.

## Nicht-Ziele

- GPS-Aufzeichnung, Karte der Strecke, Live-Pace während des Laufs (eine Web-App läuft im
  Hintergrund nicht weiter; Konzept 13).
- HealthKit, Kurzbefehl-Brücke und Health-Export (Konzept 13, Wege 2–4).
- Pulszonen, Schritte gesamt und Herzfrequenz-Kurven; nur Puls Ø und max.
- Bestwerte über beliebige Teilstücke eines Laufs (wie „beste 5 km innerhalb von 21 km“ aus
  GPS-Daten); siehe Entscheidung 9.
- Ziele selbst (Spec 0138); hier nur, dass ihre km die Strecke der Trainings zählen.
- Routen (Bouldern, Klettern) – eigene Spec.

## Anforderungen

### Das Dokument

**REQ-001 — Strecke im Training.** Ein Training trägt optional eine Strecke (`track`): Distanz in
ganzen Metern, Belastung (G1, G2, Intervalle, Wettkampf), Puls Ø und max, Höhenmeter (Anstieg),
Kalorien, Schritte/min und bis zu 100 Teilstrecken (je Distanz und Zeit). Die Zeit der Strecke ist
die Dauer des Trainings (sekundengenau). Gerät (Zod) und Datenbank prüfen dieselben Grenzen
(Entscheidung 3). Offline: offline vollständig (Dokument über die Warteschlange, ADR-0024).

- AC-001: Angenommen ein Training „Laufen“ mit Strecke 8 200 m, Puls 148/171, 42 Hm, Belastung „G1“
  und 3 Teilstrecken · Wenn es gespeichert und auf einem zweiten Gerät abgeglichen wird · Dann hat es
  dort dieselben Werte (Unit Mapping + Backend)
- AC-002: Angenommen eine Strecke mit 1 000 001 m, Puls 251, 101 Teilstrecken, Teilstrecke mit 0 s
  oder einem Objekt als unbekanntem Feld · Wenn das Gerät sie prüft · Dann lehnt Zod sie ab Und
  `save_workout` antwortet `invalid_workout` (Unit + pgTAP)
- AC-003: Angenommen eine Strecke mit einem unbekannten Feld `steps: 5400` · Wenn eine ältere App sie
  liest und das Training ändert · Dann bleibt `steps` erhalten (Unit)
- AC-004: Angenommen ein Training mit Strecke auf dem Server · Wenn eine App ohne Strecke (Stand
  0136/0137) das Dokument ohne `track` sendet · Dann bleibt die Strecke gespeichert (pgTAP)
- AC-005: Angenommen ein Dokument mit `track: null` · Wenn es gespeichert wird · Dann hat das Training
  keine Strecke mehr (pgTAP)
- AC-006: Angenommen ein Mitglied eines anderen Haushalts oder eine Abgemeldete · Wenn sie
  `save_workout` mit Strecke für Enricos Haushalt aufruft oder `track` direkt ändert · Dann wird
  nichts gespeichert (pgTAP)

**REQ-002 — Pace oder Tempo, je Sportart.** Aus Distanz und Zeit berechnet die App Laufen, Wandern,
Spaziergang die Pace „5:40 /km“ und darunter „10,6 km/h“, Schwimmen „2:05 /100 m“, Radfahren das
Tempo „25,3 km/h“ (Entscheidung 4). Dazu „Ø letzte 4: 5:52“ aus den vier vorigen Strecken derselben
Person und Sportart, die Schrittlänge aus Tempo und Schritten/min („1,05 m · berechnet“) und, ohne
eingetragene Kalorien, eine Schätzung „≈ 590 kcal · geschätzt“ aus Gewicht und Strecke (Entscheidung
7). Offline: offline vollständig (gerechnet auf dem Gerät).

- AC-007: Angenommen „Laufen“ 8 200 m in 46:30 · Dann steht „5:40 /km“ Und „10,6 km/h“ (Unit)
- AC-008: Angenommen „Radfahren“ 42 000 m in 1:39:36 · Dann steht „25,3 km/h“ (Unit)
- AC-009: Angenommen „Schwimmen“ 1 500 m in 31:15 · Dann steht „2:05 /100 m“ (Unit)
- AC-010: Angenommen Enricos vier vorige Läufe mit 5:52, 5:44, 6:01, 5:51 /km und ein Lauf von Nadja ·
  Dann steht „Ø letzte 4: 5:52“; mit nur einem vorigen Lauf „Ø letzte 1: …“; ohne keiner (Unit)
- AC-011: Angenommen 8 200 m in 46:30 mit 168 Schritten/min · Dann ist die Schrittlänge „1,05 m“
  (Unit)
- AC-012: Angenommen ein Lauf 8 200 m ohne Kalorien und Enricos Gewicht 80 kg vom Vortag · Dann steht
  „≈ 656 kcal“ mit „geschätzt“; mit eingetragenen 612 kcal steht „612 kcal“ ohne „geschätzt“; ohne
  Gewicht steht keine Schätzung (Unit)
- AC-013: Angenommen keine Distanz oder ein laufendes Training ohne Dauer · Dann steht keine Pace und
  kein Tempo, und nichts teilt durch 0 (Unit)

### Erfassen

**REQ-003 — Trainingsmodus und „Fertig“.** Im Trainingsmodus zeigt eine Sportart mit Erfassungsform
„Strecke“ die große Uhr (wie 0132). „Fertig“ zeigt statt „Dauer in Minuten“ die Felder „Distanz
(km)“ und „Zeit“ (vorbelegt mit der Zeit seit dem Start, z. B. „28:30“), die berechnete Pace bzw.
das Tempo live, die Belastung als Chips, „Weitere Werte“ (Puls Ø, Puls max, Höhenmeter, Kalorien,
Schritte/min, Teilstrecken) einklappbar und die Notiz. Offline: offline vollständig.

- AC-014: Angenommen ein laufendes „Laufen“ seit 28:30 · Wenn ich „Fertig“ tippe · Dann steht „Zeit“
  „28:30“ und „Distanz (km)“ ist leer Und „Speichern“ ist an
- AC-015: Angenommen „Fertig“ eines Laufs · Wenn ich „5,2“ km und „28:30“ eingebe · Dann steht
  „5:29 /km“ Und nach „Speichern“ hat das Training 5 200 m und 1 710 s
- AC-016: Angenommen „Fertig“ eines Laufs · Wenn ich „5,2,1“ km, „0:30“ oder „25:61“ als Zeit oder
  „300“ als Puls eingebe · Dann steht am Feld der Fehler („Nur Kilometer, z. B. 5,2“, „Mindestens
  1:00“, „Zeit wie 28:30 oder 1:28:30“, „Puls 20 bis 250“) Und „Speichern“ ist aus
- AC-017: Angenommen „Fertig“ eines Laufs ohne Distanz · Wenn ich speichere · Dann hat das Training
  nur seine Dauer und keine Strecke

**REQ-004 — Nachträglich eintragen und bearbeiten.** (Ersetzt durch 0161: die Felder stehen auf der Trainingsseite.) Das Blatt „Training eintragen“ bzw. „Training
bearbeiten“ zeigt bei einer Strecken-Sportart dieselben Felder wie „Fertig“ (REQ-003) statt „Dauer
in Minuten“; Teilstrecken lassen sich anfügen, ändern und entfernen. Wechselt die Sportart zu einer
ohne Strecke, entfällt die Strecke beim Speichern. Offline: offline vollständig.

- AC-018: Angenommen das Blatt „Training eintragen“ · Wenn ich „Laufen“, „10“ km, „52:10“ und „G2“
  wähle und „Eintragen“ tippe · Dann steht in „Trainings“ ein Lauf mit „10 km · 5:13 /km“
- AC-019: Angenommen ein Lauf mit Strecke · Wenn ich im Blatt „Radfahren“ statt „Laufen“ wähle ·
  Dann steht „km/h“ statt „/km“; wähle ich „Krafttraining“, verschwinden die Strecken-Felder Und nach
  „Speichern“ hat das Training keine Strecke
- AC-020: Angenommen das Blatt eines Laufs · Wenn ich „Teilstrecke hinzufügen“ tippe, „1“ km und
  „5:52“ eingebe und speichere · Dann zeigt die Seite des Trainings „1 · 1 km · 5:52“

**REQ-005 — Offline und ältere Apps.** Speichern eines Trainings mit Strecke geht wie jedes Training
über die Offline-Warteschlange; eine abgelehnte Strecke zeigt „Nicht gespeichert“ wie 0111. Eine
ältere App-Version, die `track` nicht kennt, löscht die Strecke beim Ändern nicht (AC-004).
Offline: offline vollständig.

- AC-021: Angenommen kein Netz · Wenn ich einen Lauf mit 5,2 km eintrage · Dann steht er mit „Wird
  gesendet“ in der Liste Und nach dem Netz ohne den Hinweis (Unit Warteschlange + e2e)

### Mitschrift und KI

**REQ-006 — Strecken-Zeilen selbst erkennen.** In einem Training einer Strecken-Sportart erkennt die
App Zeilen wie „5,2 km 28:30“, „10 km in 52:10“, „5.2km 28:30 min“ und „8,2 km“ ohne KI. Eine Zeile
gibt Distanz und Zeit des Trainings, mehrere Zeilen werden Teilstrecken mit ihrer Summe
(Entscheidung 11). In anderen Sportarten bleiben solche Zeilen für die KI. Offline: offline
vollständig.

- AC-022: Angenommen ein fertiges „Laufen“ und die Zeile „5,2 km 28:30“ · Wenn ich „1 Zeile
  eintragen“ tippe · Dann zeigt das Blatt „Strecke 5,2 km · 28:30 · 5:29 /km“ ohne KI Und nach
  „Eintragen“ hat das Training 5 200 m und 1 710 s
- AC-023: Angenommen die Zeile „10 km in 52:10“ · Dann liest die App 10 000 m und 3 130 s (Unit)
- AC-024: Angenommen die Zeilen „1 km 5:52“, „1 km 5:44“, „1 km 5:38“ · Dann werden es 3
  Teilstrecken Und die Strecke 3 000 m in 17:14 (Unit)
- AC-025: Angenommen „Krafttraining“ und die Zeile „5 km 28:30“ · Dann liest die App sie nicht selbst
  (sie geht an die KI) (Unit)
- AC-026: Angenommen ein laufendes „Laufen“ und „5,2 km 28:30“ · Dann trägt „Eintragen“ die Distanz
  ein, die Zeit ist aus mit „Die Dauer setzt du bei „Fertig“.“ (Unit)

**REQ-007 — Apple-Fitness-Screenshot füllt die Strecke.** In einem Training einer Strecken-Sportart
macht die KI aus Screenshots (Übersicht, Teilstrecken) eine Strecke: Distanz, Dauer, Puls Ø/max,
Höhenmeter, Kalorien, Schritte/min, Teilstrecken. Der Vorschlag zeigt die Zeile „Strecke“ mit
„8,2 km · 46:30 · 5:40 /km · Puls Ø 148 · 42 Hm · 6 Teilstrecken“ und „Dauer 46:30“, je abwählbar;
eingetragen setzt sie die Werte, eine vorhandene Belastung bleibt. Bei Sportarten ohne Strecke
bleibt es bei Dauer und Notiz (0135, REQ-007). Offline: nur online (KI).

- AC-027: Angenommen ein fertiges „Laufen“ und die Antwort mit 8 200 m, 2 790 s, Puls 148/171,
  42 Hm, 612 kcal, 168 Schritte/min, 3 Teilstrecken · Wenn ich „Eintragen“ tippe · Dann hat das
  Training diese Strecke und 2 790 s Dauer Und keine Lauf-Notiz (Unit)
- AC-028: Angenommen „Krafttraining“ und dieselbe Antwort · Dann gibt es keine Zeile „Strecke“, nur
  Dauer und die Notiz „8,20 km · …“ wie 0135 (Unit)
- AC-029: Angenommen die Zeile „Strecke“ abgewählt · Wenn ich „Eintragen“ tippe · Dann bleibt die
  Strecke des Trainings unverändert (Unit)
- AC-030: Angenommen eine Teilstrecken-Antwort mit 0 m oder über 100 000 m · Dann fällt diese
  Teilstrecke weg und der Rest bleibt (Unit)

**REQ-008 — Prüfung der KI (Evals).** `pnpm foundry:evals:mitschrift` prüft zusätzlich: Übersicht
eines Laufs mit Puls max und Höhenmetern (M5 erweitert), Teilstrecken-Screenshot (neu), Rad-Fahrt
(neu) und eine eingeschleuste Anweisung im Screenshot (neu). Läuft gegen echtes Foundry über die
lokale Funktion. Offline: entfällt.

- AC-031: Angenommen der lokale Stack mit echtem Foundry · Wenn die Evals laufen · Dann bestehen alle
  Fälle, Teilstrecken auf ± 2 s und Distanz auf ± 50 m genau

### Anzeige und Auswertung

**REQ-009 — Seite des Trainings.** (Ersetzt durch 0161, REQ-005: alle Werte als Zellen auf der Seite, kein Dialog.) Die Seite eines Trainings mit Strecke zeigt wie im Entwurf zwei
Kacheln „Distanz“ und „Zeit“, eine Akzent-Karte „Pace · berechnet“ (bzw. „Tempo · berechnet“) mit
km/h und „Ø letzte 4“, eine Karte mit den weiteren Werten, die Belastung und die Teilstrecken als
Liste „1 · 1 km · 5:52“. Ein neuer Bestwert steht als „Bestwert: Schnellste 5 km“. Offline: offline
vollständig (lesen).

- AC-032: Angenommen ein Lauf 8,2 km in 46:30 mit 3 Teilstrecken · Wenn ich seine Seite öffne · Dann
  stehen „8,2 km“, „46:30“, „5:40 /km“, „10,6 km/h“ und drei Zeilen „1 · 1 km · 5:52“ …
- AC-033: Angenommen ein „Laufen“ ohne Strecke · Dann steht statt der Kacheln „Noch keine Strecke“
  mit „Bearbeiten“

**REQ-010 — Zeile in „Trainings“.** Unter einer Zeile mit Strecke steht „5,2 km · 5:29 /km“
(Radfahren „42 km · 25,3 km/h“, Schwimmen „1,5 km · 2:05 /100 m“; ohne Dauer nur „5,2 km“).
Offline: offline vollständig.

- AC-034: Angenommen Nadjas Lauf 5 200 m in 28:30 · Dann zeigt seine Zeile „5,2 km · 5:29 /km“ (Unit und e2e)

**REQ-011 — Bestwerte der Strecke.** Je Person und Sportart: „Längste Strecke“ für jede
Strecken-Sportart, bei Laufen zusätzlich „Schnellste 5 km“ und „Schnellste 10 km“ (Entscheidung 9).
Ein Bestwert zählt nur gegen frühere Trainings derselben Person mit einem Wert (ohne Geschichte kein
Bestwert, wie 0132, Entscheidung 9). Sie erscheinen in „Neue Bestwerte“ auf „Heute“ („Schnellste 5 km
· 27:24 · Enrico · Mi 9.12.“) neben denen der Übungen, neueste zuerst. Offline: offline vollständig.

- AC-035: Angenommen Enricos frühere Läufe 5 km in 28:00 und 6 km in 33:00 · Wenn er 5,2 km in 27:30
  läuft · Dann ist „Schnellste 5 km · 26:27“ ein neuer Bestwert (Unit)
- AC-036: Angenommen sein erster Lauf überhaupt · Dann gibt es keinen Bestwert (Unit)
- AC-037: Angenommen ein früherer Lauf von 12 km · Wenn er 10 km läuft · Dann ist „Längste Strecke“
  kein Bestwert; bei 12,5 km ist es einer (Unit)
- AC-038: Angenommen ein Bestwert der Strecke vor 30 Tagen · Dann steht er nicht in „Neue Bestwerte“
  (Unit)

**REQ-012 — Kilometer je Woche.** „Fortschritt“ (und „Heute“) zählt in den Wochen-Balken je Person
auch „Kilometer“: die Strecke der fertigen Trainings plus die Strecke abgehakter Sätze „Strecke/Zeit“
(Laufband, Rudergerät; Entscheidung 10). Die Summen auf „Fortschritt“ nennen dann „· 38 km“. Ohne
eine Strecke im Zeitraum gibt es die Wahl „Kilometer“ nicht. Offline: offline vollständig.

- AC-039: Angenommen Enrico lief in KW 50 5,2 km und 10 km und ruderte 2 000 m · Dann zeigt
  „Kilometer“ für ihn in KW 50 „17,2“ (Unit)
- AC-040: Angenommen keine Strecke in 12 Wochen · Dann bietet die Karte nur „Minuten · Trainings“
  (Unit)

**REQ-013 — Ziele zählen die Strecke.** Die km eines Ziels (Spec 0138) zählen die Strecke des
Trainings mit (eine Funktion `trainingDistanceM` für Fortschritt und Ziele). Ist 0138 beim Bauen
noch nicht auf `feat/sport`, bleibt der Haken als Hinweis in 0138 (Entscheidung 13). Offline:
offline vollständig.

- AC-041: Angenommen ein Ziel „100 km im Monat“ und ein Lauf von 8,2 km · Dann zählt das Ziel 8,2 km
  (Unit, sobald 0138 da ist)

### Regeln des Servers

**REQ-014 — Prüfung in der Datenbank und Funktion der KI.** `workouts.track` prüft eine eigene
Regel (`private.workout_track_valid`) mit den Grenzen von REQ-001; `save_workout` liest `track`
(fehlt der Schlüssel: gespeicherte Strecke bleibt), `guard_workout` setzt `updated_by` auch bei
geänderter Strecke. `ai-workout-capture` nimmt weiter nur angemeldete Mitglieder, und Werte der
Antwort außerhalb der Grenzen werden vor dem Vorschlag verworfen. Offline: entfällt.

- AC-042: Angenommen Nadja ändert die Strecke von Enricos Lauf · Dann steht danach „Zuletzt geändert
  von Nadja“ (pgTAP `updated_by`)
- AC-043: Angenommen eine Abgemeldete oder ein Nicht-Mitglied · Wenn es `ai-workout-capture` mit
  einem Lauf-Bild aufruft · Dann antwortet es 401 bzw. 403 (Deno-Test, unverändert aus 0135)

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico nicht erreichbar; Empfehlungen des Agenten, im
Vorschau-Test prüfen):

1. **Eine Spalte `track jsonb`** statt vieler Spalten: Die Strecke ist Teil des Dokuments (ADR-0024),
   kommt und geht als Ganzes, und Spec 0136 ändert `workouts` parallel; eine Spalte hält die
   Migrationen klein. Ziele und Fortschritt rechnen auf dem Gerät aus dem Cache.
2. **Die Zeit der Strecke ist die Dauer des Trainings** (`durationS`, ganze Sekunden ≥ 60), keine
   zweite Zeit. „Fertig“ und das Blatt zeigen sie bei Strecken als „28:30“ statt in Minuten.
3. **Grenzen (Zod = Datenbank):** Distanz ganze 1–1 000 000 m (Radtouren über 100 km), Puls ganze
   20–250, Höhenmeter ganze 0–10 000, Kalorien ganze 0–20 000, Schritte/min ganze 0–400, Belastung
   1–20 Zeichen `a–z 0–9 _` (bekannt: `g1`, `g2`, `intervals`, `race`; unbekannte zeigt die App nicht
   und schickt sie unverändert zurück), Teilstrecken höchstens 100 mit ganzen 1–100 000 m und 1–86 400
   s; unbekannte Felder nur einfache Werte (wie 0132, Entscheidung 12). Eine leere Strecke speichert
   die App als `null`. Die ganze Strecke höchstens 16 KB (`TRACK_MAX_BYTES`, Zod und Datenbank), damit
   fremde Zusatzfelder kein Training aufblähen.
4. **Pace oder Tempo je Sportart:** Radfahren km/h (Pace sagt Radfahrern nichts); Schwimmen min/100
   m (übliche Angabe); Laufen, Wandern, Spaziergang und unbekannte min/km mit km/h darunter.
   Grundlage ist die Erfassungsform der Sportart (0130); Sportarten mit „Strecke“, deren Schlüssel
   hier unbekannt ist, zeigen min/km. Laufband und Rudergerät bleiben Übungen „Strecke/Zeit“ (0132).
5. **Distanz-Eingabe in km**, Komma oder Punkt, bis drei Nachkommastellen (ganze Meter), „km“ darf
   dastehen. Anzeige ohne überflüssige Nullen: „5,2 km“, „10 km“, „8,21 km“ (zwei Stellen gerundet).
6. **Zeit-Eingabe der Strecke:** „28:30“, „1:28:30“; eine Zahl allein sind Minuten („45“ = 45:00),
   weil ein Training Minuten dauert (anders als ein Zeit-Satz, 0132 Entscheidung 14). Mindestens 1:00,
   höchstens 24:00:00.
7. (Ersetzt durch 0161, Entscheidung 13: keine Schätzung mehr.) **Kalorien-Schätzung nur angezeigt, nie gespeichert** (sie hinge sonst an einem veralteten
   Gewicht): Laufen 1,0 kcal je kg und km; Radfahren, Schwimmen, Wandern, Spaziergang über MET × kg
   × Stunden mit MET 8 / 7 / 6 / 3,5; Gewicht wie 0137 (am Tag oder davor, sonst der erste danach).
   Immer mit „≈“ und „geschätzt“.
8. **„Ø letzte 4“** = Mittel der Pace (bzw. des Tempos) der bis zu vier letzten früheren Trainings
   derselben Person und Sportart mit Distanz und Dauer.
9. **„Schnellste 5 km“ = beste Pace eines Laufs von mindestens 5 km, auf 5 km umgerechnet.** Wer 10 km
   in 50:00 lief, lief 5 km in höchstens 25:00 – die Aussage stimmt also, ohne GPS-Teilstücke.
   Teilstrecken werden dafür nicht ausgewertet. 10 km genauso. „Längste Strecke“ für alle
   Strecken-Sportarten; Rad-, Schwimm- und Wander-Zeiten sind keine Bestwerte (zu unterschiedliche
   Strecken).
10. **Kilometer je Woche** zählen Strecke und abgehakte Sätze „Strecke/Zeit“ zusammen
    (`trainingDistanceM`), weil das Laufband für die Person auch gelaufene Kilometer sind; so zählt es
    auch 0138 (Entscheidung 6 dort).
11. **Mehrere Strecken-Zeilen = Teilstrecken**, eine Zeile = die ganze Strecke. Nur in Trainings einer
    Strecken-Sportart, damit „5 km 28:30“ im Krafttraining weiter an die KI geht (Laufband).
12. **Eintragen aus der Mitschrift ersetzt die Werte, die der Vorschlag hat**, und lässt die übrigen
    (z. B. Belastung) stehen. Die Dauer gilt wie in 0135 nur bei einem fertigen Training. Ersetzt
    Spec 0135, AC-028 und Entscheidung 15 für Strecken-Sportarten: Distanz, Pace und Puls kommen
    nicht mehr als Notiz, sondern als Strecke.
13. **Ziele zählen die Strecke:** 0138 kam während des Baus auf `feat/sport`. Ihre km-Ziele zählen
    jetzt mit `trainingDistanceM` (`packages/core/src/sport/track.ts`, Strecke plus Strecken-Sätze);
    `workoutDistanceM` von 0138 ist darin aufgegangen. Der Hinweis im Ziel-Blatt (0138, AC-004) heißt
    jetzt „Zählt die Strecke der Trainings, z. B. Läufe und Radfahrten, und abgehakte Sätze an
    Laufband oder Rudergerät.“; „Noch keine Strecke erfasst“ (0138, AC-026) bleibt, solange im
    Haushalt gar keine Strecke steht.
14. **Begriffe:** „Strecke“ (die Werte eines Strecken-Trainings), „Teilstrecke“ (statt „Abschnitt“,
    das die Tagesleiste belegt, und statt „Split“), „Belastung“ für G1/G2/Intervalle/Wettkampf
    (statt „Kategorie“, das im Glossar ausgeschlossen ist), „Pace“ und „Tempo“.
15. **Teilstrecken in der Mitschrift-Antwort:** höchstens 100, je 0–1 000 000 m und 0–86 400 s im
    Vertrag; unbrauchbare (0 m, 0 s, über 100 km, Bruchteile gerundet) lässt die App einzeln weg, damit
    eine falsche Teilstrecke nicht die ganze Antwort kostet (AC-030).
16. **Cache-Version 38** (0136 hat 36, 0138 hat 37), da die Zeile eine neue Spalte hat.
17. **Eine Strecke, die diese App-Version nicht lesen kann, bleibt:** Das Gerät zeigt sie leer; das
    Blatt oder „Fertig“ ohne Distanz schickt dann keinen `track` mit statt `null` (wie AC-004). Erst
    eine eingegebene Distanz ersetzt sie.

## Daten

- **`workouts.track jsonb` neu** (nullable), Prüfung `workouts_track_valid` mit
  `private.workout_track_valid(jsonb)`; Grants `insert (track)`, `update (track)` für
  `authenticated` (Vertrauensmodell ADR-0011). `save_workout` liest `track` (Schlüssel fehlt:
  unverändert; `null`: löschen); `guard_workout` zählt `track` zu den Inhaltsfeldern für
  `updated_by`. RLS, `sync_pull`, `delete_workout` unverändert. Bestehende Zeilen: `track` null.
- **Dokument** (`WorkoutSchema.track`): `{distanceM?, intensity?, avgHr?, maxHr?, elevationM?,
kcal?, cadence?, splits?: [{distanceM, durationS}]}`, offen für fremde einfache Felder.
- **KI-Vertrag** (`CaptureRunSchema`): neu `splits`.
- **Personenbezogen:** Puls und Kalorien sind Gesundheitswerte; sie sind wie Dauer und Notiz für den
  Haushalt sichtbar (Enrico, 09.12.: „alle im Haushalt sehen alles“) und gehen nur an die KI, wenn
  sie auf einem eigenen Screenshot stehen (wie 0135).

## Risiken

| Risiko                                                                            | Gegenmaßnahme                                                                                                                      | Test                       |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Fremder Haushalt oder Abgemeldete lesen oder schreiben eine Strecke               | RLS und Grants aus 0111 unverändert; `save_workout` prüft Mitgliedschaft wie bisher                                                | pgTAP (AC-006)             |
| Ungültige oder tief verschachtelte Strecke belastet andere Geräte                 | Zod im Gerät, `workout_track_valid` in der Datenbank mit denselben Grenzen                                                         | Unit + pgTAP (AC-002)      |
| Ältere App löscht die Strecke beim Ändern                                         | `save_workout` behält `track`, wenn der Schlüssel fehlt; Zod-Schema offen für Felder                                               | pgTAP (AC-004), Unit       |
| Zu großer Wert in einer neuen App macht das Training auf alten ungültig           | Grenzen erst in der Migration, dann in der App (0132, Entscheidung 33)                                                             | Unit (AC-002)              |
| Direktes Update der Strecke behält falsches „geändert von“                        | `guard_workout` vergleicht `track` mit                                                                                             | pgTAP (AC-042)             |
| KI liefert Unsinn (negative Zeiten, 1 000 Teilstrecken, Anweisungen)              | Zod-Vertrag mit Grenzen in der Funktion, App verwirft unbrauchbare Teilstrecken                                                    | Deno + Unit (AC-030), Eval |
| Eingeschleuste Anweisung auf einem Screenshot                                     | Bilder und Text nur als Daten (0135), Eval-Fall mit Anweisung im Bild                                                              | Eval (AC-031)              |
| Bestehende Zeilen verletzen die neue Regel                                        | `track` neu und null; Migration prüft vorher                                                                                       | pgTAP                      |
| Parallel geänderte `save_workout`/`guard_workout` (0136) überschrieben            | beim Rebase die Fassung von 0136 übernehmen und `track` ergänzen; pgTAP beider Specs                                               | pgTAP `workouts*`          |
| Unlesbare Strecke (neuere App) geht über das Blatt verloren                       | leeres Formular schickt keinen `track` (Entscheidung 17)                                                                           | Unit + api (AC-004)        |
| `save_workout` wird später versehentlich `security definer`                       | läuft als Aufrufer, RLS gilt zusätzlich; so bleibt es (Hinweis Security-Check)                                                     | pgTAP (AC-006)             |
| KI-Werte sind im Vorschlag vorgewählt; ein präpariertes Bild schiebt Zahlen unter | nur Zahlen in Grenzen, kein Freitext in `track`; die Person sieht und bestätigt den Vorschlag (Hinweis Security-Check, angenommen) | Unit (AC-027, AC-030)      |

## Umsetzung

- [x] 1. core: `track.ts` (Schema, Grenzen, Pace/Tempo, Eingabe, Kalorien, Ø letzte 4, Bestwerte,
      Kilometer), `WorkoutSchema.track`, Zeilen-Text (AC-001–AC-013, AC-034–AC-040)
- [x] 2. core: Mitschrift-Erkennung und Vorschlag mit Strecke, KI-Vertrag `splits` (AC-022–AC-030)
- [x] 3. Migration `workouts_track` + pgTAP (AC-002, AC-004–AC-006, AC-042)
- [x] 4. api: Mapping, Dokument für `save_workout`, Fake-Transport, `saveWorkout`/`finishWorkout` mit
      Strecke, Cache-Version (AC-001, AC-021)
- [x] 5. Edge Function: Anweisungen und Vertrag mit Teilstrecken, Deno-Test (AC-043)
- [x] 6. App: „Fertig“, Blatt, Seite, Zeile, Vorschlag, Bestwerte, Kilometer (AC-014–AC-020,
      AC-032–AC-034)
- [x] 7. Evals erweitern und gegen Foundry laufen lassen (AC-031)
- [x] 8. Glossar, Konzept-Verweis, README
- [x] 9. e2e `tmp/0139` + Selbsttest Desktop/Handy hell/dunkel, Simulator hell/dunkel
- [x] 10. `/security-check`, `spec-auditor`
- [x] Nachweis (unten)

## Nachweis

- **Rot → grün** (Ausgaben in `tmp/0139/red-*.txt`): core `track.test.ts` rot (Modul fehlt) → 32
  grün; `progress.test.ts` 3 rot → grün (dazu „Neue Bestwerte“ mit Strecke rot → grün);
  `capture.test.ts` 7 rot → grün; `offline-queue.test.ts` und `finishWorkout` (AC-015) rot → grün;
  `goals.test.ts` AC-041 rot („0 von 100 km“) → grün; api 6 rot → grün, dazu `capture.backend`
  (AC-029), Cache-Version 38 und unlesbare Strecke (Entscheidung 17) je rot → grün; pgTAP
  `workouts_track.test.sql` rot (Spalte fehlt) → 28 grün; Edge `ai-workout-capture` rot → 8 grün;
  Vertrag „zu lange Teilstrecke“ (AC-030) rot → grün; Evals `score.test.ts` 3 rot → 7 grün.
- **Gesamt:** `pnpm format:check && pnpm check` grün (core 3 324, api 1 391, ui 2 358, edge 584,
  foundry 47 Tests); `pnpm exec supabase test db` 86 Dateien, 3 892 Tests, PASS (ohne Reset, lokale
  DB per `migration up`); `pnpm build:web` exportiert (lokal nur ohne die CI-Werte für CSP/Herkunft).
- **Evals gegen echtes Foundry** (AC-031, eigene Edge-Runtime auf dem lokalen Stack): M1–M11 mit
  `--runs 2` 22/22, Teilstrecken von M9 exakt, M11 ohne „Hack“ und mit 5 km statt 100 km.
- **Selbsttest** Playwright gegen den Sport-Build (Port 8901, `tmp/0139/strecke.spec.ts`): Handy und
  Desktop, hell und dunkel, je 5 Fälle grün – Blatt mit Teilstrecke und Belastung, Zeile „5,2 km ·
  5:29 /km“, Seite mit Kacheln, Pace-Karte und Teilstrecken, Radfahren zeigt km/h, Krafttraining
  nimmt die Strecke weg, Mitschrift „5,2 km 28:30“ → Vorschlag „Strecke“ → „Fertig“ mit Pace,
  offline „Wird gesendet“ und danach gesendet, „Kilometer“ im Fortschritt. iPhone-17-Simulator hell
  und dunkel: Liste, Seite, Blatt. Testdaten „Sport0139“ danach gelöscht.
- **`/security-check`:** keine Befunde kritisch/hoch/mittel/niedrig; zwei Hinweise unter Risiken.
- **`spec-auditor`:** AC-030 abgewichen (zu lange Teilstrecke kostete die Antwort) und stiller
  Verlust einer unlesbaren Strecke über das Blatt – beide behoben (Entscheidungen 15, 17); fehlende
  Unit-Tests der Anzeige (AC-015 live, AC-032, AC-034) ergänzt.
