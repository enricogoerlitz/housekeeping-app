---
status: umgesetzt
datum: 2026-12-21
---

# 0173 — Tippen bei offener Tastatur trifft

**Quelle:** UX-Review 6 (`tmp/ux-review-6/`), Paket 0173: `fenster-formulare.md` F6-01, F6-02,
F6-03, F6-08, F6-10, F6-11, F6-13; `einkauf-kalender-haushalt.md` E6-01, E6-07, E6-09, E6-11;
`seiten-chat.md` S6-01, S6-10, S6-11, S6-13. Enrico hat am 21.12.2026 alle „sollte“ und
Nice-to-have freigegeben. **Kritischer Pfad:** nein (Bedienung, keine Daten).

## Ziel

Am iPhone schreibe ich in ein Feld, rolle ein wenig und tippe dann einen Haken, einen Chip, ein
„+“ oder einen Knopf: Der erste Tipp tut, was er sagt. Nichts springt unter dem Finger weg, kein
Fenster steht über leerer Fläche, und ein zweiter Tipp trifft dasselbe Element.

## Nicht-Ziele

- Rückfragen beim Verwerfen und ruhiges Schließen in Fenstern (0174), Agent-Chat und Seiten außer
  der Entwurfskarte (0175), Sport.
- Safaris eigene Geste über der Adressleiste abschalten: Tipps dort erreichen die Seite nicht
  (kein `touchstart`); die App hält die Zone nur frei.
- Kein `opensKeyboard` an jedem Knopf; Knöpfe, die etwas öffnen, schließen oder speichern, lassen
  die Tastatur weiter gehen.

## Anforderungen

### Ursache 1: Safaris Zone über der Adressleiste (F6-01, F6-02, E6-07, S6-10)

**REQ-001 — Zone über der Adressleiste bleibt frei.** In Safari am iPhone (nicht vom
Home-Bildschirm) endet die App bei offener Tastatur 24 pt über Safaris kleiner Adressleiste. Kein
Knopf, Chip oder Feld liegt dort, wo Safari den Tipp für die Leiste nimmt. Offline: entfällt.

- AC-001: Angenommen Safari am iPhone, die Tastatur lässt 384 pt sichtbar · Wenn die App sie nimmt
  · Dann ist die Seite 360 pt hoch und ein Fenster steht 24 pt höher auf der Tastatur (Und ein
  Tipp in den Streifen unter dem Fenster trifft dessen Farbe, nicht den Hintergrund, der es schließt)
- AC-002: Angenommen die App vom Home-Bildschirm (ohne Adressleiste) · Wenn die Tastatur 384 pt
  sichtbar lässt · Dann ist die Seite 384 pt hoch
- AC-003: Angenommen Safari auf dem iPad (breiter als ein Telefon) · Wenn die Tastatur kommt ·
  Dann bleibt kein Abstand frei

### Ursache 2: Ein Tipp nimmt dem Feld den Cursor (F6-03, E6-01, F6-10)

**REQ-002 — Werte-Knöpfe lassen den Cursor im Feld.** Ein Fingertipp auf einen Auswahl-Chip,
eine Checkbox, einen Schalter, eine Zeile mit Haken, die Sterne oder das „−“/„+“ eines Zählers
ändert den Wert und lässt Cursor und Tastatur, wo sie sind, wenn ein Feld im selben Fenster (oder
auf derselben Seite) den Cursor hat. Das Fenster bewegt sich nicht; ein zweiter Tipp trifft
dasselbe Element. So verhält sich auch iOS selbst. Offline: offline vollständig.

- AC-004: Angenommen „Aufgabe anlegen“ mit dem Cursor in „Titel“ · Wenn ich den Chip „Monatlich“
  mit dem Finger tippe · Dann ist er gewählt und „Titel“ behält Cursor und Tastatur
- AC-005: Angenommen ein Feld mit Cursor · Wenn ich eine Checkbox, einen Schalter, eine Zeile mit
  Haken, einen Stern oder ein „+“ eines Zählers tippe · Dann behält das Feld den Cursor
