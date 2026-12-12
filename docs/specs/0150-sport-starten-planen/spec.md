---
status: umgesetzt
datum: 2026-12-11
---

# 0150 — Sport: Training starten und planen, Kalender, Heute

**Quelle:** Enricos Review vom 11.12.2026 und der freigegebene Plan
`tmp/__REVEWS/__0004_sport/PLAN.md`, Abschnitte 2, 3, 8, 13 und 15 (Annahmen 1 und 5); Befunde
S-01, S-03, S-04, S-07, S-09, S-10, S-16, S-17 aus `REVIEW-CLAUDE.md`. Baut auf 0148. Gesammelt auf
`feat/sport-2`. **Kritischer Pfad:** ja: Löschen (nicht gemachte Pläne) und die
Offline-Warteschlange (neue Trainings, Verschieben); keine Migration.

## Ziel

Enrico legt jedes Training über **ein** Blatt an: heute starten, morgen planen oder gestern
eintragen, für sich, für Nadja oder gemeinsam, leer oder als Kopie eines früheren Trainings, eines
Plans oder einer Vorlage. Danach steht er sofort auf der Trainingsseite. Der Kalender in Sport zeigt
seine Trainings und Sporttermine und plant per Tipp auf einen Tag. „Heute“ beantwortet „Was mache
ich jetzt?“. Gelöst, wenn er aus dem Kalender ein Training für morgen plant, heute ein früheres
Training übernimmt, ein vergangenes einträgt und alles in Kalender, Heute und Trainings sieht.

## Nicht-Ziele

- Die gemeinsame Seite mit Filter „Alle · Enrico · Nadja“ und „Mitmachen“ (0151). „Gemeinsam“ legt
  hier die verknüpften Trainings an wie 0143.
- Navigation, Tab-Leiste mit ⊕, Fortschritt, Übungen, Geräte und Einstellungen (0152); ⊕ ruft nur
  das Blatt dieser Spec.
- Die Mitschrift auf der Trainingsseite (0149).
- Automatisches Steigern beim Kopieren; gesteigert wird je Übung von Hand (Plan, Annahme 5).
- Zuhause-Termine in Sport anlegen oder ändern; das bleibt in Zuhause.

## Anforderungen

### Training starten

**REQ-001 — Ein Blatt „Training starten“.** ⊕, „Training starten“ auf Heute und Trainings, ein Tipp
auf einen Kalendertag und ein Termin öffnen dasselbe Blatt: Für, Tag (Heute · Morgen · Gestern ·
Datum …, umbrechend, nie abgeschnitten), Sportart (zuletzt genutzte zuerst und vorgewählt; auf dem
Handy höchstens sechs und „Mehr …“), Womit, Name. Der Knopf im Kopf heißt heute „Starten“, an einem
späteren Tag „Planen“, an einem früheren „Eintragen“; jeder öffnet sofort die neue Trainingsseite
(S-03, S-04). „Nachträglich eintragen“ und „Für später planen“ entfallen. Offline: offline
vollständig (Warteschlange, ADR-0024).

> Ersetzt durch 0155 (REQ-006): sechs Sportarten und „Mehr …“ auch am Desktop; vorgewählt ist der Plan von heute, sonst das letzte frühere Training, sonst „Leer“.

- AC-001: Angenommen das Blatt ist offen · Wenn ich „Morgen“ wähle · Dann heißt der Knopf „Planen“;
  bei „Gestern“ „Eintragen“, bei „Heute“ „Starten“
- AC-002: Angenommen „Laufen“ und „Morgen“ · Wenn ich „Planen“ tippe · Dann gibt es ein geplantes
  Laufen von morgen, und die Trainingsseite ist offen
- AC-003: Angenommen ein Datum mehr als ein Jahr voraus · Wenn ich es wähle · Dann ist es im
  Kalender nicht wählbar, und der Befehl lehnt es ab, ohne etwas zu speichern
- AC-004: Angenommen zuletzt Kraft, davor Laufen · Wenn ich das Blatt öffne · Dann ist Kraft
  vorgewählt und steht zuerst; ohne Trainings ist keine Sportart gewählt und der Knopf aus

