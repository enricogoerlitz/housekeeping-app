---
status: umgesetzt
datum: 2026-12-12
---

# 0158 — Ein Kalender für Zuhause und Sport

**Quelle:** Enricos Test der Vorschau von Sport 2.0 am 12.12.2026: „der Kalender ist irgendwie
irreführend und Quatsch … ich will ja keine mehreren Kalender führen, sondern es gibt einen
Kalender“. Entscheidungen 12.12.: „1:1 wie Zuhause“, Trainings in beiden Kalendern, „Jedes Training
hängt an einem Termin: Ja, immer“; der Plan dieser Spec mit allen Empfehlungen am 12.12. freigegeben.
Baut auf 0136, 0140, 0150, 0151, 0155. **Kritischer Pfad:** ja: Kalender von Zuhause (produktiv),
Offline-Warteschlange der Trainings (Verknüpfung beim Starten und Verschieben); keine Migration.

## Ziel

Es gibt einen Kalender. Sport zeigt unter „Kalender“ genau den Kalender von Zuhause, mit Woche,
Monat, Jahr, Tagesfenster und denselben Fenstern zum Ansehen und Bearbeiten. In beiden Apps steht
unter einem Sporttermin, wer dort was trainiert („McFit 18:00“ mit „Enrico · Push“ und „Nadja ·
Beine“). Jedes neue Training hängt an einem Termin seines Tages; fehlt einer, legt man ihn im
Start-Blatt gleich an, auch mit einer neuen Aktivität wie „John Reed“. Gelöst, wenn Enrico in Sport
„McFit“ für morgen plant, Nadja dort ihr Training dazuplant und Zuhause beides unter „McFit“ zeigt.

> Ersetzt durch 0160: unter „Neuer Termin“ stehen alle Aktivitäten des Haushalts, nicht nur die mit
> Sportart (REQ-006).

> Ersetzt durch 0229: Ohne Netz geht „Ohne Termin“ (REQ-007, AC-022, Entscheidung 9), und ein
> gemeinsamer Plan verschiebt sich für alle (AC-028, Entscheidung 10).

## Nicht-Ziele

- Bearbeiten von Trainings in Zuhause: dort nur lesen, ein Tipp öffnet Sport.
- Eine Ansicht „Nur Sport“ oder ein Filter im Kalender (Entscheidung 4).
- Eine Migration oder ein Zwang in der Datenbank, der unverknüpfte Trainings verbietet
  (Entscheidung 6).
- Ein anderes Verhalten des Zuhause-Kalenders als die gezeigten Trainings; Löschen eines Eintrags
  mit Trainings bleibt wie bisher (der Verweis wird geleert, 0136 REQ-002).

## Anforderungen

### Ein Kalender

**REQ-001 — Sport zeigt den Kalender von Zuhause.** `/sport/kalender` zeigt dieselbe Seite wie
`/kalender` in Zuhause: Woche, Monat, Jahr, Tagesfenster, Vorgemerkt, Reisen, Haushaltszeile,
„Was kochen wir?“, „Auf die Einkaufsliste“, Hinzufügen, Ziehen und dieselben Fenster für Einträge,
Termine, Aufgaben und Reisen mit denselben Bearbeitungen. Der Knopf „Zuhause-Kalender“ und die
eigene Sport-Kalenderseite entfallen. Im Kopf stehen am Handy die Knöpfe von Sport (Glocke, Profil)
statt „Verwalten“. Quelle: Enrico 12.12. Offline: offline lesend (wie Zuhause: Einträge ändern
braucht Netz, das Fenster sagt es).

- AC-001: Angenommen Sport am Desktop · Wenn ich „Kalender“ öffne · Dann sehe ich „Woche · Monat ·
  Jahr“ und alle Einträge des Haushalts (Rezepte, Restaurants, Aktivitäten, Termine), wie unter
  `/kalender` in Zuhause, und keinen Knopf „Zuhause-Kalender“
- AC-002: Angenommen ein Rezept „Lasagne“ am Montag · Wenn ich es in Sport antippe und die Zeit auf
  „19:00“ ändere · Dann steht es auch in Zuhause um 19:00
