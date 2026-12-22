---
status: umgesetzt
datum: 2026-12-22
---

# 0179 — Mit der Tastatur gleiten statt auf WebKit warten

**Quelle:** UX-Review 8 (`tmp/ux-review-8/PAKETE.md`, Zeile 0179). „sollte“: F8-01, F8-02, F8-03,
S8-01 bis S8-06, S8-09, E8-02. Nice-to-have: E8-04, E8-05, E8-09, E8-11, F8-08, F8-10, S8-07, S8-08,
S8-10, S8-14. Alle von Enrico freigegeben. **Kritischer Pfad:** nein (nur Oberfläche, keine Daten,
kein Sync).

**Lead-Entscheidung (22.12.):** Die App darf die gemerkte Tastaturhöhe nutzen und selbst mit der
iOS-Kurve gleiten, ab Tipp, Fokus oder Blur, ohne auf `visualViewport` zu warten. Meldet WebKit den
echten Wert, wird ohne sichtbaren zweiten Sprung korrigiert. Das erste Öffnen ohne gemerkte Werte
darf sich verhalten wie bisher. Ehrlich bewerten, Safari und App vom Home-Bildschirm.

## Ziel

Fenster, Eingabezeilen und die Agent-Eingabe bewegen sich mit der iPhone-Tastatur, auch während
WebKit nichts zeichnet. Die Tastatur überholt sie nicht, und unter ihnen bleibt keine leere Fläche.

## Nicht-Ziele

- Autocapitalize im Hilfsfeld und Verwerfen-Logik der Feature-Fenster: Spec 0180.
- Sport (`features/sport/**`): nicht angefasst.
- Keine eigene Tastatur. Die Höhe misst weiter WebKit; die App sagt nur voraus, wann und wie weit.

## Messung (Simulator, Produktions-Build, 22.12.)

Lab-Seite (`tmp/ux-review-8/fix-0179/lab/`) und App mit Bild-Protokoll:

- Vom Tipp bis zur Meldung (86–150 ms) zeichnet die Tastatur noch nichts. Sie startet in Safari etwa
  20 ms nach der Meldung, in der App vom Home-Bildschirm etwa mit ihr.
- Eine Web Animation auf `transform`, im Tipp erzeugt, läuft auf dem Compositor weiter, während WebKit
  keine Bilder zeichnet. Bild-getriebene Gleiter (`requestAnimationFrame`) stehen in dieser Zeit.
- Bei der Meldung erzeugt, starten Animationen 30–50 ms zu spät und springen dann 100–150 pt.
- Mit einer Startzeit in der Zukunft zeichnet WebKit den Knoten bis zum Start ohne Verschiebung.
- Die Seite wurde bei der Meldung gekürzt (`--app-height`), bevor die Tastatur da war. `#root`
  (`overflow: hidden`) schnitt das aufsteigende Feld ab: „Was fehlt?“ fehlte 2 Bilder, die Leiste im
  Lab 6 Bilder.
- Die erste Tastatur nach dem Laden kommt später (184 ms, Lab 287 ms) als die folgenden (≈ 110 ms).
- Suchfelder (ohne Vorschlagsleiste) haben eine um 27 pt niedrigere Tastatur als Textfelder.
- Beim Gehen hält WebKit direkt nach dem Blur an. Eine beim Blur erzeugte Animation kommt manchmal
  erst nach 2–4 Bildern auf den Bildschirm (siehe Risiken).

## Anforderungen

**REQ-001 — Die Bewegung der Tastatur ist bekannt.** Quelle: Lead-Entscheidung. Offline: offline
vollständig.

- AC-001: Angenommen die letzten Zeiten vom Tipp bis zur Meldung · Wenn eine neue kommt · Dann
  bleiben die letzten 7 zwischen 20 und 400 ms, und vorhergesagt wird ihr Median.
- AC-002: Angenommen eine Bewegung von A nach B · Wenn sie erzeugt wird, bevor die Tastatur startet
  · Dann hält ein Keyframe A bis zum Start, danach folgt die Kurve der Tastatur. Erzeugt nach dem
  Start, geht sie von der aktuellen Stelle weiter.
