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

## Entscheidungen

1. Der Baum steht in einem kleinen Fenster (Popover am Desktop, Sheet am Handy) mit „Fertig“; jede
   Änderung gilt sofort.
2. Ein Monat in einem gewählten Jahr: Antippen wählt nur diesen Monat (das Jahr wird abgewählt) –
   einfach und vorhersehbar.
3. Die alte Adresse `zeitraum=2026-12` bleibt gültig (eine Wahl mit einem Monat).

## Daten

Keine Änderung an Tabellen oder Sync.

## Umsetzung

- [ ] 1. Core: Wahl parsen/serialisieren, filtern, Knopf-Text, Baum-Daten (AC-001–006)
- [ ] 2. UI: Baum mit Kästchen und Aufklappen, Handy und Desktop
- [ ] 3. e2e `rundgang-reisen-zeitraum-0100`
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`

## Nachweis
