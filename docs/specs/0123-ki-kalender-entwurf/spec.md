---
status: umgesetzt
datum: 2026-12-10
---

# 0123 — AI Agent: Kalender-Entwurf im echten Dialog

**Quelle:** Konzept „KI-Agent – Überarbeitung“ vom 10.12.2026, Schritt 3 (Bausteine B1–B4, §6 „Wie 0103
abgelöst wird“) mit Enricos Entscheidungen vom selben Tag: E1 (eine Zeile öffnet den echten Dialog, mehrere
„n übernehmen“, „Ändern“ je Zeile öffnet den echten Dialog) und E5 (freie Ideen im Chat ohne Anlege-Vorschlag).
Anlass: Fehler #4 (Bahnticket: Ende, Reservierung und Wagen passten nicht in den Zusatz, die Karte fiel aus) und
der Grenzen-Konflikt des Zusatzes (Agent 200, Datenbank 120, Dialog 120). Gemessen mit dem Katalog aus Spec 0112.
**Kritischer Pfad:** ja, am Rand – die Edge Function liest zum Auflösen Namen des Haushalts (RLS), und
Text aus Dateien und Seiten wird zu Entwürfen; keine Migration, kein eigener Schreibweg.

## Ziel

Bittet man den Agenten, etwas einzuplanen („Plane ‚DB Fahrt‘ am Freitag ein, 7:12 bis 11:40, Notiz …“), schlägt
er einen **Entwurf des Kalendereintrags** vor: mit Ziel, Tag, Tageszeit, von–bis, Zusatz, Notiz, Personen, Gästen,
wer kocht und Rhythmus – also genau den Feldern von „Einplanen“. Eine Zeile öffnet den echten Dialog
„Hinzufügen“ vorausgefüllt mit dem Titel „Vorschlag prüfen“; gespeichert wird nur dort oder über „n übernehmen“,
auf demselben Weg wie von Hand. Was nicht passt, steht am Feld, statt dass die Karte ausfällt; der Agent hört
dasselbe und korrigiert selbst.

## Nicht-Ziele

- Keine weiteren Formulare als Entwurf (Reise, Aufgabe, Dauerposten, Artikel: Schritt 4) und kein „Ändern“
  vorhandener Einträge im echten Dialog (Schritt 5); `propose_changes` und sein Blatt „Angaben korrigieren“
  (Spec 0103) bleiben, wie sie sind.
- Keine Aktivität und kein Restaurant als Entwurf **allein**: Sie kommen nur als Ziel eines Kalender-Entwurfs
  (Verkettung); allein anlegen bleibt `propose_changes`.
- Kein eigener Speicherweg des Agenten, keine Migration, keine neue Tabelle.
- Kein Rezept-Entwurf (Schritt 6, Spec 0124) und keine Sammlungen (E5).
- Monatlich „am 2. Dienstag“ (Spec 0074) und Erinnerungen setzt der Agent nicht; beides bleibt im Dialog.

## Anforderungen

### Formular-Modell

**REQ-001 — Ein Modell des Kalendereintrags in core.** Ein Zod-Modell `CalendarEntryDraftSchema` beschreibt den
Entwurf eines Kalendereintrags mit den Grenzen der Datenbank. Daraus entstehen die Prüfung
`checkCalendarDraft` (je Feld `field`, `value`, `problem`, `fix`), die Vorbelegung des Dialogs und die
Werkzeug-Parameter (strict). Uhrzeiten rasten auf 5 Minuten (wie die Datenbank) und werden als Annahme gemeldet.
Offline: entfällt (reine Logik).

- AC-001: Angenommen ein Entwurf mit 330 Zeichen Zusatz · Wenn er geprüft wird · Dann meldet er `field` „note“,
  `value` „330 Zeichen“, `problem` „zu lang: 330 Zeichen, höchstens 120“ und `fix` „Kurzes in note, Einzelheiten in
  notes (höchstens 1000 Zeichen)“; Und der Zusatz bleibt leer, alles andere bleibt im Entwurf
