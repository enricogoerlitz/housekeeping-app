---
status: umgesetzt
datum: 2026-12-11
---

# 0148 — Sport: Trainingsseite als Trainingsbuch

**Quelle:** Enricos Review vom 11.12.2026 und der freigegebene Plan
`tmp/__REVEWS/__0004_sport/PLAN.md`, Abschnitte 1–5, 9–12, 14 und die Annahmen in 15. Baut auf
0111, 0130–0145. Gesammelt auf `feat/sport-2` (Skill `sammelzweig`). **Kritischer Pfad:** ja:
Migration (Status, Spalte `started_at`, Dokument-Prüfung, Umschreiben bestehender Zeilen), Sync und
Offline-Warteschlange (`save_workout`).

## Ziel

Sport ist ein Trainingsbuch: Enrico schreibt auf, was er gemacht hat, korrigiert und löscht es
jederzeit. Ein Training ist **eine** Seite in der App, ob heute, geplant oder vorbei. Sätze stehen
als Tabelle mit Feldern, die man direkt antippt; ✓ hakt ab, nichts läuft, nichts muss beendet
werden. Gelöst, wenn Enrico „Bankdrücken 10 × 20, 8 × 50“ ohne Blatt und ohne Halten erfasst, ein
Gewicht durch Tippen ändert, eine Übung über einen Dialog löscht und im Studio ein dunkles Vollbild
mit großen Zeilen hat, das den Bildschirm anlässt.

## Nicht-Ziele

- Die neue Mitschrift unten angeheftet mit Rückgängig und unsicheren Werten (0149). Die heutige
  Mitschrift bleibt auf der neuen Seite, wie sie ist. _Ersetzt durch 0149: die Mitschrift steht
  unten angeheftet._
- Das neue Start-Blatt, Kalender-Tipp, „Nächstes Mal planen“ und nicht gemachte Pläne (0150).
- Das gemeinsame Training mit Filter, „Mitmachen“ und „Nadja dazunehmen“ (0151); hier nur so, dass
  es sinnvoll angezeigt wird.
- Automatisches Steigern oder Vorschläge für das nächste Mal; gesteigert wird von Hand.

## Anforderungen

### Datenmodell

**REQ-001 — Kein laufendes Training.** Ein Training ist nur noch `planned` oder `done`; Startzeit,
Soll-Felder und Pausenzeit entfallen, ein geplanter Satz ist ein Satz mit Werten ohne `doneAt`.
Offline: offline vollständig (Dokument über die Warteschlange, ADR-0024).

- AC-001: Angenommen ein Training ohne abgehakten Satz · Wenn ich einen Satz abhake · Dann ist es
  „done“; nehme ich den Haken zurück, ist es wieder „planned“
- AC-002: Angenommen Laufen ohne Übungen · Wenn ich eine Dauer oder eine Strecke eintrage · Dann
  ist es „done“; leere ich beides, ist es „planned“
- AC-003: Angenommen ein gespeicherter Warteschlangen-Eintrag mit `status: 'running'` und
  `startedAt` · Wenn das Gerät ihn liest · Dann ist er „planned“ ohne Startzeit; ein unbekannter
  Status wie „paused“ wird abgelehnt
- AC-004: Angenommen ein Training mit Dauer · Wenn die Dauer 0 oder über 24 h ist · Dann lehnen
  Gerät und Datenbank es ab; ohne Dauer ist jeder Status gültig

**REQ-002 — Notiz an Satz und Übung.** Jeder Satz und jede Übung kann eine Notiz tragen (1–500
Zeichen, Zeilenumbrüche erlaubt, keine Steuerzeichen). Offline: offline vollständig.

- AC-005: Angenommen ein Satz · Wenn ich „Schulter zwickt“ als Notiz speichere · Dann steht sie im
  Dokument am Satz und die Datenbank nimmt es an; leer gespeichert entfernt sie
- AC-006: Angenommen eine Notiz mit 501 Zeichen oder einem Steuerzeichen · Wenn gespeichert wird ·
  Dann lehnen Gerät (`WorkoutSchema`) und Datenbank (`save_workout`) sie ab

