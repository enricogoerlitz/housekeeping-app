---
status: umgesetzt
datum: 2026-12-22
---

# 0204 — KI-Agent: Reste aus Review 12

**Quelle:** Review 12 (`tmp/ux-review-12/`): K12-01 bis K12-07 (`ki-agent.md`), Z12-06
(`zwei-personen.md`), O12-01, O12-03, O12-06 (`offline-einkauf.md`), C12-01 (`code.md`), A12-07
(`android-chrome.md`). Enrico hat alle „sollte“ und „nice-to-have“ freigegeben; Fragen ohne kritischen
Pfad entscheide ich selbst („Entscheidungen“). **Kritischer Pfad:** nein. Die Edge Function `ai-agent`
liest zusätzlich Ids (als die Person, RLS), schreibt aber nichts; darum trotzdem Security-Check auf den
Diff.

## Ziel

Der KI-Agent findet ein Rezept auch über eine Variante („mit Hähnchen“), widerspricht seiner Karte
nicht, beantwortet eine Frage nach dem Plan mit dem Plan und verspricht nichts, was er nicht kann. Eine
Änderungskarte zeigt nie „Den Eintrag gibt es nicht“ für einen vorhandenen Eintrag. „Nochmal“ nach
einem Netzabbruch klappt auch beim ersten Satz, offline lässt sich die Frage schon tippen, und die
Karten melden „Zurückgenommen“ nur, wenn wirklich etwas zurückgenommen wurde.

## Nicht-Ziele

- K12-08 (Schrittzeile „0 von 24“, irrelevant) und K12-09 (Rückgängig nach dem Verschieben): nicht im
  Paket.
- Keine e2e-Tests (Auftrag bis zum Release). Kein Deploy der Function oder des Vorschau- und
  Produktions-Agenten; beides kommt mit der Pipeline. Die Anweisung gilt lokal sofort
  (`household-agent-local`).

## Anforderungen

### Lesen und Antworten

**REQ-001 — Ernährung je Variante (K12-01).** Der Filter `diet` von `list_recipes` und
`search_household` lässt ein Rezept durch, wenn eine seiner Varianten passt; die Rückgabe nennt dann
`variant_diets`. Offline: nur online (Agent).

- AC-001: Angenommen Mango-Curry mit Standard „mit Tofu“ (vegan) und „mit Hähnchen“ (Fleisch) · Wenn
  der Agent `list_recipes` mit `diet: meat` aufruft · Dann ist das Mango-Curry dabei mit
  `variant_diets` „mit Tofu: vegan“, „mit Hähnchen: mit Fleisch“ (Eval K35)

**REQ-002 — Mehrere Artikel in einer Suche (K12-02).** In Einkaufsliste, Dauerposten und Artikeln
zählt bei Wörtern, die kein Eintrag zusammen hat, jedes Wort einzeln (`any_word`); der Agent sagt
„steht nicht drauf“ nur nach einer Suche nach genau diesem Artikel.

- AC-002: Angenommen Milch und Eier stehen auf der Liste · Wenn der Agent `shopping_list` mit
  `query: "Milch Eier"` aufruft · Dann kommen beide Und `any_word` ist gesetzt; „Rote Linsen“ findet
  weiter nur „Rote Linsen“, nicht „Rote Bete“ (Eval K36: kein Widerspruch zur Karte)

**REQ-003 — Datum in den Schritten (A12-07).** Ein Tag in einer Schrittzeile steht deutsch da.

- AC-003: Wenn der Agent Aufgaben mit `due_before: 2026-12-22` liest · Dann zeigt der Schritt
  „fällig bis 22. Dez.“

**REQ-004 — Frage ist kein Auftrag (K12-03).** Eine Frage nach dem Plan beantwortet der Agent aus dem
Kalender; „Woche füllen“ nur auf Wunsch.

- AC-004: Wenn ich frage „Was kochen wir nächste Woche?“ · Dann liest der Agent den Kalender, nennt
  den Plan im Text Und zeigt keine „Woche füllen“-Karte (Eval K37)

### Karten und Chat

**REQ-005 — Rückgängig ehrlich (C12-01).** Nimmt die Undo-Sperre aus 0191 nichts zurück, bleibt die
Karte (Vorschlag, Woche füllen, Entwürfe), wie sie war, mit ihrem „Alle zurücknehmen“; der Hinweis
erklärt es.

- AC-005: Angenommen Nadja hat eine übernommene Zeile inzwischen geändert · Wenn ich „Alle
  zurücknehmen“ tippe · Dann steht kein „Zurückgenommen“ in der Karte Und der Knopf bleibt

**REQ-006 — „Nochmal“ beim ersten Satz (O12-01, O12-03).** Bricht die Verbindung beim ersten Satz
eines neuen Chats ab, steht „Antwort unterbrochen · Nochmal senden“ wie im laufenden Chat, und
„Nochmal senden“ schickt die Frage als neue Nachricht. Offline: Knopf nur mit Netz wie bisher.

