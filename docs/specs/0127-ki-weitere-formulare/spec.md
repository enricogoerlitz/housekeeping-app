---
status: umgesetzt
datum: 2026-12-10
---

# 0127 — AI Agent: Reise, Aufgabe, Dauerposten und Artikel als Entwurf im echten Dialog

**Quelle:** Konzept „KI-Agent – Überarbeitung“ vom 10.12.2026, Schritt 4 „Weitere Formulare I“ (Bausteine
B1–B4, §6 „Wie 0103 abgelöst wird“) mit Enricos Entscheidungen vom selben Tag (E1: eine Zeile öffnet den echten
Dialog, mehrere „n übernehmen“, „Ändern“ je Zeile öffnet den echten Dialog). Baut auf dem Muster von Spec 0123
(Kalender-Entwurf) auf. Dazu ein Befund aus Spec 0124: „Gibt es das schon?“ kam beim Rezeptentwurf zweimal.
Gesammelt auf `feat/ki-agent` (Skill `sammelzweig`), parallel zu Spec 0128 („Ändern“ vorhandener Einträge).
**Kritischer Pfad:** ja, am Rand – die Edge Function liest zum Auflösen Namen des Haushalts (RLS), und Text aus
Dateien und Seiten wird zu Entwürfen; keine Migration, kein eigener Schreibweg.

## Ziel

Bittet man den Agenten „Leg eine Reise nach Rom vom 3. bis 7. März an“, „Neue Aufgabe: Fenster putzen, alle 4
Wochen“ oder „Milch als Dauerposten jede Woche“, schlägt er einen **Entwurf genau des Formulars** vor, das man
von Hand ausfüllen würde. Eine Zeile öffnet das echte Fenster („Reise eintragen“, „Aufgabe anlegen“,
„Dauerposten anlegen“, „Artikel anlegen“, „Aktivität anlegen“, „Restaurant anlegen“) vorausgefüllt mit dem Titel
„Vorschlag prüfen“; gespeichert wird nur dort oder über „n übernehmen“, auf demselben Weg wie von Hand. Was nicht
passt, steht am Feld; der Agent hört dasselbe und korrigiert selbst.

## Nicht-Ziele

- Kein „Ändern“ vorhandener Einträge im echten Dialog: das ist Schritt 5 (Spec 0128). `propose_changes` im
  Modus „ändern“ und sein Blatt „Angaben korrigieren“ (Spec 0103) bleiben, wie sie sind.
- Kein eigener Speicherweg des Agenten, keine Migration, keine neue Tabelle.
- Keine Packliste beim Reise-Entwurf (Reisetaschen wählt die Person im Fenster), kein „Pausiert“ beim
  Dauerposten, keine Erinnerung und kein „Zuletzt erledigt“ bei der Aufgabe (siehe Entscheidung 4).
- Kein Rezept-Entwurf (Schritt 6, Spec 0124) und keine Sammlungen (E5).

## Anforderungen

### Formular-Modelle

**REQ-001 — Je Formular ein Modell in core.** Zod-Modelle `TripDraftSchema`, `ChoreDraftSchema`,
`RecurringDraftSchema` und `ArticleDraftSchema` beschreiben die Entwürfe mit den Grenzen der Datenbank. Daraus
entstehen die Prüfung je Feld (`field`, `value`, `problem`, `fix`), die Vorbelegung des Fensters und die
Werkzeug-Parameter (strict). Offline: entfällt (reine Logik).

- AC-001: Angenommen ein Reise-Entwurf „bis 2027-03-03“ vor „von 2027-03-07“ · Wenn er geprüft wird · Dann
  meldet er `field` „to“, `problem` „liegt vor dem ersten Tag“ und `fix` „to am oder nach from“; Und eine Notiz
  mit 600 Zeichen meldet „zu lang: 600 Zeichen, höchstens 500“
- AC-002: Angenommen ein Aufgaben-Entwurf mit Rhythmus „alle 4 Wochen“ ohne Tag · Wenn geprüft · Dann ist
  `rhythm` ein Problem mit dem `fix` der Schreibweise („wöchentlich Mo, Do“ …); Und „alle 28 Tage“ ist gültig
