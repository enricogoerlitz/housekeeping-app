---
status: freigegeben
datum: 2026-12-23
---

# 0216 — KI-Agent: Befunde aus Review 15

**Quelle:** Review 15 (`tmp/ux-review-15/`): D15-01 (`desktop.md`), C15-04 (`code.md`), K15-01 bis
K15-05 (`ki-agent.md`). Enrico hat alle „sollte“ und „nice-to-have“ freigegeben; Fragen ohne
kritischen Pfad entscheide ich selbst („Entscheidungen“). **Kritischer Pfad:** nein.

## Ziel

Ein Chat, in dem der Agent Aufgaben gelesen hat, öffnet sich später wieder mit Frage, Schritten und
Antwort, auch alte Chats. Agent und Aufgabenfenster nennen „abwechselnd …“ in derselben Reihenfolge.
Eine frühere Karte sagt beim erneuten Öffnen nichts Falsches mehr („Keine Änderung“), und ein über
den Agent angelegtes Rezept meldet nach dem Speichern kein „Ausgearbeitet · noch 1 unfertig“. Beim
Einplanen nennt der Agent, was am Tag schon steht, bei „mit Hähnchen“ die Variante, und bei „setz …
auf die Liste“ kommt immer die Karte.

## Nicht-Ziele

- Keine e2e-Tests (Auftrag bis zum Release).
- Kein Deploy der Function oder des Vorschau- und Produktions-Agenten; beides kommt mit der Pipeline.
  Die Anweisung gilt lokal sofort (`household-agent-local`).
- Kein gespeicherter Ausgang einer Karte (übernommen, abgelehnt); siehe Entscheidung 3.
- K15-06 (Kleinigkeiten) ist „irrelevant“ bewertet und wird nicht gebaut.

## Anforderungen

### Chats laden

**REQ-001 — Ein Chat mit gelesenen Aufgaben lädt (D15-01).** Die Zeile „Felder: …“ eines Schritts
und seine Kurzzeile sind höchstens 200 Zeichen lang, für jedes Listenwerkzeug; die Feldnamen von
`list_chores` sind für Menschen kurz. Weil die Schritte beim Laden aus den gespeicherten Aufrufen neu
gebaut werden, öffnen sich auch die Chats von vorher. Offline: nur online (Agent).

- AC-001: Angenommen ein gespeicherter Chat mit `list_chores` und den Feldern `status`, `turn`,
  `upcoming` (wie aus der lokalen Foundry gelesen) · Wenn die App ihn mit `variants: true` lädt ·
  Dann antwortet `load` mit 200 Und der Schritt heißt „Liest die Aufgaben“ mit 1 Treffer
- AC-002: Angenommen ein Listenwerkzeug mit allen Feldern und einer langen Suche · Wenn der Schritt
  gebaut wird · Dann passt er zu `AgentStepSchema` Und eine gekürzte Zeile endet mit „…“

### Aufgaben

**REQ-002 — „abwechselnd …“ beginnt bei der Person, die dran ist (C15-04).** Agent und Formular
nehmen dieselbe core-Funktion `rotationSummary` (Reihenfolge ab „Als Nächstes dran“, dann
`turnsSummary`). Offline: Formular offline lesend, Agent nur online.

- AC-003: Angenommen „Treppe putzen“ abwechselnd Nadja 1×, Enrico 2× und Enrico ist dran · Wenn der
  Agent `list_chores` liest · Dann `assignment` „abwechselnd Enrico 2×, dann Nadja 1×“ wie im Fenster
- AC-004: Angenommen dieselbe Aufgabe ohne Durchgänge · Dann „abwechselnd Enrico, Nadja“

### Karten aus dem Verlauf

**REQ-003 — Eine frühere Karte sagt nichts Falsches (K15-01).** Im Verlauf heißt eine Zeile, deren
Änderung schon so in der App steht, „Steht so in der App“; jede andere Zeile beginnt mit
„Vorgeschlagen: …“. Kacheln unter einer früheren Karte zeigen nur, was die Karte selbst anlegt oder
ändert (Rezept, Restaurant, Aktivität, Sammlung, Ziel eines Kalendereintrags), nicht das Rezept
eines verschobenen Kalendereintrags. Offline: nur online (Agent).

- AC-005: Angenommen die Karte „Mango-Curry · Tag: Fr 25.12.“ wurde übernommen · Wenn ich den Chat
  im Verlauf öffne · Dann steht „Steht so in der App“ statt „Keine Änderung“
- AC-006: Angenommen das Curry steht danach wieder am Do · Wenn ich den Chat öffne · Dann steht
  „Vorgeschlagen: Tag: Fr 25.12. statt Do 24.12.“ Und keine Rezeptkachel „Mango-Curry“
- AC-007: Angenommen eine Karte „Lasagne · Do 24.12. · Abend“ · Wenn ich den Chat öffne · Dann steht
  „Vorgeschlagen: Do 24.12. · Abend“ Und die Kachel „Lasagne“ wie in der Live-Antwort

