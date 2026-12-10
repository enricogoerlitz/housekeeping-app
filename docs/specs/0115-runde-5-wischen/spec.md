---
status: umgesetzt
datum: 2026-12-10
---

# 0115 — Runde 5: Wischen

**Quelle:** UX-Review Runde 4 vom 10.12.2026 (`tmp/ux-review-4/REVIEW.md`), Bereich „Wischen“:
offene Punkte R-01, R-05, R-06, R-15 aus Runde 3 und die neuen Befunde V-10, V-23, V-24, V-25.
Enrico hat alle „sollte“- und „Nice to have“-Befunde freigegeben. **Kritischer Pfad:** nein (nur
Darstellung und Bewegung; es wird nichts geschrieben).

## Ziel

Wischen auf dem Handy fühlt sich ruhig und fertig an: Mit „Bewegung reduzieren“ ist der neue Tag
nach dem Wischen ganz hell. Im Kalender steht beim Wischen der Nachbar genau so da, wie er nach dem
Ankommen steht – keine Köpfe über Einträgen, kein Titel, der hüpft, keine zweite Wochentagszeile,
keine Seite, die nach dem Ankommen springt. Die Heute-Karte der Woche ist beim Öffnen ganz zu
sehen. Wische ich im Haushalt zwischen den Tabs hin und zurück, stehe ich wieder da, wo ich war.

## Nicht-Ziele

- Spec 0106, REQ-004 bleibt: Auf dem Handy blättert Wischen den Zeitraum, die Ansicht wechselt nur
  über die Tabs.
- Kein neues Wischen auf Tablet und Desktop; dort ändert sich nichts.
- Andere Seiten als „Haushalt“ bekommen keinen neuen Scroll-Merker (Erleben hat ihn schon).

## Anforderungen

**REQ-001 — „Bewegung reduzieren“: Der neue Tab wird immer ganz hell (R-01).** Mit „Bewegung
reduzieren“ wird der Inhalt beim Loslassen gedimmt; der neue Tab kommt gedimmt und wird zwei Bilder
später ganz hell – egal, auf welchem Weg er ankommt (auch wenn ein anderer Wischbereich der Seite
gleichzeitig wechselt oder das Zeichnen länger dauert als das Ankommen wartet). Offline: offline
vollständig.

- AC-001: Angenommen „Bewegung reduzieren“ und zwei Wischbereiche, die mit dem Tag wechseln (Übersicht:
  Tagesleiste und Tag) · Wenn ich den Tag weiterwische · Dann steht der neue Tag nach 0,5 s mit voller
  Deckkraft da
- AC-002: Angenommen „Bewegung reduzieren“ · Wenn das Zeichnen des neuen Tabs länger als 1 s dauert ·
  Dann ist er danach trotzdem ganz hell

**REQ-002 — Woche wischen aus der Heute-Lage: Tagesköpfe am Anfang ihres Tages (R-05).** Die
Nachbarwoche neben dem Raster zeigt jeden Tageskopf oben in seinem Tag, nicht klebend unten im
Block; nach dem Ankommen springt nichts. Offline: offline vollständig.

- AC-003: Angenommen Handy, Kalender „Woche“, gescrollt bis heute · Wenn ich halb nach links ziehe ·
  Dann steht in der Nachbarwoche jeder Tageskopf oben in seinem Tagesblock
- AC-004: Angenommen derselbe Zustand · Wenn ich loslasse · Dann steht der Kopf des Montags der neuen
  Woche nach dem Ankommen dort, wo er in der Vorschau stand (höchstens 2 pt Unterschied)

**REQ-003 — Jahr wischen: das ganze Jahr gleitet als ein Stück (R-06).** Im Jahr gleiten die
Monate, „Vorgemerkt“ und „Urlaub & Reisen“ zusammen; daneben steht das ganze Nachbarjahr mit seinen
Reisen, oben am Seitenanfang, wo es nach dem Ankommen steht. Egal, wo ich im Jahr wische, es ist
dasselbe Bild. Offline: offline vollständig.

- AC-005: Angenommen Handy, Kalender „Jahr 2026“ · Wenn ich im Raster halb nach links ziehe · Dann
  gleitet „Urlaub & Reisen 2026“ mit Und daneben steht „Urlaub & Reisen 2027“
- AC-006: Angenommen derselbe Zustand · Wenn ich auf „Urlaub & Reisen“ halb nach links ziehe · Dann
  steht daneben dasselbe Nachbarjahr wie beim Ziehen im Raster (kein ganzer Kalender)
- AC-007: Angenommen derselbe Zustand · Wenn ich halb nach links ziehe · Dann zeigt die Stelle, an
  der „Urlaub & Reisen 2026“ stand, schon einen Monat des Nachbarjahrs Und nach dem Loslassen steht
  dort derselbe Monat