- AC-003: Angenommen die erste Tastatur nach dem Laden · Wenn sie kommt · Dann wird nichts
  vorhergesagt und ihre Zeit nicht gelernt; sie kommt wie bisher.
- AC-004: Angenommen gemerkte Höhe und Zeit · Wenn ein Feld getippt wird · Dann startet die Bewegung
  zur Zeit Tipp + Median + Versatz (Safari +20 ms, App 0 ms) mit der gemerkten Höhe.
- AC-013: Der Versatz ist in Safari 20 ms, in der App vom Home-Bildschirm 0 ms.

**REQ-002 — Die Seite wird erst gekürzt, wenn die Tastatur da ist.** Quelle: S8-07, S8-08, F8-02.
Offline: offline vollständig.

- AC-005: Angenommen eine vorhergesagte Tastatur · Wenn WebKit sie meldet · Dann bleibt die
  Seitenhöhe, bis die Bewegung zu Ende ist. Geht der Cursor vorher, gilt sofort, was WebKit meldet.
- AC-006: Angenommen die Tastatur ist offen · Wenn der Cursor geht · Dann sinkt die Bewegung 36 ms
  (App 44 ms) nach dem Blur mit der Sink-Kurve.
- AC-007: Messen „mit Tastatur“ stellt die Seite danach zurück (für das Ziel einer Bewegung).
- AC-012: Angenommen eine vorhergesagte Tastatur · Wenn WebKit eine andere Höhe meldet (Suchfeld) ·
  Dann nehmen die Fenster sie sofort, die Seite wartet weiter auf die Ankunft.

**REQ-003 — Eingabezeilen gleiten ab dem Tipp.** Quelle: S8-01, S8-02, S8-06. Offline: offline
vollständig.

- AC-008: Angenommen „Was fehlt?“ oder die Agent-Eingabe · Wenn das Feld getippt wird · Dann
  startet ihre Bewegung im Tipp auf dem Compositor; bei der Meldung kommt keine zweite, ein
  Neuzeichnen schickt sie nicht zurück. Ein Feld in einem Fenster bewegt die Zeile nicht.

**REQ-004 — Fenster gleiten mit der Tastatur.** Quelle: F8-01, F8-02, F8-03. Offline: offline
vollständig.

- AC-009: Angenommen ein offenes Fenster und eine vorhergesagte Tastatur · Wenn ein Feld getippt
  wird · Dann fährt das Fenster mit einer Web Animation hoch, gehalten bis zum Start der Tastatur.
- AC-010: Angenommen das Fenster steht auf der Tastatur · Wenn der Cursor geht · Dann sinkt es mit
  der Tastatur, ab ihrer Position.
- AC-011: Angenommen ein Fenster öffnet im Tipp, der die Tastatur holt · Wenn die Bewegung
  vorhergesagt ist · Dann kommt es mit ihr auf dem Compositor, nicht Bild für Bild. Eine
  Höhenkorrektur während des Hereinfahrens übernimmt das Hereinfahren nicht.

## Entscheidungen

1. **Ersetzt:** Spec 0175, Entscheidungen zur Startzeit (Gleiten mit `startTime` in der Zukunft) →
   Halte-Keyframe. Spec 0177, Entscheidung 5 (kein Limit je Bild) bleibt; das 80-pt-Limit gilt
   nicht für Bewegungen mit der Tastatur. Spec 0091 REQ-002 („Seite ändert sich bei der Meldung“)
   → bei vorhergesagter Tastatur erst bei der Ankunft. Skill `mobile-sheets-keyboard` Regel 5 („keine
   Timer, keine eigene Tastaturlogik“) gilt weiter für Features; die Vorhersage lebt nur in
   `keyboard.web.ts` / `keyboard-motion.ts`.
2. Keine Vorhersage ohne gemerkte Höhe und Zeit, und nicht für die erste Tastatur nach dem Laden
   (D-02). Diese bleibt wie bisher: Bild für Bild mit `MAX_FRAME_MOVE`.
