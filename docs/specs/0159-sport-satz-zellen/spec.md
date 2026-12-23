---
status: umgesetzt
datum: 2026-12-12
---

# 0159 — Sport: Sätze als Zellen statt Tabelle

**Quelle:** Enricos Rückmeldung zur veröffentlichten Satz-Tabelle (v2026.12.12) am 12.12.2026;
Entscheidungen im Auftrag, nicht noch einmal zu fragen. **Kritischer Pfad:** nein (schreibt über
denselben Weg wie die Tabelle, `save_workout` mit Offline-Warteschlange; kein Schema).

## Ziel

„Die Horizontalansicht hat mir viel besser gefallen.“ Ein Training soll wieder auf einen Blick
lesbar sein, auch zu zweit: je Übung eine kurze Reihe Satz-Zellen statt einer breiten Tabelle. Ein
Tipp auf einen offenen Satz mit Plan macht ihn wie geplant, ein Tipp auf einen gemachten öffnet die
Maske. Die Maske ist leer; der Plan steht darüber und lässt sich mit einem Tipp übernehmen. Gelöst,
wenn Enrico am Handy wischt und am Laptop alles sieht, ohne dass etwas als eingetragen erscheint,
was er nicht eingetragen hat.

## Nicht-Ziele

- Datenmodell, Plan-Felder (`planReps` …), `enterSetValue`/`ticksOnEntry`, Mitschrift und „Mit KI
  ausfüllen“ bleiben, wie sie sind.
- Start-Blatt, Planen-Blatt, Eintrag-Blatt in Zuhause und Vorschau-Daten (Spec 0160, parallel).
- Kein Ziehen zum Umsortieren von Sätzen, keine Wischgesten auf einer Zelle.

## Anforderungen

### Zellen

**REQ-001 — Eine Reihe Zellen je Übung.** Die Sätze einer Übung stehen als kurze Zellen
nebeneinander, am Ende „+“. Am Handy wischt man die Reihe seitlich, ab Tablet-Breite brechen die
Zellen um, damit alles sichtbar ist. Eine gemachte Zelle ist kräftig und grün hinterlegt und zeigt
ihre Werte; eine offene zeigt blass ihren Plan mit „Plan“ darunter, ohne Plan blass „Zuletzt“,
ohne beides „–“. Bestwert trägt einen Stern, ein Satz mit Notiz ein Notiz-Zeichen, ein unsicher
gelesener Wert (Mitschrift) einen gelben Rand mit „?“. Offline: offline vollständig.

- AC-001: Angenommen heute Bankdrücken mit Satz 1 gemacht 8 × 80 und Satz 2 offen mit Plan
  8 × 82,5 · Wenn ich die Übung sehe · Dann zeigt Zelle 1 „8 × 80“ grün und Zelle 2 blass
  „8 × 82,5“ mit „Plan“, danach „+“
- AC-002: Angenommen heute Klimmzüge ohne Plan, Satz 3 offen, letztes Mal 7 × 15 · Wenn ich die
  Übung sehe · Dann zeigt Zelle 3 blass „7 × 15“ mit „Zuletzt“; ohne letztes Mal „–“
- AC-003: Angenommen ein offener Satz mit Plan · Wenn ich ihn sehe · Dann steht nirgends ein Wert,
  der wie eingetragen aussieht (kein grüner Grund, kein kräftiger Wert)

**REQ-002 — Tippen.** Im Training bis heute macht ein Tipp auf eine offene Zelle mit Plan (oder
„Zuletzt“) den Satz mit diesen Werten gemacht, mit Toast „… eingetragen · Rückgängig“. Ein Tipp auf
eine gemachte Zelle, auf eine offene ohne Plan und ohne „Zuletzt“ und auf „+“ öffnet die Maske.
Andere Werte für eine offene Zelle mit Plan: lange drücken oder Übungs-⋯ › „Satz eintragen“
(erster offener Satz, sonst ein neuer). Offline: offline vollständig.

- AC-004: Angenommen Satz 2 offen mit Plan 8 × 82,5 · Wenn ich auf die Zelle tippe · Dann ist er
  gemacht mit 8 × 82,5 und der Toast bietet „Rückgängig“, das ihn wieder offen macht
- AC-005: Angenommen Satz 3 offen ohne Plan, letztes Mal 7 × 15 · Wenn ich tippe · Dann ist er
  gemacht mit 7 × 15; ein unsicher gelesener Wert von letztem Mal wird nicht übernommen
- AC-006: Angenommen ein offener Satz ohne Plan und ohne letztes Mal · Wenn ich tippe · Dann öffnet
  die Maske und nichts ist gemacht
- AC-007: Angenommen ein gemachter Satz · Wenn ich tippe · Dann öffnet die Maske mit seinen Werten
  und seiner Notiz

### Maske

