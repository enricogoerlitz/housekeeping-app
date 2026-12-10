---
status: umgesetzt
datum: 2026-12-10
---

# 0122 — Geplant: die nächsten Male am Rezept, Restaurant und an der Aktivität

**Quelle:** Wunsch von Enrico (10.12.2026): „ich hätte gerne noch, dass man bei rezepten,
aktivitäten und restaurants am item nicht nur besuche sieht, sondern auch die nächsten besuche die
geplant sind und zum kalendereintrag springen kann. wichtig: wenn es serien sind, dann einfach für
die serie nur den nächsten Besuch und anzeigen, dass es serie ist; bei normalen kannst du alle
anzeigen. bei serie wäre es ja u.u. unendlich!“ **Kritischer Pfad:** nein (nur Lesen aus dem
lokalen Cache, keine Datenbank-Änderung).

## Ziel

Auf der Seite eines Rezepts, Restaurants oder einer Aktivität sehe ich nicht nur, wann wir es
gemacht haben („Besuche“, bei Rezepten „Gekocht“), sondern auch, wann es als Nächstes im Kalender
steht. Ein Tipp auf so ein Mal öffnet genau diesen Kalendereintrag. Eine [Serie](../../../.agents/glossary.md#serie)
erscheint nur mit ihrem nächsten Termin und ist als Serie zu erkennen, damit die Liste endlich
bleibt.

## Nicht-Ziele

- Alle Termine einer Serie auflisten oder blättern („mehr laden“): nur der nächste je Serie.
- Einplanen, Verschieben oder Absagen direkt in „Geplant“: das bleibt im Kalenderfenster.
- „Vorgemerkt“ (Einträge ohne Tag) in „Geplant“: sie haben keinen Termin.
- Eine Uhrzeit-genaue Grenze zwischen „Geplant“ und „Besuche“ (Entscheidung 1).
- Die Zeile „Zuletzt: vor 12 Tagen · 3 Besuche ›“ und die Zählung der Besuche ändern sich nicht.

## Anforderungen

**REQ-001 — „Geplant“ über den Besuchen.** Auf der Seite eines Rezepts (auch einer Sammlung), eines
Restaurants und einer Aktivität steht über „Besuche“/„Gekocht“ der Abschnitt „Geplant“ mit allen
Einträgen im Kalender ab morgen, die genau dieses Rezept, Restaurant oder diese Aktivität planen,
nach Tag aufsteigend (am selben Tag nach Uhrzeit, ohne Uhrzeit zuerst). Bei einem Rezept zählen,
wie bei „Gekocht“, auch die Tage, an denen eine Sammlung mit ihm geplant ist („mit „Pastaabend““).
Jede Zeile zeigt den Tag wie „Besuche“ („Samstag, 12. Dezember“) und darunter „morgen“ bzw. „in 8
Tagen“, die Uhrzeit und den Zusatz. Ohne geplantes Mal gibt es den Abschnitt nicht. Quelle: Wunsch.
Offline: offline vollständig (liest nur den lokalen Cache).

- AC-001: Angenommen heute ist Donnerstag, 10.12.2026, „Pizzeria Mondo“ steht am 24.12. und am
  12.12. um „19:30“ im Kalender und war am 3.12. · Wenn ich die Seite von „Pizzeria Mondo“ öffne ·
  Dann steht über „Besuche“ der Abschnitt „Geplant“ mit „Samstag, 12. Dezember“ („in 2 Tagen ·
  19:30“) vor „Donnerstag, 24. Dezember“ („in 14 Tagen“) Und „Besuche“ zeigt nur den 3.12.
- AC-002: Angenommen „Pizzeria Mondo“ steht nur heute und am 3.12. im Kalender · Wenn ich die Seite
  öffne · Dann gibt es keinen Abschnitt „Geplant“ Und „Besuche“ zeigt heute („heute“) und den 3.12.
- AC-003: Angenommen „Lasagne“ steht am 14.12. allein und am 15.12. in der Sammlung „Pastaabend“
  im Kalender · Wenn ich die Seite von „Lasagne“ öffne · Dann zeigt „Geplant“ beide Tage, den 15.12.
  mit „mit „Pastaabend““
- AC-004: Angenommen „Lasagne“ ist nur vorgemerkt (ohne Tag) und „Tiramisu“ steht am 14.12. im
  Kalender · Wenn ich die Seite von „Lasagne“ öffne · Dann gibt es keinen Abschnitt „Geplant“ Und
  „Tiramisu“ zählt dort nicht
- AC-005: Angenommen ohne Netz, „Bouldern“ steht am 12.12. im Kalender · Wenn ich die Seite von
  „Bouldern“ öffne · Dann steht „Samstag, 12. Dezember“ unter „Geplant“

**REQ-002 — Eine Serie nur mit ihrem nächsten Termin.** Plant eine Serie das Rezept, Restaurant
oder die Aktivität, steht in „Geplant“ nur ihr nächster Termin ab heute (heute eingeschlossen),
mit dem Symbol der Serie und „Serie, <Rhythmus>“ („Serie, wöchentlich Di“), einsortiert nach seinem
Tag. Ein verschobener Termin steht an seinem neuen Tag, ein abgesagter zählt nicht; eine beendete
Serie fehlt. Quelle: Wunsch („bei serie wäre es ja u.u. unendlich“). Offline: offline vollständig
(die Termine werden auf dem Gerät berechnet).

- AC-006: Angenommen heute ist Donnerstag, 10.12.2026, und „Bouldern“ ist dauerhaft wöchentlich
  dienstags ab 1.12. geplant · Wenn ich die Seite von „Bouldern“ öffne · Dann steht unter „Geplant“
  genau eine Zeile „Dienstag, 15. Dezember“ mit „in 5 Tagen · Serie, wöchentlich Di“
- AC-007: Angenommen die Serie aus AC-006 läuft donnerstags · Dann steht ihr Termin von heute
  („heute“) unter „Geplant“, nicht der nächste Donnerstag
- AC-008: Angenommen der Termin am 15.12. ist auf Mittwoch, 16.12. verschoben · Dann zeigt die Zeile
  „Mittwoch, 16. Dezember“; Angenommen er ist abgesagt · Dann „Dienstag, 22. Dezember“
- AC-009: Angenommen die Serie endete am 8.12. · Dann gibt es keinen Abschnitt „Geplant“
- AC-010: Angenommen neben der Serie steht „Bouldern“ einzeln am 12.12. und am 19.12. im Kalender ·
  Dann zeigt „Geplant“ drei Zeilen: 12.12., 15.12. (Serie), 19.12.

**REQ-003 — Ein Tipp öffnet den Kalendereintrag.** Abgelöst durch
[Spec 0125](../0125-geplant-als-fenster/spec.md): das Fenster öffnet über der Seite, ohne in den
Kalender zu wechseln. Bisher: Ein Tipp auf eine Zeile in „Geplant“ öffnet den
Kalender in der Woche des Tages mit dem Fenster dieses Eintrags, wie ein Tipp im Kalender selbst
(Handy: Blatt von unten, Desktop: Fenster an der Seite); bei einer Serie das Fenster ihres Termins.
Quelle: Wunsch. Offline: offline vollständig (das Fenster liest aus dem Cache; Ändern darin wie
bisher nur online).

- AC-011: Angenommen „Pizzeria Mondo“ steht am 12.12. im Kalender · Wenn ich in „Geplant“ auf
  „Samstag, 12. Dezember“ tippe · Dann zeigt der Kalender die Woche vom 7.12. Und das Fenster des
  Eintrags „Pizzeria Mondo“ ist offen
- AC-012: Angenommen die Serie aus AC-006 · Wenn ich auf „Dienstag, 15. Dezember“ tippe · Dann ist
  das Fenster des Termins vom 15.12. der Serie „Bouldern“ offen
- AC-013: Angenommen der Eintrag vom 12.12. wurde auf einem anderen Gerät gelöscht · Wenn die
  Seite danach synchronisiert · Dann verschwindet die Zeile aus „Geplant“

## Entscheidungen

1. **Grenze heute:** Einzelne Einträge von heute bleiben unter „Besuche“/„Gekocht“ („heute“, mit
   „Wie war’s?“), wie seit Spec 0079; „Geplant“ beginnt bei ihnen morgen. Eine Uhrzeit-Grenze
   hätte Zählung, „Zuletzt“ und Bewerten mitändern müssen und dasselbe Mal an zwei Stellen
   gezeigt. Termine einer Serie stehen nie unter „Besuche“ (Spec 0079, solange unbewertet); ihr
   Termin von heute zählt deshalb zu „Geplant“, sonst wäre er nirgends zu sehen.
2. **Leer = kein Abschnitt:** Ohne geplantes Mal entfällt „Geplant“ ganz; ein Hinweis wäre neues
   Rauschen, „Einplanen“ steht schon oben.
3. **Darstellung wie „Besuche“:** dieselbe Liste (`Section`, `ListRow`), Symbol Kalender, Serie mit
   dem Wiederholen-Symbol des Kalenders; die Zeile darunter „morgen“/„in 8 Tagen“ statt „vor 8
   Tagen“, Uhrzeit, „Serie, <Rhythmus>“ (`seriesRuleLabel`), „mit „Sammlung““ und Zusatz. Keine
   Sterne: bewertet wird, was war.
4. (Abgelöst durch Spec 0125, Entscheidung 1.) **Sprung über die Adresse:** `/kalender?tag=<Tag>&eintrag=<id>` (wie die Benachrichtigungen,
   Spec 0051) bzw. `&serie=<id>&termin=<Tag der Regel>` (Spec 0041). Kein neues Fenster.
5. **Suchweite einer Serie:** der nächste Termin wird bis 800 Tage voraus gesucht (wie
   „Serie bearbeiten“, reicht für jährlich und „alle 52 Wochen“); weiter entfernt gilt als keiner.
6. **Sammlung:** Die Seite einer Sammlung zeigt „Geplant“ wie „Gekocht“ mit, weil beide dieselbe
   Liste nutzen; dort zählen nur ihre eigenen Einträge und Serien.

## Daten

Liest `meal_plan_entries`, `activity_series`, `activity_series_exceptions` und
`collection_recipes` aus dem lokalen Cache. Schreibt nichts, keine Schema-Änderung, keine neuen
personenbezogenen Daten.

## Umsetzung

- [x] 1. `plannedVisits` in `packages/core` (Unit-Tests rot zuerst: AC-001–AC-004, AC-006–AC-010)
- [x] 2. „Geplant“ über `VisitList` (`apps/app/src/features/shell/visits.tsx`), Sprung (AC-011,
      AC-012)
- [x] 3. e2e `e2e/rundgang-geplant-0122.spec.ts`, Handy und Desktop (AC-001, AC-002, AC-005,
      AC-006, AC-011–AC-013)
- [x] 4. Selbsttest Desktop (Playwright) und iPhone-Simulator, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Unit rot → grün:** `planned-visits.test.ts` gegen einen leeren Platzhalter 9 von 12 rot (die
  drei leeren Fälle AC-002, AC-004, AC-009 waren schon grün), mit `plannedVisits` 12 von 12 grün.
- **e2e rot → grün** (eigener Playwright-Lauf gegen den Dev-Server, ohne Datenbank-Reset): ohne
  „Geplant“ Handy und Desktop rot (`restaurant-history-planned` nicht gefunden), danach beide grün,
  auch ohne Netz (AC-005) und nach dem Löschen auf einem anderen Gerät (AC-013).
- **Selbsttest 10.12.2026:** Desktop (1440 px) Restaurant, Aktivität und Rezept hell und dunkel;
  iPhone-Simulator (Safari) Aktivität hell, Tipp auf den Serien-Termin öffnet das Termin-Fenster
  in der Woche 14.–20. Dez; Restaurant dunkel, Tipp auf den Eintrag öffnet sein Fenster; Rezept
  mit „mit „Pastaabend““ hell. Testhaushalt „Vorschau Geplant Selbsttest“ danach gelöscht.
- `pnpm format:check && pnpm check && pnpm build:web` grün.
