---
status: umgesetzt
datum: 2026-12-21
---

# 0169 — Wischen und Navigation (UX-Review 5)

**Quelle:** UX-Review 5 vom 21.12.2026 (`tmp/ux-review-5/wischen-navigation.md` WN-01–WN-13,
`blaetter-kopf-logik.md` BL-01, BL-06, BL-11, `tastatur-fenster.md` TF-09, `code.md` F-10). Enrico
hat alle „sollte“ und Nice-to-have freigegeben. **Kritischer Pfad:** nein (nur Darstellung,
Bewegung und Navigation; es wird nichts geschrieben).

## Ziel

Wischen und Zurück fühlen sich auf dem Handy ruhig an: Nach dem Wischen oder Zurück blenden keine
Geisterzeilen über die Liste, Nachbarn gleiten ganz herein, Inhalt unter einem gewischten Schritt
rückt mit, statt überlappt zu werden, und „Zurück“ heißt, wohin es führt. Tabs in Fenstern wischen
wie Tabs auf Seiten, mit dem Nachbarn daneben. Ein zweiter Tipp auf „Kalender“ oder „Übersicht“
gleitet zu heute, statt hart zu schneiden.

## Nicht-Ziele

- Keine neuen Gesten und kein Wischen auf Tablet und Desktop; dort ändert sich nichts.
- Keine neue Navigationsstruktur: Ziele von „Zurück“ bleiben, wie Spec 0034, 0088 und 0114 sie
  festlegen; nur Beschriftung und Bewegung ändern sich.
- WN-14, WN-15 (irrelevant) und WN-16 (Paket 0171) werden hier nicht gebaut.

## Anforderungen

**REQ-001 — Keine Geisterzeilen, wenn eine ganze Liste geht (WN-01, BL-01).** Zeilen blenden nur
aus, wenn sie allein aus ihrer Liste gehen. Geht die ganze Seite (Einkaufen › „Fertig“) oder der
Nachbar neben einem Wisch, verschwinden ihre Zeilen mit ihr, ohne Nachbild. Offline: offline
vollständig.

- AC-001: Angenommen Handy, „Haushalt › Anstehend“ ganz unten · Wenn ich zu „Alle“ und zurück
  wische · Dann liegen nach dem Landen keine blassen Zeilen über der Liste
- AC-002: Angenommen eine Zeile in einer Liste mit Ausblenden · Wenn ihre Seite als Ganzes geht ·
  Dann blendet die Zeile nicht nach Und eine Zeile, die allein geht, blendet weiter aus
- AC-003: Angenommen Einkaufen › „Fertig“ · Wenn die Einkaufsliste wieder steht · Dann blendet
  kein Bild der Einkaufen-Zeilen über sie

**REQ-002 — Woche aus dem unteren Ende einer kurzen Woche wischen (WN-02).** In der Woche gleiten
Raster und „Vorgemerkt“ zusammen; daneben steht die ganze Nachbarwoche mit ihrem „Vorgemerkt“, oben
am Seitenanfang, wie aus einer langen Woche. Offline: offline vollständig.

- AC-004: Angenommen Handy, kurze Woche, nach unten gescrollt bis „Vorgemerkt“ · Wenn ich halb
  nach links ziehe · Dann gleitet „Vorgemerkt“ mit Und die Nachbarwoche steht ab dem Seitenanfang
  ganz da, nicht als Streifen
- AC-005: Angenommen dieselbe Woche · Wenn ich in „Vorgemerkt“ seitlich wische · Dann blättert die
  Woche wie im Raster

**REQ-003 — Zurück aus einer Seite eines anderen Bereichs (WN-03, WN-10).** Die Seite gleitet ab
dem Tipp auf „‹ Übersicht“/„‹ Kalender“ (oder Safari-Zurück) gleichmäßig hinaus; die gleitende
Kopie zeigt ihre Bilder. Offline: offline vollständig.

- AC-006: Angenommen ein Rezept, geöffnet aus dem Kalender · Wenn ich „‹ Kalender“ tippe · Dann
  beginnt die Seite im ersten Bild nach dem Tipp zu gleiten Und der Kalender steht darunter
- AC-007: Angenommen eine Aktivität mit Bild, geöffnet aus dem Kalender · Wenn ich Safari-Zurück
  tippe · Dann zeigt die gleitende Kopie das Bild

