---
status: umgesetzt
datum: 2026-12-11
---

# 0129 — „Übersicht“ in der Tab-Leiste führt zu heute

**Quelle:** Wunsch von Enrico vom 11.12.2026: „ich will auf Übersicht gleiches Verhalten wie im
Kalender – Klick auf Übersicht (aus anderer Seite) → man ist in der zuletzt ausgewählten Woche;
wenn man in Übersicht ist und auf Übersicht klickt, wird man zu ‚heute‘ geleitet.“ Vorbild: Spec
0114, REQ-015. **Kritischer Pfad:** nein (nur Bedienung).

## Ziel

„Übersicht“ in der Tab-Leiste (Handy) und in der Seitenleiste (Desktop) verhält sich wie
„Kalender“: Aus einem anderen Bereich kommt man in die Übersicht zurück, wie man sie verlassen hat
(gezeigter Tag und damit seine sieben Tage). Steht man schon in der Übersicht auf einem anderen Tag,
führt ein Tipp zurück zu heute, genau wie „Heute“.

## Nicht-Ziele

- Kein neuer Knopf und keine neue Bewegung: Der Tipp macht dasselbe wie „Heute“ in der Übersicht.
- Die anderen Bereiche (Erleben, Liste, Haushalt) ändern ihr Verhalten nicht.
- Der gezeigte Tag wird nicht über einen Neustart der App hinaus gemerkt; es zählt die Adresse wie
  bisher (Spec 0019).

## Schon erledigt

- Der erste Tipp aus einem anderen Bereich öffnet die Übersicht mit dem zuletzt gezeigten Tag
  (Spec 0019, REQ-005: Startseiten „wie zuletzt verlassen“, `/?tag=…`). REQ-002 sichert das mit
  Tests ab.

## Anforderungen

**REQ-001 — Tipp in der Übersicht führt zu heute.** Zeigt die Übersicht einen anderen Tag als
heute und ist kein Fenster offen, führt ein Tipp auf „Übersicht“ (Tab-Leiste oder Seitenleiste) zu
heute, wie „Heute“. Zeigt sie heute, scrollt der Tipp nach oben wie bisher. Quelle: Wunsch 11.12.
Offline: offline vollständig.

- AC-001: Angenommen die Übersicht zeigt den Tag in neun Tagen · Wenn ich „Übersicht“ in der
  Tab-Leiste tippe · Dann zeigt sie heute Und „Heute“ ist nicht mehr tippbar
- AC-002: Angenommen die Übersicht zeigt morgen (dieselben sieben Tage wie heute) · Wenn ich
  „Übersicht“ tippe · Dann zeigt sie heute
- AC-003: Angenommen die Übersicht zeigt heute und ist nach unten gescrollt · Wenn ich „Übersicht“
  tippe · Dann bleibt heute Und die Seite steht oben
- AC-004: Angenommen in der Übersicht auf einem anderen Tag ist das Fenster „Neu“ offen · Wenn ich
  „Übersicht“ tippe · Dann ist das Fenster zu Und der Tag bleibt
- AC-005: Angenommen ich bin am Desktop in der Übersicht auf einem anderen Tag · Wenn ich
  „Übersicht“ in der Seitenleiste klicke · Dann zeigt sie heute

**REQ-002 — Aus einem anderen Bereich: der zuletzt gezeigte Tag.** Der erste Tipp auf „Übersicht“
aus einem anderen Bereich öffnet die Übersicht mit dem Tag, den sie beim Verlassen zeigte; erst
ein zweiter Tipp führt zu heute. Quelle: Wunsch 11.12. Offline: offline vollständig.

- AC-006: Angenommen ich habe die Übersicht auf dem Tag in neun Tagen verlassen und bin im Kalender
  · Wenn ich „Übersicht“ tippe · Dann zeigt sie den Tag in neun Tagen Und nach einem zweiten Tipp
  heute

## Entscheidungen

1. Zu heute führt der Tipp, sobald ein anderer Tag als heute gezeigt wird – auch innerhalb der
   sieben Tage von heute (AC-002). Genau dann ist auch „Heute“ tippbar (Spec 0071, AC-022); der
   Kalender prüft den Zeitraum, weil er keinen einzelnen Tag zeigt. Von mir entschieden.
2. Dasselbe am Handy und am Desktop: Tab-Leiste und Seitenleiste nutzen schon für den Kalender
   denselben Weg (`usePressSection`); 0114 nennt „am Handy“, die Umsetzung gilt für beide. Von mir
   entschieden.
3. Ein Mechanismus für beide Bereiche: `tabPressAction` in `core` entscheidet, die Seite meldet
   ihr „Heute“ für ihren Bereich an (`useTabToday`, vorher `useCalendarTabToday`). Ein offenes
   Fenster schließt der erste Tipp wie im Kalender (0114, Entscheidung 5). Eine Kopie der Seite
   neben einer Wischgeste (`PagePreview`) meldet nichts an.
4. AC-004 nur als Unit-Test: Die Fenster der Übersicht decken die Tab-Leiste mit ihrem Schleier ab,
   ein Tipp darauf ist in der App nicht möglich (wie im Kalender, 0114 AC-024 Fenster-Fall).

## Daten

Keine. Gelesen wird nur die Adresse (`tag`).

## Umsetzung

- [x] 1. REQ-001: `tabPressAction` für die Übersicht, Unit-Test rot (AC-001 bis AC-004, AC-006)
- [x] 2. REQ-001: „Heute“ der Übersicht für die Tab-Leiste anmelden, e2e rot (AC-001, AC-003,
      AC-005, AC-006)
- [x] 3. Selbsttest Desktop (Playwright) und iPhone-Simulator, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- Unit `packages/core/src/place.test.ts` („tabPressAction in the overview“): rot vor der Änderung
  (AC-001, AC-002, AC-006: `top` statt `today`), danach 55/55 grün.
- e2e `e2e/rundgang-uebersicht-tab-0129.spec.ts` (Handy und Desktop, gegen den Dev-Server ohne
  Datenbank-Reset): rot 6 von 8 (der Tipp blieb auf dem Tag, AC-003 war schon grün), danach 8/8
  grün. 0114 REQ-015 (Kalender, AC-021, AC-023, AC-024) weiter grün.
- iPhone-Simulator (iPhone Air, Safari), hell: Übersicht auf So 20.12. → „Kalender“ → „Übersicht“
  zeigt So 20.12. → „Übersicht“ zeigt Fr 11.12. Dunkel: › auf Fr 18.12. → „Übersicht“ zeigt heute;
  nach unten gescrollt → „Übersicht“ steht oben.
- Desktop (Playwright, 1440 × 900, hell und dunkel): dieselbe Folge über die Seitenleiste.
- `pnpm format:check`, `pnpm check`, `pnpm build:web` grün.
- **Folge für ältere e2e (11.12.2026):** `rundgang-haushalt.spec.ts`, „AC-008 / AC-012 (0011)“
  tippte nach „‹ Übersicht“ (zurück aus dem Rezept, Spec 0057) noch einmal auf „Übersicht“ und
  erwartete den gezeigten Tag; dort führt der Tipp jetzt gewollt zu heute (REQ-001). Der Test
  prüft den Tag jetzt direkt nach „‹ Übersicht“ (Adresse `/?tag=<morgen>` und die Karte).
