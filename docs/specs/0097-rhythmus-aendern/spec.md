---
status: freigegeben
datum: 2026-12-07
---

# 0097 — Rhythmus ändern und beim Neu-Anlegen wählen

**Quelle:** Enrico, Notizen vom 07.12.2026 (`tmp/TMP.md`, Block „Copilot“, „Bug“); am 07.12.
gewählt: „Einmalig“ an einer Serie macht den geöffneten Termin zum Einzeltermin, die Serie endet
davor (A); der Rhythmus eines Einzeltermins wird wie jedes Feld beim Schließen gespeichert.
**Kritischer Pfad:** ja: Löschen (ein Eintrag geht in einer Serie auf, Termine einer Serie
entfallen).

## Ziel

Ich kann den Rhythmus jederzeit ändern: ein einmaliger Eintrag wird zur Serie, eine Serie wird
wieder einmalig oder bekommt einen anderen Rhythmus. Lege ich beim Einplanen ein Rezept, Restaurant
oder eine Aktivität neu an, wähle ich gleich den Rhythmus.

## Nicht-Ziele

- Serien für Sammlungen, Freitext und Reste.
- Einen Rhythmus rückwirkend ändern: „Serie bearbeiten“ gilt weiter ab heute (Spec 0041, AC-009).
- Mehrere Termine einer Serie auf einmal zu Einzelterminen machen.

## Schon erledigt

- Serie → anderer Rhythmus: „Serie bearbeiten“ (Spec 0041, AC-009; `editActivitySeries`).
- Einzeltermin → Serie als eigener Knopf „… einplanen“ (Spec 0070, AC-050; `repeatPlanEntry`).

## Anforderungen

**REQ-001 — Rhythmus eines Eintrags beim Schließen.** Wähle ich im Fenster eines Eintrags (Rezept,
Restaurant, Aktivität mit Tag) einen Rhythmus, wird er beim Schließen wie die anderen Felder
gespeichert: der Eintrag wird zur Serie ab seinem Tag, mit seinen übrigen (auch eben geänderten)
Werten. Der Extra-Knopf „… einplanen“ entfällt. Ersetzt Spec 0070, AC-050 (Knopf). Offline: offline
lesend (der Rhythmus ist offline grau wie die anderen Felder).

- AC-001: Angenommen „Eislaufen“ einmalig heute · Wenn ich „Wöchentlich“ wähle und das Fenster mit ✕
  schließe · Dann steht „Eislaufen“ heute und in einer Woche im Kalender Und die Meldung „„Eislaufen“
  wöchentlich … eingeplant“
- AC-002: Angenommen ich ändere im selben Fenster auch die Uhrzeit auf 10:00 · Wenn ich „Wöchentlich“
  wähle und schließe · Dann tragen alle Termine 10:00
- AC-003: Angenommen ich wähle einen Rhythmus und danach wieder „Einmalig“ · Wenn ich schließe ·
  Dann bleibt es ein einzelner Eintrag
- AC-004: Angenommen ein Fehler beim Speichern (Server lehnt ab) · Dann bleibt das Fenster offen mit
  dem Hinweis Und es gibt weder Serie noch Verlust des Eintrags
- AC-013: Angenommen der Eintrag hat schon Sterne („Wie war’s?“) · Dann ist „Rhythmus“ grau mit dem
  Hinweis „Ein bewerteter Termin bleibt einmalig.“

**REQ-002 — Serie wieder einmalig.** In „Serie bearbeiten“ eines Termins gibt es wieder „Einmalig“.
Speichern macht den geöffneten Termin mit den Werten des Formulars zu einem Einzeltermin; die Serie
endet am Tag davor (vergangene Termine und ihre Sterne bleiben, alle späteren entfallen). Beginnt
die Serie mit diesem Termin, wird sie ganz gelöscht. Offline: offline lesend.

- AC-005: Angenommen „Bouldern“ jeden Mittwoch seit zwei Wochen · Wenn ich den Termin von morgen
  öffne, „Serie bearbeiten“, „Einmalig“ wähle und speichere · Dann steht „Bouldern“ morgen als
  Einzeltermin Und die Mittwoche davor stehen weiter da Und spätere Mittwoche nicht mehr
- AC-006: Angenommen die Serie beginnt mit dem geöffneten Termin · Wenn ich „Einmalig“ speichere ·
  Dann gibt es die Serie nicht mehr Und nur den Einzeltermin
- AC-007: Angenommen im Formular ist auch „Wer ist dabei?“ geändert · Dann trägt der Einzeltermin
  diese Personen
- AC-008: Angenommen „Einmalig“ ist gewählt · Dann heißt der Knopf „Als Einzeltermin speichern“