- AC-003: Angenommen Sport offline · Wenn ich einen Eintrag öffne · Dann sehe ich ihn, Ändern ist
  aus und das Fenster nennt „Offline – zum Bearbeiten brauchst du Netz“

**REQ-002 — Seiten, die es nur in Zuhause gibt.** Führt ein Fenster in Sport zu einer Seite, die
nur Zuhause hat (Rezept, Restaurant, Verlauf einer Aufgabe, Reisen, Haushalt), öffnet sich diese
Seite in Zuhause (wie „Zu Zuhause“: im Browser im selben Tab, in der installierten App über einen
Link). Eine Aktivität öffnet die Sport-Seite der Aktivität (`/sport/kalender/aktivitaet/<id>`,
0136 REQ-009) mit „In Zuhause öffnen“. Quelle: Brief. Offline: — (Sprung).

- AC-004: Angenommen Sport · Wenn ich im Fenster von „Lasagne“ „Rezept öffnen“ tippe · Dann öffnet
  sich `<Zuhause>/rezept/<id>` und nicht die Startseite von Sport
- AC-005: Angenommen Sport · Wenn ich im Fenster von „McFit“ die Aktivität öffne · Dann steht die
  Sport-Seite von „McFit“ mit „Trainings hier“

### Trainings im Kalender

**REQ-003 — Trainings stehen unter ihrem Termin.** In Woche, Tagesfenster und Monat (ab 700 px)
stehen unter einem Eintrag oder Termin die Trainings, die an ihm hängen: je Gruppe eine Zeile mit
Farbpunkt je Person (voll: gemacht oder heute angefangen, Ring: noch offen) und „Enrico · Push“ bzw.
„Enrico + Nadja · Push“. Im Monat stehen nur die Punkte hinter dem Namen. Gleich in Zuhause und in
Sport, für alle Personen. Der Handy-Monat (Punkte je Art) und das Jahr bleiben, wie sie sind.
Quelle: Enrico 12.12. Offline: offline vollständig (aus dem Cache).

- AC-006: Angenommen „McFit 18:00“ morgen mit Enricos „Push“ und Nadjas „Beine“ · Wenn ich die Woche
  öffne · Dann stehen unter „McFit“ zwei Zeilen „Enrico · Push“ und „Nadja · Beine“, je mit einem
  Ring in der Farbe der Person
- AC-007: Angenommen Enricos und Nadjas „Push“ in einer Gruppe an „McFit“ · Dann steht eine Zeile
  „Enrico + Nadja · Push“ mit zwei Punkten
- AC-008: Angenommen derselbe Termin im Monat am Desktop · Dann steht „McFit · 18:00“ mit zwei
  Punkten und ohne weitere Zeile
- AC-009: Angenommen ein Eintrag ohne Trainings · Dann sieht er aus wie bisher (keine leere Zeile)
- AC-010: Angenommen ein Training, dessen Serien-Termin es nicht mehr gibt · Dann steht es unter
  dem Eintrag derselben Aktivität an diesem Tag (0136, Entscheidung 9)

**REQ-004 — Trainings im Fenster: lesen in Zuhause, alles in Sport.** In Zuhause zeigt das Fenster
eines Sporttermins „Training“ wie bisher (0136 REQ-006): die Trainings und einen Knopf; ein Tipp
öffnet das Training bzw. „Training starten“ in Sport. In Sport zeigt dasselbe Fenster „Trainings“
mit allem, was das Sport-Fenster bisher konnte: „Mein Training starten / öffnen“, „Training
planen / eintragen“, „Noch ein Training“, unter fremden Trainings „Mitmachen“ und „Für mich
kopieren“ (0143), mehrere Trainings je Termin und Person. `starten=1` in der Adresse (aus Zuhause)
löst die Aktion einmal aus. Quelle: Enrico 12.12. Offline: offline vollständig in Sport (Trainings
über die Warteschlange); Zuhause lesend.

- AC-011: Angenommen Zuhause, „McFit“ heute mit Nadjas „Beine“ · Wenn ich auf ihr Training tippe ·
  Dann öffnet sich in Sport die Seite von „Beine“; in Zuhause gibt es keinen Knopf zum Ändern
