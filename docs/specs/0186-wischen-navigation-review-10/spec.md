---
status: umgesetzt
datum: 2026-12-22
---

# 0186 — Wischen und Navigation (UX-Review 10)

**Quelle:** UX-Review 10 vom 22.12.2026 (`tmp/ux-review-10/wischen-navigation.md` N10-01 – N10-05,
N10-07 – N10-13; N10-06 gehört zu Paket 0185). Enrico hat alle „sollte“ (N10-01, 02, 04, 05, 08)
und Nice-to-have freigegeben. **Kritischer Pfad:** nein (nur Darstellung, Bewegung und
Navigation; es wird nichts geschrieben).

## Ziel

Die Reste aus Spec 0169: Nachbarbilder zeigen schon beim Wischen, was nach der Landung steht,
„Zurück“ gleitet ab dem ersten Bild und bringt das Fenster zurück, aus dem die Seite kam, Kopf und
Werkzeugleiste folgen dem Finger, und ein Wechsel von Fenster zu Fenster hat kein Leerbild.

## Nicht-Ziele

- Keine neuen Gesten, nichts auf Tablet und Desktop (außer N10-02 und N10-13, die dort gleich
  wirken).
- Sport, Tastatur in Fenstern (0184), Agent-Chat (0185) und Blätter/Kopf (0187) bleiben unberührt.

## Anforderungen

**REQ-001 — Monat zu einem längeren Monat (N10-01).** Auf dem Handy wischen Monatsraster und der
Streifen „Später“ zusammen; der Nachbarmonat steht ganz da, mit allen Zeilen. Offline: vollständig.

- AC-001: Angenommen Handy, Februar 2027 im Monat · Wenn ich halb nach rechts ziehe · Dann zeigt
  der Januar daneben alle fünf Zeilen Und nach der Landung kommt keine Zeile nach

**REQ-002 — „‹ Kalender“ aus einer Seite aus dem Eintragsfenster (N10-02).** Eine Seite merkt sich
ihren Öffner, solange sie dieselbe Adresse zeigt; zeigt der Stapel sie für einen anderen Eintrag
wieder, nimmt sie den neuen Öffner. Offline: vollständig.

- AC-002: Angenommen ein Rezept aus „Kalender › Eintrag › Rezept öffnen“ · Wenn ich „‹ Kalender“
  tippe · Dann steht das Eintragsfenster wieder da Und das gilt auch beim zweiten Mal für einen
  anderen Eintrag
- AC-003: Angenommen derselbe Weg · Wenn ich danach Safari-Zurück tippe · Dann lande ich im
  Kalender ohne Fenster, nicht noch einmal im Rezept (kein neuer Verlaufseintrag)

**REQ-003 — Zurück aus einer Kalender-Seite ohne zweite Tab-Leiste (N10-03).** Die gleitende Kopie
endet über der Tab-Leiste; die Leiste bleibt eine und steht still. Offline: vollständig.

- AC-004: Angenommen eine Seite mit Tab-Leiste · Wenn sie als Kopie hinausgleitet · Dann endet die
  Kopie über der Leiste Und eine Seite ohne Leiste (Kochmodus) geht ganz

**REQ-004 — Zurück innerhalb von Erleben gleitet gleichmäßig (N10-04).** Auch im eigenen Bereich
gleitet die verlassene Seite als Kopie nach Bildern hinaus. Offline: vollständig.

- AC-005: Angenommen Erleben › Rezept · Wenn ich „‹ Erleben“ tippe · Dann gleitet die Seite von
  Bild zu Bild ohne Sprung von wenigen Prozent auf zwei Drittel

**REQ-005 — Tag wischen aus der gescrollten Übersicht (N10-05).** Kopf und Werkzeugleiste gehen
während des Wischs im Verhältnis des Wegs dorthin, wo der neue Tag sie zeigt. Offline: vollständig.

- AC-006: Angenommen die Übersicht nach unten gescrollt · Wenn ich halb zum Nachbartag ziehe ·
  Dann ist die Tagesleiste halb hereingekommen Und ohne Breite bewegt sich nichts

**REQ-006 — „Rezept anlegen“ wischen (N10-07).** Die Linie bleibt nach dem Einrasten auf dem neuen
Tab; ein höherer Tab im Fenster steht daneben ganz da („Foto generieren“). Offline: vollständig.

- AC-007: Angenommen „Rezept anlegen“ · Wenn ich zum nächsten Tab wische · Dann bleibt die Linie
  dort Und ein Tipp auf einen Tab gleitet die Linie weiter hin Und der höhere Nachbar ist ganz zu
  sehen

**REQ-007 — Rezept löschen (N10-08).** Die gleitende Kopie liegt ab dem Tipp über der Seite und
nimmt die Rückfrage mit; die echte Rückfrage verschwindet nicht vorher. Offline: Löschen braucht
Netz wie bisher.

