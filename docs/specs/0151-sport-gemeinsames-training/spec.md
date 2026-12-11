---
status: umgesetzt
datum: 2026-12-11
---

# 0151 — Sport: Gemeinsames Training

**Quelle:** Enrico, 11.12.2026: „beim gemeinsamen Trainieren heißt es ja auch, dass jeder auch eine
eigene Übung machen kann. Also sie kann eine Übung mitmachen, dann kann sie einfach da reinjoinen.
Sie kann eine andere Übung anfangen und ich könnte da reinjoinen. Und wir bearbeiten beide unsere
eigenen Einträge. Aber ich könnte auch ihren bearbeiten, wenn ich möchte. Und das ist halt dann
halt auch live verknüpft … wie bei der Einkaufsliste … ein gemeinsames Training, das sich jeder
auch für sich anschauen kann.“ Freigegebener Plan `tmp/__REVEWS/__0004_sport/PLAN.md`, Abschnitte
2, 6 („Gemeinsam“), 7 und 13. Baut auf 0143 (Gruppe `groupId`), 0148 (Trainingsseite, Satz-Tabelle)
und 0149 (Mitschrift unten). Gesammelt auf `feat/sport-2`. **Kritischer Pfad:** ja: Sync und
Offline-Warteschlange (Schreiben in das Training eines anderen Mitglieds, neue Trainings für andere
aus der Mitschrift).

## Ziel

Enrico und Nadja trainieren zusammen und sehen auf beiden Handys **dieselbe** Seite: je Übung eine
Tabelle pro Person. Jeder macht eigene Übungen, der andere tippt „Mitmachen“ und hat die Übung mit
**seinen** Werten vom letzten Mal. Jeder pflegt seine Sätze, darf aber auch die des anderen ändern;
alles kommt live auf dem anderen Gerät an. Mit dem Filter „Enrico“ oder „Nadja“ sieht jeder sein
Training für sich. Gelöst, wenn das zu zweit auf zwei Geräten klappt und Fortschritt, Bestwerte und
„Letztes Mal“ für jeden getrennt bleiben.

## Nicht-Ziele

- Zusammenführen, wenn zwei Geräte **dasselbe** Training im selben Moment ändern: der letzte Stand
  gewinnt (ADR-0024), wie bisher.
- Das Start-Blatt mit „Für: Ich · Nadja · Gemeinsam“, Kalender, Heute und die Trainingsliste (0150).
  0151 liefert dafür nur die Funktion zum Dazunehmen (Entscheidung 11).
- Die Ansicht „Alle“ für Sportarten ohne Übungen (Laufen, Bouldern): dort hat jeder seine eigene
  Seite mit eigener Strecke oder Routenliste.
- Eine Gruppe wieder auflösen („allein weiter“); wer nicht mehr mitmacht, löscht sein Training.
- Eine Person nur aus dem Satzinhalt erkennen („Nadja hat 8x30 gemacht“): zugeordnet wird über
  „Nadja:“ am Zeilenanfang (Entscheidung 7).

## Anforderungen

### Zusammen trainieren

**REQ-001 — Gemeinsam beginnen und dazunehmen.** Im ⋯ der Trainingsseite steht je Mitglied, das
noch nicht dabei ist, „Nadja dazunehmen“ (an meinem Training) bzw. „Mitmachen“ (an ihrem Training,
für mich). Wer dazukommt, bekommt ein Training am selben Tag, mit derselben Sportart, demselben Namen
und Termin, in derselben Gruppe, mit denselben Übungen, je Übung vorausgefüllt mit **seinen**
Werten vom letzten Mal als offene Sätze; eine Übung, die er nie gemacht hat, hat so viele leere
Sätze wie beim anderen. Hat er an dem Tag schon ein Training derselben Sportart, werden die beiden
nur verbunden. Angeboten ab heute bei jedem Status, nicht an vergangenen Tagen und nicht an einem
Training Ehemaliger. Offline: offline vollständig.

- AC-001: Angenommen mein „Push“ von heute mit Bankdrücken und Nadjas letztes Bankdrücken 10 × 30,
  10 × 35 · Wenn ich ⋯ › „Nadja dazunehmen“ wähle · Dann hat Nadja „Push“ von heute in meiner Gruppe
  mit Bankdrücken 10 × 30, 10 × 35 als offene Sätze
- AC-002: Angenommen Nadja hat Latzug nie gemacht, ich habe 3 Sätze · Wenn ich sie dazunehme · Dann
  hat sie Latzug mit 3 leeren offenen Sätzen
  _Ersetzt durch 0155 (AC-014): so viele leere Sätze, wie der andere abgehakt hat; ohne Haken alle._
