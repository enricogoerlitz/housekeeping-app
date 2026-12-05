---
status: freigegeben
datum: 2026-12-05
---

# 0092 — Übergänge: Kopf, Scrollen, Laden

**Quelle:** UX-Review „Übergänge auf dem iPhone“ vom 05.12.2026 (`tmp/ux-review/REVIEW.md`), Befunde
U-08, U-18, U-19, U-20, U-25, U-38, U-39; Enrico hat die Behebung freigegeben: „ein richtig schönes
und angenehmes Verhalten“. **Kritischer Pfad:** nein (Darstellung; der Startbildschirm liest nur den
Zustand des Abgleichs, Anmeldung und Abgleich selbst ändern sich nicht).

## Ziel

Auf dem iPhone fühlt sich der Seitenkopf an wie bei einer eingebauten App: Man kann die Seite auch
am großen Titel und an der Werkzeugleiste anfassen und scrollen, beim Überziehen oben gehen Titel und
Inhalt gemeinsam mit, die Tagesleiste bleibt nie halb stehen, ein Tagwechsel per Tipp springt nicht,
und auf der Rezeptseite blenden Herz und ✨ so weich wie der Titel. Nach dem Anmelden blitzt kein
falsches „Du gehörst noch zu keinem Haushalt“ mehr auf. Was schon gut ist (Spec 0086: Datum
verschwimmt, 1:1-Scrollen, Werkzeugleiste kommt beim Hochscrollen sofort), bleibt.

## Nicht-Ziele

- Tablet und Desktop: dort liegt der Kopf nicht über dem Inhalt; nichts ändert sich.
- Das Wischen zwischen Tagen und Ansichten (`TabSwipeArea`, Spec 0034/0087/0089) und das späte
  Melden nach dem Wischen (U-04) gehören nicht hierher.
- Kein Einrasten des großen Titels (U-56) und kein Sonderfall für das Gummiband unten (U-55).
- Keine Haarlinie unter der Kopfleiste und keine stehenbleibenden Kategorieköpfe in der
  Einkaufsliste (Entscheidung 5).

## Anforderungen

### Laden

**REQ-001 — Startbild bis die Haushalte bekannt sind.** Nach dem Anmelden bleibt das Startbild
stehen, bis der erste Abgleich dieses Starts fertig ist; erst dann zeigt die App die Übersicht oder,
wenn es wirklich keinen Haushalt gibt, „Du gehörst noch zu keinem Haushalt“. Quelle: U-08. Offline:
offline vollständig (ohne Netz und ohne Cache endet der erste Abgleich sofort, dann wie bisher).

- AC-001: Angenommen ich bin abgemeldet · Wenn ich „Als Test-Enrico anmelden“ tippe · Dann steht in
  keinem Bild bis zur Übersicht „Du gehörst noch zu keinem Haushalt“
- AC-002: Angenommen der erste Abgleich hat die Mitgliedschaften geholt, lädt die Haushalte aber
  noch · Wenn der Zustand des Abgleichs gemeldet wird · Dann meldet er „lädt noch“ und nicht „bereit“
- AC-003: Angenommen ein Konto ohne Haushalt · Wenn der erste Abgleich fertig ist · Dann meldet der
  Abgleich „fertig geladen“ ohne Haushalt Und ein späterer Abgleich im Hintergrund holt das Startbild
  nicht zurück

### Scrollen am Kopf

**REQ-002 — Der Kopf gehört zum Inhalt.** Am Handy scrollt ein senkrechtes Ziehen auf dem großen
Titel, den Ansichts-Tabs und der Werkzeugleiste (z. B. „Heute ‹ ›“ und Tagesleiste) die Seite 1:1
mit dem Finger, und nach dem Loslassen läuft sie mit Schwung aus wie der Inhalt; nur die feste
Kopfleiste steht still. Ein Tipp auf einen Knopf dort wirkt wie bisher, ein Ziehen löst ihn nicht
aus; seitliches Wischen (Tagesleiste, Filterchips) bleibt seitlich. Das Mausrad über dem Kopf
scrollt die Seite ebenso. Quelle: U-18. Offline: offline vollständig.