**REQ-003 — Die Maske „Satz N“.** Für einen offenen oder neuen Satz sind die Felder leer. Darüber
steht, falls vorhanden, „Plan: 8 × 82,5 kg – übernehmen“ (sonst „Zuletzt: …“, bei „+“ „Wie Satz N:
…“); ein Tipp darauf füllt die Felder. Darunter Notiz und „Satz löschen“ (mit „Rückgängig“).
„Speichern“ macht den Satz im Training bis heute gemacht; ein gemachter Satz behält seinen Plan und
bestätigt unsichere Werte. Leert man alle Felder eines gemachten Satzes, heißt der Knopf „Wieder
offen“ und macht ihn offen mit seinem Plan. Ungültige Werte sagen warum und sperren „Speichern“.
Offline: offline vollständig.

- AC-008: Angenommen Satz 2 offen mit Plan 8 × 82,5 · Wenn ich ihn lange drücke · Dann sind die
  Felder leer und darüber steht „Plan: 8 × 82,5 kg“ mit „übernehmen“
- AC-009: Angenommen diese Maske · Wenn ich „übernehmen“ tippe, die Wdh. auf 7 ändere und speichere
  · Dann ist Satz 2 gemacht mit 7 × 82,5 und sein Plan bleibt 8 × 82,5
- AC-010: Angenommen Bankdrücken mit 2 Sätzen, Satz 2 gemacht 8 × 80 · Wenn ich „+“ tippe, 6 und 85
  eintrage und speichere · Dann gibt es Satz 3 gemacht 6 × 85 ohne Plan; ohne Eingabe bleibt
  „Speichern“ gesperrt
- AC-011: Angenommen ein gemachter Satz 7 × 52,5 mit Plan 8 × 52,5 · Wenn ich beide Felder leere
  und „Wieder offen“ tippe · Dann ist er offen mit Plan 8 × 52,5
- AC-012: Angenommen ein gemachter Satz mit unsicherem Gewicht · Wenn ich speichere · Dann ist das
  Gewicht bestätigt (nicht mehr gelb)
- AC-013: Angenommen die Maske · Wenn ich „abc“ als Gewicht eintrage · Dann steht der Grund am Feld
  und „Speichern“ ist gesperrt

**REQ-004 — Zeitsätze.** Eine offene Zelle „Zeit“ mit Zeit zeigt ▶; ein Tipp startet den Countdown
(Spec 0144/0154), ein Tipp im Vorlauf bricht ab, ein Tipp danach trägt die gehaltene Zeit ein
(„Rückgängig“). Lange drücken öffnet die Maske; dort macht „Speichern“ ihn gemacht. Offline: offline
vollständig.

- AC-014: Angenommen Plank, Satz 1 offen mit 1:00 · Wenn ich tippe · Dann zählt die Zelle herunter
  und der Satz ist noch offen
- AC-015: Angenommen Plank, Satz 1 offen mit 1:00 · Wenn ich ihn lange drücke, „übernehmen“ tippe und
  speichere · Dann ist er gemacht mit 1:00

### Plan und gemeinsam

**REQ-005 — Plan bearbeiten.** In einem Training nach heute, in einer Vorlage und mit Übungs-⋯ ›
„Plan ändern“ (bis „Fertig“) sind die offenen Zellen der Plan: ein Tipp öffnet die Maske „Plan ·
Satz N“ mit dem Plan in den Feldern, „Speichern“ ändert den Plan, nichts wird gemacht. „+“ öffnet
sie mit den Werten des Satzes davor. „Alle wie geplant“ bleibt im Übungs-⋯. Offline: offline
vollständig.

- AC-016: Angenommen ein Training morgen mit Satz 1 Plan 8 × 60 · Wenn ich tippe, 90 kg eintrage und
  speichere · Dann ist Satz 1 offen mit Plan 8 × 90
- AC-017: Angenommen heute „Plan ändern“ an Bankdrücken · Wenn ich auf den offenen Satz 2 tippe ·
  Dann öffnet die Plan-Maske und der Satz bleibt offen
- AC-018: Angenommen eine Vorlage mit Satz 1 10 × 20 · Wenn ich „+“ tippe · Dann stehen „10“ und
  „20“ in den Feldern; „Speichern“ legt Satz 2 offen an

**REQ-006 — Gemeinsames Training.** Im gemeinsamen Training stehen die Personen je Übung
untereinander, jede mit ihrer eigenen Zellen-Reihe; Toasts und Screenreader nennen die Person.
Offline: offline vollständig.

- AC-019: Angenommen ein gemeinsames Training von Enrico und Nadja mit Bankdrücken · Wenn ich es
  sehe · Dann stehen zwei Reihen untereinander, „Enrico“ und „Nadja“, jede mit ihren Zellen

## Entscheidungen

1. Andere Werte für eine offene Zelle mit Plan: lange drücken (Screenreader: Aktion „Andere Werte
   eintragen“) und Übungs-⋯ › „Satz eintragen“. Der Tipp bleibt der schnelle Weg „wie geplant“, so
   wie früher im Trainingsmodus (Spec 0132); ohne Plan und „Zuletzt“ gibt es nichts zu übernehmen,
   dann öffnet der Tipp die Maske.