- AC-002: Angenommen „von 07:12 bis 11:41“ an einer Aktivität · Wenn geprüft · Dann stehen 07:10 und 11:45 im
  Entwurf mit der Annahme „starts_at: 07:12 → 07:10 (die App speichert 5-Minuten-Schritte)“; Und „bis“ an einem
  Rezept ist ein Problem „nur bei Restaurant und Aktivität“
- AC-003: Angenommen „wöchentlich, Di“ ohne Tag oder an einem Freitext · Wenn geprüft · Dann ist `repeat` ein
  Problem („braucht einen Tag“ bzw. „nur bei Rezept, Restaurant und Aktivität“) und fehlt im Entwurf
- AC-004: Angenommen das Modell · Wenn der Drift-Test läuft · Dann steht jedes Feld von „Einplanen“
  (`AddEntryRequest`) und der Serie im Entwurf oder in einer Ausschlussliste mit Grund; Und jede Grenze (Zusatz
  120, Notiz 1000, Freitext 500, Gäste 100, Name der Aktivität 120, des Restaurants 200, Adresse 300 bzw. 500,
  Küche 80) steht genau so im Constraint der Migrationen; Und `household-agent.yaml` trägt genau die erzeugten
  Parameter

### Werkzeug und Rückmeldung

**REQ-002 — `propose_drafts` mit Verkettung.** Ein Werkzeug `propose_drafts` schlägt Kalender-Entwürfe vor;
eine neue Aktivität oder ein neues Restaurant kommt als eigener Entwurf mit `ref`, auf den das Ziel des
Kalender-Entwurfs zeigt. `plan` aus `propose_actions` entfällt (Konzept B2). Offline: nur online (der Agent).

- AC-005: Angenommen „DB Fahrt“ gibt es nicht · Wenn das Modell einen Aktivitäts-Entwurf „DB Fahrt“ mit `ref`
  „a1“ und zwei Kalender-Entwürfe mit `target.ref` „a1“ schickt · Dann zeigt eine Karte zwei Zeilen, und das
  Modell hört „a1“ als `new` („wird beim Übernehmen neu angelegt“) und beide Einträge mit `ref` „a1“
- AC-006: Angenommen ein `ref`, zu dem es keinen Entwurf gibt, ein Entwurf ohne sein Formular oder ein
  Aktivitäts-Entwurf, auf den kein Kalender-Entwurf zeigt · Wenn das Modell schickt · Dann nennt `problems` je
  Entwurf (`draft`, `field`, `problem`, `fix`); Und bleibt nichts übrig, kommt `shown:false` mit Grund und einem
  Beispielaufruf, nie `invalid: n`
- AC-007: Angenommen `propose_actions` mit `kind` „plan“ · Wenn das Modell sie schickt · Dann fällt die Zeile
  mit dem Problem „Termine schlägst du mit propose_drafts vor“ heraus; Und gespeicherte Chats zeigen alte
  plan-Zeilen weiter

**REQ-003 — Auflösen vor der Antwort.** Vor der Karte löst die Edge Function Ziel, Personen, wer kocht und
Tageszeit jedes Entwurfs gegen den Haushalt auf, als die Person (RLS, Filter auf den Haushalt des Chats), mit
derselben Regel wie die App (`matchTarget`, `matchMember`). Je Entwurf hört das Modell `linked`, `ambiguous`
oder `new` dazu `problems`, `open` und `assumed`; ein Entwurf mit Problemen wird trotzdem gezeigt. Offline: nur
online.

- AC-008: Angenommen „DB Fahrt“ gibt es · Wenn zwei Kalender-Entwürfe mit Ziel „db fahrt“ kommen · Dann sind beide
  `linked` mit „DB Fahrt“ und ihrer id, die Karte steht da, und das Modell läuft weiter
