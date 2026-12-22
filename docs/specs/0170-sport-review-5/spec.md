---
status: umgesetzt
datum: 2026-12-21
---

# 0170 — Sport: Befunde aus UX-Review 5

**Quelle:** UX-Review 5 vom 21.12.2026, Teil Sport (SP-01–SP-30) und Code-Review (F-01, F-06,
F-07, Dublette „Fenster mit Zähler neu mounten“); Enrico hat alle „sollte“ und Nice-to-have
freigegeben. **Kritischer Pfad:** nein (kein Schema, keine Rechte; Trainings schreiben wie bisher
über `save_workout` mit Offline-Warteschlange; das Löschen einer Übung bekommt nur „Rückgängig“).

## Ziel

Sport soll sich am iPhone so ruhig anfühlen wie der Rest der App: Die richtige Tastatur kommt mit
dem Tipp, nichts Getipptes geht still verloren, ein neues Training hängt nie unbemerkt an einem
fremden Termin, und Texte, Menüs und Chips passen zur Sportart und zur Person. Gelöst, wenn
Enrico die Wege aus dem Review am iPhone wiederholt und keiner der Befunde mehr auftritt.

## Nicht-Ziele

- Die zentrale Absicherung für `autoFocus` in `packages/ui` (F-04) baut Spec 0167; hier nur der
  heutige Weg (`openKeyboardNow`, `focusAfterChange`) in Sport.
- Kein neues Datenmodell, keine Migration; die Suche „nach Bedeutung“ und die KI-Anweisungen
  bleiben unverändert.
- Nicht gebaut (irrelevant laut Review): SP-31 Tab-Leiste auf der Vorlagenseite, SP-32
  Essens-Werkzeuge im Sport-Kalender.

## Anforderungen

### Tastatur und Fenster

**REQ-001 — Die richtige Tastatur kommt mit dem Tipp.** Jedes Sport-Fenster mit Cursor im ersten
Feld wird im Tipp mit `openKeyboardNow` geöffnet; Zahlenfelder bekommen gleich den Ziffernblock
(Stellvertreter-Feld mit `inputmode`). Betroffen: Satz-Blatt, „+“, Dauer, „Als Vorlage speichern“,
„Vorlage umbenennen“, „Übung hinzufügen“, „Gewicht eintragen“. Zeit-Felder („1:30“) öffnen den
Ziffernblock mit Komma; „1,30“ und „1.30“ gelten wie „1:30“. Ein Hook `useSheetOpening` ersetzt das
elfmal kopierte Muster „Fenster mit Zähler neu mounten“ und ruft auf Wunsch `openKeyboardNow`.
Quelle: SP-01, SP-02, F-01, SP-11, SP-19, SP-20 (Autofokus), Code-Review §3 D-02. Offline: offline
vollständig (reine Bedienung).

- AC-001: Angenommen ein iPhone · Wenn ich eine Satz-Zelle, „+“ oder „Dauer“ tippe · Dann
  bekommt das Stellvertreter-Feld im selben Tipp `inputmode="numeric"` (kg-Feld zuerst:
  `"decimal"`), ohne Zahlenfeld danach wieder keins
- AC-002: Angenommen Krafttraining · Wenn ich ⋯ › „Als Vorlage speichern“ oder auf der Vorlage
  „Umbenennen“ tippe · Dann ruft der Tipp `openKeyboardNow` auf und das Namensfeld hat Cursor und
  Tastatur
- AC-003: Angenommen ein Training · Wenn ich „Übung hinzufügen“ tippe · Dann kommen Fenster und
  Tastatur zusammen, Cursor in „Übung suchen“
- AC-004: Angenommen das Zeit-Feld eines Satzes · Wenn ich „1,30“ eintrage · Dann ist die Zeit
  1:30; „1,5“ bleibt ungültig mit Grund
- AC-005: Angenommen Fortschritt › Körper · Wenn ich „+“ tippe · Dann steht der Cursor im Feld
  „Gewicht in kg“ mit Ziffernblock; „Gewicht bearbeiten“ öffnet ruhig ohne Cursor

