---
status: umgesetzt
datum: 2026-12-23
---

# 0214 — KI-Agent: Befunde aus Review 14

**Quelle:** Review 14 (`tmp/ux-review-14/`): K14-01 bis K14-07 (`ki-agent.md`), C14-01, C14-02,
C14-05 (`code.md`), Z14-05, Z14-06 (`zwei-personen.md`), Y14-07 (`barrierefreiheit.md`). Enrico hat
alle „sollte“ und „nice-to-have“ freigegeben; Fragen ohne kritischen Pfad entscheide ich selbst
(„Entscheidungen“). **Kritischer Pfad:** ja, Löschen (C14-02: das Lösch-Protokoll vor dem Löschen
eines Haushalts).

## Ziel

Fragt man den Agenten, was nächste Woche im Haushalt ansteht, nennt er die wöchentlichen und die
überfälligen Aufgaben an den Tagen, an denen der Haushalt-Streifen sie zeigt – nach Reisen,
Durchgängen und Saison. „Wer ist dran?“ stimmt mit Liste und Fenster überein. „Prüfen und ändern“ →
„Speichern“ speichert den Vorschlag. Ein Chat mit Varianten-Karte bricht ältere Apps nicht, und ein
Eintrag im Lösch-Protokoll, den Foundry nicht kennt, sperrt das Löschen des Haushalts nicht für
immer. Screenreader hören Listen als Listen und Ansagen ohne Sternchen; abgelehnte Karten sagen, was
abgelehnt wurde.

## Nicht-Ziele

- Keine e2e-Tests (Auftrag bis zum Release); angepasste e2e-Stellen stehen in
  `tmp/ux-review-11/E2E-VOR-RELEASE.md`.
- Kein Deploy der Function oder des Vorschau- und Produktions-Agenten; beides kommt mit der Pipeline.
  Die Anweisung gilt lokal sofort (`household-agent-local`).
- Das Lösch-Protokoll der Produktion habe ich nicht angesehen; nachgestellt ist C14-02 nur lokal.
- Keine eigene Rhythmus- oder Durchgangsrechnung im Agenten: er liest, was core sagt.

## Anforderungen

### Aufgaben lesen wie die App

**REQ-001 — Aufgaben je Tag wie im Haushalt-Streifen (K14-01).** `calendar` gibt die Aufgaben je
Tag aus `householdRow` zurück (`chores`, mit Wer, Stand, ungefähr und Gründen) und für einen
Zeitraum ab heute „Zu tun“ aus `dueChores` (`chores_to_do`, Überfälliges zuerst). Offline: nur
online (Agent).

- AC-001: Angenommen „Treppe putzen“ wöchentlich montags · Wenn der Agent `calendar` für nächste
  Woche liest · Dann steht die Treppe am Montag mit „Enrico“ in `chores` (Eval K43)
- AC-002: Angenommen „Bad putzen“ fällig seit gestern · Wenn der Agent eine spätere Woche liest ·
  Dann nennt `chores_to_do` „Bad putzen · fällig seit gestern“ vor „Müll rausbringen · heute“ Und
  ein Zeitraum in der Vergangenheit hat kein `chores_to_do`, aber die erledigten Einträge

**REQ-002 — Durchgänge, Reisen und Saison (K14-03, K14-04).** `list_chores` nennt `status` wie das
Fenster (`choreNextLabel`), `turn` wie die Liste (`choreTurnText`, „1 von 2“, Vertretung),
`assignment` mit Durchgängen (`turnsSummary`) und `upcoming` (die nächsten vier Male nach Reisen
und Durchgängen, wie der Kalender).

- AC-003: Angenommen Treppe abwechselnd Enrico 2×, Nadja 1× · Wenn der Agent `list_chores` liest ·
  Dann `turn` „dran: Enrico (1 von 2)“, `assignment` „abwechselnd Enrico 2×, dann Nadja 1×“ Und
  `upcoming` Enrico, (Reise 3.–9.1. übersprungen) Enrico, Nadja (Eval K44)
- AC-004: Angenommen „Balkon gießen“ April–September · Wenn ich im Dezember frage „Wann muss der
  Balkon wieder gegossen werden?“ · Dann sagt der Agent „pausiert, wieder ab April“ (Eval K45)