- AC-003: Angenommen Nadja hat heute schon ein Krafttraining · Wenn ich sie dazunehme · Dann sind
  beide verbunden und keins ist neu; hat sie heute nur einen Lauf, bekommt sie ein neues Training
- AC-004: Angenommen mein Training von heute mit abgehakten Sätzen · Dann steht im ⋯ „Nadja
  dazunehmen“; an einem Training von gestern, an einem mit Nadja oder an dem eines Ehemaligen nicht
- AC-005: Angenommen eine Person außerhalb des Haushalts oder das Training eines Ehemaligen · Wenn
  dazugenommen wird · Dann lehnt die App ab und nichts steht in der Warteschlange

**REQ-002 — Ansicht „Alle“ mit Filter.** Ein gemeinsames Training mit Übungen zeigt über den Übungen
den Filter „Alle · Enrico · Nadja“ (Farbpunkt je Person, ich zuerst, „Alle“ vorgewählt). „Alle“
zeigt je Übung eine Karte mit einer Tabelle pro Person (Farbpunkt, Name, „+2,5 kg“, ⋯ mit Notiz,
Alle Sätze abhaken, Zusatzgewicht, Übung löschen für diese Person) und „Letztes Mal“ dieser Person.
Eine Person zeigt nur ihr Training wie ein Einzeltraining (mit nach oben/unten). „Übung hinzufügen“
legt in „Alle“ die Übung für mich an, sonst für die gewählte Person. Offline: offline vollständig.

> Ersetzt durch 0157 (REQ-001: die Karte hat kein „+2,5 kg“ mehr.)

- AC-006: Angenommen ein gemeinsames Training von Enrico und Nadja mit Bankdrücken bei beiden · Wenn
  ich es öffne · Dann steht „Alle“ gewählt und unter Bankdrücken eine Tabelle „Enrico“ und eine
  „Nadja“ mit Farbpunkt
- AC-007: Angenommen dasselbe Training · Wenn ich „Nadja“ wähle · Dann sehe ich nur Nadjas Übungen
  als Karten mit ⋯ „Nach oben“, und „Übung hinzufügen“ legt die Übung bei Nadja an
- AC-008: Angenommen ein Training ohne Partner · Dann gibt es keinen Filter
- AC-009: Angenommen „Alle“ · Wenn ich „Übung hinzufügen“ › „Kniebeuge“ wähle · Dann steht
  Kniebeuge nur in meinem Training, bei Nadja steht „Mitmachen“
- AC-010: Angenommen Nadjas letztes Bankdrücken 10 × 30 · Dann zeigt ihre Tabelle „Zuletzt 10 × 30“
  und meine meine Werte; Fortschritt und Bestwerte zählen jeden Satz bei seiner Person
- AC-011: Angenommen ⋯ › „Übung löschen“ an Nadjas Tabelle · Wenn ich im Dialog „Löschen“ tippe ·
  Dann ist die Übung nur bei Nadja weg

**REQ-003 — Mitmachen.** In „Alle“ steht bei einer Übung, die eine Person der Gruppe nicht hat, in
ihrer Zeile „Mitmachen“. Ein Tipp legt die Übung bei dieser Person am Ende ihres Trainings an, mit
**ihren** Werten vom letzten Mal als offene Sätze, leer (so viele Sätze wie beim anderen), wenn sie
die Übung nie gemacht hat. Offline: offline vollständig.

- AC-012: Angenommen Nadja hat Beinpresse, ich nicht, mein letztes Mal 10 × 80, 8 × 90 · Wenn ich
  „Mitmachen“ tippe · Dann habe ich Beinpresse mit 10 × 80, 8 × 90 offen
- AC-013: Angenommen ich habe Beinpresse nie gemacht, Nadja hat 3 Sätze · Wenn ich „Mitmachen“
  tippe · Dann habe ich Beinpresse mit 3 leeren Sätzen
  _Ersetzt durch 0155 (AC-014): so viele leere Sätze, wie der andere abgehakt hat; ohne Haken alle._
- AC-014: Angenommen ich habe die Übung schon (ein zweites Gerät war schneller) · Wenn „Mitmachen“
  ankommt · Dann steht sie nur einmal da

**REQ-004 — Einträge des anderen ändern, live.** Jede Tabelle ändert das Training ihrer Person,
auch auf dem Gerät des anderen; Änderungen kommen live an (Realtime-Signal, dann Abgleich, wie bei
der Einkaufsliste). Ändern zwei Geräte gleichzeitig das Training derselben Person, gewinnt der
letzte Stand. Offline: offline vollständig (Warteschlange je Dokument).

