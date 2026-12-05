---
status: freigegeben
datum: 2026-12-05
---

# 0090 — Übergänge: Blätter, Dialoge, Toasts

**Quelle:** UX-Review „Übergänge auf dem iPhone“ vom 05.12.2026 (`tmp/ux-review/REVIEW.md`),
Befunde U-06, U-07, U-16, U-21, U-22, U-30, U-31, U-32, U-33, U-37, U-40, U-43, dazu U-27 (aus Spec 0091
übernommen, dort Entscheidung 7). Enrico hat die
Behebung freigegeben: „ein richtig schönes und angenehmes Verhalten“ – Blätter gleiten hinein und
hinaus, nichts schnappt in einem Bild weg, nichts springt. **Kritischer Pfad:** nein.

## Ziel

Auf dem Handy öffnen Blätter heute ruhig, verschwinden beim Schließen aber fast in einem Bild – mit
offener Tastatur oder nach dem Wegziehen sogar ganz in einem. Toasts, die Bildansicht und das
Wechseln von Schritten im Blatt kommen und gehen hart. Künftig gleitet jedes Blatt so ruhig hinaus,
wie es hereinkam, ein weggezogenes Blatt fliegt mit dem Tempo des Fingers weiter, Toasts und die
Bildansicht blenden weich, Höhe und Schritte eines Blatts gleiten, und das Tagesfenster im Monat
folgt beim Wischen dem Finger.

## Nicht-Ziele

- Das Öffnen der Blätter (250 ms), das Ziehen mit dem Finger und das Zurückfedern bleiben, wie sie
  sind („Fühlt sich schon gut an“).
- Wie ein Blatt sich verhält, während die Tastatur kommt oder offen ist (U-05, U-09), gehört
  Spec 0091; nur die Einfahrt selbst (U-27) gehört hierher. Hier geht es nur ums Schließen, Wegziehen und das Schließen der Tastatur im Blatt.
- Keine Abdunklung hinter Blättern (U-51 bleibt bewusst so, Spec 0033), kein Übernehmen des Ziehens
  aus gescrolltem Inhalt (U-50).
- Desktop: Dialoge bleiben mittig, blenden ein und aus wie bisher; nur die Ausblendkurve wird ruhiger.

## Anforderungen

**REQ-001 — Blatt gleitet hinaus.** Ein Blatt auf dem Handy gleitet beim Schließen (✕, „Abbrechen“,
„Fertig“, Tipp daneben, über die Adresse) in 300 ms mit einer ausgewogenen Kurve nach unten aus dem
Bild, ebenso ruhig wie beim Öffnen; ein Dialog auf dem Desktop blendet in 250 ms mit derselben Kurve
aus. Quelle: U-06. Offline: offline vollständig.

- AC-001: Angenommen Handy, Übersicht › „+“ (Blatt „Neu“) · Wenn ich auf ✕ tippe · Dann steht das Blatt in mindestens 8 Bildern sichtbar zwischen offen und weg Und es bewegt sich nur nach unten
- AC-002: Angenommen Handy, ein offenes Blatt · Wenn ich es schließe · Dann hat es nach 50 ms höchstens 25 % seines Wegs zurückgelegt
- AC-028: Angenommen Handy, Blatt „Neu“ · Wenn ich auf ✕ tippe · Dann bewegt sich das Blatt schon im nächsten Bild, bevor die Seite es schließt, und steht nicht still, während die Seite neu zeichnet
- AC-003: Angenommen Desktop 1440 × 900, ein offener Dialog · Wenn ich ihn schließe · Dann ist seine Deckkraft 80 ms danach noch mindestens 0,5 Und nach 400 ms ist er weg

**REQ-002 — Blatt und Tastatur gehen zusammen.** Wird ein Blatt mit offener Tastatur geschlossen,
gleitet es vom ersten Bild an mit der Tastatur hinab und steht nie leer verlängert an seinem Platz;
schließt nur die Tastatur (✓ über ihr), sinkt das Blatt in ihrem Tempo mit, statt in einem Bild zu
springen. Quelle: U-06, U-30. Offline: offline vollständig.

