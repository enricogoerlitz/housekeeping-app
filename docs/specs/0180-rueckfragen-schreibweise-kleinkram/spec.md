---
status: umgesetzt
datum: 2026-12-22
---

# 0180 — Rückfragen, Schreibweise, Hilfsleiste, Kleinkram

**Quelle:** UX-Review 8 vom 22.12.2026, Paket 0180 (`tmp/ux-review-8/PAKETE.md`): sollte E8-01,
E8-03, F8-04, F8-09; Nice-to-have E8-06, E8-07, E8-08, E8-10, E8-12, E8-13, F8-05, F8-06, F8-07,
F8-11, F8-12, S8-11, S8-12, S8-13, S8-15, S8-16, S8-17 sowie F7-11 (`tmp/ux-review-7/PAKETE.md`).
Enrico hat alle „sollte“ und Nice-to-have freigegeben. **Kritischer Pfad:** nein (keine Tabelle,
kein Sync; nur Fenster, Felder, Hinweise und Schreibwege, die es schon gibt).

## Ziel

Was man im Vorratscheck oder im Einkaufen-Modus eingestellt oder getippt hat, geht nicht mehr still
verloren. Die Tastatur des iPhones folgt dem Feld, in dem der Cursor steht: Großschreibung,
Wortvorschläge und die Pfeile ˄ ˅ gehören zu diesem Feld, nicht zum vorigen. Suchfelder
korrigieren nicht. Fenster gehen mit dem Inhalt, den man zuletzt sah, Schritte beginnen oben,
Hinweise liegen nicht auf dem nächsten Knopf.

## Nicht-Ziele

- Nichts an der Bewegung der Tastatur selbst (`keyboard.web.ts`-Gleiten, `keyboard-glide.ts`,
  `keyboard-state.ts`, Gleiten in `overlay.tsx`, `shell.tsx`, Agent-Eingabe): Paket 0179.
- Nichts in Sport (`features/sport/**`).
- Keine Zahlentastatur für „Menge“ der Dauerposten (Entscheidung 3).

## Anforderungen

### Rückfragen statt stillem Verlust

**REQ-001 — Der Vorratscheck fragt vor dem Verwerfen.** Hat man im Vorratscheck („Aus Kalender …“)
Gerichte ab- oder angewählt, einen Dauerposten gewählt, eine Menge, einen Haken, Personen oder
eine Zutat geändert, fragt ein Tipp daneben, Ziehen oder „Abbrechen“ „Änderungen verwerfen?“
(dieselbe Rückfrage wie Spec 0174/0178). Unverändert schließt er ohne Frage. Zurück zu Schritt 1
und wieder „Weiter“ mit denselben Gerichten behält Schritt 2 mit allem, was man dort eingestellt
hat. Quelle: E8-01. Offline: offline vollständig (die Frage braucht kein Netz).

- AC-001: Angenommen Schritt 1, wie er aufging · Wenn ich nichts ändere · Dann zählt das nicht als
  Änderung; ein abgewähltes oder gewähltes Gericht und ein Dauerposten zählen
- AC-002: Angenommen der Vorratscheck mit abgewähltem „Mango-Curry“ oder in Schritt 2 „Zwiebeln“
  auf 3× · Wenn ich neben das Fenster tippe · Dann fragt „Änderungen verwerfen?“; „Weiter
  bearbeiten“ lässt alles stehen
- AC-003: Angenommen Schritt 2 mit Änderungen · Wenn ich „Zurück“ und mit denselben Gerichten
  „Weiter“ tippe · Dann stehen die Änderungen noch da; mit anderen Gerichten rechnet er neu

**REQ-005 — „Zur Liste“ behält den getippten Posten.** Was in „+ Posten hinzufügen“ (Einkaufen)
oder „Was fehlt?“ (Liste) getippt und nicht hinzugefügt ist, steht beim Zurückkommen wieder im
Feld, solange die App offen ist; jedes Feld hat seinen eigenen Entwurf. Quelle: E8-07. Offline:
offline vollständig.

- AC-009: Angenommen „R8b kiwi“ in „+ Posten hinzufügen“ · Wenn ich „Zur Liste“ und wieder
  „Einkaufen“ tippe · Dann steht „R8b kiwi“ im Feld

**REQ-011 — Ein abgelehnter Posten kommt zurück.** Lehnt der Server einen Posten aus „Was fehlt?“
oder „+ Posten hinzufügen“ ab, steht die Zeile wieder im Feld, außer man hat inzwischen Neues
getippt; der Hinweis sagt warum. Quelle: E8-13. Offline: Offline geht der Posten in die
Warteschlange wie bisher (ADR-0008, Nachtrag).

