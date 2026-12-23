---
status: umgesetzt
datum: 2026-12-11
---

# 0149 — Sport: Mitschrift unten, trägt direkt ein

**Quelle:** Enricos Review vom 11.12.2026 (`tmp/__REVEWS/__0004_sport/REVIEW.md`: „4 Zeilen“ am
Knopf, `−`/`+` im Vorschlag, Text bleibt im Feld) und der freigegebene Plan
`tmp/__REVEWS/__0004_sport/PLAN.md`, Abschnitte 2, 5 („Unsichere Werte“), 6, 13 (Abhaken, S-08)
und 15 (Annahmen 4 und 6). Baut auf 0135 (Erkennung, KI, Bilder), 0139 (Strecke), 0144 (Routen)
und 0148 (Trainingsseite, Satz-Tabelle, Eintippen = gemacht). Gesammelt auf `feat/sport-2`.
**Kritischer Pfad:** ja: Edge Function mit KI (Antwort-Schema erweitert), Sync und
Offline-Warteschlange (`save_workout` mit neuem Satz-Feld `unsure`).

## Ziel

Ich schreibe unten in die Mitschrift, was ich gemacht habe, tippe „Eintragen“, und es steht in der
Tabelle, abgehakt, ohne Zwischenblatt. Was die App nicht sicher lesen konnte, ist gelb markiert und
mit einem Tipp bestätigt oder geändert. Gelöst, wenn Enrico „Bankdrücken: 10x20, 8x50, 8x80, 8x85,
8x90, 6x90 / Klimmzüge: 8x5kg, 8x 15kg, 7x15kg, 8x25g“ auf Handy und Desktop einträgt, zehn Sätze
abgehakt in der Tabelle stehen, „25 kg“ gelb ist, „Rückgängig“ Sätze und Text zurückholt und ein
Tipp auf das gelbe Feld es bestätigt.

## Nicht-Ziele

- „Nadja: Bankdrücken 8x30“ einer anderen Person zuordnen und der Filter „Nadja“ (0151). Die
  Mitschrift schreibt bis dahin ins Training der Seite.
- Den Vorschlag vor dem Eintragen prüfen oder ändern: das Blatt „Aus der Mitschrift“ entfällt.
- Gespeicherte Bilder eines Trainings einzeln löschen (wie 0135).

## Anforderungen

**REQ-001 — Unten angeheftet.** Die Mitschrift sitzt auf der Trainingsseite und „Im Studio“ unten
wie eine Chat-Zeile (auf dem Desktop unten in der Spalte der Seite): Feld, das bis 5 Zeilen wächst,
darin 🎤 und 🖼 „Bild anhängen“, daneben der Knopf „Eintragen“ (ohne Zeilenzahl). Neue Bilder stehen
als Kacheln über dem Feld, auf dem Desktop auch durch Einfügen oder Hineinziehen. Die Tastatur am
Handy schiebt sie mit nach oben. Der Platzhalter passt zur Sportart: Übungen „z. B. Bankdrücken
8x60, 8x70“, Strecke „z. B. 5,2 km 28:30“, Routen „z. B. gelb top 3 Versuche“, sonst „z. B. 90 min,
gut gespielt“ (S-08). Ohne Bearbeitungsrecht (ehemaliges Mitglied) gibt es sie nicht. Offline:
offline vollständig, Bilder lesen nur online (REQ-002).

> Ersetzt durch 0157 (REQ-004, REQ-005: keine Mitschrift unten (auch nicht „Im Studio“); ✨ „Mit KI ausfüllen“ im Kopf öffnet ein Blatt.)

- AC-001: Angenommen ein Krafttraining · Wenn ich die Seite öffne · Dann steht unten das Feld
  „Mitschrift“ mit Platzhalter „z. B. Bankdrücken 8x60, 8x70“ und dem Knopf „Eintragen“
- AC-002: Angenommen ein Tennis-Training · Wenn ich die Seite öffne · Dann lautet der Platzhalter
  „z. B. 90 min, gut gespielt“; bei einem Lauf „z. B. 5,2 km 28:30“

> Ersetzt durch 0154 (REQ-005, REQ-014): Die Mitschrift ist eine Eingabe wie im KI-Agent (＋ „Bild
> anhängen“ links, 🎤 und der runde Knopf „Eintragen“ darin, kein Knopf daneben); mit Tastatur
> wächst sie höchstens auf 3 Zeilen; der Platzhalter für Übungen heißt „z. B. Bankdrücken 8x60“,
> „Für Nadja: Dips 3x10“ für eine andere Person.