- AC-008: Angenommen Rezept › „Löschen“ › Rückfrage · Wenn ich bestätige · Dann gleitet die Seite
  mit der Rückfrage hinaus Und die Rückfrage erscheint kein zweites Mal Und eine Kopie, die
  niemand hinausgleiten lässt, verschwindet wieder

**REQ-008 — Kochmodus: Timer im Nachbarschritt (N10-09).** Der Nachbarschritt wird bei jedem
Schritt des Wischs neu gemessen, auch wenn er nach dem ersten Zeichnen wächst. Offline:
vollständig.

- AC-009: Angenommen Kochmodus, der nächste Schritt hat einen Timer · Wenn ich zu ihm wische ·
  Dann ist der Timer-Knopf vor der Landung zu sehen Und nach der Landung springt nichts

**REQ-009 — Erleben: Herz und Merken im Nachbarbild (N10-10).** Offline: vollständig.

- AC-010: Angenommen Erleben · Wenn ich zum Nachbar-Tab wische · Dann hat das Nachbarbild Herz und
  Merken an derselben Stelle wie nach der Landung

**REQ-010 — Haushalt › Anstehend: Abhakkreise im Nachbarbild (N10-11).** Offline: vollständig.

- AC-011: Angenommen Haushalt › Alle · Wenn ich zu „Anstehend“ wische · Dann stehen Kreise und
  Text im Nachbarbild dort, wo sie nach der Landung stehen

**REQ-011 — Glocke › Mitteilung (N10-12).** Auf dem Handy geht das Eintragsfenster aus dem Fenster
„Mitteilungen“ hervor, ohne Bild mit der Seite allein. Mit reduzierter Bewegung bleibt der
bisherige Ablauf (erst schließen, dann öffnen). Offline: vollständig.

- AC-012: Angenommen Glocke › eine Mitteilung zu einem Eintrag · Wenn ich sie antippe · Dann steht
  in jedem Bild ein Fenster Und das Eintragsfenster liegt danach oben

**REQ-012 — Zweiter Tipp auf „Kalender“ in der Woche von heute (N10-13).** Der Tipp holt heute
nach oben, wie ein Tipp aus einer anderen Woche. Monat und Jahr scrollen weiter nach oben.
Offline: vollständig.

- AC-013: Angenommen die Woche von heute, nach unten gescrollt · Wenn ich „Kalender“ tippe · Dann
  steht heute oben (**Ersetzt** Spec 0114, AC-022, für die Woche: „bleibt die Woche Und die Seite
  scrollt nach oben“; für Monat und Jahr gilt AC-022 weiter)

## Entscheidungen

1. N10-01: Wie die Woche (Spec 0169, Entscheidung 2) ist im Monat auf dem Handy der Wischbereich
   Raster und „Später“ (`PeriodSwipe tall`); das Nachbarbild bekommt seinen Streifen mit. Von mir
   entschieden.
2. N10-02: Ursache war der einmal gemerkte Öffner (`useState(() => openerOf…)`): Der Stapel zeigt
   dieselbe Seite für einen zweiten Eintrag wieder, mit dem Öffner des ersten. `keptOpener` (core)
   behält den Öffner nur, solange die Adresse gleich ist. Von mir entschieden.
3. N10-03: Die Kopie endet über der sichtbaren Tab-Leiste (`[data-tab-bar]`, nicht in einer
   Szene); die echte Leiste bleibt stehen. Von mir entschieden.
4. N10-04: „Zurück“ nutzt immer `leaveToStartPage()` (Kopie nach Bildern), nicht nur aus anderen
   Bereichen. Die Schiebung des Stapels lief nach der Uhr, während Erleben neu zeichnete. Von mir
   entschieden.
5. N10-05: `swipeBlend` (Worklet) mischt Kopf- und Leistenlage zwischen dem gezeigten Tag und dem
   Nachbarn nach dem Weg des Fingers. Auf dem Web folgt ein Reanimated-Stil nur den Werten, die
   sein eigenes Worklet liest; deshalb liest der Stil jeden Wert selbst. Von mir entschieden.
6. N10-07: Fenster-Tabs haben keine eigene Ankunftszahl; die Linie erkennt den Wisch an der
   Ankunft (`arrivingBySwipe()`). `TabSwipeContent` schneidet nur seitlich ab (`tall`). Von mir
   entschieden.
7. N10-08: Der Dialog liegt außerhalb von `#root` (Portal von React Native Web). Eine deckende
   Kopie (`holdPageCopy(…, { cover: true })`) klont diese Ebenen mit, hat die volle Höhe und
   versteckt die echten, bis sie geht. Von mir entschieden.
8. N10-12: Nur auf dem Handy ohne reduzierte Bewegung übernimmt das Eintragsfenster direkt
   (`handOverWindow`), statt auf das Ende des Mitteilungsfensters zu warten. Von mir entschieden.
