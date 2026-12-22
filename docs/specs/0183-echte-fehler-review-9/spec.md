---
status: umgesetzt
datum: 2026-12-22
---

# 0183 — Echte Fehler: Abbrechen speichert, Cursor ans Ende, Verlauf leer, Kleinkram

**Quelle:** UX-Review 9 vom 22.12.2026, Paket 0183 (`tmp/ux-review-9/PAKETE.md`).

- „sollte“: F9-04 und F9-05 (`fenster-formulare.md`) sowie S9-09 (`seiten-chat.md`, unsicher).
- Nice-to-have: E9-04 und E9-08 (`einkauf-kalender-haushalt.md`), F9-13, F9-14, F9-18 und F9-19
  (`fenster-formulare.md`) sowie S9-17 und S9-18 (`seiten-chat.md`).

Enrico hat alle „sollte“ und Nice-to-have freigegeben. **Kritischer Pfad:** nein. Es gibt keine
Tabelle und keinen Sync, nur Fenster, Felder, Hinweise und Leertexte. S9-09 würde den Sync
berühren und ist deshalb nicht geändert (Entscheidung 3, Offene Fragen).

## Ziel

„Abbrechen“ heißt nichts übernehmen. Wo ein Fenster jede Änderung sofort schreibt, gibt es kein
„Abbrechen“. Ein Tipp in einen langen Text setzt den Cursor dorthin, wo der Finger war.

Dazu kommen kleine Fehler:

- Rückfragen ohne Änderung.
- Hinweise, die springen oder Knöpfe verdecken.
- ein Titel, der wegen eines langen Knopfs in eine eigene Zeile rutscht.
- ein Kalender, der beim Wählen zuklappt.
- Leertexte, die den Filter verschweigen oder unter der Tastatur liegen.

## Nicht-Ziele

- Fokus, Tastatur-Proxy und Tipp-Weg (Paket 0181) bleiben unberührt, ebenso die Bewegung der
  Tastatur (Paket 0182). Die Tippstelle wird nur dort gelesen, wo der Cursor schon heute gesetzt
  wird (`useTapFocusInPlace`, `useCaretNotAtStart`).
- Nichts in Sport.
- Kein Umbau des Sync für S9-09 (Entscheidung 3).

## Anforderungen

### Abbrechen und Cursor

**REQ-001 — „Artikel bearbeiten“ hat kein „Abbrechen“.**

- Das Fenster schreibt jedes Feld sofort und den Namen beim Verlassen des Felds (seit Spec 0007).
  Schließen behält die Änderungen also wie „Fertig“.
- Das Fenster zeigt deshalb links nichts und rechts „Fertig“, wie „Eintrag bearbeiten“.
- Ein Vorschlag (`proposal`) speichert erst mit „Speichern“ und behält sein „Abbrechen“.

Quelle: F9-05. Offline: nur online (wie bisher).

- AC-001: Angenommen „Artikel bearbeiten“ · Wenn ich hinsehe · Dann steht rechts „Fertig“ und
  links kein „Abbrechen“; Ziehen oder ein Tipp daneben behält den geänderten Namen

**REQ-002 — Der Tipp bestimmt die Cursorstelle.**

- Tippt man in ein Feld, das den Cursor noch nicht hat, steht der Cursor dort, wo man getippt hat.
  Das gilt auch mitten in einem langen Text.
- Rechts neben dem Text oder unter der letzten Zeile ist das weiterhin das Textende (Spec 0171,
  AC-014, bleibt).
- Ans Ende setzt nur noch ein Fokus aus dem Programm oder ein Tipp, dessen Stelle sich nicht
  bestimmen lässt.
- Eine Auswahl, die iOS gemacht hat, bleibt.

Quelle: F9-04. Offline: offline vollständig.

- AC-002: Angenommen die installierte App und ein langer Text · Wenn ich in die Mitte tippe ·
  Dann steht der Cursor an der getippten Stelle; ohne bestimmbare Stelle am Ende wie bisher
- AC-003: Angenommen Safari setzt den Cursor nach dem Tipp an den Anfang oder ans Ende · Wenn der
  Tipp in der Mitte war · Dann geht der Cursor an die getippte Stelle; eine Auswahl von iOS bleibt

### Rückfragen und Hinweise

**REQ-003 — Der Vorratscheck fragt nur bei echter Änderung.**

- Schritt 2 zählt als geändert, wenn er anders ist als beim Öffnen. Verglichen werden Mengen,
  Haken, Personen und Aufteilung.