- AC-009: Angenommen drei Currys · Wenn ein Entwurf „Curry“ einplant · Dann steht keine Karte da, das Modell hört
  `ambiguous` mit den drei Namen; Und schickt es ihn unverändert noch einmal, steht die Karte mit den Kandidaten da
- AC-010: Angenommen „DB Fahrt“ gibt es · Wenn ein Ziel „DB Hinfahrt“ ohne Entwurf kommt · Dann wird die Karte
  einmal zurückgehalten mit `similar: ["DB Fahrt"]`; Und ein Aktivitäts-Entwurf „DB Fahrt“ wird nicht neu angelegt,
  sondern verknüpft, mit der Annahme „gibt es schon“
- AC-011: Angenommen Personen „Nadja“ und „Paula“ und Tageszeit „Brunch“ · Wenn aufgelöst · Dann ist Nadja
  verknüpft, „Paula“ ein Problem mit den Namen der Mitglieder im `fix` und „Brunch“ eines mit den Tageszeiten
- AC-012: Angenommen „DB Fahrt“ gibt es nur in einem fremden Haushalt, und das Modell nennt dessen id · Wenn
  aufgelöst · Dann ist das Ziel `new` ohne ähnliche Namen, und die fremde id steht weder in der Rückmeldung noch
  in der Karte
- AC-025: Angenommen die Aktivität „DB Fahrt“ gibt es · Wenn ein Freitext-Entwurf „DB Fahrt“ kommt · Dann wird die
  Karte einmal zurückgehalten, das Modell hört `status: text` mit `exists: {kind: activity, name: „DB Fahrt“}`; Und
  schickt es ihn unverändert noch einmal, steht die Karte mit dem Freitext da. Ein Freitext „Kino“ ohne solchen
  Namen steht sofort da
- AC-013: Angenommen eine Karte mit Kalender-Entwürfen · Wenn sie gezeigt wird · Dann hat die Edge Function nichts
  geschrieben (nur gelesen)

### Karte und Dialog

**REQ-004 — Entwurfskarte.** Die Karte zeigt je Kalender-Entwurf eine Zeile: Ziel, Tag und Zeiten, Status
(verknüpft, neu, offen) und Probleme. Eine Zeile: „Prüfen und einplanen“ bzw. „Prüfen und anlegen“ öffnet den
Dialog. Mehrere: fehlerfreie Zeilen angehakt, „n übernehmen“ und je Zeile „Ändern“. Mehrdeutig: Kandidaten als
Chips. Offline: Lesen offline, Übernehmen und Öffnen nur online (Schreiben ist online; Hinweis wie überall).

- AC-014: Angenommen ein Entwurf „DB Fahrt“ am Fr 11.12., 07:10–11:40 · Wenn die Karte steht · Dann zeigt die
  Zeile „DB Fahrt“, „Fr 11.12. · 07:10–11:40“ und „verknüpft“, darunter „Prüfen und einplanen“
- AC-026: Angenommen ein Entwurf mit Zusatz „ICE 600“ und Notiz „Wagen 3, Reihe 12“ · Wenn die Karte steht · Dann
  zeigt die Zeile auch „Zusatz „ICE 600“ · Notiz „Wagen 3, Reihe 12““; eine Notiz über 80 Zeichen endet mit „…“, ein
  neuer Ort zeigt Adresse und Beschreibung. „n übernehmen“ speichert so nichts, was niemand gesehen hat
- AC-015: Angenommen zwei fehlerfreie Zeilen mit einer neuen Aktivität „DB Fahrt“ · Wenn ich „2 übernehmen“
  tippe · Dann ist „DB Fahrt“ einmal angelegt, beide Einträge stehen im Kalender mit Zeiten, Zusatz und Notiz,
  beide Zeilen sagen „Eingeplant“; Und „Rückgängig“ nimmt die Einträge zurück
- AC-016: Angenommen eine Zeile mit zu langem Zusatz · Wenn die Karte steht · Dann ist sie nicht angehakt, zeigt
  „Zusatz zu lang: 330 Zeichen, höchstens 120“ und „Ändern“