- AC-004: Angenommen die Übersicht am Handy oben · Wenn ich auf dem großen Datum 120 pt nach oben
  ziehe · Dann ist die Seite um 120 pt (±2) gescrollt Und das Datum ist mitgewandert
- AC-005: Angenommen die Übersicht am Handy oben · Wenn ich auf der Tagesleiste senkrecht nach oben
  ziehe und schnell loslasse · Dann scrollt die Seite nach dem Loslassen weiter Und der Tag bleibt
  derselbe
- AC-006: Angenommen die Übersicht am Handy · Wenn ich auf „›“ senkrecht ziehe und loslasse · Dann
  wechselt der Zeitraum nicht
- AC-007: Angenommen die Übersicht am Handy oben · Wenn ich das Mausrad über dem großen Datum drehe
  · Dann scrollt die Seite

**REQ-003 — Gummiband oben ohne Lücke.** Zieht man oben über den Anfang hinaus, gehen großer Titel,
Ansichts-Tabs und Werkzeugleiste mit dem Inhalt nach unten und federn mit ihm zurück; zwischen Kopf
und Inhalt öffnet sich keine Lücke. Die feste Kopfleiste bleibt stehen. Quelle: U-19. Offline:
offline vollständig.

- AC-008: Angenommen eine Seite am Handy oben · Wenn der Scrollwert beim Überziehen −40 ist · Dann
  stehen großer Teil und Werkzeugleiste 40 pt tiefer als in Ruhe Und der kleine Titel bleibt aus

### Tagesleiste

**REQ-004 — Tagwechsel per Tipp springt nicht.** Wechselt der Tag in der Übersicht per Tipp in der
Tagesleiste, „‹ ›“ oder „Heute“, während die Seite gescrollt ist, beginnt der neue Tag oben wie nach
einem Wischen: Der Inhalt steht ab dem ersten Bild oben, großer Titel und Werkzeugleiste gleiten an
ihren Platz (Spec 0086, AC-012). Oben ändert ein Tipp nur den Tag. Quelle: U-20. Offline: offline
vollständig.

- AC-009: Angenommen die Übersicht ist 300 pt gescrollt und die Tagesleiste wieder sichtbar · Wenn
  ich auf morgen tippe · Dann zeigt die Seite morgen von oben (Scrollwert 0) Und die Tagesleiste
  steht ganz unter dem Datum
- AC-010: Angenommen die Übersicht steht oben · Wenn ich auf morgen tippe · Dann bewegt sich nichts
  außer dem Datum und dem Inhalt des Tages

**REQ-005 — Werkzeugleiste rastet ein.** Kommt das Scrollen zur Ruhe, während die Werkzeugleiste
nur zum Teil unter der Kopfleiste hervorschaut, gleitet sie in der Richtung des letzten Scrollens zu
Ende (rund 200 ms): nach oben gescrollt ganz heraus, nach unten gescrollt ganz darunter. Nahe dem
Seitenanfang, wo sie weg ihren leeren Platz zeigen würde, kommt sie immer ganz heraus. Mit „Bewegung
reduzieren“ steht sie ohne Gleiten an ihrem Platz. Quelle: U-25. Offline: offline vollständig.

- AC-011: Angenommen ich habe weit unten ein Stück zurück nach oben gescrollt und die Tagesleiste
  schaut zum Teil hervor · Wenn 150 ms kein Scrollen mehr kam · Dann steht sie ganz da
- AC-012: Angenommen ich habe danach ein Stück nach unten gescrollt und sie ist zum Teil unter der
  Kopfleiste · Wenn das Scrollen ruht · Dann ist sie ganz darunter
