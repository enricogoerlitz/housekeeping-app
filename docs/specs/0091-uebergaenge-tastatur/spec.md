---
status: freigegeben
datum: 2026-12-05
---

# 0091 — Übergänge: Tastatur und Eingabe

**Quelle:** UX-Review „Übergänge auf dem iPhone“ vom 05.12.2026 (`tmp/ux-review/REVIEW.md`),
Befunde U-05, U-09, U-17, U-23, U-24, U-27, U-28, U-29, U-41, U-42, U-45; Enrico 05.12.: „ein
richtig schönes und angenehmes Verhalten“, ausdrücklich auch „öffnen von Tastatur, wenn man wohin
klickt“. **Kritischer Pfad:** nein.

## Ziel

Tippt man auf dem iPhone in ein Feld, kommen Tastatur, Blatt und Feld in einer ruhigen Bewegung:
nichts wird vorher leer, nichts schießt über das Ziel hinaus und fällt zurück, das Feld steht mit
seiner Beschriftung sichtbar über der Tastatur. Geht die Tastatur weg, ist der Inhalt dahinter
schon da. Kleine Eingabe-Details stimmen: Großbuchstabe am Anfang eines Namens, Lupe bleibt gleich
groß, ˄/˅ erreichen das Nachbarfeld, das Agent-Feld schrumpft wieder.

## Nicht-Ziele

- Öffnen, Schließen und Wegwischen von Blättern (U-06, U-07, U-30) gehören zu Spec 0090; diese
  Spec ändert am Blatt nur, wann es auf der Tastatur steht.
- Kopfleiste, Scrollen und kleine Titelleiste (U-18, U-19, U-25, U-56) gehören zu Spec 0092; U-17
  wird hier nur von der Seite des Aufdeckens gelöst.
- Kein Autofokus wird entfernt oder neu eingeführt (U-53 bleibt, wie es ist), Schlagworte bleiben
  bei ihrer Großschreibung (U-54 irrelevant).
- Desktop und Android bleiben unverändert; Android-Chrome kennt die Safari-Verschiebung nicht.

## Anforderungen

### Tastatur kommt

**REQ-001 — Safari schiebt beim Antippen nichts.** Ein angetipptes Feld lässt Safari die Seite
nicht zum Feld schieben (kein Hochschießen, Zurückfallen und Nachrucken); die App deckt das Feld
selbst auf. Quelle: U-05, U-28 (Feld blieb einmal unten). Offline: offline vollständig.

- AC-001: Angenommen iPhone · Wenn ein Textfeld den Fokus bekommt · Dann steht es in diesem Moment für Safari weit oberhalb des Bildschirms Und ein Bild später wieder an seinem Platz
- AC-002: Angenommen Desktop oder Android · Wenn ein Textfeld den Fokus bekommt · Dann bleibt es an seinem Platz

**REQ-002 — Vor der Tastatur verschwindet nichts.** Bis WebKit die Tastatur meldet, bleiben
Seite und Tab-Leiste, wie sie sind; erst mit der Meldung werden die Seite kürzer und die Tab-Leiste
weggenommen. Ein angetipptes Feld in einem Blatt lässt das Blatt schon mit dem Tipp auf die
Tastatur gleiten (die Tastatur startet mit dem Tipp, gemeldet wird sie erst halb oben), der
Inhalt in derselben Bewegung. Quelle: U-09, U-05. Offline: offline vollständig.

