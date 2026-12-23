---
status: umgesetzt
datum: 2026-12-22
---

# 0201 — Sport: Pläne, Gemeinsam, Offline und Zahlen

**Quelle:** UX-Review 11 (`tmp/ux-review-11/`): SA11-02, SA11-03, SA11-04, SA11-06, SA11-08 bis
SA11-12, SA11-16 (`sport-ablaeufe.md`), SH11-04 bis SH11-06, SH11-12 bis SH11-14, SH11-16
(`sport-handy.md`), SC11-04 bis SC11-06, SC11-08, SC11-09 (`sport-code.md`). Enrico hat für diese
Phase Sport-Reviews und -Fixes freigegeben, dazu alle „sollte“ und „nice-to-have“ (22.12.2026).
**Kritischer Pfad:** ja: Sync (Training ohne Netz, Offline-Warteschlange, ADR-0024, Spec 0111),
Löschen (Termin geht mit dem Training).

## Ziel

Wer zu zweit drei- bis viermal die Woche trainiert, kann sich auf das Trainingsbuch verlassen: Nach
dem Abgleich steht nur dann „Alle Änderungen gesendet“, wenn wirklich alles angekommen ist; ein
abgelaufenes Token macht kein Training zu „Nicht gespeichert“; „Rückgängig“ nach dem Löschen bringt
die Bilder der Mitschrift mit. Pläne hinterlassen keine Geister-Termine, „Nächstes Mal planen“
plant im gemeinsamen Training für beide, und wer den Partner dazugenommen hat, kann ihn wieder
herausnehmen. „Letztes Mal“ bleibt neben dem Plan sichtbar, Zahlen, Achsen, Ziele und Symbole
stimmen.

## Nicht-Ziele

- SA11-01 (Zusammenführen gemeinsamer Trainings): ändert ADR-0024 und wartet auf Enricos
  Entscheidung. Die Regel „ganzes Dokument, der letzte Stand gewinnt“ bleibt.
- SC11-07 (Kopplung Haushalt/Sport) und SC11-10 (große Dateien): große Umbauten, später.
- Fenster, Tastatur und das Start-Blatt (Spec 0200, parallel): dort nur, was ein Befund hier
  zwingend braucht (Logik, kein Fenster-Verhalten). „Spieleabend“ als Aktivität im Start-Blatt
  (zweiter Teil von SH11-12) gehört zum Start-Blatt und bleibt bei 0200.
- Keine Änderung an `save_workout`, `delete_workout`, an RLS oder am Schema.
- Gerätekatalog-Daten (21 Geräte ohne Übung, SA11-16): kein Daten-Nachtrag, nur der Weg im Fenster.

## Anforderungen

### Offline und Abgleich (kritischer Pfad)

**REQ-001 — „Gesendet“ nur, wenn nichts verworfen wurde (SA11-02).** Meldet der Server zu einem
wartenden Training „veraltet“ oder „gelöscht“, oder wird ein Eintrag der Warteschlange dauerhaft
abgelehnt oder fallen gelassen, sagt ein Hinweis, was nicht übernommen wurde, und „Alle Änderungen
gesendet“ bleibt aus. Offline: offline vollständig (der Hinweis kommt beim Senden).

- AC-001: Angenommen ein offline geändertes Training „F0201 Boulder“, das inzwischen gelöscht ist ·
  Wenn das Gerät sendet und der Server „gelöscht“ meldet · Dann erscheint „„F0201 Boulder“ wurde
  inzwischen gelöscht – deine Änderung ist nicht gespeichert.“ Und kein „Alle Änderungen gesendet“
- AC-002: Angenommen ein offline geändertes Training, das inzwischen jemand neuer geändert hat ·
  Wenn der Server „veraltet“ meldet · Dann erscheint „„F0201 Kraft“ wurde inzwischen anders
  geändert – deine Änderung ist nicht gespeichert.“ Und kein „Alle Änderungen gesendet“
- AC-003: Angenommen ein wartendes Training, das der Server dauerhaft ablehnt · Wenn es gesendet
  wird · Dann bleibt es „Nicht gespeichert“ (wie bisher) Und ein Hinweis nennt das Training Und
  kein „Alle Änderungen gesendet“
