---
status: umgesetzt
datum: 2026-12-22
---

# 0185 — Agent-Chat und Seiten: Reste (Tastatur)

**Quelle:** UX-Review 10 (`tmp/ux-review-10/PAKETE.md`, Zeile 0185). „sollte“: S10-01, S10-02,
S10-03, S10-04, E10-04. Nice-to-have: S10-05 bis S10-11, E10-06, N10-06. Alle von Enrico
freigegeben. **Kritischer Pfad:** nein (nur Oberfläche, keine Daten, kein Sync).

## Ziel

Im KI-Agenten steht die Eingabe nicht mehr über einer leeren Fläche, wenn die App die Tastatur
selbst schließt (Senden, Prompts, Verlauf, Ablehnen): Eingabe und Chat sinken mit der Tastatur.
Tippt man in die Eingabe, bleibt sichtbar, was über ihr stand. In der App vom Home-Bildschirm kommt
auch die erste Tastatur nach dem Start mit der Eingabe, und der Chat flackert nicht. Der Knopf
„Auswahl“ blitzt nicht mehr auf, und Hinweise über der Eingabe verdecken keine Karte.

## Nicht-Ziele

- Das ✓ der iOS-Hilfsleiste: Es schließt die Tastatur ohne Ereignis vorher; die Eingabe steht, bis
  WebKit meldet (Spec 0182, Entscheidung 4). Ohne eigene Tastatur nicht lösbar.
- Kommentarseiten (S10-06), Suchlisten (S10-07), Notizen-Feld (S10-08): siehe Entscheidungen 6–8.
- Wischen mit offener Tastatur (E10-06, N10-06): gehört zu 0186 (Wischen und Navigation).
- Fenster, Overlay und `makeRoom` (0184), Fenster-Kopf und Logik (0187), Sport.

## Anforderungen

### Erste Tastatur nach dem Laden

**REQ-001 — Die erste Tastatur wird vorhergesagt.** Die erste Tastatur nach dem Laden (Kaltstart
der App vom Home-Bildschirm) kam 90–500 ms später als die folgenden und wurde nie vorhergesagt:
Die Eingabe lag ~8 Bilder hinter der Tastatur (S10-04, E10-04). Sie wird jetzt getrennt gelernt
und aus den eigenen Messungen vorhergesagt. Quelle: S10-04, E10-04. Offline: offline vollständig.

- AC-001: Angenommen frühere erste Tastaturen wurden gemessen · Wenn nach einem Neuladen ein Feld
  angetippt wird · Dann ist die Bewegung ab dem Tipp mit deren Verzögerung vorhergesagt.
- AC-002: Angenommen die Seite ist neu geladen · Wenn die erste und dann eine weitere Tastatur
  kommen · Dann landen ihre Verzögerungen in getrennten Listen (`…-first`).

### Chat folgt der Tastatur

**REQ-002 — Der Chat folgt der kommenden Tastatur.** Eine nach „Senden“ angeheftete Rückfrage hielt
den Chat fest, und ein Chat, der während eines Gleitens gescrollt wurde, rechnete vom alten Stand:
Die Antwort lag hinter der Tastatur (S10-03). Offline: offline vollständig.

- AC-003: Angenommen eine angeheftete Rückfrage oder ein Chat, der gerade gleitet · Wenn die
  Tastatur kommt · Dann lässt die Rückfrage los und der Chat gleitet vom jetzigen Stand so, dass
  sichtbar bleibt, was über der Eingabe stand. Geht die Tastatur, bleibt die Rückfrage angeheftet.
- AC-004: Angenommen der Chat-Inhalt hat eine Verschiebung eines anderen Gleitens · Wenn der Chat
  sein Gleiten beendet · Dann bleibt diese Verschiebung.
- AC-005: Angenommen der Chat gleitet mit der Tastatur · Wenn WebKit das erste Bild zeichnet · Dann
  steht der Inhalt schon dort, wo er war (feste Verschiebung, nicht erst die Animation): kein
  Flackern um ~250 pt (S10-04).

### Die App schließt die Tastatur selbst

**REQ-003 — Erst die Tastatur, dann die Änderung.** Schließt die App die Tastatur und ändert dabei
den Bildschirm (erste Nachricht wird zum Chat, Fenster „Prompts“ oder „Verlauf“, „Ablehnen“), wartet
die Tastatur auf das erste Bild nach dem Verlassen des Felds; das Rendern hielt dieses Bild auf,
die Eingabe stand über einer leeren Fläche und sprang (S10-01, S10-02, S10-05).
`keyboardAwayFirst(change)` nimmt den Cursor sofort weg, nimmt die Tastatur im nächsten Bild als
gehend (die Gleit-Animationen entstehen dort) und rendert die Änderung, sobald dieses Bild gezeigt
ist. Offline: offline vollständig.

