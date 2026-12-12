---
status: umgesetzt
datum: 2026-12-12
---

# 0160 — Sport: jede Aktivität wählen, „Training hinzufügen“ in Zuhause, Demo-Daten der Vorschau

**Quelle:** Enricos Rückmeldung nach dem Release am 12.12.2026. Baut auf 0158. **Kritischer Pfad:**
nein (keine Migration, kein Sync, keine Rechte; Offline-Regeln aus 0158 bleiben). Der Vorschau-Seed
ist Betriebs-Code, aber nur Testdaten.

## Ziel

In „Training starten“ lässt sich unter „Neuer Termin“ jede Aktivität des Haushalts wählen, auch
„McFit“ ohne Termin an dem Tag; Zuhause hängt ein Training mit einem Knopf an einen Eintrag; die
Vorschau zeigt Sport mit Leben.

## Nicht-Ziele

- Eine Suche in Sport über mehrere Datenarten; nur ein Namensfilter für Aktivitäten.
- „Training hinzufügen“ in der Sport-App (dort gibt es „Training starten“, „Noch ein Training“).
- Demo-Daten lokal oder im e2e-Seed.

## Anforderungen

**REQ-001 — Jede Aktivität im Start-Blatt.** Unter „Neuer Termin“ stehen alle Aktivitäten des
Haushalts: zuerst die mit der gewählten Sportart, dann andere Sport-Aktivitäten, dann alle übrigen,
je nach Name; ab 9 Aktivitäten ein Feld „Aktivität suchen“ (Namensfilter, eine bereits gewählte
bleibt sichtbar); „Neue Aktivität“ bleibt. Hat die gewählte Aktivität keine Sportart, bekommt sie
die des Trainings (Entscheidung 2). Offline: wie 0158 (neuer Termin nur online).

- AC-001: Angenommen „Kino“ ohne Sportart · Wenn ich „Training starten“ am Tag ohne Kino-Termin öffne
  und „Neuer Termin“ wähle · Dann ist „Kino“ unter „Aktivität“ wählbar
- AC-002: Angenommen 9 Aktivitäten · Wenn ich „McF“ in „Aktivität suchen“ tippe · Dann bleibt nur
  „McFit“ (und „Neue Aktivität“)
- AC-003: Angenommen ich wähle „Kino“ mit Sportart Kraft und starte · Wenn der Termin angelegt ist ·
  Dann hat „Kino“ die Sportart Krafttraining und das Training hängt am neuen Termin
- AC-004: Angenommen „McFit“ hat Krafttraining · Wenn ich dort ein Kardio-Training anlege · Dann
  behält „McFit“ seine Sportarten

**REQ-002 — „Training hinzufügen“ in Zuhause.** Im Fenster eines Eintrags oder Termins einer
Aktivität (ab heute, jede Aktivität, Entscheidung 3) steht „Training hinzufügen“. Es öffnet ein
kleines Blatt: Für (Ich / Nadja / Gemeinsam), Sportart (die der Aktivität vorbelegt), Womit
(„Leer“ oder eine Vorlage der Sportart). „Hinzufügen“ legt ein geplantes Training an diesem Eintrag
an; es steht danach im Abschnitt „Training“, ein Tipp öffnet Sport. Hat die Aktivität keine
Sportart, bekommt sie die des Trainings. Offline: aus, mit dem Hinweis „Offline – zum Bearbeiten
brauchst du Netz“.

- AC-005: Angenommen „McFit“ morgen in Zuhause · Wenn ich „Training hinzufügen“, Vorlage „Push“ und
  „Hinzufügen“ wähle · Dann steht „Ich · Push · geplant“ im Fenster mit den Übungen der Vorlage
- AC-006: Angenommen ein vergangener Eintrag · Dann gibt es keinen Knopf „Training hinzufügen“
- AC-007: Angenommen offline · Dann ist „Hinzufügen“ aus und nennt den Hinweis
- AC-008: Angenommen „Kino“ ohne Sportart · Wenn ich dort ein Training hinzufüge · Dann hat „Kino“
  die Sportart des Trainings

**REQ-004 — Reihenfolge der Sportarten.** Jede Liste von Sportarten im Start-Blatt, in „Training
hinzufügen“ und im Bearbeiten-Blatt beginnt (nach den Sportarten der Aktivität) mit Krafttraining,
Laufen, Functional (ohne Geräte), Bouldern, danach der Rest des Katalogs; Bouldern steht ohne „Mehr …“.
`orderSportKeys` in Core. Die schnellen Starts auf „Heute“ bleiben „zuletzt benutzt“.

- AC-011: Angenommen alle Sportarten · Dann sind die ersten vier Krafttraining, Laufen, Functional,
  Bouldern, danach der Katalog; die Sportart der Aktivität steht vorn