**REQ-002 — Getipptes geht nicht still verloren.** Notiz, Dauer, Satz, Vorlagen-Name und
Routen-Notiz fragen beim Schließen (✕, Abbrechen, Tipp daneben, Ziehen) „Änderungen verwerfen?“,
sobald etwas geändert ist; unverändert schließen sie sofort. Quelle: SP-03. Offline: offline
vollständig.

- AC-006: Angenommen die Routen-Notiz mit getipptem „Leiste rutschig“ · Wenn ich neben das Blatt
  tippe · Dann fragt „Änderungen verwerfen?“ und „Weiter bearbeiten“ lässt den Text stehen
- AC-007: Angenommen das Satz-Blatt ohne Eingabe · Wenn ich neben das Blatt tippe · Dann schließt
  es ohne Rückfrage

### Logik

**REQ-003 — „Mit KI ausfüllen“ liest „NxM“ passend zur Übung.** Die App liest „Bankdrücken 8x40“
selbst (nicht die KI). Bei einer Übung „Gewicht × Wdh.“ ist ein einzelnes „NxM“ ohne Einheit
Wdh. × kg, wenn M über 20 oder N über 10 liegt; sonst bleibt es N Sätze × M Wdh. (Entscheidung 6
von Spec 0135 gilt weiter für alle anderen Erfassungsarten). Quelle: SP-04. Offline: wie bisher.

- AC-008: Angenommen Bankdrücken (Gewicht × Wdh.) im Training · Wenn ich „Bankdruecken 8x40“
  eintrage · Dann entsteht 1 Satz 8 Wdh. × 40 kg
- AC-009: Angenommen Bankdrücken · Wenn ich „Bankdrücken 3x10“ eintrage · Dann entstehen 3 Sätze
  à 10 Wdh.; „Liegestütze 8x40“ (Wiederholungen) bleibt 8 Sätze à 40 Wdh.

**REQ-004 — Ein neues Training hängt nur an einem passenden Termin.** Das Start-Blatt wählt einen
Termin des Tages nur vor, wenn er gefragt ist, zur Serie gehört, seine Aktivität die Sportart hat
oder – ohne Sportart – ihr Name sie nennt („Krafttraining im Park“); ein Termin einer anderen Sportart wird nie still gewählt (online „Neuer
Termin“, offline muss man wählen). Bei „Neuer Termin“ ist eine Aktivität mit der Sportart
vorgewählt, sonst „Neue Aktivität“ mit dem Namen der Sportart. „Früheres Training“ bietet nur
Trainings bis zum gewählten Tag. Quelle: SP-05, SP-16. Offline: offline vollständig mit
vorhandenem Termin, ein neuer braucht Netz (wie bisher).

- AC-010: Angenommen heute nur der Termin „Eislaufen“ (Sportart Eislaufen) · Wenn ich
  „Krafttraining“ starte · Dann ist „Neuer Termin“ gewählt, nicht „Eislaufen“
- AC-011: Angenommen heute nur der Termin „Krafttraining im Park“ ohne Sportart · Wenn ich
  „Krafttraining“ starte · Dann ist er vorgewählt; „Eislaufen“ ohne Sportart nennt die Sportart
  nicht und wird nicht gewählt (online „Neuer Termin“)
- AC-012: Angenommen offline und heute nur „Eislaufen“ · Wenn ich „Krafttraining“ starte · Dann
  ist kein Termin gewählt und „Starten“ sagt „Wähl einen Termin“
- AC-013: Angenommen die Aktivitäten „Bouldern“ (Bouldern) und „Eislaufen“ · Wenn ich ein
  Krafttraining für gestern mit „Neuer Termin“ eintrage · Dann ist „Neue Aktivität“ mit Name
  „Krafttraining“ vorgewählt; mit einer Aktivität „McFit“ (Krafttraining) ist „McFit“ vorgewählt
- AC-014: Angenommen ein Krafttraining heute und eins vorgestern · Wenn ich eins für gestern
  eintrage · Dann bietet „Früheres Training“ nur das von vorgestern

**REQ-005 — Teilnehmende und Menüs passen zum Training.** Am gemeinsamen Training fehlt „Für Nadja
kopieren“, wenn Nadja schon dabei ist; „Zirkel-Timer“ steht nur bei Sportarten mit Übungen.
Quelle: SP-28, SP-15. Offline: offline vollständig.

