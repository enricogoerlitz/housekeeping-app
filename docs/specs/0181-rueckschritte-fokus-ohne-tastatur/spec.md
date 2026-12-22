---
status: umgesetzt
datum: 2026-12-22
---

# 0181 — Rückschritte: Fokus ohne Tastatur, Tastatur fällt beim Feldwechsel

**Quelle:** UX-Review 9 vom 22.12.2026, Paket 0181 (`tmp/ux-review-9/PAKETE.md`): sollte F9-01,
F9-02, F9-03, S9-01, E9-01, E9-02, E9-03, F9-07, F9-09; Nice-to-have S9-14, F9-12, E9-07, E9-06,
F9-15, F9-16. Enrico hat alle „sollte“ und Nice-to-have freigegeben. **Kritischer Pfad:** nein
(keine Tabelle, kein Sync; nur Fokus und Tastatur in Fenstern, die es schon gibt).

## Ziel

Wer auf iPhone oder iPad tippt, bekommt mit dem Cursor auch die Tastatur: nach „Weiter
bearbeiten“, nach „⋯ › Bearbeiten“, beim ersten Tipp auf eine Menge im Vorratscheck. Beim Wechsel
von Feld zu Feld bleibt die Tastatur stehen, statt kurz wegzufallen und wiederzukommen. Knöpfe, die
nur etwas umschalten oder rollen, lassen Cursor und Tastatur, wo sie sind.

## Nicht-Ziele

- Nichts an der Bewegung der Tastatur selbst (`keyboard-motion.ts`, `keyboard-glide.ts`,
  `chat-keyboard.ts`, Gleiten der Fenster): Paket 0182.
- Keine echten Fehler wie „Abbrechen speichert“, Cursor ans Ende, Agent-Verlauf: Paket 0183.
- Nichts in Sport (`features/sport/**`).
- Großschreibung und Vorschläge des vorigen Felds (F8-06, E8-06, F7-11) werden nicht mehr
  nachgezogen (Entscheidung 1).

## Anforderungen

### Der Cursor bewegt sich nur mit dem Tipp

**REQ-001 — Kein Fokus-Sprung nach dem Tipp.** Nachdem ein Feld den Cursor bekommen hat (Tipp,
˄ ˅, `focusAfterChange`, `openKeyboardNow`), bewegt die App ihn nicht mehr von sich aus: kein
Sprung über ein verstecktes Feld, kein Zurückholen nach einer Pause, auch nicht, wenn ein Feld
mit Cursor geleert wird. Quelle: F9-01, F9-02, F9-03, S9-01, E9-01, E9-02, E9-03, E9-06, F9-07,
F9-16. Offline: offline vollständig.

- AC-001: Angenommen „Aufgabe anlegen“ auf dem iPhone mit Cursor in „Titel“ · Wenn der Cursor
  nach „Raum“ wechselt und die Zeit vergeht · Dann bekommt nur „Raum“ den Fokus, kein anderes
  Element dazwischen oder danach
- AC-002: Angenommen „Änderungen verwerfen?“ über einem Fenster mit getipptem Titel · Wenn ich
  „Weiter bearbeiten“ tippe · Dann hat der Titel den Cursor im Tipp, und danach nimmt ihn nichts
  mehr weg
- AC-003: Angenommen „Was fehlt?“ mit „R9a hose“ und Cursor · Wenn „+“ das Feld leert · Dann
  bleibt der Cursor im Feld, ohne dass ein anderes Element den Fokus bekommt

### Knöpfe, die nur umschalten oder rollen

**REQ-002 — „Rezept“ in „Sammlung anlegen“ behält die Tastatur.** Hat der Titel den Cursor,
bringt der Tipp auf „Rezept“ den Cursor in den Titel des Rezept-Formulars, im selben Tipp; ohne
Cursor vorher kommt keine Tastatur. Quelle: F9-09. Offline: offline vollständig.

- AC-004: Angenommen „Sammlung anlegen“ mit Cursor im Titel · Wenn ich „Rezept“ tippe · Dann steht
  der Cursor im Titel von „Rezept anlegen“ und die Tastatur bleibt

