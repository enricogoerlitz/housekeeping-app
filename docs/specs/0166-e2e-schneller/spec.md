---
status: umgesetzt
datum: 2026-12-21
---

# 0166 — e2e schneller

**Quelle:** Enrico, 20.12.2026: die e2e-Suite dauert zu lange und hält Veröffentlichungen auf;
Vorschlag vom 20.12. am 21.12. freigegeben. **Kritischer Pfad:** ja: Infrastruktur (Release-Pipeline).

## Ziel

Eine Veröffentlichung wartet nicht mehr eine halbe Stunde auf Tests, die auf demselben Stand
schon grün waren, und ein e2e-Lauf dauert etwa halb so lange wie bisher. Kein Schutz geht dabei
verloren: gelöscht wird nur, was ersetzt, doppelt oder nie ausgeführt ist.

## Nicht-Ziele

- Kein Test wird abgeschwächt; gelöscht wird nur, was ersetzt, doppelt oder nie ausgeführt ist (Entscheidung 4).
- Keine Parallelität innerhalb eines Shards: alle Tests teilen sich eine lokale Datenbank.
- Kein e2e auf Pull-Requests oder in der Vorschau (bleibt wie Spec 0031).

## Ausgangslage (Messung, Release-Lauf 50757326985)

1.062 Tests am Handy, 167 am Desktop, zusammen 96 Minuten Testzeit, sechs Shards. Der längste Shard
lief 25,5 Minuten, der kürzeste 13, weil Playwright nach Anzahl teilt, nicht nach Dauer; dazu
3,5–4 Minuten Vorbereitung je Shard. Die Veröffentlichung ließ die ganze Suite noch einmal laufen,
auch wenn sie auf demselben Stand von `develop` gerade grün war.

## Anforderungen

**REQ-001 — Shards nach Dauer.** Die Dateien werden nach gemessener Dauer auf acht Shards verteilt,
jede Datei in genau einen. Quelle: Messung. Offline: entfällt (CI).

- AC-001: Angenommen Dateien mit 100, 60, 50, 40 und 10 s · Wenn sie auf zwei Shards verteilt
  werden · Dann kommt die längste zuerst und jede in den Shard mit der bisher kürzesten Zeit
- AC-002: Angenommen eine neue Datei ohne Messwert · Wenn die Shards geplant werden · Dann zählt sie
  als Median der bekannten und steht in genau einem Shard; gleiche Eingabe gibt gleiche Shards
- AC-003: Angenommen `rundgang-wischen-0034.spec.ts` · Wenn ihr Filter gebaut wird · Dann wählt er
  nur diese Datei, nie eine mit längerem Namen
- AC-004: Angenommen das Protokoll eines grünen Laufs · Wenn `--update` es liest · Dann steht in
  `e2e/durations.json` je Datei die Summe der bestandenen Tests beider Projekte
- AC-005: Angenommen ein Shard ohne Datei · Wenn er läuft · Dann bricht er mit Fehler ab, statt die
  ganze Suite zu starten

**REQ-002 — Kein zweiter Lauf auf demselben Stand.** Die Veröffentlichung überspringt die Shards, wenn
ein von Hand gestarteter e2e-Lauf auf einem Commit mit genau diesem Baum grün war. Quelle: Vorschlag
20.12. Offline: entfällt.

- AC-006: Angenommen `develop` war mit `e2e.yml` grün und der Release-Merge hat denselben Baum · Wenn
  die Veröffentlichung läuft · Dann entfallen die Shards; sonst (anderer Baum, roter Lauf, Hotfix)
  laufen sie wie bisher

**REQ-003 — Runner-Pakete robust.** Eine Störung einer fremden Paketquelle auf dem Runner stoppt keinen
e2e-Lauf. Quelle: Lauf 50698487700 und 50778971392 (`packages.microsoft.com` 403). Offline: entfällt.

- AC-007: Angenommen eine Paketquelle ohne Bedarf antwortet mit 403 · Wenn die Browser-Bibliotheken
  installiert werden · Dann stehen nur Ubuntu-Quellen bereit, und ein Fehlschlag wird bis zu dreimal
  mit 20 s Abstand wiederholt

## Entscheidungen

1. Acht statt sechs Shards: etwa 11,7 Minuten Tests je Shard statt bis zu 25,5; die Runner-Minuten
   bleiben etwa gleich (8 × 15,5 statt 131 Minuten).