3. Zeiten werden je Modus gemerkt (`housekeeping.keyboard-timing.v1`: Safari/App, hoch/quer).
4. **80 pt je Bild:** Für Bewegungen mit der Tastatur ergibt das Limit keinen Sinn; die Tastatur selbst
   bewegt sich bis ~150 pt je Bild. Maßstab ist dort: weder Tastatur über dem Feld noch leere Fläche
   darunter. Das Limit bleibt für Bild-getriebene Gleiter ohne Vorhersage (erste Tastatur, Wachsen
   von Inhalt, Seiten-Reveal).
5. Versatz in der App 0 ms: mit +20 ms lag das Feld ~40 ms hinter der Tastatur, mit −20 ms kamen
   Fenster gut, das Feld aber bis 130 pt vor der Tastatur.

## Daten

Entfällt: keine Daten, kein Schema. Nur zwei lokale Schlüssel im Browser-Speicher (Tastaturhöhe,
bestehend; Tastaturzeiten, neu), keine persönlichen Daten.

## Umsetzung

- [x] `keyboard-motion.ts`: Kurven, Lernen, Vorhersage, Web Animation mit Halte-Keyframe (AC-001, AC-002, AC-013)
- [x] `keyboard.web.ts`: Vorhersage im Tipp, Seite bei Ankunft, Sinken beim Blur, Korrektur der Höhe (AC-003 – AC-007, AC-012)
- [x] `keyboard-glide.ts`: Eingabezeilen gleiten ab dem Tipp, ohne zweiten Gleiter (AC-008)
- [x] `overlay.tsx`: Fenster fahren und gleiten mit der Tastatur (AC-009 – AC-011)
- [x] Skill `mobile-sheets-keyboard`: Regel 5 und Checkliste #9
- [x] Simulator Safari und App vom Home-Bildschirm (zweimal kalt gestartet je Build), dunkel und hell
- [x] Nachweis: `pnpm format:check && pnpm check` grün (e2e nicht gelaufen, kommt vor dem Release)

## Nachweis

- Rot, dann grün: `keyboard-motion.test.ts` (AC-001, AC-002, AC-013), `keyboard.test.tsx` (AC-003 –
  AC-007, AC-012), `keyboard-glide.test.tsx` (AC-008, angepasste 0175-Tests), `sheet-keyboard.test.tsx`
  (AC-009 – AC-011). Rote Läufe in `tmp/ux-review-8/fix-0179/red/red-1.txt` bis `red-8.txt`.
  `packages/ui`: 2527 Tests grün.
- Simulator iPhone, Port 8082 (neu) gegen 8083 (`develop` als Vergleich), Videos in
  `tmp/ux-review-8/fix-0179/v/` (`*-all.png` Bild für Bild, `*-slit*.png` je Bild eine Spalte).
  S = Safari, A = App vom Home-Bildschirm („Fixneun“).

