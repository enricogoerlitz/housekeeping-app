---
status: freigegeben
datum: 2026-12-05
---

# 0088 — Übergänge: hinein und zurück

**Quelle:** UX-Review der Übergänge auf dem iPhone vom 05.12.2026 (`tmp/ux-review/REVIEW.md`),
Befunde U-01, U-02, U-03, U-15, U-26, U-34, U-35, U-44; Enrico: „ein richtig schönes und angenehmes
Verhalten“ – nichts ploppt, blitzt, wird leer, friert ein oder kommt von der falschen Seite.
**Kritischer Pfad:** nein.

## Ziel

Am Handy fühlt sich jeder Weg in eine Seite hinein und wieder zurück wie auf dem iPhone an: Die neue
Seite gleitet über die, auf der man getippt hat, und beim Zurück gleitet sie nach rechts weg, während
das Ziel schon darunter steht. Nie erscheint kurz ein Ort, an dem man nicht war, nie ein leerer
Bildschirm, nie ein harter Schnitt, wo sonst überall geglitten wird. Wer etwas bearbeitet, abbricht
oder eine Mitteilung öffnet, steht danach dort, wo er war.

## Nicht-Ziele

- Wechsel über die untere Tab-Leiste bleiben ein ruhiger Schnitt ohne Gleiten (Review „Fühlt sich
  schon gut an“); ebenso Safaris Zurück zwischen zwei Tab-Startseiten.
- Push und Pop innerhalb eines Bereichs (Erleben › Rezept, Märkte › Markt, Kochen, Einkaufen)
  bleiben, wie sie sind; das iOS-Randwischen bekommt weiter keine zweite Bewegung (Spec 0082).
- Desktop und Tablet (keine Seitenbewegung) ändern sich nicht. Wischen zwischen Tabs (0089),
  Blätter und Dialoge selbst (0090), Tastatur (0091) und Seitenköpfe (0092) sind eigene Specs.

## Anforderungen

### Hinein

**REQ-001 — Seite aus einem anderen Bereich gleitet über die Seite, auf der man getippt hat.**
Öffnet man am Handy eine Detailseite eines anderen Bereichs (Übersicht › „Heute geplant“ › Karte,
Kalender › Eintrag › „Aktivität öffnen“, AI Agent › „Prüfen und anlegen“), gleitet sie von rechts
über die bisherige Seite; die rückt dabei leicht nach links. Die Liste des Zielbereichs ist in keinem
Bild zu sehen; ein offenes Blatt der bisherigen Seite bleibt bei ihr und fährt nicht nach unten weg.
Quelle: U-01. Offline: offline vollständig (reine Darstellung).

- AC-001: Angenommen Handy, Übersicht, „Erleben“ war schon einmal offen · Wenn ich in „Heute geplant“ die Karte „Reste von Mango-Curry“ antippe · Dann ist die Übersicht in jedem Bild bis zur Ankunft sichtbar Und die Rezeptseite kommt von rechts Und die Liste von „Erleben“ ist in keinem Bild zu sehen
- AC-002: Angenommen Handy, Übersicht · Wenn die Rezeptseite hereingleitet · Dann rückt die Übersicht dabei nach links, höchstens um ein Drittel der Breite, und nie nach rechts
- AC-003: Angenommen Handy, Kalender mit offenem Blatt „Eislaufen“ · Wenn ich „Aktivität öffnen“ tippe · Dann gleitet die Aktivität über den Kalender Und das Blatt fährt dabei nicht nach unten

**REQ-002 — Seiten außerhalb der Tab-Leiste öffnen mit iOS-Parallaxe.** Öffnet man „Verwalten“,
eine Seite darunter (AI Agent, Haushalt & Mitglieder, Märkte & Bereiche) oder die Einstellungen,
liegt die neue Seite über der alten; die alte rückt nur um etwa 30 % nach links statt ganz mit.
Eine Seite ohne Tab-Leiste (AI Agent) lässt die Leiste mit der alten Seite hinausgleiten, statt sie
im ersten Bild zu entfernen. Quelle: U-26. Offline: offline vollständig.

- AC-004: Angenommen Handy, „Verwalten“ · Wenn ich „AI Agent“ antippe · Dann rückt „Verwalten“ um höchstens 35 % der Breite nach links Und der Agent liegt darüber
- AC-005: Angenommen Handy, „Verwalten“ mit Tab-Leiste · Wenn ich „AI Agent“ antippe · Dann ist die Tab-Leiste im ersten Bild noch da und gleitet mit „Verwalten“ nach links unter den Agent

### Zurück

