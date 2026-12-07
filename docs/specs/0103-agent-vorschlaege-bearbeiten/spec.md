---
status: umgesetzt
datum: 2026-12-07
---

# 0103 — Vorschläge des AI Agents korrigieren statt Sackgasse

**Quelle:** Enrico, 07.12.2026: „AI CHAT hat noch Probleme beim Bearbeiten, wenn da irgendwas nicht perfekt
mit Zutaten ist!“ (Produktion, Rezept „Pancakes“, Chat `8cfc8663…`, 06.12.); „Wollte mit einer
DB-Fahrt-PDF Reisen anlegen; hat echt schlecht funktioniert, es gab wieder Fehler und ich konnte sie nicht
bearbeiten“ (Vorschau, Chat `e579f77c…`); Ziel: „Wenn ein Fehler kommt, weil der Agent falsche Daten liefert,
soll man bearbeiten können, was fehlerhaft ist!“ **Kritischer Pfad:** nein (keine Migration, kein RLS,
kein Sync); berührt die Prüfung von Modelldaten in `ai-agent`, deshalb unten eine kurze Risikotabelle.

## Befund (Recherche 07.12., nur lesend)

- **Pancakes (Produktion):** Der Agent las das Rezept mit `get_details`; Zutaten stehen dort als
  „2 EL Butter (geschmolzen, plus etwas zum Braten)“. In `propose_changes` schrieb er daraufhin
  `ingredient_amount` „Butter (geschmolzen, plus etwas zum Braten) = 3 EL“, ebenso „Pistaziencreme
  (Aufstrich)“, „Pistazien (gehackt)“, „TK-Beeren (frisch oder TK, gemischt)“. Die App suchte einen Artikel
  mit genau diesem Namen, fand keinen, und **eine** unbekannte Zutat machte die ganze Zeile (Portionen und
  11 Mengen) zur toten Fehlerzeile „… ist keine Zutat dieses Rezepts“ – ohne „Ändern“. Beleg: Items der
  Foundry-Conversation; `recipes.updated_at` (06.12., 08:50 UTC) liegt vor dem Chat (10:52 UTC), übernommen
  wurde nichts. Der Unit-Test mit den echten Argumenten war rot (`agent-change-apply.test.ts`, AC-010).
- **Reise aus DB-PDF (Vorschau):** Der Chat ist nicht mehr lesbar – die Vorschau wurde am 07.12. neu
  aufgesetzt, `--purge-conversations preview` löscht dabei alle Foundry-Chats der Vorschau. Rekonstruiert
  aus Code und Daten: Die Mitglieder heißen dort „Enrico Goerlitz“, „Beispiel-Enrico“, „Beispiel-Nadja“; das
  Modell kennt sie nur über `household_values` und schreibt laut Werkzeugbeschreibung Vornamen („Enrico“,
  „abwechselnd Enrico, Nadja“). Jeder Fehler war eine Sackgasse: unbekannte Person → ganze Zeile tot; Datum
  nicht `JJJJ-MM-TT` oder Art nicht „Reise/Urlaub“ → Feld still verworfen → „Zeitraum und Personen fehlen“
  ohne „Ändern“; „bis“ vor „von“ → Fehler erst beim Übernehmen.
- **Lokale Agent-Läufe seit 03.12. (143 Aufrufe von `propose_changes`):** `mode: create` mit `entity:
calendar` ergab `{"shown":false,"refused":[]}` – das Modell erfuhr nicht, warum, und versuchte es viermal;
  eine Zutat als Feldname („Spinat“ statt `ingredient_amount`).

## Ziel

Liefert der Agent einen Vorschlag mit falschen oder fehlenden Angaben, sehe ich in der Karte, **was** nicht
passt und warum, korrigiere es dort und übernehme dann. Was stimmt, kann ich sofort übernehmen; der Rest
bleibt zum Korrigieren stehen. Nichts geht verloren, und der Agent liefert seltener falsche Angaben.