- AC-005: Angenommen beide sind vom 3. bis 9.1. weg · Wenn der Agent den Kalender liest · Dann
  steht in der Reisezeit keine Treppe

**REQ-003 — Zähltag nach Reisen (Hinweis Lead zu 0213).** `next_due_on`, `overdue` und
`due_before` von `list_chores` nehmen den Tag aus `choreDueOn`, den auch Liste, Fenster und Kalender
zeigen, nicht das gespeicherte Datum.

- AC-006: Angenommen die Treppe ist auf Mo 4.1. gespeichert und beide sind vom 3. bis 9.1. weg ·
  Wenn der Agent `list_chores` liest · Dann `next_due_on` 11.1. Und `due_before: 8.1.` nennt sie
  nicht Und ein Datum in einer vorbeigegangenen Reise ist nicht „überfällig“

### Vorschläge

**REQ-004 — „Speichern“ im Vorschlag speichert den Vorschlag (K14-02).** Das Fenster „Vorschlag
prüfen“ einer Aufgabe nimmt für unberührte Teile die vorgeschlagene Zeile, nicht die gespeicherte.

- AC-007: Angenommen der Agent schlägt „alle 2 Wochen Mo“ statt „wöchentlich Mo“ vor · Wenn ich
  „Prüfen und ändern“ → „Speichern“ tippe · Dann steht in der Datenbank `every: 2` Und die Karte
  sagt „Übernommen“

**REQ-005 — Nur die genannte Änderung, ohne Rückfrage (K14-06).** „Stell … um“ ändert nur den
Rhythmus; eine leere Uhrzeit bleibt leer, und der Agent schlägt sofort vor.

- AC-008: Wenn ich schreibe „Stell F0214 Treppe putzen auf alle zwei Wochen montags um“ · Dann
  kommt sofort eine Karte mit nur dem Rhythmus, ohne Frage nach der Uhrzeit (Eval K46)

**REQ-006 — „ich“ ist, wer schreibt (Z14-06).** Der Kontext nennt die schreibende Person; der
Agent spricht sie mit „du“ an.

- AC-011: Angenommen Enrico kocht heute und Enrico fragt „Wer kocht heute?“ · Dann antwortet der
  Agent „du“ (oder „du, Enrico“), nicht „Enrico (Test)“ in der dritten Person (Eval K47)

### Verträglichkeit und Löschen

**REQ-007 — Ältere Apps laden Chats mit Varianten (C14-01).** Die Function gibt `variant` in
Karten nur an Apps, die `variants: true` mitschicken; älteren Apps fehlt nur der Variantenname.

- AC-012: Angenommen ein gespeicherter Chat mit „Mango-Curry · mit Hähnchen“ · Wenn eine App ohne
  `variants` ihn lädt oder sendet · Dann fehlt `variant` in der Karte Und die neue App bekommt es

**REQ-008 — Ein Eintrag sperrt nur sich selbst (C14-02).** Das Lösch-Protokoll wird je Eintrag
geleert. Antwortet Foundry beim Nachsehen auf genau diese id „Malformed identifier“ (400), ist dort
nichts gespeichert, und der Eintrag gilt als erledigt. Jeder andere Fehler lässt nur diesen Eintrag
stehen; das Löschen des Haushalts wartet weiter auf ihn.

- AC-013: Angenommen ein Protokolleintrag `conv_f0190_probe` und drei gültige · Wenn „Haushalt
  löschen“ das Protokoll leert · Dann sind alle vier vergessen Und der Haushalt lässt sich löschen
- AC-014: Angenommen Foundry ist für einen Eintrag nicht erreichbar · Dann bleibt nur er stehen, die
  anderen sind vergessen Und „Haushalt löschen“ schlägt weiter fehl; das Löschen eines Chats geht
- AC-015: Angenommen Foundry antwortet anders (anderer 400, 403, „Malformed“ zu einer anderen id oder
  ohne id) · Dann bleibt der Eintrag stehen Und „Haushalt löschen“ schlägt fehl

### Karten, Listen, Ansage

- AC-020 (Z14-05): Die Ansage für den Screenreader ist der Text von „Kopieren“ (`markdownPlainText`,
  höchstens 400 Zeichen), ohne Sternchen.
- AC-021 (Y14-07): Aufzählungen in Antworten sind Listen (`role=list`/`listitem`), der Punkt ist
  ausgeblendet.