**REQ-005 — Bouldern in „Training hinzufügen“.** Für eine Aktivität wie „Berta Block“ (Sportart
Bouldern) ist Bouldern vorbelegt und änderbar; „Leer“ legt ein leeres geplantes Bouldern-Training am
Eintrag an (Bouldern hat keine Vorlagen).

- AC-012: Angenommen „Berta Block“ mit Sportart Bouldern · Wenn ich „Training hinzufügen“ und
  „Hinzufügen“ tippe · Dann steht „Ich · Bouldern · geplant“ im Fenster, ohne Übungen

**REQ-003 — Demo-Daten für Sport in der Vorschau.** Der Vorschau-Seed („Enrico & Nadja“) enthält:
die Aktivität „McFit“ (Krafttraining, Kardio) und „Laufen im Park“, 14 Trainings (Push, Pull,
Beine, zweimal Laufen) der letzten vier Wochen mit Übungen, Sätzen, Plan-Werten und Abhakzeiten,
ein gemeinsames Beine-Training, Trainings für heute und morgen an McFit-Einträgen (morgen
gemeinsam), drei Vorlagen, acht Gewichtseinträge, Körperprofile und zwei Ziele. Alle Daten sind
relativ zum Lauf des Seeds. Lokaler Seed und e2e bleiben unverändert.

- AC-009: Angenommen die Vorschau ist zurückgesetzt · Dann zeigen Heute, Trainings, Kalender,
  Fortschritt und Übungen Daten, und heute und morgen stehen geplante Trainings an McFit
- AC-010: Angenommen der Seed wird an zwei Tagen erzeugt · Dann ist das SQL gleich; `seed.sql`
  enthält keine Trainings

## Entscheidungen

1. **Suche:** ein Namensfilter ab 9 Aktivitäten statt eines eigenen Pickers; die Chips bleiben das
   Muster des Blatts (Empfehlung, Enrico gab nichts vor).
2. **Sportart übernehmen:** eine Aktivität ohne Sportart bekommt die des Trainings (bestehender
   Schreibweg `updateActivity`), damit sie danach als Sport zählt und im Sport-Kalender erscheint
   (Empfehlung bestätigt: Enrico „dann wird sie eingeplant und das Training angehängt“).
3. **Knopf für jede Aktivität** (nicht nur Sport), ab heute; für vergangene Tage trägt man in Sport ein
   („Training eintragen“).
4. **Demo-Daten nur im Vorschau-Seed** (`withSportDemo` in `preview-seed.sql`); `doneAt` in den
   Sätzen wird per SQL relativ zum Lauf gesetzt (Platzhalter, der durch `now()` ersetzt wird), Ziele
   starten am Montag der Woche vor drei Wochen (SQL, tagesunabhängig).

## Risiken

Keine kritischen Pfade berührt. Nur der Vorschau-Seed ändert sich; er läuft nur nach dem Reset der
Vorschau (`preview.yml`).

## Aufgaben

- [x] 1. Core: `activityChoices` mit allen Aktivitäten und Filter, `sportKeysForTraining` (AC-001–AC-004)
- [x] 2. API: `addTrainingEntry` mit `sportKey`, `addTrainingToEntry` (AC-003–AC-005, AC-008)
- [x] 3. Start-Blatt: Filterfeld, alle Aktivitäten (AC-001, AC-002)
- [x] 4. Zuhause: „Training hinzufügen“ in Fenster und Terminfenster (AC-005–AC-007)
- [x] 5. Reihenfolge der Sportarten: `orderSportKeys`, `startSportKeys` (AC-011, AC-012)
- [x] 6. Seed: `sport-demo.ts`, `relativeDoneAt`, Vorschau-SQL neu erzeugt (AC-009, AC-010)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`; Selbsttest

## Nachweis

- Rot zuerst: `calendar-link.test.ts` 3 Fehler, danach 32 grün; `commands-one-calendar.backend.test.ts`
  2 Fehler (`addTrainingToEntry` fehlte, Sportart wurde nicht übernommen), danach 9 grün.
- Vorschau-Seed lokal in einer Transaktion gegen die lokale DB geladen und zurückgerollt: 16 Trainings
  (11 Kraft erledigt, 2 Laufen, 3 geplant), 3 Vorlagen, 8 Gewichte, 2 Ziele, `doneAt` relativ.
- Selbsttest (Screenshots `tmp/0160/shots/`): Start-Blatt Desktop mit „Spieleabend“ (ohne Sportart) wählbar
  und neuer Reihenfolge; Zuhause Desktop: Fenster von „Eislaufen“ mit „Training hinzufügen“, Blatt mit
  Bouldern vorn; „Berta Block“ (Bouldern) → leeres geplantes Training, in der DB mit Verweis; Zuhause
  iPhone dunkel (Fenster und Blatt). Testdaten gelöscht. Die Demo-Daten selbst nur per SQL geprüft
  (lokale DB unangetastet), nicht in der App gesehen: das zeigt erst der Vorschau-Lauf.