- AC-012: Angenommen Sport, „McFit“ heute ohne Training von mir · Wenn ich das Fenster öffne · Dann
  steht „Mein Training starten“, und es öffnet „Training starten“ mit „McFit“ gewählt
- AC-013: Angenommen Zuhause · Wenn ich „Mein Training starten“ tippe · Dann öffnet Sport den
  Kalender mit dem Fenster von „McFit“ und „Training starten“ für „McFit“

### Jedes Training an einem Termin

**REQ-005 — Termin im Start-Blatt.** „Training starten / planen / eintragen“ verlangt einen Termin
des gewählten Tages: Unter „Termin“ stehen die Sporttermine des Tages und „Neuer Termin“; „Ohne
Termin“ entfällt. Vorgewählt ist der Termin, mit dem das Blatt geöffnet wurde, sonst der der Serie,
sonst der einzige Termin mit der Sportart, sonst der einzige Termin des Tages; ohne Termine am Tag
„Neuer Termin“. Bei mehreren ohne Vorwahl ist der Knopf aus mit „Wähl einen Termin“. Quelle: Enrico
12.12. „Ja, immer“. Offline: offline vollständig mit einem bestehenden Termin (REQ-007).

- AC-014: Angenommen morgen nur „McFit 18:00“ · Wenn ich „Training planen“ für morgen öffne · Dann
  ist „McFit · 18:00“ vorgewählt und „Ohne Termin“ gibt es nicht
- AC-015: Angenommen heute „McFit“ und „Lauftreff“, Sportart Kraft, nur McFit hat Kraft · Dann ist
  „McFit“ vorgewählt; haben beide keine Sportart · Dann ist keiner gewählt und „Starten“ ist aus
  mit „Wähl einen Termin“
- AC-016: Angenommen heute kein Sporttermin · Wenn ich das Blatt öffne · Dann ist „Neuer Termin“
  gewählt

**REQ-006 — Neuer Termin gleich im Blatt.** „Neuer Termin“ zeigt die Sport-Aktivitäten des Haushalts
(die mit der gewählten Sportart zuerst) und „Neue Aktivität“: Name und Sportarten (Feld wie in
„Aktivität hinzufügen“, die gewählte Sportart vorgewählt). Dazu „Uhrzeit (optional)“, beim Starten
heute mit der jetzigen Zeit (auf 5 min). Der Knopf legt Aktivität (wenn neu), Eintrag (Tageszeit aus
der Uhrzeit, sonst wie für 18:00; „dabei“ die Personen des Trainings) und Training an und hängt das
Training daran; der Eintrag steht sofort in beiden Kalendern. Quelle: Enrico 12.12. Offline: nur
online (Einträge und Aktivitäten sind Schreibvorgänge mit Netz, AGENTS.md Regel 4).

- AC-017: Angenommen heute kein Termin · Wenn ich „Neuer Termin“ › „Neue Aktivität“ „John Reed“ mit
  „Kraft“ wähle und starte · Dann gibt es die Aktivität „John Reed“ mit Sportart Kraft, heute einen
  Eintrag „John Reed“ mit mir dabei, und mein Training hängt daran
- AC-018: Angenommen „Für: Gemeinsam“ mit „Neuer Termin“ „McFit“ · Wenn ich plane · Dann ist der
  Eintrag mit Enrico und Nadja dabei, und beide Trainings hängen an ihm
- AC-019: Angenommen eine Aktivität „John Reed“ gibt es schon · Wenn ich „Neue Aktivität“ mit diesem
  Namen anlege · Dann steht „Gibt es schon: John Reed“ und nichts wird angelegt
- AC-020: Angenommen der Eintrag lässt sich nicht speichern (Server lehnt ab) · Dann wird kein
  Training angelegt, das Blatt bleibt offen und nennt den Fehler

**REQ-007 — Offline ohne Termin.** Offline sind nur bestehende Termine wählbar; „Neuer Termin“ ist
aus mit „Offline – einen neuen Termin legst du mit Netz an“. Hat der Tag offline keinen Termin, ist
der Knopf aus. Quelle: Brief (Empfehlung angenommen). Offline: das ist die Offline-Regel.