**REQ-003 — Bestehende Zeilen umziehen.** Die Migration macht laufende Trainings zu „done“ (mit
einem abgehakten Satz) oder „planned“, schreibt Soll-Werte in leere Ist-Werte, entfernt Soll und
Pausenzeit aus Trainings und Vorlagen und löscht die Spalte `started_at`. Offline: —

- AC-007: Angenommen ein laufendes Training mit einem abgehakten Satz und eines ohne · Wenn die
  Migration läuft · Dann ist das erste „done“, das zweite „planned“, beide ohne Startzeit
- AC-008: Angenommen ein Satz mit `targetReps: 8` und ohne `reps` · Wenn die Migration läuft ·
  Dann hat er `reps: 8` und kein `targetReps`; ein Satz mit `reps: 6` behält 6

### Die Trainingsseite

**REQ-004 — Eine Seite für jedes Training.** `/sport/trainings/<id>` zeigt heutige, geplante und
vergangene Trainings in der normalen App mit Kopf: Name (antippen: umbenennen), Tag, Sportart,
Dauer und Notiz (antippbar), ⛶ „Im Studio“, ⋯ mit Als Vorlage speichern, Für Nadja kopieren,
Zirkel-Timer, Training löschen (mit Dialog). `/sport/training?id=` leitet dorthin. Offline:
offline vollständig; „Als Vorlage speichern“ nur online (Vorlagen sind online, Spec 0142).

- AC-009: Angenommen ein Training von heute · Wenn ich „/sport/training?id=<id>“ öffne · Dann
  lande ich auf „/sport/trainings/<id>“
- AC-010: Angenommen die Trainingsseite · Wenn ich ⋯ › „Training löschen“ wähle · Dann fragt ein
  Dialog; „Löschen“ löscht und bietet „Rückgängig“, „Abbrechen“ lässt es stehen
- AC-011: Angenommen die Trainingsseite · Wenn ich auf „Dauer –“ tippe und 45 eintrage · Dann
  steht „Dauer 45 min“ im Kopf; eine leere Eingabe entfernt die Dauer, 0 oder über 1440 wird
  nicht gespeichert

**REQ-005 — Satz-Tabelle.** Je Übung eine Tabelle Satz · Letztes Mal · Werte · ✓ mit Spalten nach
Erfassungsart (Wdh. + kg; nur Wdh., mit „Zusatzgewicht“ auch kg; Zeit mm:ss mit ▶; Strecke + Zeit;
Versuche). Felder speichern beim Verlassen (und haken ab, REQ-013); ✓ hakt ab oder zurück und
startet nichts; „+ Satz“ übernimmt die Werte davor offen und setzt den Cursor in das erste Feld.
Offline: offline vollständig.

> Ersetzt durch 0159 (REQ-001–REQ-003): keine Tabelle mehr, die Sätze sind Zellen in einer Reihe; Werte trägt die Maske „Satz N“ ein (AC-012, AC-013).

- AC-012: Angenommen „Bankdrücken“ mit Satz 1 „10 × 20“ · Wenn ich „+ Satz“ tippe · Dann gibt es
  Satz 2 „10 × 20“ offen; ohne Satz davor übernimmt er Satz 1 von „Letztes Mal“, sonst leer
- AC-013: Angenommen Satz 2 mit 50 kg · Wenn ich 55 eintippe und das Feld verlasse · Dann steht
  55 kg im Dokument; „abc“ oder 1001 wird verworfen und der alte Wert steht wieder da
- AC-014: Angenommen ein offener Satz · Wenn ich ✓ tippe · Dann ist er abgehakt, und es startet
  kein Timer und keine Pause
- AC-015: Angenommen ein früheres Training mit „Bankdrücken 10 × 20, 8 × 50“ · Wenn ich heute
  Bankdrücken habe · Dann zeigt „Letztes Mal“ in Zeile 1 „10 × 20“ und in Zeile 2 „8 × 50“;
  übertrifft ein abgehakter Satz den bisherigen Bestwert, trägt er einen Stern
- AC-016: Angenommen eine Übung „Zeit“ mit offenem Satz 1:00 · Wenn ich ▶ tippe · Dann zählt der
  Satz mit Ton herunter und ist am Ende abgehakt