- AC-004: Angenommen Handy, Kalender „Hinzufügen“ mit offener Tastatur · Wenn ich auf ✕ tippe · Dann bewegt sich das Blatt in mindestens 8 Bildern nach unten Und in keinem Bild steht es still, während die Tastatur sinkt
- AC-005: Angenommen Handy, „Haushalt wechseln“ mit dem Cursor in „Neuer Haushalt“ · Wenn die Tastatur schließt · Dann sinkt das Blatt über mindestens 6 Bilder an seinen Platz Und kein Bild versetzt es um mehr als ein Drittel des Wegs

**REQ-003 — Weggezogen fliegt es weiter.** Ein nach unten weggezogenes Blatt gleitet nach dem
Loslassen mit dem Tempo des Fingers weiter und in 220–350 ms aus dem Bild; zieht man es nicht weit
genug, federt es zurück wie bisher. Quelle: U-07. Offline: offline vollständig.

- AC-006: Angenommen Handy, Blatt „Neu“ · Wenn ich es 200 pt nach unten ziehe und loslasse · Dann ist es nach dem Loslassen in mindestens 6 Bildern zu sehen, jedes tiefer als das vorige Und keins springt um mehr als die Hälfte des Restwegs
- AC-007: Angenommen das Blatt fragt vor dem Schließen („Entwurf verwerfen?“) · Wenn ich es wegziehe · Dann kommt es zurück an seinen Platz

**REQ-004 — Das ausfahrende Blatt bleibt, wie man es sah.** Ein Blatt, das über die Adresse oder mit
seiner Seite geschlossen wird, zeigt beim Hinausgleiten dieselbe Scrollstelle wie zuletzt.
Quelle: U-21. Offline: offline vollständig.

- AC-008: Angenommen Handy, ein Kalender-Eintrag im Blatt, nach unten gescrollt · Wenn ich „Fertig“ tippe · Dann zeigt das hinausgleitende Blatt in jedem Bild die zuletzt gesehene Stelle

**REQ-005 — Toasts blenden weich.** Ein Toast blendet in 200 ms ein und gleitet dabei 8 pt hoch, und
in 150 ms aus; schließt gerade ein Blatt, erscheint er erst, wenn das Blatt weg ist. Mit „Bewegung
reduzieren“ nur die Deckkraft. Quelle: U-22. Offline: offline vollständig.

- AC-009: Angenommen ein Toast erscheint · Wenn ich die ersten Bilder ansehe · Dann steigt seine Deckkraft über mindestens 4 Bilder von 0 auf 1
- AC-010: Angenommen ein Toast ist zu sehen · Wenn seine Zeit abläuft · Dann sinkt seine Deckkraft über mindestens 3 Bilder auf 0, bevor er verschwindet
- AC-011: Angenommen „Haushalt wechseln“ › „Wechseln“ · Wenn der Toast „Du bist jetzt in …“ erscheint · Dann ist das Blatt schon weg

**REQ-006 — Bildansicht blendet.** Die Bildansicht blendet ihren schwarzen Hintergrund beim Öffnen in
200 ms ein, wird beim Herunterziehen mit dem Weg durchsichtig und blendet beim Schließen (✕, Escape,
Wegziehen) aus, bevor sie verschwindet. Quelle: U-16. Offline: offline vollständig.

- AC-012: Angenommen eine Rezeptseite mit Foto · Wenn ich aufs Foto tippe · Dann steigt die Deckkraft des Hintergrunds über mindestens 4 Bilder von 0 auf 1
- AC-013: Angenommen die Bildansicht ist offen · Wenn ich auf ✕ tippe · Dann sinkt die Deckkraft über mindestens 4 Bilder, bevor die Ansicht verschwindet
- AC-014: Angenommen die Bildansicht ist offen · Wenn ich das Foto um ein Viertel der Höhe herunterziehe und halte · Dann ist der Hintergrund deutlich durchsichtig (Deckkraft höchstens 0,8)

**REQ-007 — Blatthöhe gleitet.** Ändert ein Blatt auf dem Handy seine Höhe, weil sein Inhalt wächst
oder schrumpft, gleitet seine Oberkante in 250 ms an die neue Stelle, statt in einem Bild zu springen.
Quelle: U-31. Offline: offline vollständig.

- AC-015: Angenommen Handy, eine Aufgabe im Blatt · Wenn ich „Bearbeiten ›“ tippe · Dann steigt die Oberkante des Blatts über mindestens 6 Bilder an ihren neuen Platz

