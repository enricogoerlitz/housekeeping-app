---
status: freigegeben
datum: 2026-12-07
---

# 0100 — Reisen: Zeitraum als Baum mit Mehrfachauswahl

**Quelle:** Enrico, Notizen vom 07.12.2026 („/reisen Zeitraum-Filter … Baumstruktur, oben Jahr,
aufklappbar, Monate, Mehrfachauswahl; meist wählt man Jahre“). **Kritischer Pfad:** nein.

## Ziel

Auf „Urlaub & Reisen“ wähle ich im Filter „Zeitraum“ ein oder mehrere Jahre, oder in einem
aufgeklappten Jahr einzelne Monate, und sehe die Reisen, die darin beginnen.

## Nicht-Ziele

- Ein Filter nach Überschneidung (wie bisher zählt der Monat des Starts, Spec 0030, AC-009).
- Freie Datumsbereiche („von … bis …“).

## Anforderungen

**REQ-001 — Baum mit Mehrfachauswahl.** „Zeitraum“ öffnet eine Liste der Jahre, in denen Reisen
beginnen (neueste oben), jedes zugeklappt; ein Jahr ist ein Kästchen (ganzes Jahr), sein Pfeil klappt
die Monate dieses Jahres mit Reisen auf, jeder ein Kästchen. Mehrere Jahre und Monate sind zugleich
wählbar; ein gewähltes Jahr schließt seine Monate ein. Der Knopf heißt „Alle Zeiträume“, „2026“,
„2025, 2026“ oder „3 Zeiträume“. „Alle Zeiträume“ leert die Wahl. Die Wahl steht in der Adresse
(`zeitraum=2025,2026-03`), Zurück und Neuladen behalten sie. Ersetzt Spec 0030, REQ-003 (ein
Zeitraum). Offline: offline vollständig.

- AC-001: Angenommen Reisen 2025 und 2026 · Wenn ich „Zeitraum“ öffne · Dann stehen „2026“ und „2025“
  zugeklappt da
- AC-002: Angenommen ich wähle „2025“ und „2026“ · Dann zeigt die Liste die Reisen beider Jahre Und der
  Knopf heißt „2025, 2026“
- AC-003: Angenommen ich klappe „2026“ auf und wähle „März“ · Dann zeigt die Liste nur die Reisen, die im
  März 2026 beginnen Und der Knopf heißt „März 2026“
- AC-004: Angenommen „2026“ ist gewählt · Wenn ich in „2026“ „März“ antippe · Dann ist nur noch „März
  2026“ gewählt (Entscheidung 2)
- AC-005: Angenommen die Adresse `zeitraum=2026,xyz` · Dann gilt nur „2026“ (Ungültiges fällt weg)
- AC-006: Angenommen eine Wahl ohne Treffer · Dann steht „Nichts in diesem Zeitraum.“ mit „Alle
  Zeiträume“

### Nachtrag Vorschau-Feedback 07.12.

- AC-007: Angenommen alle Monate mit Reisen von 2026 sind gewählt (oder das Jahr) · Dann ist das
  Kästchen von 2026 gefüllt mit Häkchen; nur einige Monate: gefüllt ohne Häkchen · Wenn ich dann auf
  2026 tippe · Dann ist bei „alle“ nichts von 2026 mehr gewählt, bei „einige“ das ganze Jahr

## Entscheidungen

1. Der Baum steht in einem kleinen Fenster (Popover am Desktop, Sheet am Handy) mit „Fertig“; jede
   Änderung gilt sofort.
2. Ein Monat in einem gewählten Jahr: Antippen wählt nur diesen Monat (das Jahr wird abgewählt) –
   einfach und vorhersehbar.
3. Die alte Adresse `zeitraum=2026-12` bleibt gültig (eine Wahl mit einem Monat).

## Daten

Keine Änderung an Tabellen oder Sync.

## Umsetzung

- [x] 1. Core: Wahl parsen/serialisieren, filtern, Knopf-Text, Baum-Daten (AC-001–006)
- [x] 2. UI: Baum mit Kästchen und Aufklappen, Handy und Desktop
- [x] 3. e2e `rundgang-reisen-zeitraum-0100`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`

## Nachweis

- Nachtrag 07.12. (AC-007): `trip-list.test.ts` erst rot, dann grün; e2e
  `rundgang-reisen-zeitraum-0100` einzeln grün.

- e2e einzeln (`E2E_SKIP_RESET=1`): `rundgang-reisen-zeitraum-0100` und der angepasste Fall in
  `rundgang-review-0002` – 13 bestanden (Handy und Desktop).

- Core (`packages/core/src/trip-list.ts`): `parseTripPeriods`/`tripPeriodsParam` (Liste in fester
  Reihenfolge, Ungültiges und Monate eines gewählten Jahres fallen weg), Filter über mehrere
  Zeiträume, `tripPeriodLabel`, `tripPeriodTree`, `tripPeriodChecked`, `toggleTripPeriod`
  (Entscheidung 2). `zeitraum` in `url-params.ts` nimmt jetzt eine Liste. Tests zuerst rot gezeigt
  (`vitest run src/trip-list.test.ts src/url-params.test.ts`: 11 rot), dann grün (87 grün). Die
  Tests zu Spec 0030 sind auf die Liste umgestellt; `tripPeriodOptions` ist durch den Baum ersetzt.
- UI: neues `Popover` in `packages/ui` (Panel am Knopf ab Tablet, kleines Sheet mit „Fertig“ am
  Handy; Test `popover.test.tsx` zuerst rot, dann 4 grün), `TripPeriodFilter` in
  `apps/app/src/features/trips/`. Knopf behält `trips-period`; Zeilen `trips-period-alle`,
  `trips-period-year-JJJJ` (Kästchen: `…-open`), `…-toggle`, `trips-period-month-JJJJ-MM`.
- Ansicht geprüft (Dev-Server, Demo-Haushalt): Handy 390×844 und Desktop 1440×900, hell und
  dunkel, zu, offen, Monat gewählt, zwei Jahre gewählt (`tmp/ui-verify/0100/`, lokal).
- e2e `e2e/rundgang-reisen-zeitraum-0100.spec.ts` (AC-001–006, eigener Haushalt, läuft am Handy
  und am Desktop) und die Anpassung in `rundgang-review-0002.spec.ts`: typgeprüft und gelintet,
  **noch nicht ausgeführt** (läuft mit der vollen Suite).
- `pnpm format:check && pnpm check` grün (alle 20 Tasks), `pnpm build:web` grün.
- Abweichung: Bei `zeitraum=2026,xyz` gilt nur „2026“, die Adresse behält „xyz“ aber bis zur
  nächsten Änderung der Wahl.