- AC-004: Angenommen eine Laden-Aktion, die der Server dauerhaft ablehnt · Wenn sie gesendet wird
  · Dann sagt ein Hinweis „Eine Änderung ohne Netz wurde nicht übernommen.“ Und kein „Alle
  Änderungen gesendet“
- AC-005: Angenommen alle wartenden Trainings kommen als „gespeichert“ an · Wenn das Netz zurück
  ist · Dann erscheint einmal „Alle Änderungen gesendet“ (unverändert, Spec 0192, AC-021)
- AC-006: Angenommen „Rückgängig“ nach dem Löschen (restore) · Wenn der Server „veraltet“ meldet ·
  Dann kommt kein Hinweis (der Stand auf dem Server ist schon der gewollte)

**REQ-002 — Abgelaufenes Token ist kein „Nicht gespeichert“ (SC11-04).** Antwortet der Server
auf ein wartendes Training „nicht angemeldet“ (HTTP 401, `not_authenticated`, PostgREST
`PGRST301`/`PGRST303`), bleibt der Eintrag in der Warteschlange und wird wiederholt. Andere
dauerhafte Fehler (`not_member`, ungültig) bleiben „Nicht gespeichert“. Offline: offline vollständig.

- AC-007: Angenommen ein wartendes Training · Wenn `save_workout` mit 401 antwortet · Dann bleibt
  es „Wird gesendet“ Und der nächste Versuch speichert es
- AC-008: Angenommen ein wartendes Training · Wenn `save_workout` mit `not_member` antwortet ·
  Dann ist es „Nicht gespeichert“ (wie bisher, Spec 0111, AC-026)

**REQ-003 — „Rückgängig“ behält die Bilder der Mitschrift (SC11-05).** Nach „Löschen“ →
„Rückgängig“ hängen die gelesenen Bilder wieder am Training (`add_workout_capture_photos` nach
dem Wiederanlegen, idempotent). Offline: offline vollständig (die Bilder gehen mit dem Senden).

- AC-009: Angenommen ein Training mit zwei Bildern der Mitschrift · Wenn ich es lösche und
  „Rückgängig“ tippe · Dann hat es nach dem Senden wieder beide Bilder
- AC-010: Angenommen das Anhängen der Bilder scheitert dauerhaft · Wenn gesendet wird · Dann ist
  das Training gespeichert (nicht „Nicht gespeichert“) Und die Warteschlange läuft weiter

**REQ-004 — Eine Änderung ist nie älter als der Stand, auf dem sie aufbaut (SC11-06).** `editedAt`
einer Änderung, eines Löschens und eines „Rückgängig“ ist das spätere von Geräteuhr und gezeigtem
Stand + 1 ms. Offline: offline vollständig.

- AC-011: Angenommen das Training zeigt `editedAt` 10:00:05 und die Uhr des Geräts steht auf
  10:00:02 · Wenn ich einen Satz eintrage · Dann ist `editedAt` 10:00:05.001
- AC-012: Angenommen die Uhr steht nach dem gezeigten Stand · Wenn ich ändere · Dann ist
  `editedAt` die Uhrzeit (unverändert)

**REQ-005 — Offene Satz-Maske zeigt, dass der Partner gespeichert hat (SA11-12).** Ändert jemand
anderes den Satz, den ich offen habe, zeigen nicht angefasste Felder seinen neuen Wert; habe ich
schon getippt, bleibt mein Wert und ich lese „Nadja hat den Satz gerade gespeichert (10 × 25 kg) –
speicherst du, gilt deins.“ (wie Spec 0191, REQ-004). Offline: offline lesend.

- AC-013: Angenommen Enrico hat Nadjas Satz offen und nichts getippt · Wenn Nadja 10 × 25 kg
  speichert · Dann zeigt die Maske 10 und 25
- AC-014: Angenommen Enrico hat „12“ in Wdh. getippt · Wenn Nadja 10 × 25 kg speichert · Dann
  bleibt 12 stehen Und der Hinweis nennt Nadja und 10 × 25 kg

### Pläne und Termine