**REQ-003 — „↓“ im KI-Agenten rollt nur.** Der Knopf „Nach unten“ lässt Cursor und Tastatur in der
Eingabe. Quelle: S9-14. Offline: offline vollständig.

- AC-005: Angenommen ein Chat mit Cursor in „Nachfragen …“, etwas hochgerollt · Wenn ich „↓“
  tippe · Dann rollt der Chat ans Ende und die Tastatur bleibt

**REQ-004 — Dauerposten: nach dem Artikel die Menge.** Die Wahl eines Artikels in „Dauerposten
anlegen“ bringt den Cursor im selben Tipp nach „Menge“, wie bei der Zutat. Quelle: F9-15.
Offline: Artikelwahl wie bisher (nur online anlegbar).

- AC-006: Angenommen „Dauerposten anlegen“ mit „milc“ in der Suche · Wenn ich „Milch“ tippe ·
  Dann steht der Cursor in „Menge“ und die Tastatur bleibt

## Entscheidungen

1. **Der Zwillingsfeld-Sprung aus Spec 0180, REQ-004 ist entfernt** (`keepKeyboardInStep`,
   `refreshKeyboard`, `stepWith`). Ursache der Rückschritte, im Simulator belegt:
   - Der Sprung lief nach `setTimeout(0)` und nach 250 ms Ruhe, also außerhalb des Tipps. Kam der
     Fokus aus dem Tipp über `openKeyboardNow`/`focusAfterChange` („Weiter bearbeiten“, „⋯ ›
     Bearbeiten“, Menge im Vorratscheck), war die Tastatur in iOS noch nicht oben: Blur und Fokus
     ohne Geste ließen den Fokusrahmen ohne Tastatur zurück. „Weiter bearbeiten“ mit Sprung 2/3
     ohne Tastatur (`h1`, `h2`), ohne Sprung 3/3 mit Tastatur (`b1`–`b3`), gleicher Stand.
   - Bei offener Tastatur baute iOS sie für den Sprung neu auf: Feldwechsel mit Sprung fiel die
     Tastatur in 4 von 6 Wechseln um 30–260 pt (`v/f2h.mp4`), ohne Sprung 0 von 6 (`v/f2n.mp4`).
   - Er lief auch nach jedem Rollen (Ruhe nach `scroll`) und konnte einen Tipp auf Sterne oder
     Werte-Chips treffen (F9-16, F9-07).
     Sicher machen ließ er sich nicht: Jeder Fokuswechsel nach dem Tipp hat eines der beiden
     Probleme. Hingenommen wird dafür: Nach einem Feldwechsel kann die Umschalttaste des vorigen Felds
     bleiben (F8-06, E8-06), ein Link-Feld nach ˅ kann groß beginnen (F7-11), und ˄ ˅ werden nicht nach
     dem Gleiten neu gelesen (F8-05). Ersetzt Spec 0180, REQ-004 mit AC-005, AC-006, AC-007, AC-025;
     AC-024 („Artikel suchen“: ˅ aktiv) gilt weiter ohne Sprung (`d2`).
2. Der Cursor am Ende nach einem Tipp bleibt (`useCaretNotAtStart`, Spec 0171). Ein Cursor, den ˄ ˅
   an den Anfang eines Texts setzt, bleibt dort (Rest von S8-16); das gehört zu F9-04 (Paket 0183).
3. F9-12, E9-07 (˄ ˅ grau oder ohne Wirkung): nicht behoben. WebKit liest die Nachbarn beim Fokus;
   neu lesen geht nur mit einem neuen Fokus, also mit Entscheidung 1 nicht. Grenze der Plattform
   wie Spec 0180, Entscheidung 2.
4. F9-07 und F9-16 sind ohne den Sprung nicht mehr nachzustellen (Tabelle); keine eigene Änderung.
5. Skill `mobile-sheets-keyboard`, Regel 2: Kein Fokuswechsel nach dem Tipp, damit der Sprung nicht
   wiederkommt.

## Daten

Keine Tabelle, kein Sync. Entfällt in ui: `keepKeyboardInStep`, `refreshKeyboard`.

## Umsetzung