- AC-021: Angenommen eine getippte Zeile · Wenn der Server sie ablehnt · Dann erfährt das Feld es
  und bekommt die Zeile zurück; eine leere Zeile schickt nichts

**REQ-009 — Ein abgelehnter Taschenname bleibt im Fenster.** Lehnt der Server „Anlegen“ einer
Reisetasche ab (es gibt sie schon, das Gerät wusste es noch nicht), bleibt das Fenster mit dem
Namen offen, zeigt „Gibt es schon: …“ und bietet „Öffnen“ an, sobald die Tasche da ist; erst wenn
der Server sie nimmt, öffnet die neue Seite. Quelle: F8-07. Offline: nur online (wie bisher).

- AC-019: Angenommen „R8b Tasche“ gibt es auf dem Server schon · Wenn ich sie anlege · Dann bleibt
  das Fenster mit „Gibt es schon: R8b Tasche“ offen, die vorläufige Tasche geht wieder; nimmt der
  Server sie, öffnet ihre Seite

### Schreibweise und Hilfsleiste

**REQ-002 — Suchfelder korrigieren nicht.** „Was steht an?“ im Kalender schaltet die
Autokorrektur aus; Notizfelder behalten sie (Leitentscheidung E7-05). Quelle: E8-03. Offline:
offline vollständig.

- AC-004: Angenommen „Was steht an?“ · Wenn ich „lasagn nudl currry “ tippe · Dann steht genau das
  im Feld, ohne ersetztes Wort und ohne Korrekturvorschlag

**REQ-004 — Die Tastatur folgt dem Feld.** Auf iPhone und iPad liest die Tastatur ein Feld neu,
sobald der Cursor dorthin wechselt (Tipp, ˄ ˅, ein Fenster, das sein Feld nimmt) und sobald ein
Feld mit Cursor geleert wird („+“, Enter): Großschreibung, Wortvorschläge und Tastaturart sind die
dieses Felds. Ein Cursor, der am Anfang eines Texts landet, steht an dessen Ende. Steht das
Nachbarfeld erst nach dem Gleiten des Fensters im Bild, liest die Tastatur das Feld danach noch
einmal, damit ˄ ˅ es erreichen. Quelle: F8-06, E8-06, F7-11, S8-16, F8-05. Offline: offline
vollständig.

- AC-005: Angenommen „Name“ mit Großschreibung und ein Link-Feld · Wenn der Cursor ins Link-Feld
  wechselt · Dann liest iOS dessen Art (URL, klein, ohne Korrektur); die App hört dabei nur ein
  „focus“
- AC-006: Angenommen der Cursor landet am Anfang von „laktosefrei“ · Wenn der Wechsel fertig ist
  · Dann steht er am Ende
- AC-007: Angenommen „Was fehlt?“ mit „R8b hose“ · Wenn „+“ das Feld leert · Dann beginnt die
  Tastatur groß und schlägt „Ich Ja Das“ vor; ohne iPhone geschieht nichts
- AC-025: Angenommen offene Tastatur und das Gleiten von Spec 0179 · Wenn der Cursor zum Zwilling
  und zurück springt · Dann hört `keyboard.web.ts` kein `blur`/`focusin`, die Tastatur sinkt nicht
- AC-024: Angenommen „Dauerposten anlegen“ mit Cursor in „Artikel suchen“ · Wenn ich hinsehe ·
  Dann ist ˅ aktiv (teilweise, Entscheidung 2)

**REQ-006 — Werte-Knöpfe wirken beim ersten Tipp.** Quelle: F8-09 (unsicher). Offline: offline
vollständig.

- AC-010: Angenommen „Dauerposten anlegen“ mit offener Tastatur nach dem Tippen im „Zusatz“ ·
  Wenn ich „Monatlich“ oder „Wöchentlich“ tippe · Dann wechselt der Rhythmus beim ersten Tipp
  (nicht nachgestellt, Entscheidung 4)

### Fenster und Seiten am Platz

**REQ-003 — „Rezept anlegen“ geht mit dem letzten Inhalt.** Das Fenster leert sein Formular erst
beim nächsten Öffnen, und ein Fenster, das die Seite über einen Link ohne eigenen Verlaufseintrag
geöffnet hat, kommt beim Schließen nicht für ein Bild zurück. Quelle: F8-04. Offline: offline
vollständig.