- AC-013: Angenommen die Seite steht oben oder die Leiste ganz da oder ganz weg · Wenn das Scrollen
  ruht · Dann bewegt sich nichts

### Rezeptseite

**REQ-006 — Herz und ✨ blenden mit dem Titel.** Auf der Rezeptseite am Handy verschwimmen Herz und
✨ in derselben Bewegung hinaus, in der der kleine Titel hereinkommt, und zurück; solange sie
ausgeblendet sind, nehmen sie keinen Tipp an und sind für Vorleser verborgen. Quelle: U-38.
Offline: offline vollständig.

- AC-014: Angenommen ein Rezept am Handy oben · Wenn ich scrolle, bis der Name in der Leiste steht ·
  Dann sind Herz und ✨ noch im DOM, unsichtbar (Deckkraft 0) und nicht antippbar
- AC-015: Angenommen der Name steht in der Leiste · Wenn ich zurück nach oben scrolle · Dann sind Herz
  und ✨ wieder sichtbar und antippbar

### Abschnittsköpfe

**REQ-007 — Tage bleiben im Kalender sichtbar oben.** Im Kalender am Handy bleibt beim Scrollen der
Kopf des Tages („SA 5. DEZ Heute“) direkt unter Tabs und Wochenzeile stehen, bis der nächste Tag ihn
hinausschiebt; im Monat ebenso die Zeile der Wochentage. Heute klebt er unsichtbar darunter. Quelle:
U-39, stellt Spec 0030, AC-002/AC-003 am Handy wieder her. Offline: offline vollständig.

- AC-016: Angenommen der Kalender am Handy in der Woche · Wenn ich 200 pt scrolle · Dann steht der
  Kopf des ersten Tages ganz sichtbar unter der Wochenzeile

### Runde 2 (Review 2 vom 05.12.2026, `tmp/ux-review-2/REVIEW.md`)

**REQ-008 — Nahe dem Anfang rastet die Seite, nicht die Leiste.** Ruht das Scrollen nach unten,
während die Werkzeugleiste zum Teil unter der Kopfleiste steht und die Seite noch nicht so weit
gescrollt ist, dass die Leiste ganz weg sein kann, scrollt die Seite weich weiter, bis die Leiste ganz
darunter ist; die Leiste fährt nie gegen die Scrollrichtung heraus und verdeckt keinen Inhalt.
Reicht die Seite nicht so weit, bleibt alles stehen. Quelle: N-06, Rest von U-25. Offline: offline
vollständig.

- AC-017: Angenommen die Übersicht am Handy oben · Wenn ich 100 pt nach unten scrolle und loslasse ·
  Dann scrollt die Seite weiter, bis die Tagesleiste ganz unter der Kopfleiste ist Und sie kommt
  nicht zurück
- AC-018: Angenommen eine Seite, die nicht so weit scrollen kann · Wenn das Scrollen ruht · Dann
  bewegt sich nichts

**REQ-009 — Tipp auf einen Tag: der Kopf gleitet sichtbar.** Beim Tagwechsel per Tipp bei gescrollter
Seite (REQ-004) beginnt das Gleiten von großem Titel und Werkzeugleiste mit dem Bild, das den neuen
Tag zeigt, und läuft wie beim Wischen über rund 300 ms, statt im ersten Bild den größten Teil des
Wegs zu springen. Quelle: N-14, Rest von U-20. Offline: offline vollständig.

- AC-019: Angenommen die Übersicht ist gescrollt, die Tagesleiste sichtbar · Wenn ich auf einen
  anderen Tag tippe · Dann steht der Inhalt sofort oben Und Titel und Tagesleiste beginnen erst im
  nächsten Bild zu gleiten

**REQ-010 — Kein gedrückter Tag beim Ziehen.** Beginnt ein Ziehen auf einem Tag der Tagesleiste (oder
einem anderen Knopf in Tabs und Werkzeugleiste) die Seite zu scrollen, verschwindet die
Gedrückt-Anzeige wie in iOS; beim Loslassen passiert nichts. Quelle: N-21. Offline: offline
vollständig.

