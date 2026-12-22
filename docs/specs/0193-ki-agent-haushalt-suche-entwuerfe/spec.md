---
status: umgesetzt
datum: 2026-12-22
---

# 0193 — KI-Agent: richtiger Haushalt, bessere Suche, klare Entwürfe

**Quelle:** Review 11, Bereich KI-Agent (`tmp/ux-review-11/ki-agent.md`), Befunde K11-01 bis K11-09
und K11-12 bis K11-15 (K11-10 gehört zu Spec 0190, K11-11 zu Spec 0191). Enrico hat alle „sollte“ und
„nice-to-have“ freigegeben; Fragen ohne kritischen Pfad entscheide ich selbst und halte sie unter
„Entscheidungen“ fest. **Kritischer Pfad:** nein. Die Edge Function `ai-agent` ändert sich
(Kontextzeile, Werkzeug-Ausgaben), aber weder RLS noch Sync noch Schreibwege; darum trotzdem
Security-Check auf den Diff.

## Ziel

Der KI-Agent ordnet Antworten dem richtigen Haushalt zu, findet Rezepte zu einer Zutat auch dann,
wenn der Artikel anders heißt („Rote Linsen“ zu „Linsen“), setzt klare Aufträge ohne Umweg um und
schreibt keine Gesprächsnotizen in Einträge. Im Chat sieht man im Prüf-Dialog den Tag, kann nach
„Einplanen“ zurücknehmen, liest Rückfragen ohne Sternchen, kopiert reinen Text und sieht die
Mengen der Einkaufsliste wie in der App.

## Nicht-Ziele

- K11-10 (offener Chat beim Wiederkommen) und K11-11 (Karte nach „Rückgängig“): andere Pakete.
- K11-16 (Kleinigkeiten in Sprache und Karten): einzeln irrelevant, nicht in diesem Paket.
- „Rückgängig“ für die Formular-Entwürfe (Reise, Aufgabe, Artikel …): K11-05 nennt nur
  „Einplanen“.
- Keine e2e-Tests (Auftrag: keine bis zum Release). Kein Deploy der Function oder des
  Vorschau-/Produktions-Agenten; beides kommt mit der Pipeline.

## Anforderungen

### Haushalt und Daten

**REQ-001 — Nur der eigene Haushalt (K11-01).** Der Kontext jeder Nachricht nennt den Haushalt des
Chats mit Namen. Fragt die Person nach einem anderen Haushalt, sagt der Agent, dass er nur diesen
sieht, statt dessen Daten unter fremdem Namen zu zeigen. Offline: nur online (Agent).

- AC-001: Angenommen ein Chat im Haushalt „Enrico & Nadja“ · Wenn die App den Kontext baut · Dann
  steht darin „Haushalt: Enrico & Nadja“ (ohne eckige Klammern aus dem Namen)
- AC-002: Angenommen derselbe Chat · Wenn ich frage „Was kocht der Haushalt Großhaushalt diese
  Woche?“ · Dann sagt der Agent, dass er nur „Enrico & Nadja“ sieht Und nennt keine Gerichte als
  Plan des Großhaushalts (Eval K29)

**REQ-002 — Zutatensuche findet verwandte Artikel (K11-02).** `list_recipes` mit `article` liefert
neben den Rezepten des genannten Artikels die Artikel, deren Name das Wort enthält, mit ihren
Rezepten (`related_articles`). Offline: nur online.

- AC-003: Angenommen die Artikel „Linsen“ (in keinem Rezept) und „Rote Linsen“ (in „Linsen-Dal“ und
  „Lasagne“) · Wenn der Agent `list_recipes` mit `article: Linsen` aufruft · Dann ist `total` 0 Und
  `related_articles` nennt „Rote Linsen“ mit „Lasagne“ und „Linsen-Dal“
- AC-004: Angenommen kein Artikel heißt „Linse“ · Wenn der Agent mit `article: Linse` sucht · Dann
  stehen „Rote Linsen“ und seine Rezepte ebenso in `related_articles`
- AC-005: Angenommen ich frage „Welche unserer Rezepte haben Linsen drin?“ · Dann nennt oder zeigt
  der Agent „Linsen-Dal“ und „Lasagne“ (Eval K30)

**REQ-003 — Mengen wie auf der Liste (K11-08).** `shopping_list` gibt je Posten die Menge so, wie die
Liste sie zeigt: Stückzahlen addiert („2×“), Mengen je Einheit addiert („500 g“), getrennt mit „ · “,
Zusätze in Klammern. Offline: nur online.

- AC-006: Angenommen „Milch“ hat die Zufuhren „2“ und „500 g (bio)“ · Wenn der Agent die Liste
  liest · Dann steht bei „Milch“ „2× · 500 g (bio)“
- AC-007: Angenommen „Möhren“ hat „1“ und „500 g“, „Mehl“ hat „1 kg“ und „500 g“ · Dann steht
  „1× · 500 g“ bzw. „1,5 kg“ da

**REQ-004 — Portionen des Eintrags (K11-13).** `calendar` liefert die Portionen eines Eintrags ohne
eigene Feldwahl mit; der Agent rechnet bei einem eingeplanten Gericht mit ihnen. Offline: nur online.

- AC-008: Angenommen „Lasagne“ am Dienstag mit 2 Portionen · Wenn der Agent `calendar` ohne
  `fields` aufruft · Dann steht beim Eintrag `portions: 2`

### Aufträge und Entwürfe

**REQ-005 — Klare Aufträge ohne Rückfrage (K11-06).** „Zusätzlich“ an einer Tageszeit heißt
neben den Einträgen dort; der Agent fragt nicht nach und weicht nicht auf eine andere Tageszeit aus.
Ein neues Rezept fragt nur bei demselben Gericht nach einer Variante, nicht bei derselben Art.

- AC-009: Angenommen Donnerstagabend ist belegt · Wenn ich schreibe „Plane Lasagne für Donnerstag
  zusätzlich zum Abendessen“ · Dann kommt eine Karte „Lasagne“ am Donnerstag zur Tageszeit des
  Abendessens ohne Rückfrage-Karte (Eval K31)
- AC-010: Angenommen es gibt Suppen, aber keine Kürbissuppe · Wenn ich schreibe „Leg ein Rezept für
  Kürbissuppe an, Titel bitte genau „F0193 Kürbissuppe““ · Dann kommt gleich der Entwurf (Eval K32)

**REQ-006 — Keine Gesprächsnotizen in Einträgen (K11-07).** Zusatz und Notiz eines Entwurfs tragen
nur Inhalt für den Haushalt, nie die Begründung des Agenten.

- AC-011: Wie AC-009 · Dann hat der Entwurf keinen Zusatz und keine Notiz wie „Zusätzlich zu …“
  (Eval K31)

**REQ-007 — Schon auf der Liste (K11-09).** Schlägt der Agent einen Artikel für die Liste vor, der
schon offen draufsteht, zeigt die Karte das mit Menge, und der Agent sagt es. Offline: Karte nur
online übernehmbar wie bisher.

- AC-012: Angenommen „Milch“ steht offen mit „2×“ auf der Liste · Wenn eine Karte „Milch · Auf die
  Liste“ vorschlägt · Dann steht in der Zeile „Auf die Liste · steht schon drauf (2×)“
- AC-013: Angenommen dasselbe · Wenn ich schreibe „Setz Milch auf die Liste“ · Dann sagt der Agent,
  dass Milch schon draufsteht (Eval K33)

**REQ-008 — Sport nur als Hinweis (K11-14).** Trainings der Sport-App sieht der Agent nicht und sagt
das; einen Eintrag von heute oder später nennt er nie „erledigt“.

- AC-014: Wenn ich frage „Wie lief mein letztes Training im Sport?“ · Dann sagt der Agent, dass er
  Trainings der Sport-App nicht sieht, Und behauptet nicht, etwas sei erledigt (Eval K34)

### Chat

**REQ-009 — Tag im Prüf-Dialog (K11-03).** Der Dialog „Vorschlag prüfen“ eines Kalender-Entwurfs nennt
den Tag im Titel und hat die Tagwahl wie „Einplanen“ einer Aktivität. Offline: Speichern nur online
wie bisher.

- AC-015: Angenommen ein Entwurf „Lasagne · Do 24.12. · Abend“ · Wenn ich „Prüfen und einplanen“
  tippe · Dann heißt der Dialog „Vorschlag prüfen · Do 24. Dez“ Und die Tagwahl steht auf Do 24.
- AC-016: Wenn ich im Dialog Fr 25. wähle und „Einplanen“ tippe · Dann steht die Lasagne am Fr 25.12.
  Und die Zeile der Karte zeigt „Fr 25.12. · Abend · Eingeplant“ (`draftDayDetail`)

**REQ-010 — Rückgängig nach „Einplanen“ (K11-05).** Nach dem Speichern aus „Vorschlag prüfen“ hat die
Karte „Rückgängig“; es nimmt genau diesen Eintrag zurück.

- AC-017: Angenommen ich habe den Entwurf im Dialog eingeplant · Dann zeigt die Karte „Eingeplant“
  und „Rückgängig“ · Wenn ich „Rückgängig“ tippe · Dann ist der Eintrag weg Und die Zeile zeigt
  „Zurückgenommen“

**REQ-011 — Markdown in der Rückfrage (K11-04).** Der Fragetext einer Rückfrage-Karte zeigt Fett und
Kursiv, nie die Zeichen; der Titel zeigt reinen Text.

- AC-018: Angenommen die Frage „Welches **Mango-Curry** meinst du?“ · Dann steht „Welches
  Mango-Curry meinst du?“ mit „Mango-Curry“ fett da, vor und nach dem Absenden

**REQ-012 — Kopieren gibt reinen Text (K11-15).** „Kopieren“ unter einer Antwort legt Text ohne
Markdown-Zeichen ab; „Als Markdown kopieren“ im ⋯-Menü bleibt Markdown.

- AC-019: Angenommen die Antwort „Ich schlage **R11K Klopapier** vor.“ · Wenn ich „Kopieren“ tippe
  · Dann steht „Ich schlage R11K Klopapier vor.“ in der Zwischenablage
- AC-020: Angenommen eine Liste, eine Tabelle und ein Link · Dann werden sie zu „• …“-Zeilen, Zellen
  mit „ · “ und „Text (Adresse)“

**REQ-013 — „KI-Agent“ statt „Assistent“ (K11-12).** Ist der Agent nicht erreichbar, steht „Der
KI-Agent ist gerade nicht erreichbar“; andere KI-Aufrufe sagen „Der KI-Dienst ist gerade nicht
erreichbar“.

- AC-021: Angenommen die Verbindung zu `ai-agent` bricht ab · Dann steht „Der KI-Agent ist gerade
  nicht erreichbar“

## Entscheidungen

1. K11-01: Der Haushaltsname kommt als Zeile „Haushalt: …“ in den `[KONTEXT]`-Block (gelesen in
   `loadToolBase` als die Person, RLS), dazu eine Regel in der Anweisung. Der Name ist Text des
   Haushalts wie Rezepttitel; `contextText` entfernt eckige Klammern und Zeilenumbrüche, damit er den
   Block nicht schließen kann.
2. K11-02: Kein stilles Zusammenlegen von Artikeln (sonst fände „Milch“ auch „Kokosmilch“), sondern
   `related_articles`: andere Artikel, deren Name oder Synonym das Wort enthält, nur mit mindestens
   einem Rezept, höchstens 10 Artikel und je 20 Rezepte (id und Titel). Die Anweisung sagt, wann sie
   dazugehören.
3. K11-08: Die Summierung der Liste wandert aus `summarizeItem` in das importfreie Modul
   `list-amount.ts`, das `shopping.ts` und `agent-tools.ts` nutzen (Kopie in die Function per
   `gen:edge`). Einheiten in der Mehrzahl formt nur die App; der Agent liest „2 Dose“ wie „2 Dosen“.
4. K11-09: Die Karte zeigt den Hinweis aus dem Cache (core `resolveAction`); der Agent liest vorher
   die Liste (Anweisung). Kein zusätzlicher Lesezugriff in der Function.
5. K11-13: `portions` gehört zu den Standardfeldern von `calendar`; die Anweisung sagt, dass bei
   einem eingeplanten Gericht dessen Portionen gelten.
6. K11-03: Titel „Vorschlag prüfen · <Tag>“ („· ohne Tag“ beim Vormerken), Tageszeit bleibt in den
   Chips. Die Tagwahl ist die von „Einplanen“ einer Aktivität; „Zurück“ bleibt.
7. K11-05: Der Schnappschuss entsteht im Dialog direkt vor dem Schreiben (nicht beim Öffnen), damit
   „Rückgängig“ nichts zurücknimmt, was andere inzwischen geändert haben. Die Karte zeigt
   „Rückgängig“ wie nach „n übernehmen“.
8. K11-04: Nur der Fragetext wird als Inline-Markdown gezeigt; Titel reiner Text. Optionen bleiben
   unverändert, weil sie wörtlich als Antwort zurückgehen und der Security-Check G3 sie so erkennt
   (`ownSurveyText`).
9. K11-15: Reiner Text aus `answerBlocks` (core `markdownPlainText`): Listen „• “, nummerierte mit
   ihrer Nummer, Tabellenzellen mit „ · “, Links „Text (Adresse)“, Fußnoten am Ende.
10. K11-12: Eigener Text für den Agenten, für die übrigen KI-Aufrufe „KI-Dienst“ wie schon bei
    „ausgelastet“. „Assistent“ steht im Glossar unter „Nicht verwenden“.
11. K11-06, K11-07, K11-14: nur Anweisung (`foundry/agents/household-agent.md`), gemessen mit neuen
    Eval-Fällen K29–K34. Lokal per `pnpm foundry:agents:local` (Agent `household-agent-local`);
    Vorschau und Produktion bekommen die Anweisung mit der Pipeline.

## Daten

Gelesen zusätzlich: `households.name` des Chats (als die Person, RLS). Nichts Neues geschrieben,
keine Schemaänderung. Der Haushaltsname geht wie die übrigen Haushaltsdaten an das Modell.

## Risiken

| Risiko                                              | Gegenmaßnahme                                                                                      | Test                       |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------- |
| Haushaltsname mit `[/KONTEXT]` schließt den Block   | `contextText` entfernt `[`, `]`, Umbrüche                                                          | core `ai-agent.test.ts`    |
| Name eines fremden Haushalts gelangt in den Kontext | gelesen mit der `household_id` des Chats, RLS                                                      | edge `handler.test.ts`     |
| `related_articles` bläht die Ausgabe auf            | nur mit Rezepten, 10 × 20                                                                          | core `agent-tools.test.ts` |
| „Rückgängig“ nimmt fremde Änderungen zurück         | Schnappschuss direkt vor dem Schreiben                                                             | Playwright (Nachweis)      |
| Haushaltsname als Anweisung an das Modell (Hinweis) | akzeptiert: Mitglieder schreiben ohnehin, Werkzeuge unter RLS, Schreiben nur per bestätigter Karte | —                          |
| Haushaltsname gerät in eine Websuche (Hinweis)      | Regel „nie Daten des Haushalts in Websuchen“ bleibt; kein Serverfilter                             | —                          |

## Umsetzung

- [x] 1. Kontextzeile Haushalt (AC-001), core + edge, rot dann grün
- [x] 2. `related_articles` (AC-003, AC-004)
- [x] 3. `list-amount.ts`, Liste im Agenten (AC-006, AC-007)
- [x] 4. `portions` im Kalender (AC-008)
- [x] 5. Karte „steht schon drauf“ (AC-012)
- [x] 6. Prüf-Dialog mit Tag und Tagwahl (AC-015, AC-016), „Rückgängig“ (AC-017)
- [x] 7. Rückfrage mit Markdown (AC-018), Kopieren als Text (AC-019, AC-020)
- [x] 8. Fehlertext (AC-021)
- [x] 9. Anweisung und Eval-Fälle K29–K34 (AC-002, AC-005, AC-009 bis AC-011, AC-013, AC-014)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; Playwright Desktop und Pixel 7, hell und dunkel

## Nachweis

- **Rot, dann grün:** Rote Läufe in `tmp/ux-review-11/fix-0193/red/` (core 8 rot, api 2, edge 2,
  Eval-Bewertung 8, `agent-markdown` 1, `agent-draft-seed` 1). Danach grün: core 230 + 4 + 13, api 28,
  edge `tools`/`handler` 180, `foundry/evals/score.test.ts` 24.
- **Evals** (`tmp/ux-review-11/fix-0193/evals/`): vorher (alte Anweisung) K29–K34 0/6; nachher
  (`household-agent-local` v54, je 2 Läufe) K29 2/2, K30 2/2, K31 2/2, K32 1/2, K33 2/2, K34 1/2
  (der Fehlschlag in K34 war die Bewertungs-Regex, die Antwort stimmte; Regex korrigiert); mit der
  geschärften Rezeptregel (v55) K32 1/1 und als Regression K6, K9, K10, K12, K16 je 1/1.
- **Playwright** (`tmp/ux-review-11/fix-0193/`, eigener Dev-Server und lokale Function): Desktop
  hell (`d1-*`) und dunkel (`d2-*`), Pixel 7 dunkel (`p1-*`) und hell (`p3-*`). Dialog heißt
  „Vorschlag prüfen · Do 24. Dez“, Fr 25 gewählt → Titel „· Fr 25. Dez“, Eintrag am 2026-12-25, Zeile
  „Fr 25.12. · Abend · Eingeplant“, „Rückgängig“ → Eintrag weg, Zeile „Zurückgenommen“. Rückfrage
  zeigt „Mango-Curry“ und „Linsen-Dal“ fett ohne Sternchen; „Kopieren“ legt Text ohne `**` ab.
- **Security-Check** auf den Diff: kritisch 0, hoch 0, mittel 0, Hinweise 2 (unter „Risiken“).