- AC-008: Angenommen „Rezept anlegen“ mit „R8b suppe“ · Wenn ich „Abbrechen“ › „Verwerfen“ tippe ·
  Dann zeigt das sinkende Fenster bis zuletzt „R8b suppe“; beim nächsten Öffnen ist es leer
- AC-012: Angenommen ein Fenster, das ohne eigenen Verlaufseintrag offen ist · Wenn es schließt
  und der Router die alten Parameter kurz noch einmal meldet · Dann bleibt es zu

**REQ-007 — Nach „Zutat tauschen“ steht die Liste, wo sie stand.** Quelle: E8-08. Offline:
offline vollständig.

- AC-011: Angenommen Schritt 2, nach unten gescrollt bis „Limetten“ · Wenn ich ⇆ › „Zitronen“ oder
  „Zurück“ tippe · Dann steht die Liste an derselben Stelle, „Zitronen statt Limetten“ im Blick
- AC-013: Angenommen eine Liste in einem Scrollbereich · Wenn sich ihr Inhalt inzwischen ändert ·
  Dann setzt `scrollPlaceOf` sie an die gemerkte Stelle; ohne Scrollbereich geschieht nichts

**REQ-008 — Ein neuer Schritt beginnt oben.** Im Fenster „Was steht an?“ beginnt jeder Schritt
(Rezept, Restaurant, Aktivität, Reste, Anlegen) oben; Tippen im selben Schritt behält die Stelle.
Quelle: E8-10. Offline: offline lesend.

- AC-014: Angenommen die Vorschlagsliste ist gescrollt · Wenn ich „Butter Chicken“ oder „Anlegen“
  einer neuen Aktivität tippe · Dann beginnt der Schritt oben

**REQ-010 — Der Titel steht nach einem Schritt wieder oben.** Quelle: F8-11. Offline: offline
vollständig.

- AC-020: Angenommen ein Fenster, dessen Schritt den Titel unter die Knöpfe gesetzt hat · Wenn ich
  zurückgehe · Dann wird der Kopf neu gemessen und der Titel steht wieder zwischen den Knöpfen

**REQ-012 — Ein Hinweis liegt nie auf dem nächsten Knopf.** Würde ein Hinweis unten etwas zum
Drücken verdecken, steht er oben, auch wenn oben ebenfalls Knöpfe sind (bisher blieb er dann
unten). Quelle: E8-12, S8-15. Offline: offline vollständig.

- AC-015: Angenommen unten und oben liegt etwas zum Drücken · Wenn ein Hinweis erscheint · Dann
  steht er oben (**ersetzt** Spec 0033, Entscheidung 12: „oben auch belegt → bleibt unten“, und
  den Test „the top is taken as well: it stays at the bottom“)
- AC-016: Angenommen „Was fehlt?“ mit offener Tastatur · Wenn „R8b hose steht auf der Liste“
  erscheint · Dann steht der Hinweis oben

**REQ-013 — Leere Restaurantsuche nennt den Filter.** Quelle: S8-17. Offline: offline lesend.

- AC-022: Angenommen „Pho“ und nur „Favoriten“ an · Wenn nichts passt · Dann steht „Keine
  Favoriten für „Pho““ mit „Alle zeigen“; mit anderen Filtern „Keine Restaurants für „Pho“ mit
  diesen Filtern“ und „Filter zurücksetzen“

**REQ-014 — „Filter“ gibt den Cursor ab.** „Filter“ öffnet ein Fenster; anders als Werte-Knöpfe
hält er den Cursor des Suchfelds nicht fest. Quelle: S8-13. Offline: offline vollständig.

- AC-023: Angenommen der Cursor im Suchfeld · Wenn ich „Filter“ tippe · Dann gibt das Feld den
  Cursor ab und das Filterfenster öffnet ohne Tastatur

AC-017 und AC-018 sind nicht vergeben.

## Entscheidungen

