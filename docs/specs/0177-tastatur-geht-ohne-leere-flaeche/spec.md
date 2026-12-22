---
status: umgesetzt
datum: 2026-12-22
---

# 0177 — Tastatur geht ohne leere Fläche, Fenster bleiben stehen

**Quelle:** UX-Review 7 (`tmp/ux-review-7/PAKETE.md`, Zeile 0177). „sollte“: F7-04, S7-01, S7-02,
S7-03, S7-04, E7-03, E7-04, E7-07. Nice-to-have: F7-05, F7-06, F7-07, E7-08, S7-09, S7-10, S7-11,
S7-12, E7-10. Alle von Enrico freigegeben. **Kritischer Pfad:** nein (nur Oberfläche, keine Daten,
kein Sync).

## Ziel

Geht die iPhone-Tastatur, bleibt nichts auf ihrer Höhe über einer leeren Fläche stehen. Das gilt
für ✓, das Ziehen einer Liste, das Wischen und das Mikrofon. Eingabezeile, Agent-Eingabe und Fenster
gehen mit ihr nach unten. Liegt ein Fenster auf einem anderen, bleibt das untere stehen. Fragt ein
Fenster „Änderungen verwerfen?“, zeigt es dahinter seinen ganzen Inhalt.

## Nicht-Ziele

- Tipps und Fokus bei offener Tastatur (`KEEPS_FIELD`, `controls.tsx`): Spec 0176.
- Verlorene Eingaben, Meldungen, Fenster einzelner Features: Spec 0178. Sport: nicht angefasst.
- Keine eigene Tastatur und kein Ersatz für die Zeichenpause von WebKit (siehe „Messung“).

## Messung (Simulator, Produktions-Build, 22.12.)

- **Ziehen (F7-04, E7-03, S7-04, S7-02 Wegziehen):** `useListDragDismiss` und `useChatKeyboard`
  nehmen den Cursor schon beim Ziehen weg. Der Finger liegt aber noch auf der Seite, und die
  Tastatur-Steuerung wartete auf das Loslassen und dann noch 300 ms auf einen Klick (Spec 0173,
  `afterTap`). Gemessen: Cursor weg bei 8113 ms, Finger los bei 8571 ms, Seite erst 300 ms später.
  So entstanden die ~0,4–0,8 s auf Tastaturhöhe.
- **✓ in der Liste (S7-03, li3 im Review):** Die Seite blieb auf Tastaturhöhe und der Korb
  verborgen. Ursache: Ein Bedienelement wird unter dem Finger neu gezeichnet. Das Loslassen kommt
  dann am entfernten Knoten an und erreicht `document` nie. Damit blieb ein „Tipp läuft“ offen.
- **Gestapelte Fenster (E7-04):** Das äußere Fenster hielt seine Tastatur als geschlossen fest,
  solange ein Fenster darauf lag. React Native Web meldet aber schon die sichtbare Höhe (384 statt
  812). Das äußere Fenster schrumpfte darum auf 346 und stand tief hinter dem inneren. Beim
  Schließen fuhr es neu herein.
- **Rückfrage (E7-07, F7-05):** Das Fenster bleibt unter der Frage auf seiner Tastaturhöhe stehen,
  damit es nicht springt (Spec 0174). Sein Inhalt endete dabei an der alten Tastaturkante.
- **WebKit-Zeichenpause:** Um das Kommen und Gehen der Tastatur zeichnet WebKit 40–130 ms lang kein
  Bild (`rafgap` 39–133 ms). Die App vom Home-Bildschirm trifft es stärker als Safari. In diese
  Pause fallen alle Reste unten.

## Anforderungen

**REQ-001 — Die Tastatur geht beim Ziehen sofort.** Quelle: F7-04, E7-03, S7-04, S7-02, S7-03.
Offline: offline vollständig.

- AC-001: Angenommen „Was fehlt?“ hat den Cursor · Wenn der Finger die Liste mehr als 10 pt zieht
  und noch liegt · Dann nimmt die Seite die Tastatur sofort als weg (Höhe, Tab-Leiste), nicht erst
  nach dem Loslassen. Ein Finger, der sich kaum bewegt, wartet weiter auf seinen Klick (Spec 0173).
- AC-002: Angenommen ein Tipp, dessen Bedienelement vor dem Loslassen aus der Seite verschwindet ·
  Wenn der Finger loslässt und später ✓ kommt · Dann ist kein Tipp mehr offen, und die Seite gibt die
  Tastaturhöhe sofort frei.

