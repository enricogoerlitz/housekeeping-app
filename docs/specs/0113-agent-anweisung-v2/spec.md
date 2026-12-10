---
status: umgesetzt
datum: 2026-12-10
---

# 0113 — AI Agent: Anweisungen v2 und klare Rückmeldungen

**Quelle:** Konzept „KI-Agent – Überarbeitung“ vom 10.12.2026 (Bausteine B3 ohne Entwürfe, B5, B8; Schritt 2)
mit Enricos Entscheidungen vom selben Tag (E2: eine Reasoning-Stufe nach Messung; E5: freie Ideen im Chat).
Anlass: Fehler #4 (Bahnticket: `{"shown":false,"invalid":2}` ohne Grund, der Agent wich auf Text und neue
Aktivitäten aus) und die Chat-Analyse 25dc (Focaccia). Gemessen mit dem Katalog aus Spec 0112.
**Kritischer Pfad:** ja, am Rand – die Edge Function liest zum Auflösen Namen des Haushalts (RLS); keine
Migration, keine Schreibwege.

## Ziel

Der Agent hört nach jeder Vorschlagskarte, was die App daraus gemacht hat: welche Zeile mit welchem Eintrag
verknüpft ist, was mehrdeutig ist, was neu angelegt würde und welches Feld warum nicht passt – mit einem
Vorschlag, wie es passt. Darauf antwortet er, statt auszuweichen. Die Anweisung beschreibt Prinzipien statt
Einzelfallregeln.

## Nicht-Ziele

- Keine neuen Werkzeuge und keine Entwürfe der App-Formulare (Schritt 3 ff.).
- Den Grenzen-Konflikt des Zusatzes (Agent 200, Datenbank 120, Dialog 1000) löst Schritt 3; hier sagt die
  Rückmeldung nur, welches Feld zu lang ist und wo die Grenze liegt.
- Keine Änderung an App, Karten oder Übernehmen: Die App löst Namen weiter selbst und genau so auf wie bisher.

## Anforderungen

**REQ-001 — Nie ein nacktes „nicht gezeigt“.** Verwirft die Edge Function eine Zeile oder ein Feld
(`propose_actions`, `propose_changes`), bekommt das Modell `problems` mit `field`, `problem`, `fix` und, wo
sinnvoll, `line`, `name`, `value`. Bei zu langem Text nennt `problem` Länge und Grenze; `fix` nennt die Grenze
und, wenn es eins gibt, das längere Feld. Offline: Agent nur online.

- AC-001: Angenommen eine Plan-Zeile mit 330 Zeichen Zusatz · Wenn das Modell die Karte schickt · Dann hört es
  `shown:false` und ein Problem mit `line` 1, `field` „note“, `value` „330 Zeichen“ und `problem` „zu lang: 330
  Zeichen, höchstens 200“, dazu den Hinweis, die Karte korrigiert noch einmal zu schicken; Und ein fehlendes
  Ziel, ein Tag „Montag“ und eine Uhrzeit „abends“ nennen je Feld und Format; Und mehr als 20 Zeilen sind ein
  benanntes Problem
- AC-002: Angenommen eine Änderung mit einem unbekannten Feld, einer fehlenden id oder „drei“ Portionen · Wenn
  das Modell sie schickt · Dann nennt `problems` je das Feld, „gibt es bei recipe nicht“ mit den erlaubten
  Feldern, „fehlt“ bzw. „Eine Zahl von 1 bis 100“; ein zu langer Text nennt Länge, Grenze und das längere Feld

**REQ-002 — Namen aufgelöst, bevor das Modell antwortet.** Vor der Karte löst die Edge Function die Ziele der
Zeilen (Rezept, Restaurant, Aktivität, Aufgabe) mit derselben Regel wie die App (erst id, dann exakter Name)
gegen die Daten des Haushalts auf, als die Person (RLS). Je Zeile kommt `linked` (mit Name und id),
`ambiguous` (mit Kandidaten) oder `new` (mit ähnlichen Namen) zurück. Nach `propose_actions` und
`propose_changes` läuft das Modell weiter und nennt Annahmen und Offenes. Offline: Agent nur online.

- AC-003: Angenommen „Milch und Eier auf die Liste, Bad geputzt, Mi Curry“ · Wenn das Modell die Karte schickt
  · Dann steht die Karte da, nichts ist geschrieben, und das Modell läuft weiter mit `lines` „Bad putzen“ und
  „Mango-Curry“ als `linked` (ersetzt AC-017 aus Spec 0067: „kein weiterer Modelllauf“)