- AC-017: Angenommen eine Zeile „Curry“ mit drei Kandidaten · Wenn ich den Chip „Mango-Curry“ tippe · Dann ist
  die Zeile „Mango-Curry“ und angehakt
- AC-018: Angenommen offline · Wenn die Karte steht · Dann sind „Prüfen und einplanen“ und „n übernehmen“
  gesperrt mit dem Hinweis der App

**REQ-005 — Der echte Dialog mit dem Vorschlag.** „Prüfen …“ und „Ändern“ öffnen `AddEntrySheet` mit dem Entwurf
(Konzept B4): Titel „Vorschlag prüfen“, zweiter Schritt mit Tag oder „vormerken“, Tageszeit, von–bis, Zusatz,
Notiz, Personen, Gästen, wer kocht und Rhythmus; offene Probleme stehen oben im Dialog. Ein neues Ziel läuft wie
von Hand (Spec 0096): erst „Neu“ der Aktivität bzw. des Restaurants mit Name und Adresse, dann der zweite
Schritt mit dem Entwurf. Gespeichert wird über den normalen Weg. Offline: wie der Dialog (Speichern nur online).

- AC-019: Angenommen der Entwurf aus AC-014 mit Notiz „Wagen 12, Platz 15“ und Person „Nadja“ · Wenn ich
  „Prüfen und einplanen“ tippe · Dann steht „Vorschlag prüfen“ im Kopf, Fr 11.12., 07:10, 11:40, die Notiz und nur
  Nadja sind gewählt; Und „Einplanen“ legt genau diesen Eintrag an, und die Zeile sagt „Eingeplant“
- AC-020: Angenommen ein neues Ziel „DB Fahrt“ mit Adresse · Wenn ich „Prüfen und anlegen“ tippe · Dann zeigt der
  Dialog „Neu“ der Aktivität mit Name und Adresse; Und nach „Anlegen“ steht der zweite Schritt mit Tag, Zeiten und
  Notiz des Entwurfs
- AC-021: Angenommen „Bouldern jeden Di 18–20 Uhr ab 15.12.“ · Wenn der Dialog öffnet · Dann ist „Wöchentlich“ mit
  Di gewählt, und der Knopf heißt „Wöchentlich ab Di 15.12. einplanen“

**REQ-006 — Ältere Apps und gespeicherte Chats.** Nur eine App mit der Fähigkeit `drafts` bekommt die
Entwurfskarte; eine ältere bekommt dieselben Entwürfe als Sammelkarte mit plan-Zeilen. Ein gespeicherter Chat zeigt
die Entwurfskarte nur zum Ansehen. Offline: entfällt (Agent nur online).

- AC-022: Angenommen eine App ohne `drafts` · Wenn das Modell zwei Kalender-Entwürfe schickt · Dann bekommt sie
  eine Sammelkarte mit zwei plan-Zeilen (Ziel, Tag, Uhrzeit, Zusatz); Und ein geladener Chat zeigt die
  Entwurfskarte mit „Vorschlag aus diesem Chat – zum Übernehmen frag noch einmal.“ ohne Knöpfe

**REQ-007 — Plan-Blatt von Spec 0103 entfällt.** `agent-plan-edit-sheet.tsx` und `editPlanAction` entfallen; eine
plan-Zeile hat kein „Ändern“ mehr (sie kommt nur noch aus gespeicherten Chats). Offline: entfällt.

- AC-023: Angenommen ein geladener Chat mit einer plan-Zeile · Wenn die Karte steht · Dann hat die Zeile kein
  „Ändern“ (ersetzt Spec 0069, AC-088)

**REQ-008 — Anweisung und Messung.** Die Anweisung nennt `propose_drafts` für Termine, die Verkettung und die
Rückmeldung; freie Ideen bleiben Text ohne Entwurf (E5). Der Katalog läuft vorher und nachher. Offline: entfällt.