2. Zeitsätze behalten ▶ auf dem Tipp (Spec 0144, REQ-011; 0154, REQ-004), weil eine Zeit zu halten
   der eigentliche Satz ist; „wie geplant“ ohne Uhr geht über lange drücken › „übernehmen“.
3. Am Handy horizontal wischen, ab Tablet umbrechen: am Laptop ist Platz, so steht jeder Satz ohne
   Wischen auf einen Blick da.
4. Die Notiz eines Satzes steht in der Maske, nicht mehr als eigene Zeile unter dem Satz; die Zelle
   trägt ein Notiz-Zeichen, der Screenreader liest den Text. So bleibt die Karte kurz.
5. Im Plan-Modus (REQ-005) zeigt die Maske den Plan in den Feldern, denn dort wird der Plan
   bearbeitet, nicht ein Ergebnis eingetragen; im Training bis heute sind sie leer (REQ-003). Über
   den Feldern steht dort nur „Zuletzt“, der Plan stünde doppelt.
6. „+“ im Training bis heute öffnet die Maske (statt sofort eine Kopie anzulegen); Vorgabe „Wie
   Satz N“ (Werte des Satzes davor), ohne Satz davor „Zuletzt“ desselben Satzes.
   _Ersetzt durch 0231 (Entscheidung 6): „Wie Satz N“ ist der zuletzt gemachte Satz und trägt sofort ein._
7. Ersetzt Spec 0148, REQ-005 (Tabelle, AC-012, AC-013) und REQ-006 (Satz-⋯); Spec 0154, REQ-017
   (Spalte „Plan“, AC-024, AC-025, AC-029) und REQ-012 (Feldnamen); Spec 0157, REQ-003 (leere
   Felder der Tabelle, AC-004–AC-009). `setFieldShown` bleibt und füllt die Maske.

## Daten

Keine Schema-Änderung, kein neuer Wert. Gelesen und geschrieben wird das Training-Dokument wie
bisher (`save_workout`, Offline-Warteschlange). Entfällt: `set-table.tsx`, die Tabellen-Testids und `CellField` in `packages/ui` (nur die Tabelle nutzte es).

## Umsetzung

- [x] 1. Core: Ansicht einer Zelle (`setCellView`), Vorgabe der Maske (`setSheetReference`), Lesen
      (`readSetSheet`) und Speichern (`saveSetSheet`), rot zuerst (AC-001–AC-018)
- [x] 2. Zellen-Reihe und Maske in `set-cells.tsx`/`set-sheet.tsx`, `set-table.tsx` weg; Übungs-⋯
      „Satz eintragen“ (AC-001–AC-019)
- [x] 3. „Ersetzt durch 0159“ in 0148, 0154, 0157
- [x] 4. e2e anpassen, nicht ausführen
- [x] 5. Selbsttest Handy (Simulator) und Desktop (Playwright-Skript), hell und dunkel, mit einem
      gemeinsamen Training
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot → grün (Vitest):** `packages/core/src/sport/set-cells.test.ts` erst 21 von 21 rot (Modul
  leer: `setCellView`, `setSheetReference`, `setSheetTexts`, `readSetSheet`, `saveSetSheet` fehlten),
  dann 21 von 21 grün (AC-001–AC-005, AC-007–AC-016, AC-018).
- **`pnpm format:check && pnpm check`:** grün bis auf eine Lint-Warnung (ungenutztes `today`), behoben und mit eslint/tsc der App nachgeprüft; `pnpm build:web` Exit 0.
- **Entfernt:** `set-table.tsx`; `CellField` mit `cell-field.test.tsx` aus `packages/ui` (ungenutzt).
- **Selbsttest Desktop (Playwright-Skript, einzelne Seiten), hell und dunkel:** Reihe Bankdrücken
  mit gemacht/Plan/„+“, Tipp auf Satz 3 → gemacht mit Toast „… eingetragen · Rückgängig“; langes
  Drücken auf Satz 4 → Maske leer mit „Plan: 8 × 82,5 kg – übernehmen“, übernehmen + 7 Wdh. →
  „gemacht, 7 × 82,5 kg“; Tipp auf gemachten Satz 2 → Maske mit Werten und Notiz; Klimmzüge mit
  „Zuletzt“ und „–“; gemeinsames Training Enrico/Nadja untereinander; Training morgen → Plan-Maske
  mit Plan in den Feldern.
- **Selbsttest iPhone Air (Simulator, Safari), hell und dunkel:** Reihe wischt seitlich, Tipp trägt
  ein, langes Drücken öffnet die Maske, übernehmen + Speichern; gemeinsames Training dunkel; Plank:
  Tipp startet den Countdown („0:59 läuft“), zweiter Tipp stoppt.
- **e2e:** nicht ausgeführt (Regel vom 11.12.); angepasst und typgeprüft: 0132, 0136, 0140, 0143,
  0148, 0149, 0150, 0151, 0152, 0154, 0155, matte-0144, vorlagen-0142.
