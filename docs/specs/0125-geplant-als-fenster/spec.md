---
status: umgesetzt
datum: 2026-12-10
---

# 0125 — Geplant: der Kalendereintrag als Fenster über der Seite

**Quelle:** Enricos Rückmeldung zu Spec 0122 (10.12.2026): „wenn man auf dem handy auf geplant
klickt, navigiert man in kalender -> da sollte das kalenderitem nur als dialog aufgehen (wie
aktuell, aber ohne in kalender zu navigieren); eigentlich auch auf dem desktop, also selbes
verhalten!“ **Kritischer Pfad:** nein (keine neue Schreibweise; das Fenster schreibt über die
bestehenden Wege).

## Ziel

Ein Tipp auf ein Mal unter „Geplant“ an einem Rezept, Restaurant oder einer Aktivität öffnet das
Fenster dieses Kalendereintrags (oder des Termins einer [Serie](../../../.agents/glossary.md#serie))
direkt über der Seite, auf dem Handy und am Desktop gleich. Man bleibt auf der Seite: Schließen
führt zurück zum Rezept, Restaurant oder zur Aktivität, nicht in den Kalender.

## Nicht-Ziele

- Ein neues Fenster: es ist dasselbe Fenster wie im Kalender, mit denselben Feldern und Knöpfen.
- „Besuche“/„Gekocht“: ein Tipp auf ein vergangenes Mal öffnet weiter den Kalender in seiner
  Woche (Spec 0079); Enricos Rückmeldung betrifft nur „Geplant“.
- Benachrichtigungen, „Übersicht“ und KI-Agent springen weiter in den Kalender.
- Am Desktop ein Fenster an der Seite statt eines Dialogs (Entscheidung 3).

## Anforderungen

**REQ-001 — „Geplant“ öffnet das Fenster über der Seite.** Ein Tipp auf eine Zeile unter
„Geplant“ öffnet über der Seite das Fenster des Eintrags (bei einer Serie das Fenster ihres
Termins), auf jeder Breite als dasselbe Fenster wie im Kalender; die Adresse bleibt die der Seite
und bekommt nur das Fenster dazu (`?eintrag=<id>` bzw. `?serie=<id>&termin=<Tag>`). Schließen (✕,
„Fertig“, Escape, Zurück des Browsers, Wischen zurück in Safari) lässt die Seite stehen, wie sie
war. Ersetzt Spec 0122, REQ-003 (AC-011, AC-012) und Entscheidung 4. Quelle: Rückmeldung. Offline:
offline vollständig zum Öffnen und Lesen (Cache); Ändern im Fenster wie bisher nur online, mit dem
Hinweis des Fensters.

- AC-001: Angenommen „Dialog Mondo“ steht übermorgen um „19:30“ im Kalender · Wenn ich auf seiner
  Seite in „Geplant“ auf die Zeile tippe · Dann ist das Fenster des Eintrags offen Und die Adresse
  ist weiter `/restaurant/<id>` mit `eintrag=<id>` Und die Seite des Restaurants steht darunter
- AC-002: Angenommen das Fenster aus AC-001 ist offen · Wenn ich Zurück im Browser wähle · Dann ist
  das Fenster zu Und ich bin auf der Seite von „Dialog Mondo“ ohne `eintrag` in der Adresse
- AC-003: Angenommen „Dialog Bouldern“ ist wöchentlich geplant · Wenn ich auf seiner Seite auf den
  Serien-Termin unter „Geplant“ tippe · Dann ist das Fenster des Termins offen Und die Adresse ist
  `/aktivitaet/<id>` mit `serie` und `termin`
- AC-004: Angenommen ohne Netz · Wenn ich auf die Zeile aus AC-001 tippe · Dann ist das Fenster
  offen Und seine Felder sind ausgegraut mit „Offline – zum Bearbeiten brauchst du Netz“
- AC-005: Angenommen die Adresse nennt `eintrag=<id>` eines Eintrags, den es nicht mehr gibt ·
  Wenn ich sie öffne · Dann steht die Seite ohne Fenster Und ein Hinweis sagt „Diesen Eintrag gibt
  es nicht mehr“
- AC-006: Angenommen ein Restaurant steht neben der Liste in „Erleben“ (Desktop) · Wenn ich dort
  in „Geplant“ tippe · Dann öffnet das Fenster über „Erleben“ Und Liste und Restaurant bleiben

**REQ-002 — Kein Knopf zur Seite, auf der man schon ist.** Steht das Fenster über der Seite des
Rezepts, Restaurants oder der Aktivität, die der Eintrag plant, fehlt sein „Rezept öffnen“,
„Restaurant öffnen“ bzw. „Aktivität öffnen“; „Route“, „Auf die Liste“ und „Sammlung öffnen“ (eine
andere Seite) bleiben. Quelle: Folge der Rückmeldung (ein Knopf, der dieselbe Seite noch einmal
öffnet, wäre ein Umweg). Offline: offline vollständig.

- AC-007: Angenommen das Fenster aus AC-001 · Dann gibt es darin kein „Restaurant öffnen“ Und
  „Route“ steht da, wenn das Restaurant einen Kartenlink hat
- AC-008: Angenommen „Dialog Lasagne“ steht in der Sammlung „Dialog Pastaabend“ morgen im
  Kalender · Wenn ich auf der Seite von „Dialog Lasagne“ die Zeile unter „Geplant“ öffne · Dann
  steht im Fenster „Sammlung öffnen“

**REQ-003 — Was im Fenster geändert wird, zeigt die Seite sofort.** Verschieben, Entfernen, Absagen
oder Übernehmen im Fenster ändert „Geplant“ und „Besuche“ der Seite darunter aus dem Cache; ein
entfernter Eintrag schließt das Fenster. Wird der Eintrag auf einem anderen Gerät gelöscht, während
das Fenster offen ist, geht das Fenster zu. Quelle: Folge der Rückmeldung. Offline: offline lesend
(Ändern braucht Netz wie im Kalender).

- AC-009: Angenommen das Fenster aus AC-001 ist offen · Wenn ich „Entfernen“ bestätige · Dann ist
  das Fenster zu Und die Zeile ist aus „Geplant“ verschwunden Und ich bin auf der Seite von
  „Dialog Mondo“
- AC-010: Angenommen das Fenster aus AC-001 ist offen · Wenn der Eintrag auf einem anderen Gerät
  gelöscht wird und die Seite synchronisiert · Dann ist das Fenster zu Und die Zeile aus
  „Geplant“ verschwunden

## Entscheidungen

1. **Das Fenster steht in der Adresse der Seite** (`eintrag`, `serie`, `termin` wie im Kalender,
   Spec 0019, REQ-012): Öffnen legt einen Verlaufseintrag an, also schließen Zurück des Browsers
   und das Wischen zurück in Safari das Fenster, nicht die Seite; ein Neuladen zeigt es wieder.
   Verworfen: ein Fenster nur im Speicher der Seite (Zurück hätte die Seite verlassen).
2. **Welche Adresse:** die Seite, auf der die Zeile steht, sagt es ihrem Inhalt
   (`PlannedWindowPage`): `/rezept/<id>`, `/restaurant/<id>`, `/aktivitaet/<id>` und `/erleben`
   (Restaurant, Aktivität und Rezept neben der Liste). Neben dem KI-Agent steht das Fenster wie
   alle Fenster dort im Speicher (Spec 0075, `LocalPageParams`).
3. **Desktop wie Handy:** dasselbe `Sheet` wie im Kalender, das ab Tablet als Dialog über der
   Seite steht. Kein Wechsel in den Kalender, kein eigenes Seitenfenster.
4. **Knopf zur eigenen Seite** (REQ-002): fehlt, statt das Fenster zu schließen oder die Seite
   noch einmal zu öffnen (Regel „keine doppelten Knöpfe“). Andere Seiten öffnen sich darüber; das
   Fenster bleibt wie im Kalender versteckt offen und steht beim Zurück wieder da (Spec 0106).
5. **Ein nicht mehr vorhandener Eintrag** in der Adresse: Hinweis und kein Fenster, wie im
   Kalender (Spec 0019, AC-052). `serie` und `termin` gehören wie `eintrag` zu den Parametern, die
   eine Startseite beim erneuten Wählen vergisst; das gilt damit auch für den Kalender.
6. **Keine Modulzyklen** (11.12.2026, e2e des Sammelzweigs: der Dev-Smoke-Test schlug auf
   Metros „Require cycle“ an): Das Fenster bleibt neben „Geplant“ in `visits.tsx` (REQ-003), die
   geteilten Teile sind eigene Module ohne Rückweg. `VisitStars` steht in
   `features/shell/visit-stars.tsx` (die Fenster des Kalenders zeigen die Sterne, `visits.tsx`
   öffnet die Fenster), und `useAgentOpen`/`OpenTarget` stehen in
   `features/ai-agent/agent-open-context.tsx`, getrennt vom Betrachter `AgentOpenHost`, der die
   Seiten von Rezept, Restaurant und Aktivität zeigt (der Text einer Antwort im Fenster braucht
   nur das Öffnen, nicht den Betrachter). Verworfen: das Fenster eine Ebene höher in den
   Routen zusammensetzen (neben dem KI-Agent bräuchte `AgentOpenHost` es ebenfalls, der Zyklus
   bliebe über die Antwort) und ein spätes `require` (verdeckt den Zyklus nur).

## Daten

Liest `meal_plan_entries`, `activity_series`, `activity_series_exceptions` aus dem Cache wie
bisher. Geschrieben wird nur über die Wege des Eintrags- und Termin-Fensters. Keine
Schema-Änderung. Neu in der Adresse von `rezept`, `restaurant`, `aktivitaet` und `rezepte`:
`eintrag`, `serie`, `termin`.

## Umsetzung

- [x] 1. Adresse: `eintrag`, `serie`, `termin` für die vier Seiten in `packages/core`
      (`url-params`), `serie`/`termin` als öffnende Parameter (Unit-Tests rot zuerst)
- [x] 2. „Geplant“ öffnet `EntrySheet` bzw. `SeriesOccurrenceSheet` über der Seite
      (`visits.tsx`), Knopf zur eigenen Seite weg (AC-001–AC-010)
- [x] 3. e2e `e2e/rundgang-geplant-fenster-0125.spec.ts` Handy und Desktop, rot zuerst; Spec-0122-e2e
      angepasst
- [x] 4. Selbsttest Desktop (Playwright) und iPhone-Simulator, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Unit rot → grün:** `url-params.test.ts` ohne die neuen Parameter 9 von 83 rot (AC-001,
  AC-003, AC-005 je Seite, Entscheidung 5), danach 83 von 83 grün.
- **e2e rot → grün** (eigener Playwright-Lauf gegen den Dev-Server, ohne Datenbank-Reset):
  `rundgang-geplant-fenster-0125.spec.ts` vorher Handy 3 und Desktop 4 rot (die Zeile sprang in
  den Kalender), danach alle grün; `rundgang-geplant-0122.spec.ts` auf das Fenster über der Seite
  angepasst und grün.
- **Selbsttest 10.12.2026:** Desktop (1440 px, Playwright) Restaurant und Aktivität hell und
  dunkel: das Fenster steht als Dialog über der Seite, ohne „Restaurant öffnen“/„Aktivität öffnen“.
  iPhone-Simulator (Safari, iPhone Air): Restaurant hell, Tipp auf „Geplant“ öffnet das Blatt über
  der Seite, Zurück in Safari schließt es und die Seite steht an derselben Stelle; Aktivität dunkel,
  Tipp öffnet den Serien-Termin über der Seite. Testhaushalte „Dialog …“ danach gelöscht.
- `pnpm format:check && pnpm check && pnpm build:web` grün.
- **Modulzyklen (Entscheidung 6), 11.12.2026:** CI-e2e 48682759788 (dev) rot mit sechs „Require
  cycle“ über `visits.tsx`; eine Probe gegen den eigenen Dev-Server (Anmelden, Übersicht) war mit
  einem absichtlich wieder eingebauten Zyklus rot, nach der Aufteilung grün; ein Import-Graph über
  `apps/app/src` findet keinen Zyklus mehr. `rundgang-geplant-fenster-0125.spec.ts` lokal Handy
  und Desktop 7 von 7 grün.