- AC-021: Angenommen offline, heute „McFit“ · Wenn ich „Training starten“ tippe · Dann startet mein
  Training an „McFit“ und wird später gesendet
- AC-022: Angenommen offline, heute kein Termin · Dann ist „Starten“ aus und der Hinweis steht da

**REQ-008 — Gemeinsam, Kopie, Vorlage, nächstes Mal.** „Dazunehmen“, „Mitmachen“ und „Gemeinsam“
geben dem Training der anderen Person denselben Termin (wie bisher). „Für mich kopieren“ auf
denselben Tag übernimmt den Termin; auf einen anderen Tag und „Nächstes Mal planen“ zeigen
„Termin“ wie REQ-005/006 für den neuen Tag. „Jetzt starten“ an einer Vorlage öffnet das Start-Blatt
mit der Vorlage. Quelle: Brief. Offline: wie REQ-005 bis REQ-007.

- AC-023: Angenommen mein „Push“ an „McFit“ · Wenn ich Nadja dazunehme · Dann hängt ihr Training an
  „McFit“
- AC-024: Angenommen „Nächstes Mal planen“ auf Donnerstag ohne Termin · Dann ist „Neuer Termin“
  gewählt und der Plan hängt danach am neuen Eintrag
- AC-025: Angenommen eine Vorlage · Wenn ich „Jetzt starten“ tippe · Dann öffnet „Training
  starten“ mit der Vorlage unter „Womit“ und einem Termin von heute

**REQ-009 — „Termin ändern“ auf der Trainingsseite.** Unter dem Training steht „Kalender: McFit ·
Di 8.12. · 18:00 ›“ (öffnet den Kalender dort) und „Termin ändern“: ein Blatt mit „Tag“ und „Termin“
wie REQ-005/006; „Übernehmen“ setzt Tag und Termin dieses Trainings (nur dieses, nicht das der
Partnerin). Ein Training ohne Termin zeigt „Termin wählen“ statt „Im Kalender eintragen“. „Tag“
entfällt im Blatt „Bearbeiten“; „Auf heute verschieben“ (Nicht gemacht) öffnet „Termin ändern“ mit
heute. Quelle: Brief. Offline: offline vollständig mit bestehendem Termin, neuer Termin nur online.

- AC-026: Angenommen mein „Push“ an „McFit“ am Dienstag · Wenn ich „Termin ändern“ › „Mittwoch“ ›
  „Lauftreff“ wähle · Dann steht das Training am Mittwoch unter „Lauftreff“ und nicht mehr am
  Dienstag
- AC-027: Angenommen ein Training ohne Termin (alte Testdaten) · Dann steht „Termin wählen“, und
  nach der Wahl hängt es dort
- AC-028: Angenommen Nadjas Training in derselben Gruppe an „McFit“ · Wenn ich meins verschiebe ·
  Dann bleibt ihres an „McFit“

## Entscheidungen

1. **Dieselbe Seite, kein Nachbau:** `/sport/kalender` rendert `CalendarScreen`; der Unterschied
   ist nur, was `IS_SPORT` (Build-Variante `EXPO_PUBLIC_APP_VARIANT`) verlangt: Kopfknöpfe, Ort
   „sportkalender“ für „Kalender“-Tab und Rückwege, die Trainings-Abschnitte der Fenster.
   `sport-calendar.tsx` und `sport-entry-sheet.tsx` entfallen. Ersetzt 0150 Entscheidung 8, REQ-006,
   REQ-007; 0136 REQ-004, REQ-005 (Rest), Entscheidung 2, 20; 0156 REQ-006 nur den Knopf
   „Zuhause-Kalender“; 0155 AC-012 (Gruppenzeile steht jetzt im gemeinsamen Kalender, REQ-003).
2. **Seiten nur in Zuhause** öffnen Zuhause über `openOtherApp` (gleicher Pfad und Parameter an der
   Zuhause-Adresse); der Sport-Build leitet Pfade außerhalb `/sport` sonst auf seinen Start um. Die
   Aktivität bleibt in Sport (eigene Seite mit „Trainings hier“).