- AC-006: Angenommen der Vorratscheck mit offenem Mengenfeld · Wenn ich in der Zeile darunter „+“
  tippe · Dann zählt es beim ersten Tipp hoch
- AC-007: Angenommen „Artikel bearbeiten“ mit dem Cursor im Synonym-Feld · Wenn ich „+“ tippe ·
  Dann steht das Synonym in der Liste und das Feld behält den Cursor
- AC-008: Angenommen ein Feld mit Cursor · Wenn ich mit der Maus klicke, einen Knopf ohne Wert
  tippe oder das Feld in einem anderen Fenster steht · Dann wandert der Fokus wie bisher

### Ursache 3: Die Seite ändert sich, bevor der Klick ankommt (S6-01)

**REQ-003 — Der Klick landet, bevor die Tastatur geht.** Verliert das Feld den Cursor, während
der Finger auf dem Bildschirm liegt oder gerade abgehoben hat, nimmt die App die Tastatur erst nach
dem Klick als gehend. Offline: entfällt.

- AC-009: Angenommen die Tastatur ist offen und der Finger liegt auf einem Knopf · Wenn das Feld
  den Cursor vor dem Klick verliert · Dann bleibt die Seite gleich hoch, bis der Klick da war
- AC-010: Angenommen der Finger hob ab und kein Klick kommt · Wenn 300 ms vergangen sind · Dann
  geht die Tastatur wie bisher
- AC-011: Angenommen der Agent-Chat mit offener Tastatur und einer Entwurfskarte · Wenn ich
  „Prüfen und einplanen“ tippe · Dann schickt der Chat die Tastatur nicht schon beim Abheben weg;
  der Knopf nimmt den Fokus und öffnet beim ersten Tipp

### Ursache 4: Ein Fenster öffnet, während die Tastatur geht (E6-11)

**REQ-004 — Fenster gleitet auch dann in Bildern.** Öffnet ein Tipp ein Fenster und schickt dabei
die Tastatur weg (Zeile der Einkaufsliste bei offenem „Was fehlt?“), fährt das Fenster in
gezeichneten Bildern (höchstens 80 pt je Bild, 0167) statt als Animation, die Safari während
seines Halts für die Tastatur unsichtbar ablaufen lässt. Offline: entfällt.

- AC-012: Angenommen die Tastatur ist offen oder gerade als gehend genommen · Wenn ein Tipp ein
  Fenster ohne Textfeld öffnet · Dann gleitet es in gezeichneten Bildern hoch, ohne Sprung

## Entscheidungen

1. Gemessen im Simulator (21.12., iPhone 18 Pro, Safari): Die Tastatur lässt 384 pt sichtbar,
   Safaris Adressleiste liegt direkt darunter, über der Hilfsleiste. Tipps bis 12 pt über dem
   sichtbaren Rand erreichen die Seite, ab 14–18 pt darüber kommt kein `touchstart` mehr, Safari
   holt die Leiste und schließt die Tastatur, das Feld behält den Cursor. 24 pt (`SAFARI_BAR_ROOM`)
   lassen 6 pt Reserve. Nur Safari am Telefon (`navigator.standalone === false`); in der
   installierten App gibt es die Leiste nicht.
2. Der Abstand steckt im Tastatur-Zustand selbst (`visibleHeight` kleiner, `inset` größer): Seite
   (`--app-height`), Fenster, Eingabezeilen und das Aufdecken des Felds folgen ohne eigene Regel.
3. F6-02 (Fenster steht 0,3–0,6 s über leerer Fläche) kam nur nach Safaris geschlucktem Tipp:
   Ohne Blur meldet Safari die Tastatur erst nach ihrem Gehen. Mit REQ-001 kommt dieser Tipp nicht
   mehr vor; ein Tipp, der die Seite erreicht, nimmt dem Feld den Cursor, und das Fenster folgt
   sofort (0167 Entsch. 4).