**REQ-004 — Seite aus einem anderen Bereich öffnen (WN-04).** Die Seite gleitet direkt über den
Kalender bzw. das Fenster; die Erleben-Liste ist dabei nicht zu sehen. Offline: offline vollständig.

- AC-008: Angenommen Kalender › Eintragsfenster mit Rezept · Wenn ich „Rezept öffnen“ tippe · Dann
  zeigt kein Bild die Tableiste oder den Titel „Erleben“

**REQ-005 — „Zurück“ nach dem Wischen zwischen Rezepten (WN-05).** Nach dem Wischen zum
Nachbarrezept heißt „Zurück“ weiter wie sein Ziel: „‹ Erleben“ (bzw. der Öffner der ersten Seite,
z. B. die Sammlung). Gilt ebenso für Restaurants und Aktivitäten. Offline: offline vollständig.

- AC-009: Angenommen Erleben › „Lasagne“ geöffnet · Wenn ich zum nächsten Rezept wische · Dann
  steht oben „‹ Erleben“ Und ein Tipp führt zur Liste
- AC-010: Angenommen „Mango-Curry“ aus der Sammlung „Grillabend“ geöffnet · Wenn ich zum nächsten
  Rezept wische · Dann steht oben weiter „‹ Grillabend“
- AC-011: Angenommen ein Rezept, ohne Wischen aus einem anderen Rezept geöffnet · Wenn es steht ·
  Dann nennt „Zurück“ weiter das öffnende Rezept (Spec 0088, REQ-008)

**REQ-006 — Tabs wischen bei offener Tastatur auf einer Seite (WN-06).** Beginnt ein Tab-Wisch
auf einer Seite, während ein Feld die Tastatur hat, schließt die Tastatur mit dem Wischbeginn; der
Nachbar-Tab ist durchgehend zu sehen, ohne leere Zwischenphase. Offline: offline vollständig.

- AC-012: Angenommen Erleben, Suchfeld fokussiert · Wenn der Wisch den Finger nimmt · Dann gibt
  das Feld den Fokus ab
- AC-013: Angenommen ein Fenster mit Tabs und Feld · Wenn ich die Tabs wische · Dann bleibt die
  Tastatur (Spec 0055, REQ-002)

**REQ-007 — Tabs in Fenstern mit Nachbarn (WN-07, F-10).** In „Rezept anlegen“ (Websuche · KI-
Rezept), „Mit KI ausfüllen“ und „Hinzufügen“ (Alle · Rezepte · …) steht beim Wischen der
Nachbar-Tab daneben, wie auf Seiten; die Unterstreichung folgt; kein einzelner Textcursor bleibt
in der Fläche stehen. „Hinzufügen“ wischt zwischen seinen Tabs. Offline: offline vollständig.

- AC-014: Angenommen „Rezept anlegen“ auf „Websuche“ · Wenn ich halb nach links ziehe · Dann steht
  rechts daneben „KI-Rezept“
- AC-015: Angenommen „Hinzufügen“ auf „Alle“ · Wenn ich nach links wische · Dann zeigt es
  „Rezepte“ Und daneben stand beim Ziehen die Rezeptliste
- AC-016: Angenommen ein Fenster mit Tabs, ein Feld darin hat den Cursor · Während ich wische ·
  Dann ist der Cursor der Fläche unsichtbar
- AC-017: Angenommen ein Bild des Nachbarn neben dem Wisch · Dann nimmt nichts darin Fokus oder
  Tipp an

**REQ-008 — Kochmodus: Inhalt unter dem Schritt rückt mit (WN-08).** Wischt man zu einem längeren
oder kürzeren Schritt, wächst bzw. schrumpft die Fläche des Schritts mit der Bewegung; Zutaten
darunter rücken mit, nichts überlappt, und nach dem Einrasten springt nichts. Gilt für jede
`SwipeArea` mit Nachbarn. Offline: offline vollständig.

- AC-018: Angenommen Schritt 1 ist 100 pt hoch, Schritt 2 200 pt · Wenn ich halb zu Schritt 2
  ziehe · Dann ist die Fläche 150 pt hoch
- AC-019: Angenommen derselbe Wisch · Wenn Schritt 2 steht · Dann hat die Fläche wieder ihre
  eigene Höhe (keine feste Höhe bleibt)