3. **Alles 1:1, auch Haushaltsdinge** („Auf die Einkaufsliste“, „Was kochen wir?“, Aufgaben,
   Reisen): Enrico wollte „1:1 wie Zuhause“; weniger hieße wieder zwei Kalender.
4. **Kein Personen-Filter im Kalender:** Sport zeigt wie Zuhause alle Trainings; dafür steht bei
   jedem der Name. Ersetzt 0136 REQ-010 und Entscheidung 17 für den Kalender (Heute, Trainings und
   die Aktivität behalten den Filter).
5. **Zuhause behält den Knopf „Mein Training starten ↗“** im Fenster: er ändert nichts in Zuhause,
   sondern öffnet Sport (0136 REQ-006).
6. **Keine Migration, kein Zwang:** neue Wege legen nie ein Training ohne Termin an; alte
   unverknüpfte Trainings (nur lokale/Vorschau-Daten) und solche, deren Eintrag gelöscht wurde,
   bleiben erlaubt. Sie stehen nicht im Kalender, aber in Heute und Trainings, und ihre Seite zeigt
   „Termin wählen“. Ein Datenbank-Zwang würde Löschen eines Eintrags in Zuhause blockieren.
7. **Vorwahl nur, wenn genau einer passt** (REQ-005); sonst wählt man, statt still einen falschen
   Termin zu nehmen. Ersetzt 0150 REQ-004 und 0140 Entscheidung 10/0150 Entscheidung 12 („Ohne
   Termin“).
8. **Neuer Eintrag:** Tageszeit aus der Uhrzeit wie 0136 Entscheidung 14/23; „dabei“ sind die
   Personen des Trainings. Erst wenn der Server den Eintrag hat, wird das Training angelegt
   (`save_workout` leert sonst den Verweis, 0136 Entscheidung 13).
9. **Offline ohne Termin kein Training** (REQ-007, Empfehlung des Briefs): „Ja, immer“ gilt auch
   offline; der Fall ist selten, weil Termine meist vorher im Kalender stehen.
10. **„Termin ändern“ verschiebt nur das eigene Dokument**, nicht die Gruppe: ein Gerät schreibt
    kein fremdes Training, nur um es mitzunehmen (0143, Entscheidung 16).
11. **Tag nur noch über „Termin ändern“**: Tag ohne Termin zu ändern, ließe den Verweis am alten Tag
    hängen. Ersetzt 0148 Entscheidung 2 („Tag“ im Blatt) und 0150 REQ-009 „Auf heute verschieben“
    (jetzt über „Termin ändern“).
12. **Kalender-Zeilen aus einem Index:** die Trainings je Eintrag werden einmal je Darstellung
    nach Verweis gruppiert (`trainingIndex`), nicht je Eintrag über alle Trainings gesucht.

## Daten

Gelesen: `workouts` (schon im Cache beider Varianten), Einträge, Serien, Ausnahmen, Aktivitäten.
Geschrieben: wie bisher `activities` (neu, online), `meal_plan_entries` (neu, online), `workouts`
(Verweis und Tag über die Warteschlange). Keine Schema-Änderung, kein `CACHE_VERSION`-Sprung.
Entfällt: eigene Sport-Kalenderseite, Sport-Eintragsfenster, „Ohne Termin“, „Im Kalender
eintragen“, „Tag“ im Blatt „Bearbeiten“.

## Risiken

| Risiko                                                                       | Gegenmaßnahme                                                                                                        | Test                       |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Zuhause-Kalender ändert sich unbemerkt                                       | Trainingszeilen nur, wo Trainings hängen; sonst dieselbe Seite; Durchklicken Zuhause Desktop + iPhone                | AC-009, Selbsttest         |
| Training verliert seinen Termin, weil der Eintrag noch nicht beim Server ist | Eintrag `commitWatched`, erst dann `planTraining` mit Verweis                                                        | AC-017, AC-020             |
| Eintrag angelegt, Training scheitert (Teil-Zustand)                          | Training ist lokal und offline-fähig, scheitert nur an Prüfungen vor dem Anlegen; die werden vor dem Eintrag geprüft | `planTrainingCheck` AC-020 |
| Fremder Haushalt: Verweis auf fremden Eintrag                                | Fremdschlüssel mit `household_id` (0136), unverändert                                                                | pgTAP 0136                 |
| Abgemeldet / ehemaliges Mitglied                                             | `changeTraining` lehnt ehemaliges Mitglied ab; Fenster in Zuhause nur lesend                                         | bestehende Tests           |
| Offline neuer Termin                                                         | „Neuer Termin“ aus, Knopf aus ohne Termin                                                                            | AC-022                     |

