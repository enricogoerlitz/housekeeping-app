---
status: umgesetzt
datum: 2026-12-10
---

# 0114 — Runde 5: Navigation – Seiten, Fenster und Zurück

**Quelle:** UX-Review Runde 4 vom 10.12.2026 (`tmp/ux-review-4/REVIEW.md`), Bereich Navigation:
offene Punkte R-03, R-04, R-08, R-17, R-18, R-20 aus Runde 3 und die neuen Befunde V-06 bis V-09,
V-26, V-27 (unsicher), V-29, V-30. Enrico hat alle „sollte“- und „Nice to have“-Befunde
freigegeben. **Kritischer Pfad:** nein (Bedienung und Darstellung; Löschen nutzt den bestehenden
Weg, nur die Adresse danach ändert sich).

## Ziel

Auf dem iPhone verhalten sich Seiten und Fenster wie in einer App: Eine Seite gleitet sichtbar
herein und hinaus, ein offenes Fenster liegt dabei unter der Seite und steht beim Zurück wieder da,
wie es war. Ein gelöschtes Rezept kommt mit Zurück nicht wieder. Im Bearbeiten gibt es genau einen
Ausgang.

## Nicht-Ziele

- Kein neues Aussehen der Seiten, Fenster oder Leisten; nur Bewegung, Reihenfolge der Ebenen und
  die Ausgänge ändern sich.
- Am Tablet und Desktop ändert sich nichts an den Übergängen (dort gleiten keine Seiten).
- Safaris Randwischen bleibt Sache von iOS: Die App bewegt dabei nichts selbst (Spec 0034, AC-007).

## Anforderungen

### Rezept löschen

**REQ-001 — Gelöschtes Rezept kommt mit Zurück nicht wieder (R-03).** Wurde ein Rezept über seine
Adresse geöffnet (`/rezept/<id>`) und dort gelöscht, ersetzt die Seite, zu der es geht, den Eintrag
des Rezepts im Verlauf; Safaris Zurück zeigt es nicht wieder. Kommt man doch an die Adresse, steht
„Dieses Rezept gibt es nicht mehr“. Offline: offline lesend (Löschen braucht Netz, wie bisher).

- AC-001: Angenommen „Runde5 Löschtest“ ist über seine Adresse geöffnet · Wenn ich es lösche und
  Safaris Zurück tippe · Dann ist „Runde5 Löschtest“ nicht zu sehen
- AC-002: Angenommen „Runde5 Löschtest“ wurde aus „Erleben“ geöffnet und gelöscht · Wenn ich danach
  Safaris Vorwärts tippe · Dann steht „Dieses Rezept gibt es nicht mehr“ statt des Rezepts

**REQ-002 — Nach dem Löschen gleitet das Rezept hinaus (R-20).** Nach „Löschen“ in der Rückfrage
gleitet die Rezeptseite mit ihrem Inhalt nach rechts hinaus, sobald die Rückfrage geht, ohne harten
Schnitt. Offline: offline lesend.

- AC-003: Angenommen „Runde5 Löschtest“ ist aus „Erleben“ geöffnet · Wenn ich „Löschen“ bestätige ·
  Dann ist die Rezeptseite in mindestens drei Bildern zwischen ganz da und ganz weg zu sehen Und
  springt in keinem Bild um mehr als ein Drittel der Breite

### Fenster und Seiten

**REQ-003 — Mitteilung: Seite liegt über dem Eintragsfenster (R-04).** Öffnet „Rezept öffnen“ (oder
„Aktivität/Restaurant öffnen“) im Fenster eines Eintrags, das aus der Glocke kam, eine Seite, ist
das Fenster verborgen, solange die Seite obenauf ist, und steht beim Zurück wieder da – wie Spec
0106, REQ-002. Offline: offline lesend.

- AC-004: Angenommen über die Glocke ist das Fenster eines Rezept-Eintrags offen · Wenn ich „Rezept
  öffnen“ tippe · Dann ist die Rezeptseite ohne das Fenster zu sehen Und nach „Zurück“ ist das
  Fenster wieder offen

**REQ-004 — Fenster lässt sich nach dem Zurück wieder herunterziehen (V-06).** Ein Fenster, das
verborgen war, solange eine Seite obenauf lag (Eintrag, Auswahl, Termin), folgt danach dem Finger
und geht beim Herunterziehen zu wie ein frisch geöffnetes. Offline: offline vollständig.

- AC-005: Angenommen ein Fenster war verborgen und steht wieder da · Wenn ich es am Griff herunterziehe
  · Dann folgt es dem Finger Und ist danach zu