**REQ-009 — Auswahl: Zurück aus der Seite gleitet (WN-09).** Eine aus dem Auswahl-Fenster
geöffnete Seite gleitet bei „Zurück“ hinaus wie andere Seiten. Offline: offline vollständig.

- AC-020: Angenommen Auswahl › ein Rezept geöffnet · Wenn ich „Zurück“ tippe · Dann gleitet die
  Seite über mindestens 5 Bilder hinaus Und das Auswahl-Fenster steht darunter

**REQ-010 — Nach dem Löschen (WN-11).** Der Bestätigungsdialog verschwindet mit „Löschen“; die
Seite gleitet ohne Doppelbild hinaus. Offline: nur online (Löschen ist ein Schreiben).

- AC-021: Angenommen ein eigenes R5-Rezept · Wenn ich „Löschen“ bestätige · Dann gehen Dialog und
  Seite zusammen hinaus Und kein Bild zeigt das Rezept doppelt

**REQ-011 — Nochmals tippen: zu heute mit Übergang (WN-12).** Der zweite Tipp auf „Kalender“ bzw.
„Übersicht“ abseits von heute bringt heute wie ein Wisch: der Zeitraum gleitet von der Seite herein,
auf der heute liegt; mit „Bewegung reduzieren“ blendet er über. Offline: offline vollständig.

- AC-022: Angenommen Kalender eine Woche weiter · Wenn ich „Kalender“ tippe · Dann gleitet die
  Woche von heute von links herein
- AC-023: Angenommen Übersicht auf Do 24. (heute Mo 21.) · Wenn ich „Übersicht“ tippe · Dann
  gleitet Mo 21. von links herein

**REQ-012 — Tag wischen aus gescrollter Übersicht (WN-13).** Kopf und Tagesleiste stehen nach dem
Einrasten ruhig; sie fallen nicht nachträglich herein. Offline: offline vollständig.

- AC-024: Angenommen Übersicht gescrollt, Werkzeugleiste ausgeblendet · Wenn ich zum Nachbartag
  wische · Dann bewegt sich der Kopf nach dem Einrasten nicht mehr als in der Vorschau

**REQ-013 — Mitteilung › Eintrag: im Fenster weiter, „Fertig“ zurück (BL-06).** Ein Tipp auf eine
Mitteilung mit eigenem Fenster lässt das Eintragsfenster aus den Mitteilungen wachsen (wie
„Wie war’s?“ › Kalender-Symbol); „Fertig“ führt zurück zu den Mitteilungen. Offline: offline
lesend (wie bisher).

- AC-025: Angenommen Mitteilungen offen · Wenn ich „Lasagne“ tippe · Dann steht kein Bild nur die
  Seite ohne Fenster
- AC-026: Angenommen das Eintragsfenster aus einer Mitteilung · Wenn ich „Fertig“ tippe · Dann
  stehen die Mitteilungen wieder da

**REQ-014 — Fenstertausch ohne Tab-Leiste darüber (BL-11).** Beim Tausch „Wie war’s?“ ›
Eintragsfenster liegt die Tab-Leiste in keinem Bild über dem neuen Fenster. Offline: offline
vollständig.

- AC-027: Angenommen „Wie war’s?“ offen, dunkel · Wenn ich das Kalender-Symbol tippe · Dann ist
  die Tab-Leiste in keinem Bild über dem neuen Fenster zu sehen

**REQ-015 — „Serie bearbeiten“ › „Zurück“ mit offener Tastatur (TF-09).** Der Rückweg mit offener
Tastatur sieht aus wie ohne: die Seite darunter steht an ihrem Platz, nicht blass und verschoben.
Offline: offline vollständig.

- AC-028: Angenommen „Serie bearbeiten“, Tastatur offen im Feld „Zusatz“ · Wenn ich „Zurück“
  tippe · Dann steht die Übersicht nach dem Gleiten an ihrem Platz, ohne Sprung danach

## Entscheidungen