**REQ-008 — Schritte im Blatt schieben sich.** Wechselt ein Blatt in einen Unterschritt („Bereich“,
„Bearbeiten ›“), schiebt sich der neue Schritt von rechts herein, „Zurück“ schiebt den alten von
links zurück; der Kopf bleibt im gleichen Stil mit „Zurück“ oben links. Quelle: U-32.
Offline: offline vollständig.

- AC-016: Angenommen Handy, Einkaufsliste › Posten › „Bereich“ · Wenn der Schritt erscheint · Dann steht „Zurück“ oben links im Kopf Und der Inhalt gleitet über mindestens 6 Bilder von rechts an seinen Platz
- AC-017: Angenommen der Schritt „Bereich“ · Wenn ich „Zurück“ tippe · Dann gleitet der Posten von links herein

**REQ-009 — Tagesfenster folgt dem Finger.** Wischt man im Tagesfenster (und den anderen seitlich
wischbaren Bereichen: Kochen, Woche im Planen-Blatt) seitlich, folgt der Inhalt dem Finger; nach
dem Loslassen gleitet er hinaus und der Nachbartag von der anderen Seite herein, ein kurzer Wisch
federt zurück. Quelle: U-33. Offline: offline vollständig.

- AC-018: Angenommen Handy, Kalender › Monat › Tag antippen · Wenn ich im Tagesfenster 80 pt nach links wische und halte · Dann ist der Inhalt um etwa 80 pt nach links gerückt
- AC-019: Angenommen ich wische ganz und lasse los · Wenn die Bewegung steht · Dann zeigt das Fenster den nächsten Tag an seinem Platz Und dazwischen stand der Inhalt in mindestens 4 Bildern zwischen links und Mitte
- AC-020: Angenommen ich wische nur 20 pt langsam · Wenn ich loslasse · Dann federt der Inhalt zurück und der Tag bleibt

**REQ-010 — Haushaltswechsel nach dem Blatt.** „Haushalt wechseln“ › „Wechseln“ schließt erst das
Blatt; ist es weg, blendet die Übersicht vom alten in den neuen Haushalt über, und zwar erst, wenn
die Fotos des neuen da sind (höchstens 0,4 s), sodass keine leere Karte zu sehen ist. Quelle: U-37.
Offline: offline vollständig (der Wechsel ist lokal).

- AC-021: Angenommen zwei Haushalte · Wenn ich in „Haushalt wechseln“ einen anderen wähle · Dann zeigt die Übersicht noch den alten Haushalt, solange das Blatt hinausgleitet Und blendet danach über mindestens 8 Bilder in den neuen über

**REQ-011 — „Haushalt anlegen“ ganz zu sehen.** Das Blatt „Haushalt wechseln“ wächst mit seinem
Inhalt, sodass der Knopf „Haushalt anlegen“ ohne Scrollen ganz zu sehen ist. Quelle: U-40.
Offline: offline lesend (Anlegen braucht Netz, wie bisher).

- AC-022: Angenommen Handy 390 × 844 mit drei Haushalten · Wenn ich „Haushalt wechseln“ öffne · Dann ist der Knopf „Haushalt anlegen“ vollständig im Blatt zu sehen

**REQ-012 — Ziehen hebt den Druck auf.** Setzt man im Blatt auf einer Zeile auf und zieht das Blatt
nach unten, verliert die Zeile ihren gedrückten Zustand, sobald das Ziehen erkannt ist, und löst
weiterhin nicht aus. Quelle: U-43. Offline: offline vollständig.

- AC-023: Angenommen Handy, Blatt „Neu“ · Wenn ich auf „Restaurant“ aufsetze und das Blatt 100 pt nach unten ziehe · Dann ist die Zeile nicht mehr grau hinterlegt Und nach dem Loslassen öffnet sich nichts

**REQ-013 — Bewegung reduzieren.** Mit „Bewegung reduzieren“ werden Schließen, Toasts, Bildansicht,
Schrittwechsel und das Wischen im Tagesfenster zu kurzen Überblendungen ohne Gleiten; das Ziehen mit
dem Finger folgt weiter 1:1. Quelle: U-06 bis U-33, DESIGN.md. Offline: offline vollständig.

- AC-024: Angenommen „Bewegung reduzieren“ ist an · Wenn ich ein Blatt schließe · Dann bleibt es an seinem Platz und blendet über mindestens 4 Bilder aus