| Befund                            | Ergebnis                                                                                                                                                                                                                                  |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S8-06 „Was fehlt?“ öffnen         | S dunkel 3/3 (wfo10–12): Feld nie weg, Seite nie gekürzt, Abstand zur Tastatur 52–89 pt (Ruhe 77). Vorher (wf0): Seite gekürzt, Feld 2 Bilder weg. A 3/3 (pwo10–12): nie verdeckt, Feld aber teils 30–200 pt vor der Tastatur             |
| S8-06 „Was fehlt?“ ✓              | S 4/6 (wfc10, 11, 13, 14): Feld ab dem ersten Bild mit der Tastatur. 2/6 (wfc12, 15): 2–3 Bilder Stand, dann 94–157 pt. A 0/3 (pwc1–3): 2–4 Bilder Stand, dann 40–113 pt. **Teilweise**                                                   |
| S8-02 Agent öffnen                | S 3/3 (aco1–3, leerer Chat): erster Schritt 19–48 pt, dann ≤ 56 pt je Bild, Tastatur deckt nie. Vorher (bco1–3): Stand, dann ein Sprung 110–155 pt. A nicht eigens geprüft                                                                |
| S8-01 Agent schließen             | S 3/3 (acc1–3, Tipp in den Chat): Eingabe sinkt ab dem ersten Bild mit, erster Schritt ≤ 78 pt. Vorher (bcc3): ~140 ms Stand, dann ~180 pt. Senden, ↓, „Ablehnen“, Chat mit Antworten, A: nicht geprüft                                   |
| F8-01 Fenster mit Autofokus       | S dunkel 3/3 (sao8–10), hell 1/1 (lsao2): Fenster und Tastatur zusammen ab dem ersten Bild. Vorher (bsao1–3): Fenster 4–5 Bilder unten, dann Sprung. A 3/3 (pso7–9, Aufgabe anlegen): zusammen; mit +20 ms war die Tastatur 5 Bilder vorn |
| F8-03 ✓ im Fenster                | S dunkel 3/3 (sck2–4): sinkt mit. Vorher (bsck2): 3 Bilder Stand über ~100 pt leerer Fläche, dann ~150 pt. S hell 0/1 (lsck2): 2 Bilder Stand, dann ~160 pt. **Teilweise**                                                                |
| F8-02, E8-04 Höhe korrigiert      | Suchfeld 27 pt niedriger als gemerkt: ohne AC-012 stand das Fenster 27 pt zu hoch und sank nach der Ankunft (sao1–3). Mit AC-012 und Schutz des Hereinfahrens 3/3 ohne zweite Bewegung (sao8–10)                                          |
| S8-10 „Auswahl“ beim Schließen    | nicht behoben: Der Knopf steht beim Blur schon an seinem Platz, die sinkende Eingabe läuft unter ihm durch (acc2, acc3)                                                                                                                   |
| S8-03, S8-04, S8-05, S8-07, S8-09 | nicht geprüft (siehe Risiken). S8-07, S8-08 sollten durch REQ-002 besser sein, nicht nachgemessen                                                                                                                                         |
| E8-02, E8-05, E8-09, E8-11        | nicht geprüft                                                                                                                                                                                                                             |
| F8-08, F8-10, S8-14               | nicht geprüft                                                                                                                                                                                                                             |

**Bewertung:** Besser, wo die Bewegung im Tipp entsteht (Öffnen von Feld, Agent-Eingabe, Fenstern):
kein Überholen, kein Stand, kein Sprung mehr. Beim Schließen hängt es davon ab, ob WebKit die beim
Blur erzeugte Animation vor seiner Pause noch zeichnet; in Safari meist ja, in der App oft nicht.

## Risiken und offene Punkte

| Punkt                                                                                                                                                                                                   | Umgang                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Schließen per ✓ der Hilfsleiste: WebKit hält sofort nach dem Blur an; die Animation erscheint erst danach (2–4 Bilder Stand, dann Sprung). Ein früherer Zeitpunkt fehlt (✓ ist nativ, kein JS-Ereignis) | nicht lösbar ohne eigene Tastatur. Kürzerer Versatz in der App (16 ms) versucht: größere Sprünge (pwc4–6), verworfen |
| Zeit Tipp → Tastatur schwankt in der App (±60 ms): das Feld läuft teils vor der Tastatur her                                                                                                            | hingenommen: vorn ist besser als verdeckt; Zeiten von Fenstern (Hilfsfeld) und Feldern werden gemischt               |
| Falsche gemerkte Höhe (anderes Feld) korrigiert erst die Meldung                                                                                                                                        | AC-012: Fenster nehmen sie sofort; Eingabezeilen gleiten nach der Ankunft nach                                       |
| Nicht geprüfte Befunde (S8-03 bis S8-05, S8-07 bis S8-10, S8-14, E8-02, E8-04, E8-05, E8-09, E8-11, F8-08, F8-10), Agent in der App                                                                     | OFFEN: in der nächsten Review-Runde messen                                                                           |
| Überschneidung mit 0180 (`keyboard-proxy`, Feature-Fenster)                                                                                                                                             | nicht angefasst; vor dem PR auf `develop` rebased                                                                    |