**REQ-002 — Womit.** Für Sportarten mit Übungen: der Plan des Tages (heute auch überfällige eigene),
vorgewählt, wenn es einen gibt; „Früheres Training“ (je Name das neueste, neueste zuerst, drei und
„Alle früheren …“); „Vorlage“; „Leer“. Ein früheres Training oder eine Vorlage übernimmt Übungen und
Werte als offene Sätze (Regel 0148, REQ-013) und den Namen, solange er nicht von Hand geändert ist;
ein Plan wird geöffnet (heute auf heute verschoben). Offline: offline vollständig.

- AC-005: Angenommen „Push“ vom 8.12. und „Push“ vom 1.12. · Wenn ich Kraft wähle · Dann steht unter
  „Früheres Training“ einmal „Push · Mo 8.12. · 5 Übungen“
- AC-006: Angenommen ich wähle „Push“ mit „Bankdrücken 8 × 60 ✓“ · Wenn ich „Starten“ tippe · Dann
  hat das neue Training „Bankdrücken 8 × 60“ offen und heißt „Push“
- AC-007: Angenommen mein Plan „Oberkörper“ von gestern · Wenn ich das Blatt für heute öffne · Dann
  ist er vorgewählt; „Starten“ legt ihn auf heute und öffnet ihn, ohne ein zweites Training
- AC-008: Angenommen vier frühere Trainings mit verschiedenen Namen · Wenn ich das Blatt öffne ·
  Dann stehen drei da; „Alle früheren …“ zeigt alle vier; Laufen hat kein „Womit“

**REQ-003 — Für.** Ich · Nadja · Gemeinsam (nur mit mehr als einem Mitglied). „Nadja“ legt ihr
Training an, mit ihren Plänen und früheren Trainings; „Gemeinsam“ legt meins an und für jede andere
Person eine Kopie mit ihren eigenen letzten Werten in einer Gruppe (0143). Offline: offline
vollständig.

> Ersetzt durch 0155 (REQ-005): „Gemeinsam“ gibt den anderen ihre eigenen letzten Werte über „Mitmachen“, keine Kopie, kein „Plan folgt“.

- AC-009: Angenommen „Gemeinsam“ und „Push“ · Wenn ich „Starten“ tippe · Dann haben Enrico und Nadja
  je ein Training von heute in einer Gruppe, Nadjas Werte aus ihrem Verlauf; meins ist offen
- AC-010: Angenommen eine Person, die nicht (mehr) im Haushalt ist · Wenn ein Training für sie
  angelegt werden soll · Dann lehnt der Befehl ab, ohne etwas zu speichern

**REQ-004 — Termin des Tages.** _Ersetzt durch 0158 (REQ-005 bis REQ-007): immer ein Termin, „Ohne Termin“ entfällt._ Hat der gewählte Tag Sporttermine, zeigt das Blatt „Termin“ mit
ihnen und „Ohne Termin“, vorgewählt der Termin, von dem es geöffnet wurde, sonst der der Serie der
Vorlage oder des früheren Trainings, sonst der erste mit der Sportart des Trainings, sonst „Ohne
Termin“ (Entscheidung 12). Ohne Termine steht
dort nichts (S-16). Offline: offline vollständig.

- AC-011: Angenommen McFit 18:00 morgen · Wenn ich „Morgen“ wähle · Dann steht „Termin: McFit ·
  18:00 · Ohne Termin“ mit McFit gewählt; „Planen“ hängt das Training dort an
- AC-012: Angenommen ein Tag ohne Sporttermin · Wenn ich ihn wähle · Dann zeigt das Blatt keinen
  Abschnitt „Termin“

**REQ-005 — Am Tag sehen, was schon da ist.** Hat der gewählte Tag Trainings der gezeigten
Personen, die nicht unter „Womit“ stehen, listet das Blatt sie oben unter „An diesem Tag“; ein Tipp
öffnet die Seite. Offline: offline vollständig.

- AC-013: Angenommen Nadjas Tennis heute · Wenn ich das Blatt öffne · Dann steht „Tennis · Nadja ·
  gemacht“ unter „An diesem Tag“, ein Tipp öffnet es

### Kalender