1. WN-01/BL-01: Ursache ist das Ausblenden einer Zeile (`RowTransition`, Reanimated `exiting`): Auf
   dem Web hängt Reanimated beim Abbau einer Zeile eine Kopie an ihren nächsten positionierten
   Vorfahren, auch wenn die ganze Liste geht – die Kopie bleibt über der neuen Seite stehen. Seiten
   (`Screen`) und Nachbarbilder (`TabSwipeArea`) sperren das Ausblenden ihrer Zeilen, bevor sie
   abgebaut werden (`RowExitGate`). Von mir entschieden.
2. WN-02: Wie im Jahr (Spec 0115, Entscheidung 3) ist in der Woche auf dem Handy der Wischbereich
   Raster und „Vorgemerkt“; der Nachbar schneidet nur seitlich ab. Ändert Spec 0106,
   Entscheidung 5, für die Woche. Von mir entschieden.
3. WN-05: Ein Wisch, der die Seite ersetzt (`browseSwipe`), erbt den Öffner der ersetzten Seite.
   Von mir entschieden (folgt aus Spec 0034, REQ-008).
4. WN-06: Nur Seiten schließen die Tastatur beim Wischbeginn; Fenster behalten sie und geben den
   Cursor an das Feld des neuen Tabs (Spec 0055). Von mir entschieden.
5. WN-07/F-10: Fenster-Tabs bekommen ein Nachbarbild, wo es den Inhalt ohne eigenen Zustand
   zeichnen kann. Felder im Bild haben keinen Fokus. F-10: Im Kalender wischt das Tagesfenster
   selbst; „Hinzufügen“ liegt als eigenes Fenster darüber, es gibt keinen Konflikt. Von mir
   entschieden.
6. WN-08: `SwipeArea` setzt ihre Höhe während des Wischs zwischen der eigenen und der des Nachbarn,
   im Verhältnis des Wegs. Von mir entschieden.
7. WN-12: Der Tipp nutzt die Ankunft eines Wischs (der neue Zeitraum kommt von der Seite, wo er
   liegt, `arriveFromSide`). Die Ankunft läuft nach Bildern (`glide.ts`) statt nach der Uhr: nach
   der Uhr lief sie weiter, während das Handy den neuen Tag zeichnete, und man sah nur ihr Ende.
   Nebenbefund: Der React Compiler zog das Lesen der Modul-Variable `arriving` hinter ihr Leeren –
   Ankünfte ohne Vorschau glitten nie. Jetzt liest `takeArriving()` sie in einem Schritt. Von mir
   entschieden.
8. WN-03/WN-09/WN-10: Die gleitende Kopie einer Seite beginnt mit der Kurve des Wischens
   (`LEAVE_CURVE`, langsamer Anfang) statt mit einem Sprung von gut einem Fünftel im ersten Bild.
   Ein Stehenbleiben vor dem Gleiten und eine Kopie ohne Bilder zeigten sich im Produktions-Build
   nicht (nur im Entwicklungsserver unter Last). Von mir entschieden.
9. WN-04, WN-11: Im Produktions-Build nicht nachvollziehbar (WN-04: kein Bild mit „Erleben“,
   Öffnen in ~0,1 s; WN-11: Dialog und Seite gehen zusammen, kein Doppelbild). Kein Code geändert;
   AC-021 beschreibt das gesehene, gewollte Verhalten.
10. BL-06: Ein Tipp auf eine Mitteilung mit Fenster übergibt das Fenster (`handOverWindow`, wie
    „Wie war’s?“ › Kalender-Symbol); „Fertig“ im Eintragsfenster übergibt zurück an die
    Mitteilungen. Ändert Spec 0088, AC-016, für Fenster aus Kalender-Mitteilungen (der e2e-Test
    0088 prüft jetzt die Rückkehr). Von mir entschieden.
11. WN-08: Während des Wischs schneidet die Fläche unten ab, was noch nicht passt
    (`overflow-y: clip`), statt es über die Zutaten zu legen; seitlich bleiben die Nachbarn sichtbar.

## Offene Fragen

- OFFEN (WN-13): Nach dem Wisch in der gescrollten Übersicht beginnt der neue Tag oben, Kopf und
  Werkzeugleiste erscheinen wieder (Spec 0092, REQ-004: jeder Tag startet am Anfang). Das ist so
  gewollt; ein Nachfallen darüber hinaus ließ sich nicht zeigen. Nicht geändert.