- AC-015: Angenommen ein gemeinsames Training auf Enricos und Nadjas Gerät · Wenn Enrico in Nadjas
  Tabelle 32,5 kg einträgt · Dann steht es auf Nadjas Gerät ohne Neuladen, ihr Satz ist abgehakt,
  ihre Seite zeigt „Zuletzt geändert von Enrico“
- AC-016: Angenommen Nadja hakt auf ihrem Gerät ab und Enrico trägt im selben Moment einen eigenen
  Satz ein · Dann stehen beide Änderungen auf beiden Geräten (zwei Dokumente)

### Mitschrift

**REQ-005 — Mitschrift für eine Person.** In einem gemeinsamen Training schreibt die Mitschrift für
mich, bei Filter „Nadja“ für Nadja (Platzhalter „Für Nadja: …“; Entwurf und Bilder hängen an diesem
Training). Eine Zeile „Nadja: Bankdrücken 8x30“ geht zu Nadja; eine Zeile „Nadja:“ allein gilt für
die folgenden Zeilen bis zum nächsten Namen. Hat die Person kein Training in der Gruppe, bekommt sie
eins mit nur diesen Übungen (bzw. ihr Training des Tages derselben Sportart wird verbunden).
„Rückgängig“ nimmt alles zurück, ein so angelegtes Training wird gelöscht. Offline: offline
vollständig für das, was die App selbst liest; der Rest bleibt mit „Nadja:“ im Feld und wartet auf
die KI.

- AC-017: Angenommen „Alle“ · Wenn ich „Bankdrücken 8x50“ eintrage · Dann steht der Satz in meinem
  Training
- AC-018: Angenommen Filter „Nadja“ · Wenn ich „Bankdrücken 8x30“ eintrage · Dann steht er abgehakt
  bei Nadja, und das Feld zeigt „Für Nadja: …“
- AC-019: Angenommen „Alle“ · Wenn ich „Bankdrücken 8x50“ und „Nadja: Bankdrücken 8x30“ eintrage ·
  Dann steht 8 × 50 bei mir und 8 × 30 bei Nadja, der Hinweis nennt beide
- AC-020: Angenommen „Nadja:“ in einer Zeile und darunter zwei Übungen, dann „Enrico: Dips 10“ ·
  Dann gehen die zwei Übungen zu Nadja und Dips zu mir; „Klaus: Dips 10“ (kein Mitglied) bleibt ein
  normaler Satz der Zeile
- AC-021: Angenommen mein Training ohne Nadja · Wenn ich „Nadja: Bankdrücken 8x30“ eintrage · Dann
  hat Nadja ein Training in meiner Gruppe nur mit Bankdrücken 8 × 30; „Rückgängig“ löscht es
- AC-022: Angenommen offline und „Nadja: rudern irgendwie 3 mal“ · Wenn ich eintrage · Dann bleibt
  „Nadja: rudern irgendwie 3 mal“ im Feld für die KI

## Entscheidungen

1. **Wer dazukommt, nimmt seine eigenen Werte** (Gemeinsam beginnen, dazunehmen, Mitmachen): Sätze
   und Werte aus seinem letzten Mal, sonst leere Sätze wie beim anderen. Ersetzt 0143 REQ-006 /
   AC-020, AC-021 („Kopie mit ihren Gewichten“) für das gemeinsame Training; „Für mich kopieren“
   und „Für Nadja kopieren“ bleiben wie 0143 REQ-002 (Aufbau des Originals, ihr Gewicht).
2. **Kein „Plan folgt“ im gemeinsamen Training:** Trainings, die durch Dazunehmen entstehen, tragen
   keine Herkunft (`copiedFromId`), so übernimmt keins die Übungen des anderen von selbst — jeder hat
   eigene Übungen und tippt „Mitmachen“. „Auch für Nadja“ beim Planen (0143 REQ-005) bleibt, solange
   0150 es anbietet.
3. **Dazunehmen ab heute bei jedem Status** (offener Punkt aus 0148): `togetherCandidates` schließt
   nicht mehr „fertige“ Trainings aus (im Trainingsbuch ist ein Training mit einem Haken „fertig“,
   wird aber weiter geführt), sondern vergangene Tage. Ersetzt 0143 REQ-006 „nicht an fertigen
   Trainings“.