- AC-003: Angenommen iPhone, keine Tastatur · Wenn ich ein Feld einer Seite antippe und die Tastatur noch nicht gemeldet ist · Dann ist `--app-height` nicht gesetzt
- AC-004: Angenommen ein Tipp öffnet die Tastatur für ein Blatt (`openKeyboardNow`) · Wenn die Tastatur noch nicht gemeldet ist · Dann ist `--app-height` nicht gesetzt Und die Tab-Leiste steht noch
- AC-005: Angenommen iPhone, ein Blatt · Wenn ich eins seiner Felder antippe · Dann gilt die Tastatur als erwartet (das Blatt gleitet hoch) Und `--app-height` ist nicht gesetzt
- AC-006: Angenommen die Tastatur wird gemeldet · Wenn sie kommt · Dann gilt ihre Höhe sofort (`--app-height`)
- AC-007: Angenommen ein Feld in einem Blatt, das noch unten steht · Wenn die Tastatur gemeldet wird · Dann scrollt der Blattinhalt im selben Schritt so, wie das Feld auf der Tastatur stehen wird, nicht erst nach dem Gleiten

**REQ-003 — Eingabeleiste und Cursor gehen mit.** Gleitet eine angedockte Eingabeleiste (Agent,
„Was fehlt?“) mit der Tastatur, ist der Cursor währenddessen unsichtbar und steht danach im Feld.
Quelle: U-28. Offline: offline vollständig.

- AC-008: Angenommen eine Eingabeleiste mit Cursor · Wenn sie mit der Tastatur gleitet · Dann ist der Cursor dabei durchsichtig Und danach wieder sichtbar

**REQ-004 — Blätter mit Autofokus kommen mit der Tastatur.** Ein im Tipp geöffnetes Blatt mit
Autofokus gleitet los, sobald die Tastatur gemeldet ist. Quelle: U-27 (unsicher). Offline: offline
vollständig.

- AC-009: Angenommen „Neu“ › Rezept · Wenn die Tastatur gemeldet ist · Dann beginnt das Blatt im selben Schritt hereinzugleiten (unverändert, Spec 0044 AC-024)

### Feld sichtbar

**REQ-005 — Feld mit Beschriftung unter dem Kopf.** Das Aufdecken rechnet, was oben über dem
Scrollbereich liegt (Kopfleiste), als verdeckt und lässt die Beschriftung des Felds sichtbar.
Quelle: U-17. Offline: offline vollständig.

- AC-010: Angenommen ein Kopf verdeckt die oberen 90 pt des Scrollbereichs · Wenn ein Feld aufgedeckt wird · Dann steht seine Beschriftung mindestens 16 pt unter dem Kopf
- AC-011: Angenommen das nächste Feld soll hereinschauen · Wenn dafür das Feld unter den Kopf müsste · Dann bleibt das Feld unter dem Kopf

**REQ-006 — ˄/˅ erreichen die Nachbarn.** Wo es in den sichtbaren Teil passt, schaut beim
Aufdecken auch das vorige Feld herein, damit iOS ˄ anbietet. Quelle: U-42. Offline: offline
vollständig.

- AC-012: Angenommen „Portionen“ unter „Beschreibung“ · Wenn „Portionen“ aufgedeckt wird · Dann zeigt „Beschreibung“ mindestens ihre unteren 44 pt
- AC-013: Angenommen das vorige Feld passt nicht mit hinein · Wenn das Feld aufgedeckt wird · Dann gilt das Feld selbst vor dem vorigen

### Tastatur geht

**REQ-007 — Inhalt ist da, wenn die Tastatur sinkt.** Beim Schließen der Tastatur wird die Seite
sofort wieder voll hoch und gezeichnet, bevor die App neu rendert. Quelle: U-29. Offline: offline
vollständig.

- AC-014: Angenommen iPhone, Tastatur offen · Wenn der Cursor das letzte Feld verlässt · Dann ist `--app-height` sofort entfernt Und die App erfährt es erst ein Bild später

**REQ-008 — Ziehen der Ergebnisse senkt die Tastatur.** In „Hinzufügen“ im Kalender schließt
Ziehen der Trefferliste die Tastatur wie in Erleben und Artikel. Quelle: U-41. Offline: offline
vollständig.