- AC-003: Angenommen ein Dauerposten-Entwurf mit Rhythmus „alle 3 Monate“ · Wenn geprüft · Dann ist `rhythm`
  ein Problem „nur wöchentlich oder monatlich“; Und ein Artikel-Entwurf mit Ernährung „vegan“ und Einkaufsregel
  „skip“ ist ohne Problem
- AC-004: Angenommen die Modelle · Wenn der Drift-Test läuft · Dann steht jedes Feld der Befehle hinter
  „Reise eintragen“, „Aufgabe anlegen“, „Dauerposten anlegen“ und „Artikel anlegen“ im Entwurf oder in einer
  Ausschlussliste mit Grund; Und jede Grenze (Reise-Notiz 500, Aufgabentitel 200, Raum 80, Dauerposten-Zusatz
  200, Artikelname 120, 30 andere Namen, Bereich 80) steht genau so im Constraint der Migrationen; Und
  `household-agent.yaml` trägt genau die erzeugten Parameter

### Werkzeug und Rückmeldung

**REQ-002 — `propose_drafts` für alle Neuanlagen, `create` entfällt.** `propose_drafts` nimmt die Formulare
`trip`, `chore`, `recurring` und `article`; Aktivität und Restaurant dürfen jetzt auch allein stehen (ohne
Kalender-Entwurf). `propose_changes` kennt nur noch den Modus „ändern“. Offline: nur online (der Agent).

- AC-005: Angenommen „Leg eine Reise nach Rom vom 3. bis 7. März an“ · Wenn das Modell einen Reise-Entwurf
  schickt · Dann zeigt eine Karte eine Zeile „Rom“ mit „3.3.–7.3.“, und das Modell hört `status` „new“ und
  „wird beim Übernehmen neu angelegt“
- AC-006: Angenommen `propose_changes` mit `mode` „create“ · Wenn das Modell es schickt · Dann steht keine
  Karte da und das Modell hört `shown:false` mit dem Hinweis „Neues schlägst du mit propose_drafts vor (form
  trip, chore, recurring, article, activity oder restaurant)“
- AC-007: Angenommen ein Aktivitäts-Entwurf „Kletterhalle Nord“ ohne Kalender-Entwurf · Wenn das Modell ihn
  schickt · Dann steht eine Karte mit der Zeile „Kletterhalle Nord“ und „Prüfen und anlegen“ (ersetzt Spec 0123,
  AC-006 dritter Fall)

**REQ-003 — Auflösen vor der Antwort.** Die Edge Function löst Personen, „wer macht es“, Artikel und Bereich
jedes Entwurfs gegen den Haushalt auf, als die Person (RLS, Filter auf den Haushalt des Chats), mit derselben
Regel wie die App. Gibt es den Eintrag schon (gleicher Name), ist das ein Problem mit dem vorhandenen Namen;
ähnliche Namen halten die Karte einmal zurück wie bei Spec 0123. Offline: nur online.

- AC-008: Angenommen der Artikel „Milch“ (anderer Name „H-Milch“) · Wenn ein Dauerposten „h-milch“ kommt ·
  Dann ist der Artikel `linked` mit „Milch“; Und gibt es für Milch schon einen Dauerposten, meldet er `problem`
  „gibt es schon“ mit dem `fix`, ihn mit propose_changes zu ändern
- AC-009: Angenommen die Aufgabe „Fenster putzen“ · Wenn ein Aufgaben-Entwurf „fenster putzen“ kommt · Dann
  steht die Zeile mit dem Problem „gibt es schon“ und ist nicht angehakt; Und ein Artikel-Entwurf „Hafermilch“
  neben „Milch“ hält die Karte einmal zurück mit `similar: ["Milch"]`, unverändert noch einmal geschickt steht
  sie da
- AC-010: Angenommen Mitglieder „Enrico“ und „Nadja“ · Wenn eine Reise mit „Nadja“ und „Paula“ und eine Aufgabe
  „wer: Paula“ kommen · Dann ist Nadja verknüpft und „Paula“ je ein Problem mit den Namen der Mitglieder im
  `fix`; Und ein Bereich „Kühlregal“, den es nicht gibt, nennt die Bereiche des Haushalts