**REQ-006 — ⋯ am Satz und an der Übung, Steigern.** Satz: Notiz, Satz löschen (ohne Dialog, mit
„Rückgängig“). Übung: Notiz, Alle Sätze abhaken, Zusatzgewicht (nur „Wdh.“), nach oben/unten,
Übung löschen (mit Dialog). Im Kopf der Übung erhöht „+2,5 kg“ bzw. „+1 Wdh.“ alle offenen Sätze um
den Schritt der Übung (Spec 0140, „Steigern um“). Offline: offline vollständig.

> Ersetzt durch 0157 (REQ-001: kein Knopf „+2,5 kg“ / „+1 Wdh.“ mehr (AC-019 und Entscheidung 5 entfallen).)

> Ersetzt durch 0159 (REQ-003): kein ⋯ am Satz; Notiz und „Satz löschen“ stehen in der Maske „Satz N“ (AC-017 dort).

- AC-017: Angenommen drei Sätze · Wenn ich ⋯ › „Satz löschen“ an Satz 2 wähle · Dann ist er weg;
  „Rückgängig“ setzt ihn an seine Stelle zurück
- AC-018: Angenommen eine Übung · Wenn ich ⋯ › „Übung löschen“ wähle · Dann fragt ein Dialog;
  erst „Löschen“ entfernt sie
- AC-019: Angenommen zwei offene Sätze mit 50 und 55 kg und ein abgehakter mit 40 kg · Wenn ich
  „+2,5 kg“ tippe · Dann haben die offenen 52,5 und 57,5 kg, der abgehakte bleibt 40 kg; ein Satz
  ohne Gewicht bleibt leer, über 1000 kg wird nicht erhöht
- AC-020: Angenommen drei offene Sätze · Wenn ich ⋯ › „Alle Sätze abhaken“ wähle · Dann sind alle
  drei abgehakt; „nach oben“ an der ersten Übung ist nicht wählbar
- AC-021: Angenommen „Klimmzüge“ (nur Wdh.) · Wenn ich ⋯ › „Zusatzgewicht“ wähle · Dann zeigt die
  Tabelle eine Spalte kg; nochmal ausgewählt verschwindet sie, solange kein Satz ein Gewicht hat

**REQ-007 — Ohne Übungen und mit Routen.** Sportarten ohne Übungen zeigen Dauer, Strecke, Notiz
und die Strecke als Ansicht, keine Tabelle. Bouldern und Klettern behalten ihre Routenliste; ein
Tipp ändert, es gibt kein Halten. Offline: offline vollständig.

- AC-022: Angenommen ein Lauf · Wenn ich die Seite öffne · Dann sehe ich Dauer, Strecke und Notiz
  und keine Tabelle und kein „Übung hinzufügen“

**REQ-008 — Im Studio.** ⛶ zeigt dieselbe Seite dunkel als Vollbild ohne Navigation, mit größeren
Zeilen, der Bildschirm bleibt an, „Schließen“ führt zurück; es läuft keine Uhr. Offline: offline
vollständig.

- AC-023: Angenommen die Trainingsseite · Wenn ich ⛶ tippe · Dann ist sie dunkel und ohne Leiste,
  `useWakeLock` ist an; „Schließen“ zeigt wieder die normale Seite

**REQ-009 — Übung hinzufügen.** Das Blatt zeigt sofort alle Übungen: „Zuletzt“ oben, dann A–Z, mit
Körperteil-Chips als Filter; die Suche filtert; mehrere ankreuzen, „N hinzufügen“ im Kopf; fehlt
eine, legt „„xyz“ anlegen“ sie an. Offline: offline vollständig für das Training; eine neue Übung
im Katalog nur online (Spec 0130).

- AC-024: Angenommen der Katalog mit 20 Übungen · Wenn ich das Blatt öffne · Dann sehe ich alle
  ohne zu tippen, die zuletzt gemachten oben
- AC-025: Angenommen ich kreuze „Bankdrücken“ und „Klimmzüge“ an · Wenn ich „2 hinzufügen“ tippe ·
  Dann stehen beide in dieser Reihenfolge am Ende des Trainings; ohne Auswahl ist der Knopf aus