- AC-020: Angenommen ich lege den Finger auf „Mo 7“, bis er gedrückt wirkt · Wenn ich senkrecht
  ziehe · Dann ist der Tag nicht mehr gedrückt, die Seite scrollt Und beim Loslassen wechselt der Tag
  nicht

**REQ-011 — Gummiband auch an Tagesleiste und Tabs.** Zieht man oben auf Tagesleiste, Tabs oder
Suchzeile nach unten, geben Inhalt, großer Titel und Werkzeugleiste gemeinsam nach, immer weniger,
je weiter man zieht (Gummiband von iOS), und federn beim Loslassen ohne Überschwingen zurück; zieht
man zurück nach oben, löst sich erst der Zug, dann scrollt die Seite. Quelle: N-22 (ersetzt den
Satz „ohne Gummiband“ in Entscheidung 1). Offline: offline vollständig.

- AC-021: Angenommen die Übersicht am Handy oben · Wenn ich auf der Tagesleiste 160 pt nach unten
  ziehe · Dann stehen Datum und Inhalt gleich weit (mehr als 30 pt) tiefer, die Seite bleibt bei 0
  Und nach dem Loslassen stehen sie wieder an ihrem Platz
- AC-022: Angenommen ich habe oben nach unten gezogen · Wenn ich weiter nach oben ziehe · Dann löst
  sich erst der Zug Und dann scrollt die Seite

## Entscheidungen

1. Ziehen am Kopf (REQ-002) läuft über die Seite selbst: Der große Titel nimmt keine Berührung an
   (darunter liegt der Scrollbereich), Tabs und Werkzeugleiste reichen ein senkrechtes Ziehen an den
   Scrollbereich weiter und laufen mit dem iOS-Abklingen (0,998 je ms) aus. Weitergereicht wird nur,
   solange der Browser das Ziehen nicht selbst scrollt (abbrechbares `touchmove`), so scrollt nichts
   doppelt. Oben am Anfang gibt die Seite seit Runde 2 nach wie ein Gummiband (REQ-011).
2. Ein Tagwechsel per Tipp beginnt oben wie das Wischen (REQ-004) statt an der Stelle zu bleiben: Der
   neue Tag ist meist kürzer, der Browser hätte die Stelle ohnehin verschoben (die Ursache von U-20),
   und Wischen und Tippen verhalten sich so gleich. `Screen` erhält dafür `topKey`.
3. Einrasten (REQ-005) nach 150 ms ohne Scroll-Ereignis; `scrollend` gibt es in Safari nicht
   verlässlich. Die Richtung des letzten Scrollens entscheidet, nicht die nähere Lage (wie die
   Leisten von Safari): mit „was näher ist“ brachten 60 pt Hochscrollen die Leiste zu 40 % heraus,
   und dann fuhr sie wieder weg – sie kämpfte gegen den Finger. Reduziert springt die Leiste
   (`withTiming` folgt der Systemeinstellung).
4. Startbild (REQ-001): Der Abgleich meldet `loading`, bis der erste Abgleich dieses Starts fertig ist.
   Das Merkmal lebt in der Engine (je Konto neu), nicht im Startbildschirm: so kommt es nach einem
   Kontowechsel wieder, und spätere Abgleiche im Hintergrund holen das Startbild nie zurück.
5. U-39 nur im Kalender: Seine Tagesköpfe sollten schon kleben (Spec 0030) und taten es auch, aber
   unter den Tabs, die seit Spec 0086 über dem Scrollbereich liegen. Die Einkaufsliste bekommt keine
   klebenden Kategorieköpfe: Jede Zeile nennt ihren Artikel, die Liste ist kurz und die Kategorie
   dient nur der Ordnung; ein stehender Kopf kostete eine Zeile Platz über Tastatur und Eingabeleiste.
   Keine Haarlinie unter der Kopfleiste: Spec 0076, REQ-006 hat sie bewusst entfernt.
