---
status: umgesetzt
datum: 2026-12-22
---

# 0182 — Agent-Chat und Seiten: Tastatur-Bewegung (Reste nach 0179)

**Quelle:** UX-Review 9 (`tmp/ux-review-9/PAKETE.md`, Zeile 0182). „sollte“: S9-02, S9-03, S9-04,
S9-05, S9-06, S9-11, S9-13, F9-06, F9-08. Nice-to-have: S9-07, S9-10, S9-12, S9-15, S9-16, F9-10,
F9-11, E9-05. Alle von Enrico freigegeben. **Kritischer Pfad:** nein (nur Oberfläche, keine Daten,
kein Sync).

## Ziel

Im Agent-Chat bleibt die letzte Antwort über der Eingabe, während die Tastatur kommt und geht; sie
verschwindet nicht hinter der Tastatur und springt nicht nach. Der Knopf „Auswahl“ kommt erst
zurück, wenn die Tastatur weg ist. Ein Feld auf einer Seite, das schon ganz sichtbar ist, bleibt
stehen. Ein Fenster, das bei offener Tastatur aufgeht, fährt sichtbar herein.

## Nicht-Ziele

- Fokus-Wege über das Hilfsfeld (`keyboard-proxy`, „Weiter bearbeiten“, Kommentar bei „Gekocht“):
  Spec 0181. Damit bleiben S9-02 und der späte Cursor in S9-13 hier offen.
- Sport (`features/sport/**`): nicht angefasst.
- Keine eigene Tastatur, kein Ersatz für WebKits Bildpause beim Blur.

## Anforderungen

**REQ-001 — Der Chat folgt der Tastatur.** Was direkt über der Eingabe steht, bleibt dort, während
die Tastatur kommt und geht; ein Chat am Ende bleibt am Ende. Quelle: S9-03, S9-05, S9-06. Offline:
offline vollständig.

- AC-001: Angenommen ein Chat mit Inhalt und eine vorhergesagte Tastatur · Wenn die Eingabe getippt
  wird · Dann steigt der Inhalt im selben Task mit der Kurve der Tastatur um das, was der Chat kürzer
  wird.
- AC-002: Angenommen der Inhalt steigt mit · Wenn die Tastatur angekommen ist · Dann übernimmt das
  Scrollen im selben Task, ohne zweite Bewegung; ohne Vorhersage (erste Tastatur) wird bei der
  Meldung gescrollt und vom alten Platz aus geglitten.
- AC-003: Angenommen die Tastatur ist offen · Wenn sie geht · Dann scrollt der Chat sofort zurück
  und sinkt mit der Eingabe von dort, wo er stand; nie über seine Enden hinaus.
- AC-004: Angenommen eine angeheftete Rückfrage oder ein Feld im Chat · Wenn die Tastatur kommt
  oder geht · Dann bleibt der Chat, wo er ist.
- AC-005: Angenommen „Bewegung reduzieren“ · Wenn die Tastatur kommt · Dann hält der Chat sein Ende
  ohne Gleiten.
- AC-006: Angenommen der Chat steht am Ende (≤ 32 px) · Wenn sich der Platz unter den Nachrichten
  mit der Tastatur ändert („Auswahl“ weicht) · Dann steht er danach wieder am Ende.

**REQ-002 — (verworfen)** Verlauf und Prompts erst nach dem Gehen der Tastatur öffnen: gemessen
ohne Gewinn (Eingabe stand weiter 2–4 Bilder, dann Sprung), zurückgenommen. Die Nummer bleibt frei.

**REQ-003 — „Auswahl“ kommt erst nach der Tastatur zurück.** Quelle: S9-07. Offline: offline
vollständig.

- AC-010: Angenommen die Tastatur ist offen, kommt oder geht noch · Dann gilt sie als „da“, und der
  Knopf „Auswahl“ bleibt auf dem Telefon weg; erst wenn sie weg ist, kommt er wieder.

**REQ-004 — Ein sichtbares Feld auf einer Seite bleibt stehen.** Quelle: F9-06. Offline: offline
vollständig.