- Ein Wert, der geändert und wieder zurückgestellt wurde, zählt nicht.
- Öffnet der Check direkt in Schritt 2, gilt dieser Stand als Ausgang.

Ergänzt Spec 0180, REQ-001. Quelle: E9-08. Offline: offline vollständig.

- AC-004: Angenommen Schritt 2, wie er aufging · Wenn ich nichts ändere oder eine Menge hin und
  zurück stelle · Dann schließt er ohne „Änderungen verwerfen?“; eine echte Änderung fragt

**REQ-004 — Ein Hinweis bleibt, wo er erschien.**

- Ein Hinweis, der bei offener Tastatur oben erschienen ist, bleibt dort, wenn die Tastatur geht
  oder kommt. Bisher sprang er nach etwa 1 s von oben nach unten.
- Liegt er nach dem Wechsel auf etwas zum Drücken, wird er neu gesetzt. Ein Beispiel sind die
  Kopf-Knöpfe, nachdem das Fenster zuging, über dem er gesetzt wurde.

Quelle: E9-04. Offline: offline vollständig.

- AC-005: Angenommen „„Lasagneplatten“ unter „Woanders kaufen““ erscheint oben bei offener
  Tastatur · Wenn die Tastatur geht · Dann bleibt der Hinweis oben; liegt er dann auf einem Knopf,
  wird er neu gesetzt

**REQ-005 — Oben steht ein Hinweis unter den Kopf-Knöpfen.**

- Muss ein Hinweis nach oben und liegen dort Knöpfe, rückt er unter sie: unter „‹ Verwalten“ und
  „+“ und unter eine Chip-Zeile darunter.
- Das geht nur, solange er dort nichts verdeckt und im oberen Viertel des Fensters bleibt. Weiter
  unten liegen Listenzeilen, die unter ihm wegrollen.
- Sonst steht er wie bisher am oberen Rand (Spec 0180, AC-015).

Quelle: F9-13. Offline: offline vollständig.

- AC-006: Angenommen unten und oben liegt etwas zum Drücken · Wenn ein Hinweis erscheint · Dann
  steht er direkt unter den Kopf-Knöpfen, auf keinem Knopf. Ist dort nichts frei, steht er am
  oberen Rand, nie in einer Lücke weiter unten in der Liste. (**Ersetzt** Spec 0180, AC-015:
  „oben … Dann steht er oben“ am Rand, und den Test „the top is taken as well: the top edge“.)

### Fensterkopf und Kalender

**REQ-006 — Ein langer Kopf-Knopf drückt den Titel nicht in eine eigene Zeile.**

- Passt der Titel nicht in die Mitte des Kopfs, aber neben die Knöpfe, bleibt er in der Zeile.
  Er rückt nur so weit zur Mitte, wie Platz ist.
- Erst wenn er nicht einmal neben die Knöpfe passt, steht er darunter.

Quelle: F9-14. Offline: offline vollständig.

- AC-007: Angenommen „Reise eintragen“ mit „Abbrechen“ und „Eintragen · 1 Packstück“ · Wenn der
  Titel nur neben den Knöpfen passt · Dann bleibt er in der Zeile, etwas aus der Mitte.
  (**Ersetzt** Spec 0167, AC-022: „Wenn der Titel in der Mitte nicht passt · Dann steht er
  darunter“.)

**REQ-007 — Der Kalender „Bis …“ hält Feld und Tastatur.** Tage und ‹ › im Monatskalender sind
Werte-Knöpfe (`keepsField`, Spec 0173/0176). Ein Tipp schließt die Tastatur nicht, das Fenster
sackt nicht ab, und der Kalender klappt nicht mitten in der Bewegung zu. Quelle: F9-18. Offline:
offline vollständig.

- AC-008: Angenommen „Einplanen“ mit offener Tastatur · Wenn ich in „Bis …“ einen Tag oder ›
  tippe · Dann behält das Feld den Cursor und die Tastatur bleibt

### Leertexte

**REQ-008 — Die leere Aktivitätensuche nennt den Filter.** Mit Suchwort und „Gemerkt“ oder
„Erledigt“ steht „Keine Aktivitäten unter „Gemerkt“ für „…““, mit weiteren Filtern „Keine
Aktivitäten für „…“ mit diesen Filtern“. Quelle: S9-17. Offline: offline lesend.