- AC-006: Angenommen die Tastatur ist auf dem iPhone offen · Wenn die App sie mit einer Änderung
  schließt · Dann verlässt der Cursor das Feld sofort, die Tastatur gilt im nächsten Bild als gehend,
  und die Änderung läuft erst nach dem Bild danach.
- AC-007: Angenommen keine Tastatur ist offen (Desktop, nur erwartet) · Wenn die App die Änderung
  auslöst · Dann verlässt der Cursor das Feld und die Änderung läuft sofort.
- AC-008: Angenommen ein Knopf, der die Eingabe selbst beendet („Ablehnen“, „Verlauf“) · Wenn ein
  Finger ihn antippt · Dann bleibt der Cursor bis zu seiner Aktion im Feld (`keepsField`).

### Kleinkram im Agenten

**REQ-004 — „Auswahl“, Hinweis und Boden.** Quelle: S10-09, S10-10, S10-11. Offline: offline
vollständig.

- AC-010: Angenommen „Auswahl“ erscheint über einem kleinen Knopf · Wenn er eingeblendet wird ·
  Dann ist er ab dem ersten Bild beiseite, ohne erst sichtbar zu werden und auszublenden.
- AC-011: Angenommen der Chat steht nicht am Ende · Wenn ein Hinweis über der Eingabe erscheint oder
  geht · Dann rückt der Chat um dessen Höhe hoch oder zurück; die Karte darüber bleibt frei.
- AC-012: Angenommen der Chat läuft unter der schwebenden Eingabe · Wenn die Tastatur offen ist ·
  Dann ist der Streifen unter der Eingabe ruhige Fläche, kein Chat-Text.

## Entscheidungen

1. Die erste Tastatur nach dem Laden bekommt eigene Messwerte (`safari-tall-first`,
   `app-tall-first`), statt gar nicht vorhergesagt zu werden. Grund: im Simulator 137–624 ms nach
   einem Kaltstart, die übrigen ~100 ms. Ersetzt Spec 0179, D-02, für die erste Tastatur.
2. Eine angeheftete Rückfrage hält den Chat nur noch, wenn die Tastatur geht; kommt sie, lässt die
   Rückfrage los (AC-003). Ersetzt Spec 0182, AC-004, für die kommende Tastatur.
3. `keyboardAwayFirst` rendert die Änderung erst, wenn das Bild mit den Gleit-Animationen gezeigt
   ist, und nutzt die übliche Verzögerung des Sinkens (36 ms, App 44 ms). Kürzere Verzögerungen
   (0, 8, 20 ms) und das Gleiten erst im zweiten Bild ließen die Eingabe im Simulator vorlaufen oder
   stehen (Läufe `se4`–`se9`).
4. „Auswahl“ über Zeilenenden ohne Tastatur (S10-09, zweiter Teil) bleibt: Ausblenden würde den
   Einstieg in „Auswahl“ nehmen, und der Knopf weicht kleinen Knöpfen schon aus.
5. Der Boden unter der Eingabe ist ein Teil der Eingabe (gleitet mit ihr), kein eigener Balken.
6. S10-06 (Kommentarseiten) nicht geändert: Versuch mit `keyboardAwayFirst` für „Senden“ gemessen
   (App, `cs1`, `cs4`), die Seite stand trotzdem ~180 ms und machte dann einen Schritt von ~150 pt.
   Das Gleiten der Seite läuft Bild für Bild (`glideFrom`) und hält an, solange WebKit nichts
   zeichnet; es auf den Compositor zu bringen, berührt die Seitenwege von 0184. Zurückgenommen.
7. S10-07 (Suchliste zu früh gekürzt) und S10-08 (Notizen-Feld rollt) nicht angefasst: Seitenhöhe
   und Aufdecken sind Wege von 0184 und `keyboard-reveal.ts`; die Ursache von S10-08 ist unsicher.
8. E10-06 und N10-06 (Wischen mit offener Tastatur) gehören zu 0186.
9. OFFEN: Der „↓“-Knopf bleibt nach dem Öffnen der Tastatur stehen (aus Spec 0182).

## Daten

Entfällt: nur Oberfläche. Neu im Browser-Speicher: die Messwerte der ersten Tastatur im
bestehenden Eintrag `housekeeping.keyboard-timing.v1`.

## Umsetzung

- [x] `keyboard.web.ts`: erste Tastatur lernen und vorhersagen (AC-001, AC-002)
- [x] `chat-keyboard-follow.ts`, `chat-scroll.ts`: loslassen, vom jetzigen Stand, feste
      Verschiebung (AC-003 – AC-005)
- [x] `keyboardAwayFirst` in `keyboard.web.ts` / `keyboard.ts`, `keepsField` an `Button`;
      Agent: Senden, Suche, Prompts, Verlauf, Ablehnen (AC-006 – AC-008)