- AC-011: Angenommen eine Aufgabe „Fenster putzen“ gibt es nur in einem fremden Haushalt · Wenn aufgelöst ·
  Dann ist der Entwurf `new` ohne ähnliche Namen und nennt nichts aus dem fremden Haushalt
- AC-012: Angenommen eine Karte mit Entwürfen · Wenn sie gezeigt wird · Dann hat die Edge Function nichts
  geschrieben (nur gelesen)

### Karte und Dialog

**REQ-004 — Zeilen der neuen Formulare.** Die Entwurfskarte zeigt je Entwurf eine Zeile mit Titel, Einzelheiten
und Status (neu, gibt es schon, offen) samt Problemen. Eine Zeile: „Prüfen und anlegen“ öffnet das Fenster.
Mehrere: fehlerfreie Zeilen angehakt, „n übernehmen“ und je Zeile „Ändern“. Offline: Lesen offline, Übernehmen
und Öffnen nur online (Hinweis der App).

- AC-013: Angenommen der Reise-Entwurf „Rom“ 3.–7.3.2027 mit Nadja · Wenn die Karte steht · Dann zeigt die Zeile
  „Rom“, „Reise · Mi 3.3.–So 7.3. · Nadja“ und „neu“, darunter „Prüfen und anlegen“
- AC-014: Angenommen eine Aufgabe „Fenster putzen“ alle 28 Tage und ein Dauerposten „Milch“ wöchentlich Sa ·
  Wenn ich „2 übernehmen“ tippe · Dann stehen beide genau so in „Aufgaben“ und „Dauerposten“, beide Zeilen sagen
  „Angelegt“; Und „Rückgängig“ nimmt beide zurück
- AC-015: Angenommen ein Dauerposten „Tahini“, den es als Artikel nicht gibt · Wenn ich ihn übernehme · Dann ist
  „Tahini“ einmal als Artikel angelegt und der Dauerposten daran
- AC-016: Angenommen offline · Wenn die Karte steht · Dann sind „Prüfen und anlegen“ und „n übernehmen“ gesperrt
  mit dem Hinweis der App

**REQ-005 — Das echte Fenster mit dem Vorschlag.** „Prüfen und anlegen“ und „Ändern“ öffnen das Fenster der Art
mit dem Entwurf und dem Titel „Vorschlag prüfen“; offene Probleme stehen oben im Fenster. Gespeichert wird über
den normalen Weg. Offline: wie das Fenster (Speichern nur online).

- AC-017: Angenommen der Entwurf aus AC-013 · Wenn ich „Prüfen und anlegen“ tippe · Dann steht „Vorschlag prüfen“
  im Kopf, „Reise“, von Mi 3.3.2027 bis So 7.3.2027, Notiz „Rom“ und nur Nadja sind gewählt; Und „Speichern“
  legt genau diese Reise an, und die Zeile sagt „Angelegt“
- AC-018: Angenommen „Fenster putzen, alle 28 Tage, Nadja macht es“ · Wenn das Fenster öffnet · Dann ist der
  Titel gesetzt, Rhythmus „Flexibel“ mit 28 Tagen und „Fest: Nadja“ gewählt; Und „Anlegen“ legt sie an
- AC-019: Angenommen „Milch wöchentlich Sa, 2 Stück“ · Wenn das Fenster öffnet · Dann steht der Artikel „Milch“,
  Menge „2“ und „Wöchentlich“ mit Sa; Und bei einem neuen Artikel „Tahini“ steht die Suche mit „Tahini“ und
  „„Tahini“ neu anlegen“
- AC-020: Angenommen ein Artikel-Entwurf „Tahini“, vegan, Bereich „Konserven“ · Wenn ich „Prüfen und anlegen“
  tippe · Dann steht „Artikel anlegen“ mit „Tahini“ und „„Tahini“ neu anlegen“; Und danach öffnet „Artikel
  bearbeiten“ mit vegan und dem Bereich „Konserven“
- AC-021: Angenommen ein Aktivitäts-Entwurf „Kletterhalle Nord“ mit Adresse · Wenn ich „Prüfen und anlegen“ tippe ·
  Dann steht „Aktivität anlegen“ mit Name und Adresse; Und ein Restaurant-Entwurf zeigt Name, Adresse und Küche