- AC-026: Angenommen die Suche „xyz“ ohne Treffer · Wenn ich „„xyz“ anlegen“ tippe · Dann ist
  „xyz“ angekreuzt

**REQ-013 — Eintippen = gemacht.** Ein Wert, den ich in die Tabelle tippe oder den die Mitschrift
einträgt, hakt den Satz sofort ab. Nur Werte, die aus einem Plan, einer Kopie, einer Vorlage oder
„+ Satz“ übernommen sind, bleiben offen, bis ✓ getippt oder ein Wert geändert wird. In einem
Training nach heute hakt nichts ab (es ist ein Plan), dort gibt es kein ✓. Fortschritt und
Bestwerte zählen abgehakte Sätze wie bisher. Eine Regel in core: `ticksOnEntry`,
`enterSetValue`. Quelle: Enrico, 11.12.2026 (Befund S-02; ersetzt Plan-Annahme 2 „Sätze aus der
Tabelle offen“). Offline: offline vollständig.

> Ersetzt durch 0154 (REQ-004) für die Erfassungsart „Zeit“: eine getippte Zeit hakt nicht ab, sie
> ist die Vorgabe für ▶. Und 0154 (REQ-008): unsichere Werte von „Letztes Mal“ übernimmt „+ Satz“
> nicht.

- AC-031: Angenommen ein offener Satz 8 × 50 von heute · Wenn ich 55 eintippe · Dann ist er
  8 × 55 und abgehakt; ein geleertes Feld hakt nicht ab
- AC-032: Angenommen ein geplanter Satz 8 × 50 · Wenn ich das Feld ohne Änderung verlasse · Dann
  bleibt er offen; ein schon abgehakter Satz behält beim Ändern seine Zeit
- AC-033: Angenommen ein Training von morgen · Wenn ich einen Wert tippe oder die Mitschrift
  einträgt · Dann bleibt der Satz offen, und die Tabelle zeigt kein ✓

### Was wegfällt, was bleibt

**REQ-010 — Weg mit Uhr, Pausen und Fertig.** Laufende Uhr, Trainingsleiste in der Navigation,
automatische Pausen und Pausen-Chips (auch der anderen Person), Kacheln mit Tippen/Halten, das
Blatt „Satz bearbeiten“, die Seite „Fertig“ mit Vergleich und „Einplanen“, der Hinweis „Training
vergessen?“ und die Soll-Anzeige entfallen. Zirkel-Timer und sein Ton bleiben. Offline: —

- AC-027: Angenommen ein Training · Wenn ich einen Satz abhake · Dann erscheint keine Leiste
  „Training läuft“ und kein Pausen-Chip

**REQ-011 — Alles andere startet weiter.** „Training starten“ legt das Training für heute an und
öffnet die neue Seite; Vorlagen und „Wie letztes Mal“ übernehmen Werte statt Soll; die Mitschrift
trägt abgehakte Sätze ein; ein gemeinsames Training zeigt je Übung eine Tabelle pro Person.
Offline: offline vollständig; Vorlagen speichern nur online.

- AC-028: Angenommen eine Vorlage „Push“ mit „Bankdrücken 3 × 8 · 60 kg“ · Wenn ich damit starte ·
  Dann hat das Training drei offene Sätze 8 × 60 und ist „planned“
- AC-029: Angenommen ein gemeinsames Training von Enrico und Nadja · Wenn ich es öffne · Dann
  steht unter „Bankdrücken“ eine Tabelle „Enrico“ und eine „Nadja“, ohne Pausen

**REQ-012 — Zod ohne Codeerzeugung.** Beim Start beider Apps (Zuhause und Sport) gilt
`z.config({ jitless: true })`, bevor das erste Schema entsteht, damit die Content Security Policy
keinen `eval`-Fehler meldet. Ursache des Fehlers: Zod prüft beim **Anlegen** eines Objekt-Schemas,
ob es Code erzeugen darf (`new Function`); die Einstellung stand in `packages/api` und lief erst,
nachdem `@housekeeping/core` seine Schemas schon angelegt hatte. Sie ist jetzt der erste Import von
`@housekeeping/core`, und `packages/api` lädt core zuerst. Offline: —