- AC-012: Angenommen ein Feld einer Seite (nicht eines Fensters) steht ganz über der Tastatur, auch
  im Rand darüber · Wenn es getippt wird · Dann scrollt die Seite nicht; liegt es darunter, kommt es
  wie bisher ins obere Drittel. In Fenstern zählt der Rand weiter.

**REQ-005 — Ein Fenster bei offener Tastatur fährt Bild für Bild herein.** Quelle: S9-13. Offline:
offline vollständig.

- AC-014: Angenommen die Tastatur ist offen und bleibt es (Feld hat den Cursor) · Wenn ein Fenster
  aufgeht · Dann fährt es nach gezeichneten Bildern herein, höchstens 80 pt je Bild, nicht auf dem
  Compositor nach der Uhr.

## Entscheidungen

1. Der Chat-Inhalt bewegt sich mit derselben Web Animation (Halte-Keyframe, Kurve aus
   `keyboard-motion.ts`) wie die Eingabe, im selben Task wie die Höhenänderung
   (`onKeyboardLayout`). Bild-getrieben stand er, während WebKit nichts zeichnete.
2. Ziel beim Feld-Reveal auf Seiten bleibt das obere Drittel (S9-15 nicht geändert): Unter Feldern
   stehen oft Vorschläge (Chips der Packliste), die Platz brauchen. Nur das „schon sichtbar“ ist
   neu (REQ-004).
3. Kein dauerhaftes `will-change` auf dem Chat-Inhalt: in Safari etwas besser (größter Schritt
   59–131 statt 75–222 pt), in der App vom Home-Bildschirm schlechter (129–157 statt 200–235 pt).
   Uneindeutig, also die kleinere Lösung ohne eigene Ebene.
4. S9-03 (Eingabe steht beim Schließen, dann Sprung) ist eine Grenze von WebKit: Eine beim Blur
   erzeugte Animation kommt erst mit dem ersten Bild nach dem Blur auf den Bildschirm, und das kommt
   in jedem Lauf 30–66 ms später. ✓ der Hilfsleiste ist nativ, ein früheres JS-Ereignis gibt es
   nicht.

## Daten

Entfällt: keine Daten, kein Schema, kein Speicher.

## Umsetzung

- [x] `chat-keyboard-follow.ts` + Anschluss in `chat-scroll.ts` (AC-001 – AC-006)
- [x] `keyboardAround` in `keyboard-state.ts`, „Auswahl“ in `selection-fab.tsx` (AC-010)
- [x] `keyboardRevealScrollTop` mit `page`, Aufruf in `keyboard.web.ts` (AC-012)
- [x] `overlay.tsx`: Hereinfahren Bild für Bild bei offener Tastatur (AC-014)
- [x] Simulator Safari dunkel und hell, App vom Home-Bildschirm (zweimal kalt gestartet)
- [x] Nachweis: `pnpm format:check && pnpm check` grün (e2e nicht gelaufen, kommt vor dem Release)

## Nachweis

- Rot, dann grün: `chat-keyboard-follow.test.ts` (AC-001 – AC-006), `keyboard-state.test.ts`
  (AC-010), `keyboard-reveal.test.ts` (AC-012), `overlay-transitions.test.tsx` (AC-014). Rote Läufe in
  `tmp/ux-review-9/fix-0182/red/red-1.txt` bis `red-5.txt`.
- Simulator iPhone, Produktions-Build auf Port 8082, `develop` (`dist-base`) als Vergleich. Videos
  und Bild-Protokolle in `tmp/ux-review-9/fix-0182/v/` und `probe/`. S = Safari, A = App vom
  Home-Bildschirm („hK0182“, je Build zweimal kalt gestartet, danach entfernt).

