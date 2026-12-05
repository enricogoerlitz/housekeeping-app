---
status: verworfen # entwurf | freigegeben | umgesetzt | verworfen
datum: 2026-12-05
---

# 0083 — Suche nach Bedeutung in Rezepten, Restaurants und Aktivitäten

**Quelle:** Wunsch Enrico, 05.12.2026 („ohne dass die Performance leidet und ohne dass es zu viel zu
klicken wird“, „muss sich natürlich und einfach anfühlen“). **Kritischer Pfad:** nein (kein neues
Schema; die Abfrage läuft als angemeldete Person über die geprüfte Funktion aus Spec 0078).

> **Verworfen (Enrico, 05.12.2026):** Wer nach Bedeutung suchen will, fragt den AI Agent. Gründe:
> Jede Suche würde Kosten erzeugen; Treffer, die nach einer Pause dazukommen, flimmern trotzdem in
> die Liste; und ins Suchfeld tippt man Stichwörter, keine Beschreibungen wie „deftiges Gemüse“.
> Auch ein Schalter „Stichwort / Bedeutung“ ist nicht gewollt. Die Spec bleibt als Begründung
> stehen.

## Ziel

Wer in Rezepte, Restaurants oder Aktivitäten etwas sucht, findet auch Einträge, die nicht genau das
Wort enthalten, aber dazu passen („was Warmes mit Kürbis“ findet „Ofengemüse mit Feta“). Es gibt
dafür keinen Schalter, kein zweites Feld und keinen Klick: Die bekannten Treffer kommen sofort wie
heute, passende weitere stellen sich ruhig darunter.

## Nicht-Ziele

- Kein Schalter und keine Einstellung; die Suche nach Bedeutung läuft immer mit, wenn sie kann.
- Die normale Suche ändert sich nicht: Treffer, Reihenfolge, Sortierung, Filterwörter bleiben.
- Keine Suche nach Bedeutung in Artikeln, Einkaufsliste, Kalender, Sammlungen oder im Agent-Chat.
- Die alte KI-Suche aus Spec 0003 (`features.ai`, ausgeblendet) bleibt unverändert aus.
- Kein Cache von Vektoren auf dem Gerät; offline gibt es nur die normale Suche.

## Schon erledigt

- Jedes Rezept, Restaurant und jede Aktivität hat eine Einbettung, die beim Start der App
  nachgezogen wird (Spec 0078, ADR-0022, `search-embeddings`, `public.search_by_meaning`).

## Anforderungen

### Ergebnisse

**REQ-001 — „Passt auch dazu“.** In Rezepte, Restaurants und Aktivitäten erscheint nach einer
Tipp-Pause unter den normalen Treffern ein Abschnitt mit Einträgen, die nach Bedeutung passen,
dieselben Kacheln wie in der Liste, das passendste zuerst. Quelle: Enrico. Offline: nur online
(offline fehlt der Abschnitt ohne Hinweis, siehe REQ-004).

- AC-001: Angenommen online, ein Rezept „Ofengemüse mit Feta“ und die Suche „kürbis warm“ findet es
  nicht nach Wörtern · Wenn ich „kürbis warm“ tippe und die Pause abwarte · Dann steht es unter der
  Überschrift „Passt auch dazu“ unter den normalen Treffern
- AC-002: Angenommen dasselbe für ein Restaurant und für eine Aktivität · Dann erscheint der Abschnitt
  dort ebenso, nur mit Einträgen der jeweiligen Liste
- AC-003: Angenommen ein Eintrag steht schon unter den normalen Treffern · Wenn er auch nach
  Bedeutung passt · Dann steht er nicht ein zweites Mal im Abschnitt
- AC-004: Angenommen der Filter „Vegetarisch“ ist aktiv (bei Aktivitäten: „Merken“-Auswahl) · Dann
  enthält der Abschnitt nur Einträge, die der Filter auch in der normalen Liste zeigen würde
- AC-005: Angenommen keine normalen Treffer, aber Treffer nach Bedeutung · Dann heißt die Überschrift
  „Das passt vielleicht“ und die Leer-Anzeige erscheint nicht
- AC-006: Angenommen weniger als 3 Zeichen Suchtext (ohne Filterwörter) · Dann wird nicht nach
  Bedeutung gesucht und kein Abschnitt gezeigt
- AC-007: Angenommen nichts erreicht die Mindestähnlichkeit · Dann gibt es keinen Abschnitt und
  keine Überschrift

### Gefühl

**REQ-002 — Nichts springt, nichts blitzt.** Die normalen Treffer erscheinen sofort und bleiben
stehen; der Abschnitt kommt nur darunter dazu, blendet weich ein, ohne Ladekreisel. Quelle: Enrico.
Offline: offline vollständig (betrifft nur die Darstellung).

- AC-008: Angenommen normale Treffer stehen · Wenn der Abschnitt dazukommt · Dann bleiben Lage und
  Reihenfolge der normalen Treffer unverändert
- AC-009: Angenommen keine normalen Treffer und die Antwort steht noch aus · Dann erscheint die
  Leer-Anzeige erst, wenn die Antwort leer ist, scheitert oder 3 s ausbleibt — nicht vorher
- AC-010: Angenommen ein Abschnitt steht · Wenn ich weitertippe · Dann bleibt er stehen, bis die
  Antwort zum neuen Text da ist, und wird dann ersetzt (kein Leerblitzen dazwischen)