**REQ-006 — Kalender zeigt Trainings und Sporttermine.** _Ersetzt durch 0158 (REQ-001, REQ-003): Sport zeigt den Kalender von Zuhause._ `/sport/kalender` hat „Woche“ (Liste je
Tag) und „Monat“ (Raster) mit ‹ › und „Heute“. Er zeigt gemachte Trainings (Punkt gefüllt) und
geplante (Punkt als Ring) in der Personenfarbe sowie Sporttermine aus Zuhause: Aktivitäten mit
Sportart **oder** mit Hantel-Symbol (eigenes oder das ihrer Art). Der Personenfilter (0137) wirkt;
„Nur Sport“ entfällt (S-01, S-09). Offline: offline vollständig (nur lesen).

- AC-014: Angenommen ein gemachtes Training am Fr und ein Plan am Sa · Wenn ich die Woche öffne ·
  Dann steht beides an seinem Tag, mit gefülltem bzw. Ring-Punkt
- AC-015: Angenommen „Bouldern“ (Hantel, ohne Sportart) am So und „Kino“ am Mo · Wenn ich die Woche
  öffne · Dann steht Bouldern am So, Kino nirgends
- AC-016: Angenommen Filter „Nur ich“ · Wenn ich den Kalender öffne · Dann fehlen Nadjas Trainings

**REQ-007 — Tippen im Kalender.** _Ersetzt durch 0158 (REQ-001, REQ-004)._ Ein Tipp auf einen Tag (Kopf der Woche, Zelle im Monat, auch auf
dem Handy) öffnet „Training starten“ mit diesem Tag; ein Tipp auf ein Training öffnet seine Seite;
ein Tipp auf einen Termin sein Fenster (Größe s) mit „Training starten“ / „planen“ / „eintragen“
auch ohne Sportart, „Aktivität“ nur, wenn es dort Trainings gibt, und „In Zuhause bearbeiten“
(S-10). Offline: offline vollständig.

- AC-017: Angenommen der Monat · Wenn ich auf den 18. tippe · Dann ist das Blatt mit „Do 18.12.“
  offen und der Knopf heißt „Planen“
- AC-018: Angenommen ein Termin „Bouldern“ ohne Sportart und ohne Trainings · Wenn ich ihn öffne ·
  Dann bietet sein Fenster „Training eintragen“ (vergangen) und keinen Knopf „Aktivität“

### Planen

**REQ-008 — „Nächstes Mal planen“.** Im ⋯ der Trainingsseite und am Ende der Seite. Ein Blatt
fragt nach dem Tag (vorgewählt der nächste Termin der Serie, sonst eine Woche nach dem späteren von
heute und dem Tag des Trainings) und dem Termin des Tages; „Planen“ legt eine Kopie mit denselben
Übungen und Werten als offene Sätze an, ohne Steigerung, und öffnet sie. Offline: offline vollständig.

- AC-019: Angenommen „Push“ heute mit „Bankdrücken 8 × 60 ✓, 8 × 62,5“ · Wenn ich „Nächstes Mal
  planen“ für Do 18.12. wähle · Dann gibt es „Push“ am 18.12. mit 8 × 60 und 8 × 62,5 offen
- AC-020: Angenommen ein Training eines ehemaligen Mitglieds · Wenn ich ⋯ öffne · Dann fehlt
  „Nächstes Mal planen“

**REQ-009 — Nicht gemacht.** _„Auf heute verschieben“: ersetzt durch 0158, REQ-009._ Ein geplantes Training, dessen Tag vorbei ist, steht auf Heute
unter „Nicht gemacht“ als „Oberkörper (Di)“ mit „Auf heute verschieben“ und „Löschen“ (Dialog); unter „Als
Nächstes“ und „Geplant“ steht es nicht mehr, in der Liste trägt es „nicht gemacht“. Quelle: Plan,
Annahme 1. Offline: offline vollständig (Warteschlange).

> Ersetzt durch 0155 (REQ-001): „Nicht gemacht“ ist nur ein Plan, der vor oder an seinem Tag zuletzt geändert wurde; ein Nachtrag ohne Haken heißt „eingetragen“.

- AC-021: Angenommen ein Plan von Di ohne Haken, heute Do · Wenn ich Heute öffne · Dann steht
  unter „Nicht gemacht“ „Oberkörper (Di)“; „Auf heute verschieben“ legt ihn auf heute ohne Termin
- AC-022: Angenommen derselbe Plan · Wenn ich „Löschen“ tippe · Dann fragt ein Dialog; erst
  „Löschen“ entfernt ihn, „Abbrechen“ lässt ihn stehen
- AC-023: Angenommen ein Plan von heute oder einer mit Haken von gestern · Wenn ich Heute öffne ·
  Dann steht er nicht unter „Nicht gemacht“

### Seiten

**REQ-010 — Heute als Werkzeug.** Reihenfolge: Nicht gemacht, Als Nächstes (eigene Pläne von heute
mit „Los“), „Training starten“ (beschriftet, Sportarten als Abkürzung), Woche bzw. Duell kompakt,
Zuletzt. „Neue Bestwerte“ und „Ziele“ nur, wenn es welche gibt; keine Timer-Chips (S-07). Offline:
offline vollständig.

> Ersetzt durch 0155 (REQ-002): oben „Training heute“ mit „Los“/„Weiter“, dann Nicht gemacht, „Als Nächstes“ ab morgen.

- AC-024: Angenommen keine Bestwerte und keine Ziele · Wenn ich Heute öffne · Dann gibt es keine
  Karte „Neue Bestwerte“, keine „Ziele“ und keinen Timer
- AC-025: Angenommen mein Plan von heute · Wenn ich „Los“ tippe · Dann ist seine Seite offen

**REQ-011 — Trainings.** Oben „Geplant“ (einmal, ab heute), dann „Vorlagen“ immer mit „Vorlage
anlegen“, dann der Verlauf nach Monaten (S-17). „Vorlage anlegen“ fragt Name und Sportart (mit
Übungen) und öffnet die neue Vorlage. Offline: offline lesend; „Vorlage anlegen“ nur online
(Vorlagen sind online, 0142).

> Ersetzt durch 0155 (REQ-003): „Geplant“ ab morgen; ein Training von heute steht unter seinem Monat.

- AC-026: Angenommen keine Vorlage · Wenn ich Trainings öffne · Dann steht „Vorlagen“ mit „Vorlage
  anlegen“; ohne Pläne fehlt „Geplant“, „Pläne“ gibt es nicht
- AC-027: Angenommen „Vorlage anlegen“ mit „Beine“ und Kraft · Wenn ich „Anlegen“ tippe · Dann ist
  die Seite der leeren Vorlage „Beine“ offen; ein leerer Name lässt den Knopf aus, offline auch

## Entscheidungen

1. **Womit ist eine Auswahl**, der Knopf im Kopf führt sie aus (DESIGN: Hauptaktion im Kopf). Ein
   Plan ist vorgewählt, sonst „Leer“; so reicht ein Tipp.
2. **„Gestern“** steht zusätzlich zu Heute und Morgen, weil Nachtragen der häufigste Fall ist (S-03).
3. **Ein Plan eines anderen Tages** wird nicht kopiert, sondern geöffnet; der Knopf heißt dann
   „Öffnen“. Für eine andere Person wird ihr Plan nur geöffnet, nie verschoben (0140, AC-012).
4. **Name** bleibt als Feld unten im Blatt (optional); er wird vom gewählten Womit gefüllt.
5. **„Gemeinsam“ mit Plan** öffnet meinen Plan und nimmt die anderen dazu wie „Nadja dazunehmen“
   (0143, `addTrainingPartner`).
6. **Nächstes Mal planen** kopiert nur das Training der Seite, nicht die Partner der Gruppe; mehr
   regelt 0151.
7. **„Nicht gemacht“** zeigt die Pläne der gezeigten Personen; „Auf heute verschieben“ ist eine
   Änderung des Tags wie jede andere (jedes Mitglied darf jedes Training ändern, 0111,
   Entscheidung 8), der Termin fällt weg (0140, Entscheidung 3).
8. **Kalender in Sport** _(Ersetzt durch 0158, Entscheidung 1.)_ ist eine eigene Seite statt der Zuhause-Seite im Lesemodus (0136, REQ-004):
   Trainings sind dort Einträge erster Klasse, Ziehen, Tageszeiten und Jahr braucht Sport nicht.
   „Jahr“ in der Adresse zeigt den Monat. Ersetzt 0136, REQ-004 (Ansicht „Nur Sport“) und den
   Tages-Klick der Zuhause-Seite.
