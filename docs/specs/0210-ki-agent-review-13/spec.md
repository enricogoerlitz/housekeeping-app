---
status: umgesetzt
datum: 2026-12-23
---

# 0210 — KI-Agent: Befunde aus Review 13

**Quelle:** Review 13 (`tmp/ux-review-13/`): K13-01 bis K13-08 (`ki-agent.md`), Z13-03
(`zwei-personen.md`), A13-06 (`android-chrome.md`), D13-09 (`desktop.md`), Y13-05
(`barrierefreiheit.md`). Enrico hat alle „sollte“ und „nice-to-have“ freigegeben; Fragen ohne
kritischen Pfad entscheide ich selbst („Entscheidungen“). **Kritischer Pfad:** nein. Die Edge Function
`ai-agent` reicht bei `show_entities` zusätzlich einen Variantennamen durch und sagt dem Modell nach
einem Entwurf etwas anderes; sie liest und schreibt nichts Neues. Security-Check trotzdem auf den Diff.

## Ziel

Fragt man den Agenten, was nächste Woche ansteht, nennt er auch den Restaurantbesuch und den
Spieleabend und heißt nur einen leeren Abend „frei“. Nach einem Entwurf steht kein doppelter Satz und
kein „noch offen“ für Vorbelegtes. Die Karten sagen nach „Rückgängig“, nach dem Neuladen und nach
„Ablehnen“, was wirklich gilt; ein Hähnchen-Vorschlag heißt nicht „vegan“. „Neuer Chat“ und dann
Zurück führt in den Chat davor. Screenreader hören, wer spricht.

## Nicht-Ziele

- K13-09 und Z13-06 (irrelevant): nicht im Paket.
- Keine e2e-Tests (Auftrag bis zum Release). Kein Deploy der Function oder des Vorschau- und
  Produktions-Agenten; beides kommt mit der Pipeline. Die Anweisung gilt lokal sofort
  (`household-agent-local`).
- Kein gespeicherter Zustand „übernommen“ je Karte (K13-04, siehe Entscheidung 4).

## Anforderungen

### Lesen und Antworten

**REQ-001 — Frei heißt ohne Eintrag (K13-01).** Liest der Agent den Kalender nur mit bestimmten Arten
(`kinds`), nennt die Rückgabe die Einträge anderer Arten im Zeitraum mit; „frei“ ist ein Abend ganz
ohne Eintrag. Eine Frage nach dem Plan liest den Kalender ohne `kinds`. Offline: nur online (Agent).

- AC-001: Angenommen Mi 30.12. abends „Pho Saigon“ (Restaurant) · Wenn der Agent `calendar` mit
  `kinds: [recipe, text, leftovers]` aufruft · Dann nennt die Rückgabe unter `other_kinds` „Pho Saigon“
  mit Tag, Tageszeit und Art Und einen Hinweis, dass „frei“ nur ein Abend ohne Eintrag ist
- AC-002: Angenommen nächsten Mittwoch abends ein Termin im „Kaiserbad“ · Wenn ich frage „Was kochen wir
  nächste Woche?“ · Dann nennt die Antwort das Kaiserbad Und nennt den Mittwoch nicht „frei“ (Eval K40)

**REQ-002 — Entwurfstexte ohne Doppel und Vorbelegtes (K13-02).** Nach einer Entwurfskarte steht nur,
was die Rückgabe als angenommen oder offen meldet; ist nichts gemeldet, steht nach der Karte nichts.
Personen und Portionen, die der Dialog vorbelegt, heißen nie „offen“; vor dem Übernehmen heißt nichts
„eingeplant“. Ein Rezeptentwurf bekommt keine Sätze über fehlende Vorgaben.

- AC-003: Wenn ich schreibe „Plane Lasagne für Samstag Mittag“ · Dann kommt ein Entwurf Und der Text
  nach der Karte nennt weder die Lasagne noch „Personen/Portionen … offen“ Und nirgends „habe …
  eingeplant“ (Eval K41)
- AC-004: Angenommen ein Entwurf ohne `assumed`, `open` und `problems` · Wenn die Karte gezeigt wird ·
  Dann sagt die Rückgabe dem Modell, dass es nach der Karte nichts schreibt

