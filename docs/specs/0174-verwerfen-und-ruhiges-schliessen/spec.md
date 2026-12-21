---
status: umgesetzt
datum: 2026-12-21
---

# 0174 — Getipptes geht nicht still verloren, Fenster gehen ruhig

**Quelle:** UX-Review 6 vom 21.12.2026, Paket 0174 (`tmp/ux-review-6/PAKETE.md`): sollte F6-04,
E6-02, E6-03, E6-04; Nice-to-have F6-05, F6-06, F6-14, F6-15, E6-12. Enrico hat alle „sollte“ und
Nice-to-have freigegeben. **Kritischer Pfad:** nein (keine Daten, kein Sync; nur Fenster und
Adresse im Browser).

## Ziel

Wer in einem Fenster etwas getippt oder gewählt hat, verliert es nicht mehr ohne Rückfrage – egal
ob mit „Abbrechen“, Ziehen, ✕ oder einem Tipp daneben. Die Rückfrage sieht überall gleich aus und
sagt dasselbe. Ein Fenster geht mit dem Inhalt, den man zuletzt gesehen hat, ohne vorher leer zu
springen, und liegt nicht als Geist über der nächsten Seite.

## Nicht-Ziele

- Keine Änderung an Tippen und Gleiten bei offener Tastatur in `packages/ui` (Paket 0173); hier nur
  der kleinste Haken für F6-14 (Entscheidung 5).
- Keine Rückfrage für Suchfelder, die nur filtern (z. B. „Was hast du erledigt?“, „Hinzufügen“ im
  Suchschritt, Artikel- und Rezeptsuche): dort geht nichts verloren, was man nicht in einem Tipp
  wieder hat.
- Nichts in Sport (`features/sport/**`); Agent-Chat und Seiten gehören zu Paket 0175.

## Anforderungen

### Rückfrage vor dem Verwerfen

**REQ-001 — Jedes Fenster mit Getipptem fragt.** Ein Fenster, das etwas anlegt oder ändert, fragt
„Änderungen verwerfen?“ mit „Weiter bearbeiten | Verwerfen“, sobald darin etwas getippt oder gewählt
ist, und zwar bei „Abbrechen“, Ziehen, ✕, Escape und einem Tipp daneben; unverändert schließt es
ohne Frage. Neu dabei: „Aufgabe bearbeiten“, Packstück einer Reisetasche, „Packstück anlegen“ in der
Reise, Posten der Liste, „Einplanen“ (Rezept, Restaurant, Aktivität, Kalender „Hinzufügen“ im
zweiten Schritt), Dauerposten, „Markt anlegen“, Markt bearbeiten, „Bereich anlegen“, „Neue
Sammlung“, Profil mit getippter Abneigung, dazu die gleichartigen Textfenster (Packstück der
Reise, Text eines Rezeptabschnitts, „Haushalt umbenennen“, „Feedback bearbeiten“, „Neue Reise“ mit
geänderten Feldern oder gewählter Reisetasche). Quelle: F6-04, E6-02, E6-03. Offline: offline vollständig (die Frage braucht kein
Netz).

- AC-001: Angenommen „Aufgabe bearbeiten“ mit geändertem Titel · Wenn ich „Abbrechen“ tippe oder
  das Fenster nach unten ziehe · Dann fragt „Änderungen verwerfen?“; „Weiter bearbeiten“ lässt den
  Titel stehen, „Verwerfen“ zeigt wieder die Ansicht der Aufgabe
- AC-002: Angenommen „Aufgabe bearbeiten“ ohne Änderung · Wenn ich „Abbrechen“ tippe · Dann steht
  ohne Frage die Ansicht der Aufgabe
- AC-003: Angenommen das Packstück „R6b Socken“ einer Reisetasche mit geänderter Gruppe · Wenn ich
  neben das Fenster tippe · Dann fragt „Änderungen verwerfen?“
- AC-004: Angenommen in der Reise „Packstück anlegen“ mit „R6b Br“ · Wenn ich auf das Reisefenster
  dahinter tippe · Dann fragt „Änderungen verwerfen?“, der Name steht noch da; ohne Text schließt es
  ohne Frage
- AC-005: Angenommen das Fenster des Postens „R6b Salz“ mit Zusatz „fein“ · Wenn ich „Abbrechen“
  tippe oder es nach unten ziehe · Dann fragt „Änderungen verwerfen?“; nach „Verwerfen“ steht der
  Posten ohne „fein“
- AC-006: Angenommen „Einplanen“ einer Aktivität mit Zusatz „R6b Halle“ · Wenn ich „Abbrechen“
  tippe · Dann fragt „Änderungen verwerfen?“; mit nur gewähltem Tag schließt es ohne Frage