**REQ-006 — Termin geht mit dem Plan (SA11-04, SH11-13).** Ein Termin, der nur für dieses Training
da ist, wird verschoben oder entfernt, wenn das Training auf einen anderen Termin geht oder
gelöscht wird. „Nur für dieses Training“: ein einzelner Aktivitäts-Termin (keine Serie), an dem kein
anderes Training hängt, dessen „dabei“ höchstens die Person des Trainings ist und der weder Notiz,
Zusatz, Erinnerung, Sterne noch Kommentare hat. Die Lösch-Rückfrage sagt es („Der Termin
„Krafttraining“ am Mi 23.12. wird mit entfernt.“), „Rückgängig“ bringt Training und Termin zurück.
Offline: nur online für den Termin (Termine sind Online-Schreiben); ohne Netz bleibt er wie bisher
stehen und die Rückfrage sagt „bleibt im Kalender“.

- AC-015: Angenommen „Nächstes Mal planen“ hat Training und Termin am Mi angelegt · Wenn ich im
  Training „Termin ändern“ › „Heute“ › „Übernehmen“ wähle · Dann hängt es am heutigen Termin Und
  der Termin am Mi ist weg
- AC-016: Angenommen am Termin hängt noch Nadjas Training · Wenn ich meines verschiebe · Dann
  bleibt der Termin
- AC-017: Angenommen ein Termin einer Serie oder mit Notiz · Wenn ich das Training verschiebe oder
  lösche · Dann bleibt der Termin
- AC-018: Angenommen ein Plan mit eigenem Termin · Wenn ich „Training löschen“ tippe · Dann sagt
  die Rückfrage „wird mit entfernt“ Und nach „Löschen“ sind Plan und Termin weg Und „Rückgängig“
  bringt beide zurück, das Training am Termin
- AC-019: Angenommen kein Netz · Wenn ich einen Plan mit eigenem Termin lösche · Dann sagt die
  Rückfrage „bleibt im Kalender“ Und der Termin bleibt

**REQ-007 — „Nächstes Mal planen“ im gemeinsamen Training plant für alle (SH11-04).** War das
Training gemeinsam, plant „Nächstes Mal planen“ für jede Person ihren eigenen Plan mit ihren eigenen
Werten am selben Tag und Termin; das Fenster nennt die Personen („Für Enrico und Nadja · je 4
Übungen“). Offline: offline vollständig für die Pläne (Termin wie Spec 0158 nur online neu).

- AC-020: Angenommen ein gemeinsames Training von Enrico und Nadja · Wenn Enrico „Nächstes Mal
  planen“ › „Planen“ tippt · Dann gibt es am Tag zwei Pläne, je einer pro Person, mit den eigenen
  Werten, am selben Termin
- AC-021: Angenommen ein Training allein · Wenn ich „Nächstes Mal planen“ tippe · Dann entsteht
  nur mein Plan (unverändert)

**REQ-008 — Kein „Für mich kopieren“, wenn ich schon dabei bin (SH11-05, SA11-08).** Im Fenster
eines Termins steht ein gemeinsames Training als eine Zeile ohne „Für mich kopieren“, wenn ich dabei
bin (wie Spec 0170, AC-015 im ⋯). Offline: offline lesend.

- AC-022: Angenommen Enrico und Nadja trainieren gemeinsam am Termin · Wenn Enrico das Termin-Fenster
  öffnet · Dann steht das Training einmal da („Enrico + Nadja“) Und ohne „Für mich kopieren“
- AC-023: Angenommen nur Nadja trainiert am Termin · Wenn Enrico das Termin-Fenster öffnet · Dann
  steht „Für mich kopieren“ (unverändert)

**REQ-009 — „‹ Trainings“ führt zur Liste (SH11-14).** Der Zurück-Link einer Trainingsseite, die
„Trainings“ heißt, führt zur Liste „Trainings“, auch nach „Nächstes Mal planen“. Offline: offline
lesend.

- AC-024: Angenommen ich habe „Nächstes Mal planen“ getippt und bin auf dem neuen Plan · Wenn ich
  „‹ Trainings“ tippe · Dann bin ich auf der Liste „Trainings“