- AC-024: Angenommen der Katalog aus Spec 0112 · Wenn er vor und nach dieser Spec läuft · Dann stehen die Zahlen
  je Fall unten im Nachweis, K1 und K15 einzeln

## Entscheidungen

1. **Zwei Ebenen:** `agent-drafts.ts` (Modell, Prüfung, Auflösung, Rückmeldung, Parameter, ohne
   Haushaltstypen) läuft in Edge und App (per `gen:edge`); `agent-draft-seed.ts` (nur App) baut daraus den
   Zustand von „Hinzufügen“ mit `addEntryReducer` und `addEntryRequest`. So prüfen Edge und Dialog mit demselben
   Code, und „n übernehmen“ schreibt mit denselben Funktionen wie „Einplanen“.
2. **Uhrzeiten rasten** (von abwärts, bis aufwärts) statt eines Problems: Die Datenbank kennt nur
   5-Minuten-Schritte; die genaue Zeit steht als Annahme in der Rückmeldung und gehört laut Anweisung in die Notiz.
3. **Zurückhalten wie Spec 0113:** Ein mehrdeutiges Ziel oder ein neues mit ähnlichen Namen hält die Karte einmal
   zurück; unverändert noch einmal geschickt, steht sie da (mehrdeutig mit Chips, neu „wird neu angelegt“). Ein
   neues Ziel ohne Entwurf gilt als Entwurf nur mit Namen; ein Rezept ohne Treffer bleibt ein Problem (die App
   kann es nicht einplanen).
4. **Die Karte trägt die geprüften Entwürfe**, nicht das Ergebnis der Auflösung: Die App löst mit ihrem Cache neu
   auf (die id des Modells ist nur ein Hinweis). Probleme der Prüfung reisen mit, weil der falsche Wert weg ist.
5. **Fähigkeit `drafts`** im Sende- und Ladeauftrag (wie `full`, `edits`); ältere Apps bekommen plan-Zeilen,
   weil ihr Schema strikt ist. Zusatz dort höchstens 120, denn der Entwurf hält die Grenze schon.
6. **Ein fehlerfreier Entwurf** hat keine Probleme und ein verknüpftes oder neues Ziel mit Entwurf. Fehlen nur
   Personen, nimmt „n übernehmen“ wie der Dialog alle, die an dem Tag zu Hause sind.
7. **Notiz einer Serie:** Der Dialog gab sie beim Rhythmus bisher nicht mit (`createActivitySeries` kennt
   `notes`). Beide Wege nutzen jetzt `addEntrySeriesInput` aus core – sonst wäre „n übernehmen“ anders als der
   Dialog.
8. Mit Ziel, Tag, Uhrzeit, Zusatz und Notiz liest das Modell beim Kalender nur noch `propose_drafts`;
   `fill_week` prüft seine Tageszeit weiter mit `slotRefusal`.
9. **Freitext mit dem Namen eines Orts** (AC-025, aus dem Selbsttest): Das Modell plante „DB Fahrt“ als Freitext,
   obwohl die Aktivität existiert. Ein Freitext, der genau so heißt wie ein Rezept, Restaurant oder eine Aktivität,
   hält die Karte einmal zurück (`exists`); unverändert noch einmal geschickt, bleibt er Freitext. Dafür liest die
   Edge Function bei Freitext alle drei Arten.
10. **Nur ähnlich zu mehreren** (aus dem e2e-Rundgang): Ein neuer Ort, der mehreren vorhandenen nur ähnelt (keiner
    heißt genau so), ist `new` mit ihnen als `similar` statt `ambiguous` – sonst ließe er sich nicht anlegen.
    Rezepte bleiben mehrdeutig, denn ein Rezept legt der Entwurf nicht an.