- AC-009: Angenommen „Zzq“ und nur „Gemerkt“ · Wenn nichts passt · Dann steht „Keine Aktivitäten
  unter „Gemerkt“ für „Zzq““. (**Ersetzt** den bisherigen Text „Keine Aktivitäten für „…““ in
  diesem Fall.)

**REQ-009 — Ein Leertext rückt bei offener Tastatur zusammen.**

- Ist die Tastatur für ein Feld der Seite offen (etwa die Suche), entfällt das Bild des Leertexts.
- Der Abstand wird kleiner, und die Knöpfe stehen nebeneinander über der Tastatur.
- In einem Fenster bleibt die Seite dahinter, wie sie ist.

Quelle: S9-18. Offline: offline vollständig.

- AC-010: Angenommen eine leere Suche mit offener Tastatur · Wenn ich hinsehe · Dann steht der
  Leertext ohne Bild, die Knöpfe nebeneinander; tippe ich in einem Fenster, ändert sich nichts

## Entscheidungen

1. **F9-05: Kein Rückgängig für den Namen.** „Abbrechen“ entfällt, statt den Namen zurückzusetzen.
   Der Name wird seit Spec 0007 beim Verlassen des Felds gespeichert wie jedes andere Feld des
   Fensters. Ein Zurücksetzen nur für den Namen wäre uneinheitlich. Vorbild ist „Eintrag
   bearbeiten“ (`cancel: null`).
2. **F9-04: Die Stelle wird gemessen, nicht geraten.**
   - Die Stelle kommt aus einer unsichtbaren Kopie des Felds an derselben Stelle, mit
     `caretRangeFromPoint` bzw. `caretPositionFromPoint` (`caret-at-point.ts`).
   - Die Kopie übernimmt Schrift, Abstände, Rahmen, Zeilenumbruch, Scrollstand und `zoom` (lange
     Texte, `text-zoom.web.ts`).
   - Der Tipp-Weg von 0181 und `stepWith` im Proxy bleiben unberührt.
   - Getestet in Safari, nicht in der installierten App (Nachweis).
3. **S9-09 ist nicht geändert.**
   - Die Ansicht liest `useAiChats()` richtig, ohne Filter (`history-sheet.tsx`).
   - Wahrscheinliche Ursache ist ein hängender Pull. `requestPull` (`engine-pull.ts`) hält genau
     einen laufenden Pull. Hängt er, warten alle späteren Auslöser bis zum Neuladen, z. B. am
     Sitzungs-Lock ohne Zeitlimit oder an IndexedDB in Safari. Dazu passt, dass auch
     „Aktivitäten“ fehlten.
   - Nach langer Sitzung im Simulator kam auch „Loading the local data failed“ (IndexedDB).
   - Die Behebung ändert den Sync, das ist ein kritischer Pfad. Der Auftrag sagt in diesem Fall:
     anhalten und Optionen vorlegen. Die Optionen stehen unter „Offene Fragen“.
4. **F9-19 ist nicht nachgestellt.** In 2 Videos (dunkel, hell) war „Verwalten“ nach „Zurück“ mit
   offener Tastatur in keinem Bild verzerrt: Die Tastatur sinkt, dann schiebt der Seitenwechsel.
   Es gibt keine Änderung. Kommt es wieder, gehört es zur Bewegung der Tastatur (0182).
5. **F9-14 bei sehr langen Knöpfen.** „Wöchentlich ab Di 22.12. einplanen“ passt auch neben den
   Knöpfen nicht. Der Titel steht dort weiter darunter. Das ist gewollt, denn sonst würde er
   abgeschnitten.

## Offene Fragen

- **OFFEN — S9-09: Verlauf leer bis zum Neuladen.**
  - Kontext: Die Behebung berührt den Delta-Sync (kritischer Pfad), darum nicht in diesem Paket.
  - Option A: eine eigene Spec mit Zeitlimit und Wächter für den ganzen `pullOnce` und für
    `persistCache`. Ein hängender Pull wird abgebrochen und der nächste Auslöser startet neu.
    Dazu Risiken, Negativtests und `/security-check`.
    - Pro: behebt die Ursache für alle Listen.
    - Contra: kritischer Pfad, mehr Aufwand.
  - Option B: Beim Öffnen von „Verlauf“ einen Pull anstoßen (`pullQuietly`).
    - Pro: klein.
    - Contra: hilft nicht, wenn der laufende Pull hängt. Es ist nur ein Pflaster.
  - Empfehlung: A, weil dieselbe Ursache auch „Aktivitäten“ und andere Listen leer lässt.
  - Entschieden: A, umgesetzt in Spec 0188.