**REQ-010 — Partner wieder herausnehmen (SH11-16).** Der Hinweis „Nadja trainiert mit“ (und „Du
trainierst mit“) hat „Rückgängig“, das genau zurücknimmt, was das Dazunehmen getan hat: ein dafür
angelegtes Training wird gelöscht, ein schon vorhandenes, nur verknüpftes Training verlässt die
Gruppe und bleibt. Im ⋯ steht „Nadja herausnehmen“, das ihren dazugekommenen Teil löscht (mit
Rückfrage, wenn sie schon Sätze eingetragen hat; ist ihr Training der Kern der Gruppe, bleibt es und
die anderen verlassen die Gruppe) und „Rückgängig“ anbietet. Offline: offline vollständig
(Trainings).

- AC-025: Angenommen ich habe Nadja dazugenommen · Wenn ich im Hinweis „Rückgängig“ tippe · Dann ist
  ihr Teil weg Und das Training wieder nur meines; war mein Training „Push“ schon vorher da und wurde
  bei „Mitmachen“ nur verknüpft, bleibt es nach „Rückgängig“ mit seinen Sätzen stehen
- AC-026: Angenommen Nadja trainiert mit und hat Sätze eingetragen · Wenn ich ⋯ › „Nadja
  herausnehmen“ tippe · Dann fragt es zuerst Und nach „Herausnehmen“ ist ihr Teil weg Und
  „Rückgängig“ bringt ihn mit den Sätzen zurück

**REQ-011 — „Letztes Mal“ bleibt neben dem Plan sichtbar (SA11-03).** Eine Plan-Zelle zeigt den
Plan und darunter den Wert vom letzten Mal („Zuletzt 8 × 65“), wenn er sich vom Plan unterscheidet.
Ein Tipp trägt den Plan ein; „Zuletzt“ bleibt als Hinweis stehen. Die Satz-Maske nennt neben
„Plan … übernehmen“ auch „Zuletzt … übernehmen“. Offline: offline vollständig.

- AC-027: Angenommen Plan 8 × 60 aus der Vorlage und letztes Mal 8 × 65 · Wenn ich die Übung
  ansehe · Dann steht an der Zelle „8 × 60 Plan“ und „Zuletzt 8 × 65“
- AC-028: Angenommen dieselbe Zelle · Wenn ich tippe · Dann ist 8 × 60 eingetragen
- AC-029: Angenommen Plan und Zuletzt sind gleich · Wenn ich die Übung ansehe · Dann steht nur der
  Plan (kein doppelter Wert)

### Zahlen, Diagramme, Symbole

**REQ-012 — Achse ohne doppelte Zahlen (SA11-06).** Die Wochen-Diagramme beschriften nur
unterschiedliche Werte; bei höchstens 1 je Woche stehen „1“ und „0“. Offline: offline lesend.

- AC-030: Angenommen höchstens ein Training je Woche · Wenn „Trainings je Woche“ erscheint · Dann
  steht an der Achse „1“ und „0“, keine zweite „1“

**REQ-013 — Richtige Kopfzahl (SA11-10).** Die Kopfzahl einer Fortschritts-Reihe ist der Wert des
letzten Tages; hat ein Tag mehrere Trainings, zählt sein bester Wert. Offline: offline lesend.

- AC-031: Angenommen zwei Trainings am selben Tag mit 60 und 65 kg · Wenn „Bestes Gewicht je
  Training“ erscheint · Dann zeigt die Kopfzahl 65 kg

**REQ-014 — Leistungsziel: Balken ab dem Startwert, „bis“ einmal (SA11-11).** Der Balken eines
Leistungsziels läuft vom besten Wert vor dem Start des Ziels bis zum Ziel (ohne Wert vorher: ab 0,
wie bisher); „bis 16.2.“ steht einmal. Offline: offline lesend.

- AC-032: Angenommen Ziel 70 kg, vor dem Start 60 kg, jetzt 65 kg · Wenn die Ziel-Karte erscheint ·
  Dann ist der Balken halb voll Und „bis 16.2.“ steht einmal

**REQ-015 — Zirkel-Gesamtzeit ohne Vorlauf (SH11-06).** „Geschafft · Gesamtzeit“ zählt den
Vorlauf nicht mit. Offline: offline vollständig.