- [x] 1. Zwillingsfeld-Sprung entfernt, Tests von 0180 REQ-004 ersetzt (AC-001–AC-003)
- [x] 2. „Rezept“ in „Sammlung anlegen“ mit `focusAfterChange` (AC-004)
- [x] 3. „↓“ im KI-Agenten `keepsField` (AC-005)
- [x] 4. Dauerposten: Artikelwahl → „Menge“ (AC-006)
- [x] 5. Skill-Regel, Spec 0180 Entscheidung nachgetragen
- [x] Nachweis: `pnpm format:check && pnpm check` grün; iPhone-Simulator Safari und PWA, hell
      und dunkel

## Nachweis

- Rot zuerst (`tmp/ux-review-9/fix-0181/red-keyboard-proxy.txt`): AC-001–AC-003 rot mit dem
  Sprung (3, 4 und 5 fremde `focus()`), danach grün. `pnpm format:check && pnpm check` grün; e2e
  nicht gelaufen (erst vor dem Release).
- iPhone-Simulator 4DED…, eigener Dev-Server, Safari und App vom Home-Bildschirm (zweimal kalt
  gestartet), hell und dunkel. Belege in `tmp/ux-review-9/fix-0181/`, Videos in `v/`, Tastatur-
  Oberkante je Bild mit `kbtop.py`, Fokus und `visualViewport` mit `probe/`:

| Befund                                  | Ergebnis               | n/m und Belege                                                              |
| --------------------------------------- | ---------------------- | --------------------------------------------------------------------------- |
| F9-01 Tastatur fällt beim Feldwechsel   | behoben                | vorher 4/6 (`v/f2h`); Safari hell 0/12 (`f2n`, `f1n`), dunkel 0/6, PWA 0/6  |
| F9-02 „Weiter bearbeiten“ ohne Tastatur | behoben                | vorher 2/3; Safari hell 3/3, dunkel 3/3 (`dk1`–`dk3`), PWA 3/3 (`w6-*`)     |
| F9-03 Prompt „Bearbeiten“, Zusammenf.   | behoben                | Prompt 3/3 (`p5*`), „Zusammenführen mit …“ 3/3 (`m4`, `m10`, `m12`)         |
| S9-01 Kommentar „⋯ › Bearbeiten“        | behoben                | 3/3 (`s5*`)                                                                 |
| E9-01 Posten „Weiter bearbeiten“        | behoben                | Safari 4/4 (3× Abbrechen, 1× Ziehen, `l5*`, `l7`), PWA 3/3, Dauerposten 1/1 |
| E9-02 Vorratscheck: erste Menge         | behoben                | Safari 3/3 (`v5`, `v8`, `v10`), PWA dunkel 1/1 (`w13`)                      |
| E9-03 ⇆ lässt Tastatur sinken           | behoben                | Safari 3/3 (`v/e3a–c`: nur Art wechselt), PWA dunkel 1/1                    |
| E9-06 „Aufgabe anlegen“ sackt ab        | behoben                | Safari 3/3, PWA 1/1: Oberkante steigt nur (`v/e61–3`, `v/pe6`)              |
| F9-07 erster Tipp bei Vorschlag         | nicht mehr nachstellb. | 4/4 erste Tipps wirken, 2 davon mit blauer Markierung (`d9`, `d10-12`)      |
| F9-09 Segment „Rezept“                  | behoben                | Safari 3/3 (`v/f9b*`), PWA 2/2; Gegenrichtung ohne Fallen (`v/f9a`)         |
| F9-12, E9-07 ˄ ˅ grau oder tot          | nicht behoben          | Entscheidung 3; Posten „Zusatz“ ˄ grau beim ersten Tipp (`l3`)              |
| F9-15 Dauerposten Artikelwahl           | behoben                | Safari 1/1 (`d6`), PWA 2/2 (`w18`, `w21`)                                   |
| F9-16 Sterne spät                       | nicht mehr nachstellb. | 3/3 sofort gefüllt bei offener Tastatur (`k8`, `k9-10`)                     |
| S9-14 „↓“ schließt Tastatur             | behoben                | 3/3 (`g6`, `g78`)                                                           |