**REQ-006 — Ältere Apps und gespeicherte Chats.** Nur eine App mit der Fähigkeit `forms` bekommt Entwürfe der
neuen Formulare; eine ältere bekommt sie als Zeilen „Neu anlegen“ der Sammelkarte (wie bisher aus
`propose_changes`), Kalender-Entwürfe wie bisher. Gespeicherte Chats zeigen alte Karten weiter. Offline:
entfällt (Agent nur online).

- AC-022: Angenommen eine App mit `drafts`, aber ohne `forms` · Wenn das Modell einen Kalender- und einen
  Reise-Entwurf schickt · Dann bekommt sie die Entwurfskarte mit dem Termin und eine Sammelkarte mit der Zeile
  „Neu anlegen“ der Reise (von, bis, wer, Notiz); Und eine App ohne `drafts` bekommt beides in einer Sammelkarte
- AC-023: Angenommen ein geladener Chat mit einer Zeile „Neu anlegen“ aus `propose_changes` · Wenn die Karte
  steht · Dann ist sie lesbar wie bisher

### Rezept

**REQ-007 — „Gibt es das schon?“ nur einmal.** Beim Rezeptentwurf fragt die App höchstens einmal, ob es das
Rezept schon gibt: bei „Prüfen und anlegen“; „Speichern“ fragt für denselben Titel nicht noch einmal (Enricos
Regel: keine Umweg-Klicks). Offline: wie der Editor (Speichern nur online).

- AC-024: Angenommen ein Rezeptentwurf „Focaccia mit Olivensalat“ und das Rezept „Focaccia“ · Wenn ich „Prüfen
  und anlegen“ tippe, „Trotzdem anlegen“ wähle und dann „Speichern“ · Dann kommt „Gibt es das schon?“ genau
  einmal, und das Rezept ist angelegt; Und ändere ich den Titel im Editor, fragt „Speichern“ für den neuen
  Titel

### Anweisung und Messung

**REQ-008 — Anweisung und Katalog.** Die Anweisung nennt `propose_drafts` für jede Neuanlage und die neuen
Formulare; Fälle für Reise, Aufgabe, Dauerposten und Artikel kommen in den Katalog. Der Katalog läuft vorher und
nachher. Offline: entfällt.

- AC-025: Angenommen der Katalog · Wenn er vor und nach dieser Spec läuft · Dann stehen die Zahlen je Fall unten
  im Nachweis, die neuen Fälle einzeln

## Entscheidungen

1. **Ein Werkzeug für alle Neuanlagen** (Konzept B2): `propose_drafts` mit `form` trip, chore, recurring, article,
   activity, restaurant (allein oder als Ziel) und calendar_entry. `create` in `propose_changes` entfällt;
   ein Aufruf mit `mode` „create“ bekommt den Hinweis aus AC-006 (ersetzt Spec 0069, REQ-006 für Neuanlagen und
   Spec 0103, AC-003).
2. **Rhythmus als Text** wie in den Listen-Werkzeugen („alle 2 Wochen Sa“, `agent-rhythm.ts`): das Modell
   liest und schreibt dieselbe Schreibweise; der Dauerposten nimmt nur „wöchentlich …“ und „monatlich am …“,
   wie sein Fenster.
3. **Fenster je Art:** Reise → `TripSheet`, Aufgabe → `NewChoreSheet`, Dauerposten → `RecurringSheet`,
   Aktivität → `ActivityFormSheet`, Restaurant → `AddRestaurantSheet`, je mit `seed`. Artikel →
   `NewArticleSheet` mit dem Namen; „neu anlegen“ legt den Artikel mit den Werten des Entwurfs an
   (`createArticle` nimmt Bereich, Ernährung, andere Namen, Vorrat, Einkaufsregel), danach öffnet wie von Hand
   „Artikel bearbeiten“, wo alles zu sehen und zu ändern ist.
4. **Was der Entwurf nicht füllt** (Ausschlussliste mit Grund im Drift-Test): Reisetaschen der Reise, „Pausiert“
   des Dauerpostens, Erinnern, Vorwarnung, „Zuletzt erledigt“ und „Als Nächstes dran“ der Aufgabe; die Person
   stellt sie im Fenster ein. „Abwechselnd“ nimmt wie das Fenster alle Mitglieder.