- AC-007: Angenommen „Dauerposten anlegen“ mit getipptem oder gewähltem Artikel · Wenn ich
  „Abbrechen“ tippe · Dann fragt „Änderungen verwerfen?“
- AC-008: Angenommen „Markt anlegen“ mit dem Namen „R6b Markt“ · Wenn ich „Abbrechen“ tippe · Dann
  fragt „Änderungen verwerfen?“; ebenso „Bereich anlegen“ mit Text und Markt bearbeiten mit
  geändertem Namen
- AC-009: Angenommen „Zu Sammlung hinzufügen“ mit „R6b Grill“ unter „Neue Sammlung“ · Wenn ich
  „Abbrechen“ tippe · Dann fragt „Änderungen verwerfen?“
- AC-010: Angenommen „Profil bearbeiten“ mit „R6b Koriander“ im Feld „Abneigung hinzufügen“, nicht
  hinzugefügt · Wenn ich „Abbrechen“ tippe · Dann fragt „Änderungen verwerfen?“
- AC-011: Angenommen „Kalender › Hinzufügen“ mit gewähltem Rezept und einem Gast · Wenn ich
  „Abbrechen“ tippe · Dann fragt „Änderungen verwerfen?“; nur gesucht oder nur gewählt schließt
  ohne Frage

**REQ-002 — Eine Rückfrage, ein Text.** Jede Verwerfen-Frage ist das kleine Fenster aus
`discardFirst`: Titel „Änderungen verwerfen?“, Knöpfe „Weiter bearbeiten“ und „Verwerfen“ im Kopf;
„Weiter bearbeiten“ gibt dem Fenster darunter sein Feld zurück. Kopf-Knöpfe sind kurz: „Neue
Sammlung“ legt mit „Anlegen“ an. Quelle: F6-06. Offline: offline vollständig.

- AC-012: Angenommen „Profil bearbeiten“ mit geändertem Namen · Wenn ich ✕ tippe · Dann erscheint
  dieselbe kleine Rückfrage wie bei „Aufgabe anlegen“, ohne ✕ und ohne Knöpfe unten
- AC-013: Angenommen ein neues Rezept, noch nie gespeichert, mit Titel · Wenn ich „Abbrechen“ tippe
  · Dann fragt „Änderungen verwerfen?“, nicht „Entwurf verwerfen?“
- AC-014: Angenommen „Zu Sammlung hinzufügen › Neue Sammlung“ auf dem iPhone · Wenn ich den Kopf
  ansehe · Dann steht „Anlegen“ und der Titel in derselben Zeile

**REQ-003 — „Weiter bearbeiten“ nach dem Ziehen gibt das Feld zurück.** Wer ein Fenster mit offener
Tastatur herunterzieht und dann „Weiter bearbeiten“ tippt, hat Cursor und Tastatur im zuletzt
benutzten Feld wieder, und das Fenster steht wieder auf der Tastatur. Quelle: F6-14. Offline:
offline vollständig.

- AC-015: Angenommen „Schritt anlegen“ mit Text, Cursor im Feld, Tastatur offen · Wenn ich das
  Fenster herunterziehe und „Weiter bearbeiten“ tippe · Dann hat das Feld den Cursor wieder
- AC-016: Angenommen dasselbe Fenster ohne offene Tastatur beim Ziehen · Wenn ich „Weiter
  bearbeiten“ tippe · Dann bleibt es ruhig, ohne Cursor

### Ruhiges Schließen

**REQ-004 — Das Fenster geht mit dem, was man sah.** Ein Fenster, das mit seinem Zustand in der
Adresse steht (`?fenster=…`, `?aufgabe=…`), ist ab dem Tipp, der es schließt, geschlossen; was es
danach zurücksetzt, sieht man beim Hinausgleiten nicht mehr. Quelle: F6-05, E6-04. Offline: offline
vollständig.

- AC-017: Angenommen „Aufgabe anlegen“ mit „R6b Aufgabe“ und „Bei Bedarf“ · Wenn ich „Anlegen“
  tippe · Dann zeigt das gehende Fenster bis zuletzt „R6b Aufgabe“ und „Bei Bedarf“, nie das leere
  Formular
- AC-018: Angenommen „Was hast du erledigt?“ mit gewählter Aufgabe „R6b Abwasch“ · Wenn ich „Als
  erledigt eintragen“ tippe · Dann zeigt das gehende Fenster „R6b Abwasch“, nie die leere Suchliste