### Rezept aus dem Agent

**REQ-004 — Ein neues Rezept ist kein ausgearbeitetes (K15-02).** Öffnet die Rezeptseite auf einem
Entwurf, der noch nicht gespeichert ist (Agent „Prüfen und anlegen“, „Neu → Mit KI ausfüllen“), zeigt
sie nach „Speichern“ keine Karte „Ausgearbeitet · noch N unfertig“. Offline: nur online (Speichern).

- AC-008: Angenommen der Agent schlägt „F0216 Kürbissuppe“ vor · Wenn ich „Prüfen und anlegen“ →
  „Speichern“ tippe · Dann steht oben keine Karte „Ausgearbeitet“ und kein „Weiter zum nächsten“
- AC-009: Angenommen ein unfertiges Rezept (nur Name) · Wenn ich es ausarbeite und speichere · Dann
  steht „Ausgearbeitet · noch N unfertig“ wie bisher (Spec 0061)

### Anweisung

**REQ-005 — Einplanen, Varianten, Liste (K15-03 bis K15-05).** Die Anweisung verlangt: vor dem
Einplanen eines Gerichts den Kalender des Tages lesen und nennen, was dort schon steht; bei einer
Zutat oder Ernährung, die nur eine Variante hat, die Variante in Text und `variant`; bei einem
ausdrücklichen „setz … auf die Liste“ immer die Karte, auch wenn alles schon draufsteht.

- AC-010: Angenommen Pancakes stehen am Donnerstagabend · Wenn ich schreibe „Plane Lasagne für
  Donnerstagabend“ · Dann liest der Agent den Kalender Und nennt die Pancakes (Eval K48)
- AC-011: Wenn ich frage „Hast du etwas Schnelles mit Hähnchen für heute Abend?“ · Dann zeigt eine
  Karte des Mango-Currys die Variante mit Hähnchen (Eval K49, wie K35)
- AC-012: Angenommen Milch steht schon drauf · Wenn ich schreibe „Setz Milch und Eier auf die
  Liste“ · Dann kommt eine Karte mit Milch und Eiern (Eval K36, K33)

## Entscheidungen

1. D15-01: Ursache ist `AgentStepSchema` (`details` je höchstens 200 Zeichen). Seit 0214 hat
   `list_chores` drei lange Feldnamen; fragt der Agent sie mit weiteren Feldern an, wird die Zeile
   „Felder: …“ 266 Zeichen lang. `AgentLoadReplySchema.parse` wirft beim Laden einen ZodError, live
   verwirft die App nur das Schritt-Ereignis still. Lösung an der Quelle: `listStep` kürzt jede
   Zeile auf 200 Zeichen mit „…“, und die drei Feldnamen werden kurz („Stand“, „Durchgang“, „die
   nächsten Male“). Die Feldnamen sieht nur die Person, nie das Modell. Die Schritte werden beim
   Laden neu gebaut; alte Chats brauchen deshalb keine Umwandlung.
2. C15-04: `rotationSummary(members, turns, nextId)` in `chores.ts`; Formular und `agent-chores.ts`
   nutzen sie. Ohne Durchgänge nennt der Agent die Personen ebenfalls ab der, die dran ist.
3. K15-01: Den Ausgang einer Karte zu speichern (Foundry-Eintrag oder Tabelle) wäre ein neuer
   Schreibweg für ein nice-to-have. Stattdessen sagt die Zeile, was sie weiß: „Steht so in der App“
   oder „Vorgeschlagen: …“ unter dem bestehenden Hinweis „Früherer Vorschlag – Übernommenes steht
   schon in der App …“ (Spec 0210, AC-011 bleibt). Die Logik steht in core (`loadedEntryDetail`,
   `loadedEntityRef`).
4. K15-02: Die Seite merkt sich „war unfertig beim Öffnen“ nur, wenn das Rezept schon gespeichert
   war (`!unsaved`). Spec 0061, AC-020 (Ausarbeiten eines gespeicherten Rezepts) bleibt.
5. K15-03 bis K15-05 löst die Anweisung (`household-agent.md`), gemessen mit Evals gegen
   `household-agent-local`. K15-05 hat keinen eigenen Fall mit beidem auf der Liste (dafür bräuchte
   jeder Lauf einen Posten „Eier“, der andere Fälle verändert); K33 und K36 messen die Regel.

## Daten

Kein Schemawechsel, keine neuen Lesungen oder Schreibwege.

## Umsetzung

- [ ] 1. Schritt kürzen, Feldnamen (AC-001, AC-002)
- [ ] 2. `rotationSummary` (AC-003, AC-004)
- [ ] 3. Frühere Karte (AC-005 bis AC-007)
- [ ] 4. Rezept aus dem Agent (AC-008, AC-009)
- [ ] 5. Anweisung und Evals K48, K49 (AC-010 bis AC-012)
- [ ] Nachweis (unten)

## Nachweis

- offen