9. N10-13: `tabPressAction` gibt in der Woche von heute `today` zurück. Von mir entschieden.
10. N10-10, N10-11: Im Simulator und mit Playwright nicht als Fehler nachvollziehbar: Herzen und
    Abhakkreise sind im Nachbarbild da, an derselben Stelle wie nach der Landung (Kreis 20 px vom
    Rand des Bildes, wie auf der Seite). Sie stehen am linken Rand und kommen beim Wischen nach
    rechts als Letztes herein; in den Aufnahmen des Reviews war das Bild noch ~40 pt vor seinem
    Platz. Kein Code geändert.

## Offene Fragen

- OFFEN (N10-03): Der Stillstand von ~170–250 ms vor dem Gleiten bleibt im Entwicklungsserver;
  im Produktions-Build zeigte er sich in 0169 nicht. Nicht geändert.
- OFFEN (N10-05): Die letzten ~40 px (Zeile „Heute“ und großer Titel) gleiten erst bei der Landung
  herein, weil das Gleiten nach dem Loslassen auf das Zeichnen des neuen Tags wartet.
- OFFEN (N10-07): In 2 von 4 Läufen ein Bild mit leerem Feld ohne Platzhalter bei der Landung
  (Fokus-Bild von WebKit). Gehört zur Tastatur-Schicht (0184).
- OFFEN (N10-09): Der Nachbarschritt wird während des größten Teils des Wischs noch durch die
  Höhen-Mischung (Spec 0169, Entscheidung 6) unten abgeschnitten; der Timer kommt im letzten Teil
  herein, ohne Sprung danach.
- OFFEN (N10-08): Zeitpunkt des Zählers „26 → 25“ und Lage der Meldung nicht geändert.

## Daten

Nichts gelesen oder geschrieben außer dem bisherigen. Entfällt: Schema, Sync.

## Umsetzung

- [x] 1. Monat: Raster und „Später“ ein Wischbereich (AC-001)
- [x] 2. Öffner pro Adresse (`keptOpener`, AC-002, AC-003)
- [x] 3. Kopie endet über der Tab-Leiste (AC-004)
- [x] 4. Zurück im eigenen Bereich nach Bildern (AC-005)
- [x] 5. Kopf und Leiste folgen dem Wisch (AC-006) – Rest OFFEN
- [x] 6. Fenster-Tabs: Linie und höherer Nachbar (AC-007) – Fokus-Bild OFFEN
- [x] 7. Löschen: deckende Kopie mit Rückfrage (AC-008)
- [x] 8. Nachbarschritt neu messen (AC-009) – teilweise, OFFEN
- [x] 9. Erleben-Herzen (AC-010) – nicht nachvollziehbar, kein Code
- [x] 10. Abhakkreise (AC-011) – nicht nachvollziehbar, kein Code
- [x] 11. Glocke › Eintrag übernimmt direkt (AC-012)
- [x] 12. Zweiter Tipp „Kalender“ in der Woche (AC-013)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; iPhone-Simulator hell und dunkel, je
      Befund 3 Läufe; Desktop 1440 × 900

## Nachweis

- Tests zuerst rot (`tmp/ux-review-10/fix-0186/red/`), dann grün: `core` `place.test.ts` (AC-002,
  AC-013), `ui` `page-exit.test.tsx` (AC-004: vorher „expected '790px' to be '874px'“, AC-008),
  `header-motion.test.ts` (AC-006), `choice.test.tsx` und `tab-swipe-area.test.tsx` (AC-007:
  vorher „expected 'clip' not to be 'clip'“), `swipe-area.test.tsx` (AC-009).
- iPhone-Simulator, Bilder in `tmp/ux-review-10/fix-0186/` (Videos und Einzelbilder in `v/`):
  N10-01 `m-a1..3` (hell), `dm-1..3` (dunkel); N10-02 `n2-r1..3`; N10-03 `n2-r1/r2`, Probe
  `probe/bar.mjs`; N10-04 `er-a1..3`; N10-05 `ov-b1..3`; N10-07 `nr-b1..3`; N10-08 vorher
  `dl-a1`, `dl-b2`, nachher `dl-c5..7`; N10-09 `ck-a1..3`; N10-10 `hr-d1..3` (dunkel),
  `probe/hr.mjs`; N10-11 `hh-e1..3` (dunkel), `probe/hh4.mjs`, `hh5.mjs`; N10-12 `nb-a1..3`;
  N10-13 `k13-row`, `k13-row2` (hell), `dk13-row` (dunkel).
- Desktop 1440 × 900 (Playwright, `probe/desk.mjs`, `desk2.mjs`): Kalender-Tab zweimal, Glocke ›
  Mitteilung › Eintragsfenster, Kalender › Eintrag › „Rezept öffnen“ › „‹ Kalender“ zurück ins
  Fenster, Browser-Zurück danach in den Kalender; keine Seitenfehler.
- e2e nicht gelaufen (Auftrag); kein e2e-Test prüft Spec 0114, AC-022.
