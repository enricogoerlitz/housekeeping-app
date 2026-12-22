---
status: umgesetzt
datum: 2026-12-22
---

# 0178 — Getipptes geht nicht verloren, Hinweise und Fenster am Platz

**Quelle:** UX-Review 7 vom 22.12.2026, Paket 0178 (`tmp/ux-review-7/PAKETE.md`): sollte F7-02,
E7-06; Nice-to-have S7-05, S7-06, S7-07, S7-08, F7-08, E7-11, F7-09, F7-11, F7-12, F7-13, E7-09.
Enrico hat alle „sollte“ und Nice-to-have freigegeben. **Kritischer Pfad:** nein (keine Tabelle,
kein Sync; nur Fenster, Hinweise und Speichern über bestehende Wege).

## Ziel

Was man getippt hat – eine Notiz am Termin, ein Synonym, ein Kommentar – geht nicht mehr still
verloren: Es wird mitgespeichert, bleibt stehen oder das Fenster fragt. Hinweise unten liegen nie
auf dem nächsten Knopf, auch nicht in Fenstern und nicht bei offener Tastatur. Fenster, Menüs und
neue Seiten erscheinen dort, wo sie bleiben, statt zu springen oder übereinander zu gleiten.

## Nicht-Ziele

- Nichts an Tippen, Fokus und Gleiten der Tastatur in `packages/ui` (Pakete 0176, 0177); hier nur
  die Platzwahl der Hinweise und der Menüs.
- Nichts in Sport (`features/sport/**`).
- Kein Entwurf, der ein Neuladen der App übersteht: getippte Kommentare bleiben nur, solange die
  App offen ist.

## Anforderungen

### Getipptes bleibt

**REQ-001 — Sterne nehmen die offene Notiz mit.** Steht im Fenster eines Serientermins eine
geänderte, noch nicht gespeicherte Notiz, speichern die Sterne erst die Notiz, dann die Bewertung;
der Eintrag, der dabei entsteht, trägt sie. Quelle: F7-02. Offline: nur online (Bewerten braucht
Netz).

- AC-001: Angenommen der Serientermin „R7c Lauf“ mit getippter Notiz „R7c Notiz zwei“, nicht
  gespeichert · Wenn ich den vierten Stern tippe · Dann schließt das Fenster und der Besuch zeigt
  „★ 4“ und „R7c Notiz zwei“
- AC-002: Angenommen dieselbe Lage · Wenn das Speichern der Notiz scheitert · Dann bleibt das
  Fenster offen, die Notiz steht noch im Feld, es gibt keine Bewertung und einen Hinweis mit dem
  Fehler

**REQ-002 — Ein getipptes Synonym geht nicht still.** Im Artikel-Editor nimmt „Fertig“ ein
getipptes, nicht mit „+“ hinzugefügtes Synonym mit; „Abbrechen“, ✕ und „Zurück zum Posten“
fragen „Änderungen verwerfen?“. Quelle: E7-06. Offline: nur online.

- AC-003: Angenommen „Artikel bearbeiten“ von „R7c Apfel“ mit „R7c Brause“ im Feld „Synonym
  hinzufügen“ · Wenn ich „Fertig“ tippe · Dann hat der Artikel das Synonym „R7c Brause“
- AC-004: Angenommen „R7c Limo“ im Feld, nicht hinzugefügt · Wenn ich „Abbrechen“ oder ✕ tippe,
  auch im Fenster des Postens · Dann fragt „Änderungen verwerfen?“; „Verwerfen“ lässt den Artikel
  ohne „R7c Limo“
- AC-005: Angenommen „Artikel bearbeiten“ ohne Änderung · Wenn ich „Abbrechen“ tippe · Dann schließt
  es ohne Frage

**REQ-003 — Ein ungesendeter Kommentar bleibt stehen.** Wer einen Kommentar tippt, nicht sendet
und die Seite verlässt, findet ihn beim Zurückkehren im Feld wieder, solange die App offen ist.
Quelle: S7-05. Offline: offline vollständig (der Entwurf liegt nur im Gerät).

- AC-006: Angenommen auf der Seite „R7c Lauf“ steht „R7c Entwurf zwei“ im Feld „Kommentar
  schreiben“ · Wenn ich „‹ Erleben“ tippe und „R7c Lauf“ wieder öffne · Dann steht „R7c Entwurf
  zwei“ noch im Feld; auf einer anderen Seite ist das Feld leer

**REQ-004 — „Abbrechen“ beim Bearbeiten eines Kommentars fragt.** Hat man einen Kommentar
geändert, fragt „Abbrechen“ mit derselben Rückfrage wie jedes Fenster (Spec 0174); unverändert
schließt es ohne Frage. Quelle: S7-06. Offline: offline vollständig.