**REQ-004 — Titel über dem Zeitraum hüpft nicht (R-15).** Der Titel „Dezember 2026“ steht an
derselben Stelle, ob darunter „Heute ›“ steht oder nicht. Offline: offline vollständig.

- AC-008: Angenommen Handy, Kalender „Monat Dezember 2026“ (heute) · Wenn ich zum Januar wische ·
  Dann steht der Titel „Januar 2027“ auf derselben Höhe wie vorher „Dezember 2026“ Und darunter
  „Heute ›“

**REQ-005 — Haushalt: Scrollplatz bleibt beim Zurückwischen (V-10).** „Anstehend“ merkt sich seine
Lage wie „Alle“ und die Listen in „Erleben“: zurückgewischt (oder zurückgetippt) steht es wieder
dort, auch schon in der Vorschau daneben. Offline: offline vollständig.

- AC-009: Angenommen Handy, „Haushalt › Anstehend“ ganz nach unten gescrollt · Wenn ich zu „Alle“
  und wieder zurück wische · Dann steht „Anstehend“ wieder ganz unten
- AC-010: Angenommen „Anstehend“ wurde nie gescrollt · Wenn ich hin und zurück wische · Dann steht es
  oben

**REQ-006 — Nachbarwoche zeigt die Avatare (V-23, nicht nachstellbar, Entscheidung 8).** Die Vorschau zeichnet die runden Avatare wie
das Ziel. Offline: offline vollständig.

- AC-011: Angenommen Handy, Kalender „Woche“ · Wenn ich die Nachbarwoche halb hereinziehe · Dann
  stehen bei ihren Aufgaben die Avatare

**REQ-007 — Monat: Wochentagszeile steht fest (V-24).** Die Zeile „Mo Di Mi …“ wischt nicht mit;
der Nachbarmonat bringt keine eigene mit. Offline: offline vollständig.

- AC-012: Angenommen Handy, Kalender „Monat“ · Wenn ich halb nach links ziehe · Dann steht die Zeile
  „Mo … So“ still Und es gibt sie genau einmal

**REQ-008 — Woche: Heute-Karte beim Öffnen ganz sichtbar (V-25).** Öffnet die Woche bei heute (beim
Öffnen und nach „Heute ›“), steht die ganze Heute-Karte unter der Zeile „Abende frei“, mit
demselben Abstand wie der erste Tag der Woche ganz oben. Offline: offline vollständig.

- AC-013: Angenommen Handy, heute ist nicht Montag · Wenn ich „Kalender › Woche“ öffne · Dann beginnt
  der Tagesblock von heute so weit unter der Zeile „Abende frei“ wie der Montag ohne Scrollen
- AC-014: Angenommen heute ist Montag · Wenn ich die Woche öffne · Dann steht die Seite oben

## Entscheidungen

1. R-01: Ursache war der gemeinsame Merker „ankommend“: Ein anderer Wischbereich (auf der Übersicht
   die Tagesleiste) nahm ihn zuerst, oder das Zeichnen dauerte länger als 1 s; der frühe Zweig in
   `arrive` setzte die Dimmung nie zurück. Jetzt hellt jeder Wechsel des gezeigten Tabs zwei Bilder
   später auf, unabhängig vom Merker. Von mir entschieden.
2. R-05: Die klebenden Köpfe (sticky) der Vorschau klebten gegen die Lage der gescrollten Seite,
   während die Vorschau nach unten verschoben steht. Neben dem Raster kleben Köpfe nicht. Von mir
   entschieden (Archiv Runde 3 als Vorlage).
3. R-06: Im Jahr ist das ganze Jahr (Monate, „Vorgemerkt“, „Urlaub & Reisen“) der Wischbereich mit
   dem Nachbarjahr daneben; dieser schneidet nur seitlich ab, damit das längere Nachbarjahr ganz
   steht. Ändert Spec 0106, Entscheidung 5, nur für das Jahr: unter dem Raster ist der Nachbar dort
   jetzt das Jahr statt des ganzen Kalenders – dasselbe Bild an jeder Stelle. Woche und Monat
   bleiben, wie sie sind. Von mir entschieden.
4. R-15: Steht kein „Heute ›“ da, hält eine unsichtbare Zeile ihren Platz. Von mir entschieden.
5. V-10: `Screen` bekommt einen Scroll-Merker (`restoreKey`) für Seiten, die selbst scrollen, wie
   `InfiniteList` ihn hat; „Anstehend“ nutzt ihn. Er gilt, solange die App läuft. Von mir
   entschieden.
6. V-24: Auf dem Handy steht die Wochentagszeile des Monats über dem Wischbereich (klebend wie
   bisher), der Monat darin und sein Nachbar zeichnen sie nicht. Von mir entschieden.
7. V-25: Scrollziel ist der Tagesblock statt des Tageskopfs; er steht dort, wo der erste Tag der
   Woche ohne Scrollen steht. Von mir entschieden.