- AC-033: Angenommen 1 Runde × 5 s Arbeit, 10 s Vorlauf · Wenn der Zirkel fertig ist · Dann steht
  „Gesamtzeit 0:05“

**REQ-016 — Kalender-Symbol passt zur Sportart (SH11-12, SA11-09).** Ein Sport-Termin zeigt das
Symbol seiner Sportart (Krafttraining Hantel, Laufen Läufer, Bouldern Berg o. ä.), auch wenn die
Aktivität aus dem Start-Blatt ohne Art angelegt wurde. Offline: offline lesend.

- AC-034: Angenommen eine Aktivität „Krafttraining“ mit Sportart Krafttraining und ohne Art · Wenn
  ihr Termin im Kalender steht · Dann zeigt er das Symbol von Krafttraining, nicht das allgemeine

**REQ-017 — Gerät mit Übungen verknüpfen (SA11-16).** Im Fenster „Gerät bearbeiten“ steht unter
„Übungen an diesem Gerät“ „Übung verknüpfen …“; die gewählte Übung bekommt dieses Gerät. Offline:
nur online (Katalog ist Online-Schreiben, wie bisher).

- AC-035: Angenommen ein Gerät ohne Übung · Wenn ich „Übung verknüpfen …“ › „Beinpresse“ wähle ·
  Dann steht „Beinpresse“ unter „Übungen an diesem Gerät“ Und die Übung zeigt das Gerät

### Code

**REQ-018 — Ungenutzte Befehle und Doppeltes weg (SC11-08, SC11-09).** `startTraining`,
`moveTrainingToToday`, `linkTraining` und `isEquipmentImagePending` sind entfernt, ihre noch
gültigen Tests laufen über `planTraining`, `startPlannedTraining` und `moveTraining`. Die Prüfungen
beim Schreiben eines Trainings stehen einmal (`assertWritableTraining`); `joinNames` kommt aus core.
Keine Verhaltensänderung. Offline: unverändert.

- AC-036: Angenommen ein Plan für eine Person außerhalb des Haushalts · Wenn `planTraining` oder
  `saveWorkout` läuft · Dann kommt derselbe Fehler „Diese Person gehört nicht zum Haushalt.“

## Entscheidungen

1. SA11-02: Der Hinweis geht über `onWriteRejected` (wie jede Ablehnung) und nennt das Training.
   Wer gelöscht hat, weiß das Gerät nicht (Löschungen sind privat): kein Name. Ein „veraltet“ auf
   ein „Rückgängig“ schweigt, weil der Server dann den gewollten Stand hat.
2. SC11-04: Nur bei Trainings gilt „nicht angemeldet“ als vorübergehend; Laden-Aktionen bleiben,
   wie sie sind (sie laufen nie Stunden ohne Netz und sind sofort sichtbar).
3. SC11-05: Kein neues `save_workout`: Das Senden eines „Rückgängig“ hängt die Bilder danach mit
   `add_workout_capture_photos` an (idempotent, prüft Mitgliedschaft und Pfade). Keine Migration.
4. SA11-04/SH11-13: Ein Termin gilt nur dann als „für dieses Training“, wenn niemand sonst daran
   hängt und nichts Eigenes daran ist (REQ-006). Ein von Hand angelegter Termin mit Notiz oder
   zweiter Person bleibt immer. Beim Verschieben entsteht der neue Termin wie bisher, der alte wird
   entfernt (gleiches Bild wie „mitziehen“).
5. SA11-12: Die Satz-Maske folgt fremden Änderungen wie Spec 0191 REQ-004; „mein Wert gilt“ bleibt
   (ganzes Dokument, SA11-01 nicht angefasst).
6. SH11-04: Plant für die Personen des gemeinsamen Trainings, die noch im Haushalt sind; jede Person
   bekommt ihre eigenen Werte (`nextTimeExercises` je Teil).
7. SA11-11: Startwert ist der beste Wert der Übung vor dem Startdatum des Ziels; kein neues Feld.
8. SH11-12: Reihenfolge des Symbols: eigenes Symbol der Aktivität, dann ihre (erste) Sportart, dann
   ihre Art, sonst das allgemeine. Eine Art ohne eigenes Symbol ist allgemeiner als die Sportart.
   Der „Spieleabend“-Teil von SH11-12 gehört zum Start-Blatt (Spec 0200).