- AC-030: Angenommen die App startet im Browser · Wenn Zod das erste Schema prüft · Dann steht
  kein CSP-Fehler zu `eval` in der Konsole (Vitest: erster Import von core ist `./zod-config`,
  `z.config().jitless` ist an)

## Entscheidungen

1. **Wann gilt ein Training als gemacht?** Sobald ein Satz abgehakt ist, eine Route einen Versuch
   oder ein Top hat oder – ohne Übungen – eine Dauer oder Strecke eingetragen ist. `status` bleibt
   als Spalte (Listen, Kalender, Abfragen), das Gerät setzt ihn bei jeder Änderung aus dem Inhalt
   (`settleStatus` in core). Grund: nichts muss beendet werden (Plan 1, 12).
2. **Der Tag eines Trainings** _(„Tag“ im Blatt „Bearbeiten“: ersetzt durch 0158, Entscheidung 11.)_ darf jetzt bei jedem Status bis ein Jahr voraus liegen (bisher nur
   „geplant“): der Status folgt dem Inhalt, ein Haken an einem geplanten Training von morgen darf
   nicht abgelehnt werden. Ersetzt Spec 0140, Entscheidung 2 (Grenze nur für „geplant“).
3. **Dauer** ist bei jedem Status optional (1–1440 min). Ersetzt Spec 0132, AC-038 (Dauer bei
   „Fertig“ Pflicht).
4. **Sport ist nicht produktiv** (nicht auf `main`): `started_at` wird gelöscht und der
   Status-Wert „running“ entfällt ohne Übergang (Regel „expand → contract“ greift nur für
   veröffentlichte Versionen). Cache-Version steigt.
5. **„+2,5 kg“** nimmt den Schritt der Übung aus Spec 0140 (eigener Schritt im Katalog, sonst der
   Standard: 2,5 kg, Kurzhantel 1 kg, Beine 5 kg; Wdh. 1; Zeit 5 s). Bei Strecke und Versuchen gibt
   es keinen Knopf.
6. **Zusatzgewicht** ist das Feld `addedWeight: true` an der Übung (nur Erfassungsart „Wdh.“).
7. **Satz-Notiz** öffnet ein kleines Blatt mit einem Textfeld; die Notiz steht unter der Zeile.
   Gleiches für die Übung (unter dem Kopf) und das Training (im Kopf).
8. **▶ in Zeit-Sätzen** nimmt den Satz-Countdown aus Spec 0144 (5 s Vorlauf, Ton) und hakt am Ende
   ab; danach beginnt keine Pause mehr (ersetzt Spec 0144, AC-033 „dann die Pause“).
9. **Eintippen = gemacht** (REQ-013) ersetzt Plan-Annahme 2: Sätze aus der Tabelle bleiben nicht
   offen, sobald ein Wert getippt wird. „Alle Sätze abhaken“ und ✓ gibt es nur bis heute.
10. **Gemeinsam (bis 0151):** je Übung eine Tabelle pro Person mit Name; Felder und ✓ ändern das
    Training der jeweiligen Person. „Gemeinsam trainieren“ (0143) bleibt im ⋯ nicht; die Aktionen
    von 0143 („Für Nadja kopieren“) bleiben im ⋯.
11. **Pausen-Timer** der Timer-Seite (Spec 0131) bleibt als Timer von Hand; er wird nur nicht mehr
    nach Sätzen gestartet und nicht mehr je Übung gemerkt.
12. **Im Studio ist eine eigene Route** `/sport/studio?id=<id>` (Vollbild ohne Leiste wie der
    Zirkel-Timer), nicht ein Zustand der Seite: „Schließen“ ist dann einfach „zurück“, und ein
    Neuladen bleibt im Studio.
13. **„Für Nadja kopieren“** legt die Kopie direkt für die andere Person an (`copyTraining` mit
    `memberId`; nur Mitglieder des Haushalts, nicht man selbst, „Starten“ nur für sich). Das
    Kopier-Blatt hat einen Knopf „Kopieren“; „gemeinsam“ gibt es nur für die eigene Kopie am selben
    Tag.