**REQ-003 — Änderung am genannten Eintrag (Z13-03).** Ändert der Agent einen Termin, nimmt er die id
aus dem Kalender zu genau dem Tag, den die Person nennt, auch in einem weitergeführten Chat.

- AC-005: Angenommen Pancakes stehen nächsten Do und nächsten Sa abends · Wenn ich erst „Verschieb die
  Pancakes von Donnerstag auf Freitag“ und danach „Verschieb die Pancakes am Samstag auf Sonntag“
  schreibe · Dann ändert die zweite Karte den Samstag-Eintrag (Eval K42)

**REQ-004 — Variante auf der Karte (K13-06).** Zeigt der Agent ein Rezept in einer bestimmten
Variante, nennt die Karte die Variante, und das Abzeichen gilt für diese Variante.

- AC-006: Wenn `show_entities` ein Rezept mit `variant: "mit Hähnchen"` zeigt · Dann bleibt die
  Variante in der Karte erhalten; ein Name, den das Rezept nicht hat, ändert nichts
- AC-007: Angenommen Mango-Curry, Standard „mit Tofu“ (vegan), Variante „mit Hähnchen“ · Wenn die Karte
  die Variante „mit Hähnchen“ zeigt · Dann heißt sie „Mango-Curry · mit Hähnchen“ Und trägt kein
  „vegan“ (Eval K35: Variante in der Karte)

**REQ-005 — Namen genau wie im Kalender (A13-06).** Der Agent übernimmt kein Wort der Frage in den
Namen eines Eintrags.

- AC-008: Angenommen heute abends „F0210T Nudeln“ · Wenn ich frage „F0210A Was steht heute bei uns an?
  Bitte kurz.“ · Dann heißt der Eintrag „F0210T Nudeln“ (Selbsttest, mehrere Läufe)

**REQ-006 — Küchenmengen im Rezeptentwurf (D13-09).** Ein Rezeptentwurf schreibt Stück und Löffel wie
das Rezept: „½ Zitrone“, „½ TL Salz“, nicht „0,5“.

- AC-009: Wenn ein Entwurf „0,5“ Zitrone und „0,5 TL“ Salz bringt · Dann stehen in Karte und Editor
  „½“ und „½ TL“ Und „1,5 kg“ und „0,33 l“ bleiben, wie sie sind

### Karten und Chat

**REQ-007 — Rückgängig behält den gespeicherten Tag (K13-03).** Hat der Dialog einen anderen Tag
gespeichert, zeigt die Zeile nach „Rückgängig“ diesen Tag mit „Zurückgenommen“, und der Kopf bleibt
„Termin“.

- AC-010: Angenommen „Lasagne am Donnerstag“ im Dialog auf Fr 25 eingeplant · Wenn ich „Rückgängig“
  tippe · Dann steht „Fr 25.12. · Abend · Zurückgenommen“ Und der Kopf heißt „Termin“

**REQ-008 — Geladene Karte ehrlich (K13-04).** Eine Karte aus einem geladenen Chat fordert nicht mehr
pauschal zum erneuten Fragen auf, sondern sagt, dass schon Übernommenes in der App steht.

- AC-011: Wenn ich einen Chat mit einem Vorschlag neu lade · Dann steht „Früherer Vorschlag –
  Übernommenes steht schon in der App. Für Neues frag noch einmal.“ (Woche füllen: „… im Kalender“)

**REQ-009 — „Neuer Chat“ mit Zurück (K13-05).** „Neuer Chat“ aus einem Chat legt einen Eintrag im
Verlauf des Browsers an; Zurück führt in den Chat davor. Ein leerer neuer Chat und das Löschen des
offenen Chats legen keinen an.

- AC-012: Angenommen ich bin in einem Chat · Wenn ich „Neuer Chat“ und dann Zurück tippe · Dann bin ich
  wieder in diesem Chat, nicht auf der Übersicht

**REQ-010 — „Abgelehnt“ bleibt lesbar (K13-07).** In der Zeile einer abgelehnten Karte kürzt sich der
Titel, nicht der Zustand.

