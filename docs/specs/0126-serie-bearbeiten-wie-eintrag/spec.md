---
status: umgesetzt
datum: 2026-12-10
---

# 0126 — „Serie bearbeiten“ sieht aus wie das Fenster eines Eintrags

**Quelle:** Befund V-44 aus Review 4 („Serienfenster sieht anders aus als das
Einzeleintragsfenster“), in Spec 0116 zurückgestellt (REQ-015, Entscheidung 8). Enrico hat Option A
gewählt: gleicher Aufbau wie das Fenster eines einzelnen Eintrags, aber mit ausdrücklichem
„Speichern“. **Kritischer Pfad:** nein (Darstellung; gespeichert wird wie bisher).

## Ziel

Wer eine [Serie](../../../.agents/glossary.md#serie) bearbeitet, findet die Felder an denselben
Stellen und mit denselben Abständen wie im Fenster eines einzelnen Eintrags, die Knöpfe im Kopf des
Fensters. Weil eine Änderung alle künftigen Termine trifft, wird sie weiter erst mit „Speichern“
übernommen.

## Nicht-Ziele

- Live-Speichern für Serien (jede Änderung sofort): bewusst nicht, eine Änderung trifft alle
  künftigen Termine.
- Ein gemeinsames Fenster für Serie und Einzeleintrag; „Termin verschieben“ und die Ansicht des
  Termins bleiben, wie sie sind.
- Neue Felder: die Notiz der Serie gibt es seit Spec 0119 (V-03), sie bekommt nur ihren Platz und
  ihr Aussehen wie beim Eintrag.

## Anforderungen

**REQ-001 — Reihenfolge und Abstände wie beim Eintrag.** „Serie bearbeiten“ zeigt nach dem Hinweis,
was die Änderung trifft, in dieser Reihenfolge: „Wer ist dabei?“ (bei Rezept und Restaurant „Wer
isst mit?“), „Uhrzeit (optional)“, „Zusatz“, „Notiz“, „Erinnern“, „Rhythmus“,
„Tageszeit“ — mit den Abständen, Überschriften, Platzhaltern und Hinweisen des Eintrags-Fensters.
Quelle: V-44. Offline: offline lesend (Ändern braucht Netz, Felder ausgegraut wie bisher).

- AC-001: Angenommen die Serie „Dialog Bouldern“ · Wenn ich „Serie bearbeiten“ öffne · Dann stehen
  „Wer ist dabei?“, „Uhrzeit (optional)“, „Zusatz“, „Notiz“, „Erinnern“, „Rhythmus“ und
  „Tageszeit“ in dieser Reihenfolge untereinander
- AC-002: Angenommen die Serie hat die Notiz „Kreide mitnehmen“ · Wenn ich „Serie bearbeiten“
  öffne · Dann steht „Kreide mitnehmen“ im Feld „Notiz“ mit dem Hinweis zu Markdown

**REQ-002 — Knöpfe im Kopf, mit „Speichern“.** Am Handy stehen „‹ Zurück“ (zurück zum Termin) und
„Speichern“ im Kopf des Fensters, ab Tablet unten wie beim Eintrag; die Knöpfe unter den Feldern
entfallen. Gespeichert wird nur mit „Speichern“; ✕ und „Zurück“ verwerfen die Änderung wie bisher.
Ohne Rhythmus („Einmalig“) heißt der Knopf „Als Einzeltermin speichern“. Quelle: V-44, Enricos
Entscheidung (Option A). Offline: offline lesend („Speichern“ ausgegraut).

- AC-003: Angenommen „Serie bearbeiten“ ist auf dem Handy offen · Dann stehen „Zurück“ und
  „Speichern“ im Kopf Und unter „Tageszeit“ steht kein Knopf
- AC-004: Angenommen ich ändere „Zusatz“ auf „Halle B“ · Wenn ich „Speichern“ wähle · Dann zeigt
  der Termin „Dialog Bouldern (Halle B)“ Und ein Hinweis sagt „Serie ab heute geändert“ (die Serie
  hat schon vergangene Termine)
- AC-005: Angenommen ich ändere „Zusatz“ · Wenn ich „Zurück“ wähle · Dann zeigt der Termin den
  alten Zusatz Und nichts wurde gespeichert
- AC-006: Angenommen die Notiz ist länger als erlaubt · Wenn ich „Speichern“ wähle · Dann bleibt
  das Fenster offen mit dem Fehler unter „Notiz“

## Entscheidungen

1. **„Speichern“ bleibt** (Enricos Wahl, Option A): ein Feld nach dem anderen sofort zu speichern,
   würde bei einer Serie jedes Mal alle künftigen Termine umschreiben.
2. **Reihenfolge:** wie im Eintrags-Fenster ab „Wer ist dabei?“; „Verschieben“ gibt es bei der
   Serie nicht; „Rhythmus“ steht an der Stelle von „Wiederholen“ vor „Tageszeit“.
3. **Kopf wie beim Eintrag:** `actions` des Fensters (DESIGN.md, „Fensterkopf“): am Handy
   „‹ Zurück · Serie bearbeiten · Speichern“, ab Tablet unten. Mit `step` gleitet die Bearbeitung
   von rechts herein und zurück wie andere Fenster mit Schritten (Spec 0090, REQ-008).
4. Ersetzt Spec 0116, REQ-015 (`verworfen`) und Entscheidung 8 (OFFEN).

## Daten

Keine Änderung. `activity_series` wird wie bisher über `editActivitySeries` bzw.
`singleFromSeries` geschrieben.

## Umsetzung

- [x] 1. e2e `e2e/rundgang-serie-bearbeiten-0126.spec.ts` rot zuerst (AC-001–AC-006)
- [x] 2. „Serie bearbeiten“ in `series-occurrence-sheet.tsx`: Reihenfolge, Abstände, Kopf
- [x] 3. Spec 0116 auf 0126 verweisen
- [x] 4. Selbsttest Desktop (Playwright) und iPhone-Simulator, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **e2e rot → grün:** `rundgang-serie-bearbeiten-0126.spec.ts` vorher auf Handy und Desktop rot
  (AC-001: die Felder standen in anderer Reihenfolge), danach grün; `rundgang-rhythmus-0097.spec.ts`
  („Als Einzeltermin speichern“) bleibt auf dem Handy grün.
- **Selbsttest 10.12.2026:** Desktop (1440 px) hell und dunkel: Felder wie im Eintrags-Fenster,
  „Zurück“ und „Speichern“ unten. iPhone-Simulator (iPhone Air) dunkel: „‹ Zurück · Serie
  bearbeiten · Speichern“ im Kopf, Reihenfolge bis „Tageszeit“; mit „Einmalig“ heißt der Knopf
  „Als Einzeltermin speichern“ und passt noch in den Kopf. Bei 360 px Breite rückt der Titel dann
  unter die Knöpfe (eingebautes Verhalten des Fensterkopfs).
- `pnpm format:check && pnpm check && pnpm build:web` grün.