**REQ-005 — Beim Öffnen einer Seite bleibt das Fenster, bis die Seite es bedeckt (V-07).** Öffnet
eine Seite aus einem Fenster (Eintrag, Auswahl), bleibt das Fenster auf der Seite darunter stehen
und geht mit ihr unter die hereingleitende Seite, statt im ersten Bild zu verschwinden. Offline:
offline lesend.

- AC-006: Angenommen auf der Übersicht ist das Fenster „Mango-Curry“ offen · Wenn ich „Rezept
  öffnen“ tippe · Dann ist das Fenster in jedem Bild zu sehen, bis die Rezeptseite es ganz bedeckt
- AC-007: Angenommen in „Erleben“ ist die Auswahl offen · Wenn ich einen Eintrag öffne · Dann ist
  die Auswahl in jedem Bild zu sehen, bis die Seite sie ganz bedeckt

**REQ-006 — Beim Zurück liegt die Auswahl unter der abgehenden Seite (V-08).** Geht man aus einer
Seite, die aus der Auswahl geöffnet wurde, zurück, liegt die Auswahl unter der Seite, die hinausgleitet,
und steht danach an ihrem Platz – wie das Eintragsfenster (Spec 0106, REQ-002). Offline: offline
lesend.

- AC-008: Angenommen aus der Auswahl ist ein Rezept geöffnet · Wenn ich „‹ Erleben“ tippe · Dann
  liegt die Auswahl in keinem Bild über der abgehenden Rezeptseite Und danach ist sie offen

**REQ-007 — „Alle Einträge ›“ öffnet den Verlauf als Seite darüber (V-09).** „Alle Einträge ›“ im
Fenster einer Aufgabe außerhalb von „Haushalt“ (Übersicht, Kalender, Glocke) öffnet den Verlauf der
Aufgabe als Seite über der Seite, auf der man war, mit „‹ Übersicht“ (bzw. „‹ Kalender“); zurück
steht das Fenster der Aufgabe wieder da. In „Haushalt“ selbst bleibt es beim Wechsel in die Ansicht
„Verlauf“. Offline: offline lesend.

- AC-009: Angenommen auf der Übersicht ist das Fenster „Bad putzen“ offen · Wenn ich „Alle Einträge
  ›“ tippe · Dann steht der Verlauf von „Bad putzen“ mit „‹ Übersicht“ da Und nach „‹ Übersicht“ ist
  das Fenster „Bad putzen“ offen
- AC-010: Angenommen „Bad putzen“ hat keinen Eintrag im Verlauf · Wenn ich „Alle Einträge ›“ tippe ·
  Dann sagt die Seite, dass es noch keine Einträge gibt

**REQ-008 — „Wie war's?“ › Kalender-Symbol: das Fenster wächst (V-29).** Tippt man im Fenster
„Wie war's?“ auf das Kalender-Symbol, wächst das Fenster von seiner Oberkante zur Höhe des
Eintragsfensters, und dessen Inhalt blendet ein, statt in einem Bild getauscht zu werden. Mit
„Bewegung reduzieren“ steht das Eintragsfenster sofort da. Offline: offline lesend.

- AC-011: Angenommen das Fenster „Wie war's?“ von „Kichererbsen-Eintopf“ ist offen · Wenn ich das
  Kalender-Symbol tippe · Dann beginnt das Eintragsfenster an der Oberkante des kleinen Fensters und
  steigt in mehreren Bildern an seinen Platz

### Übergänge zwischen Seiten

**REQ-009 — Seite aus einem anderen Bereich gleitet ganz herein (R-08).** Eine Seite aus einem
anderen Bereich (z. B. ein Rezept von der Übersicht) oder außerhalb der Tab-Leiste gleitet Bild für
Bild herein, auch wenn das iPhone die Seite erst aufbauen muss: Man sieht den ganzen Weg vom rechten
Rand an, keine fremde Seite blitzt auf. Mit „Bewegung reduzieren“ blendet sie ein. Offline: offline
vollständig.

- AC-012: Angenommen die Übersicht ist offen · Wenn ich eine Karte von „Heute geplant“ tippe · Dann
  steht die Rezeptseite im ersten gezeichneten Bild am rechten Rand Und gleitet in mehreren Bildern
  an ihren Platz Und keine dritte Seite ist zu sehen

**REQ-010 — Aktiven Tab erneut tippen führt zurück wie „Zurück“ (R-18).** Tippt man auf einer Seite
über der Startseite den aktiven Tab, gleitet die Seite nach rechts hinaus über die Startseite – wie
„Zurück“, nicht wie ein Vorwärts und ohne harten Schnitt. Auf der Startseite selbst scrollt der
Tipp nach oben wie bisher. Offline: offline vollständig.