**REQ-002 — Das untere Fenster bleibt stehen.** Quelle: E7-04, F7-06. Offline: offline vollständig.

- AC-003: Angenommen „Urlaub Mallorca“ › Packstück „Bearbeiten“ mit Cursor im Namen · Wenn die
  Tastatur im oberen Fenster kommt und geht (Tipp daneben, Ziehen, „Speichern“) · Dann behält
  „Urlaub Mallorca“ seine Größe und bleibt sichtbar.

**REQ-003 — Unter der Frage der ganze Inhalt.** Quelle: E7-07, F7-05. Offline: offline vollständig.

- AC-004: Angenommen ein Packstück mit geändertem Namen und offener Tastatur · Wenn „Abbrechen“
  „Änderungen verwerfen?“ zeigt · Dann zeigt das Fenster dahinter seinen Inhalt bis unten („Gruppe“,
  „Entfernen“), und sein Kopf bleibt, wo er war.

## Entscheidungen

1. „Ziehen“ heißt: mehr als 10 pt Weg (`DRAG_SLOP`). Darunter bleibt es ein Tipp, der auf seinen
   Klick wartet. So bleibt Spec 0173 (Tippen trifft) unverändert.
2. Das Loslassen eines entfernten Knotens wird am Knoten selbst gehört (`touchend` am Ziel). Die
   Steuerung nutzt es nur, wenn der Knoten nicht mehr in der Seite hängt, sonst kommt es ja an
   `document` an.
3. Das untere Fenster rechnet mit der Tastatur, die gerade da ist (`keyboardNow`), nicht mit der
   eingefrorenen. Seine Rolle („überdeckt, tippt nicht“) bleibt eingefroren wie in Spec 0174.
4. Unter der Frage wächst das Fenster nach unten, um den Platz, den der Inhalt in Ruhe braucht
   (`sheetUnderQuestion`). Höchstens wächst es bis zum Boden der Seite. Die Höhe in Ruhe wird ohne
   den Abstand zum Home-Balken gerechnet, den das Fenster über der Tastatur nicht hat. Sonst sank
   der Kopf um ~16 pt.
5. Verworfen nach Messung: Ein Bild-für-Bild-Limit (80 pt je Bild) für das Gleiten nach einer
   WebKit-Pause. Der erste Bild-Rückruf kommt erst nach dem ersten gezeichneten Bild. Gezeichnet hatte
   WebKit da aber teils schon die Uhr-Position. Das Limit zog das Feld dann ~46 pt zurück nach oben
   (pac3x). Beim Öffnen hätte es das Feld hinter die Tastatur gehalten. Der Diff liegt in
   `tmp/ux-review-7/fix-0177/stall-cap-discarded.diff`.

## Daten

Entfällt: keine Daten, kein Schema.

## Umsetzung