4. REQ-002 zentral in `keyboard.web.ts`: ein Lauscher auf `pointerdown`/`mousedown` (Capture)
   verhindert bei einem Finger (`pointerType` touch oder pen) den Fokuswechsel, wenn das Ziel in
   einem mit `KEEPS_FIELD` (`data-keeps-field`) markierten Element liegt und ein Textfeld im selben
   Fenster den Cursor hat. Markiert sind in `packages/ui`: Chips mit `selected` (Auswahl, nicht
   Aktions-Chips, die etwas öffnen könnten), `ChoiceChips`, `Checkbox`, `SwitchRow`, `ListRow` mit
   `checked`, `Stars`; `IconButton` mit `keepsField` für Zähler (Opt-in in den Zählern der
   Features). Knöpfe ohne Wert behalten das alte Verhalten: Ein Fenster, das ein Knopf öffnet,
   hätte sonst die Tastatur des alten Felds über sich.
5. E6-01: Das Mengenfeld speichert beim Blur und baut die Zeile um, während der Tipp läuft; der
   Klick fand das „+“ nicht mehr. Mit REQ-002 verliert das Feld den Cursor bei „+“ und Haken nicht
   mehr; die Menge bleibt offen, bis man „Fertig“ tippt oder woanders hin.
6. REQ-003: iOS schickt `mousedown`, `mouseup` und `click` in einem Zug nach dem `touchend`. Die
   Tastatur wurde schon nach Blur und einem `setTimeout(0)` als gehend genommen; kam der Blur aus
   dem `touchend` (Chat), lief das vor dem Klick und die Karte rückte ~70 pt. Jetzt wartet das bis
   zum Klick, höchstens 300 ms nach dem Abheben (`TAP_CLICK_MS`). Zusätzlich lässt der Chat einen
   Tipp auf einen Knopf, Link oder ein anderes Bedienelement in Ruhe: der Knopf nimmt den Fokus.
7. iOS legt den Klick eines Tipps knapp neben einem Bedienelement auf dieses. Ob der Fokus bleibt,
   entscheidet darum jedes Ereignis einzeln (`pointerdown` und `mousedown`), mit dem Zeigertyp aus
   dem `pointerdown`.
8. Der Streifen unter einem Fenster bei offener Tastatur (Fensterfarbe, `SKIRT`) nimmt Tipps an,
   solange getippt wird: Ein Tipp knapp unter dem Fenster traf sonst den Hintergrund und schloss es.
9. REQ-004: Das Fenster entscheidet beim Öffnen, ob die Tastatur offen ist (ohne Textfeld mit
   Cursor) oder schon als gehend gilt, und fährt dann wie beim Warten auf die Tastatur in Bildern
   (`byFrames`). Vorher lief die Animation auf dem Compositor, während Safari ~300 ms nichts zeichnet,
   und das Fenster stand im ersten sichtbaren Bild 200–420 pt weiter oben.

## Daten

Entfällt: nur Bedienung, keine Daten, kein Schema.

## Umsetzung

- [x] 1. Zone über Safaris Adressleiste frei, Streifen unter dem Fenster nimmt Tipps (AC-001 – AC-003)
- [x] 2. Werte-Knöpfe lassen den Cursor, Markierung in `packages/ui`, Zähler-Opt-in (AC-004 – AC-008)
- [x] 3. Tastatur geht erst nach dem Klick; Chat lässt Knöpfe in Ruhe (AC-009 – AC-011)
- [x] 4. Fenster gleitet in Bildern, wenn die Tastatur beim Öffnen geht (AC-012)
- [x] 5. Skill `mobile-sheets-keyboard` ergänzt
- [x] 6. iPhone-Simulator hell und dunkel, Befunde je 3× (wo Daten nötig: mit „R6 “, danach gelöscht)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot zuerst** (`packages/ui`, Vitest): AC-001, AC-004/005 (Lauscher, Chips, Checkbox, Schalter,
  Sterne, Zähler, `ChoiceChips`, `ListRow`), AC-009, AC-010, AC-011 rot vor der Umsetzung; danach
  einzeln rot: AC-001 Streifen unter dem Fenster, AC-004 von iOS verlegter Klick, AC-012 (zwei
  Fälle). Ausgaben in `tmp/ux-review-6/fix-0173/red-ui.txt`.