- AC-015: Angenommen „Hinzufügen“ mit Cursor in „Was steht an?“ · Wenn ich die Trefferliste 40 px ziehe · Dann hat kein Feld mehr den Cursor
- AC-016: Angenommen dieselbe Lage · Wenn ich nur antippe · Dann bleibt der Cursor im Feld

### Eingabe-Details

**REQ-009 — Großbuchstabe am Anfang.** Die Tastatur, die ein Tipp für ein neues Blatt öffnet,
startet mit Großbuchstaben, wie Titel und Namen es brauchen. Quelle: U-23. Offline: offline
vollständig.

- AC-017: Angenommen iPhone · Wenn ein Tipp die Tastatur für ein Blatt öffnet · Dann schreibt das versteckte Feld mit `autocapitalize="sentences"`
- AC-018: Angenommen das Feld „Google Maps Link“ · Wenn es die Tastatur hat · Dann ist `autocapitalize="none"` (unverändert)

**REQ-010 — Lupe bleibt gleich groß.** Ein Feld mit Symbol links behält Symbol und Textanfang,
wenn rechts das × erscheint. Quelle: U-24. Offline: offline vollständig.

- AC-019: Angenommen Erleben, Handy 390 px · Wenn ich „La“ in „Rezepte suchen …“ tippe · Dann ist die Lupe so breit wie vorher Und der Text beginnt, wo der Platzhalter begann

**REQ-011 — Agent-Feld schrumpft mit.** Das wachsende Eingabefeld wird beim Löschen wieder
kleiner, nicht erst ganz leer. Quelle: U-45. Offline: offline vollständig.

- AC-020: Angenommen zwei Zeilen im Agent-Feld · Wenn ich bis auf eine Zeile lösche · Dann ist das Feld wieder eine Zeile hoch

### Runde 2 (zweites Review, 05.12.)

Quelle: `tmp/ux-review-2/REVIEW.md`; Enrico 05.12.: „Leg los!“.

**REQ-012 — Angetipptes Feld bleibt sichtbar.** Ein Feld der Seite, das die Tastatur verdecken
würde, steht schon mit dem Tipp über der kommenden Tastatur (erwartete Höhe) und gleitet dorthin;
eine angedockte Eingabeleiste steigt mit dem Tipp. Seitenhöhe und Tab-Leiste ändern sich weiter erst
mit der Meldung (REQ-002). Quelle: N-12, Rest U-28. Offline: offline vollständig.

- AC-021: Angenommen iPhone, „Titel“ im Rezept-Editor unten über der Tab-Leiste · Wenn ich es antippe · Dann steht es noch im selben Schritt im oberen Drittel über der erwarteten Tastatur Und `--app-height` ist nicht gesetzt
- AC-022: Angenommen „Was fehlt?“ · Wenn ich es antippe · Dann gleitet die Leiste mit dem Tipp auf die erwartete Tastatur Und die gemeldete Tastatur bewegt sie nicht ein zweites Mal
- AC-023: Angenommen die Seite ist nach dem Tipp kurz beschäftigt · Wenn das nächste Bild gezeichnet wird · Dann beginnt das Gleiten dort, statt schon fast am Ende zu stehen

**REQ-013 — ˄/˅ beim angetippten Feld.** Weil das Feld schon im Tipp an seinem Platz steht, bietet
iOS die sichtbaren Nachbarn an. Quelle: N-13, Rest U-42. Offline: offline vollständig.

- AC-024: Angenommen Rezept bearbeiten · Wenn ich „Titel“ unten antippe · Dann ist ˅ aktiv und führt zur „Beschreibung“

**REQ-014 — Leiste sinkt mit der Tastatur.** Eine angedockte Eingabeleiste beginnt ihr Gleiten in
dem Schritt, in dem die Seite die Tastatur nimmt oder abgibt, nicht erst nach dem Rendern.
Quelle: N-11, Rest U-28. Offline: offline vollständig.