**REQ-003 — Zurück in einen anderen Bereich oder aus einer Seite außerhalb der Tab-Leiste.** Die
verlassene Seite liegt beim Zurück oben und gleitet nach rechts weg; das Ziel steht darunter mit
seinem Inhalt und rückt aus etwa −30 % nach. Kein Bild ohne Inhalt, kein harter Schnitt. Gilt für
„‹ Übersicht“, „‹ Kalender“, „‹ Verwalten“, „‹ Haushalt“, ✕ im Agent, Safaris Zurück und das
Zurück nach dem Löschen. Mit „Bewegung reduzieren“ blendet die alte Seite über der neuen aus.
Quelle: U-02, U-03, U-26. Offline: offline vollständig.

- AC-006: Angenommen Handy, Rezeptseite aus der Übersicht geöffnet · Wenn ich „‹ Übersicht“ tippe · Dann gleitet die Rezeptseite nach rechts weg Und links von ihrer Kante ist in jedem Bild die Übersicht zu sehen Und in keinem Bild ist die Fläche leer
- AC-007: Angenommen Handy, AI Agent aus „Verwalten“ geöffnet · Wenn ich ✕ tippe · Dann gleitet der Agent nach rechts weg Und „Verwalten“ steht darunter, nie rechts von seinem Platz
- AC-008: Angenommen Handy, „Verwalten“ aus der Übersicht · Wenn ich Safaris Zurück nutze · Dann gleitet „Verwalten“ nach rechts weg über der Übersicht
- AC-009: Angenommen Handy mit „Bewegung reduzieren“, AI Agent aus „Verwalten“ · Wenn ich ✕ tippe · Dann ist in jedem Bild der Agent oder „Verwalten“ voll zu sehen, nie eine leere Fläche
- AC-010: Angenommen Handy, Übersicht, dann über die Tab-Leiste „Kalender“ · Wenn ich Safaris Zurück nutze · Dann wechselt die Seite mit einem Schnitt, ohne Gleiten

**REQ-004 — Ein offenes Blatt steht beim Zurückkommen ohne neue Einfahrt da.** Kommt man in eine
Seite zurück, auf der ein Blatt offen war (Kalender › Eintrag › „Aktivität öffnen“ › „‹ Kalender“),
steht das Blatt sofort an seinem Platz und fährt nicht ein zweites Mal von unten hoch. Quelle: U-03.
Offline: offline vollständig.

- AC-011: Angenommen Handy, aus dem Blatt „Eislaufen“ im Kalender die Aktivität geöffnet · Wenn ich „‹ Kalender“ tippe · Dann steht das Blatt „Eislaufen“ ab dem ersten sichtbaren Bild an seinem Platz

**REQ-005 — Rezept aus dem Chat schließen.** Ein aus dem AI Agent geöffnetes Rezept fährt beim ✕
mit seinem Inhalt nach unten weg; darunter steht der Chat unverändert. Quelle: U-15. Offline:
offline vollständig.

- AC-012: Angenommen Handy, im AI Agent ein Rezept aus einer Rezeptkarte geöffnet · Wenn ich ✕ tippe · Dann zeigt das Fenster bis es unten ist den Rezepttitel Und der Chat ist darunter in jedem Bild zu sehen

### Bleiben, wo man war

**REQ-006 — Bearbeiten und Abbrechen behalten die Stelle.** Wechselt eine Rezeptseite in den
Bearbeiten-Modus oder zurück, steht der Abschnitt, den man gerade sah, an derselben Stelle; nach
„Abbrechen“ ohne Änderung steht die Seite wie vorher. Quelle: U-34. Offline: offline lesend
(Bearbeiten braucht Netz, wie bisher).

- AC-013: Angenommen Handy, Rezept „Lasagne“ bis „Zutaten“ gescrollt · Wenn ich den Stift tippe · Dann steht die Überschrift „Zutaten“ höchstens 2 px von ihrer vorigen Stelle
- AC-014: Angenommen Handy, Rezept „Lasagne“ bis „Zutaten“ gescrollt · Wenn ich zweimal Stift und „Abbrechen“ tippe · Dann steht „Zutaten“ höchstens 2 px von der Stelle vor dem ersten Tipp
- AC-019: Angenommen Handy, Rezept gescrollt, der kleine Titel steht im Kopf · Wenn ich den Stift tippe und „Abbrechen“ und „Speichern“ erscheinen · Dann bleibt der Titel in der Zeile von „Zurück“ und den Knöpfen, einzeilig (verkleinert, sonst mit „…“), und der Kopf wird nicht höher