- AC-015: Angenommen „R5 Boulder · mit Nadja“ · Wenn ich ⋯ öffne · Dann fehlen „Für Nadja
  kopieren“ und „Zirkel-Timer“; am Krafttraining allein stehen beide

### Ruhige Seiten

**REQ-006 — Toasts an ihrer Stelle.** Ein Toast nach dem Speichern eines Fensters erscheint erst,
wenn das Fenster weg ist, und deckt „Nächstes Mal planen“ nicht zu. Quelle: SP-06, SP-12.
Offline: offline vollständig.

- AC-016: Angenommen Körper › „+“ · Wenn ich „Eintragen“ tippe · Dann erscheint der Toast erst
  nach dem Fenster, gleich am unteren Rand
- AC-017: Angenommen „Nächstes Mal planen“ am Seitenende im Bild · Wenn ein Toast kommt · Dann
  steht er über dem Knopf

**REQ-007 — Fenster beginnen oben, Zurück wirkt sofort.** Das Zirkel-Timer-Blatt öffnet oben
(Vorlagen, Name, Runden sichtbar). Nach „Fertig“ des Zirkel-Timers geht der erste Tipp auf „‹“
zurück. Quelle: SP-07, SP-29. Offline: offline vollständig.

- AC-018: Angenommen ein Training · Wenn ich ⋯ › „Zirkel-Timer“ tippe · Dann steht „Vorlagen“
  oben im Blatt, ohne zu scrollen

**REQ-008 — Reiter wischen wie überall.** „Fortschritt“ (Übungen · Körper · Ziele) und „Übungen“
(Übungen · Geräte) wechseln am Handy mit seitlichem Wischen den Reiter, mit Nachbar-Vorschau.
Quelle: F-06. Offline: offline vollständig.

- AC-019: Angenommen Fortschritt › Übungen am Handy · Wenn ich nach links wische · Dann zeigt die
  Seite „Körper“; am letzten Reiter federt sie zurück

**REQ-009 — Mitschrift-Leuchten ohne eigene Tastatur-Uhr.** Die erste neu eingetragene Zeile
kommt ins Bild, wenn die Tastatur weg ist (`useKeyboard().open`), nur im eigenen Scrollbereich
(`revealInScrollParent`); „1 Wert prüfen“ setzt nur den Cursor, das Aufdecken macht die
Tastatur-Engine. Quelle: F-07. Offline: offline vollständig.

- AC-020: Angenommen „Mit KI ausfüllen“ mit offener Tastatur · Wenn „Eintragen“ die Tastatur
  schließt · Dann scrollt die Seite einmal, nachdem die Tastatur weg ist

**REQ-010 — Start-Blatt und Löschen ohne Sprung.** Die Sportart-Chips bleiben beim Wählen, wo sie
sind; „Jetzt starten“ an der Vorlage heißt „Starten …“, weil es das Start-Blatt öffnet. Nach dem
Löschen eines Trainings erscheint nie „Training nicht gefunden“. Die Lösch-Rückfrage nennt den
Termin, der bleibt. „Zuletzt geändert von …“ steht am Seitenende, damit nichts nachrutscht.
Quelle: SP-08, SP-17, SP-23, SP-10, SP-27, SP-13. Offline: offline vollständig.

- AC-021: Angenommen die Vorlage „R5 Gestern“ · Wenn ich sie sehe · Dann heißt der Knopf
  „Starten …“
- AC-022: Angenommen ein Training am Termin „Bouldern“ ohne weiteres Training · Wenn ich „Training
  löschen“ tippe · Dann sagt die Rückfrage „Der Termin „Bouldern“ bleibt im Kalender.“
- AC-023: Angenommen die Seite eines Trainings · Wenn ich es lösche · Dann kommt kein Bild „Training
  nicht gefunden“ und die Seite geht zurück

### Texte und Formulare