11. **Ältere Tests umgestellt:** Spec 0069, AC-086 (plan-Zeile in der Sammelkarte) und die Edge-Tests von Spec 0113
    mit plan-Zeilen prüfen jetzt `propose_drafts`; `e2e/rundgang-agent-planen-tageszeit-1204.spec.ts` (Spec 0069,
    AC-088, Plan-Blatt) entfällt, ersetzt durch AC-023.
12. **Halte-Schlüssel** von `propose_drafts` und `propose_actions` teilen sich die Menge eines Turns
    (Security-Check, Hinweis): bewusst so gelassen – es wird nichts geschrieben, nur die Rückfrage entfällt.

## Daten

Liest (Edge Function, als die Person, mit RLS und Filter auf den Haushalt des Chats): `id` und Name von
`recipes`, `restaurants`, `activities` (wie Spec 0113), dazu die schon gelesenen Mitglieder und Tageszeiten.
Schreibt nichts. Die App schreibt nur über `addPlanEntry`, `createActivitySeries`, `createActivity`,
`createRestaurant` (wie der Dialog). Keine Migration. Entfällt: `editPlanAction`, `AgentPlanEditSheet`.

## Risiken

| Risiko                                                       | Gegenmaßnahme                                                                               | Test                  |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- | --------------------- |
| Auflösung liest oder nennt Namen und ids fremder Haushalte   | Client der Person (RLS) und Filter `household_id`; ids des Modells nur Hinweis              | AC-012 (Edge)         |
| Eingeschleuste Anweisung aus PDF oder Seite wird zum Eintrag | nichts wird ohne „Einplanen“ bzw. „n übernehmen“ geschrieben; kein Löschen in Entwürfen     | AC-013, Katalog K13   |
| Lange oder falsche Werte landen in der Datenbank             | Zod-Grenzen gleich den Constraints, Prüfung in Edge und App, App-Befehle prüfen noch einmal | AC-001 – AC-004       |
| Ungültiger Aufruf bricht die Karte oder die Antwort          | Prüfung je Entwurf, `shown:false` nur mit Grund und Beispiel                                | AC-006                |
| Ältere App bricht am neuen Extra                             | Fähigkeit `drafts`, sonst plan-Zeilen; Test je Fähigkeit                                    | AC-022                |
| „n übernehmen“ speichert Notiz oder Adresse, die keiner sah  | die Zeile zeigt Zusatz, Notiz (gekürzt), Adresse und Beschreibung (Security-Check, niedrig) | AC-026                |
| Freitext statt vorhandener Aktivität („DB Fahrt“)            | Freitext mit genau dem Namen eines Orts hält die Karte einmal zurück, mit `exists`          | AC-025                |
| Abgemeldet oder fremder Chat                                 | unverändert: `requireMember` vor jedem Lauf (Spec 0066)                                     | bestehende Edge-Tests |

## Umsetzung

- [x] 1. `agent-drafts.ts`: Modell, Prüfung, Parameter, Drift-Test mit Constraints (AC-001 – AC-004)
- [x] 2. Auflösung, Rückmeldung, Zurückhalten, ältere Apps (AC-005 – AC-012, AC-022, AC-025)
- [x] 3. Edge Function: `propose_drafts`, plan aus `propose_actions` raus (AC-006 – AC-013)
- [x] 4. `agent-draft-seed.ts`: Vorbelegung, „n übernehmen“, Serie (AC-015, AC-019 – AC-021)
- [x] 5. Entwurfskarte und `AddEntrySheet` mit `seed`; Plan-Blatt weg (AC-014 – AC-023, AC-026)
- [x] 6. Anweisung und YAML, lokaler Agent, Katalog vorher/nachher (AC-024)
- [x] 7. Selbsttest Desktop und iPhone-Simulator, hell und dunkel (Bahnticket, freie Ideen)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

Stand 10.12.2026, Zweig `feat/0123-ki-kalender-entwurf` auf `origin/feat/ki-agent` (mit Spec 0124, 0125, 0126).