**REQ-007 — Mitteilung antippen öffnet den Eintrag über der Seite.** Tippt man im Mitteilungen-Blatt
eine Mitteilung zu einem Kalendereintrag oder einer Aufgabe, öffnet sich dessen Blatt über der
Seite, auf der man die Glocke geöffnet hat; nach „Fertig“ oder ✕ steht man wieder dort. Mitteilungen
zu einem Tag ohne Eintrag und zu einer Reise führen weiter zu ihrer Seite. Quelle: U-35. Offline:
offline lesend (das Blatt zeigt den Eintrag aus dem Cache; Ändern wie im Kalender).

- AC-015: Angenommen Handy, Übersicht, Mitteilung zu „Grillabend“ · Wenn ich sie antippe · Dann steht das Blatt „Grillabend“ über der Übersicht Und die Adresse ist weiter „/“
- AC-016: Angenommen das Blatt „Grillabend“ aus der Mitteilung ist offen · Wenn ich es schließe · Dann steht die Übersicht da wie vorher

**REQ-008 — „Zurück“ nennt die Sammlung.** Ein Rezept, das aus einer Sammlung geöffnet wurde, nennt
im Kopf die Sammlung („‹ Grillabend“) und führt dorthin zurück. Quelle: U-44. Offline: offline
vollständig.

- AC-017: Angenommen Erleben › Sammlung „Grillabend“ › „Nudelsalat“ · Wenn die Seite steht · Dann zeigt der Kopf „‹ Grillabend“ Und der Tipp darauf führt zur Sammlung
- AC-018: Angenommen „Nudelsalat“ direkt aus der Rezeptliste geöffnet · Wenn die Seite steht · Dann zeigt der Kopf „‹ Erleben“

### Runde 2 (zweites Review, 05.12.)

**REQ-009 — Nach „Löschen“ geht das Rezept mit Inhalt.** Die Rezeptseite gleitet nach dem Löschen
mit ihrem Inhalt hinaus; kein Bild zeigt eine leere Seite. Quelle: U-02 (Rest). Offline: nur online
(Löschen braucht Netz, wie bisher).

- AC-020: Angenommen ein eigenes Rezept, aus der Liste geöffnet · Wenn ich „Löschen“ bestätige · Dann zeigt in keinem Bild bis zur Liste die Rezeptseite eine leere Fläche

**REQ-010 — Das Standbild des Zurück zeigt die Stelle und gleitet ganz.** Das Bild der verlassenen
Seite zeigt ab seinem ersten Bild die gescrollte Stelle, und sein Gleiten ist vom Anfang an zu sehen,
auch wenn das iPhone gerade beschäftigt ist; es steht nicht erst still und springt dann ans Ende.
Quelle: N-08, N-09, U-03 (Rest). Offline: offline vollständig.

- AC-021: Angenommen Rezept aus der Übersicht, bis „Zutaten“ gescrollt · Wenn ich „‹ Übersicht“ tippe · Dann steht „Zutaten“ im Standbild in jedem Bild an seiner vorigen Stelle (± 2 px)
- AC-022: Angenommen ein viermal langsameres Gerät · Wenn ich „‹ Übersicht“ tippe · Dann ist das Standbild in mehr als fünf Bildern unterwegs Und im ersten davon höchstens ein Drittel weit

**REQ-011 — Das Blatt einer Mitteilung beginnt oben.** Quelle: N-10, U-35 (Rest). Offline: offline
lesend.

- AC-023: Angenommen Mitteilung „Grillabend“ · Wenn ich sie antippe · Dann steht das Blatt nach dem Öffnen oben (Foto, „Sammlung öffnen“) Und springt nicht ans Ende

**REQ-012 — Kein gekürzter Titel im Editor.** Am Handy zeigt die Leiste im Bearbeiten-Modus neben
„Abbrechen“ und „Speichern“ keinen kleinen Titel (das Titelfeld steht im Editor) und „Zurück“ nur als
Pfeil; ohne Wechsel im ersten Bild. Quelle: N-15, U-34 (Rest). Offline: offline lesend.

- AC-024: Angenommen „Nudelsalat“ gescrollt, Handy · Wenn ich den Stift tippe · Dann zeigt kein Bild einen gekürzten („Nud…“) oder verkleinerten Titel Und „Zurück“ ist nur der Pfeil

**REQ-013 — Safaris Zurück zwischen Startseiten: ab dem ersten Bild da.** Quelle: N-20. Offline:
offline vollständig.

- AC-025: Angenommen Übersicht, dann Tab „Kalender“ · Wenn ich Safaris Zurück nutze · Dann zeigt jedes Bild die Übersicht an ihrem Platz oder den Kalender, nie eine leere Fläche oder eine verschobene Übersicht