- AC-025: Angenommen „Was fehlt?“ mit Tastatur · Wenn ich ✓ tippe · Dann gleitet die Leiste im selben Schritt nach unten, in dem `--app-height` wegfällt, und steht nie mitten in der Liste
- AC-026: Angenommen die Leiste steht · Wenn sie selbst eine Zeile wächst · Dann folgt sie ohne Gleiten

**REQ-015 — Hohes Blatt bleibt ganz.** Ein Blatt, das höher ist als der Platz über der erwarteten
Tastatur, bleibt beim Tipp in eines seiner Felder ganz stehen; die Tastatur schiebt sich über
seinen unteren Teil, mit der Meldung gleitet es auf sie. Kleine Blätter gleiten wie bisher mit dem
Tipp hoch. Quelle: N-16. Offline: offline vollständig.

- AC-027: Angenommen ein 700 pt hohes Blatt · Wenn die Tastatur nur erwartet ist · Dann steht es ohne Tastaturabstand unten Und mit der Meldung auf der Tastatur
- AC-028: Angenommen ein 200 pt hohes Blatt · Wenn die Tastatur erwartet ist · Dann gleitet es schon hoch

**REQ-016 — Inhalt im Blatt springt nicht beim Schließen.** Wächst ein Blatt, weil die Tastatur geht,
und muss der Browser dabei die Scrollstelle kürzen, gleitet der Inhalt dorthin. Quelle: N-17.
Offline: offline vollständig.

- AC-029: Angenommen „Haushalt wechseln“ ganz unten, Cursor in „Neuer Haushalt“ · Wenn ich ✓ tippe · Dann rutscht die Liste in 250 ms an ihren Platz statt in einem Bild

## Entscheidungen

1. **Safari nicht schieben lassen statt zurückschieben** (REQ-001): Wie React Aria
   (`usePreventScroll`, bis 2025) steht ein Feld im Fokus-Moment ein Bild lang 2000 px weiter
   oben (`transform`); Safari hält es dann für sichtbar und schiebt nicht. Im Simulator gemessen:
   ohne den Trick `visualViewport.offsetTop` 201 für ~115 ms bei 3 von 3 Tipps auf „Zusatz“, mit
   dem Trick 0 bei 3 von 3. Das Feld fehlt dabei ein Bild lang; das ist kürzer als das Wackeln.
2. **Keine erwartete Tastatur mehr für angetippte Felder einer Seite** (REQ-002): Weil Safari
   nicht mehr schiebt, braucht ein Feld der Seite die Höhe nicht vorab; die Tastatur schiebt sich
   über den stehenden Inhalt. Ersetzt Spec 0044, Entscheidung 10 „Getipptes Feld nimmt die
   Tastatur vorweg (I-10)“ und dort AC-016/AC-020 für Seiten. Im Blatt bleibt die erwartete
   Tastatur: Im Simulator meldet WebKit die Tastatur 170–420 ms nach dem Tipp, wenn sie schon halb
   oben ist; ein Blatt, das darauf wartete, hing hinterher und sprang dann (ausprobiert und
   verworfen). Die erwartete Tastatur (Tipp im Blatt, `openKeyboardNow`) setzt `--app-height` und
   die Tab-Leiste nicht mehr; das Blatt selbst ist unverändert (Spec 0090).
3. **Aufdecken im Blatt sofort** (REQ-002): Mit der Meldung der Tastatur wird das Feld für den Platz
   des Blatts auf der Tastatur aufgedeckt (wie bisher nur bei erwarteter Tastatur,
   `sheetOnKeyboard`), statt 280 ms später.
4. **Verdeckter Rand gemessen** (REQ-005): Was am oberen Rand über dem Scrollbereich liegt, misst
   das Aufdecken mit `elementFromPoint` (nicht im Bereich = verdeckt); die Beschriftung über dem
   Feld zählt zum Feld. So braucht der Kopf (Spec 0092) nichts zu melden.