4. **Verbunden wird nur mit einem Training derselben Sportart** am Tag (bisher irgendeins): Nadjas
   Lauf am Morgen gehört nicht in das Krafttraining am Abend. Ist ihr Training schon mit einem
   anderen von mir verbunden, bekommt sie ein neues: eine Gruppe hat je Person ein Training (eine
   ältere Gruppe mit zweien zeigt das erste).
5. **„Übung hinzufügen“ in „Alle“ nur für mich**, mit Filter für die gewählte Person; die anderen
   tippen „Mitmachen“. Ersetzt 0148 Entscheidung 14 und AC-029 („für alle“).
6. **⋯ je Person statt je Karte:** Notiz, Alle Sätze abhaken, Zusatzgewicht und Übung löschen
   gelten für die Tabelle einer Person (Löschen mit Dialog, „… bei Nadja löschen?“); „nach
   oben/unten“ gibt es mit Filter, weil die Reihenfolge je Training gilt. Das Etikett „nur Nadja“
   entfällt, „Mitmachen“ zeigt es.
7. **Person in der Mitschrift über „Name:“**, von der App selbst erkannt (Vorname oder ganzer Name,
   Groß-/Kleinschreibung egal), bevor die KI liest: verlässlich und offline. Plan 6 sagte „ordnet die
   KI zu“; das Ergebnis ist dasselbe.
8. **Ziel der Mitschrift** ist das Training der Person im Filter, in „Alle“ meins (bin ich nicht
   dabei: das Training der Seite). Entwurf und Bilder gehören diesem Training; jedes Training hat
   seinen eigenen Entwurf.
9. **Filter je Seite, nicht gespeichert:** gilt für die Seite und „Im Studio“ dieses Trainings,
   bleibt beim Wechsel dazwischen, nach Neuladen „Alle“. Er ist nicht der Personen-Filter von Heute
   und Fortschritt (0137), der für Listen gilt.
10. **Seite:** die Liste „Gemeinsam mit Nadja“ und der Knopf „Gemeinsam trainieren“ entfallen auf der
    Seite (der Filter zeigt die Personen, ⋯ hat „dazunehmen“); der Kopf sagt „Enrico · mit Nadja“.
    Am Termin (Sport-Kalender) bleibt „Gemeinsam trainieren“. „Training löschen“ löscht nur das
    Training der Seite; der Dialog sagt, dass Nadjas bleibt. Ersetzt 0143 REQ-010 auf der Seite.
11. **Für 0150** („Für: Gemeinsam“ im Start-Blatt): erst das eigene Training anlegen
    (`startTraining`/`planTraining`), dann `addTrainingPartner(id, memberId)` aus `@housekeeping/api`
    je anderem Mitglied; das liefert REQ-001 (ihre Werte, gleiche Gruppe), offline.
12. **Live** ist der bestehende Weg: Statement-Trigger senden `workouts` an `household:<id>`, das
    Gerät gleicht ab (sync.md). Kein neuer Kanal.

## Daten

- Keine Schemaänderung. Gemeinsam = gleiche `groupId` (0143). Neue Trainings für andere entstehen
  als ganzes Dokument über `save_workout` (Warteschlange, ADR-0024), wie „Für Nadja kopieren“.
- Mitschrift: der Entwurf (`capture`) eines Trainings, in das nur per „Nadja:“ geschrieben wird,
  bleibt unverändert.

## Risiken

| Risiko                                                                                                                                                                                              | Gegenmaßnahme                                                                                            | Test                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Ein Gerät überschreibt Nadjas Sätze, die ihr Gerät noch nicht gesendet hat                                                                                                                          | Jede Person ein Dokument; Dazunehmen schreibt nur das neue bzw. das eigene Training (0143, E16)          | api AC-003                             |
| Person außerhalb des Haushalts oder Ehemalige bekommt ein Training                                                                                                                                  | `addTrainingPartner` prüft Mitgliedschaft vor der Warteschlange; Server prüft wie bisher                 | api AC-005; pgTAP 0143 (fremd, abgem.) |
| Mitschrift schreibt in ein fremdes Training durch einen Namen in der Zeile                                                                                                                          | Nur Namen der Mitglieder des Haushalts, nur Trainings der Gruppe oder ein neues in der Gruppe            | Vitest AC-020, api AC-021              |
| „Rückgängig“ lässt ein angelegtes Training stehen oder nimmt Nadjas spätere Sätze zurück                                                                                                            | Rückgängig löscht nur das angelegte, sonst `undoCapture` je Training (nur Felder der Mitschrift)         | api AC-021                             |
| Offline gelesene Zeilen gehen der falschen Person zu, wenn sie später die KI liest                                                                                                                  | Unlesbares bleibt mit „Nadja:“ im Feld                                                                   | Vitest AC-022                          |
| Eine Person tritt zwischen Anzeige und „Eintragen“ aus; frühere Personen wären schon eingetragen (Security-Check, Hinweis)                                                                          | `enterCaptureParts` prüft alle Personen, bevor es schreibt                                               | api „outside the household“            |
| „Rückgängig“ löst eine dabei entstandene Verbindung zu ihrem Training des Tages nicht; ein angelegtes Training wird auch gelöscht, wenn Nadja es inzwischen geändert hat (Security-Check, Hinweise) | Akzeptiert: die Verbindung ist gewollt (beide trainieren an dem Tag), das Fenster des Hinweises ist kurz | –                                      |