5. **Personen der Reise leer = offen:** Das Fenster beginnt dann wie von Hand mit der Person selbst; „n
   übernehmen“ nimmt die Zeile nicht (sie ist nicht fehlerfrei), damit niemand ungefragt verreist.
6. **Menge des Dauerpostens** prüft nur die App (`parseItemAmount` liegt nicht in der Edge Function); das Modell
   hört die Schreibweise in der Beschreibung, die Zeile zeigt das Problem.
7. **Fähigkeit `forms`** im Sende- und Ladeauftrag (wie `drafts`); ohne sie werden die neuen Entwürfe zu
   `create_entry`-Zeilen, die ältere Apps kennen.
8. **„Angaben korrigieren“ entfällt** (11.12., nach Spec 0128): Vorhandenes ändert der echte Dialog (Spec 0128),
   Neues der echte Dialog dieser Spec; das Blatt `agent-change-edit-sheet` mit `editableChange` und
   `editChangeAction` (Spec 0103) ist entfernt. Eine „Neu anlegen“-Zeile einer älteren Antwort zeigt weiter, was
   nicht passt, und lässt sich ohne Problem übernehmen, hat aber kein „Ändern“ mehr; `NEEDED_ON_CREATE` bleibt für
   ihre Prüfung. Ältere Apps bekommen über die Fähigkeit `forms` weiter ihre Zeilen.

## Daten

Liest (Edge Function, als die Person, mit RLS und Filter auf den Haushalt des Chats): `id` und Titel von
`chores`, `id`, Name und andere Namen von `articles`, `id` und Name von `areas`, `article_id` von
`recurring_items`, dazu die schon gelesenen Mitglieder. Schreibt nichts. Die App schreibt nur über `createTrip`,
`createChore`, `createRecurringItem`, `createArticle`, `createActivity`, `createRestaurant` (wie die Fenster).
Keine Migration.

## Risiken

| Risiko                                                       | Gegenmaßnahme                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Test                        |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Auflösung liest oder nennt Namen und ids fremder Haushalte   | Client der Person (RLS) und Filter `household_id`; ids des Modells werden nicht genutzt                                                                                                                                                                                                                                                                                                                                                                                    | AC-011 (Edge)               |
| Eingeschleuste Anweisung aus PDF oder Seite wird zum Eintrag | nichts wird ohne „Speichern“ bzw. „n übernehmen“ geschrieben; die Zeile zeigt, was gespeichert wird                                                                                                                                                                                                                                                                                                                                                                        | AC-012, AC-013, Katalog K13 |
| Lange oder falsche Werte landen in der Datenbank             | Zod-Grenzen gleich den Constraints, Prüfung in Edge und App, App-Befehle prüfen noch einmal                                                                                                                                                                                                                                                                                                                                                                                | AC-001 – AC-004             |
| Ungültiger Aufruf bricht Karte oder Antwort                  | Prüfung je Entwurf, `shown:false` nur mit Grund und Beispiel                                                                                                                                                                                                                                                                                                                                                                                                               | AC-006, Edge-Tests          |
| Ältere App bricht am neuen Formular                          | Fähigkeit `forms`, sonst Zeilen „Neu anlegen“; Test je Fähigkeit                                                                                                                                                                                                                                                                                                                                                                                                           | AC-022                      |
| Doppelte Einträge                                            | „gibt es schon“ als Problem, ähnliche Namen halten einmal zurück                                                                                                                                                                                                                                                                                                                                                                                                           | AC-008, AC-009              |
| Eingeschleuste Zeile wird mit „n übernehmen“ mitgenommen     | fehlerfreie Zeilen sind vorgewählt wie bei Spec 0123; jede Zeile zeigt Art, Werte und „neu“ und nennt in einer zweiten Zeile jedes weitere Feld, das gespeichert wird (Artikel: andere Namen, Einkaufsregel; Aufgabe: Raum, Aufwand, Saison, fällig ab, Uhrzeit; Reise: Entwurf; Termin: Personen, Gäste, Wer kocht; lange Werte mit „…“ gekürzt), abwählen geht vor dem Tippen; nur der eigene Haushalt, nur nach dem Tippen (Security-Check 11.12., Hinweis, akzeptiert) | AC-014, AC-015              |
| Abgemeldet oder fremder Chat                                 | unverändert: `requireMember` vor jedem Lauf (Spec 0066)                                                                                                                                                                                                                                                                                                                                                                                                                    | bestehende Edge-Tests       |