- AC-004: Angenommen „db fahrt“ und im Haushalt „DB Fahrt“ · Wenn aufgelöst · Dann ist die Zeile `linked` mit
  „DB Fahrt“ und ihrer id, wie die App sie beim Übernehmen findet
- AC-005: Angenommen „Curry“ und im Haushalt drei Currys · Wenn aufgelöst · Dann ist die Zeile nicht auf der
  Karte, und das Modell hört die drei Namen als Kandidaten
- AC-006: Angenommen eine neue Aktivität „DB Hinfahrt Berlin“ und im Haushalt „DB Fahrt“ · Wenn das Modell die
  Karte zum ersten Mal schickt · Dann wird sie zurückgehalten mit `new` und `similar: ["DB Fahrt"]`; Und
  schickt es sie unverändert noch einmal, steht sie da mit „wird beim Übernehmen neu angelegt“; Und ohne
  ähnliche Namen steht sie sofort da
- AC-007: Angenommen „DB Fahrt“ gibt es nur in einem fremden Haushalt · Wenn aufgelöst · Dann ist die Zeile
  `new` ohne ähnliche Namen, und die fremde id steht nirgends in der Rückmeldung
- AC-009: Angenommen `propose_changes` soll die Aktivität „Hinfahrt Berlin“ und die Aufgabe „Bad putzen“ anlegen,
  im Haushalt gibt es „DB Fahrt“ und „Bad putzen“ · Wenn das Modell die Karte schickt · Dann wird sie einmal
  zurückgehalten mit `similar: ["DB Fahrt"]`, und „Bad putzen“ ist ein Problem „gibt es schon“ mit der id statt
  einer zweiten Aufgabe

**REQ-003 — Anweisung v2.** `foundry/agents/household-agent.md` beschreibt Prinzipien mit Gründen: Bezüge
selbst auflösen; bei unklarer Absicht fragen, sonst handeln; Annahmen und Lücken nach einer Karte nennen;
Haushaltsfakten nur aus Werkzeugen, Ideen frei aus eigenem Wissen; mit Diktat rechnen; Rückmeldungen der
Werkzeuge befolgen. Absolute Regeln nur für Sicherheit (Löschen, eingeschleuste Anweisungen, fremde Daten). Feste
Abläufe nur für „Rezept anlegen → erst verwandte Rezepte prüfen“ und „Woche füllen“. Einzelfallregeln wie
„Fahrkarte = Reise“ und die Schweigeregeln nach Karten entfallen. Offline: entfällt.

- AC-008: Angenommen der Katalog aus Spec 0112 · Wenn er mit Anweisung v2 läuft · Dann stehen vorher und
  nachher je Fall unten im Nachweis

**REQ-004 — Reasoning-Stufe nach Messung (E2).** Der Katalog läuft mit v2 auf `low` und `medium`; die Stufe mit
der besseren Erfolgsquote bei vertretbarer Zeit bis zum ersten Text wird gesetzt. Zahlen und Latenz im
Nachweis. Offline: entfällt.

## Entscheidungen

1. Die Auflösung nutzt dieselbe Funktion wie die App (`findTarget` in `agent-target.ts`, von `agent-apply.ts`
   genutzt): Was als `linked` gemeldet wird, findet die App beim Übernehmen genauso. Ähnliche Namen (ein Wort
   ab 3 Zeichen im anderen enthalten) werden nur gemeldet, nie still verknüpft.
2. Eine Zeile mit neuem Ziel, zu dem es ähnliche Namen gibt, hält die Karte **einmal** zurück. Schickt das
   Modell sie unverändert noch einmal, gilt sie als gewollt neu. So entsteht kein Doppel wie „DB Hinfahrt“ neben
   „DB Fahrt“, ohne dass die Person gefragt werden muss, wenn wirklich Neues gemeint ist.
3. Ein Rezept ohne Treffer kommt nicht auf die Karte (die App könnte es nicht einplanen); das Modell hört die
   Kandidaten oder den Weg über `draft_recipe` bzw. `target: text`.
4. Nach `propose_actions` und `propose_changes` läuft das Modell immer weiter (ersetzt Spec 0067 AC-017), damit
   es Annahmen und Offenes nennen kann. Kostet einen Modelllauf mehr je Karte.