- AC-022 (K14-07): Eine abgelehnte Karte nennt den Eintrag („Titel · Detail“, bei mehreren „Milch,
  Eier und 2 weitere“).
- AC-023 (K14-07): Die Knöpfe heißen „Ablehnen: …“ und „Zurückholen: …“ mit demselben Namen.
- AC-024 (K14-05): Eine Karte mit einer genannten Variante zeigt nur diese; kein „vegan möglich“ für
  „mit Hähnchen“.
- AC-025 (C14-05): Welche Zeilen nach „Rückgängig“ zurückgenommen sind und ob ein anderer Tag
  gespeichert wurde, prüft core (`undoneDraftRows`, `draftSavedOtherDay`), nicht ein Regex.
- AC-026 (C14-05): „Neuer Chat“ legt einen Verlaufseintrag an; Zurück führt in den Chat davor
  (core-Test statt Regex).

## Entscheidungen

1. Die Aufgaben liest der Agent aus denselben core-Funktionen wie die App (`householdRow`,
   `dueChores`, `choreNextLabel`, `choreTurnText`, `turnsSummary`, `choreDueOn`). Die Zeilen werden
   in `agent-chores.ts` zu den App-Typen; die Function bekommt sie per `gen-edge` als Kopie. Grund:
   keine zweite Rechnung (K14-03). `calendar` liefert `chores` und `chores_to_do` statt `chores_due`.
2. `monthName` wandert von `calendar.ts` nach `dates.ts` (Aufrufer importieren von dort), damit die Kopie für die
   Function den Kalender nicht mitzieht.
3. C14-01: Fähigkeits-Flag `variants: true` wie `drafts`, `forms`, `handover` statt einer höheren
   `min_app_version`. Grund: ältere Apps laden weiter; ihnen fehlt nur der Variantenname.
4. C14-02: Je Eintrag statt alles oder nichts. „Malformed identifier“ zählt nur beim Nachsehen
   (Conversation, Antwort) und nur, wenn Foundry genau die gefragte id nennt
   (`param: "conversationId{…}"`), als „weg“. Beim Löschen selbst und bei anderen 400 bleibt es ein
   Fehler. Nachgestellt (nur lesend): lokal hat „Enrico & Nadja“ 234 Protokolleinträge seit 22.12.,
   der älteste `conv_f0190_probe`; Foundry antwortet darauf 400 „Malformed identifier“, auf eine
   gelöschte echte id 404.
5. K14-02 ist der Fehler in `chore-sheet.tsx`: `choreFieldsOf` bekam die gespeicherte Aufgabe statt
   der vorgeschlagenen. Ich ändere nur diesen Weg (Absprache mit 0213).
6. Z14-05: Ansage = `markdownPlainText`, derselbe Weg wie „Kopieren“; `live-announce.ts` der App
   entfällt (ersetzt den Quelltest von Spec 0194, AC-022, durch einen core-Test).
7. Y14-07: neue `TextList` in `packages/ui` mit Rollen; der Punkt ist `aria-hidden`.
8. K14-07: `declinedSubject` in core; die Anweisung verlangt zusätzlich Kartentitel mit dem Gegenstand.
9. K14-05: Die Karte zeigt nur die genannte Variante; Spec 0210, AC-007 (Variante in der Karte)
   bleibt.
10. C14-05: Logik in core-Tests; Text und Layout bleiben Quelltests (0210 AC-011, AC-013 bis AC-015).
    Ersetzt die Regex-Tests von 0210 AC-007 und AC-010.
11. K14-06 und Z14-06 löst die Anweisung (`household-agent.md`); Z14-06 zusätzlich der Kontext
    „Es schreibt: …“ aus der geprüften Anmeldung.

12. `gen-edge` formatiert seine Kopien mit Prettier: die längeren Importpfade (`./dates.gen.ts`)
    schoben eine Zeile über die Breite, und `--check` und `format:check` widersprachen sich.

## Daten

Kein Schemawechsel. Die Function liest zusätzlich `chore_events` (in `TOOL_TABLES`, RLS und
`household_id`-Filter wie alle Tool-Lesungen), `trips` und `trip_members` auch für `list_chores`. Der
Kontext nennt den Namen der schreibenden Person (nur Mitglieder des Haushalts).

## Risiken