2. Nur von Hand gestartete Läufe der letzten 7 Tage zählen als Beleg, nie ein Aufruf aus einer
   Veröffentlichung; Vergleich über den Git-Baum, so dass Merge-Commit und `develop`-Spitze als gleich
   gelten. Runner-Abbild und datumsabhängige Tests stehen nicht im Baum, daher die Frist.
3. `e2e/durations.json` wird nicht bei jedem Lauf geschrieben; nach größeren Änderungen aus den
   Protokollen eines grünen Laufs neu erzeugt (`node scripts/ci/e2e-shards.mjs --update <logs>`).
4. Ausmisten (Freigabe 21.12.): Eine Prüfung aller 181 Dateien nach vier Gründen (ersetzt, doppelt,
   schon im Unit-Test, nie ausgeführt) fand nur 2,4 % der Testzeit, weil ältere Dateien bei jeder
   späteren Spec angepasst wurden. Gelöscht sind 25 laufende Tests (93 s) und 7 nie ausgeführte; die
   Belege je Test stehen in der PR. Nicht gelöscht: 7 Tests, die erst einen Umbau bräuchten (41 s), und
   die Desktop-Läufe ohne breitenabhängige Prüfung (etwa 90 s): sie prüfen bewusst das Desktop-Layout
   (Liste mit Seitenspalte statt Fenster, Kommentar in `playwright.config.ts`).

## Risiken

| Risiko                                                  | Gegenmaßnahme                                                                      | Test                    |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------- |
| Veröffentlichung ohne geprüften Stand                   | nur grüner Hand-Lauf mit identischem Baum; sonst volle Suite                       | Workflow-Test AC-006    |
| Übersprungene Shards zählen bei GitHub nicht als „grün“ | dann bleiben Sicherung und Auslieferung stehen: nichts wird ungeprüft ausgeliefert | erster Release-Lauf     |
| Datei fällt aus allen Shards                            | Plan deckt jede `*.spec.ts` genau einmal ab; leerer Shard bricht ab                | AC-002, AC-005          |
| Tests hängen von der Reihenfolge ab (andere Nachbarn)   | voller Lauf auf dem Zweig vor dem Merge                                            | `e2e.yml` auf dem Zweig |
| Token mit mehr Rechten                                  | `actions: read` nur für den Prüf-Job, keine Schreibrechte                          | Workflow-Test AC-006    |

## Umsetzung

- [x] 1. `scripts/ci/e2e-shards.mjs` mit Tests, `e2e/durations.json` aus Lauf 50757326985 (AC-001–AC-004)
- [x] 2. `e2e.yml`: acht Shards nach Dauer, leerer Shard bricht ab, Job „Schon grün?“ (AC-005, AC-006)
- [x] 3. `release.yml`: `skip-if-green`, `actions: read` (AC-006)
- [x] 4. Fremde Paketquellen entfernen, Installation mit drei Versuchen (AC-007)
- [x] Nachweis: `pnpm test:scripts`, voller `e2e.yml`-Lauf auf dem Zweig, `/security-check`, erste
      Veröffentlichung mit übersprungenen Shards

## Nachweis

- Rot zuerst: `e2e-shards.test.mjs` ohne Modul rot, `workflows.test.mjs` gegen die alten Workflows
  3 rot; danach `pnpm test:scripts` 468 grün.
- Suche nach dem gleichen Baum lokal gegen GitHub geprüft: Commit mit grünem Hand-Lauf → `green=true`,
  `develop` und ein roter Lauf → `green=false`.
- Simulation mit den Messwerten: acht Shards je 701–704 s.
- `/security-check` über den Diff: 0 kritisch/hoch/mittel; beide „niedrig“ behoben (Spec-Dateien auch
  in Unterordnern, Baum-Werte auf Format geprüft), Hinweis umgesetzt (7-Tage-Frist).
- Volle Läufe auf dem Zweig: 50770245712 (Reihenfolge-Abhängigkeit in 0071/0074 gefunden, behoben),
  50773923591 (Navigation in 0162, behoben); auf `develop` 50778971392 grün, Shards 14–20 min.
- Veröffentlichung v2026.12.16 (Lauf 50784559637): „Schon grün?“ fand den Lauf, Shards übersprungen,
  Sicherung und Auslieferung liefen; 17 statt etwa 40 Minuten.
- AC-007: Workflow-Test zuerst rot, dann grün (92).