## Umsetzung

- [x] 1. Core: `trainingIndex` (Trainings je Eintrag, wie `workoutsAtEntry`), `calendarTrainingLine`,
      `entryChoiceDefault` (Vorwahl, Offline), `moveWorkoutTo` — Tests rot zuerst (AC-006–AC-010,
      AC-014–AC-016, AC-021, AC-022, AC-026–AC-028)
- [x] 2. API: `addTrainingEntry` (Aktivität neu, Eintrag, `commitWatched`), `moveTraining`,
      `copyTraining` mit Verweis (AC-017–AC-020, AC-024, AC-026)
- [x] 3. Kalender: `CalendarScreen` unter `/sport/kalender`, Kopf je Variante, Trainingszeilen in
      `EntryLine` (AC-001–AC-003, AC-006–AC-009)
- [x] 4. Seiten nur in Zuhause aus Sport öffnen (AC-004, AC-005)
- [x] 5. Fenster: `EntryTrainingSection` (Zuhause lesend, Sport voll, `starten=1`) (AC-011–AC-013)
- [x] 6. Start-Blatt, „Nächstes Mal planen“, „Für mich kopieren“, Vorlage: `EntryChoice` (AC-014–AC-025)
- [x] 7. Trainingsseite „Termin ändern“ / „Termin wählen“ (auch der Tages-Chip im Kopf), „Tag“ aus
      „Bearbeiten“, „Auf heute verschieben“ (AC-026–AC-028)
- [x] 8. Alte Teile entfernen, e2e-Dateien anpassen (nicht ausführen), ältere Specs markieren
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; Selbsttest Sport und
      Zuhause, Desktop und iPhone, hell und dunkel

## Nachweis

- Rot zuerst: `packages/core` `calendar-link.test.ts` 10 Fehler (Funktionen fehlten), danach 31 grün;
  `packages/api` `commands-one-calendar.backend.test.ts` 6 Fehler („addTrainingEntry is not a
  function“), danach 6 grün. Ersetzte Tests: 0136 AC-027/AC-028 („Neu eintragen“, jetzt
  `addTrainingEntry`), `sportCalendarDays` und `entryShownFor` (eigene Sport-Kalenderseite) entfernt.
- `pnpm format:check && pnpm check && pnpm build:web` grün (siehe PR).
- Selbsttest (Screenshots `tmp/0158/shots/`): Sport Desktop Woche hell und Monat dunkel, Zuhause
  Desktop Woche hell/dunkel und Monat, Zuhause Handy-Ansicht; iPhone-Simulator Sport dunkel (Woche,
  Fenster eines Eintrags, Fenster eines Sporttermins mit beiden Trainings). Enrico plant „Push“ für
  morgen an der neuen Aktivität „Sport2 John Reed“, Nadja plant „Beine“ (Termin vorgewählt), beide
  Zeilen stehen in Sport und Zuhause unter dem Termin; „Termin ändern“ verschiebt „Push“ auf heute an
  „Eislaufen“. Testdaten danach gelöscht.
- `/security-check` (security-auditor) über den Diff von apps und packages: keine Befunde.
- e2e (nicht ausgeführt, Regel 11.12.): neu `rundgang-sport-0158.spec.ts`; angepasst
  `rundgang-sport-0136` (Kalender-, Fenster- und Offline-Test entfernt), `-0150` (Kalender-Abschnitt
  entfernt), `-0156` (AC-014 „Zuhause-Kalender“ entfernt), `-0143`, `-0155` (Fenster von Zuhause).