- AC-006: Angenommen der Chat wurde beim Server nie angelegt · Wenn ich „Nochmal senden“ tippe · Dann
  geht die Frage ohne `editFrom` und wird beantwortet
- AC-010: Angenommen die Anfrage des ersten Satzes reißt ab (Netz) · Dann ist es „Antwort
  unterbrochen“, nicht „Der KI-Agent ist gerade nicht erreichbar“

**REQ-007 — Ehrliche Absage (K12-07).** Bestellen, buchen, kaufen kann der Agent nicht und sagt das,
ohne Ort oder Belag abzufragen; er bietet an, was er kann.

- AC-007: Wenn ich schreibe „Bestell uns heute Abend eine Pizza bei Lieferando“ · Dann sagt der Agent,
  dass er nicht bestellen kann, Und fragt keinen Lieferort ab (Eval K38)

**REQ-008 — Änderung nur mit vorhandenem Eintrag (Z12-06).** Nennt eine Änderung eines Termins, einer
Reise oder eines Dauerpostens eine Id, die der Haushalt nicht hat, zeigt die Function keine Karte und
sagt dem Modell, woher die richtige Id kommt.

- AC-008: Angenommen im Plan steht „Suppe“ zweimal · Wenn der Agent eine Verschiebung mit der Id des
  Rezepts statt der des Eintrags schickt · Dann kommt keine Karte Und das Modell hört „Diesen Eintrag
  gibt es nicht“ mit dem Hinweis auf `id` statt `item_id`; mit der richtigen Id kommt die Karte

**REQ-009 — Sprache der Karten (K12-04, K12-05).** Der Rezeptentwurf zeigt „1 Zwiebel“, Kalenderzeilen
kein „verknüpft“, der Kopf eines Entwurfs keinen Tag, der nach dem Prüfen nicht mehr stimmt; der Agent
sagt nicht „in der Karte festlegen“ und keine Sätze über sein Werkzeug.

- AC-009: Angenommen ein Entwurf „Lasagne am Donnerstag“ · Wenn ich im Dialog Freitag wähle und
  einplane · Dann heißt der Kopf „Termin“ Und die Zeile „Fr … · Eingeplant“; Linsen-Dal planen bringt
  keinen Satz „in der Karte festlegen“ (Eval K39)

**REQ-010 — Offline vorbereiten (O12-06).** Offline lässt sich die Frage tippen; Senden und Anhängen
bleiben bis zum Netz aus.

- AC-011: Angenommen offline · Wenn ich ins Feld tippe · Dann steht der Text da Und „Senden“ ist aus

**REQ-011 — Gewählter Tag sichtbar (K12-06).** Die Tagwahl von „Vorschlag prüfen“ und „Einplanen“
scrollt beim Öffnen zum gewählten Tag.

- AC-012: Angenommen der Vorschlag ist für So 27. · Wenn der Dialog am Handy aufgeht · Dann ist der
  Chip „So 27“ ganz zu sehen

## Entscheidungen

1. K12-01: Der Filter prüft jede Variante (wie `fittingVariantIds` der App); `diet` bleibt die
   Ernährung der Standard-Variante, `variant_diets` kommt mit dem Filter dazu und steht nur bei
   Rezepten mit Varianten. Felder, die nur ein Filter mitbringt, fehlen, wo sie leer wären.
2. K12-02: Kein allgemeines Oder: nur in Listen, deren Einträge je ein Artikel sind (Einkaufsliste,
   Dauerposten, Artikel), und nur wenn kein Eintrag alle Wörter hat. Rezepte behalten „Pasta Spinat“ =
   beide Wörter. Ersetzt im Test von Spec 0069 (REQ-021) die Zeile „Zahnpasta Duschgel“ → 0 durch → 2.
3. Z12-06: Die Modell-Ausgabe des Review-Laufs ist nicht erhalten; vermutet ist eine falsche Id. Statt zu raten prüft
   die Function vor der Karte, ob Termin, Reise oder Dauerposten mit dieser Id im Haushalt stehen
   (eine Lesung `id in (…)` als die Person); die anderen Arten findet die App auch über den Namen.
   Schlägt die Lesung fehl, entscheidet wie bisher die App.
4. O12-01/O12-03: Ein abgerissener erster Satz ist wie im laufenden Chat „unterbrochen“ (ein
   Fehlerbild, Textknopf „Nochmal senden“). Ohne Chat-Id geht die Wiederholung als neue Nachricht.
   Hat der Server den Chat doch angelegt, bevor die Verbindung riss, steht er zusätzlich im Verlauf
   (selten, kein Datenverlust).
5. O12-06: Nur das Textfeld wird offline beschreibbar; Anhängen, Slash-Menü und Start-Chips bleiben aus,
   weil sie Netz brauchen oder ohne Netz nichts bringen. Ändert Spec 0066, AC-039 („Feld und Senden
   deaktiviert“): nur noch Senden ist deaktiviert.