**REQ-015 — Aufklappendes gleitet.** Was im Blatt an Ort und Stelle aufklappt (Kalender unter
„Anderes Datum …“, „Datum …“, „Datum ändern“, „Später“, Erinnerungstag, Serienende, der Text eines
ⓘ), gleitet in Höhe und Deckkraft auf und zu; was darunter steht, rutscht mit. Quelle: U-31.
Offline: offline vollständig.

- AC-026: Angenommen ein Kalender-Eintrag im Blatt · Wenn ich „Anderes Datum …“ tippe · Dann wächst der Kalender über mindestens 5 Bilder auf Und „Rhythmus“ darunter rutscht mit, statt in einem Bild zu springen; erneut getippt gleitet er zu
- AC-027: Angenommen ein Posten mit Menge von Hand · Wenn ich „Welche Einheiten?“ tippe · Dann gleitet der Text über mindestens 5 Bilder auf

**REQ-014 — Blatt und Tastatur kommen zusammen.** Ein Blatt, das im Tipp mit Autofokus öffnet
(Kalender „Hinzufügen“, „Neu“ › Rezept), gleitet sichtbar mit der Tastatur herein, statt nach ihr
fast fertig zu erscheinen; die Einfahrt läuft im Compositor, den iOS beim Bringen der Tastatur
nicht anhält. Quelle: U-27 (Spec 0091, Entscheidung 7). Offline: offline vollständig.

- AC-025: Angenommen Handy, Kalender › „Hinzufügen“ · Wenn die Tastatur hochfährt · Dann gleitet das Blatt in mindestens 4 Bildern von unten an seinen Platz, während die Tastatur noch steigt

### Runde 2 (zweites Review, `tmp/ux-review-2/REVIEW.md`)

**REQ-016 — ✕ fährt in einem Zug hinaus.** Ab dem Tipp auf ✕ oder neben das Blatt gleitet es ohne
Umkehr und Halt hinaus, auch wenn die Seite unter Last länger zum Schließen braucht; zurück kommt es
nur, wenn die Seite stattdessen eine Rückfrage öffnet. Quelle: N-07. Offline: offline vollständig.

- AC-029: Angenommen Handy, Blatt „Neu“ · Wenn ich ✕ tippe · Dann steht die Oberkante in jedem Bild tiefer als im vorigen, bis das Blatt weg ist; fragt die Seite „Änderungen verwerfen?“, kommt das Blatt zurück

**REQ-017 — Mit Tastatur gehen Blatt und Tastatur zusammen.** Ist die Tastatur offen, gleitet das
Blatt ab dem Tipp auf ✕ von seinem Platz auf der Tastatur mit ihr hinab; es steht nicht still und
wird unten nicht leer. Quelle: U-06 (Rest, AC-004). Offline: offline vollständig.

- AC-030: Angenommen Kalender „Hinzufügen“ mit offener Tastatur · Wenn ich ✕ tippe · Dann bewegt sich das Blatt vom ersten Bild an nach unten, während die Tastatur sinkt

**REQ-018 — Einfahrt verlässlich.** Ein Blatt fährt immer von unterhalb des Bildschirmrands herein;
öffnet es, während ein anderes noch hinausgleitet („Neu“ › Rezept), blendet das alte rasch aus,
sodass nie zwei Blätter übereinander stehen. Quelle: U-27 (Rest). Offline: offline vollständig.

- AC-031: Angenommen „Neu“ ist offen · Wenn ich „Rezept“ tippe · Dann steht nie das hinausgleitende „Neu“ hinter „Rezept anlegen“, und „Rezept anlegen“ gleitet von unten herein

**REQ-019 — Erleben-Filter klappt weich.** Die Filterwörter hinter ⓘ und das aufgeklappte
Filterfeld auf breiten Schirmen gleiten auf und zu; ebenso die übrigen Aufklapper an Ort und Stelle
(Vorrat im Vorratscheck, Zutaten beim Kochen, Symbolwahl der Aktivitätsart, neue Reisetasche,
Übergabe im Agenten, Warenkorb im Einkaufsmodus, Schrittdetails, Textdetails, „Mehr“ beim Suchen).
Quelle: U-31 (Rest). Offline: offline vollständig.

- AC-035: Angenommen Erleben › Filter · Wenn ich ⓘ bei „Filterwörter in der Suche“ tippe · Dann klappt der Text über mindestens 5 Bilder auf, die Chips darunter rutschen mit