8. V-23 nicht nachstellbar: Die Vorschau zeichnet die Avatare (Simulator: Nachbarwoche halb
   hereingezogen zeigt „E“ bei „Bad putzen“; e2e AC-011 vorher schon grün). Die Avatare stehen am
   rechten Rand und kommen beim Hereingleiten zuletzt ins Bild; der Titel wechselt schon beim
   Loslassen (Spec 0089), daher wirkte es wie „nach dem Ankommen“. Kein Code geändert, AC-011 bleibt
   als Wächter.

## Daten

Nichts wird gelesen, geschrieben oder gelöscht, was nicht schon gelesen wurde. Der Scroll-Merker
liegt nur im Speicher der laufenden App.

## Umsetzung

- [x] 1. R-01: Aufhellen bei jedem Tabwechsel (AC-001, AC-002)
- [x] 2. R-05: keine klebenden Köpfe neben dem Raster (AC-003, AC-004)
- [x] 3. R-06: Jahr als ein Wischbereich, Nachbar mit Reisen, nur seitlich abgeschnitten (AC-005–AC-007)
- [x] 4. R-15: Platz für „Heute ›“ (AC-008)
- [x] 5. V-10: `restoreKey` für `Screen`, „Anstehend“ (AC-009, AC-010)
- [x] 6. V-23: Avatare in der Vorschau prüfen (AC-011)
- [x] 7. V-24: Wochentagszeile über dem Wischbereich (AC-012)
- [x] 8. V-25: Scrollziel Tagesblock (AC-013, AC-014)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, e2e
      `rundgang-wischen-runde5-0115` gegen den eigenen Server, Simulator vorher/nachher

## Nachweis

Gebaut am 10.12.2026 auf `feat/0115-runde-5-wischen`, geprüft gegen den eigenen Dev-Server (Port
8122, gemeinsame lokale Datenbank, nichts geschrieben) und im iPhone-Simulator (iPhone 18 Pro,
iOS 27.2, Safari). Belege unter `tmp/0115/` (nicht eingecheckt).

- Unit rot zuerst: `tab-swipe-area.test.tsx` AC-001/AC-002 rot (Deckkraft 0,35 statt 1), AC-005
  rot (`overflow-y: clip`); `shell.test.tsx` „Screen restoreKey“ AC-009 rot (2 von 3: `scrollTop`
  0 statt 300 bzw. 240). Danach `tab-swipe-area` 57/57, `shell` 76/76 grün.
- e2e rot zuerst (`rundgang-wischen-runde5-0115`, Handy 390 × 844): AC-003 (Kopf 52 px tief im
  Block), AC-004 (Kopf springt 42 px), AC-005 („Urlaub & Reisen“ stand still), AC-006 (Nachbar
  war der ganze Kalender), AC-007 (Nachbarjahr unter dem Raster abgeschnitten), AC-008 (Titel
  8 px versetzt), AC-009 (152 px statt ganz unten), AC-012 (zwei Wochentagszeilen), AC-013
  (18 px weniger Luft als der Montag) rot; AC-011 (V-23) schon grün. Danach 10/10 grün.
- Verwandte e2e einzeln grün: `rundgang-kalender-wischen-0034` 7, `rundgang-uebergaenge-wischen-0089`
  19, `rundgang-wischen-0034` 4, `rundgang-wischen-schnell-0034` 2, `rundgang-tagesleiste-wischen-0034`
  2, `rundgang-uebersicht-wischen-oben-0034` 2, `rundgang-erleben-wischen-0087` 4. Nicht gelaufen:
  `rundgang-kalender-0021` und `rundgang-haushalt` (schreiben bzw. setzen die Datenbank zurück).
- Simulator vorher/nachher (Videos, Einzelbilder): R-01 Übersicht mit „Bewegung reduzieren“ blieb
  dauerhaft grau, jetzt nach 1,5 s hell, Kalender-Woche ebenso; R-05 Tagesköpfe unten im Block und
  Sprung, jetzt oben und ruhig; R-06 nur das Raster glitt, jetzt das ganze Jahr samt Reisen, ohne
  Sprung; R-15 Titel bleibt auf seiner Höhe; V-24 eine Wochentagszeile, sie steht still; V-25
  Heute-Karte ganz mit Luft (hell und dunkel); V-10 „Anstehend“ kommt unten zurück, auch in der
  Vorschau. Hell und dunkel geprüft, Bewegung reduzieren und Erscheinungsbild zurückgesetzt.
- AC-014 (Montag): unveränderter Weg (Ziel = erster Tag → Seitenanfang), am 10.12. (Donnerstag)
  nicht im Lauf prüfbar.
- `pnpm format:check && pnpm check && pnpm build:web` grün (Web-Build mit `.env` über `scripts/with-env.mjs`).