5. **Schließen erst zeichnen, dann rendern** (REQ-007): `--app-height` fällt wie bisher sofort im
   DOM weg; die Abonnenten (React) erfahren es zwei Bilder später, damit Safari die volle Seite
   zeichnet, bevor das große Neu-Rendern (Rezept-Editor, Tab-Leiste) beginnt.
6. **Großschreibung** (REQ-009): iOS übernimmt beim Weitergeben des Fokus vom versteckten Feld die
   Umschaltstellung nicht. Die meisten Blätter, die so öffnen, beginnen mit Titel oder Name; eine
   Suche, die groß beginnt, findet dasselbe. Grenze: Auch mit ˄/˅ behält iOS die Umschaltstellung
   des vorigen Felds, weil die App den Fokus dabei selbst setzt (Spec 0044, REQ-005: sonst schiebt
   Safari die Seite bei wechselnder Tastaturart, im Simulator gemessen `offsetTop` 22 und 141 für
   ~30 ms). Name → ˅ → „Google Maps Link“ zeigt deshalb weiter Großbuchstaben; angetippt stimmt es.
   Bewusst so gelassen.
7. U-27: Ein im Tipp geöffnetes Blatt wartet weiter auf die gemeldete Tastatur (Spec 0044,
   AC-024) und gleitet dann. Die Einfahrt lief in JavaScript und stand still, während iOS die
   Tastatur brachte; sie läuft jetzt im Compositor (Web Animations), siehe Spec 0090, REQ-014.
   Am echten iPhone prüfen.
8. **Verdeckter Rand und ˅** (REQ-005): Wo zwischen Kopf und Tastatur nicht Feld und nächstes Feld
   Platz haben (Rezept bearbeiten: „Zeit“ → Gerichtart, Küche → Schlagworte), bleibt ˅ grau, statt
   das Feld unter den Kopf zu schieben (wie Spec 0044, Entscheidung 10).

9. **Runde 2, erwartete Tastatur für alle angetippten Felder** (REQ-012): Das Aufdecken mit der
   WebKit-Meldung kam 170–420 ms nach dem Tipp, das Feld lag so lange unter der Tastatur (N-12) und
   ˅ war grau (N-13). Jetzt wieder mit dem Tipp (wie Spec 0044, Entscheidung 10), aber ohne
   `--app-height` und Tab-Leiste vorab (U-09 bleibt gelöst); fehlender Platz zum Scrollen kommt als
   Rand unten dazu, bis die Seite kürzer ist. Ersetzt Entscheidung 2 für Felder der Seite.
10. **Gleiten zum nächsten gezeichneten Bild** (REQ-012): Direkt nach dem Tipp rendert die Seite
    100–250 ms; ein sofort gestartetes Gleiten lief in dieser Zeit fast ganz unsichtbar ab. Es
    wartet jetzt am Start bis zum nächsten Bild. Ist die Seite länger beschäftigt, steht das Feld
    trotzdem schon über der Tastatur.
11. Grenzen (Runde 2): U-23 — Enter-Taste, ˄/˅, Rahmen und Cursor kommen erst mit der Übergabe vom
    versteckten Feld, wenn das Blatt steht (Spec 0044, I-04: sonst bietet iOS die Nachbarn nicht
    an); die Art der Enter-Taste kennt das versteckte Feld vorher nicht. Nicht geändert. U-29 —
    ~50 ms bis Safari die freiwerdende Fläche zeichnet; die App gibt die Höhe schon vor dem Rendern
    frei, mehr geht von der App aus nicht. Nicht geändert.

## Daten

Entfällt: nur Darstellung und Eingabe.

## Umsetzung

- [x] 1. Tests rot: Unit-Tests (`keyboard.test.tsx`, `keyboard-reveal.test.ts`,
      `keyboard-proxy.test.tsx`, `keyboard-glide.test.tsx`, `controls.test.tsx`, `shell.test.tsx`),
      e2e `rundgang-uebergaenge-tastatur-0091` (AC-015, AC-016, AC-019, AC-020)