9. **Hantel zählt als Sport** (S-09): eigenes Symbol oder das der Art; andere Symbole nicht.
10. **Handy-Monat:** Zellen zeigen Punkte statt Namen; Namen stehen in „Woche“ und unter „An
    diesem Tag“ im Blatt (REQ-005), damit der Tag-Tipp nie in einer Sackgasse endet.
11. Ersetzt: 0132 REQ-001 (Blatt mit „Starten“ und Nebenknöpfen), 0140 REQ-002 (eigenes Blatt
    „Training planen“), 0142 REQ-006 (Vorlage als Chips im Blatt), 0136 REQ-004/REQ-005 (Nur Sport,
    Aktivität immer), 0137 Heute-Reihenfolge, 0140 REQ-010 („Als Nächstes“ auch mit überfälligen).
12. **Termin vorwählen nur passend:** Ohne Termin der Serie wird nur ein Termin mit der Sportart des
    Trainings vorgewählt, sonst „Ohne Termin“. Ein Lauf soll nicht still an den McFit-Termin hängen
    (0140, Entscheidung 10 wählte den ersten).
13. **Sportart steht immer im Blatt.** Vorgewählt ist die verlangte, sonst die des Plans des Tages,
    sonst die zuletzt genutzte. „Womit“ bietet nur Pläne dieser Sportart an; ein Plan einer anderen
    steht unter „An diesem Tag“. So bleibt eine andere Sportart mit einem Tipp erreichbar (Selbsttest:
    mit einem Plan im Blatt war die Sportart verschwunden).
14. **„Nicht gemacht“ einmal:** Der Abschnitt heißt so, die Zeilen zeigen nur „Oberkörper (Di)“ –
    keine Doppelung (UX-Logik).

## Daten

- Keine Schemaänderung. Neue Trainings, Kopien und Verschieben gehen als ganzes Dokument durch die
  Warteschlange (`save_workout`), Löschen als `delete_workout` (Löschen gewinnt, außer
  „Rückgängig“).
- „Vorlage anlegen“ legt eine Zeile `workout_templates` mit leerer Übungsliste an (Diff-Pfad, online).

## Risiken

| Risiko                                                            | Gegenmaßnahme                                                                                                                                                                                | Test                               |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| „Löschen“ eines nicht gemachten Plans trifft ein anderes Training | Dialog nennt den Plan; gelöscht wird nur die id der Zeile                                                                                                                                    | e2e AC-022, Vitest `missedPlans`   |
| Training für eine Person außerhalb des Haushalts                  | `planTraining` prüft Mitglieder vor dem Einreihen; RLS und `save_workout`                                                                                                                    | Vitest AC-010 (api)                |
| Fremder Haushalt / abgemeldet verschiebt oder löscht              | unverändert: `save_workout`/`delete_workout` prüfen Mitgliedschaft (0111)                                                                                                                    | pgTAP der Trainings (bestehend)    |
| Ungültiger Tag (über ein Jahr) gelangt in die Warteschlange       | `planDateProblem` vor dem Einreihen; `isStartDay` sperrt im Kalender und im Blatt alle Tage außerhalb von einem Jahr zurück bis einem Jahr voraus (Security-Check: Adresse `tag=1900-01-01`) | Vitest AC-003, AC-017 `isStartDay` |
| Doppelte Trainings durch zweimal „Starten“                        | Blatt schließt beim ersten Tipp; ein Plan wird geöffnet, nicht kopiert                                                                                                                       | Vitest AC-007                      |
| Vorlage offline angelegt                                          | Knopf offline aus mit Hinweis; Diff-Pfad wirft ohne Netz                                                                                                                                     | e2e AC-027 (Knopf aus)             |

## Umsetzung

- [x] 1. Core: `startDay`, `startActionLabel`, `dayPlans`, `earlierTrainings`, `missedPlans`,
      `upcomingWorkouts` ab heute, Kalender-Tage, Hantel-Termine, Tag fürs nächste Mal
      (AC-001, AC-005, AC-007, AC-008, AC-014–AC-016, AC-021, AC-023)
- [x] 2. Api: `moveTrainingToToday`, `createWorkoutTemplate`; `planTraining` für jeden Tag
      (AC-002, AC-003, AC-009, AC-010, AC-027)