| Risiko                                                        | Gegenmaßnahme                                                                        | Test                                    |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------- |
| Eintrag wird vergessen, obwohl in Foundry noch Inhalte liegen | „Malformed“ nur beim Nachsehen und nur mit genau dieser id; Löschen bleibt Fehler    | `handler.test.ts` AC-013, AC-015        |
| Ein Fehler lässt den Haushalt ohne Hinweis hängen             | Nur der Eintrag bleibt; `purge` schlägt fehl; Log `ai_agent_log_entry_kept` ohne ids | AC-014                                  |
| Ein fremder Haushalt vergisst oder löscht Einträge            | RPCs prüfen `my_household_ids()`; fremde Conversations nur vergessen, nie gelöscht   | AC-013 (`conv_foreign` bleibt)          |
| `delete_household` läuft trotz offener Einträge               | Server verweigert mit `ai_chats_remaining`, unabhängig von der App                   | bestehender pgTAP-Test                  |
| Neue Tool-Lesung ohne Haushaltsfilter                         | `read()` nimmt nur `TOOL_TABLES`, `readRows` filtert `household_id` unter RLS        | `agent-chores.test.ts` (Lesungen)       |
| Name im Kontext aus fremdem Haushalt                          | Name nur aus `household_members` des Chat-Haushalts, id aus dem JWT                  | `handler.test.ts` „Es schreibt: Enrico“ |

Security-Check (Diff): kritisch 0, hoch 0, mittel 0. Niedrig: „Malformed“ galt in jedem
`allow404`-Aufruf und ohne Bezug zur id → behoben (Entscheidung 4, AC-015). Hinweis: verschluckte
Fehler je Eintrag → Log-Zeile ohne ids ergänzt.

## Umsetzung

- [x] 1. Aufgaben im Kalender und in `list_chores` aus core (AC-001 bis AC-006), Anweisung, Evals
      K43 bis K45
- [x] 2. Vorschlag speichern (AC-007), Anweisung „stell … um“ (AC-008, Eval K46)
- [x] 3. „Es schreibt“ (AC-011, Eval K47)
- [x] 4. `variants`-Flag (AC-012)
- [x] 5. Lösch-Protokoll je Eintrag (AC-013 bis AC-015), Security-Check
- [x] 6. Ansage, Listen, abgelehnte Karten, Variante, Logik-Tests (AC-020 bis AC-026)
- [x] Nachweis (unten)

## Nachweis

- Rot zuerst (`tmp/ux-review-14/fix-0214/red/`): core AC-001 bis AC-005 10 rot, AC-006 2 rot,
  AC-011 3 rot, AC-012 3 rot (core) und 1 rot (Edge), C14-02 Edge 4 rot und nach dem Security-Check
  AC-015 rot (`c14-02-param-edge.txt`); Z14-05, Y14-07, K14-05, K14-07/C14-05 rot; AC-026 per
  Mutation rot. K14-02 im Browser rot: Datenbank unverändert, kein `apply_changes`
  (`k14-02-browser.txt`).
- Grün: core 4213, ui, Edge `ai-agent` 232, Foundry 94, App-Skripte; `pnpm format:check && pnpm
check` grün.
- Evals gegen `household-agent-local` (`tmp/ux-review-14/fix-0214/evals/`). Vorher (develop-Function,
  Anweisung v58): K45 0/2, K46 0/2, K47 0/2. Nachher (v61, Function des Zweigs): K43 3/3, K45 3/3,
  K46 3/3 + 3/3, K47 2/3 + 3/3; K44 nach Schärfen der Bewertung (alle Male nach Daten getrennt) 9/9
  über die gespeicherten Läufe. Endstand (letzter Code, v61) K43 bis K47 je 2/2 (10/10). Regression v61 ×1: 17/19; K40 danach 3/3, K41 2/3 (bekannt
  wackelig: Text nach der Karte).
- Playwright (Port 8117): K14-02 Desktop hell und Pixel 7 dunkel: „Prüfen und ändern“ → „Speichern“
  → Datenbank `every: 2`, ein `apply_changes`, Karte „Im Dialog geprüft · Übernommen“. Aufzählung
  als `list` mit 3 `listitem`; abgelehnte Karte „F0214 Milch, F0214 Eier und 2 weitere ·
  Abgelehnt“, Knöpfe „Ablehnen: …“ / „Zurückholen: …“ (Desktop hell, Pixel 7 dunkel).
