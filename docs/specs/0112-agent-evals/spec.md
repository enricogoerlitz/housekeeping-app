---
status: umgesetzt
datum: 2026-12-10
---

# 0112 — Testfälle für den AI Agent

**Quelle:** Konzept „KI-Agent – Überarbeitung“ vom 10.12.2026 (Baustein B9, Katalog §5, Schritt 1) mit
Enricos Entscheidungen vom selben Tag (E4: Evals im Repo, lokal auf Abruf; E5: keine Sammlungen, dafür freie
Ideen im Chat). Anlass: Fehlerliste #1–#9 und die Chat-Analyse 25dc (Focaccia). **Kritischer Pfad:** nein
(keine App-Änderung, keine Migration); der Runner legt Testdaten an und löscht sie, deshalb unten eine kurze
Risikotabelle.

## Ziel

Ob eine Änderung den AI Agent besser oder schlechter macht, zeigen bisher nur Einzelfälle in der Vorschau. Ein
fester Katalog echter Aufgaben (Bahnticket einplanen, Focaccia in sechs Runden, Curry bei drei Currys …) läuft
auf Abruf gegen den echten lokalen Agenten, mehrmals je Fall, und sagt je Fall „bestanden“ oder welche Prüfung
scheiterte. Jede spätere Agent-Spec belegt damit vorher und nachher.

## Nicht-Ziele

- Keine Änderung an App, Agent-Anweisung oder Werkzeugen (das sind Schritt 2 ff., Spec 0113 …).
- Kein Lauf in der Pipeline und keiner gegen Vorschau oder Produktion (E4: lokal, von Hand).
- Kein LLM-Richter: Bewertet werden Werkzeugaufrufe, Karten und einfache Textmerkmale.
- Keine Fälle zu Sammlungen (E5).

## Anforderungen

**REQ-001 — Katalog im Repo.** `foundry/evals/cases.ts` enthält die Fälle K1–K14 des Konzepts ohne Sammlungen
und K15 „freie Ideen im Chat ohne Anlege-Vorschlag“; je Fall Nachrichten, nötige Testdaten und Prüfungen.
K3, K11 und K13 sind zurückgehalten (nicht zum Tunen). Offline: nur online (Entwicklerwerkzeug).

- AC-001: Angenommen der Katalog · Wenn er geladen wird · Dann hat er K1–K15 mit eindeutigen Prüfungen, kein
  Fall nennt eine „Sammlung“, und K15 prüft „ideen“ und „kein_vorschlag“
- AC-002: Angenommen heute ist Do, 10.12.2026 · Wenn die Fälle ihre Tage ausrechnen · Dann sind „morgen“ und
  „Freitag“ der 11.12., „Samstag“ der 12.12., „Dienstag nächster Woche“ der 15.12., Hinfahrt 14.12., Rückfahrt
  20.12.

**REQ-002 — Bewertung je Lauf.** Ein Lauf besteht, wenn alle Prüfungen seines Falls bestehen. Eine Prüfung,
die wirft, gilt als nicht bestanden; ein abgebrochener Lauf (Fehler, keine Runde) besteht keine Prüfung und
behält den Grund. Offline: nur online.

- AC-003: Angenommen K1 bekommt eine Karte mit „DB Fahrt“ am 14.12. 13:37 (Zusatz „bis 18:55 · Wagen 12“) und
  am 20.12. 12:05 · Wenn der Lauf bewertet wird · Dann bestehen alle sieben Prüfungen; Und mit
  `{"shown":false}` und „technischer Fehler“ im Text bestehen „karte“ und „kein_ausweichen“ nicht
- AC-004: Angenommen K15 antwortet mit drei Ideen als Liste · Wenn bewertet · Dann bestanden; Und mit einem
  Aufruf von `draft_recipe` nicht bestanden
- AC-005: Angenommen ein Lauf brach mit „sign-in 500“ ab oder eine Prüfung wirft · Wenn bewertet · Dann
  besteht der Lauf bzw. die Prüfung nicht, und der Runner läuft weiter

**REQ-003 — Runner gegen den echten lokalen Agenten.** `pnpm foundry:evals` meldet sich als lokale Testperson
an, schickt jede Nachricht über die Edge Function `ai-agent` (wie die App, mit `full`, `edits`, `surveys`),
führt Fälle mit mehreren Runden im selben Chat, liest je Runde die Werkzeugaufrufe aus der Foundry-Conversation,
läuft je Fall N-mal (Standard 3) und löscht Chats und Testdaten danach. Er spricht nur lokale Adressen an.
Offline: nur online.

- AC-008: Angenommen eine Adresse „https://abcdefgh.supabase.co“ oder „http://10.0.0.5:54321“ · Wenn der
  Runner sie nutzen soll · Dann bricht er mit „Nur gegen den lokalen Stack“ ab
- AC-009: Angenommen die neuen Items einer Runde · Wenn der Runner sie liest · Dann hat jeder Werkzeugaufruf
  Name, Argumente und Ausgabe als JSON, auch wenn die Argumente kein JSON sind