## Umsetzung

- [x] 1. core: Modelle, Prüfung, Parameter, Drift-Test mit Constraints (AC-001 – AC-004)
- [x] 2. core: Auflösung, Rückmeldung, Zurückhalten, ältere Apps (AC-005, AC-007 – AC-011, AC-022)
- [x] 3. Edge Function: Formulare in `propose_drafts`, `create` aus `propose_changes` raus (AC-006, AC-008 – AC-012)
- [x] 4. core: Vorbelegung der Fenster und „n übernehmen“ (AC-013 – AC-015, AC-017 – AC-021)
- [x] 5. App: Zeilen der Karte, Fenster mit `seed` (AC-013 – AC-021)
- [x] 6. Rezept: „Gibt es das schon?“ einmal (AC-024)
- [x] 7. Anweisung und YAML, lokaler Agent, Katalog vorher/nachher mit neuen Fällen (AC-025)
- [x] 8. Selbsttest Desktop und Handy-Viewport, hell und dunkel (iPhone-Simulator nicht möglich, siehe Nachweis)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

**Tests zuerst, rot:** `agent-form-seed.test.ts` rot (Modul fehlt, danach `formProblemLine` fehlt),
`agent-changes-create.test.ts` 2 rot („expected [ 'change', 'create' ] to deeply equal [ 'change' ]“, `create` nicht
abgelehnt), `ai-agent.backend.test.ts` 1 rot (`forms: true` fehlt), dazu die Modell- und Auflösungstests in
`agent-form-drafts.test.ts`, `agent-drafts-forms.test.ts` und `ai-agent-forms.test.ts` rot, bevor es die Module
gab. Die acht Edge-Tests „form drafts (spec 0127)“ habe ich nach der Umsetzung geschrieben; sie waren nicht
vorher rot. Danach alles grün: core-Testdateien der Spec 42/42, Edge 586, api 14 (Backend) plus Drift-Test der
Felder (`agent-form-fields.test.ts`), foundry 59.

**e2e** (`e2e/rundgang-agent-formulare-0127.spec.ts`, eigener Haushalt „Agent4 Formulare …“, danach gelöscht;
Handy 390 × 844 und Desktop 1440 × 900): AC-013/AC-017 Reise, AC-014/AC-015 Aufgabe und Dauerposten mit neuem
Artikel samt „Rückgängig“, AC-018 Aufgabe, AC-020 Artikel, AC-024 zweimal — 12/12 grün.

**Selbsttest** (Playwright gegen den Dev-Server, Agent-Antwort aus `agent-fake`): Karte mit Reise, Aufgabe,
Dauerposten, Artikel mit Problem und Aktivität, dazu jedes der fünf Fenster, hell und dunkel, Handy und Desktop
angesehen. Gefunden und behoben: (1) gleiche Problemzeile doppelt (Schlüssel-Warnung von React), jetzt
einmal; (2) Aktivität und Restaurant mit Vorschlag fragten beim Schließen „Änderungen verwerfen?“, obwohl nichts
geändert war; sie schließen jetzt wie die anderen Fenster ohne Frage, die Karte behält den Entwurf. Nicht möglich:
der iPhone-Simulator und der echte lokale Agent in der App. Der lokale Proxy auf meine Edge Function wurde vom
Auto-Modus abgelehnt, der Dev-Server-Port 8091 steht nicht in `ALLOWED_ORIGINS` (nur 8081 und 8790, beide nicht
meine), und Safari im Simulator kann die Antwort nicht wie Playwright einspielen. Der echte Agent ist über den
Katalog gemessen (unten), die App mit der eingespielten Antwort.

