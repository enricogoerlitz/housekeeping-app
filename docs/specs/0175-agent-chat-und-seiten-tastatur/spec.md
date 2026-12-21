---
status: umgesetzt
datum: 2026-12-21
---

# 0175 — Agent-Chat und Seiten mit Tastatur

**Quelle:** UX-Review 6 (`tmp/ux-review-6/seiten-chat.md`: S6-02 bis S6-09, S6-12, S6-14, S6-15;
`einkauf-kalender-haushalt.md`: E6-05, E6-06, E6-08, E6-10), alle „sollte“ und nice-to-have von
Enrico freigegeben. **Kritischer Pfad:** nein (nur Oberfläche, keine Daten, kein Sync).

## Ziel

Die Eingabe des KI-Agenten und „Was fehlt?“ bewegen sich mit der iPhone-Tastatur, nicht vor ihr
und nicht nach ihr: kein Sprung vorweg, kein Stehenbleiben beim Schließen, keine leere Fläche. Im
leeren Chat bleibt der Gruß, Prompts und Diktat verschieben nichts. Schwebende Knöpfe verdecken
keine Bedienelemente, Meldungen erscheinen gleich an ihrem Platz, ein Feld rutscht nach dem
Hinzufügen nicht hinter die Tastatur.

## Nicht-Ziele

- Tipps, die bei offener Tastatur verschluckt werden (S6-01, S6-10, S6-11, S6-13): Spec 0173.
- Rückfragen und ruhiges Schließen von Fenstern: Spec 0174. Sport: nicht angefasst.
- Keine neue Bewegung am Desktop; dort gibt es keine Bildschirmtastatur.

## Messung (Simulator, Produktions-Build, 21.12.)

- Nach dem Tipp zeichnet WebKit bis zur Meldung der Tastatur keine Bilder (Safari ~90 ms, App vom
  Home-Bildschirm ~140 ms). Ein Anheben mit dem Tipp wird darum erst mit der Meldung sichtbar, als
  Sprung von bis zu 245 pt vor der Tastatur (S6-02).
- Die Tastatur steigt in ~350 ms auf `cubic-bezier(0.25, 0.9, 0.3, 1)` (±3 %) und beginnt ~20 ms
  nach der Meldung, in Safari wie in der installierten App.
- Beim Schließen sinkt sie in ~120 ms auf `cubic-bezier(0.1, 0.1, 0.65, 1)`, ab ~36 ms (Safari)
  bzw. ~44 ms (App) nach dem Verlust des Cursors. Das Feld wartete bisher zwei Bilder nach dem
  ersten Zeichnen und lief ihr dann nach (Safari 3–4 Bilder, App bis 8 Bilder, dann ein Sprung).
- Mit der Umsetzung, Abstand Feld zu Tastaturkante je Bild: Safari Öffnen −9/+13/+12 ms, Schließen
  0–7 ms; App Öffnen −19/+2/−7 ms, Schließen ≤ 12 ms.

## Anforderungen

Offline gilt für alle: unverändert, die Tastatur braucht kein Netz.

**REQ-001 — Feld auf der Bahn der Tastatur (S6-02, S6-03, S6-05, E6-08).** Schwebende Eingaben
(Agent, „Was fehlt?“, „+ Posten“) folgen der Zeitachse der Tastatur, nicht dem ersten Bild, das
WebKit zeichnet.

- AC-001: Angenommen ein schwebendes Feld · Wenn es angetippt wird · Dann bleibt es stehen, bis die
  Tastatur gemeldet ist (kein Anheben vorweg)
- AC-002: Angenommen die Tastatur wird gemeldet · Wenn das Feld gleitet · Dann auf der Kurve der
  Tastatur und zu ihrer Startzeit (20 ms nach der Meldung)
- AC-003: Angenommen eine offene Tastatur · Wenn das Feld den Cursor verliert · Dann sinkt es mit
  der Tastatur (Startzeit fest ab dem Verlust), auch wenn WebKit Bilder auslässt