**REQ-011 — Texte passen zu Sportart und Person.** Namens-Platzhalter je Sportart (Krafttraining
„z. B. Oberkörper“, sonst „z. B. Feierabend“), „bekommt dieselben Übungen“ nur bei Sportarten mit
Übungen, Lösch-Rückfrage ohne „Übungen, Sätze“ bei Laufen/Bouldern, „deiner ersten Route“ nur am
eigenen Training. Quelle: SP-15. Offline: offline vollständig.

- AC-024: Angenommen ein Lauf · Wenn ich „Training löschen“ tippe · Dann sagt die Rückfrage „Mit
  allen Werten und Notizen.“
- AC-025: Angenommen Nadjas Boulder-Training, Enrico schaut · Wenn es keine Route hat · Dann steht
  „Noch keine Route.“

**REQ-012 — Gleiche Tage-Chips.** Gewicht, „Für … kopieren“ und Start-Blatt zeigen die Tage gleich:
„Heute“, „Morgen“/„Gestern“ (wo erlaubt), dann „Datum …“. Quelle: SP-14. Offline: wie bisher.

- AC-026: Angenommen „Gewicht eintragen“ · Wenn ich die Tage sehe · Dann stehen „Heute“,
  „Gestern“, „Datum …“ in dieser Reihenfolge

**REQ-013 — Termin-Fenster und Heute-Karte eindeutig.** Im Termin-Fenster gibt es zu meinem
Training einen Weg (die Zeile), kein zusätzliches „Mein Training öffnen“; ein heutiges Training
heißt dort „heute“, nicht „fertig“. Die Heute-Karte bricht keine Zahl von ihrem Wort. Quelle:
SP-22, SP-30. Offline: offline vollständig.

- AC-027: Angenommen mein heutiges Training mit einem gemachten Satz am Termin · Wenn ich das
  Termin-Fenster öffne · Dann trägt die Zeile „heute“ und es gibt keinen Knopf „Mein Training
  öffnen“; gestern gemachte tragen weiter „fertig“
- AC-030: Angenommen die Heute-Karte „R5 Kraft“ · Wenn die Zeile „Enrico · heute · 1 Übung“ eng
  wird · Dann bricht sie nie zwischen „1“ und „Übung“ (geschütztes Leerzeichen, auch in Vorlagen)

**REQ-014 — Gewicht, Ziele, Übungen.** „Gewicht bearbeiten“ hat „Speichern“ erst nach einer
Änderung; der Wert steht nicht doppelt als Karte und Zeile. Am Handy steht „Alle ▾“ mit Abstand
über den Zeitraum-Chips bzw. „AKTIV“. Übung löschen bietet „Rückgängig“. Quelle: SP-20, SP-21,
SP-26.
Offline: wie bisher (Gewicht, Ziele, Übungen nur online).

- AC-028: Angenommen ein Gewichtseintrag · Wenn ich „Gewicht bearbeiten“ öffne · Dann ist
  „Speichern“ aus, bis ich einen Wert ändere
- AC-029: Angenommen die Übung „R5 Testuebung“ · Wenn ich sie lösche · Dann bietet der Toast
  „Rückgängig“, das sie wiederherstellt

**REQ-015 — Geprüft ohne Änderung.** SP-08, SP-09, SP-29 ließen sich im Simulator nicht
nachstellen; SP-18, SP-24, SP-25 und Knöpfe in Leerzuständen (Teil von SP-20) bleiben aus den
Gründen unter Entscheidungen 7–10. Quelle: SP-08, SP-09, SP-18, SP-20, SP-24, SP-25, SP-29.

## Entscheidungen

1. SP-04 ist die Regel der App (`parseCaptureLine`), nicht die KI: Die Regel bekommt die
   Erfassungsart der Übung, an der die Zeile landet; Schwellen 20 Wdh. und 10 Sätze, weil mehr
   Wiederholungen bzw. Sätze bei Gewichtsübungen kaum vorkommen. Ergänzt Spec 0135, Entscheidung 6.
2. SP-05: ersetzt Spec 0158, Entscheidung 7 („der einzige Termin des Tages“) für Termine einer
   anderen Sportart. Ohne passenden Termin online „Neuer Termin“ mit „Neue Aktivität“ namens wie die
   Sportart; so entsteht die passende Aktivität einmal und ist danach vorgewählt.
