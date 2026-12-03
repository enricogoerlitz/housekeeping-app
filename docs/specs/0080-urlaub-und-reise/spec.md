---
status: freigegeben
datum: 2026-12-03
---

# 0080 — Urlaub und Reise

**Quelle:** Enricos Anmerkung vom 03.12. (`tmp/TMP.md`); Konzept freigegeben am 03.12.. **Kritischer Pfad:** ja:
Migration, Verschieben von Aufgaben.

## Ziel

Wer zu Hause Urlaub hat, kann den Haushalt machen; wer verreist ist, nicht. Die App unterscheidet das, und an jeder
verschobenen Aufgabe steht, warum sie verschoben ist.

## Nicht-Ziele

- Kein Urlaubskonto, keine Resturlaubstage.
- Kein vollständiger Änderungsverlauf an Aufgaben: gezeigt wird das letzte Verschieben.
- Die Tabelle `trips` und der Begriff im Code heißen weiter „trip“.

## Anforderungen

**REQ-001 — Bereich heißt „Urlaub & Reisen“, Einträge haben eine Art.** Überall, wo der Bereich gemeint ist, steht „Urlaub & Reisen“
(Verwalten, Kalender, Titel, Agent). Beim Eintragen wählt man **Reise** („ihr seid weg“) oder **Urlaub** („frei, aber
zu Hause“); der Streifen im Kalender nennt die Art. Vorhandene Einträge sind Reisen. Schreiben nur online.

- AC-001: Angenommen Verwalten · Wenn Enrico „Urlaub & Reisen“ öffnet und „Eintragen“ wählt · Dann steht die Auswahl Reise/Urlaub
  oben, „Reise“ ist vorgewählt
- AC-002: Angenommen ein Eintrag von vor der Umstellung · Wenn Enrico ihn öffnet · Dann ist er eine Reise und wirkt wie
  bisher

**REQ-002 — Nur Reisen verschieben Aufgaben.** Urlaub ändert an Fälligkeit, Vertretung und Hinweisen nichts. Dasselbe
gilt, wo Reisen sonst wirken: „Woche füllen“, Warnung beim Einplanen, Ruhe der Mitteilungen. Offline vollständig
(gerechnet auf dem Gerät).

- AC-003: Angenommen „Bad putzen“ ist am Fr 11.12. fällig und fest bei Enrico · Wenn er 7.–13.12. Urlaub einträgt · Dann
  bleibt sie am 11.12. bei ihm
- AC-004: Angenommen dasselbe als Reise · Wenn er sie einträgt · Dann ist sie am Mo 14.12. fällig
- AC-005: Angenommen Urlaub 7.–20.12. und darin Reise 10.–13.12. · Wenn die Aufgabe am 11.12. fällig ist · Dann zählt die
  Reise: fällig am 14.12.

**REQ-003 — Warum verschoben?** An einer verschobenen Aufgabe (Liste, Kalender, Fenster) steht der Grund. Durch eine
Reise: „Verschoben von Fr 11.12.: Enrico ist auf Reise bis So 13.12.“, mit Absprung zur Reise. Von Hand: „Verschoben
von Fr 11.12. (Nadja, Mi 9.12.)“, am Tag des Verschiebens „(Nadja, heute)“. In einer Liste nennt die Zeile zuerst den
neuen Tag: „Sa 12.12. · verschoben von Fr 11.12. (Nadja, heute)“, „Mo 14.12. · verschoben von Fr 11.12. (Enrico auf
Reise)“, und nur „(Reise)“, wenn der ganze Haushalt weg ist (das sagt die Seite schon; geändert: Review 03.12., Funde 4
und 22). Beides zugleich: beide Zeilen. Vertretung wegen einer Reise nennt ebenfalls den
Grund. Offline lesend.

- AC-006: Angenommen AC-004 · Wenn Nadja die Aufgabe öffnet · Dann steht dort der Reise-Grund mit beiden Daten
- AC-007: Angenommen Nadja wählt „Später“ → „Morgen“ · Wenn Enrico die Aufgabe ansieht · Dann stehen altes Datum, Nadja
  und der Tag des Verschiebens da
- AC-008: Angenommen die Aufgabe wird erledigt oder zurück auf den alten Tag gelegt · Wenn sie wieder erscheint · Dann ist
  der Grund weg

**REQ-004 — Packliste nur für Reisen.** Urlaub zeigt keine Packliste. Wird eine Reise mit Packliste zu Urlaub, bleibt
die Packliste gespeichert und erscheint wieder, sobald es eine Reise ist. Offline lesend.

- AC-009: Angenommen eine Reise mit Packliste · Wenn Enrico sie auf Urlaub und wieder auf Reise stellt · Dann ist die
  Packliste unverändert

## Konzept

- Keine neue Tabelle, nur eine Spalte `trips.kind` (`trip` oder `holiday`, Vorgabe `trip`): vorhandene Zeilen bleiben Reisen, die Migration rechnet nichts um.
- Das Verschieben durch Reisen wird heute **berechnet, nicht gespeichert**. Das bleibt so, dadurch ist der Grund immer
  richtig: löscht man die Reise, springt die Aufgabe zurück und der Grund verschwindet. An einer Stelle
  (`isOnTrip`) zählt künftig nur die Art „Reise“.
- Das Verschieben **von Hand** überschreibt heute nur das Datum. Neu sind drei Spalten an der Aufgabe: ursprüngliches
  Datum, wer, wann. Die Datenbank setzt sie selbst, der Client kann niemand anderen eintragen.

## Entscheidungen