**REQ-002 — „Eintragen“ trägt direkt ein.** Ein Tipp liest den Text (erst die App selbst, den Rest
und die Bilder die KI, nur online), schreibt alles als **eine** Änderung ins Training und leert das
Feld. Unten steht „N Sätze eingetragen“ (bei Markierten „· 1 Wert prüfen“) mit „Rückgängig“, das
Training und Text wie vorher herstellt. Neue und gefüllte Zeilen leuchten kurz auf. Erkennt nichts
etwas, bleibt der Text und es steht „Nichts erkannt“. Offline: Was die App selbst liest, wird
eingetragen; die übrigen Zeilen bleiben im Feld mit „… liest die KI, sobald wieder Netz da ist.“
Scheitert die KI, wird der selbst gelesene Teil eingetragen und der Rest bleibt im Feld.

> Ersetzt durch 0157 (Entscheidung 6: ohne Netz ist „Mit KI ausfüllen“ grau, offline wird nichts eingetragen.)

> Ersetzt durch 0154 (REQ-015, REQ-016): Der Toast steht 10 s unten über der Mitschrift,
> „1 Wert prüfen“ ist ein eigener Knopf darin. Statt „Nichts erkannt“ und der Fehlermeldung als
> Toast steht über dem Feld „„…“ nicht verstanden – schreib z. B. …“. Braucht eine Zeile die KI,
> bekommt sie bei Übungen den ganzen Text.

- AC-003: Angenommen „Bankdrücken 3x8 75“ in der Mitschrift · Wenn ich „Eintragen“ tippe · Dann
  stehen drei abgehakte Sätze 8 × 75 kg unter Bankdrücken, das Feld ist leer und es steht „3 Sätze
  eingetragen“
- AC-004: Angenommen eingetragene Sätze · Wenn ich „Rückgängig“ tippe · Dann ist das Training wie
  vorher und der Text steht wieder im Feld
- AC-005: Angenommen offline „bank 3x8 75“ und „Schulter zwickt“ · Wenn ich „Eintragen“ tippe ·
  Dann sind die drei Sätze eingetragen und „Schulter zwickt“ bleibt mit dem Hinweis auf die KI im
  Feld
- AC-006: Angenommen „hallo“ und eine KI, die nichts erkennt · Wenn ich „Eintragen“ tippe · Dann
  bleibt „hallo“ im Feld und es steht „Nichts erkannt“

**REQ-003 — Geplante Sätze füllen.** Steht die Übung schon in der Tabelle, füllt die Mitschrift
zuerst deren offene Sätze der Reihe nach (Werte ersetzt, abgehakt), der Rest kommt als neue
abgehakte Sätze dahinter; neue Übungen kommen ans Ende. In einem Training nach heute (Plan) wird
nichts abgehakt und nichts überschrieben, die Sätze kommen offen dazu (0148, REQ-013). Gewicht bei
einer Übung „nur Wdh.“ schaltet „Zusatzgewicht“ ein. Offline: offline vollständig.

- AC-007: Angenommen Bankdrücken mit zwei offenen Sätzen 8 × 60 und einem abgehakten · Wenn ich „bank
  8x62,5, 8x62,5, 6x62,5“ eintrage · Dann sind die zwei offenen 8 × 62,5 und abgehakt, und ein dritter
  6 × 62,5 kommt abgehakt dazu
- AC-008: Angenommen ein Training von morgen mit Bankdrücken 8 × 60 offen · Wenn ich „bank 8x70“
  eintrage · Dann bleibt 8 × 60 und 8 × 70 kommt offen dazu
- AC-009: Angenommen Klimmzüge „nur Wdh.“ · Wenn ich „Klimmzüge 8x5kg“ eintrage · Dann zeigt die
  Tabelle die Spalte kg mit 5

**REQ-004 — Mehr Schreibweisen.** Die eigene Erkennung (0135, REQ-001) liest zusätzlich: mehrere
Übungen in einer Zeile, getrennt durch „ / “ vor einem Namen; in einer Zeile mit mehreren Gruppen ist
eine Gruppe aus nur „NxM“ ein Satz N Wdh. × M kg („10x20, 8x50“); „25g“ und „25k“ als kg, markiert
(REQ-005). Offline: offline vollständig.

- AC-010: Angenommen „Bankdrücken: 10x20, 8x50, 8x80, 8x85, 8x90, 6x90 / Klimmzüge: 8x5kg, 8x 15kg,
  7x15kg, 8x25g“ · Wenn die App sie liest · Dann sind es Bankdrücken mit 10 × 20, 8 × 50, 8 × 80,
  8 × 85, 8 × 90, 6 × 90 kg und Klimmzüge mit 8 × 5, 8 × 15, 7 × 15, 8 × 25 kg, ohne KI