1. REQ-004: Die Ursache liegt in iOS: Wechselt der Cursor, während das vorige Feld ihn noch
   verliert (das versteckte Feld eines Tipps oder das Zurückholen mit `preventScroll`), oder wird
   ein Feld mit Cursor geleert, behält iOS Umschalttaste, Vorschläge und ˄ ˅ des vorigen Zustands
   (Probe-Seiten, `tmp/ux-review-8/fix-0180/probe/`). Den Zustand neu setzen ohne Fokuswechsel
   (Auswahl, Wert) half nicht. Der Cursor geht deshalb für einen Augenblick zu einem versteckten
   Zwilling mit denselben Eigenschaften und zurück; alle `focus`/`blur` dieses Sprungs werden am
   Fenster abgefangen, die App merkt nichts, die Tastatur bleibt stehen (`keepKeyboardInStep`,
   `refreshKeyboard` in `keyboard-proxy.web.ts`).
   **Zurückgenommen durch Spec 0181, Entscheidung 1:** Der Sprung lief außerhalb des Tipps und
   ließ nach „Weiter bearbeiten“ und „⋯ › Bearbeiten“ den Fokus ohne Tastatur zurück, bei offener
   Tastatur fiel sie beim Feldwechsel kurz weg (UX-Review 9, F9-01/F9-02). REQ-004 mit AC-005,
   AC-006, AC-007 und AC-025 gilt nicht mehr; F8-06, E8-06 und F7-11 sind wieder bekannte Reste.
2. F8-05: WebKit bietet ˄ ˅ nur für Felder an, die beim Wechsel nicht von einem Scrollbereich
   abgeschnitten sind (Probe). Der zweite Durchgang nach dem Gleiten macht ˅ aktiv, sobald das
   Nachbarfeld im Bild ist; ein Feld hinter der Tastatur („Gruppe“ beim Packstück) bleibt grau.
   Teilweise behoben, Rest ist eine Grenze der Plattform.
3. F8-12: „Menge“ der Dauerposten nimmt Einheiten („500 g“). iOS im Browser hat keine Tastatur,
   die mit Zahlen beginnt und Buchstaben behält; eine reine Zahlentastatur sperrte die Einheit.
   Bleibt, wie es ist.
4. F8-09: Im Simulator wirkten „Monatlich“ und „Wöchentlich“ bei offener Tastatur in 12 von 12
   Tipps beim ersten Mal, auch direkt nach dem Tippen und mit offenem Korrekturvorschlag; die
   Werte-Knöpfe halten den Cursor (`KEEPS_FIELD`, Spec 0173/0176). Keine Änderung; kommt es
   wieder, braucht es ein Video vom Gerät.
5. S8-11 (Agent, erste Antwort): gehört zur Bewegung der Tastatur im Agent-Chat (Paket 0179) und
   ist lokal ohne KI nicht nachstellbar. Hier keine Änderung.
6. S8-12 (alte Korrektur-Markierung): Schicht von iOS (Leitentscheidung E7-05). Der Zwilling aus
   Entscheidung 1 setzt die Vorschläge beim Feldwechsel neu; eine Markierung im selben Feld bleibt
   Sache von iOS. Kein eigener Eingriff.
7. E8-07: Der Entwurf lebt wie der Kommentar-Entwurf (Spec 0178, `useKeptDraft`) nur, solange die
   App offen ist; keine Frage beim Verlassen (ein Klick mehr für den häufigen Fall).
8. F8-04: Das Formular leert sich beim Öffnen (Zustand im Rendern angepasst), die Werkzeuge
   (Websuche, KI-Fotos) beim Schließen, damit keine Suche weiterläuft. Die eigentliche Lücke war
   die Adresse: Ein über einen Link geöffnetes Fenster schließt per `replace`, und der Router
   meldete die alten Parameter kurz noch einmal. Dieser Weg nutzt jetzt dieselbe Sperre wie ✕
   (Spec 0174, REQ-004), und sie hält, bis die Adresse 250 ms still steht.

## Daten

Keine Tabelle, kein Sync. Neu in core: `listPickEdited`, `listPickKey`, `addEntryStepKey`,
`restaurantEmptyLabel(query, filter)`; in api: `commitSaved`, `addShoppingItemSaved`,
`createPackingBagSaved`; in ui: `keepKeyboardInStep`, `refreshKeyboard`, `scrollPlaceOf`,
`Chip.opensWindow`.

## Umsetzung

- [x] 1. Vorratscheck: Rückfrage, Schritt 2 bleibt, Stelle nach „Zutat tauschen“ (AC-001–AC-003,
      AC-011, AC-013)
- [x] 2. „Was steht an?“ ohne Autokorrektur (AC-004)
- [x] 3. Tastatur folgt dem Feld (AC-005–AC-007, AC-024, AC-025)
- [x] 4. „Rezept anlegen“ geht mit Inhalt, Adresse ohne Rückkehr (AC-008, AC-012)
- [x] 5. Entwurf im Einkaufen-Modus und abgelehnter Posten (AC-009, AC-021)
- [x] 6. Abgelehnte Reisetasche bleibt im Fenster (AC-019)
- [x] 7. Schritte oben, Titel zurück, Hinweise oben (AC-014, AC-015, AC-016, AC-020)
- [x] 8. Restaurant-Leertext und „Filter“ (AC-022, AC-023)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; iPhone-Simulator hell und dunkel