- AC-013: Angenommen in „Erleben“ ist ein Rezept offen · Wenn ich „Erleben“ in der Tab-Leiste tippe
  · Dann gleitet die Rezeptseite nach rechts hinaus Und die Liste kommt nicht von rechts
- AC-014: Angenommen von der Übersicht ist ein Rezept geöffnet · Wenn ich „Übersicht“ in der
  Tab-Leiste tippe · Dann gleitet die Rezeptseite nach rechts hinaus über die Übersicht

**REQ-011 — Safaris Zurück im Kalender beginnt sofort (V-26).** Nach „Aktivität öffnen“ aus dem
Kalender beginnt Safaris Zurück-Knopf die Bewegung ohne sichtbaren Stillstand. Offline: offline
vollständig.

- AC-015: Angenommen aus dem Kalender ist eine Aktivität geöffnet · Wenn ich Safaris Zurück tippe ·
  Dann bewegt sich die Seite im zweiten gezeichneten Bild nach dem Tipp schon

**REQ-012 — Sprung zu „Kommentare“ ohne leere Fläche (V-27, unsicher).** Tippt man auf „💬 n“, bleibt
der Inhalt während des Scrollens sichtbar. Erst nachstellen; nur bauen, wenn es nachstellbar ist.
Offline: offline vollständig.

- AC-016: Angenommen ein Rezept mit einem Kommentar ist offen · Wenn ich „💬 1“ tippe · Dann zeigt
  jedes Bild bis zu den Kommentaren Inhalt

### Leisten und Karten

**REQ-013 — Bearbeiten-Leiste mit einem Ausgang (R-17).** Am Handy zeigt die Leiste einer Rezeptseite
im Bearbeiten-Modus links „Abbrechen“ statt „‹ Zurück“ und rechts „Speichern“; es gibt keinen
zweiten Ausgang. Außerhalb des Bearbeitens bleibt „‹ Erleben“. Offline: offline lesend.

- AC-017: Angenommen ein Rezept ist am Handy im Bearbeiten-Modus · Dann zeigt die Leiste „Abbrechen“
  links und „Speichern“ rechts Und keinen Zurück-Pfeil
- AC-018: Angenommen ich tippe im Bearbeiten-Modus „Abbrechen“ · Dann ist die Seite wieder im
  Lesemodus Und die Leiste zeigt „‹ Erleben“

**REQ-014 — „Wie war's?“: Pfeile bleiben an ihrem Platz (V-30).** Beim Blättern mit ‹ › bleiben beide
Pfeile an derselben Stelle, auch wenn die Karten verschieden hoch sind und die Zahl „n von m“
zweistellig wird. Offline: offline vollständig.

- AC-019: Angenommen „Wie war's?“ hat Karten mit und ohne „Passt so“ und die Seite ist ganz nach
  unten gescrollt · Wenn ich zehnmal › tippe · Dann steht › jedes Mal an derselben Stelle
- AC-020: Angenommen „Wie war's?“ zeigt „9 von 17“ · Wenn ich › tippe · Dann steht ‹ bei „10 von
  17“ an derselben Stelle

**REQ-015 — „Kalender“ in der Tab-Leiste führt zu heute (Wunsch 10.12.).** Am Handy öffnet der
erste Tipp auf „Kalender“ aus einem anderen Bereich den Kalender, wie man ihn verlassen hat (Ansicht,
Woche oder Monat). Steht man schon im Kalender und nicht im Zeitraum von heute, springt der Tipp zu
heute – genau wie „Heute ›“, mit derselben Bewegung. Steht man schon bei heute, scrollt der Tipp
nach oben wie bisher. Gilt in Woche, Monat und Jahr. Offline: offline vollständig.

- AC-021: Angenommen der Kalender zeigt die Woche in zwei Wochen · Wenn ich „Kalender“ in der
  Tab-Leiste tippe · Dann zeigt er die Woche von heute
- AC-022: Angenommen der Kalender zeigt die Woche von heute · Wenn ich „Kalender“ tippe · Dann
  bleibt die Woche Und die Seite scrollt nach oben
- AC-023: Angenommen der Kalender zeigt in der Monatsansicht den Vormonat · Wenn ich „Kalender“
  tippe · Dann zeigt er den Monat von heute in der Monatsansicht
- AC-024: Angenommen ich habe den Kalender in der nächsten Woche verlassen und bin auf der Übersicht
  · Wenn ich „Kalender“ tippe · Dann zeigt er die nächste Woche Und nach einem zweiten Tipp die Woche
  von heute