- [x] 3. Blatt „Training starten“ neu, Bearbeiten-Blatt nur noch für bestehende (AC-001–AC-013)
- [x] 4. Kalender Woche/Monat, Termin-Fenster (AC-014–AC-018)
- [x] 5. „Nächstes Mal planen“ (AC-019, AC-020)
- [x] 6. Heute und Trainings (AC-021–AC-027)
- [x] 7. e2e `rundgang-sport-0150.spec.ts`; alte e2e angepasst oder gelöscht
- [x] 8. Selbsttest Handy (Simulator) und Desktop, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot zuerst** (Ausgaben in `tmp/0150/`): Core `start.test.ts` ohne Umsetzung rot (Import fehlt),
  `workout-labels` 1 rot („geplant“ statt „nicht gemacht“), Api `commands-start` 4 rot / 5 grün
  vor `moveTrainingToToday` und `createWorkoutTemplate`, UI hohler `PersonDot` 1 rot, `isStartDay`
  (Security-Check) 1 rot – danach grün (Core `start`/`plan` 34, Api `commands-start` 9, UI 9).
- **`pnpm format:check && pnpm check`** grün (11.12., nach Rebase auf `feat/sport-2` mit 0149 und
  0152); `photos-remote` war einmal unter Last rot, allein und im zweiten Lauf grün.
  **`pnpm build:web`** Exit 0.
- **e2e** gegen eigenen Dev-Server (Port 8841), ohne volle Suite:
  - Sport-Build, Handy: alle Sport-Rundgänge grün (nach Rebase), außer `rundgang-sport-0110` (braucht
    beide Builds der vollen Suite) und 0136 „in Zuhause“ (braucht den Zuhause-Build und die Daten
    des ersten 0136-Tests). Desktop: 0132, 0140, vorlagen-0142, fortschritt-0137, ziele-0138,
    koerper-0133 grün.
  - Zuhause-Build (gleicher Port, danach): Kalender-Rundgänge 0021, Tag, Ziehen, Verschieben,
    Serie-Monat 0084, Kalendereintrag 0096, Geplant 0122 am Handy (32) und am Desktop (25) grün –
    der Sport-Modus ist aus dem Zuhause-Kalender entfernt; `glocke-0141` AC-007 grün.
  - Neu `rundgang-sport-0150` (Starten, Planen, Eintragen, früheres Training, Nächstes Mal,
    Kalender Woche/Monat, Nicht gemacht mit Dialog, Verschieben, Los, Vorlage anlegen).
  - Angepasst an das eine Blatt: 0111, 0132 (Start-Helfer auch für Desktop), 0136, 0140, 0143, 0148,
    0149, routen-0144, vorlagen-0142, timer-0131 (Pause von „Heute“ entfällt: Test „a rest with one
    tap“ gelöscht, Zirkel über ⋯ der Trainingsseite), fortschritt-0137 (Reihenfolge von Heute),
    ziele-0138 (keine leere Ziele-Karte mehr; Weg über „Fortschritt“ › „Ziele“).
- **Selbsttest:** iPhone-Simulator (iPhone Air, Safari) hell und dunkel: Heute, Kalender Woche und
  Monat, Tag-Tipp → Blatt mit „Eintragen“, Trainings. Desktop (Playwright 1440 px) hell und dunkel:
  Heute, Kalender Woche/Monat, Blatt aus dem Monat („Planen“), Trainings. Funde und Korrekturen:
  Sportart verschwand bei einem Plan im Blatt (Entscheidung 13), verschachtelte Knöpfe im
  Desktop-Monat (Tag-Tipp liegt jetzt hinter den Zeilen), Termin-Fenster blieb über der geöffneten
  Trainingsseite liegen und ein adressierter Termin wechselte nicht mehr den Haushalt (wie früher
  im Zuhause-Kalender ergänzt).
- **Security-Check** (11.12.): 0 kritisch/hoch/mittel; 1 niedrig (Tage ohne Untergrenze über die
  Adresse) behoben mit `isStartDay`; 2 Hinweise ohne Änderung (`starten=1` verschiebt den eigenen
  Plan wie seit 0136; `deleteWorkout` sendet den aktiven Haushalt – unverändert, löscht dann nichts).