- AC-007: Angenommen der Kommentar „R7c Entwurf“, geändert zu „R7c Entwurf neu“ · Wenn ich
  „Abbrechen“ tippe · Dann fragt „Änderungen verwerfen?“; unverändert oder nur mit Leerzeichen am
  Ende steht ohne Frage wieder „R7c Entwurf“

**REQ-005 — „Weiter bearbeiten“ gibt Feld und Tastatur zurück.** Nach „Weiter bearbeiten“ hat das
Feld, in dem zuletzt getippt wurde, wieder Cursor und Tastatur, auch wenn es auf der Seite steht
und nicht in einem Fenster. Quelle: S7-07. Offline: offline vollständig.

- AC-008: Angenommen der geänderte Kommentar „R7c Entwurf neu“ mit offener Tastatur · Wenn ich
  „Abbrechen“ und dann „Weiter bearbeiten“ tippe · Dann steht der Cursor am Ende von „R7c Entwurf
  neu“ und die Tastatur ist offen
- AC-009: Angenommen dieselbe Lage ohne offene Tastatur · Wenn ich „Weiter bearbeiten“ tippe · Dann
  bleibt es ruhig, ohne Cursor

### Hinweise am Platz

**REQ-006 — Ein Hinweis liegt nie auf dem nächsten Knopf.** Ein Hinweis unten, der dort etwas zum
Drücken verdeckt, steht oben – auch bei offener Tastatur und in Fenstern. In einem Fenster zählt
nur, was im obersten Fenster sichtbar ist: nicht der Hintergrund zum Schließen, nicht die Seite
dahinter, nicht was aus dem Fenster gescrollt ist. Quelle: F7-08, E7-11. Offline: offline
vollständig.

- AC-010: Angenommen die Liste mit offener Tastatur, über dem Feld „Was fehlt?“ die Zeile
  „Duschgel“ mit „−“ · Wenn „Zucchini steht auf der Liste“ erscheint · Dann steht der Hinweis oben,
  nicht über „−“
- AC-011: Angenommen das Fenster „Prompts“ · Wenn „„R7c Prompt y“ gelöscht“ erscheint · Dann steht
  der Hinweis oben, nicht über einer Zeile des Fensters
- AC-012: Angenommen das Fenster des Termins „R7c Lauf“, „Vormerken“ unten am Bildschirm, oben
  Felder aus dem Fenster gescrollt · Wenn ich „Mi“ tippe · Dann steht „R7c Lauf → Mi 23.12.,
  Vormittag · Rückgängig“ oben, nicht über „Vormerken“
- AC-019: Angenommen ein Fenster, dessen Feld „Uhrzeit“ oben aus seinem Scrollbereich gerollt ist ·
  Wenn ein Hinweis unten einen Knopf verdecken würde · Dann steht er oben; das unsichtbare Feld hält
  ihn nicht unten

### Fenster, Menüs und Seiten am Platz

**REQ-007 — Die neue Seite kommt nach dem Fenster.** Legt ein Fenster ein Rezept, ein Restaurant
oder eine Aktivität an, gleitet erst das Fenster hinaus, dann kommt die Seite. Quelle: F7-09.
Offline: nur online (Anlegen braucht Netz).

- AC-013: Angenommen „Restaurant anlegen“ mit „R7c Wirt“ · Wenn ich „Anlegen“ tippe · Dann ist das
  Fenster draußen, bevor die Seite „R7c Wirt“ hereingleitet; ebenso „Rezept anlegen“ und
  „Aktivität anlegen“

**REQ-008 — „Aus der Auswahl“ ist von Anfang an da.** Quelle: F7-12. Offline: offline lesend.

- AC-014: Angenommen Kalender › „Hinzufügen“ · Wenn das Fenster aufgeht · Dann steht „Aus der
  Auswahl“ ab dem ersten Bild über „Vorschläge für …“ (nicht nachgestellt, Entscheidung 7)

**REQ-009 — „Senden“ im Feedback ist ganz zu sehen.** Mit Cursor im Feedback-Feld steht „Senden“
ganz über der Tastatur. Quelle: F7-13. Offline: nur online (Senden braucht Netz).

- AC-015: Angenommen „Feedback“ mit „R7c nicht senden“ im Feld und offener Tastatur · Wenn ich
  hinsehe · Dann steht der Knopf „Senden“ ganz über der Tastaturleiste

**REQ-010 — Links ohne Großbuchstaben.** Felder für Links (Google-Maps-Link, Webseite) schreiben
klein, mit URL-Tastatur. Quelle: F7-11. Offline: offline vollständig.