6. Ändert Spec 0086 nicht in ihren AC; ergänzt REQ-002 (Gummiband, Einrasten) und REQ-005 (Herz und
   ✨ blenden wie der Titel). Spec 0086, Entscheidung 8 bleibt: die Werkzeugleiste kann bei schnellem
   Scrollen ein Bild hinter dem Inhalt liegen.
7. Runde 2, REQ-008: statt der Leiste rastet nahe dem Anfang die Scrollposition (weiches Scrollen
   bis die Leiste weg ist), wie große Titel in iOS bündig einrasten; nach oben bleibt es beim
   Herausfahren der Leiste, das folgt dem Finger. Ersetzt in REQ-005 „nahe dem Seitenanfang immer
   ganz heraus“.
8. Runde 2, REQ-009: das Gleiten startet ein Bild nach dem Wechsel (`requestAnimationFrame`): im
   selben Takt wie das Rendern des neuen Tags gestartet, war der CSS-Übergang beim ersten sichtbaren
   Bild schon zu 80 % durch. Das Wischen (Spec 0089) bleibt unberührt.
9. Runde 2, REQ-010: die Gedrückt-Anzeige endet über ein `touchcancel` an das berührte Element, das
   die Responder von React Native Web wie einen echten Abbruch behandeln (ohne den Finger in
   `touches`, sonst meldet ihr Verlauf einen Fehler). Keine verzögerte Anzeige für alle Knöpfe.
10. Runde 2, REQ-011: Zug und Rückfedern hängen an einem gemeinsamen Wert für Inhalt, großen Teil und
    Werkzeugleiste; zurück federt eine Feder ohne Überschwingen (400 ms, Dämpfung 1).

## Daten

Keine Schemaänderung. `SyncState` erhält das Feld `loading` (nur im Speicher).

## Umsetzung

- [x] 1. Engine meldet `loading`, Startbild wartet darauf (AC-001–AC-003)
- [x] 2. Reine Logik: Gummiband, Einrasten, Weiterreichen mit Schwung (`header-motion`, `header-drag`)
      mit Unit-Tests (AC-004, AC-005, AC-008, AC-011–AC-013)
- [x] 3. `Screen`: großer Titel ohne Berührung, Weiterreichen an Tabs und Werkzeugleiste,
      Gummiband, Einrasten, `topKey`; Übersicht übergibt den Tag (AC-004–AC-013)
- [x] 4. `TitleBar`: Herz und ✨ blenden statt aus- und einzuhängen (AC-014, AC-015)
- [x] 5. Kalender: Tages- und Wochentagsköpfe kleben unter Tabs und Wochenzeile (AC-016)
- [x] 6. e2e `rundgang-uebergaenge-kopf-0092`; betroffene e2e-Dateien einzeln grün
- [x] 7. iPhone-Simulator hell, dunkel, „Bewegung reduzieren“: Aufnahmen vorher/nachher unter
      `tmp/0092/`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün
- [x] R2-1. `toolbarSnap` rastet nahe dem Anfang die Seite (AC-017, AC-018)
- [x] R2-2. Tipp auf Tag: Gleiten ein Bild später (AC-019)
- [x] R2-3. `touchcancel` beim Erkennen des senkrechten Ziehens (AC-020)
- [x] R2-4. Gummiband an Tabs und Werkzeugleiste (`rubberBand`, `HeaderPull`) (AC-021, AC-022)
- [x] R2-5. e2e 0092 um AC-017, AC-021 ergänzt; 0086, 0087, 0089, 0092 einzeln grün; Simulator
      vorher/nachher unter `tmp/0092/r2/`

## Nachweis