9. SH11-16 (aus dem Sicherheits-Check): „Rückgängig“ im Hinweis nimmt genau das Dazunehmen zurück
   (`trainTogetherWithUndo`, `addTrainingPartnerWithUndo`, `undoJoin`), statt „herausnehmen“
   aufzurufen — sonst löschte es ein schon vorhandenes, nur verknüpftes Training. Eine Gruppe
   verlässt ein Training, indem es seine eigene id als `groupId` bekommt: `save_workout` behält eine
   gespeicherte Gruppe, wenn das Dokument keine hat (Spec 0143, Entscheidung 2). Keine Migration.
10. SH11-06 ersetzt Spec 0131, AC-025 und Entscheidung 6: „Geschafft · Gesamtzeit“ zählt den
    Vorlauf nicht mehr mit (Tabata 8 × 20/10 zeigt 3:50 statt 4:00).
11. SA11-16: „Übung verknüpfen …“ ist ein Suchfeld (wie „Übung hinzufügen“), kein Menü — der
    Katalog hat zu viele Übungen für ein Menü. Es steht oben im Fenster, damit die Treffer über der
    Tastatur sichtbar sind.
12. SA11-02 ändert Spec 0111, AC-022: ein „gelöscht“ auf ein wartendes Training bleibt kein
    Fehlerzustand, sagt aber jetzt einen Hinweis.
13. REQ-006: Ein Termin gilt nur ohne Gäste als „für dieses Training“ (`terminOnlyFor`); wer ihn
    angelegt hat, zählt nicht (jede Person im Haushalt darf jeden Termin ändern).
14. „Nicht gemacht“ auf „Heute“ nimmt den Termin nicht mit; nur „Termin ändern“ und „Training
    löschen“ (die Fälle aus SA11-04/SH11-13).

## Daten

Gelesen und geschrieben wie bisher: `workouts` über die Offline-Warteschlange, `meal_plan_entries`
(Termin entfernen und wieder anlegen, online), `exercises.equipment_id` (Katalog, online),
`workouts.capture_photos` über `add_workout_capture_photos`. Keine Schema-Änderung, keine Migration.

## Risiken

| Risiko                                                              | Gegenmaßnahme                                                                                                                                                                                                                                                   | Test                                                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Ein abgelaufenes Token hält die Warteschlange ewig                  | Wiederholung mit Backoff (bis 30 s), andere Fehler bleiben dauerhaft                                                                                                                                                                                            | `engine-offline-queue` AC-007, AC-008                       |
| Ein fremder Haushalt bekommt Bilder angehängt                       | `add_workout_capture_photos` prüft Mitgliedschaft und Pfad je Training (Server)                                                                                                                                                                                 | pgTAP bestehend; Backend-Test AC-010 (Fehler stoppt nichts) |
| Ein Termin, der jemand anderem gehört, wird mit gelöscht            | Strenge Regel REQ-006; nur online; Rückfrage nennt es; „Rückgängig“ bringt ihn                                                                                                                                                                                  | core `terminOnlyFor` AC-016, AC-017; Backend AC-018, AC-019 |
| „Rückgängig“ legt den Termin an, das Training findet ihn aber nicht | Erst Termin bestätigt (`commitWatched`), dann Training mit neuem Link                                                                                                                                                                                           | Backend AC-018                                              |
| `editedAt` in der Zukunft verdrängt fremde Änderungen               | Nur +1 ms über dem gezeigten Stand; der Server kappt weiter auf `now()`                                                                                                                                                                                         | Unit AC-011, AC-012                                         |
| Ein Hinweis verrät Daten eines fremden Haushalts                    | Hinweis nur für Haushalte im Cache, nur der Name des eigenen Trainings                                                                                                                                                                                          | Backend AC-001 (fremder Haushalt: kein Hinweis)             |
| Abgemeldet: Einträge eines anderen Kontos werden gesendet           | Unverändert: Warteschlange gehört zur Sitzung (Spec 0111)                                                                                                                                                                                                       | bestehend                                                   |
| „Rückgängig“ nach „Mitmachen“ löscht ein vorhandenes Training       | Entscheidung 9: Rückgängig nimmt genau das Dazunehmen zurück                                                                                                                                                                                                    | Backend AC-025 (vorhandenes Training bleibt)                |
| „Herausnehmen“ verlässt die Gruppe nur auf dem Gerät                | Eigene id als `groupId`, weil `save_workout` `null` als „behalten“ liest                                                                                                                                                                                        | Backend AC-025 (Server: `group_id` = eigene id)             |
| Termin-Entfernen abgelehnt, „Rückgängig“ legt einen zweiten an      | Steht der Termin wieder im Cache, geht das Training an ihn zurück                                                                                                                                                                                               | Backend AC-018 (abgelehnt: ein Termin)                      |
| Bilder nach „Rückgängig“ mit abgelaufenem Token verloren            | 401 beim Anhängen wird wie das Training wiederholt                                                                                                                                                                                                              | Backend AC-009 (401)                                        |
| Akzeptiert: Termin (online) und Training (Warteschlange) getrennt   | Abweichung von „eine RPC je Aktion“: Termine sind kein Offline-Schreiben. Wird das Verschieben auf dem Server „veraltet“, ist der alte Termin weg und das Training ohne Termin (sichtbar, neu verknüpfbar). Die Regel „nur für dieses Training“ liest den Cache | core `terminOnlyFor`; Backend AC-015 bis AC-019             |
| Akzeptiert: 401 ohne Obergrenze wiederholt                          | Backoff bis 30 s, das Training bleibt sichtbar „Wird gesendet“; der Supabase-Client erneuert den Token, nach erneuter Anmeldung geht es durch                                                                                                                   | Backend AC-007                                              |