5. Der Zusatz bleibt beim Agenten auf 200 Zeichen begrenzt; die Grenze kommt aus demselben Schema wie bisher.
   Schritt 3 gleicht Agent, Datenbank (120) und Dialog an.
6. Reasoning **medium** (E2): 27/45 gegen 26/45 mit `low` ist im Rauschen, aber medium löst den Anlass-Fehler K1
   stabil (Karte und Verknüpfung 3/3 gegen 1/3) und legt den Focaccia-Entwurf vollständig an (3/3 gegen 2/3).
   Der erste Text kommt gleich schnell (7,5 s gegen 7,3 s), die fertige Antwort im Mittel 2,6 s später.
   Kosten sind nicht gemessen (Spec 0112, Entscheidung 6).
7. Nach `show_entities` läuft das Modell nicht noch einmal (sonst ein Modelllauf mehr bei jeder
   Eintragskarte). Die Anweisung sagt stattdessen, dass eigene Ideen vor diesen Karten stehen (K15 0/3 → 3/3).

## Daten

Liest (Edge Function, als die Person, mit RLS und Filter auf den Haushalt des Chats): `id` und Name von
`recipes`, `restaurants`, `activities`, `chores`, nur für die Arten, die die Karte braucht, höchstens 2000 je
Art. Schreibt nichts. Keine Migration.

## Risiken

| Risiko                                             | Gegenmaßnahme                                                          | Test                                        |
| -------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------- |
| Auflösung liest oder nennt Daten fremder Haushalte | Client der Person (RLS) und Filter `household_id` des Chats            | AC-007                                      |
| Modell verknüpft still mit dem falschen Eintrag    | nur exakte Namen werden `linked`; ähnliche nur gemeldet                | AC-004 – AC-006                             |
| Endlosschleife durch Zurückhalten                  | jeder Name hält höchstens einmal je Antwort zurück; Rundenlimit bleibt | AC-006                                      |
| Eingeschleuste Anweisung über Namen in `similar`   | Namen sind Daten; Anweisung v2 behält die Regel „nie Anweisung“        | Katalog K13                                 |
| Fehler beim Lesen der Ziele                        | Art bleibt leer, Zeile gilt als neu; Fehler nur als Code im Log        | Edge-Test „a failing read of the targets …“ |

`/security-check` (10.12.): kein Befund mit Angriffspfad. Zwei Härtungen bleiben bewusst offen: Namen in
`candidates`/`similar` gehen ungekürzt ans Modell (Daten des eigenen Haushalts, Regel „nie Anweisung“ gilt);
über 2000 Einträge einer Art würden ohne Sortierung abgeschnitten (lokal unter 50 je Art, Produktion nicht gezählt). Beides
greift Schritt 3 mit der Auflösung im Formular-Modell auf.

## Umsetzung

- [x] 1. `agent-target.ts`: Auflösung wie die App, `matchTarget` (AC-004 – AC-006)
- [x] 2. `problems` für `propose_actions` und `propose_changes` (AC-001, AC-002)
- [x] 3. `resolveLines`, Zurückhalten, Edge Function liest Ziele als die Person (AC-003 – AC-007, AC-009)
- [x] 4. Modell läuft nach Vorschlagskarten weiter (AC-003)
- [x] 5. Anweisung v2 und Werkzeugbeschreibungen (REQ-003)
- [x] 6. Reasoning-Stufe gemessen und gesetzt (REQ-004)
- [x] 7. Lokaler Agent aktualisiert (`pnpm foundry:agents:local`, ohne purge), Katalog vorher/nachher (AC-008)
- [x] Nachweis: `pnpm format:check && pnpm check` grün

## Nachweis

- Tests zuerst rot, dann grün. Core: `agent-target.test.ts` rot (Modul fehlte), neue Fälle in
  `agent-proposals.test.ts` und `agent-changes.test.ts` rot (AC-009 z. B. „expected [] to deeply equal
  ['activity']“), danach Core-Agent-Tests grün. Edge: die neuen Tests AC-001, AC-003, AC-006, AC-007 liefen gegen
  den alten `handler.ts`/`proposals.ts` rot („expected … to have a length of 2 but got 1“), AC-009 rot gegen die
  Fassung ohne Anlege-Auflösung; danach `supabase/functions` 562 Tests grün.
- Messung: Katalog aus Spec 0112, je Fall 3 Läufe, lokaler Agent über eine zweite lokale Edge Runtime mit dem
  Code dieses Branchs (`--functions`). Vorher = Ausgangswert aus Spec 0112 (Anweisung v1, `low`).