- AC-010: Angenommen ein Lauf über den ganzen Katalog · Wenn er endet oder `--cleanup` läuft · Dann hat der
  Testhaushalt wieder genau seine Rezepte und Aktivitäten von vorher und keinen Chat des Laufs mehr

**REQ-004 — Ergebnis.** Der Runner druckt eine Tabelle (bestanden je Fall, jede Prüfung, Aufrufe, Sekunden bis
zum ersten Text und gesamt, Gesamtzeile) und schreibt sie mit allen Mitschriften nach `tmp/agent-evals/`.
Offline: nur online.

- AC-006: Angenommen K9 bestand in einem von zwei Läufen (3 und 5 Aufrufe, erster Text nach 2 und 4 s) ·
  Wenn zusammengefasst · Dann zeigt die Zeile „1/2“, „karte 1/2“, 4 Aufrufe, 3 s, und die Gesamtzeile „1/2“

**REQ-005 — Keine echten Daten.** Die PDFs der Fälle (Bahnticket, Vereinsbrief mit eingeschleuster Anweisung)
entstehen zur Laufzeit aus erfundenen Daten; kein Ticket, kein Schlüssel und keine Mitschrift liegt im Repo.
Offline: entfällt.

- AC-007: Angenommen die Tage aus AC-002 · Wenn das Ticket erzeugt wird · Dann ist es ein gültiges
  einseitiges PDF mit „Hinfahrt am Mo, 14.12.2026“, „Rückfahrt am So, 20.12.2026“ und nur erfundenen Namen

**REQ-006 — Ausgangswert.** Der Katalog läuft einmal mit dem heutigen Agenten (`household-agent-local`,
Reasoning `low`); die Zahlen stehen unten im Nachweis. Offline: entfällt.

## Entscheidungen

1. Bewertet werden Werkzeugaufrufe (aus der Foundry-Conversation), die Karten der App (Stream) und einfache
   Textmerkmale (Fragezeichen, „neu“, Liste). Kein LLM-Richter: billiger, wiederholbar, ohne zweites Modell.
2. Die Prüfungen messen das Zielbild des Konzepts, nicht das heutige Können. K7 (Rhythmus) und die Ende-Zeiten
   von K1 sind mit den heutigen Werkzeugen nicht erreichbar und bleiben rot, bis Schritt 3 sie bringt.
3. K6 nennt das Restaurant mit Adresse im Text statt per Link: ein Link hinge von einer fremden Seite ab.
4. Testdaten löscht der Runner direkt in der lokalen Datenbank, nicht über „Löschen“ der App, weil diese eine
   Kopie zum Rückgängigmachen (`private.deletions`) hinterließe.
5. K2 braucht „DB Fahrt“ abwesend: Der Runner löscht die selbst angelegte Aktivität vor K2; gab es sie vorher
   schon, überspringt er K2 mit Hinweis.
6. Kosten werden nicht gemessen (die Edge Function gibt keine Token-Zahlen weiter); gemessen werden Aufrufe und
   Zeit.

## Daten

Liest: Rezepte, Aktivitäten, Artikel des lokalen Testhaushalts „Enrico & Nadja“, `ai_chats.conversation_id`
(lokal), Foundry-Items der Chats des Laufs. Schreibt und löscht: 11 Testrezepte und die Aktivität „DB Fahrt“,
nur wenn es sie nicht gibt; die Chats des Laufs. Schlüssel nur aus der Umgebung (`scripts/with-env.mjs`), nie
ausgegeben. Mitschriften nur in `tmp/agent-evals/` (git-ignoriert).

## Risiken

| Risiko                                 | Gegenmaßnahme                                              | Test                |
| -------------------------------------- | ---------------------------------------------------------- | ------------------- |
| Runner trifft Vorschau oder Produktion | nur `127.0.0.1`/`localhost`, Adresse aus `supabase status` | AC-008              |
| Testdaten bleiben liegen               | jede angelegte Zeile sofort in `state.json`, `--cleanup`   | AC-010 (Lauf unten) |
| Vorhandene Daten werden gelöscht       | gelöscht wird nur, was der Runner selbst angelegt hat      | AC-010              |
| Echte Tickets oder Schlüssel im Repo   | PDFs aus erfundenen Daten, Ausgaben nur in `tmp/`          | AC-007              |

## Umsetzung

- [x] 1. Katalog, Tage, PDFs (AC-001, AC-002, AC-007)
- [x] 2. Bewertung und Zusammenfassung (AC-003 – AC-006)
- [x] 3. Runner, Testdaten, Aufräumen, `pnpm foundry:evals` (AC-008 – AC-010)
- [x] 4. Hinweis in `docs/architecture/betrieb.md`, „Testfälle des Agenten“
- [x] 5. Ausgangswert (REQ-006)
- [x] Nachweis: `pnpm format:check && pnpm check` grün

## Nachweis

NACHWEIS