## Daten

Keine Tabelle, kein Sync.

| Paket | Neu                                                                                                                    |
| ----- | ---------------------------------------------------------------------------------------------------------------------- |
| core  | `pantryCheckEdited`, `PantryCheckState`; der Leertext in `activityEmptyState` nennt den Filter                         |
| ui    | `caretAtPoint`, `keptToastPlace`, `toastCovers`, `titleBalance`; `titleOnOwnLine` ohne `centred`; `EmptyState` kompakt |

## Umsetzung

- [x] 1. „Artikel bearbeiten“ ohne „Abbrechen“ (AC-001)
- [x] 2. Cursor an der Tippstelle (AC-002, AC-003)
- [x] 3. Vorratscheck: Änderung gegen den Ausgang (AC-004)
- [x] 4. Hinweis bleibt und steht unter den Kopf-Knöpfen (AC-005, AC-006)
- [x] 5. Titel neben langem Knopf (AC-007)
- [x] 6. Kalender „Bis …“ hält das Feld (AC-008)
- [x] 7. Leertexte: Filter genannt, kompakt bei Tastatur (AC-009, AC-010)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; iPhone-Simulator hell und dunkel

## Nachweis

**Tests:**

- Erst rot, dann grün:
  - core: `pantryCheckEdited` und `activityEmptyState`.
  - ui: `useTapFocusInPlace`/`useCaretNotAtStart` (3), `MonthCalendar`, `titleOnOwnLine`/
    `titleBalance`, `toastEdge`/`keyboardToastEdge`, die Lücke weiter unten, `keptToastPlace` (2)
    und `EmptyState`.
- Ohne Rot-Lauf hinzugekommen: `caretAtPoint` (4 Tests, neue Datei) und der e2e-Test zu AC-001.
  Den e2e-Test prüft nur der Typecheck; e2e läuft erst vor dem Release.
- `pnpm format:check && pnpm check` grün.

**iPhone-Simulator, Safari.** Die Bilder liegen in `tmp/ux-review-9/fix-0183/`.

| Befund                     | Ergebnis                         | Belege                                                                                                               |
| -------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| F9-05 Abbrechen speichert  | behoben 3/3                      | Vorher gespeichert; nachher ohne „Abbrechen“, 2× hell, 1× dunkel (`f05d3`)                                           |
| F9-04 Cursor ans Ende      | behoben 3/3                      | Feldwechsel hell „deqr“, ruhendes Feld hell „Lies qalle“, dunkel „Fahrten qnach“; installierte App nicht geprüft     |
| S9-09 Verlauf leer         | nicht geändert                   | Entscheidung 3, Offene Fragen                                                                                        |
| E9-08 Rückfrage ohne Grund | behoben 3/3                      | Unverändert ohne Frage (hell, dunkel), echte Änderung fragt, hin und zurück fragt nicht                              |
| E9-04 Hinweis springt      | behoben 5/5                      | Kein Sprung in 5 Läufen (`e04r3e`–`g` dunkel, `e04r4b`/`c` hell, `e04r5b`–`d` dunkel)                                |
| F9-13 Hinweis über Kopf    | behoben 3/3, Rest nach AC-006    | „Bereich anlegen“ (`f13e` dunkel) und 2× „gelöscht“ (`f13j`, `f13n` hell). Volle Liste im Einkaufen: oben (`e04r4b`) |
| F9-14 Titel eigene Zeile   | behoben 3/3, Rest Entscheidung 5 | „Eintragen · 6/18 Packstücke“ (2× hell), „Am Di 22.12. Vormittag einplanen“ (hell, dunkel)                           |
| F9-18 Kalender klappt zu   | behoben 3/3                      | 2× dunkel, 1× hell: Tastatur bleibt, Datum gesetzt, › geht                                                           |
| F9-19 Verwalten verzerrt   | nicht nachgestellt 0/2           | `f19v/grid1b.png` (dunkel), `f19v/grid2.png` (hell); Entscheidung 4                                                  |
| S9-17 Leertext Gemerkt     | behoben 2/2                      | hell, dunkel: „Keine Aktivitäten unter „Gemerkt“ für „Zzq““                                                          |
| S9-18 Leertext-Knöpfe      | behoben 3/3                      | Aktivitäten hell und dunkel, Restaurants dunkel                                                                      |