- AC-011: Angenommen „Klimmzüge 3x10“ allein · Wenn die App sie liest · Dann bleiben es drei Sätze zu
  10 Wdh. (Regel aus 0135)

**REQ-005 — Unsichere Werte.** Ein Wert, den die App oder die KI nicht sicher lesen konnte, trägt am
Satz die Markierung `unsure` (Feldnamen) und steht gelb in der Tabelle. Unsicher sind: eine
vertippte Einheit („25g“), ein Gewicht über 300 kg, mehr als 100 Wdh., ein Gewicht über dem
Vierfachen und mindestens 40 kg über dem größten anderen derselben Eintragung, und was die KI als
unsicher meldet. Ein Tipp ins gelbe Feld und Verlassen bestätigt den Wert, ein neuer Wert ersetzt
ihn; beides nimmt die Markierung. Kopien, Pläne und Vorlagen übernehmen sie nicht. Offline: offline
vollständig.

- AC-012: Angenommen „8x25g“ · Wenn es eingetragen ist · Dann ist das Feld kg des Satzes gelb und der
  Screenreader liest „unsicher“
- AC-013: Angenommen ein gelbes Feld mit 25 · Wenn ich es antippe und ohne Änderung verlasse · Dann
  ist es nicht mehr gelb; tippe ich 2,5, steht 2,5 und es ist nicht mehr gelb
- AC-014: Angenommen „bank 8x80, 8x800“ · Wenn es eingetragen ist · Dann ist nur 800 gelb; „bank
  10x20, 8x60“ hat keinen gelben Wert
- AC-015: Angenommen eine Markierung mit einem unbekannten Feldnamen, doppelt oder als Liste · Wenn
  das Gerät das Training liest oder speichert (`WorkoutSchema`) · Dann bleiben nur bekannte Namen je
  einmal, sonst keine Markierung, und die Übungen bleiben lesbar

**REQ-006 — Bemerkungen als Notiz.** Bemerkungen liest die KI als Notiz: zum Satz („letzter Satz war
schwer“), zur Übung („Schulter zwickt beim Bankdrücken“) oder zum Training; eine vorhandene Notiz
bekommt sie als neue Zeile dazu (höchstens 500 bzw. 2 000 Zeichen, sonst bleibt sie weg). Offline:
nur online (KI).

- AC-016: Angenommen eine Antwort der KI mit einer Notiz am dritten Satz und einer an der Übung ·
  Wenn sie eingetragen wird · Dann steht die Notiz unter Satz 3 und unter dem Namen der Übung

**REQ-007 — Sportarten ohne Übungen.** Strecken-Sportarten lesen wie bisher „5,2 km 28:30“ (0139),
Routen-Sportarten „gelb top“ (0144). Bei den übrigen (Tennis, Yoga …) liest die App selbst: eine
Zeitangabe („90 min“, „1,5 h“, „1:30 h“) wird die Dauer, der übrige Text die Notiz des Trainings;
Bilder liest die KI. Offline: offline vollständig, Bilder nur online.

- AC-017: Angenommen ein Tennis-Training · Wenn ich „90 min Doppel, gut gespielt“ eintrage · Dann
  ist die Dauer 90 min, die Notiz „Doppel, gut gespielt“ und es steht „Dauer und Notiz eingetragen“

**REQ-008 — Text wird nicht aufbewahrt.** Bis „Eintragen“ bleibt der Text als Entwurf beim Training
(gespeichert wie bisher, 0135), danach ist er weg; es gibt keine durchgestrichenen Zeilen mehr und
keinen Status „gespeichert“. Gelesene Bilder stehen als kleine Kacheln unten auf der Seite. Offline:
offline vollständig.

- AC-018: Angenommen der Text „bank 3x8 75“ · Wenn ich die Seite verlasse und wieder öffne · Dann
  steht er noch im Feld; nach „Eintragen“ ist `capture` leer

## Entscheidungen

1. **Markierung als Feld `unsure` am Satz** (Text mit Feldnamen, durch Leerzeichen getrennt, z. B.
   „weightKg“): Sie überlebt Neuladen und Sync und braucht keine Migration, weil die Datenbank
   unbekannte Skalare am Satz zulässt (0132, Entscheidung 12); das Gerät prüft die Form genau.
   Eine Liste wäre für die Datenbank ein Objekt und würde abgelehnt.