## Nicht-Ziele

- Einen anderen Eintrag wählen, wenn das Ziel fehlt („Das Rezept gibt es nicht“, Änderung ohne id): Der
  Agent erfährt es und schlägt neu vor; die Karte bekommt keine Auswahl.
- Einträge von `propose_actions`, die schon die Funktion verwirft (ungültiges Schema): Planen behält „Ändern“
  für Tag und Tageszeit (Spec 0069, AC-088), sonst bleibt `propose_actions`, wie es ist.
- Felder, die es bei der Art nicht gibt („Spinat“ als Feld): Sie bleiben verworfen, der Agent hört es.
- Rezeptentwürfe (`draft_recipe`) und „Mit KI ändern“ (`change_recipe`) haben ihre eigene Bearbeitung.
- Keine neue Tabelle, keine Migration. Den Foundry-Agenten legt die Pipeline bzw.
  `pnpm foundry:agents:local` an, nicht diese Umsetzung.

## Anforderungen

**REQ-001 — Falsche oder fehlende Angaben sind korrigierbar.** Ein Feld von `propose_changes` mit einem Wert,
den die Prüfung nicht nimmt, bleibt mit Wert und Grund in der Karte (statt still herauszufallen); ein Wert,
den die Daten des Haushalts nicht kennen, ebenso; bei „neu anlegen“ fehlende Pflichtfelder (Reise: von, bis,
wer; Dauerposten: Rhythmus) stehen leer mit „Fehlt“. Jede solche Zeile hat „Ändern“: ein Fenster „Angaben
korrigieren“ mit den Feldern der Zeile, dem Grund unter dem Feld, Chips, wo es feste Werte gibt (Mitglieder,
Tageszeiten, Arten, Bereiche, ja/nein, die Zutaten des Rezepts), und „Weglassen“ je Feld. „Fertig“ prüft
erneut und schließt erst, wenn alles passt. Apps ohne diese Fähigkeit bekommen die Karte wie bisher.
Offline: offline lesend (Korrigieren geht, „übernehmen“ braucht Netz wie bisher).

- AC-001: Angenommen der Agent schlägt die Reise „München“ mit „von: 20. Dezember“ und Art „Bahnreise“ vor ·
  Dann steht die Zeile mit „Ein Tag wie 24.12.2026“ bzw. „Eins von: Reise, Urlaub“ und
  „Ändern“ Und „übernehmen“ zählt sie nicht
- AC-002: Angenommen diese Zeile · Wenn ich „Ändern“ tippe, „von“ auf „20.12.2026“ (oder „20.12.“, oder über
  „Kalender“) und die Art auf „Reise“ setze und „Fertig“ tippe · Dann ist die Zeile angehakt Und
  „1 übernehmen“ legt die Reise ab 2026-12-20 an; Tage stehen im Fenster deutsch („20.12.2026“)
- AC-003: Angenommen eine neue Reise ohne „wer“ · Wenn ich „Ändern“ tippe · Dann steht „wer“ leer mit
  „Fehlt“ und den Mitgliedern als Chips Und nach „Beispiel-Nadja“ und „Fertig“ ist die Zeile übernehmbar
- AC-004: Angenommen das Fenster · Wenn ich bei „wer“ „Oma“ eintrage und „Fertig“ tippe · Dann bleibt es
  offen mit „Person „Oma“ gibt es nicht“
- AC-005: Angenommen eine Zeile mit falscher Webseite und richtiger Küche · Wenn ich bei der Webseite
  „Weglassen“ und dann „Fertig“ tippe · Dann ändert die Zeile nur die Küche
- AC-006: Angenommen eine ältere App ohne `edits` · Dann bekommt sie die Karte ohne die falschen Felder,
  eine Zeile nur aus falschen Feldern gar nicht, und das Modell hört `shown: false` mit dem Grund