**REQ-020 — Tagesfenster wischt wie Seiten.** Nach dem Loslassen gleitet der alte Tag mit dem
Tempo des Fingers hinaus und der neue Tag daneben herein; kein leeres Bild, keine alten Zeilen über
den neuen. Quelle: U-33 (Rest). Offline: offline vollständig.

- AC-032: Angenommen Tagesfenster am Sa 5. Dez. · Wenn ich nach links wische und loslasse · Dann stehen Sa und So in jedem Bild nebeneinander, bis So an seinem Platz ist

**REQ-021 — Toast mit der Überblendung.** Beim Haushaltswechsel erscheint „Du bist jetzt in …“
mit dem Beginn der Überblendung, nicht vorher. Quelle: N-18. Offline: offline vollständig.

- AC-033: Angenommen zwei Haushalte · Wenn ich wechsle · Dann beginnt der Toast im selben Bild wie die Überblendung

**REQ-022 — Bildansicht schließt ohne Doppelbild.** Beim Schließen blendet erst das Foto vor dem
dunklen Hintergrund aus, dann hebt sich der Hintergrund; das Foto liegt nie halb durchsichtig über
dem Foto der Seite. Quelle: N-19. Offline: offline vollständig.

- AC-034: Angenommen die Bildansicht ist offen · Wenn ich ✕ tippe · Dann ist das Foto weg, bevor der Hintergrund durchsichtig wird

## Entscheidungen

1. Ausfahren mit `cubic-bezier(0.4, 0, 0.2, 1)` in 300 ms statt der stark vorn geladenen
   Einfahrkurve in 200 ms: Ein ausgewogenes Ausfahren beginnt sichtbar und ist robust gegen einen
   kurzen Ruckler am Anfang (der Simulator verbrauchte bisher 60–70 % des Wegs im ersten Bild).
   Desktop 250 ms, gleiche Kurve. Ersetzt Spec 0029, REQ-001 („200 ms out“).
2. Weggezogen: Die Dauer folgt aus Restweg und Fingertempo (Anfangstempo der Einfahrkurve = Fingertempo),
   begrenzt auf 220–350 ms; die Schließkurve aus REQ-001 läuft dann nicht zusätzlich.
3. Der Toast erscheint nach einem schließenden Blatt verzögert, seine Zeit (5 s) und „Rückgängig“
   gelten ab `toast.show` unverändert; nur die Einblendung wartet.
4. Die Blatthöhe gleitet über eine Verschiebung der Oberkante (FLIP), nicht über eine animierte
   Höhe: Unter dem Blatt liegt schon seine Farbe (Spec 0044), so bleibt beim Schrumpfen keine Lücke.
5. `SwipeArea` folgt dem Finger für alle Nutzer (Tagesfenster, Kochen, Planen-Blatt), nicht nur im
   Tagesfenster: dieselbe Geste soll sich überall gleich anfühlen.
6. Der Haushaltswechsel wartet, wenn er aus einem Fenster kommt (Übersicht am Handy, Seitenleiste
   am Desktop); in „Haushalt“ wechselt er sofort.
7. Übergänge laufen in Bildern, nicht nach der Uhr (`glide.ts`): Jedes Bild rückt höchstens 24 ms
   vor. Ein beschäftigter Seitenaufbau nach dem Schließen verzögert die Bewegung, verschluckt sie
   aber nicht mehr (im Simulator stand das Blatt 150 ms still und war im nächsten Bild weg).
8. Die CSS-Gleitübergänge von Tastaturabstand und Fensterhöhe (Spec 0044) gelten nur, solange die
   Tastatur offen ist; geht sie, gleitet die Oberkante des Fensters in Bildern an ihren Platz (U-30).
   Wie das Fenster auf die kommende Tastatur reagiert, bleibt Spec 0091.
9. Die Einfahrt eines Blatts am Handy (Web) läuft als Web Animation (`element.animate`, Compositor);
   mit dem Finger gefangen oder während der Einfahrt geschlossen, übernimmt das Blatt von der
   gesehenen Stelle. Schließen, Ziehen und Desktop bleiben in Reanimated bzw. `glide.ts`.
10. Aufklappendes (`Unfold`) animiert Höhe, Abstand nach oben und Deckkraft in Bildern; solange es
    gleitet, wächst das Blatt mit und gleitet seine Oberkante nicht zusätzlich (REQ-007).