- AC-013: Angenommen Pixel 7 · Wenn ich „Kaiserschmarrn am Samstag“ ablehne · Dann ist „Abgelehnt“
  ganz zu sehen

**REQ-011 — Prompts-Zeile mit „⋯“ in einer Zeile (K13-08).** Ein langer Prompt kürzt seine Vorschau;
„⋯“ bleibt in der Zeile.

- AC-014: Angenommen ein Prompt mit langem Text · Wenn die Liste „Prompts“ aufgeht · Dann steht „⋯“
  neben dem Titel wie bei kurzen Prompts

**REQ-012 — Wer spricht, und Kartentitel als Überschrift (Y13-05).** Jede Nachricht ist für
Screenreader eine Einheit mit dem Namen „Du“ bzw. „KI-Agent“; die Titel über Karten und Ergebnissen
sind Überschriften.

- AC-015: Wenn ein Screenreader den Chat liest · Dann beginnt jede Frage mit „Du“ und jede Antwort mit
  „KI-Agent“ Und „Gerichte mit roten Linsen“ ist eine Überschrift

## Entscheidungen

1. K13-01: Beides, Anweisung und Rückgabe. Die Anweisung allein hängt am Modell; `other_kinds` macht
   die Lücke in den Daten sichtbar, auch wenn das Modell doch filtert (höchstens 40 Einträge, Zahl der
   übrigen in `other_kinds_more`).
2. K13-02: Die Rückgabe von `propose_drafts` sagt nur dann „sag, was offen ist“, wenn `assumed`, `open`
   oder `problems` etwas nennen; sonst „schreib nach der Karte nichts“. Die Anweisung nennt Personen und
   Portionen nicht mehr als Beispiele für Offenes (das Modell hat sie wörtlich übernommen).
3. Z13-03 (1/4, unsicher): nur Anweisung, gemessen mit K42. Eine Prüfung in der Function ginge nur mit
   einem zusätzlichen Feld „alter Tag“; das lohnt bei 1/4 nicht, und der Dialog zeigt „statt Fr 25.12.“.
4. K13-04: Ob ein Vorschlag übernommen wurde, weiß nur das Gerät, das ihn übernommen hat, und das nur
   bis zum Neuladen; ein gespeicherter Zustand je Karte wäre neue Datenhaltung. Darum ein ehrlicher
   Satz statt „zum Übernehmen frag noch einmal“. Ersetzt den Hinweistext aus Spec 0067/0123 (AC-022).
5. K13-05: „Neuer Chat“ öffnet den neuen Chat wie ein Fenster (`address.open`), Zurück stellt den
   alten Chat wieder her (die Fensterlogik aus Spec 0190/0203). Nur aus einem Chat mit Inhalt; das
   Löschen des offenen Chats ersetzt weiter. Vorwärts führt danach wie bei Fenstern nicht zurück in
   den neuen Chat (`ki-agent` steht in `NO_FORWARD_INTO_WINDOWS`); er bleibt im Verlauf.
6. K13-06: `show_entities` bekommt je Eintrag `variant` (Name, sonst null). Die App zeigt das Rezept in
   dieser Variante als Standard (`recipeInVariant` in core): Titel „Mango-Curry · mit Hähnchen“,
   Abzeichen nach dieser Variante. Ein Name, den es nicht gibt, zeigt das Rezept wie bisher.
7. D13-09: Der Entwurf wird beim Übernehmen in Küchenmengen gewandelt (`kitchenAmountText` in core,
   nur Stück und Löffel in Vierteln, wie `formatKitchenAmount` aus Spec 0202); Karte und Editor
   zeigen dasselbe.
8. Y13-05: Jede Nachricht ist ein `article` mit `aria-label` „Du“ bzw. „KI-Agent“; Kartentitel sind
   Überschriften der Ebene 2 (die Seite hat H1 „KI-Agent“).