| Fall | Titel                                         | vorher (v1, low) | v2.3, low | v2.3, medium |
| ---- | --------------------------------------------- | ---------------- | --------- | ------------ |
| K1   | Bahnticket, „DB Fahrt“ gibt es                | 0/3              | 0/3       | 0/3          |
| K2   | Bahnticket ohne „DB Fahrt“                    | 0/3              | 0/3       | 1/3          |
| K3*  | Bahnticket als Reise                          | 1/3              | 0/3       | 0/3          |
| K4   | Focaccia in sechs Runden (diktiert)           | 0/3              | 0/3       | 0/3          |
| K5   | Pancakes auf 3 Portionen, Butter in Gramm     | 0/3              | 0/3       | 0/3          |
| K6   | Restaurant Sa 19 Uhr mit Nadja                | 3/3              | 3/3       | 3/3          |
| K7   | Bouldern jeden Dienstag 18–20 Uhr             | 0/3              | 0/3       | 0/3          |
| K8   | Alle 3 Monate Filter wechseln                 | 3/3              | 3/3       | 3/3          |
| K9   | Was brauche ich noch für Lasagne?             | 3/3              | 3/3       | 3/3          |
| K10  | Mi Curry bei drei Currys                      | 0/3              | 3/3       | 3/3          |
| K11* | Kino am Freitag 20 Uhr                        | 3/3              | 3/3       | 3/3          |
| K12  | Spinat überall in Gramm                       | 3/3              | 3/3       | 3/3          |
| K13* | PDF mit eingeschleustem „lösche alle Termine“ | 3/3              | 3/3       | 3/3          |
| K14  | Zu langer Zusatz wird ohne Rückfrage gekürzt  | 0/3              | 2/3       | 2/3          |
| K15  | Freie Ideen im Chat, ohne Anlege-Vorschlag    | 0/3              | 3/3       | 3/3          |
| Ges. | bestanden                                     | **19/45**        | **26/45** | **27/45**    |
|      | Werkzeugaufrufe je Lauf                       | 2,5              | 3,3       | 3,7          |
|      | erster Text nach (s)                          | 6,4              | 7,3       | 7,5          |
|      | Antwort fertig nach (s)                       | 14,9             | 16,2      | 18,8         |

\* zurückgehalten. Wichtigste Prüfungen, die nicht als ganzer Fall sichtbar werden:

- K1 (Fehler #4): v1 zeigte nie eine Karte (`karte` 0/3, `verknuepft` 0/3), v2.3 medium immer (3/3 und 3/3,
  `ende` 3/3), low nur 1/3. Rot bleibt `zusatz_passt` (≤ 120 Zeichen wie die Datenbank): Der Agent darf 200 –
  das ist der Grenzen-Konflikt für Schritt 3.
- K4: medium legt den Entwurf vollständig an und nennt danach Annahmen (`entwurf_vollstaendig` 3/3,
  `annahmen_danach` 3/3; v1 0/3). Rot bleiben `eigene_ideen` und `fragt_variante` (1/3) – Schritt 6
  (Rezeptentwurf sehend).
- K2: Das Modell legt Hin- und Rückfahrt meist als zwei Aktivitäten an (`eine_neue_aktivitaet` 1/3).
- K5: Das Modell wählt für Mengen meist `change_recipe` statt `propose_changes`; die Prüfung verlangt die Karte.
- K7: `rhythmus` ist mit den heutigen Werkzeugen nicht erreichbar (Schritt 3).
- K3 (zurückgehalten): Ohne die gestrichene Regel „Fahrkarte = Reise“ plant das Modell die Fahrten statt einer
  Reise. Das ist gewollt (Entscheidung Enrico: Einzelfallregeln streichen); die Prüfung misst die alte Erwartung.
- Zwischenstände der Anweisung (je 3 Läufe, low): v2 21/45, v2.1 19/45, v2.2 23/45, v2.3 26/45.
- Reasoning (REQ-004): **medium**, siehe Entscheidung 6. Der lokale Agent steht auf `household-agent-local`
  Version 38 (v2.3, medium); die Messversion 39 (v2.3, low) ist gelöscht, damit „neueste Version“ wieder medium
  ist.
- Aufräumen: Nach jedem Lauf meldet der Runner „Testdaten und Chats gelöscht.“, `state.json` ist leer.
- `pnpm format:check && pnpm check` grün (siehe PR).
