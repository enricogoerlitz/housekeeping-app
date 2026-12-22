---
status: umgesetzt
datum: 2026-12-23
---

# 0208 — Haushalt, Kalender, Desktop (Review 13)

**Quelle:** Review 13, Befunde L13-01, L13-05, L13-06, L13-07, L13-10 (`tmp/ux-review-13/alltag.md`),
D13-01, D13-04 (`desktop.md`), Y13-02, Y13-04 (`barrierefreiheit.md`), A13-03
(`android-chrome.md`), Z13-05 (`zwei-personen.md`). Enrico hat alle „sollte“ und „nice-to-have“
freigegeben; Fragen ohne kritischen Pfad entscheide ich selbst. **Kritischer Pfad:** nein. Der
Haushaltswechsel (L13-01) ändert nur, welcher eigene Haushalt angezeigt wird; gelesen, geschrieben
und gelöscht wird nichts anders, RLS bleibt unberührt.

## Ziel

Wer den Haushalt wechselt, bleibt im neuen Haushalt, auch wenn in einem anderen Tab noch ein Rezept
des alten offen war. Im Wochenkalender brechen Titel nie mehr mitten im Wort; was nicht passt,
endet mit „…“. Am Desktop schließen Escape und Zurück auch die Ansicht rechts in Haushalt und
Reisetaschen. Dazu kleine Lücken: Wortwahl bei Rezepten, wer gekocht hat, „Haushalt anlegen“ mit
Rückmeldung, Vorschläge nur für freie Abende, Chips und Tooltips mit der Tastatur, die
Wochenleiste bei großer Schrift und „Du kochst“.

## Nicht-Ziele

- Aufgaben selbst (`packages/core/src/chores.ts`, Aufgabenfenster): Feature-Spec 0206, Befunde
  Z13-01, L13-02, D13-05, L13-09 kommen als 0211. Hier nur die Ebene rechts in `chores-screen.tsx`.
- Liste und Einkaufsmodus (0207), Fenster schließen und Kochmodus (0209), KI-Agent (0210).
- Z13-05, Teil 1 und 2 („Nadja hat den Einkauf beendet“, „Nadja hat das Rezept zwischendurch
  geändert“): Grenze, siehe Entscheidung 9.
- Keine e2e-Tests (Auftrag bis zum Release). Kein Simulator in diesem Paket.

## Anforderungen

### Haushalt

**REQ-001 — Ein Wechsel bleibt.** Eine Seite, die ein Rezept, Restaurant, eine Aktivität, einen
Markt, eine Reisetasche oder ein Fenster des bisherigen Haushalts zeigte, schaltet nach dem Wechsel
nicht zurück. Eine solche Seite im Tab-Stapel geht zurück auf die Liste; ein Fenster in der Adresse
geht still zu. Ein Link auf etwas eines anderen eigenen Haushalts wechselt weiter dorthin (Spec
0019, AC-051). Quelle: L13-01. Offline: offline vollständig (der Wechsel ist lokal).

- AC-001: Angenommen „Lasagne“ ist in Erleben offen (Haushalt A) · Wenn ich in der Übersicht zu B
  wechsle · Dann ist B aktiv Und es heißt „Du bist jetzt in „B““
- AC-002: Angenommen derselbe Wechsel · Wenn ich danach Erleben öffne · Dann steht dort die Liste
  von B, nicht „Lasagne“
- AC-003 (Rand): Angenommen A ist aktiv · Wenn ich einen Link auf ein Rezept von B öffne · Dann
  wechselt die App nach B (wie bisher)

**REQ-002 — „Haushalt anlegen“ antwortet.** Während des Anlegens heißt der Knopf „Wird angelegt
…“; danach ist der neue Haushalt aktiv und der Hinweis sagt „Haushalt „…“ angelegt – du bist jetzt
dort“. Quelle: L13-07. Offline: nur online (wie bisher).

- AC-004: Angenommen ich lege „F0208 WG“ an · Während der Server antwortet · Dann heißt der Knopf
  „Wird angelegt …“ Und danach ist „F0208 WG“ aktiv mit dem Hinweis

### Kalender

**REQ-003 — Kalendertitel brechen nicht im Wort.** Ein Eintrag im Wochenkalender, in dem ein Wort
nicht in die Spalte passt, zeigt die ganzen Wörter davor in ihren Zeilen; das zu breite Wort steht
in der nächsten Zeile und endet mit „…“, danach kommt nichts mehr. Der Rest eines Worts beginnt
nie eine Zeile. Was Spec 0205, REQ-014 wollte, bleibt: kurze Titel werden nicht Buchstabe für
Buchstabe gebrochen, und schon das erste Wort zu breit heißt eine Zeile mit „…“. Quelle: D13-01
(Rückschritt aus 0205). Offline: offline vollständig.