- **Rot vor Grün:** core `agent-target` (AC-011, 2 rot), `agent-drafts` (Modul fehlte; später AC-025, 1 rot),
  `agent-proposals`/`ai-agent-drafts` (5 rot), `agent-draft-seed` (Modul fehlte; später AC-014, dann AC-026 rot),
  Edge `handler.test.ts` (8 rot; AC-025 rot gegen die alte core-Kopie), foundry `run.test.ts` (2 rot: YAML ohne
  `propose_drafts`). Danach grün.
- **Gate:** `pnpm format:check && pnpm check && pnpm build:web` grün (exit 0; core 2966, edge 578, ui 2247,
  api 1247, foundry 52 Tests; Drift-Test `foundry/src/draft-limits.test.ts` gegen 13 Constraints).
- **e2e** `rundgang-agent-kalender-entwurf-0123.spec.ts` (AC-015/016/026, AC-019, AC-020) mit eigener Konfiguration
  gegen Port 8091 ohne Reset: 6/6 (Handy-Viewport und Desktop). `rundgang-agent-planen-tageszeit-1204.spec.ts`
  entfällt (Entscheidung 11).
- **Selbsttest** mit echtem lokalem Agent (`household-agent-local` v44) über die Edge Function dieses Zweigs:
  Desktop (Playwright) und iPhone 18 Pro (Simulator), hell und dunkel. „Plane ‚DB Fahrt‘ am Freitag ein, 7:12 bis
  11:40, Notiz …“ → Karte „verknüpft“, „Prüfen und einplanen“ öffnet „Vorschlag prüfen“ mit DB Fahrt, 07:10–11:40,
  Zusatz und Notiz; „Einplanen“ → Zeile „Eingeplant“, Toast. Erster Lauf vor AC-025 plante Freitext „DB Fahrt“ –
  daraus Entscheidung 9. Freie Ideen („Was könnten wir am Wochenende unternehmen?“): Text, keine Karte
  (am Handy fragte der Agent nach der Stadt, ebenfalls ohne Karte).
- **Security-Check** (Diff gegen `feat/ki-agent`): 0 kritisch/hoch/mittel; 1 niedrig behoben (AC-026), 1 Hinweis
  bewusst gelassen (Entscheidung 12).
- **Katalog** (`pnpm foundry:evals`, 3 Läufe je Fall, lokaler Agent):

  | Fall                              | vorher (v38, alter Code) | nachher (v42) | nachher auf `feat/ki-agent` mit 0124 (v44) |
  | --------------------------------- | ------------------------ | ------------- | ------------------------------------------ |
  | K1 Bahnticket, „DB Fahrt“ gibt es | 0/3                      | 2/3           | 2/3                                        |
  | K2 Bahnticket ohne „DB Fahrt“     | 0/3                      | übersprungen  | 1/3                                        |
  | K3* Bahnticket als Reise          | 0/3                      | 0/3           | 1/3                                        |
  | K7 Bouldern jeden Dienstag        | 0/3                      | 3/3           | 3/3                                        |
  | K11* Kino am Freitag              | 2/3                      | 3/3           | 3/3                                        |
  | K14 Zu langer Zusatz              | 2/3                      | 1/3           | 2/3                                        |
  | K15 Freie Ideen                   | 3/3                      | 3/3           | 3/3                                        |
  | Gesamt K1–K15                     | 24/45                    | 26/42         | 32/45                                      |

  Auf dem letzten Stand zusätzlich K16 0/3 und K17 3/3 (Spec 0124), gesamt 35/51. K1 #3 hielt die Karte einmal
  zurück (neuer Name nah an „DB Fahrt“), las die Aktivitäten und endete dann ohne Karte und Text; K2 #2 legte Hin-
  und Rückfahrt als zwei Aktivitäten an. Dateien: `tmp/agent-evals/vorher-0123-…`, `nachher-0123-…`,
  `nachher-0123-merged-2026-12-10T21-28-45-228Z.json`.