- AC-019: Angenommen ein Fenster in der Adresse wird geschlossen · Wenn der Browser die Adresse
  danach zurücksetzt · Dann bleibt es geschlossen und kommt nicht für ein Bild zurück; ein neues
  Öffnen derselben Art zeigt es wieder

**REQ-005 — Nach der Artikelwahl direkt zur Menge.** In „Zutat anlegen“ steht nach der Wahl eines
Vorschlags gleich „Menge“ mit Cursor im Blick, ohne erst das Formularende zu zeigen. Quelle: F6-15.
Offline: offline vollständig.

- AC-020: Angenommen „Zutat anlegen“ mit „Sal“ und dem Vorschlag „Salz“ · Wenn ich „Salz“ tippe ·
  Dann steht „Menge“ mit Cursor oben im Fenster, ohne dass vorher „Gruppe“ zu sehen war

**REQ-006 — Kein Geist über der neuen Seite.** Öffnet „Anlegen“ eines Fensters eine neue Seite
(„Reisetasche anlegen“), ist das Fenster weg, bevor die Seite kommt. Quelle: E6-12. Offline:
offline lesend (Anlegen braucht Netz).

- AC-021: Angenommen „Reisetasche anlegen“ mit „R6b Tasche“ auf dem iPhone · Wenn ich „Anlegen“
  tippe · Dann gleitet das Fenster hinaus und erst danach kommt die Seite „R6b Tasche“; in keinem
  Bild liegt das Fenster über ihr

## Entscheidungen

1. Ein Muster für alle: `discardFirst(dirty, close)` aus `features/shell/confirm-dialog`, wie Spec
   0171 (AC-009–AC-012). Das eigene Rückfrage-Fenster im Profil und das `ConfirmDialog` der Reise
   entfallen; ihre Test-IDs bleiben (`profile-discard`, `trip-discard-dialog`).
2. „Entwurf verwerfen?“ entfällt (F6-06): auch ein nie gespeichertes Rezept fragt „Änderungen
   verwerfen?“, wie jedes andere neue Fenster („Aufgabe anlegen“, „Reisetasche anlegen“). Ersetzt
   Spec 0171, REQ-008 („„Entwurf verwerfen?“ nur noch für eine Rezeptseite, die nie gespeichert
   war“) und Nachklick 27.11., N-13. „Vorschlag verwerfen?“ bleibt: dort geht ein Vorschlag der
   Websuche, nichts Getipptes.
3. Was zählt (REQ-001): getippter Text, eine Zeit, Gäste oder Mitesser, eine Menge, ein Zusatz, ein
   gewählter Artikel. Nur ein gewählter Tag oder ein gewähltes Rezept ist in einem Tipp wieder da und
   fragt nicht (AC-006, AC-011). Ein Vorschlag des Agenten (`seed`) fragt weiter nicht (Spec 0127).
4. F6-05/E6-04: Ursache ist das Schließen über die Adresse. `history.back()` kommt erst ein paar
   Bilder später an; das Fenster setzte sich im Tipp zurück und stand bis dahin sichtbar leer da.
   `usePageParams` zeigt die Werte des Schließens deshalb sofort (`paramsWhileClosing` in core), bis
   die Adresse sie hat; das Fenster bekommt `visible=false` im selben Bild, in dem es sich
   zurücksetzt, und `Sheet` behält beim Gehen den zuletzt gezeigten Inhalt. Ein neues Öffnen der
   Seite beendet das vorzeitige Schließen (AC-019).
5. F6-14 braucht einen Haken in `Sheet` (`packages/ui/src/overlay.tsx`): Beim Ziehen mit offener
   Tastatur nimmt `Sheet` den Cursor aus dem Feld, darum galt das Fenster bei der Rückfrage als
   „ohne Tastatur“. Es merkt sich jetzt, dass beim Ziehen getippt wurde, und `focusFieldBelow` gibt
   das Feld zurück. Mit dem Feld kommt die Tastatur, das Fenster steigt wieder auf sie; das „~56 pt
   tiefer“ war das Fenster ohne Tastatur. Sonst nichts an Tastatur und Gleiten (Paket 0173).
6. F6-15: Die Wahl setzt den Cursor über `focusAfterChange`, also nachdem die Vorschlagsliste weg
   ist; vorher sprang der Cursor in die „Menge“ unter der langen Liste, und das Fenster scrollte hin
   und zurück.
7. E6-12: „Anlegen“ wartet mit der neuen Seite, bis das Fenster draußen ist (`afterSheetLeaves`,
   Regel 4 der Fenster-Regeln).
8. Kopf-Knopf „Anlegen und hinzufügen“ heißt „Anlegen“ (F6-06); der Hinweis danach sagt „Zu
   „…“ hinzugefügt“.