## Entscheidungen

1. REQ-005/REQ-006 (V-07, V-08): Ein Fenster liegt als Ebene über der ganzen App (Modal von
   react-native-web). Statt eines Standbilds bleibt das echte Fenster während der Bewegung offen,
   folgt Bild für Bild der Seite darunter (ein Anker in dieser Seite) und wird am Rand der Seite
   darüber abgeschnitten; bedeckt, geht es zu. Ein Standbild hätte Bilder und Eingaben eingefroren.
2. REQ-007 (V-09): Der Verlauf einer Aufgabe wird eine eigene Seite außerhalb der Tab-Leiste
   (`/aufgabe-verlauf`), wie „Mitglieder“; sie gleitet herein und nennt ihren Ursprung. Ein Wechsel
   in den Tab „Haushalt“ hatte keinen Rückweg. Von mir entschieden.
3. REQ-001 (R-03): Ohne Ursprung im Verlauf ersetzt der Weg nach dem Löschen den Eintrag des
   Rezepts (`router.replace`) statt einen neuen anzuhängen. Mit Ursprung geht es wie bisher einen
   Schritt zurück; der Eintrag davor zeigt danach „gibt es nicht mehr“.
   REQ-002 (R-20): Die Seite gleitet als Standbild Bild für Bild hinaus (wie R-18), und das
   Löschen beginnt erst, wenn sie draußen ist (400 ms); es zeichnet alle Listen neu und hatte die
   Bewegung des Stapels auf zwei Bilder verkürzt. Geht in dieser Zeit das Netz weg, sagt eine
   Meldung „Offline – „…“ ist nicht gelöscht“.
4. REQ-013 (R-17) ersetzt Spec 0088, AC-024 teilweise: Im Bearbeiten-Modus zeigt die Leiste keinen
   Zurück-Pfeil mehr, „Abbrechen“ steht an seiner Stelle (wie iOS).
5. REQ-015: Monat und Jahr verhalten sich wie die Woche (Zeitraum ≠ heute → heute), damit der Tipp
   überall dasselbe bedeutet; die Ansicht bleibt. Ein offenes Fenster im Kalender schließt der erste
   Tipp wie bisher, der Zeitraum bleibt. Von mir entschieden.

## Daten

Keine Schema-Änderung. Gelesen wird wie bisher; REQ-001 löscht über den bestehenden Weg.

## Umsetzung

- [x] 1. REQ-001: Löschen ersetzt den Eintrag, Test rot (AC-001, AC-002)
- [x] 2. REQ-004: Ziehgeste nach dem Wiederanzeigen, Test rot (AC-005)
- [x] 3. REQ-003: Glocke hält das Fenster verborgen, Test rot (AC-004)
- [x] 4. REQ-013: Bearbeiten-Leiste, Test rot (AC-017, AC-018)
- [x] 5. REQ-014: Pfeile fest, Test rot (AC-019, AC-020)
- [x] 6. REQ-008: Fenster wächst, Test rot (AC-011)
- [x] 7. REQ-005, REQ-006: Fenster folgt der Seite darunter, Test rot (AC-006 bis AC-008)
- [x] 8. REQ-009: Hereingleiten Bild für Bild, Test rot (AC-012)
- [x] 9. REQ-010: Aktiver Tab führt zurück, Test rot (AC-013, AC-014)
- [x] 10. REQ-002: Hinausgleiten nach dem Löschen, Test rot (AC-003)
- [x] 11. REQ-007: Seite „Verlauf der Aufgabe“, Test rot (AC-009, AC-010)
- [x] 12. REQ-011, REQ-012: nachstellen, messen, beheben (AC-015, AC-016)
- [x] 13. REQ-015: „Kalender“ führt zu heute, Test rot (AC-021 bis AC-024)
- [x] 14. iPhone-Simulator: Videos vorher/nachher, hell und dunkel
- [x] Nachweis: `pnpm format && pnpm check` grün, e2e-Dateien einzeln gegen Port 8121

## Nachweis

Jeder Test lief zuerst rot (ohne die Änderung), dann grün. e2e am Handy (390 × 844, Touch) in
`e2e/rundgang-runde-5-navigation-0114.spec.ts`, gegen den eigenen Dev-Server ohne Datenbank-Reset.

