---
status: freigegeben
datum: 2026-12-06
---

# 0094 — „Wie war’s?“ fragt jeden offenen Besuch

**Quelle:** Enrico, 06.12.2026: „Auf der Übersicht werde ich nur nach Restaurants gefragt, ich will
auch nach Rezepten und Aktivitäten gefragt werden – und rückwirkend nach allem, was ich noch nicht
bewertet habe.“ Befund in Produktion (nur gelesen): „Wie war’s?“ (Spec 0079, REQ-001) sah nur die
letzten drei Tage und ließ einen Eintrag weg, sobald das Rezept oder die Aktivität selbst an dem Tag
oder später von Hand bewertet war (Spec 0079, Offene Frage 1 A). Restaurants bewertet kaum jemand
von Hand, darum blieben fast nur sie. Enrico hat am 06.12. Option A (Handbewertung zählt nicht) und
A (bis ein Jahr zurück) gewählt. **Kritischer Pfad:** nein (nur Anzeige aus dem Cache, Schreiben wie
bisher über `set_visit_rating`).

## Ziel

„Wie war’s?“ fragt jeden vergangenen Besuch eines Rezepts, Restaurants oder einer Aktivität, bei dem
ich dabei war und den ich noch nicht bewertet habe – auch rückwirkend.

## Nicht-Ziele

- Heute und spätere Tage: werden weiter erst ab dem nächsten Tag gefragt.
- Andere Regeln für „Wer isst mit?“, „Nicht gemacht“, Freitext und Reste (bleiben wie in 0011/0079).
- Datenbank, Sync und Durchschnitt (Spec 0079, REQ-003) bleiben unverändert.

## Anforderungen

**REQ-001 — Jeder offene Besuch.** „Wie war’s?“ fragt jeden Eintrag von gestern bis 365 Tage zurück,
bei dem ich dabei war und den ich als Besuch noch nicht bewertet habe – Rezepte, Sammlungen,
Restaurants und Aktivitäten, auch Termine einer Serie. Eine Bewertung am Rezept, Restaurant oder an
der Aktivität selbst („von Hand“) zählt nicht als Bewertung des Besuchs; sie steht nur als „Letztes
Mal ★ x“ daneben, „Passt so“ übernimmt sie mit einem Tipp. Ersetzt in Spec 0079 „die letzten drei
Tage“ (REQ-001) und Offene Frage 1 A. Offline: lesen offline vollständig, Bewerten nur online (wie
bisher).

- AC-001: Angenommen Lasagne war vor 30 Tagen geplant, ich war dabei und habe sie nicht bewertet ·
  Wenn ich heute die Übersicht öffne · Dann fragt „Wie war’s?“ nach Lasagne
- AC-002: Angenommen ein Eintrag liegt 366 Tage zurück · Wenn ich die Übersicht öffne · Dann wird er
  nicht gefragt
- AC-003: Angenommen ich habe Lasagne am Tag des Eintrags oder später am Rezept selbst bewertet (★ 4)
  · Wenn ich die Übersicht öffne · Dann fragt „Wie war’s?“ trotzdem nach diesem Mal Und daneben steht
  „Letztes Mal ★ 4“
- AC-004: Angenommen ich habe das Mal schon bewertet · Wenn ich die Übersicht öffne · Dann wird es
  nicht mehr gefragt (wie bisher)

**REQ-002 — Ältere Tage mit Datum.** Die Zeile nennt „gestern“, „vorgestern“, bis sechs Tage zurück
den Wochentag („Freitag“), davor Wochentag und Datum („Mo 16.11.“). Offline: offline vollständig.

- AC-005: Angenommen heute ist Montag, 23.11. · Dann heißt der 22.11. „gestern“, der 21.11.
  „vorgestern“, der 17.11. „Dienstag“ Und der 16.11. „Mo 16.11.“

## Entscheidungen

1. Grenze 365 Tage (Enrico, Option A): praktisch alles seit dem Start der App, und Serien-Termine
   bleiben endlich (eine Serie ohne Ende erzeugte sonst beliebig viele alte Termine).
2. Reihenfolge bleibt: jüngster Tag zuerst, im Tag nach Tageszeit (Spec 0011, AC-015).

## Daten

Keine Änderung an Tabellen, Sync oder Cache.

## Umsetzung

- [x] 1. `recapItems`: 365 Tage, Handbewertung zählt nicht (AC-001–004), Tests zuerst rot
- [x] 2. `recapDayLabel`: Datum ab sieben Tagen zurück (AC-005)
- [x] 3. `TodayRecap` lädt Einträge und Serien-Termine der 365 Tage
- [x] 4. Kommentare in e2e und Spec 0079 nachziehen

## Nachweis (06.12.2026)

- Rot zuerst: `pnpm --filter @housekeeping/core exec vitest run src/recap.test.ts` – 4 rot (AC-001–003,
  AC-005), danach `@housekeeping/core` 2735/2735 grün; `pnpm lint`, `pnpm typecheck` grün.
- e2e einzeln (`E2E_SKIP_RESET=1` nach `pnpm db:reset`): `rundgang-uebersicht-0057`, `-besuche-0079`,
  `-uebersicht`, `-haushalt`, `-uebersicht-serie-wischen-0082`, `-kalender-bewerten-0079`, `-ui-0031` grün.
- Angesehen (Playwright, Telefon 390 px und Desktop 1440 px, hell und dunkel): „Wie war’s?“ mit
  „14 von 14“, ältester Eintrag „Pho Saigon · Di 6.10.“ mit „Letztes Mal ★ 4“. Simulator nicht
  nötig: nur Inhalt und Text, keine Geste oder Tastatur.