- OFFEN (BL-11): Im Simulator in 0 von 3 Läufen eine Tab-Leiste über dem neuen Fenster
  (`bl11-before-*`). Nicht geändert, bis es sich zeigen lässt.
- OFFEN (TF-09): Nicht gebaut. In der lokalen Datenbank gibt es keine Serie, und der Rückweg mit
  offener Tastatur gehört zur Tastatur-Schicht der Fenster (Paket 0167). Dort mit prüfen.

## Daten

Nichts gelesen oder geschrieben außer dem bisherigen. Entfällt: Schema, Sync.

## Umsetzung

- [x] 1. `RowExitGate` in `Screen` und im Nachbarbild (AC-001–AC-003)
- [x] 2. Woche: Raster und „Vorgemerkt“ als ein Wischbereich (AC-004, AC-005)
- [x] 3. Zurück aus anderem Bereich und Safari-Zurück (AC-006, AC-007)
- [x] 4. Öffnen aus anderem Bereich ohne Erleben-Blitz (AC-008)
- [x] 5. Öffner bei `browseSwipe` erben (AC-009–AC-011)
- [x] 6. Tastatur beim Seiten-Wisch (AC-012, AC-013)
- [x] 7. Nachbarbilder in Fenster-Tabs, „Hinzufügen“ wischt, Cursor unsichtbar (AC-014–AC-017)
- [x] 8. `SwipeArea` Höhe mit dem Wisch (AC-018, AC-019)
- [x] 9. Auswahl › Zurück (AC-020)
- [x] 10. Löschen (AC-021)
- [x] 11. Nochmals tippen zu heute mit Übergang (AC-022, AC-023)
- [ ] 12. Übersicht gescrollt wischen (AC-024) – OFFEN, siehe Offene Fragen
- [x] 13. Mitteilung › Eintrag (AC-025, AC-026)
- [ ] 14. Fenstertausch ohne Tab-Leiste (AC-027) – OFFEN, nicht nachvollziehbar
- [ ] 15. Serie bearbeiten › Zurück mit Tastatur (AC-028) – OFFEN, Paket 0167
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; iPhone-Simulator hell
      und dunkel, je Ablauf 3 Läufe vorher/nachher; Desktop 1440 × 900 unverändert

## Nachweis

- Tests zuerst rot gezeigt, dann grün: `core` `place.test.ts` (AC-009–AC-011), `ui`
  `check.test.tsx` (AC-002), `tab-swipe-area.test.tsx` (AC-001, AC-012–AC-017, AC-022: vorher
  „arriveFromSide is not a function“), `swipe-area.test.tsx` (AC-018, AC-019), `page-exit.test.tsx`
  (AC-006: erstes Bild vorher 0,2067 des Wegs, jetzt < 0,05), `window-tabs` (AC-014, AC-015).
- `pnpm format:check` und `pnpm check` grün (20/20 Aufgaben); `pnpm build:web` grün.
- iPhone-Simulator, hell und dunkel, je Ablauf 3 Läufe; Bilder in
  `tmp/ux-review-5/fix-0169/`: WN-01 `wn01-after-1..3`, BL-01 `bl01-after-1..3`,
  `bl01-after-dark`, WN-02 `wn02-after-1..3`, WN-03 vorher `wn03-prod-1` (erstes Bild ~76 % hell),
  nachher `wn03-after-1..3` (über 6 Bilder), WN-04 `wn04-prod-1`, WN-05 `wn05-after-12`, WN-06
  `wn06-after-1`, WN-07 `wn07-after-1`, `wn07-line`, WN-08 `wn08-after-5..7`, WN-09
  `wn09-prod-back-1`, WN-10 `wn10-prod-3`, WN-11 `wn11-prod-2`, WN-12 `wn12-after-1..2`,
  `wn12-after-ov1..3`, `wn12-after-dark`, BL-06 vorher `bl06-after-1`, nachher `bl06-after-2`,
  `bl06-after-back-2`, F-10 `f10-after-1..3`.
- Desktop 1440 × 900 (Playwright): `tmp/ux-review-5/fix-0169/desktop/` – Übersicht, Kalender,
  Kochen, Erleben unverändert, keine Seitenfehler.
- e2e `rundgang-uebergaenge-navigation-0088.spec.ts` angepasst (AC-026), lokal nicht gelaufen
  (setzt die geteilte Datenbank zurück).