**REQ-003 — Erst anlegen, dann einplanen.** Lege ich in „Hinzufügen“ ein Rezept, eine Sammlung, ein
Restaurant oder eine Aktivität neu an, legt „Anlegen“ nur das Neue an; danach steht derselbe
Einplanen-Schritt da wie bei etwas Bestehendem, mit dem Neuen gewählt (Tag, Tageszeit, Uhrzeit,
Personen, Rhythmus, Zusatz, Notiz), und erst „Einplanen“ plant. Ersetzt die erste Fassung (Rhythmus im
Anlege-Formular, Vorschau-Feedback 07.12.: „die Dialoge sollen getrennt sein, aber ein Workflow“) und
Spec 0004, AC-021–023 („angelegt und eingeplant“ in einem Schritt). Offline: nur online (wie
„Anlegen“).

- AC-009: Angenommen „Hinzufügen“ für heute · Wenn ich die Aktivität „Yoga im Park“ neu anlege und
  „Anlegen“ wähle · Dann heißt die Meldung „„Yoga im Park“ angelegt – jetzt einplanen“ Und der
  Einplanen-Schritt zeigt „Yoga im Park“
- AC-010: Angenommen der Einplanen-Schritt nach dem Anlegen · Wenn ich 7:00 und „Wöchentlich“ wähle und
  „Einplanen“ · Dann steht „Yoga im Park · 7:00“ heute und in einer Woche im Kalender
- AC-011: Angenommen das Anlege-Formular · Dann gibt es dort keinen Rhythmus und keinen Zusatz Und der
  Knopf heißt „Anlegen“
- AC-012: Angenommen der Name gibt es schon („Gibt es schon“) · Wenn ich „Auswählen“ wähle · Dann
  entsteht nichts Neues

## Entscheidungen

1. REQ-001 nutzt `repeatPlanEntry` (ein Aufruf: Serie an, Eintrag weg); die übrigen geänderten
   Felder gehen vorher in die Serie, damit nichts verloren geht.
2. REQ-002 als ein Befehl `singleFromSeries` (ein `apply_changes`-Aufruf): Eintrag anlegen, Serie
   kürzen oder löschen, Ausnahmen ab dem Termin löschen.
3. REQ-003: „Anlegen“ ruft nur `createRecipe`/`createRestaurant`/`createActivity`; sobald das Neue im
   Cache ist, wählt das Fenster es aus. Schließt man danach ohne „Einplanen“, bleibt das Neue
   angelegt und ungeplant.

## Daten

Keine Schemaänderung. Gelöscht werden: der Eintrag beim Wechsel zur Serie (REQ-001, wie bisher), die
Serie oder ihre Termine ab dem gewählten Tag und deren Ausnahmen (REQ-002).

## Risiken

| Risiko                                       | Gegenmaßnahme                                       | Test                         |
| -------------------------------------------- | --------------------------------------------------- | ---------------------------- |
| Sterne eines Eintrags gehen beim Wechsel mit | bewertete Einträge bieten keinen Rhythmus (Hinweis) | Backend-Test REQ-001         |
| Vergangene Termine verschwinden bei REQ-002  | Serie endet am Tag davor, nicht gelöscht            | Backend-Test AC-005          |
| Teilweise geschrieben (Eintrag ohne Serie)   | ein `commit`, ein Aufruf, alles oder nichts         | Backend-Tests (1 Aufruf)     |
| Fremder Haushalt / abgemeldet                | bestehende RLS von `apply_changes`                  | pgTAP der Serien (bestehend) |

## Umsetzung

- [x] 1. Rhythmus beim Schließen, Knopf weg (AC-001–004, AC-013)
- [x] 2. `singleFromSeries`, „Einmalig“ in „Serie bearbeiten“ (AC-005–008)
- [x] 3. Erst anlegen, dann einplanen (AC-009–012)
- [x] 4. e2e `rundgang-rhythmus-0097`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`

## Nachweis (07.12.2026)

- Nachtrag Vorschau-Feedback 07.12. (REQ-003 neu): e2e `rundgang-rhythmus-0097` AC-009/010 und die
  angepassten Fälle in `rundgang-aktivitaeten` (Z. 739, 776), `rundgang-backend-sync` (653, 712),
  `rundgang-planen-0076` (88, 111), `rundgang-iphone-funde` (130) einzeln grün (14 bestanden).

- Rot zuerst: `commands-activity-series.backend.test.ts` (singleFromSeries) – rot, dann grün.
- `pnpm format:check && pnpm check` – grün; `pnpm build:web` – grün.
- e2e einzeln nach `pnpm db:reset`: `rundgang-rhythmus-0097` – 2 bestanden (Einzeltermin → Serie beim
  Schließen, Serie → „Als Einzeltermin speichern“, neue Aktivität erst angelegt, dann wöchentlich).
- Angesehen (Playwright, Telefon, dunkel): Hinweis „Wird beim Schließen zur Serie ab diesem Tag.“ unter
  dem Rhythmus, kein Extra-Knopf mehr.