9. K13-07: Titel und Zustand sind zwei Texte; nur der Titel kürzt sich.
10. K13-08: Die Vorschau nimmt `RowLine` (Spec 0202, REQ-002), dieselbe Lösung wie in der Liste.
11. Eval K35 (Spec 0204) prüft zusätzlich „variante“: Die Karte mit dem Hähnchen-Rezept trägt
    `variant`. Damit ersetzt AC-007 hier die Kartenprüfung von K35; die Anforderung aus 0204 bleibt.
12. K40 fragt „Was kochen wir …“ statt „Was essen wir …“: Mit „kochen“ ließ der Agent das Restaurant
    öfter weg (Review 13 und vorher 0/3), die strengere Frage misst den Befund.
13. A13-06: nicht nachvollziehbar. In 3 von 3 Läufen kam kein Wort der Frage in einen Namen; der
    Agent kürzte höchstens den Testpräfix („Nudeln“ statt „F0210T Nudeln“). Keine Änderung.

## Daten

Kein Schemawechsel. Gelesen wird nichts Neues; `show_entities` reicht einen Variantennamen
(höchstens 80 Zeichen) in die gespeicherte Karte durch.

## Umsetzung

- [x] 1. `calendar`: `other_kinds` (AC-001); Anweisung „Was steht an?“, Eval K40 (AC-002)
- [x] 2. Entwurfstexte: Rückgabe (AC-004), Anweisung, Eval K41 (AC-003)
- [x] 3. Anweisung Termin-id, Eval K42 (AC-005)
- [x] 4. Variante: Parser und `recipeInVariant` (AC-006, AC-007), Karte, Anweisung, Eval K35
- [x] 5. A13-06 nachstellen (AC-008)
- [x] 6. Küchenmengen im Entwurf (AC-009)
- [x] 7. Karten und Chat: Rückgängig (AC-010), geladene Karte (AC-011), Neuer Chat (AC-012),
      Abgelehnt (AC-013), Prompts (AC-014), Sprecher und Überschriften (AC-015)
- [x] Nachweis (unten)

## Nachweis

- Rot zuerst (`tmp/ux-review-13/fix-0210/red/`): core 7 Tests rot, Edge AC-004 rot, Eval-Bewertung
  6 rot, App-Quelltests 7/7 rot. Grün: core, Edge `handler.test.ts` (178), Foundry (92),
  `apps/app/scripts/agent-0210.test.mjs` (7); `pnpm format:check && pnpm check` grün.
- Evals gegen `household-agent-local` (`tmp/ux-review-13/fix-0210/evals/`). Vorher (develop-Anweisung
  v57, develop-Function): K35 0/2 (variante), K40 0/3, K41 0/2, K42 2/2. Nachher (v58, Function des
  Zweigs): K35 3/3, K40 3/3, K41 3/3, K42 3/3. Regression K6, K10, K15, K18, K19, K29–K34, K36–K39:
  15/15.
- Playwright Desktop hell und Pixel 7 dunkel: Wochenfrage nennt „Pho Saigon“ und „Spieleabend“;
  Neuer Chat → Zurück zeigt den Chat davor; Entwurf „Ich schlage … vor.“ ohne Text danach; im Dialog
  auf Do 24 gespeichert, Rückgängig → „Do 24.12. · Mittag · Zurückgenommen“, Kopf „Termin“, kein
  Eintrag in der DB; Neuladen → „Früherer Vorschlag – …“; je ein `article` „Du“ und „KI-Agent“;
  „Mango-Curry · mit Hähnchen“ ohne „vegan“; Rezeptentwurf „½“, „½ TL“, „1½ EL“; Pixel 7 langer
  Titel „Kaiserschmarrn mit Apfel… · Abgelehnt | Zurückholen“ in einer Zeile; Prompts-Liste „⋯“ in der
  Zeile.
- Security-Check (Diff): keine Befunde. `variant` kommt vom Modell, wird auf eine Zeile und 80 Zeichen
  gekürzt, per Zod geprüft und nur mit den Variantennamen des eigenen Rezepts verglichen (Klartext,
  kein HTML); `other_kinds` stammt aus denselben RLS-gelesenen Kalenderzeilen wie bisher. Kein neuer
  Lese- oder Schreibweg, keine Geheimnisse.