- AC-004: Angenommen das Feld sinkt · Wenn sich der Platz darunter mitten im Sinken ändert (Rand,
  Tab-Leiste) · Dann geht es von seiner Stelle auf der Zeitachse weiter, nicht von vorn
- AC-005: Angenommen die Liste mit Korb · Wenn die Tastatur geht · Dann kommt der Korb mit der
  Seitenhöhe zurück, nicht ein Rendern später

**REQ-002 — Agent-Chat (S6-04, S6-06, S6-07, S6-08, S6-09).**

- AC-006: Angenommen ein leerer Chat mit sichtbarer „Auswahl“ · Wenn die Tastatur kommt · Dann
  bleiben Gruß und Vorschläge sichtbar (kein Platz für den Knopf ohne Nachrichten)
- AC-007: Angenommen ein Chat am Ende · Wenn die Tastatur kommt · Dann endet die letzte Nachricht
  mit normaler Luft über der Eingabe (der Platz für die „Auswahl“ geht mit der Tastatur)
- AC-008: Angenommen offene Tastatur · Wenn „+ › Prompts“ getippt wird · Dann kommt das Blatt in
  einer Bewegung, ohne Nachsteigen und ohne blauen Fokusrahmen
- AC-009: Angenommen ein langer Prompt · Wenn er eingefügt wird · Dann zeigt das Feld sein Ende mit
  dem Cursor
- AC-010: Angenommen Diktieren ohne Mikrofon-Freigabe · Wenn der Hinweis erscheint · Dann steht er
  über dem Feld bei den anderen Hinweisen, und die Eingabe bleibt unter dem Titel

**REQ-003 — Seiten (S6-12, S6-14, S6-15, E6-05, E6-06, E6-10).**

- AC-011: Angenommen „Rezept bearbeiten“ mit offener Tastatur · Wenn ein Chip getippt wird · Dann
  steht kein leerer Streifen über der Tastatur (seit Spec 0173 bleibt sie offen)
- AC-012: Angenommen ein schwebender Knopf · Wenn er über einem kleinen Bedienelement (Herz,
  „Notiz hinzufügen“) oder einem Textfeld steht · Dann weicht er aus, bis es weggescrollt ist
- AC-013: Angenommen die Liste mit etwas zu kaufen · Wenn sie gescrollt wird · Dann verdeckt der
  Korb kein „+“: er steht in der Zeile von „Was fehlt?“
- AC-014: Angenommen eine Reisetasche · Wenn ein Packstück mit Eingabe hinzukommt · Dann steht das
  Feld danach ganz über der Tastatur
- AC-015: Angenommen „Was fehlt?“ mit Vorschlag · Wenn ein Vorschlag-Chip getippt wird · Dann
  erscheint die Meldung gleich über der Eingabezeile, nie auf dem Feld
- AC-016: Angenommen ein Restaurant-Kommentar mit offener Tastatur · Wenn „Notiz hinzufügen“
  getippt wird · Dann zeigt das Fenster die Notiz ohne Sprung vom Namen

## Entscheidungen

1. Abweichung von Spec 0091 (N-12) und 0168 (AC-015): Das schwebende Feld hebt sich nicht mehr mit
   dem Tipp. Es gleitet ab der Meldung auf der gemessenen Kurve (350 ms), Startzeit 20 ms nach der
   Meldung, an der Uhr statt am ersten gezeichneten Bild ausgerichtet. Grund: siehe „Messung“.
2. Beim Schließen läuft das Sinken (120 ms) mit fester Startzeit ab dem Verlust des Cursors (Safari
   +36 ms, App +44 ms), statt zwei Bilder zu warten (ersetzt die Wartezeit aus Spec 0117). Ändert
   sich der Platz mitten im Sinken, geht es vom Stand an der Uhr weiter (AC-004).