- AC-011: Angenommen „Bewegung reduzieren“ ist an · Dann erscheint der Abschnitt ohne Einblenden

**REQ-003 — Eine Anfrage je Pause.** Gesucht wird erst nach einer Tipp-Pause; tippt man weiter, gilt
nur der neueste Text, ältere Antworten werden verworfen; derselbe Text wird in einer Sitzung nicht
erneut gefragt. Quelle: Performance-Wunsch. Offline: nur online.

- AC-012: Angenommen ich tippe „kürbis“ ohne Pause zu Ende · Dann geht genau eine Anfrage raus
- AC-013: Angenommen die Antwort für „kür“ kommt nach der für „kürbis“ · Dann zeigt die Liste nur das
  Ergebnis für „kürbis“
- AC-014: Angenommen ich lösche ein Zeichen und tippe es wieder · Dann geht keine neue Anfrage raus

**REQ-004 — Ohne Netz und bei Fehlern still.** Offline, bei einem Fehler oder ohne Antwort nach 3 s
gibt es keinen Abschnitt und keine Meldung; die normale Suche läuft unverändert. Quelle: Grundsatz
„lesen offline“. Offline: nur online.

- AC-015: Angenommen offline · Wenn ich suche · Dann geht keine Anfrage raus und es erscheint weder
  Abschnitt noch Hinweis
- AC-016: Angenommen der Dienst antwortet mit Fehler · Dann erscheint weder Abschnitt noch Hinweis
  und die normalen Treffer bleiben

### Dienst

**REQ-005 — Abfrage nach Bedeutung.** `search-embeddings` bekommt die Aktion `query` (Haushalt, Art,
Text): bettet den Text ein, vergleicht mit den Einträgen der Art im Haushalt und liefert höchstens
6 Ids mit Ähnlichkeit über der Mindestähnlichkeit; veraltete Einträge zieht sie im Hintergrund nach,
ohne darauf zu warten. Quelle: ADR-0022. Offline: nur online.

- AC-017: Angenommen ich bin nicht Mitglied des Haushalts · Wenn ich `query` rufe · Dann kommt
  `forbidden` und keine Ids
- AC-018: Angenommen nicht angemeldet · Dann kommt `unauthorized`
- AC-019: Angenommen leerer Text, unbekannte Art oder Text über 200 Zeichen · Dann kommt
  `invalid_request`
- AC-020: Angenommen Rezepte und Restaurants passen · Wenn ich mit Art „restaurant“ frage · Dann
  kommen nur Restaurant-Ids, höchstens 6, absteigend nach Ähnlichkeit
- AC-021: Angenommen Foundry scheitert oder braucht länger als 3 s · Dann kommt ein Fehler, keine
  leere Erfolgsantwort

## Entscheidungen

1. Immer mitlaufen statt Schalter oder Chat: kein Klick, kein Wissen nötig, wann man es braucht.
   Die normale Suche wartet nie auf den Server (REQ-002).
2. Eigener Abschnitt statt Mischen in die normalen Treffer: Nichts verschiebt sich unter dem Finger,
   und es bleibt erkennbar, warum ein Treffer kommt, ohne Erklärtext.
3. Aktion in `search-embeddings` statt neuer Edge Function: dieselbe Prüfung, dasselbe Modell,
   keine weitere Funktion. Nachziehen nur im Hintergrund; was veraltet ist, findet die Wortsuche.
4. Filter gelten auch für den Abschnitt, Sortierung nicht (er ordnet nach Ähnlichkeit).
5. Keine Tages- oder Anzahl-Grenze (Vorgabe „keine Tageslimits“); Kosten bleiben durch Pause und
   „derselbe Text nur einmal“ klein.
6. OFFEN: Tipp-Pause 400 ms (die alte KI-Suche nutzt 600 ms; kürzer fühlt sich direkter an).
7. OFFEN: Mindestähnlichkeit wird beim Bau an echten Suchen gemessen (Zielbild: „kürbis warm“ trifft
   Kürbis-/Ofengerichte, „pizza“ trifft keine Wanderung) und als Konstante festgehalten.
8. OFFEN: Überschriften „Passt auch dazu“ / „Das passt vielleicht“.

## Daten

Gelesen: Einbettungen des Haushalts über `public.search_by_meaning` (als aufrufende Person). Gesendet
an Azure Foundry: nur der Suchtext. Nichts wird gespeichert, keine Schema-Änderung, keine
personenbezogenen Daten außer dem Suchtext, der nicht protokolliert wird.

## Umsetzung

- [ ] 1. Vertrag `query` in `search-index` und Handler in `search-embeddings` mit Tests
      (AC-017–AC-021)
- [ ] 2. Mindestähnlichkeit messen und festhalten (Entscheidung 7)
- [ ] 3. `api`: Controller mit Pause, Verwerfen, Sitzungs-Cache, Online-Prüfung, 3 s Grenze
      (AC-006, AC-012–AC-016)
- [ ] 4. `core`: Treffer zusammenführen (ohne Dopplung, mit Filter) (AC-003, AC-004, AC-007)
- [ ] 5. App: Abschnitt in Rezepte, Restaurants, Aktivitäten; Leer-Anzeige wartet; Einblenden
      (AC-001, AC-002, AC-005, AC-008–AC-011)
- [ ] 6. e2e je Liste mit gestellter Antwort; selbst testen am Desktop und im iPhone-Simulator
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün
