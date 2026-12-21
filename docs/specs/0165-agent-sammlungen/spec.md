---
status: freigegeben
datum: 2026-12-20
---

# 0165 — KI-Agent: Sammlungen verwalten

**Quelle:** Enricos Wunsch vom 20.12.2026 („Ich wollte Rezepte in eine Sammlung verlinken, dafür gibt
es keine Tools. Bitte unterstütz das Verwalten von Sammlungen – alles!“), echter Fall im Chat vom
11.12.2026: „Wir haben eine Silvester Sammlung. Kannst du das Rezept dort verlinken?“ – der Agent
konnte es nicht. Entscheidungen am 20.12.2026 freigegeben. **Kritischer Pfad:** ja, am Rand – Löschen
(eine Sammlung) und Vorschläge, die Daten des Haushalts ändern; keine Migration, kein eigener
Schreibweg, kein neues RLS.

## Ziel

Bittet man den KI-Agenten, ein Rezept in eine Sammlung zu legen, eine Sammlung anzulegen, umzubenennen,
umzusortieren oder zu löschen, schlägt er genau das als Karte im Chat vor: oben der Name der Sammlung,
darunter kurz, was sich ändert („+ Raclette-Waffeln“, „– Fondue“, „neu sortiert“). Mit „Übernehmen“
ist es gespeichert, genau wie von Hand auf der Seite der Sammlung; vorher ist nichts geändert.

## Nicht-Ziele

- Keine Sammlungen in Sammlungen und kein Teilen von Sammlungen.
- Der Agent schreibt nie selbst: ohne „Übernehmen“ (beim Löschen: ohne eigene Bestätigung) ändert sich
  nichts.
- Kein neuer Dialog für Sammlungen und kein eigenes Werkzeug: die Karte von `propose_changes` und
  `propose_actions` reicht. Eigene Zutaten, Notizen, Fotos und Bewertungen einer Sammlung ändert der
  Agent hier nicht (die gehen wie bisher über `entity recipe` bzw. von Hand).
- Keine Suche nach Bedeutung in Listen (bleibt im Agent, Entscheidung 05.12.).

## Anforderungen

### Lesen

**REQ-001 — Inhalt einer Sammlung lesen.** `list_recipes` hat das Feld `contents` („Enthält“): je
Sammlung ihre Rezepte in ihrer Reihenfolge, mit eigenen Portionen und Variante, und zeigt es bei
`kind collection` immer. Quelle: ohne Inhalt kann der Agent nichts entfernen oder umsortieren.
Offline: nur online (der Agent läuft nur online).

- AC-001: Angenommen die Sammlung „Silvester“ enthält „Fondue“ (4 Portionen) und „Raclette“ · Wenn der
  Agent `list_recipes` mit `kind collection` aufruft · Dann steht bei „Silvester“ `contents`
  [„Fondue (4 Portionen)“, „Raclette“]

### Vorschlagen

**REQ-002 — Sammlung anlegen.** `propose_changes` mit `entity collection`, `mode create`: `name` ist
der Titel, dazu optional `servings` und je Rezept ein Feld `add_recipe` in der gewünschten
Reihenfolge. Quelle: „Leg eine Sammlung … mit A, B, C an“. Offline: nur online.

- AC-002: Angenommen Rezepte „Gans“, „Rotkohl“, „Klöße“ und keine Sammlung „Weihnachten“ · Wenn der
  Agent `create` „Weihnachten“ mit drei `add_recipe` vorschlägt und ich „1 übernehmen“ tippe · Dann
  gibt es die Sammlung „Weihnachten“ mit den drei Rezepten in dieser Reihenfolge, in einem
  `apply_changes`
- AC-003: Angenommen es gibt schon eine Sammlung „Silvester“ · Wenn der Agent `create` „Silvester“
  schickt · Dann zeigt der Chat keine Karte und der Agent hört „gibt es schon“ mit der id

**REQ-003 — Umbenennen und Portionen.** Felder `title` und `servings` einer vorhandenen Sammlung
(`mode change` mit ihrer id). Offline: nur online.

- AC-004: Angenommen die Sammlung „Silvester“ mit 4 Portionen · Wenn ich den Vorschlag `title`
  „Silvester 2026“ und `servings` „8“ übernehme · Dann heißt sie „Silvester 2026“ mit 8 Portionen,
  die Karte zeigt „Titel: Silvester 2026 statt Silvester · Portionen: 8 statt 4“

**REQ-004 — Rezepte hinzufügen.** `add_recipe` „Titel“ legt ans Ende, „Titel = 2“ an Platz 2; der
Titel steht wie gelesen oder als id. Offline: nur online.

- AC-005: Angenommen „Silvester“ enthält „Fondue“ · Wenn ich den Vorschlag `add_recipe`
  „Raclette-Waffeln“ übernehme · Dann enthält „Silvester“ „Fondue“, „Raclette-Waffeln“ und die Zeile
  zeigt „+ Raclette-Waffeln“
- AC-006: Angenommen „Silvester“ enthält „Fondue“, „Raclette“ · Wenn ich `add_recipe`
  „Raclette-Waffeln = 1“ übernehme · Dann steht „Raclette-Waffeln“ an erster Stelle

**REQ-005 — Entfernen, umsortieren, Portionen und Variante je Rezept.** `remove_recipe` „Titel“,
`move_recipe` „Titel = Platz“, `recipe_servings` „Titel = 4“ (leer nach = heißt wie die Sammlung) und
`recipe_variant` „Titel = Variante“ (leer nach = Standard). Die Rezepte selbst bleiben. Offline: nur
online.

- AC-007: Angenommen „Silvester“ enthält „Fondue“, „Raclette“ · Wenn ich `remove_recipe` „Fondue“
  übernehme · Dann enthält „Silvester“ nur „Raclette“, das Rezept „Fondue“ gibt es weiter, die Zeile
  zeigt „– Fondue“
- AC-008: Angenommen „Silvester“ enthält „Fondue“, „Raclette“ · Wenn ich `move_recipe` „Raclette = 1“
  übernehme · Dann ist die Reihenfolge „Raclette“, „Fondue“ und die Zeile zeigt „neu sortiert“
- AC-009: Angenommen „Silvester“ enthält „Fondue“ mit Variante „Klassisch“ und „Vegetarisch“ · Wenn ich
  `recipe_servings` „Fondue = 6“ und `recipe_variant` „Fondue = Vegetarisch“ übernehme · Dann hat
  „Fondue“ in „Silvester“ 6 Portionen und die Variante „Vegetarisch“

### Prüfen

**REQ-006 — Vorab prüfen, klar sagen.** Jede Sammlungs-Zeile wird geprüft, bevor eine Karte erscheint
(in der Edge Function gegen die Daten des Haushalts) und noch einmal in der App vor dem Übernehmen.
Was nicht geht, hört der Agent je Feld mit Problem und Lösung; die Karte erscheint erst, wenn alles
passt. Offline: nur online.

- AC-010: Angenommen kein Rezept heißt „Raclette Waffeln“ · Wenn der Agent `add_recipe` „Raclette
  Waffeln“ schickt · Dann zeigt der Chat keine Karte und der Agent hört „Rezept „Raclette Waffeln“
  gibt es nicht“ mit ähnlichen Titeln
- AC-011: Angenommen „Weihnachten“ ist eine Sammlung · Wenn der Agent sie mit `add_recipe` in
  „Silvester“ legen will · Dann hört er „„Weihnachten“ ist eine Sammlung – eine Sammlung enthält nur
  Rezepte“ und es erscheint keine Karte
- AC-012: Angenommen „Silvester“ enthält „Fondue“ · Wenn der Agent `add_recipe` „Fondue“ und
  „Raclette“ schickt · Dann zeigt die Karte „+ Raclette“ und „Fondue ist schon drin“, und übernommen
  wird nur „Raclette“; schickt er nur „Fondue“, steht in der Zeile „Ist schon so“ ohne „Übernehmen“
- AC-013: Angenommen „Silvester“ enthält 49 Rezepte · Wenn der Agent zwei weitere hinzufügen will ·
  Dann hört er „Höchstens 50 Rezepte je Sammlung“ und es erscheint keine Karte
- AC-014: Angenommen eine Sammlung mit 25 Rezepten · Wenn der Agent 21 `remove_recipe` in einer Zeile
  schickt · Dann hört er „Höchstens 20 Rezepte auf einmal entfernen“ mit dem Rat, den Rest in einer
  zweiten Karte vorzuschlagen
- AC-015: Angenommen eine id, die keine Sammlung dieses Haushalts ist (fremder Haushalt, ein Rezept,
  ausgedacht) · Wenn der Agent damit `change` schickt · Dann hört er „Die Sammlung gibt es nicht“ und
  es erscheint keine Karte
- AC-016: Angenommen `remove_recipe` „Raclette“, aber „Silvester“ enthält kein „Raclette“ · Wenn der
  Agent das schickt · Dann hört er „„Raclette“ ist nicht in der Sammlung“
- AC-017: Angenommen die Karte steht und auf einem anderen Gerät ändert sich „Silvester“ · Wenn ich
  „1 übernehmen“ tippe · Dann wird nichts geändert, die Zeile ist abgewählt und zeigt „Inzwischen
  geändert – prüf es und wähl es neu“

### Übernehmen

**REQ-007 — Karte und Übernehmen.** Eine Sammlungs-Zeile ist eine Zeile der bekannten Karte: Titel
der Sammlung (bei neuen „Neue Sammlung“), darunter je Änderung eine kurze Zeile. „n übernehmen“ macht
je Zeile genau ein `apply_changes` über die Befehle der Seite (`createCollection`, `updateRecipe`,
`applyContents`); „Rückgängig“ nimmt es zurück; danach steht die Sammlung als Karte im Chat. Kein
„Prüfen und ändern“ (Sammlungen haben keinen Dialog). Offline: nur online – „Übernehmen“ ist
deaktiviert mit dem bekannten Hinweis.

- AC-018: Angenommen eine Karte mit `add_recipe` und `remove_recipe` für „Silvester“ · Wenn ich „1
  übernehmen“ tippe · Dann geht genau ein `applyChanges` an den Server und unter der Karte erscheint
  die Sammlung „Silvester“
- AC-019: Angenommen übernommen · Wenn ich „Rückgängig“ tippe · Dann enthält „Silvester“ wieder, was
  sie vorher enthielt

**REQ-008 — Sammlung löschen.** `propose_actions` mit `delete_collection`: nur wenn die Person es in
ihrer Nachricht wünscht, als eigene Zeile mit „Löschen …“ und eigener Bestätigung, nie zusammen mit
anderen angehakt. Die Rezepte bleiben. Offline: nur online.

- AC-020: Angenommen die Sammlung „Silvester“ mit zwei Rezepten · Wenn ich „Lösche die Sammlung
  Silvester“ schreibe, „Löschen …“ tippe und bestätige · Dann ist die Sammlung weg, beide Rezepte gibt
  es weiter, die Zeile zeigt „Sammlung löschen · Rezepte bleiben“
- AC-021: Angenommen meine Nachricht wünscht kein Löschen · Wenn der Agent `delete_collection` schickt
  · Dann erscheint keine Zeile und er hört, dass Löschen nur auf Wunsch geht

**REQ-009 — Anweisung und Prüffälle.** Die Anweisung sagt: zum Verlinken die Sammlung suchen
(`search_household` oder `list_recipes kind collection`), dann vorschlagen; nie behaupten, es sei
erledigt, bevor die Person übernommen hat. Neue Prüffälle K25–K28. Offline: –.

- AC-022: Angenommen der Prüffall „Füg Fondue zur Sammlung Silvester hinzu“ · Wenn er läuft · Dann
  ruft der Agent `propose_changes` mit `entity collection`, der id von „Silvester“ und `add_recipe`
  „Fondue“ auf und sein Text sagt nicht „erledigt“ oder „hinzugefügt“

**REQ-010 — Ältere App.** Eine App ohne die Angabe `collections` bekommt keine Sammlungs-Zeilen; ist
eine Karte dann leer, hört der Agent „Die Person muss die App neu laden“. Offline: –.

- AC-023: Angenommen eine Anfrage ohne `collections` · Wenn eine Karte eine Sammlungs-Zeile und eine
  Rezept-Änderung hat · Dann kommt nur die Rezept-Änderung an

## Entscheidungen

1. **`propose_changes` mit `entity collection` statt eines neuen Werkzeugs** (Enrico freigegeben,
   Entscheidung 1): Karte, Prüfung mit `problems`/`fix`, Übernehmen, „Inzwischen geändert“ und
   „Rückgängig“ gibt es schon; neu ist nur eine Art mit ihren Feldern. Der Inhalt sind Felder wie
   `ingredient_amount` beim Rezept: je Rezept ein Feld „Titel = Wert“. Das ist die Form mit den
   wenigsten neuen Begriffen.
2. **Anlegen nur für Sammlungen über `propose_changes`** (`mode create`): Neues geht sonst über
   `propose_drafts` (Spec 0127). Eine Sammlung hat aber keinen eigenen Dialog mit Rezeptwahl, den ein
   Entwurf öffnen könnte; die Karte zeigt Titel und Rezepte vollständig.
3. **Löschen ist `delete_collection` in `propose_actions`** wie `delete_recurring`: der Lösch-Weg mit
   Wunsch-Prüfung (`deleteWished`) und Einzelbestätigung (`AGENT_DELETE_KINDS`) existiert dort; der
   Befehl ist `deleteRecipe` der Seite (Rezepte bleiben, Rückgängig über `restore_recipe`).
4. **Vorab prüfen in der Edge Function, Karte nur ohne Problem:** Die Felder einer Sammlung lassen
   sich in der Karte nicht korrigieren (kein Dialog). Darum zeigt der Chat eine Sammlungs-Zeile nur,
   wenn alles passt; sonst hört der Agent je Feld Problem und Lösung und schickt neu (wie Spec 0113).
   Die Regeln stehen einmal in core (`agent-collections.ts`) und laufen in Edge und App gleich.
5. **„Schon drin“ wird übersprungen**, mit Hinweis in der Zeile; hat die Zeile sonst nichts, ist sie
   „Ist schon so“ (wie bei anderen Änderungen).
6. **Mehr als 20 Entfernungen werden abgelehnt, nicht geteilt:** eine Zeile ist ein `apply_changes`
   mit höchstens 20 Löschungen (`COLLECTION_LIMITS.removeAtOnce`); der Agent schlägt den Rest danach
   vor.
7. **Entfernen aus einer Sammlung gilt nicht als Löschen, ist aber nie vorab angehakt:** die Rezepte
   bleiben, „Rückgängig“ geht, die Zeile zeigt „– Titel“ ausdrücklich; darum braucht sie keinen
   Lösch-Wunsch. Nimmt eine Zeile Rezepte heraus, hakt die Person sie selbst an; darunter steht „Nimmt
   Rezepte aus der Sammlung – prüf es“ (wie „Leert ein Feld …“, Spec 0128). Nur Hinzufügen,
   Umsortieren, Umbenennen und Portionen sind vorab angehakt. Grund: Sicherheitsprüfung vom 20.12. –
   eine eingeschleuste Anweisung soll nichts mit einem einzigen Tippen herausnehmen.
8. **Bis zu 60 Felder je Sammlungs-Zeile** (sonst 12), damit 50 Rezepte in eine Karte passen; nur
   Apps mit `collections` bekommen solche Zeilen.
9. **Rezepte per Titel oder id:** die id gewinnt; ein Titel muss genau passen (wie `ingredient_amount`
   den Artikel); mehrere Rezepte gleichen Titels → „nimm die id“.
10. **Ändert Spec 0127, AC-006:** `mode` kennt wieder `create`, aber nur für `entity collection`
    (die Beschreibung sagt es); für alle anderen Arten bleibt Neues bei `propose_drafts`, und
    `create` wird dort weiter abgelehnt.
11. **Ältere App sieht nichts statt einer leeren Karte:** zeigt die App eine Karte aus
    `propose_actions` nicht (z. B. `delete_collection` ohne `collections`), hört der Agent
    `app_too_old` statt „gezeigt“ – wie schon bei `propose_changes`.
12. OFFEN: Eine neue Sammlung bekommt ohne `servings` 2 Portionen (Standard von `createRecipe`, wie
    „Neu“ → „Sammlung“). Annahme: passt; sonst schlägt der Agent `servings` mit vor.

## Daten

Gelesen: `recipes` (id, kind, title, servings, variants) und `collection_recipes` des Haushalts des
Chats, als die Person (RLS, `household_id`). Geschrieben nur von der App beim Übernehmen: `recipes`
(neue Sammlung, Titel, Portionen) und `collection_recipes` (anlegen, Portionen, Variante, `sort`,
löschen) in einem `apply_changes`; Löschen der Sammlung über `delete_recipe`. Keine
Schema-Änderung, keine neuen personenbezogenen Daten.

## Risiken

| Risiko                                                  | Gegenmaßnahme                                                                         | Test           |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------- |
| Sammlung oder Rezept eines fremden Haushalts            | Edge liest nur den Haushalt des Chats (RLS + Filter); App nur ihren Cache             | AC-015         |
| Eingeschleuste Anweisung löscht eine Sammlung           | `delete_collection` nur mit Lösch-Wunsch der Person, nie angehakt, eigene Bestätigung | AC-020, AC-021 |
| Eingeschleuste Anweisung leert eine Sammlung            | Zeilen mit `remove_recipe` nie vorab angehakt, Hinweis, „Rückgängig“ (Entscheidung 7) | AC-007         |
| Abgeschnittenes Lesen (PostgREST `max_rows`)            | Edge liest Rezepte und Inhalte seitenweise wie die Lese-Werkzeuge (`readRows`)        | Edge-Tests     |
| Halb übernommene Änderung                               | eine Zeile = ein `apply_changes`, Prüfung vor dem Schreiben                           | AC-018         |
| Änderung auf altem Stand überschreibt ein anderes Gerät | `seen` aus Sammlung und Inhalt, „Inzwischen geändert“                                 | AC-017         |
| Mehr als 50 Rezepte oder Sammlung in Sammlung           | core-Prüfung vorab, Server lehnt zusätzlich ab (`too_many_collection_recipes`)        | AC-011, AC-013 |
| Ältere App bricht an unbekannter Art                    | Zeilen nur mit `collections`                                                          | AC-023         |
| Abgemeldet oder fremder Chat                            | unverändert: `requireMember` vor jedem Lauf (Spec 0066)                               | Edge-Tests     |

## Umsetzung

- [x] 1. core `agent-changes.ts`: Art `collection`, Felder, Prüfart `recipe`, 60 Felder (AC-002 – AC-009)
- [x] 2. core `agent-collections.ts`: Plan, Zeilen, Probleme, `seen` (AC-004 – AC-017)
- [x] 3. core `agent-apply.ts`, `agent-change-apply.ts`, `agent-proposals.ts`: Auflösen, `delete_collection`,
      `collections` in `extraForApp` (AC-018 – AC-021, AC-023)
- [x] 4. core `agent-tools.ts`: `contents` in `list_recipes` (AC-001)
- [x] 5. Edge `proposals.ts`, `handler.ts`: Prüfung vorab, Lösch-Wunsch, `collections` (AC-003, AC-010 – AC-016, AC-021)
- [x] 6. api: `changeCollection`, Löschen, `collections: true`, `ProposalData.collectionRecipes` (AC-002 – AC-009, AC-018 – AC-020)
- [x] 7. App-Karte: Zeilen als Liste, kein „Prüfen und ändern“ (AC-005, AC-007, AC-008)
- [x] 8. Anweisung, YAML, Prüffälle K25–K28 (AC-022)
- [x] 9. e2e `rundgang-agent-sammlungen-0165.spec.ts` (AC-005, AC-018)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, `pnpm gen:edge` aktuell,
      Edge-Tests `ai-agent/` grün

## Nachweis

- **Rot zuerst:** core `agent-collections.test.ts` gegen einen leeren Plan: 26 rot; `agent-tools`
  AC-001 rot; Edge `handler.test.ts` (Sammlungen): 4 rot, 2 schon grün (AC-020/021 und AC-023;
  ihre Kernregeln waren in core rot); api `agent-collections.backend.test.ts`: 5 rot; `ai-agent.backend.test`
  ohne `collections: true` rot. Nach der Sicherheitsprüfung noch einmal: „Entfernen nicht angehakt“
  (core, 1 rot) und „ältere App hört `app_too_old`“ (Edge, 1 rot), danach grün.
- **Grün:** core 190 Dateien / 3849 Tests; Edge `ai-agent/` 223 Tests, `tsc` sauber; foundry 76
  Tests; api Backend-Tests; `node scripts/gen-edge.mjs --check` aktuell; `pnpm format:check`,
  `pnpm check` (lint, typecheck, Tests, Abdeckung core 97 %, api 93,6 %, knip) und `pnpm build:web`
  grün.
- **e2e** `rundgang-agent-sammlungen-0165.spec.ts`: typgeprüft und gelintet, nicht gelaufen – Port
  8790/8791 belegt der e2e-Server einer anderen Arbeitskopie; läuft mit der vollen e2e-Runde.
- **Prüffälle K25–K28:** geschrieben und von `score.test.ts` abgedeckt, nicht gegen das echte Modell
  gelaufen – das braucht den lokalen Agenten mit der neuen Anweisung (`foundry:agents:local`) und die
  lokale Edge Function aus dieser Arbeitskopie; beides teilen sich gerade andere Agenten.
- **Sicherheitsprüfung** (`security-auditor`, 20.12.): 0 kritisch, 0 hoch. Mittel: Entfernen war
  vorab angehakt → Entscheidung 7. Niedrig: Lesen über `max_rows` abgeschnitten → seitenweise;
  Rechenaufwand des Plans → Nachschlagen über Maps je Lesen. Hinweis: `propose_actions` meldete einer
  älteren App „gezeigt“ → Entscheidung 11. Alle behoben.
- **Oberfläche** nicht im Browser oder Simulator angesehen (Karte nutzt die bestehende Zeile mit
  Untertitel); gehört in die nächste Vorschau.