- [x] Ziehen statt Tipp: `touchmove` > 10 pt gibt den Tipp frei (AC-001)
- [x] Loslassen am entfernten Knoten (AC-002)
- [x] Unteres Fenster mit der Tastatur von jetzt (AC-003)
- [x] Fenster unter der Frage wächst in seinen Platz (AC-004)
- [x] Simulator Safari und App vom Home-Bildschirm, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check` grün (e2e nicht gelaufen, kommt vor dem Release)

## Nachweis

- Rot, dann grün:
  - `keyboard.test.tsx` (AC-001 ×2, AC-002; 2 rot)
  - `sheet-keyboard.test.tsx` (AC-003; rot mit „expected '418px' to be '760px'“)
  - `keyboard-state.test.ts` (AC-004; rot mit „not a function“)
  - Ausgaben in `tmp/ux-review-7/fix-0177/red-1.txt`.
  - `packages/ui`: 2489 Tests grün (nach Rebase auf 0176).
- Simulator (iPhone, Produktions-Build, Port 8082), Videos in `tmp/ux-review-7/fix-0177/v/`, Log je
  Bild in `probe/`. S = Safari, A = App vom Home-Bildschirm.

| Befund                          | Ergebnis                                                                                                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F7-04 Kalender, Liste ziehen    | behoben bis auf die WebKit-Pause, 4/4 (S dunkel kd1, S hell lkd1, A dunkel pkd1, pkd2). Seite frei nach 25–34 ms. Fenster unten 2 Bilder (A) bzw. ~0,1 s (S) gekürzt, vorher 0,33–0,4 s |
| E7-03 Liste wischen             | behoben, 4/4 (ld1, lld1–3 hell). Seite frei 35–42 ms nach dem Cursor, Zeile ~3 Bilder, dann gleitet sie mit                                                                             |
| S7-04 Rezepte ziehen            | behoben bis auf die WebKit-Pause, 4/4 (rs1, lrs1–3 hell). Leere Fläche ~95 ms statt 0,35–0,4 s                                                                                          |
| S7-03 „Was fehlt?“ ✓            | S 3/3 (li1–3): Seite frei 30 ms nach dem Cursor, Feld 1–6 Bilder hinten, kein Sprung. A 3/3 (pfl1–3): 3–4 Bilder Stand (WebKit-Pause), dann ein Schritt ≤ 90 pt und Gleiten             |
| E7-04 Gestapelte Fenster        | behoben, 4/4 (td2 dunkel, ltd1–3 hell): „Urlaub Mallorca“ bleibt stehen                                                                                                                 |
| E7-07 Rückfrage, Inhalt         | behoben, 4/4 (q1 dunkel, lq1–3 hell): Inhalt bis „Entfernen“, Kopf bleibt. „Weiter bearbeiten“ (lw2) und „Verwerfen“ (lv1–3) ruhig                                                      |
| F7-05 Rückfrage, andere Fenster | gleicher Weg wie E7-07 (`Sheet`), nicht eigens im Restaurant-Fenster geprüft                                                                                                            |
| F7-06 Packstück › Speichern     | 1/1 (lsp1 hell): Fenster gleitet mit der Tastatur, kein Stand, kein Sprung                                                                                                              |
| S7-02 Agent ✓                   | S 4/4 (ac1, lac1–3 hell): erstes Bild nach der Pause gleitet schon. A 3/3 (pac2x–4x): 3–4 Bilder Stand (WebKit-Pause), dann ein Sprung 150–190 pt. **A nicht behoben**                  |
| S7-02 Agent wegziehen           | wie F7-04 (gleiche Ursache), behoben                                                                                                                                                    |
| S7-01 Agent öffnen              | S 4/4 ohne Überholen (ao1, lao1–3 hell). A 3/3 (pao2x–4x): Tastatur 1–2 Bilder vorn, deckt den unteren Rand der Eingabe. **A nicht behoben**                                            |

## Risiken und offene Punkte

| Punkt                                                                                                                                                                                                        | Umgang                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| S7-01, S7-02 in der App: WebKit zeichnet beim Kommen und Gehen 40–130 ms nichts, die Tastatur (UIKit) läuft weiter. Vor der Meldung kann das Feld nicht steigen, ohne vorweg zu springen (Spec 0175, AC-001) | nicht lösbar ohne eigene Tastatur; Limit je Bild versucht und verworfen (Entscheidung 5) |
| S7-02 Mikrofon: Im Simulator fragt Safari nach dem Mikrofon. iOS schließt die Tastatur dabei ohne `blur`, die Seite wartet ~0,6 s auf die Meldung                                                            | OFFEN: Nur beim ersten Mal (Erlaubnis). Mit erteilter Erlaubnis auf dem iPhone prüfen    |
| E7-08 Fenster setzt ~25 pt nach: Die erste Meldung ist 411, ~115 ms später 384. Suchfelder bleiben bei 411. Die größte gemessene Höhe vorweg zu nehmen, ließe Suchfelder springen                            | nicht behoben; Ursache Safari-Leiste bzw. Übergabe vom Hilfsfeld, nicht sicher           |
| S7-10, S7-11 Feld bzw. Liste 1–3 Bilder vor der Tastatur: dieselbe Pause vor der Meldung wie S7-01. S7-09 (Knopf blinkt), F7-07, S7-12, E7-10 nicht untersucht                                               | nicht behoben; bleiben für eine spätere Runde                                            |
| Ziehen über 10 pt auf einem Bedienelement ist kein Tipp mehr                                                                                                                                                 | gewollt: iOS sendet nach einem Zug keinen Klick                                          |
| Überschneidung mit 0176 (`keyboard.web.ts`, Tipp-Weg) und 0178                                                                                                                                               | vor dem PR auf `develop` rebased                                                         |