| Befund                                          | Ergebnis                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S9-06 Antwort beim Öffnen verdeckt              | **behoben.** S dunkel 3/3 (xo1–3), hell 2/2 (lo1–2): das Chat-Ende geht jedes Bild mit der Eingabe (Abstand konstant). Vorher (bao1–2, bo1–3): Ende ~0,4 s verdeckt, dann Sprung 220–354 pt. A 3/3 (po1–3): Ende geht mit der Eingabe                                                                                                                                                                                                                                                                                             |
| S9-04 Tastatur überholt die Eingabe             | S: 0 von 6 Läufen überholt (xo0–3, lo1–2). A: **nicht behoben**, 2/3 (po1, po2) 100–150 ms verdeckt; `develop` gleich (bpo1–3: Eingabe startet erst mit der Meldung, 150–190 ms nach dem Tipp)                                                                                                                                                                                                                                                                                                                                    |
| S9-05 „+ › Prompts“                             | **behoben.** S 3/3 (xpr1–3): keine leere Fläche, Chat und Eingabe gehen zusammen, nach ✕ am Ende                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| S9-03 Schließen: Stand, dann Sprung             | **nicht behoben (Grenze von WebKit).** S dunkel xc0–3 (Stand wie jetzt): Eingabe steht 5–23 ms, größter Schritt 75–222 pt; `develop` bc1–3: 0 ms, 95–145 pt. Mit `will-change` (fb1–4, hell lc1–2) gleich: Stand, bis die Tastatur 32–155 pt gesunken ist, dann 72–276 pt. A qac1–3: Start 48–57 ms nach der Tastatur, Sprung 129–157 pt; `develop` bpc1–3: 18–38 ms, 23–165 pt. Neu: der Chat geht mit der Eingabe statt zu springen; ohne das (qbc1–3) startete die Eingabe wie `develop`, der Chat sprang aber über die Karten |
| S9-07 „Auswahl“ beim Schließen                  | **behoben.** S 4/4 (fb1–4), A 3/3 (pc1–3): der Knopf kommt erst, wenn die Tastatur weg ist. `develop` A 3/3 (bpc1–3): Knopf schon beim Sinken. Teil „verdeckt das Zeilenende ohne Tastatur“: nicht bearbeitet                                                                                                                                                                                                                                                                                                                     |
| S9-13 Zutat bei offener Tastatur                | **behoben (Fenster).** S dunkel 3/3 (zs1–3), hell 1/1 (lzs1): 80 pt je Bild, sichtbar in 6 Bildern. Vorher (zr1): 668 → 236 pt in einem Bild. Später Cursor: Hilfsfeld-Weg, Spec 0181                                                                                                                                                                                                                                                                                                                                             |
| F9-06 Feld auf Seite rollt unnötig              | **behoben.** S dunkel 3/3 (fru1–3), hell 1/1 (lfr1): Seite bleibt bei 0. Vorher (frt1–3): 159 pt nach oben                                                                                                                                                                                                                                                                                                                                                                                                                        |
| S9-11 Liste ziehen: halbe Liste                 | nicht bearbeitet. Gemessen 1/4 mit einem Bild (s11d1), 3/4 sauber (s11d2–4)                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| S9-15 leere Fläche unter Feld                   | nicht geändert (Entscheidung 2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| S9-02 Kommentar bei „Gekocht“                   | nicht bearbeitet (Spec 0181)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| S9-10, S9-12, S9-16, F9-08, F9-10, F9-11, E9-05 | nicht bearbeitet, nicht gemessen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

**Bewertung:** Der Chat bewegt sich jetzt mit der Eingabe, beim Öffnen auch auf dem Compositor;
die letzte Antwort bleibt sichtbar. Beim Schließen bleibt WebKits Pause nach dem Blur. In der App
vom Home-Bildschirm wird sie mit dem Chat 20–30 ms länger, dafür springt der Chat nicht mehr.

## Risiken und offene Punkte

| Punkt                                                                                          | Umgang                                                             |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Schließen per ✓: WebKit zeichnet nach dem Blur 30–66 ms nichts; die Eingabe steht, dann Sprung | nicht lösbar ohne eigene Tastatur (wie 0179)                       |
| App vom Home-Bildschirm: die Agent-Eingabe startet erst mit der Meldung (S9-04)                | OFFEN: Vorhersage aus 0179 greift dort nicht; eigene Messung nötig |
| „+“-Menü macht den Chat 168 px höher, „↓“ erscheint mit der Tastatur                           | OFFEN, nicht Teil dieser Spec                                      |
| Nicht bearbeitete Befunde (S9-02, S9-10, S9-11, S9-12, S9-16, F9-08, F9-10, F9-11, E9-05)      | OFFEN: nächste Runde; S9-02 und der Cursor in S9-13 in Spec 0181   |
