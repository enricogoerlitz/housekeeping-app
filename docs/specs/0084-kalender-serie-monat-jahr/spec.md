---
status: freigegeben
datum: 2026-12-05
---

# 0084 — Serientermine in Monat und Jahr

**Quelle:** Enricos Fehlermeldung vom 05.12.2026. **Kritischer Pfad:** nein (kein Schema, nur
Anzeige aus dem Cache).

## Ziel

Eine Aktivität als Serie stand in der Woche, aber nicht im Tages-Fenster von Monat und Jahr und
nicht als Punkt im Jahr. Enrico hielt die Serie deshalb für nicht gespeichert und legte sie
mehrfach an. Danach zeigen Monat und Jahr die Termine einer Serie genau wie die Woche: als
Markierung am Tag und in der Liste des Tages, den man antippt.

## Nicht-Ziele

- Die Reihenfolge der Einträge innerhalb einer Tageszeit (Spec 0085).
- Doppelte Serien erkennen, zusammenführen oder beim Anlegen warnen.
- Änderungen an Serienregeln, Ausnahmen oder am Datenmodell.

## Befund

- Der Monat (Punkte auf dem Handy, Zeilen am Desktop) las schon die Tage mit Terminen der Serien
  (`dayEntries`, Spec 0041) und war richtig.
- Das Tages-Fenster von Monat und Jahr (`day-panel.tsx`) und die Punkte des Jahres
  (`year-view.tsx`) lasen nur die gespeicherten Einträge (`data.entries`), ohne die berechneten
  Termine der Serien. Ein Tag nur mit Serientermin zeigte deshalb „Noch nichts geplant“.
- Der angetippte Tag selbst stimmt: Titel und Wochenleiste des Tages-Fensters zeigen den gewählten
  Tag, nicht heute (geprüft im roten e2e-Lauf). Der Eindruck „zeigt den falschen Tag“ kam vom
  fehlenden Serientermin.

## Anforderungen

**REQ-001 — Monat markiert Serientermine.** Jeder Tag mit einem Termin einer Serie trägt im Monat
die Markierung seiner Art, wie ein einzelner Eintrag. Quelle: Enrico 05.12. Offline: offline
vollständig (aus dem Cache).

- AC-001: Angenommen „Sport“ ist eine Serie montags und donnerstags vom 04.01. bis 18.02.2027 · Wenn ich den Februar 2027 im Monat öffne · Dann tragen der 1., 4., 13., 15. und 18. Februar die Markierung „Aktivität“ Und der 8., 11. und 22. Februar nicht

**REQ-002 — Jahr markiert Serientermine.** Die Punkte des Jahres stehen auf allen Tagen mit
Eintrag oder Serientermin, auch wenn die Serie vor dem sichtbaren Monat begann. Quelle: Enrico
05.12. Offline: offline vollständig.

- AC-002: Angenommen dieselbe Serie · Wenn ich das Jahr 2027 öffne · Dann steht ein Punkt am 4. und 7. Januar und am 1., 13. und 18. Februar

**REQ-003 — Tages-Fenster zeigt den angetippten Tag mit seinen Terminen.** Ein Tipp auf einen Tag in
Monat oder Jahr öffnet das Tages-Fenster genau dieses Tages mit allen Einträgen und Serienterminen
wie in der Woche. Quelle: Enrico 05.12. Offline: offline lesend (Hinzufügen braucht Netz, wie
bisher).

- AC-003: Angenommen dieselbe Serie · Wenn ich im Monat oder Jahr den 15. Februar antippe · Dann zeigt das Tages-Fenster „Mo 15. Februar“ mit „Sport (Halle)“ am Abend

**REQ-004 — Ende und Beginn der Serie.** Vor dem Beginn und nach dem Ende einer Serie gibt es weder
Markierung noch Termin. Offline: offline vollständig.

- AC-004: Angenommen die Serie endet am 18.02.2027 · Wenn ich den 22. Februar antippe · Dann zeigt das Tages-Fenster „Noch nichts geplant“ Und der Tag trägt weder Markierung noch Punkt

**REQ-005 — Ausnahmen.** Ein abgesagter Termin lässt seinen Tag leer, ein verschobener steht nur
auf seinem neuen Tag. Offline: offline vollständig.

- AC-005: Angenommen der 08.02. ist abgesagt und der 11.02. auf den 13.02. verschoben · Wenn ich den 8., 11. und 13. Februar antippe · Dann sind der 8. und 11. leer Und der 13. zeigt „Sport (Halle)“ Und nur der 13. trägt Markierung und Punkt

**REQ-006 — Einzeleintrag und Serie am selben Tag.** Beide stehen im Tages-Fenster, und die
Markierung zählt beide. Offline: offline vollständig.

- AC-006: Angenommen am 04.02.2027 steht zusätzlich „Sport (Lauf)“ am Vormittag · Wenn ich den 4. Februar antippe · Dann zeigt das Tages-Fenster „Sport (Lauf)“ am Vormittag und „Sport (Halle)“ am Abend Und der Tag heißt für Screenreader „… 2 Aktivitäten“

## Entscheidungen

1. Das Tages-Fenster nimmt dieselben Einträge des Tages wie Woche und Monat (`dayEntries`); die
   Punkte des Jahres kommen aus einer reinen Funktion `plannedDays` in `packages/core`. So gibt es
   eine Quelle für „was steht an diesem Tag“.
2. Doppelt angelegte Serien in der Produktion bleiben unangetastet; Enrico erkennt sie nach dem Fix
   als doppelte Zeilen am selben Tag und löscht sie im Serientermin über „Serie löschen“.

## Daten

Nur gelesen: Einträge, Serien und Ausnahmen aus dem Cache. Keine Schema-Änderung.

## Umsetzung

- [x] 1. `plannedDays` in `packages/core` mit Tests (AC-002, AC-004, AC-005, AC-006)
- [x] 2. Jahr: Punkte aus `plannedDays`, Tages-Fenster aus `dayEntries` (AC-002, AC-003)
- [x] 3. e2e `rundgang-kalender-serie-monat-0084` (Handy: Monat und Tages-Fenster; Desktop: Jahr
      und Tages-Fenster), eigener Haushalt, wird gelöscht (AC-001 bis AC-006)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- Rot zuerst: `vitest run src/activity-series.test.ts` 4 × „plannedDays is not a function“; e2e
  rot auf dem Handy (Tages-Fenster „15. Februar“ ohne Serientermin, Titel aber richtig) und am
  Desktop (kein Punkt am 4. Januar).
- Grün: Unit 30/30, `E2E_SKIP_RESET=1 pnpm e2e rundgang-kalender-serie-monat-0084` 2/2,
  `rundgang-kalender-tag` 8/8.
- Selbst angesehen auf dem Dev-Server: Desktop 1440 × 900 und Handy 390 × 844, hell und dunkel,
  Monat mit Tages-Fenster am 4. Februar und Jahr mit Punkten und Tages-Fenster am 13. Februar.