3. SP-11: Safari kennt keine Ziffern-mit-Doppelpunkt-Tastatur; der Ziffernblock mit Komma plus
   „1,30“ = „1:30“ ist der kürzeste Weg, auch auf Android.
4. SP-27: Der Termin wird nicht mitgelöscht (er kann geplant gewesen sein, Löschen ist kritisch);
   die Rückfrage sagt, dass er bleibt.
5. SP-22: Ein heutiges Training kann noch laufen, darum „heute“ statt „fertig“; gestern und früher
   bleibt „fertig“.
6. `useSheetOpening` liegt in `features/sport` (die Dublette gibt es nur dort); 0167 kann ihn
   später nach `features/shell` heben.
7. SP-25 (Aufbau der Verwerfen-Rückfrage) ist der gemeinsame Fensterkopf in
   `features/shell`/`packages/ui` und gehört zu Spec 0167/0171; hier nicht geändert. SP-08 (Fenster
   nach ✓) und SP-09 (später Versatz, vermutlich Safari) traten im Simulator nicht auf (je 1×),
   SP-29 (erster Zurück-Tipp nach „Fertig“) auch nicht (1×): nicht geändert.
8. SP-18 bleibt: Die Übungs-Auswahl hat „„…“ anlegen“ im festen Kopf, die Treffer per Wortteil
   („estue“ in „Liegestütze“) sind die gemeinsame Suchregel aus Spec 0005.
9. SP-20, Knöpfe im Leerzustand: Spec 0152, AC-006 (S-13) legt „Gewicht eintragen“ und „Ziel
   setzen“ nur in den Kopf; darum kein zweiter Knopf. Doppelt (Karte und Zeile) ist behoben: Bei
   einem einzigen Eintrag ist die Karte selbst der Weg zu „Gewicht bearbeiten“.
10. SP-21: Körper filtert weiter mit Personen-Chips, weil Körperdaten je Person gelten und „Alle“ dort
    nichts zeigt; Übungen und Ziele behalten „Alle ▾“. Die Chip-Reihen haben ihre Überschriften
    („ÜBUNGEN“, Abschnittstitel); gebaut ist der Abstand. SP-24 bleibt wie in Spec 0161 gebaut
    (Notiz über ⋯, mit Verwerfen-Rückfrage); im Simulator nicht nachgestellt (kein Boulder-Training).
11. SP-07: Ursache ist die Fokusfalle von react-native-web. Das Menü gibt nach dem Ausblenden den
    Fokus an ⋯ zurück; die Falle fokussiert dann das erste Element des Fensters und, weil das schon
    den Fokus hatte, das letzte (den Ton-Schalter) – das Fenster scrollt ans Ende. Das Zirkel-Blatt
    nimmt beim Öffnen selbst ruhig den Fokus (`preventScroll`). Eine zentrale Lösung für alle
    Fenster ohne Feld, die aus einem Menü öffnen, gehört zur Absicherung von Spec 0167.
12. SP-17: Der gewählte Chip in `packages/ui` behält seinen 1-px-Rand (nur in seiner Farbe), damit
    sich beim Wählen nichts verschiebt; Chips mit Ton bleiben randlos.
13. SP-23: Der Knopf heißt „Starten …“ (Auslassungspunkte: es folgt ein Blatt).
14. AC-015 ersetzt Spec 0143, AC-012, im Teil „Für Nadja kopieren“ am gemeinsamen Training, und
    Spec 0143, AC-010, am gemeinsamen Plan: wer schon dabei ist, bekommt keine Kopie. „Für mich
    kopieren“ prüft die e2e jetzt an einem Plan ohne Nadja.
15. REQ-004: Mit mehreren Terminen des Tages, keiner von der Sportart, wählt das Start-Blatt wie
    bisher keinen vor (Spec 0158, Entscheidung 7); die e2e wählen dann selbst (`chooseTermin`).

## Daten

Keine Schema-Änderung. Gelesen und geschrieben wie bisher; „Rückgängig“ beim Übung-Löschen ist
das übliche `snapshot()` (fügt die Übung mit ihrer Id wieder ein; kein Fremdschlüssel verweist auf
`exercises`).