AC-013 gilt für die Überschrift „Zutaten“ selbst (die Buchstaben), nicht nur für ihren Abschnitt:
neben „Zutaten“ entfällt im Editor die Portionen-Wahl, und die Überschrift rückte darin 7 pt.

## Entscheidungen

1. Ob ein Wechsel des Tabs gleitet, entscheidet eine reine Funktion in `core` (`pageTransition`):
   vorwärts gleitet er, wenn das Ziel keine Tab-Startseite ist; zurück, wenn die verlassene Seite
   keine ist; sonst Schnitt. So bleiben Tab-Leiste und Zurück zwischen Startseiten ein Schnitt.
2. Beim Zurück verschwindet die verlassene Seite im Router sofort (Tab aus dem Verlauf entfernt,
   Stapel geleert). Damit sie trotzdem oben liegt und hinausgleitet, nimmt die App beim Auslösen ein
   träges Bild der gezeigten Seite (DOM-Kopie ohne Kennungen, `inert`) und lässt es hinausgleiten –
   wie die Kopie beim Schließen eines Blatts (Spec 0029). Bleibt der Tab gleich, wird das Bild vor
   dem nächsten Zeichnen verworfen. Das Bild kommt erst nach der Arbeit des Routers ins Dokument,
   in einen Shadow-Baum mit einer Momentaufnahme der Styles, und Fotos im Bild sind Canvas-Kopien
   der schon dekodierten Originale: Im Dokument, mit eigenen Fotos oder eigenen Schriften machte es
   den Wechsel im Simulator 1,5 s langsam bzw. zeigte ein Bild ohne Text. Die Bewegung startet zwei
   Bilder nach dem Einfügen.
3. Vorwärts liegt die neue Seite (der fokussierte Tab) ohnehin oben; die alte bleibt sichtbar und
   rückt um 30 % nach links. Bei einer Detailseite eines anderen Bereichs gleitet der ganze Tab samt
   Seite herein; die Bewegung im Stapel darunter entfällt.
4. Ein Blatt der verlassenen Seite (RN-Modal über allem) wird beim Hineingleiten als träge Kopie in
   die verlassene Seite gelegt, damit es mit ihr unter der neuen Seite bleibt.
5. REQ-007 öffnet nur Einträge und Aufgaben als Blatt; Tag ohne Eintrag und Reise haben kein
   eigenes Blatt außerhalb ihrer Seite. Das Blatt öffnet erst, wenn „Mitteilungen“ weg ist: gleich
   geöffnet sprang es durch die Fokus-Falle ans Ende.
6. Ersetzt Spec 0082, REQ-004 für die Tabs: Die Seite eines Rückwegs kommt nicht mehr ganz von
   links, sondern liegt unter dem Bild der verlassenen Seite und rückt aus −30 % nach
   (`stack-options.test.mjs` angepasst). Das Randwischen von iOS bleibt ohne eigene Bewegung.
7. Der kleine Titel der Kopfleiste nimmt keine eigene Zeile mehr unter den Knöpfen (ersetzt
   Review 0003 für Seitenköpfe): Er verkleinert sich bis auf zwei Drittel und wird darunter mit „…“
   gekürzt. Die eigene Zeile ließ den Kopf beim Öffnen des Editors wachsen (U-34). Fenster
   (Blätter) behalten ihre Regel; das Weichzeichnen des Titels (0086, 0092) bleibt.

8. Runde 2: Das Standbild verschiebt gescrollten Inhalt per `transform` statt `scrollTop` (ein neuer
   Scrollbereich in iOS übernimmt die Stelle erst nach dem ersten Zeichnen) und gleitet bildweise
   (`glide.ts` aus 0090): Ein Takt der Uhr lief, während das iPhone die Zielseite zeichnete.
9. Runde 2: Das Blatt einer Mitteilung öffnet erst, wenn „Mitteilungen“ aus der Seite ist und den
   Fokus zurückgegeben hat (statt fester 260 ms; das Schließen gleitet seit 0090 bildweise); sonst
   lief die Fokus-Falle des neuen Fensters an sein letztes Element.
10. Runde 2 (ersetzt Entscheidung 7 für den Editor): Am Handy zeigt die Leiste im Bearbeiten-Modus
    keinen kleinen Titel und „Zurück“ nur als Pfeil; auch verkleinert passte „Nudelsalat“ nicht.
    Außerhalb des Editors bleibt Entscheidung 7; das Verkleinern misst die Breite im selben Bild.