**REQ-007 nicht nachstellbar:** Der Fall aus Spec 0124 („Focaccia mediterran mit Olivensalat“, Haushaltsrezept
„Olivensalat“, Varianten, Gruppen) fragt in Chromium auf Handy- und Desktop-Viewport genau einmal; „Speichern“
legt ohne zweite Frage an (`tmp/0127/req007.spec.ts`, e2e AC-024). Der Code merkt sich den gefragten Titel je
Rezept (`rememberAskedTitle`) und vergleicht ihn beim Speichern; vergessen wird er nur bei Verwerfen, Zurück,
Anlegen und Abmelden. Ohne Nachstellung keine Codeänderung (Regel: kleinste Änderung); AC-024 steht als
Regressionstest. Bleibt der Befund auf dem iPhone, braucht es dort Schritte zum Nachstellen.

**Katalog** (lokaler Agent, je 3 Läufe; Fall K2 im ersten Lauf übersprungen, weil „DB Fahrt“ im Seed stand):

| Lauf                            | Version | Fälle | bestanden | Aufrufe | erster Text s | gesamt s |
| ------------------------------- | ------- | ----- | --------- | ------- | ------------- | -------- |
| vorher                          | 44      | 16    | 32/48     | 3       | 9,5           | 18,3     |
| nachher                         | 46      | 20    | 48/60     | 3,1     | 7,4           | 16,1     |
| nachher, nur die 16 alten Fälle | 46      | 16    | 36/48     |         |               |          |
| nachher, neue Fälle K18 – K21   | 46      | 4     | 12/12     |         |               |          |
| Wiederholung K2, K6, K10, K12   | 46      | 4     | 6/12      | 2,9     | 7,6           | 11,4     |

Nach dem Rebase auf Spec 0128 heißen die neuen Fälle K20 – K23 (K18 und K19 sind die von 0128). Lauf mit der
zusammengeführten Anweisung (Version 47): K18 3/3, K19 3/3, K20 1/3, K21 2/3, K22 3/3, K23 3/3. K20 fragte zweimal
„Meinst du 3.–7. März 2027?“ – eine berechtigte Rückfrage, kein Fehler des Entwurfs; der Fall nennt das Jahr jetzt
(aus dem Testtag berechnet wie die Prüfung), danach 3/3. K21 scheiterte einmal: „alle 4 Wochen“ ohne Tag kam als
Problem zurück, der Agent fragte per Umfrage nach statt „alle 28 Tage“ zu schreiben, und sein Text klang, als stehe
eine Karte da (offen, siehe unten).

K10 und K12 scheiterten im ersten Nachher-Lauf an fehlenden Testdaten (Curry und Spinat, den Fixtures teilt der
parallele Lauf von Spec 0128); wiederholt je 2/3. K2 (Hin- und Rückfahrt als eine Aktivität) bleibt 0/3 wie im
0128-Lauf auf Version 45 und in Spec 0113 — keine Folge dieser Spec. K4 fiel von 1/3 auf 0/3 (Rezept in sechs
Runden, lange Läufe, schwankt schon vorher).

**Security-Check** (11.12., Diff dieser Spec): 0 kritisch, 0 hoch, 0 mittel, 0 niedrig, 1 Hinweis
(vorgewählte Zeilen bei eingeschleusten Entwürfen), unter „Risiken“ als akzeptiert festgehalten.

**Gate** (nach dem Rebase auf `feat/ki-agent` mit Spec 0128): `pnpm format:check && pnpm check && pnpm build:web`
grün (20/20 Tasks; core 3029, edge 586, ui 2247, api 1248, foundry 61 Tests; Web-Build exportiert).

**Offen:** (1) REQ-007 auf dem iPhone, falls der Befund dort bleibt; (2) K21: Nach einem Rhythmus-Problem fragt
der Agent manchmal per Umfrage, statt die Schreibweise aus dem Hinweis zu übernehmen, und sein Text klingt dann
nach einer gezeigten Karte – Kandidat für die nächste Anweisungsrunde.

- 11.12. Security-Check-Fund (niedrig): die Sammelkarte zeigte nicht alle Felder, die „n übernehmen“ schreibt. Behoben in `agent-form-seed.ts` (`rowDetail`) und `agent-draft-seed.ts` (`draftRow`); Unit-Tests je Entität (rot, dann grün).