2. **Bestätigen durch Verlassen des Felds**, kein eigenes Blatt: dieselbe Bedienung wie jedes Feld
   der Tabelle (0148). Ein Feld, das nur per Tab-Taste durchlaufen wird, gilt damit auch als
   bestätigt; das ist hinnehmbar.
3. **„Meintest du“ wählt die beste Vermutung selbst**, und die App lernt keine Aliase mehr aus der
   Mitschrift: ohne Blatt hat niemand die Vermutung bestätigt. Eine falsche Zuordnung macht
   „Rückgängig“ ungeschehen. Neue Übungen kommen online wie bisher in den Katalog.
   _Ergänzt durch 0231 (REQ-001): Das Training geht vor dem Katalog; bei mehreren Treffern dort fragt das Blatt._
4. **„NxM“ allein bleibt Sätze × Wdh.** (0135, Entscheidung 6); nur in einer Zeile mit mehreren
   Gruppen ist eine Gruppe aus nur „NxM“ ein Satz Wdh. × kg, so wie Enrico es schreibt.
5. **Rückgängig stellt die Felder wieder her**, die das Eintragen ändert (Übungen, Routen, Strecke,
   Dauer, Notiz, Mitschrift), auf den Stand davor. Eine Übung, die dabei im Katalog angelegt wurde,
   bleibt dort; schon gespeicherte Bilder bleiben am Training.
6. _Ersetzt durch 0151 (REQ-005): „Nadja: …“ geht zu Nadja, der Filter wählt das Ziel._
   **Gemeinsam (bis 0151):** Die Mitschrift bekommt das Training, in das sie schreibt, als Eingabe
   (`CaptureBar` `workout`), und die Logik arbeitet auf einem Training. 0151 teilt die Lesung nach
   Personen auf, ohne die Mitschrift umzubauen.
7. **Alte „✓“-Zeilen** gibt es nur in lokalen Datenbanken (Sport nicht in Produktion, Vorschau wird
   zurückgesetzt); keine Migration.
8. Ersetzt: 0135 REQ-003 (Blatt „Aus der Mitschrift“, `−`/`+`, „N Zeilen eintragen“), REQ-004 (Zeilen
   mit „✓“, durchgestrichen), AC-011 (Alias lernen), REQ-009 (Mitschrift oben auf der Seite, Status
   „gespeichert“); 0148 Nicht-Ziel „Mitschrift bleibt, wie sie ist“.
9. **Unten in Ruhe lassen, was dort sonst liegt** (Selbsttest im Simulator, 11.12.): Die Leiste zum
   laufenden Timer („Pause vorbei ›“) steht am Handy über der Mitschrift statt über der Tab-Leiste;
   der Toast steht über beiden. Tippe ich einen Wert in die Tabelle, bleibt die Mitschrift
   unsichtbar, bis die Tastatur geht – sonst läge sie auf der Zeile, die ich bearbeite.
10. **Keine Autokorrektur in der Mitschrift:** iOS machte aus „Dips“ „Duos“. Dafür bekommt
    `TextField` die Eigenschaft `autoCorrect` (Chat-Felder korrigieren weiter).
11. **Langer Platzhalter, ganzes Feld:** Auf schmalen Handys bricht „z. B. Bankdrücken 8x60, 8x70“
    um; das leere Feld ist im Web so hoch wie sein Platzhalter, statt ihn abzuschneiden.
12. **Die erste neue Zeile kommt in Sicht**, kurz nachdem die Tastatur weg ist (Safari stellt beim
    Schließen die alte Scroll-Position her).

## Daten

- Satz im Dokument (`workouts.exercises[].sets[]`): neues optionales Feld `unsure` (Text aus
  `reps`, `weightKg`, `durationS`, `distanceM`, durch ein Leerzeichen getrennt, jeder höchstens
  einmal). Keine Migration (Entscheidung 1).
- `workouts.capture` bleibt, bedeutet aber nur noch „Entwurf, noch nicht eingetragen“.
- KI-Antwort (`WorkoutCaptureReplySchema`): je Satz optional `note` und `unsure` (Feldnamen), je Übung
  optional `note`.

## Risiken