## Umsetzung

- [x] 1. Spec, rot zuerst je Bereich
- [x] 2. REQ-001 bis REQ-004 (Warteschlange, Befehle) mit Backend- und Unit-Tests
- [x] 3. REQ-005 Satz-Maske
- [x] 4. REQ-006 bis REQ-011 (Pläne, Termine, Gemeinsam, Zuletzt)
- [x] 5. REQ-012 bis REQ-017 (Zahlen, Symbole, Gerät)
- [x] 6. REQ-018 Aufräumen
- [x] 7. Playwright: Enrico und Nadja, Handy (WebKit iPhone 15, Chromium Pixel 7) und Desktop,
      hell und dunkel
- [x] 8. `/security-check` auf den Diff
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- Rot zuerst: `tmp/ux-review-11/fix-0201/red/` (REQ-001 bis REQ-004, REQ-005, REQ-006 bis REQ-017,
  REQ-018, dazu die drei Befunde des Sicherheits-Checks).
- `pnpm format:check && pnpm check` grün (22.12.2026): core 4072, ui 2742, api 1581 Tests (22
  übersprungen, Integration), Typen, Lint, knip.
- Playwright (Dev-Server Sport, Port 8104, Test-Enrico und Test-Nadja): Desktop Chromium hell 18/18
  (AC-001, AC-013, AC-014, AC-015, AC-018, AC-019, AC-020, AC-022, AC-024, AC-025 zweimal, AC-026,
  AC-027, AC-028, AC-030, AC-031, AC-034, AC-035); iPhone 15 WebKit hell 3/3 (Plan-Zelle mit
  „Zuletzt“, Termin-Fenster mit Hantel, „Nächstes Mal planen“ allein); Pixel 7 Chromium dunkel 1/1
  (Satz-Maske mit „Zuletzt … übernehmen“ und Hinweis „Nadja hat den Satz gerade gespeichert“).
  REQ-014 (Ziel-Balken) und REQ-015 (Zirkel-Gesamtzeit) nur mit Unit-Tests.
- `/security-check` (security-auditor) auf den Diff: 1 hoch, 1 mittel, 3 niedrig, 1 Hinweis. Behoben:
  hoch (Entscheidung 9), mittel (b) (abgelehnter Termin, kein zweiter), niedrig `editedAt` in
  `saveChanged` (`laterEditedAt`) und 401 beim Anhängen der Bilder. Als Risiko angenommen: mittel
  (a)/(c) und 401 ohne Obergrenze (Tabelle „Risiken“). Hinweis `terminOnlyFor`: Entscheidung 13.