| REQ                   | Rot                                                                                                                       | Grün                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 001 (R-03)            | AC-001: Zurück zeigte das gelöschte Rezept                                                                                | e2e grün                                                                                                          |
| 002 (R-20)            | AC-003 bei 6-facher CPU-Drosselung: Sprung 55 → 247 px in einem Bild                                                      | Standbild gleitet in 18 Bildern, größter Schritt 88 px                                                            |
| 003 (R-04)            | AC-004: Fenster blieb über der Rezeptseite                                                                                | e2e grün                                                                                                          |
| 004 (V-06)            | Unit-Test `overlay-handy.test.tsx`: Fenster folgte dem Finger nicht                                                       | grün                                                                                                              |
| 005, 006 (V-07, V-08) | AC-006 bis AC-008: Fenster verschwand im ersten Bild / lag über der abgehenden Seite; `under-page.test.ts` (Modul fehlte) | e2e und Unit grün; das Fenster folgt im selben Bild (MutationObserver statt eines Bilds Verzug)                   |
| 007 (V-09)            | AC-009: Wechsel nach `/haushalt`; AC-010: keine Seite                                                                     | e2e grün, `url-params.test.ts` grün                                                                               |
| 008 (V-29)            | Unit `overlay-transitions.test.tsx`: Tausch in einem Bild                                                                 | grün                                                                                                              |
| 009 (R-08)            | `stack-options.test.mjs`, `page-exit.test.tsx`                                                                            | grün                                                                                                              |
| 010 (R-18)            | AC-013: Liste kam von rechts                                                                                              | Standbild gleitet nach rechts hinaus                                                                              |
| 011 (V-26)            | AC-015 bei 4-facher Drosselung: 565–776 ms bis zur ersten Bewegung                                                        | 319–453 ms (unbelastet); der Kalender zeichnet sein Raster beim Zurückkommen nicht mehr neu (Render 379 → 116 ms) |
| 012 (V-27)            | nicht nachstellbar: zwei Aufnahmen mit 60 Bildern/s, jedes Bild zeigt Inhalt                                              | –                                                                                                                 |
| 013 (R-17)            | AC-017: Zurück-Pfeil neben „Abbrechen“                                                                                    | e2e grün; 0088 AC-024 angepasst                                                                                   |
| 014 (V-30)            | AC-019: Karte 147/177 px hoch, › sprang                                                                                   | Karte behält ihre Höhe, Pfeile fest                                                                               |
| 015 (Wunsch)          | `place.test.ts` AC-021, AC-023; e2e AC-021, AC-023, AC-024                                                                | grün                                                                                                              |

**Simulator (iPhone 18 Pro Max), Bilder in `tmp/0114/vid/`:** V-29 vorher Tausch in einem Bild,
nachher wächst das Fenster über 6 Bilder (`v29-*`); R-08 nachher 5–6 Gleitbilder (`r08-*`); R-18
nachher gleitet das Rezept nach rechts hinaus (`r18-*`); V-07 vorher verschwindet das Fenster im
ersten Bild und liegt beim Zurück über der Seite, nachher geht es mit der Übersicht unter die
Rezeptseite (`v07-*`); R-20 vorher zwei Bilder, nachher fünf Gleitbilder (`r20-*`); V-09 Seite gleitet
über die Übersicht, zurück steht das Aufgabenfenster (`v09-*`). Dunkel: Verlaufsseite geprüft.
„Bewegung reduzieren“: als Unit-Test (Fenster unter einer Seite verschwindet sofort, Spec 0104,
AC-005). Der Rechner war während der Messungen stark belastet (Last > 140, andere Agenten);
Zeitmessungen (AC-015) schwanken dann stark.

**e2e einzeln gegen Port 8121 (Handy):** `rundgang-runde-5-navigation-0114` 16/16 grün,
`rundgang-uebergaenge-navigation-0088` 16/16, `rundgang-runde-0812-0104` 4/4,
`rundgang-runde-1012-0106` 12/12. `rundgang-uebersicht-0057` (8 grün, 1 übersprungen),
`rundgang-runde-0712-0095` (9 grün, 1 übersprungen) und `rundgang-haushalt-termine` (9/9) liefen
ebenfalls grün, setzen aber mit `freshSeed` die gemeinsame lokale Datenbank zurück; sie werden nicht
erneut gestartet und laufen mit der ganzen Suite vor dem Release. Nicht gelaufen: die übrige
e2e-Suite (Regel: nur vor dem Release). `pnpm check` und `pnpm format:check` grün.

Nach dem Rebase auf `develop` (mit 0115–0119): `pnpm check` grün, `rundgang-runde-5-navigation-0114`
16/16, `rundgang-tastatur-0117`, `rundgang-agent-fokus-0117` und `rundgang-uebergaenge-navigation-0088`
am Handy zusammen 24 grün; die zwei Desktop-Tests von `rundgang-agent-fokus-0117` am Desktop grün.