9. Ohne eigene Rückfrage bleiben „Artikel anlegen“ (ein Suchschritt, Nicht-Ziel) und die
   Aktivitätsart (ein Schritt im Fenster der Aktivität, das schon fragt).

## Daten

Keine Tabelle, kein Sync. Neu in core: `paramsWhileClosing`, `choreDraftChanged`,
`addEntryChanged`. Entfällt: der Parameter `title` von `discardFirst`.

## Umsetzung

- [x] 1. `paramsWhileClosing` in core, `usePageParams` zeigt das Schließen sofort (AC-017–AC-019)
- [x] 2. `choreDraftChanged`, „Aufgabe bearbeiten“ fragt (AC-001, AC-002)
- [x] 3. Packstücke, Liste, Einplanen, Dauerposten, Märkte, Sammlung, Profil, Textfenster fragen
      (AC-003–AC-011)
- [x] 4. Eine Rückfrage: Profil, Reise, Rezeptseite über `discardFirst`; „Anlegen“ (AC-012–AC-014)
- [x] 5. `Sheet`: Ziehen mit Tastatur, „Weiter bearbeiten“ gibt das Feld zurück (AC-015, AC-016)
- [x] 6. Zutat: Cursor nach der Wahl über `focusAfterChange` (AC-020)
- [x] 7. Reisetasche: Seite erst nach dem Fenster (AC-021)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; iPhone-Simulator hell und
      dunkel, je Befund mindestens drei Durchläufe

## Nachweis

- Rot zuerst (`tmp/ux-review-6/fix-0174/red.log`): 12 Tests in core (`paramsWhileClosing`,
  `choreDraftChanged`, `addEntryChanged`) und AC-015 in `sheet-keyboard.test.tsx` rot, danach grün.
- `pnpm format:check && pnpm check && pnpm build:web` grün (`final.log`); e2e nicht gelaufen, nur
  typgeprüft; `e2e/dev/smoke.spec.ts` bestätigt jetzt die Rückfrage der „Neuen Reise“.
- iPhone-Simulator (Bilder in `tmp/ux-review-6/fix-0174/`, Videos in `v/`), hell und dunkel:

| Befund                       | Durchläufe   | Belege                                                                                                                                     |
| ---------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| F6-04 Aufgabe bearbeiten     | 3/3          | `e05`–`e10` hell, `n10`–`n13` dunkel (Tag zurück → keine Frage)                                                                            |
| F6-04 übrige Fenster         | je 1         | Packstück `h05`–`h09`, Einplanen `j07`–`j11`, Dauerposten `k05`–`k11`, Markt `k14`–`k19`, Neue Sammlung `l04`–`l06`, Abneigung `q07`–`q12` |
| E6-02 Packstück in der Reise | 3/3          | `i05`–`i08` hell, `p08`, `p09`–`p11` dunkel                                                                                                |
| E6-03 Posten der Liste       | 3/3          | `g03`–`g07` hell, `o02`–`o08`, `o09`–`o12` dunkel                                                                                          |
| E6-04 Was anderes erledigt   | 3/3          | `v/e604a`, `v/e604b` hell, `v/e604c` dunkel                                                                                                |
| F6-05 Aufgabe anlegen        | 3/3          | `v/f605a`, `v/f605c` hell, `v/f605d` dunkel                                                                                                |
| F6-06 eine Rückfrage         | alle Fenster | Rezeptseite `l08`–`l10` (AC-013), Profil `q09` (AC-012), „Anlegen“ `l04` (AC-014), dunkel `m03`                                            |
| F6-14 Weiter bearbeiten      | 5            | Aufgabe `e09`, Markt `k16`–`k17`, Schritt `v/f614c`, Posten `o03` dunkel, Abneigung `q10`                                                  |
| F6-15 Zutat → Menge          | 3/3          | `v/f615a`, `v/f615b` hell, `v/f615c` dunkel                                                                                                |
| E6-12 Reisetasche anlegen    | 3/3          | `v/e612a`, `v/e612c` hell, `v/e612b` dunkel                                                                                                |

- Nur per Test belegt: AC-011 (Kalender „Hinzufügen“), AC-016, AC-019.
- Nach 0173 nachgeprüft: „Abbrechen“ im Kopf und ein Tipp neben das Fenster fragen auch bei offener
  Tastatur sofort (`r08`–`r11`). Gesehen, nicht Teil dieses Pakets: Steht die Rückfrage über einem
  Fenster, dessen Tastatur offen war, bleibt dessen Inhalt unter der früheren Tastaturkante
  abgeschnitten (`l19`, `m03`, `r09`: Einkaufsregel bzw. Felder unter „Bereich“ leer).