## Umsetzung

- [x] 1. Core: `joinExercise`, `togetherWorkoutFor`, `togetherCandidates` ab heute, Mitschrift nach
      Personen (`splitCaptureByPerson`, `rest` bleibt) (AC-001–AC-004, AC-012–AC-014, AC-017–AC-022)
- [x] 2. Api: `addTrainingPartner`/`trainTogether` mit eigenen Werten und gleicher Sportart,
      `enterCaptureParts` mit Rückgängig (AC-001–AC-005, AC-021)
- [x] 3. Seite: Filter, „Alle“ mit Tabellen je Person, ⋯ je Person, „Mitmachen“, ⋯ „Nadja
      dazunehmen“, Kopf (AC-006–AC-011)
- [x] 4. Mitschrift: Ziel nach Filter, „Name:“, Platzhalter (AC-017–AC-022)
- [x] 5. e2e `rundgang-sport-0151.spec.ts` mit zwei Sitzungen (AC-006, AC-009, AC-012, AC-015,
      AC-016, AC-018, AC-019), Zeit bis zur Live-Änderung gemessen; 0143-e2e angepasst
- [x] 6. Selbsttest Handy (Simulator) und Desktop, hell und dunkel, als Enrico und Nadja
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot vor Grün:** Core 13 rot (`splitCaptureByPerson`, `joinExercise`, `togetherWorkoutFor`
  fehlten, `togetherCandidates` nahm vergangene Tage, Entwurf blieb nicht), Api 7 rot
  (`enterCaptureParts` fehlte, `copiedFromId` gesetzt, Werte 8×30 statt ihrer 10×30, Lauf verbunden);
  nach dem Security-Check Api „outside the household“ (ohne Rot, als Korrektur ergänzt); nach dem
  Rebase auf 0150 Api „her training … already with another of mine“ 1 rot – danach alle grün.
- **`pnpm format:check && pnpm check`** grün nach Rebase auf `feat/sport-2` mit 0150 (Core 3669
  Tests, 96,9 % Zeilen; Api 1460, 93,45 %; UI 146 Dateien, 96,01 %). **`pnpm build:web`** Exit 0.
- **e2e** gegen eigenen Dev-Server (Port 8861), ohne volle Suite: neu `rundgang-sport-0151` (zwei
  Sitzungen Enrico/Nadja: dazunehmen, Filter, Mitmachen, Nadjas Satz ändern, Mitschrift „Nadja: …“),
  angepasst `rundgang-sport-0143` (Nadjas Übung nur bei ihr, Filter statt „Gemeinsam mit Nadja“);
  0143, 0148, 0149, 0150, 0151, 0152 grün. 0143 „am Termin“ war in einem von sechs Läufen rot
  (Nadjas Seite zeigte den Filter nicht binnen 30 s), sonst grün.
- **Live:** Änderung auf dem einen Gerät bis zur Anzeige auf dem anderen (Realtime-Signal → Abgleich),
  gemessen in sieben e2e-Läufen: 0,8–2,4 s (Übung, Mitmachen, Satz ändern, Mitschrift).
- **Selbsttest:** Desktop (Playwright, zwei Sitzungen) hell und dunkel; iPhone-Simulator (Enrico) mit
  Nadja am Desktop gleichzeitig, hell und dunkel: ⋯ › „Nadja dazunehmen“, ihre Übung und ihr Satz
  kommen ohne Neuladen an, „Mitmachen“, Filter „Nadja“ mit „Für Nadja: …“, Mitschrift in ihren Satz.
  ⋯ der Seite schließt am Desktop mit Escape, ein Klick danach wirkt (nach Rebase geprüft).
- **Security-Check** (11.12.): 0 kritisch/hoch/mittel; 3 Hinweise: Prüfung aller Personen vor dem
  Schreiben behoben, zwei akzeptiert (siehe Risiken).