**REQ-002 — Teilweise übernehmen.** Hat eine Änderung eines vorhandenen Eintrags gültige und falsche Felder,
ist sie angehakt; die Zeile nennt die gültigen Änderungen und darunter „n Angabe(n) passen nicht“ mit
„Ändern“. „übernehmen“ schreibt die gültigen; danach steht „Übernommen · n offen“ mit „Ändern“, und nach dem
Korrigieren lässt sich der Rest übernehmen. Scheitert eine Zeile erst beim Übernehmen (ein Befehl der App
lehnt ab), hat sie ebenfalls „Ändern“. „Neu anlegen“ mit falschen Feldern wartet, bis sie korrigiert oder
weggelassen sind, sonst entstünde ein halber Eintrag. Offline: offline lesend.

- AC-007: Angenommen eine Karte mit zwei Zeilen, eine gültig, eine mit falschem Datum · Wenn ich
  „1 übernehmen“ tippe · Dann ist die gültige übernommen Und die andere steht weiter mit „Ändern“
- AC-008: Angenommen „Pancakes“ mit Portionen 3, „Mehl = 225 g“ und „Kadayif = 30 g“ (keine Zutat) · Dann
  steht „Portionen: 3 statt 2 · Menge: Mehl = 225 g statt 150 g“ angehakt mit „1 Angabe passt nicht“ · Wenn
  ich „1 übernehmen“ tippe · Dann sind Portionen und Mehl geändert Und die Zeile zeigt „Übernommen · 1 offen“
  mit „Ändern“
- AC-009: Angenommen eine Zeile scheitert beim Übernehmen mit einem Grund · Dann steht der Grund mit
  „Ändern“ da Und nach „Fertig“ im Fenster ist sie wieder angehakt

**REQ-003 — Zutaten so, wie das Rezept sie zeigt.** `ingredient_amount` und `ingredient_group` finden die
Zutat auch, wenn der Agent den Zusatz in Klammern, eine Menge davor oder die Variante in eckigen Klammern
mitschreibt („Butter (geschmolzen)“, „2 EL Butter“, „Milch [Vegan]“) – so stehen sie in `get_details`. Gibt
es die Zutat nicht, ist es ein Feld zum Korrigieren mit den Zutaten des Rezepts als Chips. Offline: offline
lesend.

- AC-010: Angenommen „Pancakes“ wie in Produktion · Wenn die erste Karte des Agenten vom 06.12. kommt · Dann
  ist sie ohne Fehler übernehmbar mit Portionen 3 und allen 11 Mengen (auch „1,5 Prise“ und „1,5“ Eier)
- AC-011: Angenommen Milch in den Varianten „Klassisch“ und „Vegan“ · Wenn „Milch [Vegan] = 250 ml“ kommt ·
  Dann ändert sich nur die Zeile der Variante „Vegan“
- AC-012: Angenommen die Mengen „1,5 Prise“ und „1,5“ · Wenn ich übernehme · Dann speichert die App sie als
  Mengen der Zutaten
- AC-013: Angenommen „Kadayif = 30 g“ · Dann zeigt „Ändern“ „„Kadayif“ ist keine Zutat dieses Rezepts“ und
  die 11 Zutaten als Chips

**REQ-004 — Personen und Zeitraum einer Reise.** „wer“ (Reise, Termin, wer kocht, wer es macht) findet ein
Mitglied auch am Vornamen oder an einem Wort seines Namens, wenn genau eins passt; sonst ist es ein Feld zum
Korrigieren („… gibt es nicht“ / „… ist nicht eindeutig“). „bis“ vor „von“ steht vor dem Übernehmen am Feld
„bis“. Offline: offline lesend.

- AC-014: Angenommen die Mitglieder „Enrico Goerlitz“, „Beispiel-Enrico“, „Beispiel-Nadja“ · Wenn „wer:
  Enrico, Nadja“ kommt · Dann sind es Enrico Goerlitz und Beispiel-Nadja Und mit einem weiteren Mitglied
  „Enrico Meyer“ steht „„Enrico“ ist nicht eindeutig“