- **Simulator** (iPhone, Safari, 21.12., Bilder und Videos in `tmp/ux-review-6/fix-0173/`):

  | Befund | Ergebnis                                                                                                                  | n/m                                          |
  | ------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
  | F6-01  | „Senden“ im Feedback bei 425–427 pt beim ersten Tipp; Chips im früheren Bereich treffen                                   | 3/3 hell                                     |
  | F6-02  | kein geschluckter Tipp mehr, Fenster folgt der Tastatur sofort (Entsch. 3)                                                | mit F6-01                                    |
  | F6-03  | Einplanen „+“ zweimal hintereinander 0→2→4→6, kein Sprung, kein Fokuswechsel                                              | 3/3 hell                                     |
  | E6-01  | Vorratscheck, Mengenfeld offen: „+“ der Zeile darunter zählt, Haken schaltet                                              | 3/3 hell, 3/3 dunkel (`de601-all.png`)       |
  | E6-07  | „Artikel bearbeiten“ in der unteren Hälfte öffnet beim ersten Tipp                                                        | 1/1 hell                                     |
  | E6-11  | Fenster aus der Zeile bei offener Tastatur gleitet ≤ 80 pt je Bild, Seite dahinter ruhig (vorher 417/247/204 pt)          | 3/3 hell, 1/1 dunkel (`v/de611-1-sheet.png`) |
  | F6-10  | Synonym „+“ behält den Cursor                                                                                             | 3/3 hell                                     |
  | S6-01  | „Prüfen und einplanen“ öffnet „Vorschlag prüfen“ beim ersten Tipp                                                         | 3/3 hell                                     |
  | S6-10  | Rezept bearbeiten, Cursor in „Portionen“, Chip „Snack/Getränk/Frühstück“ direkt über der Leiste: gewählt, Tastatur bleibt | 3/3 hell (`s610-all.png`)                    |

- `pnpm format:check && pnpm check && pnpm build:web` grün.

## Offen

- **F6-08, F6-13, E6-09 (Rest, Safari):** Safari zeichnet ~300 ms nichts, während iOS die Tastatur
  holt bzw. wegnimmt. Danach holt das Fenster mit 80 pt je Bild auf; das Feld ist ~3 Bilder
  (~40 ms) verdeckt, beim Speichern steht das Fenster 96–130 ms, bevor es geht (gefüllt, kein
  leerer Streifen). Schneller ginge es nur mit größeren Sprüngen gegen die 80-pt-Regel aus 0167.
- **S6-11 (Rest):** Rezept bearbeiten › „Titel“: Die Seite steigt in einem Zug ohne Stufen und
  ohne Überschießen (`v/s611-a1-s.png`, Fühler: 521→168 pt in ~300 ms); das Feld ist dabei ~2 Bilder
  unter der Leiste. Gleiche Ursache wie F6-08.
- **S6-13 (bleibt):** WebKit meldet die neue Höhe schon am Anfang der Tastaturbewegung; die Liste
  wird 1–3 Bilder vor der Tastatur gekürzt. Der Grund darunter hat die Seitenfarbe; ohne eigene
  Schätzung der Tastaturbewegung (Regel 5 des Skills) nicht lösbar.
- **F6-11 (nicht umgesetzt):** Sterne an einem Serientermin schließen das Fenster, weil die
  Bewertung den Termin als Einzeltermin herauslöst (0079 Entsch. 5). Das Fenster offen zu halten
  braucht eine Übergabe des neuen Eintrags an vier Aufrufer (Kalender, Heute-Essen, Rückblick,
  Besuche) – eine Funktionsänderung außerhalb der zentralen Tastatur-Lösung; eigener Schritt.
- Dunkel nur mit E6-01 und E6-11 geprüft; die Lösung hängt nicht am Farbschema. Die
  Home-Bildschirm-App (ohne Adressleiste) ist durch AC-002 abgedeckt, im Simulator nicht erneut
  geklickt.