3. Der Platz für die „Auswahl“ unter dem Chat steht nur in einem Gespräch und geht per
   `KEYBOARD_HIDES` mit der Seitenhöhe; der Diktat-Hinweis des Agenten steht im Hinweis-Glas über
   dem Feld (`DictationField` mit `errorBelow={false}`). Mit offenen Hinweisen und Tastatur wächst
   das Feld höchstens auf 4 statt 7 Zeilen, damit es unter dem Titel bleibt.
4. Der Korb der Liste steht auf dem Handy rechts neben „Was fehlt?“ statt schwebend darüber; er
   geht mit der Tastatur (CSS) und kommt mit ihr zurück. Die Gleit-Messung zählt Ausgeblendetes in
   einer Zeile nicht als Höhe.
5. Der schwebende Knopf (`Fab`) weicht wie bei den Hauptaktionen (Spec 0116, V-28) auch aus, wenn
   er ein Textfeld oder ein Bedienelement zu mehr als einem Viertel verdeckt. Er schaut nicht nur
   beim Scrollen nach, sondern auch, wenn sich die Seite ändert, und 500 ms danach noch einmal
   (die neue Seite gleitet erst nach ihrem Inhalt an ihren Platz).
6. Eine Meldung misst das Feld mit dem Cursor ohne Safaris Schutz-Verschiebung (`fieldBox`), die
   für ein Bild beim Fokus gilt.
7. AC-011 (S6-12) ist mit Spec 0173 anders gelöst: ein Auswahl-Chip lässt Cursor und Tastatur im
   Feld (`KEEPS_FIELD`), es gibt kein Schließen mehr. Die Tastatur gilt nach Spec 0173 erst nach
   dem Klick des Tipps als gehend; ein Tipp auf kein Bedienelement (leerer Chat) bekommt von iOS
   keinen Klick, dort wartet die App nicht mehr 300 ms darauf (sonst stand die Agent-Eingabe beim
   Schließen so lange über der sinkenden Tastatur, S6-03).
8. Das Fenster (`Sheet`) bekommt `outlineStyle: 'none'`: WebKit zeichnete den blauen Fokusrahmen
   bei `auto` in jeder Breite (S6-06).
9. „Notiz hinzufügen“ öffnet das Restaurant-Fenster gleich an der Notiz (`useRevealOnShow`), die
   Reisetasche hält das Feld nach dem Hinzufügen im Blick (`revealInScrollParent`).
10. Geteilte Dateien mit Spec 0173: `keyboard.web.ts` (Feldmaß, kein Warten ohne Bedienelement),
    `keyboard.ts` (Zwilling `fieldBox`) und `overlay.tsx` (zwei Zeilen). Keine Änderung an Sheet-
    Bewegung oder Autofokus. Seit 0173 endet die App in Safari 24 pt über der Adressleiste; die
    Agent-Eingabe gleitet darum entsprechend weiter.

## Daten

Entfällt: keine Daten, kein Schema.

## Umsetzung

- [x] Feld auf der Bahn der Tastatur, Öffnen und Schließen (AC-001 bis AC-004)
- [x] Korb mit der Seitenhöhe und neben „Was fehlt?“ (AC-005, AC-013)
- [x] Agent: Platz für die „Auswahl“, Gruß, Prompts, Einfügen, Diktat (AC-006 bis AC-010)
- [x] Chip in „Rezept bearbeiten“ (AC-011, mit Spec 0173), kein Warten ohne Bedienelement
- [x] Schwebender Knopf weicht aus (AC-012), Reisetasche (AC-014), Meldung (AC-015), Notiz (AC-016)
- [x] Simulator Safari und installierte App, hell und dunkel, je Befund drei Läufe
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- Tests rot gezeigt, dann grün: `keyboard-glide.test.tsx` (AC-001 bis AC-005), `keyboard.test.tsx`
  (AC-003 ohne Bedienelement, AC-011, AC-015), `overlay.test.tsx` (AC-008), `avoided-bands.test.tsx` (AC-012, auch Seitenwechsel
  und Nachgleiten). `pnpm format:check && pnpm check && pnpm build:web` grün; e2e nur angepasst
  (`rundgang-handy.spec.ts`: Korb neben „Was fehlt?“) und typgeprüft, nicht gelaufen.