- AC-016: Angenommen „Restaurant anlegen“ · Wenn ich in „Google Maps Link“ tippe · Dann zeigt die
  Tastatur „.“, „/“ und „.de“ und beginnt klein (teilweise, Entscheidung 8)

**REQ-011 — Das Menü öffnet, wo es bleibt.** Ein Menü, dessen Knopf bei offener Tastatur getippt
wird, öffnet unter dem Knopf, wenn dort ohne Tastatur Platz ist, und geht mit dem Knopf mit,
während das Fenster mit der Tastatur sinkt. Quelle: E7-09. Offline: offline vollständig.

- AC-017: Angenommen ein offenes Menü, dessen Knopf sich bewegt · Wenn das Fenster sinkt · Dann
  steht das Menü in jedem Bild an seinem Knopf
- AC-018: Angenommen „Was anderes erledigt?“ mit „R7c Abwasch“ und offener Tastatur · Wenn ich
  „heute ▾“ tippe · Dann öffnet das Menü unter „heute ▾“ und springt nicht von oben nach unten

**REQ-012 — Agent: die erste Antwort bleibt sichtbar.** Quelle: S7-08 (unsicher). Offline: nur
online.

- Kein AC: lokal nicht nachstellbar (Entscheidung 9).

## Entscheidungen

1. F7-02: Spec 0079, Entscheidung 5 bleibt (Sterne machen den Serientermin zum Eintrag, das
   Fenster schließt). Die Sterne fragen nicht, sie speichern zuerst die Notiz des Termins
   (`occurrenceNotesChanged`, `VisitStars.saveFirst`); der Eintrag übernimmt sie wie bei
   „Übernehmen“ (Spec 0162, AC-004). Eine Frage wäre ein Klick mehr für den häufigen Fall.
2. E7-06: „Fertig“ heißt „so übernehmen“ und nimmt das getippte Synonym mit (`withTypedSynonym`,
   geprüft wie „+“); nur Wege ohne Speichern fragen. Das Fenster des Postens kennt das getippte
   Synonym seines Artikel-Schritts, damit auch sein ✕ fragt.
3. S7-05: Der Entwurf liegt im Speicher je Seite (`useKeptDraft`, Schlüssel Art und Id), nicht im
   Cache: kein Sync, nichts Persönliches auf der Platte, und nach einem Neuladen ist er weg
   (Nicht-Ziel).
4. S7-06: Geändert heißt anders als vorher nach Zeilenumbrüchen und ohne Leerzeichen am Rand
   (`commentChanged`), damit ein Leerzeichen nicht fragt.
5. S7-07: `ConfirmHost` merkt sich das Feld der Seite, in dem bei offener Tastatur getippt wurde,
   und gibt es nach „Weiter bearbeiten“ über `focusAfterChange` zurück; Felder in Fenstern
   behandelt weiter `focusFieldBelow` (Spec 0174, Entscheidung 5).
6. F7-08/E7-11: Mit offener Tastatur steht der Hinweis oben, sobald er an seinem Platz einen Knopf
   verdeckt (`keyboardToastEdge`), auch wenn oben die Kopfzeile ist – der nächste Knopf ist der
   wichtigere. Ohne Tastatur bleibt Spec 0033, Entscheidung 12. Was zählt, misst `pressableBoxes`
   neu: nur das oberste Fenster ohne seinen Hintergrund, und jeder Knopf auf den sichtbaren Teil
   seiner Scrollbereiche zugeschnitten. `useToastAvoid`-Bänder unter einem Fenster zählen nicht.
7. F7-12: dreimal nicht nachgestellt; „Aus der Auswahl“ steht ab dem ersten Bild. Keine Änderung.
8. F7-11: Die Felder haben schon `type=url`, `autocapitalize=none` und `inputmode=url`; direkt
   angetippt schreiben sie klein. Kommt man mit „˅“ aus dem Namen, steht die Umschalttaste noch
   an. OFFEN: Vermutete Ursache ist der Tastatur-Stellvertreter (`keyboard-proxy`, Spec 0044) mit
   `autocapitalize=sentences`, der seinen Zustand weitergibt – Tipp- und Fokuspfad in
   `packages/ui`, Paket 0176/0177.
9. S7-08: lokal nicht nachstellbar, der Agent antwortet ohne KI-Schlüssel nur „Das hat gerade
   nicht geklappt“. Die Eingabe des Agenten gehört zu Paket 0177; keine Änderung hier.
10. E7-09: Das Menü rechnet mit der ganzen Fensterhöhe, wenn beim Öffnen kein Feld den Cursor hat
    (die Tastatur geht), und folgt seinem Knopf Bild für Bild (`useAnchoredPanel`).