## Umsetzung

- [x] 1. Core rot zuerst: `entryChoiceDefault`, `defaultEntryActivity`, `earlierTrainings` bis zum
      Tag, `parseDuration` mit Komma, Capture „NxM“ je Erfassungsart, `trainingAtEntryLabel`,
      Zähler mit geschütztem Leerzeichen (AC-004, AC-008–AC-014, AC-027, AC-030)
- [x] 2. `openKeyboardNow({ inputMode })` in `packages/ui` mit Test (AC-001); Chip-Rand (SP-17)
- [x] 3. `useSheetOpening` und F-01 in Sport (AC-001–AC-003, AC-005)
- [x] 4. Verwerfen-Rückfrage in Notiz, Dauer, Satz, Vorlagen-Name (AC-006, AC-007)
- [x] 5. Toasts, Zirkel-Timer, Reiter wischen, Mitschrift-Leuchten (AC-016–AC-020)
- [x] 6. Texte, Menüs, Tage-Chips, Termin-Fenster, Gewicht, Ziele, Übung „Rückgängig“ (AC-015,
      AC-021–AC-029)
- [x] 7. e2e angepasst (0136, 0143: „heute“; 0158: Zeile statt „Mein Training öffnen“), nur
      typgeprüft
- [x] 8. Selbsttest iPhone-Simulator hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot zuerst** (in `tmp/ux-review-5/fix-0170/`, git-ignoriert): `red-core.txt` (9 von 11 rot),
  `red-ui.txt` (`inputmode`), `red-ui-chip.txt` (erwartet 1 px, war 0 px), `red-api.txt`
  („undo is not a function“), `red-core-ac030.txt` (2 rot).
- **Grün:** `pnpm format:check`, `pnpm check` (core 3891, api 1497, ui 2383 Tests, Lint, Typen,
  knip) und `pnpm build:web` lokal grün; e2e-Dateien nur typgeprüft (keine volle Suite).
- **iPhone-Simulator** (Safari, Sport auf Port 8104), Bilder in `tmp/ux-review-5/fix-0170/`:
  Ziffernblock im ersten Bild am Satz (`strip-c01-satz.png`, hell `strip-l-satz.png`) und an
  „Gewicht eintragen“ mit Komma und Tagen „Heute · Gestern · Datum …“ (`strip-k.png`);
  „Änderungen verwerfen?“ am Satz dunkel und hell (`c03-s.png`, `l05-s.png`); Zirkel-Timer vorher
  ans Ende gescrollt (`strip-z02.png`), danach 3/3 oben dunkel (`strip-z1-after.png`) und hell
  (`strip-l12-d03.png`); „Bankdruecken 8x40“ → 1 Satz 8 × 40 kg, Toast über „Nächstes Mal planen“
  (`l11-s.png`); Termin-Fenster „… · R5 Kraft · heute“ ohne „Mein Training öffnen“ (`l07-s.png`);
  Lösch-Rückfrage mit Termin (`strip-l12-d03.png`) und Löschen ohne „nicht gefunden“
  (`strip-delete.png`); Gewicht-Toast nach dem Fenster, Karte ohne doppelte Zeile, „Speichern“
  aus bis zur Änderung (`strip-weight-toast.png`, `k40-s.png`); Wischen Fortschritt und Übungen
  (`strip-w.png`, `strip-w2.png`); Abstand „Alle ▾“ (`strip-g-before.png`/`strip-g-after.png`);
  Start-Blatt „Neuer Termin“ statt „Eislaufen“, Chips ohne Sprung (`a04`, `a07`, `a08`);
  „Übung hinzufügen“ mit Tastatur (`strip-b01`).
- **Nicht im Simulator geprüft:** SP-02 (Vorlagen-Name), SP-11 (Zeit-Feld) und SP-26 (Übung
  „Rückgängig“) – durch Unit-Tests belegt (`keyboard-proxy.test.tsx`, `review-0170.test.ts`,
  `commands-sport-catalog.backend.test.ts`).
- Testdaten „R5 Kraft“ und das Gewicht 82,4 kg wieder gelöscht; lokale Datenbank nicht
  zurückgesetzt.