- AC-005: Angenommen „Eislaufen (Hohenschönhausen)“ in einer Spalte, in die „(Hohenschönhausen)“
  nicht passt · Dann steht „Eislaufen“ in Zeile 1 und „(Hohensch…“ in Zeile 2 Und es gibt keine
  Zeile 3
- AC-006: Angenommen „Fenster Wohnzimmer“ oder „R12L Staubsaugen“ bei 1280 px · Dann beginnt keine
  Zeile mit einem Wortrest („er“, „en“)
- AC-007: Angenommen vier Zeilen Platz und „Reste von Mango-Curry“ · Dann bricht es nach
  „Mango-“ wie bisher, ohne „…“
- AC-008 (Rand): Spec 0205, AC-023 und AC-024 gelten für Karten mit zwei Zeilen unverändert

**REQ-004 — Vorschläge nur, wo noch Platz ist.** „Vorschläge für Freitagabend“ erscheinen im
Fenster „Hinzufügen“ nur, wenn an diesem Abend noch kein Gericht, Restaurant, Freitext oder Rest
steht (dieselbe Regel wie „Was kochen wir?“). Reste eines Gerichts, das schon als Rest eingeplant
ist, stehen hinter den anderen und sagen „schon als Rest geplant“. Quelle: L13-10. Offline:
offline lesend.

- AC-009: Angenommen Freitagabend ist „Pizza“ geplant · Wenn ich am Freitag „Hinzufügen“ öffne ·
  Dann gibt es keine „Vorschläge für Freitagabend“
- AC-010: Angenommen „Chili“ (Di) hat schon „Reste von Chili“ am Mi · Wenn ich für Fr Reste suche
  · Dann steht „Reste von Chili“ nach den anderen Resten mit „schon als Rest geplant“

### Rezepte

**REQ-005 — Rezepte sagen „gekocht“.** Unter „Gekocht“ einer Rezeptseite heißt eine Bewertung
„Gekocht am Di 22.12. · ★ 3,5“ statt „Besuch am …“, der heutige Tag „heute“ statt „heute
geplant“, und der Knopf am Tag „Kommentar zum Tag“, damit er sich von „Kommentar schreiben“ am
Rezept unterscheidet. Restaurants und Aktivitäten bleiben bei „Besuch am …“ und „heute geplant“.
Quelle: L13-05. Offline: offline vollständig.

- AC-011: Angenommen Enrico bewertet „Lasagne“ vom Di 22.12. mit Kommentar · Dann steht unter
  den Kommentaren „Gekocht am Di 22.12.“
- AC-012: Angenommen „Brooklyn Burger Bar“ mit Besuchsbewertung · Dann bleibt es „Besuch am …“

**REQ-006 — Wer im Kochmodus fertig wird, hat gekocht.** „Heute gekocht eintragen“ trägt die
Person, die den Kochmodus beendet, als „Wer kocht?“ ein. Quelle: L13-06. Offline: nur online (wie
das Eintragen).

- AC-013: Angenommen Enrico kocht „Lasagne“ im Kochmodus · Wenn er „Fertig“ → „Eintragen“ tippt ·
  Dann steht am neuen Eintrag „Enrico kocht“

**REQ-007 — „Du kochst“.** Auf der Übersicht steht unter dem eigenen Gericht „Du kochst“, unter dem
der anderen „Nadja kocht“. Quelle: Z13-05 (Teil 3). Offline: offline vollständig.

- AC-014: Angenommen Enrico ist als Koch der „Lasagne“ eingetragen · Dann sieht Enrico „Du kochst“
  Und Nadja „Enrico kocht“

### Desktop und Tastatur

**REQ-008 — Haushalt und Reisetaschen: die Ansicht rechts ist eine Ebene.** In Haushalt „Alle“
und „Verlauf“ und in Reisetaschen schließen Escape und Zurück die gewählte Aufgabe, den Eintrag
oder die Tasche rechts wie ✕ (wie Spec 0203, REQ-008); Haushalt bzw. Reisetaschen bleiben offen,
und der Fokus geht zurück zur Zeile. Quelle: D13-04. Offline: unabhängig.

- AC-015: Angenommen „F0208 Aufgabe“ rechts in Haushalt „Alle“ · Wenn Escape oder Zurück · Dann ist
  sie zu Und Haushalt bleibt Und der Fokus steht auf ihrer Zeile
- AC-016: Angenommen eine gewählte Reisetasche rechts · Wenn Zurück · Dann steht wieder die erste
  Tasche rechts Und Reisetaschen bleibt

**REQ-009 — Ein Chip mit Fokus steht ganz im Bild.** Geht die Tastatur in einer Chip-Zeile mit
Pfeilen auf einen Chip, rückt die Zeile so, dass er ganz und frei von Pfeil und Rand steht. Die
Pfeile „Weitere Filter“ und „Vorige Filter“ sind kein Tab-Stopp (die Maus braucht sie, die Tastatur
nicht). Quelle: Y13-02. Offline: unabhängig.

- AC-017: Angenommen `/artikel` bei 1024 px · Wenn ich mit Tab auf „Ähnliche Namen“ gehe · Dann
  steht der Chip ganz sichtbar links vom Pfeil
- AC-018: Angenommen dieselbe Zeile · Wenn ich nach dem letzten Chip Tab drücke · Dann kommt kein
  Pfeil als Tab-Stopp

**REQ-010 — Escape blendet einen Tooltip aus.** Ein Tooltip eines Symbolknopfs oder einer
gekürzten Zeile geht mit Escape weg, ohne dass die Maus sich bewegt; dieses Escape schließt sonst
nichts. Quelle: Y13-04 (WCAG 1.4.13). Offline: unabhängig.

- AC-019: Angenommen der Tooltip „Als Favorit markieren“ steht · Wenn Escape · Dann ist er weg Und
  die Ansicht rechts bleibt offen

### Schmal und große Schrift

**REQ-011 — Wochenleiste und Haushaltsname passen.** Unter 360 px Breite zeigt die Wochenleiste
der Übersicht den Zeitraum kurz („21.–27.12.“), sodass „‹“ und „›“ ganz zu treffen sind; der
Haushaltsname über dem Datum endet mit „…“, statt unter die Glocke zu laufen. Quelle: A13-03.
Offline: offline vollständig.

- AC-020: Angenommen 277 px Breite · Dann liegt „›“ ganz im Bild Und der Zeitraum heißt
  „21.–27.12.“
- AC-021: Angenommen 277 px und „Enrico & Nadja“ · Dann endet der Name vor der Glocke

## Entscheidungen

1. L13-01: `useAddressedId` merkt sich je Seite, ob die Id im aktiven Haushalt schon gezeigt wurde.
   Wechselt danach der Haushalt unter ihr, heißt das „verlassen“: kein Rückwechsel, kein Hinweis.
   Seiten im Stapel (Rezept, Restaurant, Aktivität, Markt, Reisetasche) gehen auf die Liste
   zurück; Fenster aus der Adresse (Aufgabe, Eintrag, Artikel, Reise) zeigen nichts. Ein frisch
   geöffneter Link wechselt weiter (AC-003). So wie der KI-Agent seit Spec 0075 seinen Chat beim
   Wechsel verlässt.
2. L13-07: Das Anlegen selbst war im Review 30–50 s langsam, vermutlich wegen der Last; die Dauer
   ändere ich nicht. Der Hinweis nach dem Anlegen kommt jetzt nach dem Wechsel und nennt beides.
   Ersetzt den Hinweistext aus Spec 0171, REQ-001 nur für das Anlegen.
3. D13-01: Die Teilung aus Spec 0205 wird von einer Zeile auf alle Zeilen des Titels erweitert
   (`titleLines` in `title-fit.ts`): ganze Wörter (und Teile bis zu einem Bindestrich) füllen die
   Zeilen; das erste Stück, das allein nicht passt, steht in der letzten Zeile und wird mit „…“
   gekürzt. Gemessen ohne Bindestrich-Überhang, weil ein gekürzter Titel keinen hat. Spec 0205,
   AC-023/024 bleiben.
4. L13-10, Teil 1 („Kichererbsen-Eintopf“ morgen geplant und vorgeschlagen): nach Regel. Spec
   0063, AC-004 schließt nur Gerichte aus, die innerhalb von 7 Tagen um den Abend geplant sind;
   die Abende im Beleg (`a08`: Do 31.12., Sa 2.1.) liegen 8 und 10 Tage nach dem 23.12. Keine
   Änderung.
5. L13-10, Teil 2: dieselbe Regel wie `freeEvenings` (Rezept, Restaurant, Freitext, Rest belegen;
   Aktivitäten nicht). Ergänzt Spec 0063, REQ-005.
6. L13-10, Teil 3: Reste eines Gerichts dürfen mehrfach gegessen werden (großer Topf), deshalb
   bleiben sie angeboten, nur hinten und mit Hinweis. Ergänzt Spec 0021, REQ-011.
7. L13-05: „heute“ statt „heute geplant“ nur bei Rezepten; bei Restaurant und Aktivität bleibt
   Spec 0187, REQ-009 (ein Termin heute kann noch kommen).
8. L13-06: Koch ist die angemeldete Person, auch wenn sie nicht mitisst.
9. Z13-05, Teil 1 und 2: Grenze. Wer einen Einkauf beendet, speichert die Datenbank nicht (der Gang
   wird beim Beenden gelöscht), und Rezepte haben kein `updated_by`. Beides hieße neue Spalten
   (Migration, Sync) für einen nice-to-have-Hinweis; nicht gebaut.
10. Y13-02: Die Pfeile bleiben für Screenreader Knöpfe, sind aber kein Tab-Stopp (`focusable`
    falsch); der Abstand beim Hineinrücken ist Pfeilbreite plus Rand statt nur der Blende.
11. Y13-04: Nur Escape. „Hoverbar“ (Maus auf den Tooltip) baue ich nicht: der Tooltip wiederholt nur
    den Namen des Knopfs, und die Maus verdeckt nichts, das man lesen müsste.
12. A13-03: Grenze 360 px Fensterbreite (Android mit großer Schrift macht die CSS-Breite kleiner);
    darunter die kurze Form. Der Zeitraum für Screenreader bleibt lang.
13. D13-04: Bei der Aufgabe und beim Verlaufseintrag rechts geht der Fokus beim Öffnen auf die
    Überschrift, nicht auf ✕: das ✕ sitzt im Aufgabenfenster (`chore-sheet.tsx`), das 0206 gerade
    umbaut. Nachziehen in 0211.
14. L13-01 am Desktop: Kam die Rezeptseite über einen Link mit `?id=` auf die Liste, bleibt nach
    dem Zurückspringen `/erleben?id=…` in der Adresse stehen. Die Id gehört zum alten Haushalt und
    zeigt nichts; harmlos, nicht behandelt.
15. L13-05 ändert für Rezepte den Text aus Spec 0187, REQ-009 („heute geplant“ → „heute“) und den
    Kommentar-Kopf aus Spec 0098 („Besuch am“ → „Gekocht am“); L13-07 den Hinweis aus Spec 0171.

## Daten

Entfällt: nichts wird anders gelesen, geschrieben oder gelöscht. „Wer kocht?“ (REQ-006) nutzt das
vorhandene Feld `cook_id` beim Anlegen des Eintrags.

## Umsetzung

- [x] 1. REQ-003 (AC-005 bis AC-008)
- [x] 2. REQ-001 (AC-001 bis AC-003)
- [x] 3. REQ-002, REQ-005, REQ-006, REQ-007 (AC-004, AC-011 bis AC-014)
- [x] 4. REQ-004 (AC-009, AC-010)
- [x] 5. REQ-008, REQ-009, REQ-010, REQ-011 (AC-015 bis AC-021)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; Playwright Chromium und WebKit, hell und
      dunkel, Telefon und Desktop

## Nachweis

Rot vorher (Logs in `tmp/ux-review-13/fix-0208/red/`): `ui-title-lines.log` (7 rot),
`ui-a11y-0208.log` (4 rot), `core-suggestions-leftovers.log` (3 rot), `core-comments.log`,
`core-overview.log`, `app-node.log` (AC-001, AC-003, AC-013); im Browser `l01-browser-before.log`
(Telefon: „Wechseln hat nicht geklappt“) und `l01-desktop-before.log` (Desktop: springt zurück).

Grün danach, Playwright gegen den eigenen Dev-Server:

| Befund | Prüfung                                                                   | Läufe |
| ------ | ------------------------------------------------------------------------- | ----- |
| L13-01 | Telefon und Desktop: Wechsel auf „Test“ über offenem Rezept bleibt        | 4/4   |
| L13-01 | AC-003: Link auf ein Rezept des anderen Haushalts wechselt weiter         | 1/1   |
| D13-01 | Woche 1280/1440/1600/1920 px, hell Chromium, dunkel WebKit: 0 Wortbrüche  | 8/8   |
| D13-04 | Alle, Verlauf, Reisetaschen: Escape/Zurück schließen rechts, Fokus zurück | 2/2   |
| Y13-04 | Tooltip: Escape blendet aus                                               | 2/2   |
| Y13-02 | Pfeile tabindex -1; Chip per Tab ganz sichtbar                            | 2/2   |
| A13-03 | 277–412 px: „›“ ganz, kurzer Zeitraum unter 360 px, Haushaltsname mit „…“ | 10/10 |
| L13-07 | „Wird angelegt …“, Hinweis „… angelegt – du bist jetzt dort“              | 1/1   |
| L13-06 | Kochmodus „Fertig“ › Eintragen: `cook_id` = Enrico; Übersicht „Du kochst“ | 1/1   |
| L13-05 | Rezeptseite: „heute“, „Kommentar zum Tag“, „Gekocht am Mi 23.12.“         | 1/1   |
| L13-10 | Do 24.12. belegt: keine Vorschläge; Fr 25.12. frei: „Vorschläge für …“    | 2/2   |

Testdaten (Haushalt „F0208 WG“, Eintrag Lasagne 23.12. mit Bewertung) danach gelöscht. Wegen hoher
Last keine Zeitmessung.