11. Der Haushaltswechsel blendet über eine träge Kopie der alten Seite über (`crossfadeScreen`);
    die Kopie zeigt sich erst, wenn ihre eigenen Fotos gezeichnet sind (höchstens 150 ms), und
    blendet aus, sobald die Fotos der neuen Seite geladen sind (höchstens 400 ms).
12. ✕, „Abbrechen“ ohne eigene Aktion und ein Tipp neben das Blatt starten die Ausfahrt sofort als
    Web Animation und sagen es der Seite ein gezeichnetes Bild später; schließt die Seite das Blatt,
    fährt die Kopie dieselbe Bahn weiter, fragt sie erst (Entwurf), kommt das Blatt zurück. Mit
    offener Tastatur, „Bewegung reduzieren“ und auf breiten Schirmen wie bisher.

13. Runde 2: Ob die Seite das Blatt behält, entscheidet kein Zeitfenster mehr (N-07, vorher 50 ms):
    zurück kommt es nur, wenn ein anderes Fenster aufgeht (die Rückfrage), spätestens nach 1,5 s.
    Die Kopie setzt die Fahrt nach der Uhr fort, nicht nach der Zeit der Animation (diese steht
    still, solange die Seite in einem langen Durchlauf neu zeichnet; daher das Zurückspringen).
14. Mit Tastatur hält das Blatt seine Lage auf der Tastatur fest, solange es hinausgleitet (U-06),
    und das Feld gibt den Cursor sofort ab. Wie sich das Blatt beim Kommen der Tastatur verhält,
    bleibt Spec 0091 (N-16).
15. Das Tagesfenster wischt mit einer trägen Kopie des alten Tags neben dem neuen (U-33); Zeilen
    (`RowTransition`) blenden während eines Wischs nicht einzeln aus.

## Daten

Entfällt: nur Darstellung.

## Umsetzung

- [x] 1. Tests rot: Unit (`sheet-drag.test.ts`, `overlay-handy.test.tsx`, `overlay.test.tsx`,
      `photo-viewer.test.tsx`, `swipe-area.test.tsx`, `sheet-exit`), e2e
      `rundgang-uebergaenge-blaetter-0090` (AC-001–AC-003, AC-006, AC-009, AC-010, AC-012–AC-014,
      AC-016, AC-018–AC-020, AC-022)
- [x] 2. `Sheet`: Schließkurve, Wegziehen ohne Doppelbewegung, Tastatur beim Schließen, Höhen-FLIP,
      Schrittwechsel (`step`), Druck aufheben beim Ziehen (AC-001–AC-007, AC-015–AC-017, AC-023)
- [x] 3. `fadeOutCopy`: Kurve, Fingertempo, Scrollstellen übernehmen (AC-001, AC-006, AC-008)
- [x] 4. `ToastHost`: Ein- und Ausblenden, Warten auf das Blatt (AC-009–AC-011)
- [x] 5. `PhotoViewer`: Hintergrund blenden (AC-012–AC-014)
- [x] 6. `SwipeArea`: Finger folgen, gleiten, zurückfedern (AC-018–AC-020)
- [x] 7. Haushaltswechsel nach dem Blatt, Größe m (AC-021, AC-022); Schritte mit Kopf „Zurück“ in
      Posten, Artikel und Aufgabe (AC-016, AC-017)
- [x] 8. Simulator vorher/nachher (hell, dunkel, Bewegung reduzieren) unter `tmp/0090/`, Desktop
      1440 × 900; `pnpm format && pnpm check`, `node scripts/with-env.mjs pnpm build:web`
- [x] 9. Rest: `Unfold` in ⓘ und den Datumskalendern der Blätter (AC-026, AC-027),
      `crossfadeScreen` beim Haushaltswechsel (AC-021), Ausfahrt ab dem Tipp (AC-028)

- [x] 10. Runde 2: N-07, U-06 (Tastatur), U-27, U-31 (Filter und weitere Aufklapper), U-33, N-18,
      N-19 — Tests rot, Umsetzung, Simulator vorher/nachher unter `tmp/0090/r2/`

## Nachweis

- Rot zuerst: Unit-Tests (`glide`, `sheet-drag`, `overlay-transitions`, `photo-viewer`,
  `swipe-area`) ohne Umsetzung 21 rot; e2e `rundgang-uebergaenge-blaetter-0090` gegen
  `origin/develop` 5 von 5 rot, mit Umsetzung 6 von 6 grün (Handy und Desktop).