- Unit rot gezeigt, dann grün: `backend.test.ts` (AC-002/AC-003: `loading` fehlte),
  `header-motion.test.ts` (Gummiband, `toolbarSnap`), `header-drag.test.ts` (Modul fehlte),
  `header-scroll.test.tsx` (Modul fehlte), `shell.test.tsx` (großer Teil nahm Berührung an, kein
  Einrasten, kein `topKey`, kein `useStickyTop`, Herz wurde ausgehängt), `sticky.test.ts`.
- e2e `rundgang-uebergaenge-kopf-0092` gegen den Stand von `develop` 9/9 rot (u. a. „keinem
  Haushalt“ beim Anmelden gesehen, Ziehen am Datum scrollte 0), mit Umsetzung 9/9 grün. Einzeln grün
  (`E2E_SKIP_RESET=1`, eigener Port 8106, weil 8790 geteilt war): `rundgang-uebersicht-kopf-0086`,
  `-erleben-wischen-0087`, `-uebersicht-wischen-oben-0034`, `-tagesleiste-wischen-0034`,
  `-wischen-0034`, `-wischen-schnell-0034`, `-kalender-wischen-0034`.
- `pnpm format && pnpm check` grün; `node scripts/with-env.mjs pnpm build:web` grün.
- iPhone-Simulator (iPhone 17e, Safari), Aufnahmen unter `tmp/0092/` (lokal): Anmelden vorher mit
  „Willkommen – Du gehörst noch zu keinem Haushalt“ (~0,6 s), nachher Startbild → Übersicht
  (`before-u08-login.mp4`, `after-u08-login.mp4`); Ziehen am großen Datum vorher ohne Wirkung,
  nachher scrollt die Seite, auch in den Einstellungen (`before-title.mp4`, `after-title.mp4`,
  `after-settings-title.mp4`); Wurf von der Tagesleiste läuft aus (`after-strip.mp4`); Überziehen
  oben: Datum, Tagesleiste und Inhalt gehen gemeinsam (`after-rubber.mp4`, dunkel `after-dark.mp4`);
  Tipp auf Mo bei gescrollter Seite: Inhalt oben, Kopf gleitet (`after-u20-tap.mp4`, reduziert ohne
  Gleiten und ohne Unschärfe `after-reduced-u20.mp4`); Herz und ✨ verschwimmen mit dem Titel
  (`after-u38c.mp4`); Kalender: „SA 5. DEZ Heute“ bleibt unter der Wochenzeile (`a13-14.png`).

Runde 2:

- Unit rot gezeigt, dann grün: `header-motion.test.ts` (AC-017, AC-018), `header-drag.test.ts`
  (`rubberBand` fehlte), `header-scroll.test.tsx` (AC-020–AC-022; dazu ein Test mit einem echten
  `Pressable`, der mit `touches` des Fingers im Abbruch rot war: „Cannot find single active touch.“),
  `shell.test.tsx` (AC-017, AC-019, AC-021).
- e2e: die neuen Fälle AC-017 und AC-021 gegen den Stand von `develop` rot (Seite blieb bei 100,
  Datum bewegte sich nicht), mit Umsetzung grün; einzeln grün (eigener Port 8106, `E2E_SKIP_RESET`):
  `rundgang-uebergaenge-kopf-0092` 11/11, `-uebersicht-kopf-0086` 5/5, `-erleben-wischen-0087` 4/4,
  `-uebergaenge-wischen-0089` 13/13.
- iPhone-Simulator, vorher/nachher unter `tmp/0092/r2/` (lokal): N-06 (`cmp-n06-end.png`: vorher
  Tagesleiste über „Kichererbsen…“, nachher Seite bündig weiter), N-14 (`after-n14b.mp4`: Gleiten
  über ~8 Bilder statt Sprung), N-21 (`cmp-n21-crop.png`: „7“ nicht mehr abgeblendet), N-22
  (`cmp-n22.png`: vorher starr, nachher geben Datum, Leiste und Inhalt nach und federn zurück).