- [x] 2. `keyboard.web.ts`: Schutz vor Safaris Schieben, keine erwartete Tastatur beim Tipp auf
      ein Feld der Seite, `--app-height` nur bei gemeldeter Tastatur, Aufdecken im Blatt sofort,
      Schließen erst zeichnen (AC-001–AC-007, AC-014)
- [x] 3. `keyboard-reveal.ts`, `keyboard.web.ts`: verdeckter Rand, Beschriftung, voriges Feld
      (AC-010–AC-013)
- [x] 4. Tab-Leiste und ihr Platz: erwartete Tastatur zählt nicht (AC-004)
- [x] 5. Eingabeleiste: Cursor beim Gleiten durchsichtig (AC-008)
- [x] 6. Verstecktes Feld groß, Feld mit Symbol, wachsendes Feld, Ziehen in „Hinzufügen“
      (AC-015–AC-020)
- [x] 7. Selbst prüfen: iPhone-17-Simulator (Safari), hell und dunkel, Aufnahmen vorher/nachher
      unter `tmp/0091/rec/`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- Rot zuerst (05.12.): 13 Unit-Tests rot (`tmp/0091/red-unit.txt`; AC-007 war über die erwartete
  Tastatur schon erfüllt und sichert jetzt den neuen Weg), e2e `rundgang-uebergaenge-tastatur-0091`
  rot für AC-015, AC-019 (Lupe 0 px breit), AC-020 (58 statt 34 px); AC-016 sichert nur. AC-005
  und AC-011 kamen nach dem Bau dazu (AC-011 ohne verdeckten Rand: 216 statt 0).
- Grün: `pnpm format:check`, `pnpm check` (ui 2008 Tests), `node scripts/with-env.mjs pnpm
build:web`. e2e einzeln mit `E2E_SKIP_RESET=1`: `rundgang-uebergaenge-tastatur-0091` 4/4,
  `rundgang-iphone-funde`, `rundgang-fokus-fenster`, `rundgang-handy`, `rundgang-agent-karten-0069`,
  `rundgang-agent-tastatur-mikro-1204`, `rundgang-agent-eingabe-0069`,
  `rundgang-agent-eingabe-0075`, `rundgang-vorgemerkt-hinzufuegen-0076`, `rundgang-planen-0076`,
  `rundgang-erleben-wischen-0087`, `rundgang-wischen-fenster` grün (78 Tests).
  `rundgang-agent-handy-0075`: AC-021, AC-017, AC-014 rot — genauso auf `develop` (116b278d) ohne
  diese Spec, nicht von hier.
- iPhone-17-Simulator (iOS 27.2, Safari-Tab), mit `visualViewport`-Protokoll je Bild und Video
  (`tmp/0091/rec/before-*`, `after-*`):
  - U-05 „Zusatz“: vorher `offsetTop` 201 für ~115 ms in 3/3 (Seite schießt hoch, fällt zurück),
    nachher 0 in 4/4; Blatt und Inhalt gleiten in einer Richtung, hell und dunkel.
  - U-09 „Was fehlt?“ und Erleben-Suche: vorher sprang die ganze Seite; nachher bleiben Kopf,
    Liste und Tab-Leiste stehen, die Tastatur schiebt sich darüber, das Feld gleitet mit ihr.
  - U-17 Rezept bearbeiten › Titel: Feld mit Beschriftung unter „Lasagne“, eine Bewegung;
    „Zeit“: Feld bleibt unter dem Kopf (vorher darunter). U-42: bei „Portionen“ ist ˄ aktiv,
    im Artikel-Blatt führt ˄ von „Zusatz“ zu „Von Hand“.
  - U-23: „Rezept anlegen“ und „Restaurant anlegen“ öffnen mit Großbuchstaben, „Google Maps
    Link“ angetippt klein (über ˅ weiter groß, Entscheidung 6).
  - U-24: Lupe bleibt gleich groß. U-28: Agent-Feld steigt mit der Tastatur. U-29: Zutaten und
    Schlagworte stehen schon da, während die Tastatur sinkt.
  - U-27: behoben in Spec 0090, REQ-014 (Entscheidung 7).