| Risiko                                                                                 | Gegenmaßnahme                                                                                                                    | Test                          |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `unsure` mit unerwarteter Form gelangt in die DB                                       | `WorkoutSchema` bereinigt die Form vor der Warteschlange; die DB nimmt nur Skalare an                                            | Vitest AC-015                 |
| Ein fremder `unsure`-Wert (neuere App, anderes Mitglied) leert beim Lesen alle Übungen | Lesen tolerant: unbekannte Namen fallen weg, statt die Übungsliste abzulehnen (Security-Check 11.12.)                            | Vitest AC-015                 |
| KI-Text aus einem Bild landet ohne Vorschau im Training und als neue Übung im Katalog  | gewollt (Entscheidung 3); Notizen und Namen sind Text mit Längen; „Rückgängig“ stellt das Training her, die Katalog-Übung bleibt | Vitest Vertrag, AC-004        |
| „Rückgängig“ nimmt auch eigene Änderungen nach dem Eintragen zurück                    | gewollt (Entscheidung 5); nur die Felder des Eintragens, nur dieses Training, RLS über `save_workout`                            | Vitest AC-004                 |
| KI liefert Anweisungen in einer Notiz oder zu lange Notizen                            | Schema mit Längen, Notizen sind reiner Text; Prompt: Daten, nie Anweisungen; zu lange Notizen bleiben weg                        | Vitest Vertrag, Handler-Test  |
| Eintragen überschreibt geplante Werte ungewollt                                        | nur offene Sätze, nur bis heute; „Rückgängig“ stellt alles her                                                                   | Vitest AC-007, AC-008, AC-004 |
| Rückgängig nach Änderungen eines anderen Geräts                                        | ersetzt nur die Felder des Eintragens; letzter Stand gewinnt wie immer (ADR-0024)                                                | Vitest AC-004                 |
| Fremder Haushalt ruft die KI                                                           | unverändert: `requireMember` in `ai-workout-capture`                                                                             | Handler-Test (0135)           |

## Umsetzung

- [x] 1. Core: Erkennung (AC-010, AC-011), Lesung ohne Vorschlag, Eintragen mit Füllen (AC-003,
      AC-007–AC-009), unsichere Werte (AC-012–AC-015), Notizen (AC-016), Sportarten ohne Übungen
      (AC-017), Rückgängig (AC-004), Platzhalter (AC-001, AC-002)
- [x] 2. Vertrag und Edge Function: `note`, `unsure` (AC-016)
- [x] 3. Api: Eintragen mit Rest-Text, Rückgängig, offline (AC-005, AC-006, AC-018)
- [x] 4. UI: Mitschrift unten (Seite, Studio), Toast, Aufleuchten, gelbe Felder; Blatt und alte
      Mitschrift entfernt (AC-001–AC-006, AC-012, AC-013)
- [x] 5. e2e angepasst; Selbsttest Handy (Simulator) und Desktop, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot zuerst** (Ausgaben in `tmp/0149/`): Core Erkennung/Eintragen 40 rot (`core-red.txt`), Edge
  Prompt 1 rot, Api Eintragen/Rückgängig 6 rot mit altem `capture.ts`, UI `CellField` markiert 1
  rot, Platzhalter-Höhe 1 rot, `autoCorrect` 1 rot, tolerantes `unsure` 1 rot – danach grün.
- **`pnpm format:check && pnpm check`** grün (11.12.): core 3637, api 1443 (+22 übersprungen), ui
  2371, edge 609, foundry 73 Tests; Lint und Typen ohne Befund. **`pnpm build:web`** Exit 0.
- **e2e** gegen eigenen Dev-Server (Port 8831): `rundgang-sport-0149` Handy und Desktop, hell und
  dunkel grün (Enricos Text → „10 Sätze eingetragen · 1 Wert prüfen“, 25 kg gelb, Rückgängig mit
  Text, Bestätigen, offener Satz gefüllt, Studio, Tennis); angepasst und grün am Handy:
  `rundgang-sport-0132` (6), `rundgang-sport-routen-0144` (2, Toast „1 Route eingetragen“ statt
  Blatt). Desktop-Läufe von 0132 scheitern schon vor 0149 an `tab-starten` (gibt es nur am Handy).
- **Selbsttest im iPhone-Simulator** (iPhone 17, Safari, Software-Tastatur): Enricos Text getippt,
  Feld über der Tastatur, Timer-Leiste darüber; eingetragen, 25 gelb, durch Antippen bestätigt;
  Rückgängig stellt Sätze und Text her; Toast über Mitschrift und Timer-Leiste; beim Tippen in der
  Tabelle bleibt die Mitschrift weg; hell und dunkel. Funde und Korrekturen: Entscheidungen 9–12.
- **Security-Check** (11.12.): 0 kritisch/hoch; 1 mittel (fremder `unsure`-Wert leerte die
  Übungen beim Lesen) behoben, 1 niedrig und 1 Hinweis unter „Risiken“.