14. _Ersetzt durch 0151 (Entscheidung 5): „Übung hinzufügen“ in „Alle“ gilt nur für mich, die
    anderen tippen „Mitmachen“._ **Übung hinzufügen im gemeinsamen Training** fügt jede Übung je Person nur einmal ein
    (`addExercisesOnce`): eine mitgeplante Kopie übernimmt die Übung schon über „Plan folgt“ (Spec
    0143), sonst stünde sie doppelt da.
15. **Spalte „Zuletzt“** heißt in der Tabelle kurz „Zuletzt“, der Screenreader liest „Letztes Mal …“.
16. **Training löschen** gibt es nur noch an einer Stelle: ⋯ auf der Trainingsseite, mit Dialog
    (Befunde S-06/S-13); das Bearbeiten-Blatt hat keinen Löschen-Knopf mehr.
17. **Kopf-Chips** Name, Tag und Sportart öffnen das bekannte Blatt „Training bearbeiten“; Dauer und
    Notiz haben eigene kleine Blätter.
18. Ersetzt: Spec 0132 (Trainingsmodus, Fertig, vergessen, Pausen, Kacheln), 0140 (Soll-Ist,
    Fortschreibung, Einplanen unter Fertig), 0143 REQ-007/REQ-008 (Pausen der anderen Person),
    0144 AC-033 (Pause nach dem Countdown), 0145 (Kopf eines laufenden Trainings).

## Daten

- `workouts`: `status in ('planned','done')`; Spalte `started_at` gelöscht; `duration_s` bei jedem
  Status optional; Datum bis UTC-Tag + 366 bei jedem Status. Satz-Schlüssel: `id, reps, weightKg,
durationS, distanceM, attempts, doneAt, note`; Übung: `id, exerciseId, name, logType,
addedWeight, note, sets`. `target*` und `restS` entfallen (unbekannte Skalare bleiben erlaubt,
  wie bisher).
- `workout_templates.exercises`: dieselbe Form, Werte statt Soll.
- `save_workout` und `guard_workout` ohne `started_at`; sonst unverändert (letzter Stand gewinnt,
  Löschen gewinnt außer „Rückgängig“, ADR-0024).
- Keine neuen personenbezogenen Felder außer der freien Notiz, die wie die Trainings-Notiz zum
  Haushalt gehört.
- Entfällt: `started_at`, Soll-Felder, `restS`, Einstellung `timerRests` (Pausen der anderen).

## Risiken

| Risiko                                                                                                       | Gegenmaßnahme                                                                                              | Test                                    |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Migration macht eine Zeile ungültig, Constraint bricht                                                       | erst Daten umschreiben, dann Prüfung ersetzen; im selben Schritt                                           | pgTAP `workouts_trainingsbuch.test.sql` |
| Fremder Haushalt schreibt eine Notiz in ein Training                                                         | `save_workout` prüft Mitgliedschaft wie bisher, RLS unverändert                                            | pgTAP: fremder Haushalt, abgemeldet     |
| Ungültige Notiz (zu lang, Steuerzeichen) gelangt in die DB                                                   | gleiche Regel in `WorkoutSchema` und `workout_exercises_valid`                                             | Vitest AC-006, pgTAP                    |
| Ältere Warteschlangen-Einträge mit `running`/`startedAt`                                                     | Gerät liest alten Eintrag: `status` running → aus Inhalt, Startzeit fällt weg (`WorkoutSchema` preprocess) | Vitest `offline queue … running`        |
| Status auf zwei Geräten unterschiedlich                                                                      | Status folgt dem Inhalt; letzter Stand gewinnt (ADR-0024)                                                  | Vitest AC-001                           |
| Altzeile mit `note`/`addedWeight` in anderer Form lässt die neue Prüfung scheitern (Security-Check, Hinweis) | Sport ist nicht produktiv; vor dem Release in der Vorschau-DB zählen, ob Zeilen den Constraint verletzen   | Migration lief lokal durch              |
| Zod erzeugt doch Code, wenn ein Schema vor `zod-config` entsteht (Security-Check, Hinweis)                   | `z.config` ist der erste Import von core, api lädt core zuerst; die CSP blockiert `new Function` ohnehin   | Vitest AC-030                           |