11. Runde 2: Der gezeigte Tab ist bei Schnitt und Zurück ab dem ersten Bild sichtbar; nur Tabs
    außerhalb des Wechsels ruhen unsichtbar (N-20: das erste Bild von Safaris Zurück war leer).

## Daten

Keine. Nur Darstellung und Navigation.

## Umsetzung

- [x] 1. `pageTransition` in core, Unit-Tests rot → grün (AC-001, AC-006, AC-010)
- [x] 2. Seitenbild (`page-exit`) in ui mit Tests; Rolle je Tab (hinein/darunter/zurück) in
      `stack-transition.ts` und `(tabs)/_layout.tsx` (AC-001–AC-010)
- [x] 3. Blatt bleibt bei der verlassenen Seite, steht beim Zurück ohne Einfahrt (AC-003, AC-011)
- [x] 4. Rezept im Chat schließt mit Inhalt (AC-012)
- [x] 5. Stelle halten beim Bearbeiten, Titel bleibt einzeilig in der Leiste (AC-013, AC-014,
      AC-019)
- [x] 6. Mitteilung öffnet Blatt über der Seite (AC-015, AC-016)
- [x] 7. Zurück-Beschriftung aus der Sammlung (AC-017, AC-018)
- [x] 8. e2e `rundgang-uebergaenge-navigation-0088` rot → grün; Simulator-Aufnahmen vorher/nachher
      hell, dunkel, reduziert unter `tmp/0088/`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; betroffene e2e-Dateien
      einzeln mit `E2E_SKIP_RESET=1`
- [x] 9. Runde 2: Löschen mit Inhalt, Standbild mit Stelle und bildweise, Mitteilung oben, Editor-
      Leiste, Safari-Zurück ohne Leerbild (AC-013, AC-020–AC-025); Aufnahmen unter `tmp/0088/r2/`

## Nachweis

- Rot zuerst: `place.test.ts` (pageTransition, openerTitle), `page-exit.test.tsx`,
  `keep-scroll-place.test.tsx`, `sheet-exit.test.tsx` und die e2e-Datei (7 von 8 rot vor der
  Umsetzung, AC-012 und AC-015 einzeln rot gezeigt); danach grün.
- AC-019: `shell-title-bar.test.tsx` rot (Titel auf eigener Zeile), dann grün.
- Nach dem Merge von 0090 (#328, #330): 0088-e2e 10/10, `rundgang-uebergaenge-blaetter-0090` 7
  grün (7 für den Desktop übersprungen), `rundgang-agent-zurueck-0082` 4/4; Simulator U-01, U-02,
  U-03 erneut geprüft.
- `pnpm format:check && pnpm check` grün (05.12., nach dem Merge von 0089, 0090, 0091, 0092);
  `node scripts/with-env.mjs pnpm build:web` grün.
- e2e gegen den eigenen Export (Port 8111, Port 8790 war belegt), einzeln mit `E2E_SKIP_RESET=1`:
  `rundgang-uebergaenge-navigation-0088` 10/10 (Chromium, zusätzlich WebKit 10/10),
  `rundgang-agent-zurueck-0082` 4, `rundgang-seite-gleitet-1204` 3, `rundgang-wischen-0034` 4,
  `rundgang-verwalten` 8, `rundgang-handy` 13, `rundgang-agent-haenger-0075` 22,
  `rundgang-wischen-schnell-0034` 2, `rundgang-iphone-funde` 4, `rundgang-durchklick-1204` 2,
  `rundgang-agent-uebergabe-0075` 8, `rundgang-kalender-titelbild-0082` 1,
  `rundgang-fokus-sammlung-1204` 1 – alle grün.
- iPhone-Simulator (iPhone 18 Pro Max, Safari, Produktions-Export), Aufnahmen vorher/nachher in
  `tmp/0088/video/`: Übersicht › Karte gleitet über die Übersicht (U-01), „‹ Übersicht“ gleitet
  hinaus (U-03), Verwalten › Agent mit Parallaxe und Tab-Leiste darunter (U-26), ✕ im Agent ohne
  leeres Bild (U-02), Kalender-Blatt bleibt beim Hinein und steht beim Zurück (U-01, U-03),
  Mitteilung „Grillabend“ als Blatt über der Übersicht (U-35), „‹ Grillabend“ (U-44),
  Stift/Abbrechen an derselben Stelle, Kopf bleibt einzeilig (U-34); hell, dunkel und „Bewegung reduzieren“
  (Überblendung ohne Leerbild). U-15 nur in Playwright (der Agent braucht im Simulator echte KI).
