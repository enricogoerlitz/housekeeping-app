---
status: umgesetzt
datum: 2026-11-29
---

# 0072 — Nachtsicherung lädt Fotos nur noch wöchentlich

**Quelle:** Befund aus Spec 0071 (Nachweis): die Nachtsicherung lädt jede Nacht alle Fotos (~230 MB, mit
Vorschaubildern ~280 MB) aus Supabase, ~8 GB ungecachter Egress im Monat bei 5 GB Kontingent; Enrico, 29.11.2026.
**Kritischer Pfad:** ja: Infrastruktur (Sicherung).

## Ziel

Die Sicherung belastet das Egress-Kontingent von Supabase nicht mehr spürbar: die Datenbank wird weiter jede Nacht
gesichert, die Fotos nur noch sonntags, am Monatsersten und vor jeder Veröffentlichung.

## Nicht-Ziele

- Kein Cache und keine eigene Foto-Ablage in Azure (Optionen A und C, Entscheidung 1).
- Keine Änderung am Archivformat, an der Begleitdatei oder am Restore-Test.
- Videos bleiben ungesichert (Spec 0048, Entscheidung 1).

## Anforderungen

**REQ-001 — Fotos wöchentlich.** Die Nachtsicherung enthält die Fotos sonntags (UTC) und am Monatsersten; an den
übrigen Tagen hat ihr Archiv einen leeren Fotoordner. Jede Sicherung vor einer Veröffentlichung enthält die Fotos.
Quelle: Enrico, 29.11. (Option W). Offline: entfällt (Betrieb).

- AC-001: Angenommen es ist Sonntag · Wenn die Nachtsicherung läuft · Dann enthält ihr Archiv alle Fotos
- AC-002: Angenommen es ist Montag bis Samstag und nicht der Monatserste · Wenn die Nachtsicherung läuft · Dann lädt
  sie kein Foto aus Supabase, das Archiv hat einen leeren Fotoordner und die Begleitdatei zählt 0 Fotos
- AC-003: Angenommen es ist der Monatserste (Aufbewahrung 366 Tage) · Wenn die Nachtsicherung läuft · Dann enthält
  ihr Archiv alle Fotos
- AC-004: Angenommen eine Veröffentlichung startet · Wenn sie vorher sichert · Dann enthält diese Sicherung alle Fotos

## Entscheidungen

1. Option W statt eines verschlüsselten Actions-Caches (A) oder einer Azure-Ablage (C): der Security-Check fand für
   A einen hohen Befund (den Cache kann jeder Job auf `main`/`develop` schreiben und GitHub entpackt ihn vor jeder
   Prüfung im Job mit den Produktions-Secrets); C braucht eine neue Azure-Rolle. Enrico, 29.11.
2. Folge: ein Foto ist im schlimmsten Fall erst nach bis zu 7 Tagen gesichert. Bei einer Wiederherstellung kommt die
   Datenbank aus der neuesten Sicherung, die Fotos aus der neuesten Sicherung mit Fotos (Begleitdatei `photos > 0`).
3. Egress der Sicherung: etwa 5–6 volle Läufe im Monat (Sonntage, Monatserster, Veröffentlichungen) ≈ 1,5 GB statt
   ~8 GB.

## Daten

Keine neuen Daten. Entfällt: der tägliche Foto-Download.

## Risiken

| Risiko                                          | Gegenmaßnahme                                              | Test                    |
| ----------------------------------------------- | ---------------------------------------------------------- | ----------------------- |
| Monatssicherung (366 Tage) ohne Fotos           | Monatserster enthält immer Fotos                           | `paths.test.mjs` AC-003 |
| Wiederherstellung nimmt Fotos aus leerem Archiv | Runbook: Fotos aus der neuesten Sicherung mit `photos > 0` | Doku `betrieb.md`       |
| Release ohne aktuelle Fotos                     | Release-Sicherung enthält immer Fotos                      | `paths.test.mjs` AC-004 |

## Umsetzung

- [x] 1. `paths.mjs photos` (AC-001 – AC-004) und `backup.yml`: Fotos-Schritt nur bei `PHOTOS=true`
- [x] 2. `betrieb.md`: Egress-Abschnitt und Wiederherstellung der Fotos
- [x] Nachweis: `node --test scripts/backup/paths.test.mjs scripts/backup/workflows.test.mjs` (zuerst rot: 2), `pnpm
  test:scripts`, `actionlint` grün; Security-Check über den Diff: keine Befunde, ein Hinweis (gescheiterter
      Sonntagslauf → Neustart mit Präfix, im Runbook ergänzt)
- [ ] Nach dem ersten Sonntag im Log „Fotos heute nicht gesichert“ (werktags) und „Begleitdatei: … n Fotos“
      (sonntags) prüfen