- Offen für das echte iPhone: Gefühl von Blatt und Tastatur zusammen (der Simulator meldet die
  Tastatur spät), ein Bild ohne Feldtext beim Fokus (Schutz vor Safaris Schieben), installierte
  PWA.
- Nachtrag (05.12., nach Spec 0089/0090): AC-015 im e2e war auf `develop` rot. Ursache war der
  Test, nicht die App: Seit Spec 0090 gleitet das Blatt sichtbar herein, der Test maß die
  Trefferliste mitten in der Einfahrt (y 653 statt 412), der Finger landete daneben. Er wartet
  jetzt, bis die Liste steht. Nach dem Stehen schließt Ziehen die Tastatur wie zuvor;
  `rundgang-uebergaenge-tastatur-0091` (3× wiederholt), `-wischen-0089`, `-blaetter-0090` grün.

### Runde 2 (05.12.)

- [x] Tests rot: `keyboard.test.tsx` (AC-021, AC-024, rot gegen `develop`), `keyboard-glide.test.tsx`
      (AC-022, AC-025, AC-026), `next-frame.test.ts` (AC-023), `overlay-handy.test.tsx` (AC-027),
      `clamp-glide.test.ts` (AC-029); dann grün
- [x] Erwartete Tastatur für alle angetippten Felder, Feld im Tipp aufgedeckt und gleitend
      (`keyboard.web.ts`), Eingabeleiste im selben Schritt wie die Seite (`onKeyboardLayout`,
      `keyboard-glide.ts`), Gleiten ab dem nächsten Bild (`next-frame.ts`), hohes Blatt bleibt
      ganz (`overlay.tsx`), gekürzte Scrollstelle gleitet (`clamp-glide.ts`)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün (ui 2130 Tests); e2e
      einzeln mit `E2E_SKIP_RESET=1`: `rundgang-uebergaenge-tastatur-0091`, `rundgang-iphone-funde`,
      `rundgang-fokus-fenster`, `rundgang-handy`, `rundgang-agent-tastatur-mikro-1204`,
      `rundgang-agent-eingabe-0069`, `rundgang-agent-eingabe-0075`,
      `rundgang-uebergaenge-blaetter-0090`, `rundgang-wischen-fenster` grün (`rundgang-handy` AC-012
      einmal rot, im zweiten Lauf grün: Wischen, nicht Tastatur)
- iPhone-17-Simulator, Aufnahmen `tmp/0091/r2/` (vorher/nachher): N-12 „Was fehlt?“ und Titel —
  Feld in jedem Bild sichtbar; ist die Seite nach dem Tipp länger beschäftigt, steht es in einem
  Schritt über der Tastatur statt zu gleiten. N-13: ˅ bei „Titel“ aktiv. N-11: Leiste sinkt mit
  der Tastatur (vorher blieb sie ~10 Bilder in der Liste stehen), hell und dunkel. N-16: „Bananen“
  › „Zusatz“ — Blatt bleibt ganz, die Tastatur schiebt sich darüber. N-17: Liste rutscht in ~4
  Bildern statt in einem. U-23/U-29: nicht geändert (Entscheidung 11).
- Testdaten: Beim Durchklicken war „Bananen“ im Bereich „Brot & Backwaren“ und Enricos Favorit
  auf „Lasagne“ fehlte (vermutlich ein Fehltipp von mir); beides wieder wie im Seed.
- Offen für das echte iPhone: ob die Leiste und der Inhalt mit dem Tipp gleichmäßig mit der
  Tastatur steigen (im Simulator schwankt der Start), ob das hohe Blatt beim Hochgleiten nach der
  Meldung ruhig wirkt.