- [x] `avoided-bands.ts` (`useOnAvoided` vor dem ersten Bild), `Fab` in `shell.tsx` (AC-010)
- [x] `shiftBy` in `chat-scroll.ts`, Hinweis-Höhe und Boden in `agent-screen.tsx` (AC-011, AC-012)
- [x] Skill `mobile-sheets-keyboard` Regel 5 ergänzt
- [x] Simulator Safari und App vom Home-Bildschirm, dunkel und hell
- [x] Nachweis: `pnpm format:check && pnpm check` grün (e2e nicht gelaufen, kommt vor dem Release)

## Nachweis

- Rot, dann grün: `keyboard.test.tsx` (AC-001, AC-002, AC-006, AC-007), `chat-keyboard-follow.test.ts`
  (AC-003 – AC-005), `chat-scroll.test.tsx` (AC-003, AC-011), `controls.test.tsx` (AC-008),
  `avoided-bands.test.tsx` (AC-010). Rote Läufe in `tmp/ux-review-10/fix-0185/red/red-1.txt` bis
  `red-9.txt`. AC-012 (Boden) nur im Simulator geprüft.
- Simulator iPhone, Produktions-Build auf Port 8082, `develop` (`dist-base`) als Vergleich. Videos
  und Bild-Protokolle in `tmp/ux-review-10/fix-0185/v/` und `probe/`. App vom Home-Bildschirm
  („Fx185“, vor jedem Lauf zweimal kalt gestartet).

| Befund | Ergebnis                                                                                                                                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S10-01 | behoben, Safari 4/4 (dunkel `se10`–`se12`, hell `lse1`): Eingabe steht ≤ 2 Bilder, sinkt dann mit der Tastatur (Schritte ≤ 145 pt), keine leere Fläche                                                        |
| S10-02 | behoben, Safari 6/6: Prompts `pr2`–`pr4` (Stand 1–4 Bilder, Schritte ≤ 102 pt), Verlauf `ve4`–`ve6` (Stand 2–4 Bilder, Schritte ≤ 101 pt); kein Leerraum, kein Sprung von 200–300 pt                          |
| S10-03 | behoben, Safari 6/6: Chat am Ende `co3`–`co5`, etwas hochgescrollt `cu1`–`cu3`; was über der Eingabe stand, steht danach wieder über ihr                                                                      |
| S10-04 | teilweise, App 5 Läufe: Inhalt gleitet ohne Flackern 4/5 (`pa3`–`pa5`, `lpa1`); Eingabe sauber 2/5 (`pa4`, `pa5`), 5 Bilder verdeckt bei zu später Vorhersage (`pa3`), 5 Bilder voraus bei zu früher (`lpa1`) |
| E10-04 | behoben, App 3/3 (`wf1`–`wf3`, erster Tipp nach Kaltstart vorhergesagt): Feld höchstens 1 Bild verdeckt, kein verschobenes Zwischenbild                                                                       |
| S10-05 | teilweise: Senden 3/3 ohne Sprung (`xs1`–`xs3`, Stand 3–4 Bilder, Schritte ≤ 68 pt); Ablehnen 3/3 ohne Sprung der Eingabe (`rj1`–`rj3`), aber 2 Bilder ohne Eingabe; ✓ unverändert (WebKit)                   |
| S10-06 | nicht behoben (Entscheidung 6)                                                                                                                                                                                |
| S10-07 | nicht angefasst (Entscheidung 7)                                                                                                                                                                              |
| S10-08 | nicht angefasst (Entscheidung 7)                                                                                                                                                                              |
| S10-09 | Blinken behoben 3/3 (`rj1`–`rj3`: „Auswahl“ erscheint einmal, nachdem die Tastatur weg ist); Zeilenenden bleiben (Entscheidung 4)                                                                             |
| S10-10 | behoben 3/3 (`cu1`–`cu3`): Streifen zwischen Eingabe und Hilfsleiste ohne Text                                                                                                                                |
| S10-11 | behoben 1/1 (App hell, `mic1`): Hinweis über der Eingabe, Chat rückt hoch, Knöpfe frei                                                                                                                        |
| E10-06 | nicht angefasst (0186)                                                                                                                                                                                        |
| N10-06 | nicht angefasst (0186)                                                                                                                                                                                        |

## Risiken und offene Punkte

- Die erste Tastatur nach einem Kaltstart schwankt stark (137–624 ms); die Vorhersage nimmt den
  Median und liegt mal zu früh, mal zu spät (S10-04).
- Ablehnen: 2 Bilder ohne Eingabe, bevor sie mit der Tastatur sinkt; Ursache nicht gefunden.
- Alles im Simulator gemessen; auf dem Gerät können die Zeiten anders sein.