- Simulator (iPhone, Produktions-Build), Safari und App vom Home-Bildschirm, hell und dunkel,
  Bilder in `tmp/ux-review-6/fix-0175/`:

| Befund                            | Ergebnis                                                                                                                                              |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| S6-02, S6-03, S6-05 Gleiten       | 6/6 (Safari 3, App 3; Video je Bild, siehe „Messung“); nach Rebase auf 0173 Safari Schließen 3/3 (höchstens 1–2 Bilder hinter der Tastatur zu Beginn) |
| S6-04 Gruß bleibt                 | 5/5 (Safari dunkel und hell, App)                                                                                                                     |
| S6-06 Prompts-Blatt               | 3/3 ohne Fokusrahmen (Safari hell, mit und ohne Tastatur)                                                                                             |
| S6-07 Luft am Chat-Ende           | 3/3                                                                                                                                                   |
| S6-08 Ende des Prompts            | 3/3                                                                                                                                                   |
| S6-09 Diktat-Hinweis              | 3/3 über dem Feld, Eingabe unter dem Titel                                                                                                            |
| S6-12 Chip in „Rezept bearbeiten“ | 3/3 Tastatur bleibt, nichts springt (nach Rebase auf 0173)                                                                                            |
| S6-14 Knopf weicht aus            | 3/3 Herzen (Rezepte), 3/3 „Notiz hinzufügen“ (Sushi Kyoto)                                                                                            |
| S6-15 Notiz im Fenster            | 2/2 ohne Sprung, mit und ohne Tastatur                                                                                                                |
| E6-05 Reisetasche                 | 10/10 Hinzufügen, Feld stets über der Tastatur                                                                                                        |
| E6-06 Meldung vom Chip            | 3/3 direkt über der Eingabezeile                                                                                                                      |
| E6-08 Korb beim Schließen         | 3/3 zurück mit der Seitenhöhe                                                                                                                         |
| E6-10 Korb neben „Was fehlt?“     | 3/3 (App dunkel, Safari hell und dunkel)                                                                                                              |

Testdaten mit „R6c “ (Chats, Tasche, Posten, Artikel) wieder gelöscht.

## Risiken und offene Punkte

| Punkt                                                                                                                    | Umgang                                             |
| ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| WebKit zeichnet nach dem Tipp keine Bilder; im ersten Bild der Tastatur kann sie das Feld kurz überdecken (v. a. Liste)  | nicht lösbar ohne eigene Tastatur; vermerkt        |
| S6-06: Das Prompts-Blatt erscheint nach ~100 ms ohne Bild und steigt ~25 pt nach                                         | Sheet-Bewegung gehört zu Spec 0173                 |
| Schließen mit „✓“ der Tastatur in „Rezept bearbeiten“: die Seite zeichnet ihre volle Höhe 2–3 Bilder nach dem Sinkbeginn | WebKit zeichnet spät; beobachten                   |
| Ein Tipp knapp neben einem Bedienelement: iOS kann den Klick darauf verlegen, die App wartet dort nicht                  | selten; Spec 0173 AC-009 bleibt für Bedienelemente |
| S6-14: der Knopf ist nach dem Öffnen einer Seite bis ~0,5 s sichtbar, dann weicht er aus                                 | bewusst (Seite gleitet erst ein)                   |
| E6-06: die Meldung kann den Mengen-Stepper einer Zeile kurz verdecken                                                    | wie bisher, Meldung verschwindet selbst            |
| Löscht man den offenen Chat, zeigt der Agent „Chat nicht gefunden“                                                       | vorhanden vor 0175, nicht Teil dieser Spec         |
| Überschneidung mit Spec 0173 in `keyboard.web.ts`, `keyboard.ts`, `overlay.tsx`                                          | rebased, Konflikte zugunsten von 0173 gelöst       |