- AC-015: Angenommen „bis: 2026-12-18“ und „von: 2026-12-20“ · Dann steht „„Bis“ liegt vor „Von““ am Feld
  „bis“ Und nichts ist übernehmbar

**REQ-005 — Bessere Vorschläge.** Das Modell hört, was es falsch machte, und die Werkzeugbeschreibung sagt es
vorher: Zutaten nur mit dem Artikelnamen ohne Menge und Zusatz; Personen genau wie in `household_values`
(`members`); Hin- und Rückfahrt sind eine Reise; Tage als `JJJJ-MM-TT`; Termine legt `propose_actions` mit
`plan` an. Offline: nur online (Agent).

- AC-016: Angenommen `propose_changes` mit `mode: create` und `entity: calendar` · Dann hört das Modell
  `error: not_creatable` mit dem Hinweis auf `plan`
- AC-017: Angenommen die Werkzeugbeschreibung von `propose_changes` und die Instruktion · Dann nennen sie die
  Regeln von REQ-005, und das YAML trägt genau die Parameter aus core (`foundry/src/run.test.ts`)
- AC-018: Angenommen eine Karte mit falschen Feldern · Dann hört das Modell `to_fix` (Anzahl) und dass die
  Person sie in der Karte korrigiert, dazu `refused` wie bisher

## Entscheidungen

1. Falsche Werte bleiben mit `problem` an ihrem Feld (`AgentFieldChangeSchema`), begrenzt wie jeder Wert
   (4000 Zeichen, ohne Steuerzeichen). Ersetzt in Spec 0069, REQ-006 „ein falscher Wert fällt allein
   heraus“; unbekannte Felder fallen weiter heraus.
2. Neues Flag `edits: true` in `send` und `load` (wie `full`): Nur dann kommen Felder mit `problem`; ohne es
   streicht die Funktion sie (`extraForApp`), weil ältere Apps strikt prüfen.
3. Was die Daten nicht kennen, prüft weiter die App (core `resolveChange`), jetzt **je Feld**
   (`fieldProblems`) statt je Zeile. Nur Änderungen vorhandener Einträge werden teilweise übernommen;
   „neu anlegen“ wartet auf alle Felder.
4. Personen: genauer Name → eindeutiger Vorname → eindeutiges Wort des Namens; die Karte zeigt die
   gefundenen Namen, so ändert niemand unbemerkt die falsche Person.
5. Zutaten: genauer Artikelname → ohne `[Variante]` → wie eine getippte Zeile gelesen (Menge und
   „(Zusatz)“ weg, `parseSmartInput`); Zusatz bzw. Variante wählen unter mehreren Zeilen derselben Zutat aus.
6. Das Fenster „Angaben korrigieren“ prüft Format (core `checkChangeValue`) und Daten (`resolveAction`)
   vor dem Schließen; es schreibt nichts, übernommen wird wie bisher über die Karte. Tage tippt und sieht
   man deutsch („20.12.2026“, „20.12.26“, „20.12.“ = der nächste solche Tag ab heute), gespeichert wird
   `JJJJ-MM-TT`; daneben „Kalender“ mit dem Monatskalender von „Anderes Datum …“ (Nachtrag 07.12.,
   Koordinator). „Weglassen“ ist ein Link-Knopf mit ✕.
7. Der Foundry-Agent wird nicht deployt: YAML und Instruktion ändern sich im Repo; Vorschau und Produktion
   übernimmt die Pipeline, lokal `pnpm foundry:agents:local`.

## Daten

Keine Schema-Änderung. Gelesen wie bisher (Cache, `agentProposalData`); geschrieben nur über die Befehle der
App. Neu im Stream: `problem` an einem Feld (Text der Prüfung, ohne Personenbezug). Entfällt: nichts.

## Risiken