## Umsetzung

- [x] 1. Core: Schema, `settleStatus`, Notizen, Tabelle-Logik (Steigern, + Satz, Löschen mit
      Rückgängig, alle abhaken, verschieben, Zusatzgewicht), Vorlagen/Plan/Gemeinsam auf Werte
      (AC-001–AC-006, AC-012, AC-015, AC-017–AC-021, AC-028)
- [x] 2. Migration + pgTAP (AC-003–AC-008), Typen, Mapping, Cache-Version
- [x] 3. Trainingsseite mit Kopf, ⋯, Dauer, Notiz, Löschen-Dialog, Umleitung (AC-009–AC-011)
- [x] 4. Satz-Tabelle mit ✓, Feldern, „+ Satz“, Letztes Mal, Stern, ▶, ⋯ (AC-012–AC-021),
      Eintippen = gemacht (AC-031–AC-033)
- [x] 5. Ohne Übungen, Routen, Im Studio (AC-022, AC-023)
- [x] 6. Übung hinzufügen mit Mehrfachauswahl (AC-024–AC-026)
- [x] 7. Entfernen: Uhr, Leiste, Pausen, Fertig, vergessen, Satz-Blatt, Soll (AC-027)
- [x] 8. Starten, Vorlagen, Mitschrift, gemeinsam weiter lauffähig (AC-028, AC-029); Zod (AC-030)
- [x] 9. e2e `rundgang-sport-0148.spec.ts`; alte e2e angepasst oder gelöscht
- [x] 10. Selbsttest Handy (Simulator) und Desktop, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün,
      `pnpm exec supabase test db` grün

## Nachweis

Stand 11.12.2026, Branch `feat/0148-trainingsbuch` (Belege in `tmp/0148/`, nicht eingecheckt).

- **Rot vor Grün:** core `trainingsbuch.test.ts` 20 rot (`isWorkoutDone is not a function`),
  dann Eintippen = gemacht 5 rot (`enterSetValue …`), Gemeinsam hinzufügen 1 rot
  (`addExercisesOnce …`); `zod-config.test.ts` 1 rot (erster Import nicht `./zod-config`); pgTAP
  `workouts_trainingsbuch.test.sql` 18/19 rot (`started_at` noch da); api „Für Nadja kopieren“ rot
  (`Das ist schon dein Training.`); ui `cell-field.test.tsx` rot (`autoComplete` „on“).
- **Grün:** `pnpm format:check` und `pnpm check` grün (core 96,8 %, api 93,3 %, ui 96,0 % Zeilen);
  `pnpm build:web` Exit 0; `pnpm exec supabase test db`: 92 Dateien, 4 082 Tests, PASS.
- **e2e** gegen den eigenen Dev-Server (Port 8821, ohne DB-Reset): `rundgang-sport-0148` 2/2 und
  alle angepassten Sport-Rundgänge grün (0111, 0132, 0136, 0140, 0143, matte-/routen-0144,
  ansicht-0145, timer-0131, vorlagen-0142, dazu 0137, 0138, 0133, 0141 Sport-Teil): 44 grün. Rot nur
  die Tests, die die Zuhause-App auf Port 8790/8791 brauchen (0110, 0136 „in Zuhause“, 0141 „Zuhause’s
  bell“, dahinter 4 nicht gelaufen); sie brauchen die Zuhause-App, hier lief nur der Sport-Server.
- **Selbsttest:** Desktop und Handy-Viewport (Playwright) hell und dunkel, „Im Studio“ auf beiden;
  iPhone Air im Simulator hell und dunkel: Feld antippen öffnet die Zifferntastatur ohne
  Autofill-Leiste, „55“ eingetippt hakt Satz 3 ab, „+2,5 kg“ verschwindet ohne offene Sätze, ⛶ zeigt
  das dunkle Studio, „Schließen“ führt zurück, ⋯ › „Training löschen“ fragt und bietet „Rückgängig“.