## Nachweis

- Rot zuerst (`tmp/ux-review-8/fix-0180/red-*.log`): core 5 (`listPickEdited`, `listPickKey`,
  `addEntryStepKey` 2, `restaurantEmptyLabel`), api 4 (`addShoppingItemSaved` 2,
  `createPackingBagSaved` 2), ui 8 (`toastEdge`, `scrollPlaceOf`, `useTitleFit`, Filter-Chip,
  `keepKeyboardInStep`/`refreshKeyboard` 3 gegen eine stillgelegte Fassung; AC-025 nach dem
  Rebase auf 0179 gegen eine Fassung ohne Abfangen, `red-hop.log`); danach grün.
- `pnpm format:check && pnpm check` grün; e2e nicht gelaufen (erst vor dem Release).
- iPhone-Simulator, Safari (Bilder in `tmp/ux-review-8/fix-0180/`, Videos in `f04v/`):

| Befund                     | Ergebnis               | Belege                                                                       |
| -------------------------- | ---------------------- | ---------------------------------------------------------------------------- |
| E8-01 Vorratscheck fragt   | behoben 3/3            | Schritt 1 `p5`, Schritt 2 Menge `p7`, Haken `p10` (dunkel), Schritt 2 bleibt |
| E8-03 Keine Autokorrektur  | behoben 3/3            | `e03.png` (dunkel): „lasagn nudl currry“ bleibt                              |
| E8-06 Klein nach „+“       | behoben 4/4            | vorher `e06b`; `e06f`, `e06-23.png`, Reisetasche `rt6`/`rt7`                 |
| E8-07 „Zur Liste“          | behoben 3/3            | `e07-1.png`, `e07-23.png`                                                    |
| E8-08 Stelle nach Tauschen | behoben 2/2            | „Zurück“ `q3`, „Zitronen“ `q5` (dunkel)                                      |
| E8-10 Schritt oben         | behoben 1/1            | `e10.png` (dunkel)                                                           |
| E8-12 Hinweis oben         | behoben 2/2            | `e06-23.png`                                                                 |
| E8-13 Abgelehnter Posten   | Unit-Test              | Ablehnung lokal nicht auslösbar                                              |
| F8-04 Rezept-Fenster geht  | behoben 3/3            | vorher `f04-dark.png` Bild 2; `f04v/t1-grid.png`, `f04v/t23.png` (dunkel)    |
| F8-05 ˄ ˅ grau             | teilweise              | ˅ aktiv `d1`; „Gruppe“ hinter der Tastatur grau `pk4`/`pk5`, Entscheidung 2  |
| F8-06 Umbenennen klein     | behoben 3/3            | vorher `m1`; `m5` hell, `j4`, `j5` dunkel                                    |
| F8-07 Tasche abgelehnt     | Unit-Test              | braucht ein zweites Gerät mit verspätetem Sync                               |
| F8-09 „Monatlich“          | nicht nachgestellt     | 12/12 Tipps wirkten: `d5`, `d6strip`, `estrip`, `f6strip`, `gstrip`          |
| F8-11 Titel nach Schritt   | Unit-Test              | vorher `f811-before.png`                                                     |
| F8-12 Zahlentastatur       | bewusst unverändert    | Entscheidung 3                                                               |
| S8-11 Agent erste Antwort  | nicht in diesem Paket  | Entscheidung 5                                                               |
| S8-12 Korrektur-Markierung | iOS, nicht behoben     | Entscheidung 6                                                               |
| S8-13 „Filter“ und Cursor  | Unit-Test              |                                                                              |
| S8-15 Hinweis über Knopf   | behoben (Regel AC-015) | gleiche Regel wie E8-12                                                      |
| S8-16 Cursor am Ende       | Unit-Test              | AC-006                                                                       |
| S8-17 Restaurant-Leertext  | Unit-Test              |                                                                              |
| F7-11 Link-Feld nach „˅“   | Unit-Test              | AC-005 (Zwilling mit URL-Art); im Simulator nicht erneut geprüft             |

- Gesehen, nicht Teil des Pakets: Ein Wort mit offenem Korrekturvorschlag zeigt iOS blau
  hinterlegt (`gstrip.png`); das ist die Markierung von iOS, keine Auswahl.