## Daten

Keine Tabelle, kein Sync. Neu in core: `occurrenceNotesChanged`, `withTypedSynonym`,
`commentChanged`; in ui: `useKeptDraft`, `keyboardToastEdge`.

## Umsetzung

- [x] 1. Sterne speichern die Notiz zuerst (AC-001, AC-002)
- [x] 2. Synonym: „Fertig“ nimmt es mit, Abbrechen und ✕ fragen (AC-003–AC-005)
- [x] 3. Kommentar-Entwurf je Seite (AC-006)
- [x] 4. Kommentar bearbeiten: „Abbrechen“ fragt; „Weiter bearbeiten“ gibt das Feld zurück
      (AC-007–AC-009)
- [x] 5. Hinweise: Tastatur, Fenster, gescrollte Knöpfe (AC-010–AC-012, AC-019)
- [x] 6. Neue Seite nach dem Fenster (AC-013)
- [x] 7. Feedback: „Senden“ kommt mit dem Feld (AC-015)
- [x] 8. Menü öffnet am bleibenden Platz und folgt dem Knopf (AC-017, AC-018)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; iPhone-Simulator hell und dunkel

## Nachweis

- Rot zuerst (`tmp/ux-review-7/fix-0178/red.log`): core 4 (`occurrenceNotesChanged`,
  `withTypedSynonym`, `commentChanged`), ui 6 (`keyboardToastEdge` 2, `useKeptDraft` 2,
  `avoidedBands` 1, Menü AC-017), dazu `overlay.test.tsx` AC-011 und AC-019 sowie
  `choice.test.tsx` AC-018; danach grün.
- `pnpm format:check && pnpm check` grün; e2e nicht gelaufen (erst vor dem Release).
- iPhone-Simulator (Bilder in `tmp/ux-review-7/fix-0178/`, Videos in `v/`):

| Befund                       | Ergebnis           | Belege                                                                                                              |
| ---------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| F7-02 Sterne mit Notiz       | behoben 2/2        | `v/f702-a`, `v/f702-b`, Besuch mit Notiz `s705-2`; AC-002 nicht durchgespielt (nur Code)                            |
| E7-06 Synonym                | behoben 3/3        | „Fertig“ `e05`–`e08`, „Abbrechen“ `e09`–`e11`, ✕ im Posten erst Lücke (`cl12`), behoben `e706-3`; unverändert `e12` |
| S7-05 Kommentar-Entwurf      | behoben 3/3        | `b01`–`b03`, `s705-2`, `s705-3` dunkel                                                                              |
| S7-06 Abbrechen fragt        | behoben 3/3        | `b07`, `s706-2d` dunkel, `s706-3a`                                                                                  |
| S7-07 Weiter bearbeiten      | behoben 4/4        | Kommentar `b08`, `s707-2` dunkel, `s707-3`; Rezept `v/s707-rez1`; ohne Tastatur ruhig `c08`                         |
| F7-08 Hinweis im Fenster     | behoben 3/3        | vorher `v/f708-day2`; Termin `v/f708-day3`, `v/f708-day4-dark`; Prompts `v/f708-prdel2`                             |
| E7-11 Hinweis über „−“       | behoben 3/3        | `d17`, `v/e711-b` dunkel, `v/e711-c`                                                                                |
| F7-09 Seite nach dem Fenster | behoben 3/3        | Aktivität `v/f709-akt1`, Rezept `v/f709-rez1`, Restaurant `v/f709-rest1`                                            |
| F7-12 Aus der Auswahl        | nicht nachgestellt | `v/khin-a`, `v/khin-b`, `f43`                                                                                       |
| F7-13 Feedback „Senden“      | behoben 3/3        | `f15`, `f16` dunkel, `f17`                                                                                          |
| F7-11 Links klein            | teilweise          | direkt getippt klein; über „˅“ Umschalttaste an (`f711-a`), Entscheidung 8                                          |
| E7-09 Datums-Menü            | behoben 3/3        | vorher `v/e709-a`; `v/e709-b`, `v/e709-c`, `v/e709-d-dark`                                                          |
| S7-08 Agent erste Antwort    | nicht nachgestellt | ohne KI lokal keine Antwort (`s708-b`), Entscheidung 9                                                              |

- Gesehen, nicht Teil des Pakets: Auf Seiten mit Knöpfen in der Kopfzeile bleibt ein Hinweis ohne
  Tastatur unten, auch wenn er eine Karte streift („R7c Wirt gelöscht“ über „Trattoria Da Enzo“,
  `del-w3`) – Spec 0033, Entscheidung 12.