| Risiko                                                          | Gegenmaßnahme                                                                      | Test                                           |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------- |
| Ein vom Modell untergeschobener Wert wird ungeprüft geschrieben | Felder mit `problem` laufen nie in einen Befehl; nach „Ändern“ erneute Prüfung     | `agent-change-apply.test.ts` AC-001            |
| Link „javascript:…“ im Korrekturfenster                         | nur als Text im Eingabefeld, nie als Link; übernommen erst nach `checkChangeValue` | `agent-changes.test.ts` (Webseite)             |
| Ältere App bricht an einem unbekannten Schlüssel                | `problem` nur mit `edits: true`                                                    | `ai-agent-c.test.ts`, `handler.test.ts` AC-006 |
| Falsche Person durch lockeren Namensvergleich                   | nur eindeutige Treffer; die Zeile zeigt die Namen aus den Daten                    | AC-014                                         |

## Umsetzung

- [x] 1. core `agent-changes.ts`: `problem` am Feld, `checkChangeValue`, `invalid` (not_creatable),
      bessere Hinweise (AC-001, AC-004, AC-016, AC-017)
- [x] 2. core `agent-change-apply.ts`: Probleme je Feld, Teil-Übernahme, Zutaten- und Personensuche,
      bis/von, `editableChange`, `editChangeAction`, `restOfChange` (AC-003, AC-008, AC-010–AC-015)
- [x] 3. core `ai-agent.ts` und `agent-proposals.ts`: `edits`, `extraForApp`, `withoutFieldProblems`
      (AC-006)
- [x] 4. Edge `ai-agent`: `edits`, `to_fix`, `not_creatable`; `node scripts/gen-edge.mjs` (AC-006, AC-016,
      AC-018)
- [x] 5. api: `edits: true` bei send und load; Backend-Test der Mengen „1,5“ (AC-012)
- [x] 6. App: „Ändern“ für Änderungszeilen, Fenster „Angaben korrigieren“, Teil-Übernahme, Scheitern beim
      Übernehmen (AC-002, AC-003, AC-005, AC-007–AC-009)
- [x] 7. Instruktion `household-agent.md` und YAML (AC-017)
- [x] 8. e2e `e2e/rundgang-agent-bearbeiten-0103.spec.ts` geschrieben und typgeprüft, **nicht** gelaufen
- [x] 9. Screenshots Handy und Desktop, hell und dunkel → `tmp/ui-verify/0103/`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- Rot zuerst: `pnpm --filter @housekeeping/core exec vitest run src/agent-changes.test.ts
src/agent-change-apply.test.ts src/ai-agent-c.test.ts` – 20 rot, darunter die echten Produktionsargumente
  („„Butter (geschmolzen, plus etwas zum Braten)“ ist keine Zutat dieses Rezepts“, „Person „Enrico“ gibt es
  nicht“); Edge `handler.test.ts -t "spec 0103"` – 2 rot (ohne `edits` im Schema); api
  `ai-agent.backend.test.ts` – 1 rot (`edits` fehlte). Danach grün.
- core 2812 Tests, api 1225, Edge 563, foundry 23 grün; `pnpm format:check && pnpm check` und
  `pnpm build:web` grün (07.12.2026).
- e2e `e2e/rundgang-agent-bearbeiten-0103.spec.ts` (AC-001–AC-004, AC-006, AC-008, AC-012) geschrieben und
  typgeprüft, nicht gelaufen (läuft mit der vollen Suite vor der Veröffentlichung).
- Oberfläche: Handy (390 pt, Web) und Desktop, hell und dunkel, Karte, Fenster, Fehler im Fenster und
  korrigierte Karte in `tmp/ui-verify/0103/` (lokal). Nicht im iPhone-Simulator geprüft. Gefunden und
  behoben: Eine Zeile mit fehlenden **und** falschen Angaben nannte nur „Zeitraum und Personen fehlen“; jetzt
  „3 Angaben passen nicht“.
- Nicht deployt: Foundry-Agent (YAML/Instruktion nur im Repo), keine Vorschau.