- `packages/ui`: 119 Dateien, 2018 Tests grün; `pnpm check` und `build:web` grün.
- Bestehende e2e einzeln mit `E2E_SKIP_RESET=1` grün: fokus-fenster, handy, iphone-funde,
  durchklick-1204, bedienung, ui-0031, mediengalerie-0046, kalender-serie-monat-0084, verwalten,
  luecken-0031, uebersicht-eintrag-0074, planen-0076.
- iPhone-Simulator (iPhone Air, Safari), vorher/nachher unter `tmp/0090/`: ✕ an „Neu“ gleitet
  über rund 14 Bilder statt in einem; weggezogen fliegt es weiter; Tastatur zu in „Haushalt
  wechseln“ sinkt über rund 12 Bilder; Kalender „Hinzufügen“ ✕ mit Tastatur gleitet mit;
  Toast, Bildansicht, Tagesfenster-Wischen, Schritt „Bereich“, „Bearbeiten ›“; dunkel und
  „Bewegung reduzieren“ (Blatt blendet am Platz aus). Desktop 1440 × 900 hell und dunkel:
  Dialog mittig, Deckkraft nach 106 ms 0,51, nach 300 ms weg.
- U-27 (nach Merge von 0091): Kalender „Hinzufügen“ im Simulator. Safari zeichnet nichts, während
  iOS die Tastatur bringt; eine im Tipp gestartete Einfahrt war dann schon unsichtbar abgelaufen
  (2 von 4 Versuchen erschien das Blatt fertig). Die Einfahrt startet deshalb mit dem ersten wieder
  gezeichneten Bild: danach steht das Blatt beim ersten sichtbaren Bild mitten in der Fahrt und
  steigt mit der Tastatur an seinen Platz (`tmp/0090/after-u27b.mp4`, `after-u27d.mp4`). Unit-Tests
  AC-025 rot, dann grün; e2e AC-025 grün. Am echten iPhone prüfen.
- `rundgang-uebergaenge-tastatur-0091` AC-015 schlägt auch auf `develop` (6c0a6c71) fehl, unabhängig
  von dieser Spec.
- Rest (U-31, U-37, Stillstand nach ✕), vorher/nachher unter `tmp/0090/rest/`: ✕ an „Neu“ stand
  vorher ~137 ms nach dem Tipp still, nachher bewegt es sich ~25–37 ms danach und gleitet ohne
  Halt weiter (`before-x.mp4`, `after-x.mp4`). „Anderes Datum …“ klappte vorher in einem Bild auf
  und zu, nachher über ~15 bzw. ~12 Bilder (`before-unfold.mp4`, `after-unfold.mp4`). Der
  Haushaltswechsel tauschte vorher in einem Bild, nachher blendet er über ~16 Bilder über, ohne
  leere Karte (`before-switch.mp4`, `after-switch2.mp4`). Unit-Tests `unfold`, `crossfade`,
  `overlay-transitions` (AC-028) rot, dann grün.
- Runde 2, Simulator (`tmp/0090/r2/`, Oberkante per Bildvergleich): ✕ an „Neu“ sprang vorher in
  2 von 3 Versuchen zurück (z. B. 90 → 47 → 90), nachher 4 von 4 stetig nach unten. Mit Tastatur
  stand das Blatt vorher 7 + 5 Bilder still, unten leer; nachher gleitet es vom Tipp an mit der
  Tastatur hinab. „Neu“ › Rezept: das alte Blatt blendet weg, nur ein Blatt steigt mit der Tastatur.
  Erleben › Filter › ⓘ: vorher je ein Bild, nachher ~16 bzw. ~12 Bilder. Tagesfenster: vorher leer
  und Geisterzeilen, nachher Sa und So nebeneinander über ~16 Bilder. Toast und Überblendung beginnen
  im selben Bild. Bildansicht: Foto blendet vor dem dunklen Grund aus, kein Doppelbild.
  Unit-Tests AC-029–AC-035 rot, dann grün.
- U-27 bleibt am echten iPhone zu prüfen: im Simulator fährt die Tastatur meist 1–2 Bilder vor dem
  Blatt los (Safari zeichnet beim Bringen der Tastatur nicht).