1. Der Bereich heißt „Urlaub & Reisen“, die Arten „Reise“ und „Urlaub“ (Enrico, 03.12.: A).
2. Vorgewählt ist „Reise“: sie wirkt stärker und entspricht allen heutigen Einträgen.
3. Wird mehrmals von Hand verschoben, bleibt das erste ursprüngliche Datum, Person und Tag sind die letzten.
4. Ältere App-Versionen kennen die Art nicht und behandeln Urlaub als Reise, bis sie neu laden. `min_app_version` wird
   dafür nicht gehoben.
5. „Reise“ als Aktivitätsart (Flugzeug-Symbol) bleibt, sie ist etwas anderes.

## Daten

`trips.kind`; `chores.postponed_from`, `postponed_by`, `postponed_at`, nur per Trigger gesetzt, nicht in der Liste
erlaubter Felder von `apply_changes`. Personenbezogen: wer verschoben hat, sichtbar für den Haushalt; beim Verlassen
des Haushalts wird die Person geleert. Für „Rückgängig“ merkt sich der Verlaufseintrag den Stand davor
(`chore_events.prev_postponed_*`) und bei einer erledigten einmaligen Aufgabe deren ID (`prev_chore_id`).

## Risiken

| Risiko                                              | Gegenmaßnahme                                          | Test         |
| --------------------------------------------------- | ------------------------------------------------------ | ------------ |
| Wechsel der Art verschiebt Aufgaben unbemerkt       | Hinweis nach dem Speichern, wenn sich etwas verschiebt | Core-Test    |
| Jemand trägt eine andere Person als Verschieber ein | Trigger nimmt `auth.uid()`, kein Schreibrecht          | pgTAP        |
| Fremder Haushalt, anon                              | RLS wie heute                                          | pgTAP        |
| `complete_chore` löst das Verschieben-Merkmal aus   | Funktion leert die Spalten ausdrücklich                | pgTAP AC-008 |

Sicherheitsprüfung über den Diff (Zugriff, Eingaben, Geheimnisse, Datenschutz, 03.12.): kein Befund ab „niedrig“.
Hinweise, bewusst so:

- `chores_mark_postponed` unterscheidet über `current_user`, ob ein Mitglied selbst schreibt oder eine
  Domänenfunktion (Muster wie bei `packing_items`). Schlägt das je fehl, fehlt ein Grund; gefälscht werden kann keiner,
  weil niemand Schreibrecht auf die Spalten hat.
- `prev_chore_id` hat keinen Fremdschlüssel (die Aufgabe ist dann gelöscht). `remove_chore_event` sucht sie nur im
  eigenen Haushalt.

## Offene Fragen

- OFFEN: „Rückgängig“ nach mehrmaligem „Später“ zählt als Verschieben der Person, die es tippt (Entscheidung 3: Person und
  Tag sind die letzten). Der erste Tag bleibt richtig; liegt der alte Tag wieder an, ist der Grund weg.
- OFFEN: Jede Datumsänderung von Hand zählt, auch „Nächstes Mal“ im Formular und ein früherer Tag. Ein neuer Rhythmus
  zählt nicht.
- OFFEN: Der Streifen nennt die Art auch vor einer Notiz wie „Urlaub Mallorca“ („Reise · Urlaub Mallorca“); steht die
  Art schon in der Notiz („Dienstreise Hamburg“), nicht doppelt.
- OFFEN: In den schmalen Spalten der Woche (Desktop) steht ein Wecker-Symbol, der Grund kommt beim Zeigen und im
  Fenster der Aufgabe; am Handy und im Tages-Fenster steht er ausgeschrieben.
- OFFEN: Ohne eigenen Tag wartet eine fast fällige flexible Aufgabe: „Wartet: Enrico ist auf Reise bis …“.

## Umsetzung

- [x] 1. Migration, Trigger, pgTAP, Sync-Felder (`db-change`)
- [x] 2. Core: Art in `trips.ts`, Aufgaben, „Woche füllen“, Hinweise (AC-003–AC-005)
- [x] 3. Oberfläche und Texte, Agent-Instruktion, Glossar (AC-001, AC-002, AC-009)
- [x] 4. Gründe an Aufgaben (AC-006–AC-008)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`, `/security-check`

## Nachweis (03.12.2026)

- Rot gezeigt: `holidays_and_postponed_chores.test.sql` (Spalte fehlt, 0 von 53), 11 Core-Tests und `chore-reasons`, 5
  Backend-Tests. Danach grün.
- `pnpm exec supabase test db`: 68 Dateien, 3005 Tests grün; Migration lokal nur mit `migration up` angewendet.
- `pnpm format:check && pnpm check && pnpm build:web` grün.
- Dev-Server, Desktop 1440×900 hell und Handy-Viewport 390×844 dunkel mit einer eigenen Testaufgabe (Fr 11.12., fest bei
  Enrico): AC-001, AC-003, AC-006 bis AC-009, „Zur Reise ›“, Hinweis „Reise geändert · 1 Aufgabe verschiebt sich“.
- e2e `rundgang-urlaub-reise-0080.spec.ts` (eigener Haushalt, `E2E_SKIP_RESET=1`) grün. Die übrigen e2e-Dateien sind nur auf die
  neuen Texte angepasst und laufen in der Suite vor dem Release.
- Core/pgTAP/Backend: AC-002 bis AC-009, fremder Haushalt, abgemeldet, gefälschtes `postponed_by`, ungültige Art.
- Kein neuer `CACHE_VERSION`, kein `min_app_version`, kein Foundry-Agent deployt (die Pipeline übernimmt das).