6. C12-01: wie `move-entry.ts`: `if (!restore()) return;` in allen drei Karten, Typ `() => boolean`,
   auch für `onSaved` von „Einplanen“.
7. K12-05: „verknüpft“ entfällt ganz (der gefundene Eintrag ist der Normalfall); „neu“, „mehrdeutig“,
   „Freitext“, „offen“ bleiben. Der Kopf fällt auf „Termin“/„Vorschlag“ zurück, sobald der Dialog einen
   anderen Tag gespeichert hat. Die Mehrzahl formt `ingredientArticleName` wie auf der Rezeptseite.
8. K12-06: Die Logik aus `DateChips` (Spec 0140) wird der Hook `useRevealChip` und gilt für beide
   Tagwahlen.
9. K12-03, K12-04, K12-05 (Sätze), K12-07: nur Anweisung (`foundry/agents/household-agent.md`),
   gemessen mit den Eval-Fällen K35–K39 gegen `household-agent-local`.

## Daten

Gelesen zusätzlich: die Ids von `meal_plan_entries`, `trips`, `recurring_items`, die eine Änderung
nennt (als die Person, RLS, gefiltert nach dem Haushalt des Chats). Nichts Neues geschrieben, keine
Schemaänderung.

## Umsetzung

- [x] 1. `list_recipes`/`search_household`: Ernährung je Variante (AC-001)
- [x] 2. Einzelwörter in Artikel-Listen (AC-002), Datum im Schritt (AC-003)
- [x] 3. Id-Prüfung in `propose_changes` (AC-008)
- [x] 4. Karten: Undo-Rückgabe (AC-005), Sprache und Kopf (AC-009)
- [x] 5. Chat: „Nochmal“ ohne Chat-Id (AC-006), „unterbrochen“ (AC-010), offline tippen (AC-011)
- [x] 6. Tagwahl scrollt zum Tag (AC-012)
- [x] 7. Anweisung und Eval-Fälle K35–K39 (AC-001, AC-002, AC-004, AC-007, AC-009)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; Playwright Desktop und Pixel 7, hell und dunkel

## Nachweis

- Rot zuerst (Logs in `tmp/ux-review-12/fix-0204/red/`): core 8 Tests rot, api 1, App-Quelltest 5/5,
  Edge 1, `search_household` 1, Eval-Bewertung 6. Danach grün: core 4046, `supabase/functions` 623,
  api `ai-agent`/`ai` 29, foundry 88 und `score.test.ts` 29, `agent-0204.test.mjs` 5/5;
  `pnpm format:check && pnpm check` grün.
- Evals gegen `household-agent-local` (Läufe in `tmp/ux-review-12/fix-0204/evals/`): vorher K35–K39
  1/5 (nur K39). Mit neuer Anweisung (v56) und der Edge Function dieses Zweigs K35–K39 10/10 (2 Läufe).
  Regression über 11 ältere Fälle 10/11 (K6 zögerte bei „reservieren“) → Regel „Plan
  einen Tisch ein“ = Termin (v57): K6 3/3, K38 3/3, K35, K36, K37, K39 je 1/1.
- Playwright (eigener Dev-Server und eigene Edge Runtime, Desktop und Pixel 7, hell und dunkel):
  „Lasagne | So 27.12. · Mittag“ ohne „verknüpft“; Dialog am Handy zeigt Chip „So 27“ ganz; nach
  Speichern auf Mo 28 Kopf „Termin“; nach fremder Änderung Toast „Inzwischen geändert – nichts
  rückgängig gemacht“, Zeile bleibt „Eingeplant“, Eintrag bleibt. Abgerissener erster Satz →
  „Antwort unterbrochen · Nochmal senden“, Wiederholung ohne `editFrom`/`chatId` beantwortet. Offline
  lässt sich tippen, Senden ist aus. Zwei „Kaiserschmarrn“ (Mi 23.12., So 27.12. mit 7 Portionen):
  nach „Den mit 7 Portionen am So 27.12.“ zeigt die Karte „Kaiserschmarrn · So 27.12. · Tag: Di 29.12.
  statt So 27.12.“ mit „Prüfen und ändern“ (2/2).
- Offen: Im Handy-Lauf wiederholte das Modell einmal den Satz vor und nach der Karte (K12-05 teilweise).
  „1 Zwiebel“ kam in den Läufen nicht vor, nur per Quelltest belegt. Die Vorschau und Produktion bekommen
  die Anweisung erst mit dem Release; K35/K36 brauchen dort auch die neue Edge Function.
- Security-Check auf den Diff: keine Befunde; Hinweise: die Id-Prüfung ist Komfort, keine
  Autorisierung (die App schreibt mit RLS), und „Nochmal senden“ beim ersten Satz kann selten einen
  zweiten Chat anlegen (Entscheidung 4).
