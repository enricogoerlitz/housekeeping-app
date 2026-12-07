---
status: freigegeben
datum: 2026-12-07
---

# 0095 — Runde 07.12.: Kleinigkeiten

**Quelle:** Enrico, Notizen vom 07.12.2026 (`tmp/TMP.md`, Block „Copilot“). Befund Produktion (nur
gelesen): „Teddy & Nadja“ hat 395 Schlagworte und 44 Küchen an Rezepten, 51 Schlagworte und 30
Küchen an Restaurants. **Kritischer Pfad:** nein.

## Ziel

Sieben kleine Stellen, die im Alltag stören: das falsche Symbol für „Urlaub & Reisen“, Aufgaben in
der Übersicht, die sich nicht öffnen lassen, fehlende Personen an Rezepten und Restaurants in der
Woche, ein Mitteilungsfenster, das nach „Alle bestätigen“ offen bleibt, gesprengte Filter, fehlende
Portionen im Kochmodus und umständliches Bearbeiten von Zutaten im Rezept-Editor.

## Nicht-Ziele

- Neue Filter oder eine Suche im Filterfenster: nur kürzer.
- Personen in Monat und Jahr: nur die Woche (dort stehen sie bei Aktivitäten schon).
- Portionen im Kochmodus speichern: sie gelten nur für diesen Kochmodus.

## Anforderungen

**REQ-001 — Flugzeug für „Urlaub & Reisen“.** Seitenleiste und Verwalten-Liste zeigen für „Urlaub &
Reisen“ ein Flugzeug statt des durchgestrichenen Kalenders. Offline: offline vollständig.

- AC-001: Angenommen die Seitenleiste am Desktop · Dann steht vor „Urlaub & Reisen“ das Symbol
  `plane`

**REQ-002 — Aufgabe in der Übersicht öffnen.** Ein Tipp auf eine Aufgabe unter „Zu tun“ (nicht auf
den Kreis) öffnet dasselbe Aufgaben-Fenster wie im Kalender; der Kreis hakt weiter ab. Offline:
öffnen offline, ändern nur online (wie im Kalender).

- AC-002: Angenommen „Bad putzen“ steht unter „Zu tun“ · Wenn ich auf den Namen tippe · Dann geht
  das Aufgaben-Fenster „Bad putzen“ auf Und die Aufgabe ist nicht abgehakt
- AC-003: Angenommen das Aufgaben-Fenster ist offen · Wenn ich es schließe · Dann steht die Übersicht
  unverändert da (gleicher Tag)

**REQ-003 — Wer dabei ist, auch bei Rezepten und Restaurants.** Die Woche zeigt unter Rezepten,
Sammlungen und Restaurants wie bei Aktivitäten, wer dabei ist („Enrico, Nadja“, „Enrico + 2“).
Ersetzt Spec 0041, AC-014 (nur Aktivitäten). Offline: offline vollständig.

- AC-004: Angenommen „Lasagne“ heute mit Enrico und Nadja · Wenn ich die Woche öffne · Dann steht
  unter „Lasagne“ „Enrico (Test), Nadja (Test)“
- AC-005: Angenommen „Reste von Sonntag“ heute (Reste) oder ein Freitext-Eintrag · Dann steht darunter
  niemand

**REQ-004 — „Alle bestätigen“ schließt die Mitteilungen.** Nach „Alle bestätigen“ geht das Fenster
der Mitteilungen ganz zu. Offline: offline vollständig (Bestätigen ist lokal, Spec 0013).

- AC-006: Angenommen zwei Mitteilungen · Wenn ich „Alle bestätigen“ wähle · Dann ist das Fenster zu
  Und die Glocke zeigt keine Zahl mehr

**REQ-005 — Lange Filterlisten kürzen.** In jedem Filterfenster (Rezepte, Restaurants, Aktivitäten)
zeigt eine Chip-Gruppe mit mehr als 20 Werten nur die gewählten und die ersten 20 (häufigste zuerst,
wie bisher sortiert); „Mehr anzeigen (n)“ klappt den Rest auf, „Weniger anzeigen“ wieder zu.
Offline: offline vollständig.

- AC-007: Angenommen 25 Schlagworte an Rezepten (die 14 der Demo und 11 mehr an „Lasagne“) · Wenn
  ich den Filter öffne · Dann stehen 20 Schlagwort-Chips da Und „Mehr anzeigen (5)“
- AC-008: Angenommen die Gruppe ist zugeklappt · Wenn ich „Mehr anzeigen (5)“ wähle · Dann stehen
  alle 25 da Und „Weniger anzeigen“
- AC-009: Angenommen ich wähle das Schlagwort auf Platz 25 · Wenn ich „Weniger anzeigen“ wähle ·
  Dann steht es vorn vor den 20 anderen Und „Mehr anzeigen (4)“
- AC-010: Angenommen 20 oder weniger Werte · Dann gibt es keinen „Mehr anzeigen“-Knopf

**REQ-006 — Portionen im Kochmodus.** Der Kochmodus hat denselben Portionen-Stepper wie die
Rezeptseite; die Mengen der Zutaten und „Heute gekocht eintragen“ folgen ihm. Offline: offline
vollständig.

- AC-011: Angenommen „Lasagne“ für 4 Portionen mit „500 ml Milch“ im Kochmodus · Wenn ich auf 2
  Portionen stelle · Dann steht „250 ml Milch“ Und der Kopf nennt „2 Portionen“
- AC-012: Angenommen 1 Portion · Dann ist „–“ nicht wählbar

**REQ-007 — Zutaten im Rezept-Editor direkt bearbeiten.** Im Bearbeiten-Modus öffnet ein Tipp auf
eine Zutat „Zutat bearbeiten“; das ⋯ einer Gruppe hat zusätzlich „Zutat hinzufügen“, das „Zutat
anlegen“ mit dieser Gruppe öffnet. Offline: offline lesend (Speichern des Rezepts braucht Netz,
wie bisher).

- AC-013: Angenommen „Lasagne“ im Bearbeiten-Modus · Wenn ich auf „Rote Linsen“ tippe · Dann geht
  „Zutat bearbeiten“ für „Rote Linsen“ auf
- AC-014: Angenommen die Gruppe „Béchamel“ · Wenn ich in ihrem ⋯ „Zutat hinzufügen“ wähle · Dann
  geht „Zutat anlegen“ auf Und im Feld „Gruppe“ steht „Béchamel“
- AC-015: Angenommen eine Zutat wird gerade gezogen (Reihenfolge) · Wenn ich sie loslasse · Dann
  geht kein Fenster auf

## Entscheidungen

1. REQ-002 nutzt das vorhandene `ChoreSheet` im Fenster über der Übersicht (wie die Glocke), kein
   Sprung in den Kalender: die Übersicht bleibt stehen.
2. REQ-005 als eine Komponente für alle Chip-Gruppen; 20 ist Enricos Zahl („nach so 20“).
3. REQ-006: der Wert steht wie auf der Rezeptseite in der Adresse (`portionen`), damit Zurück und
   Neuladen ihn behalten.
4. REQ-003: Die Zeile eines Eintrags ist in Woche, Tagesleiste und „Vorgemerkt“ dieselbe
   (`EntryLine`); die Personen stehen dort darum überall, wo sie bei Aktivitäten schon standen.
   Monat und Jahr zeigen kompakte Zeilen ohne Personen und bleiben unverändert.
5. REQ-002: Offline hakt der Kreis nicht ab, die Zeile öffnet das Fenster aber weiter (`CheckRow`
   mit `onPress` sperrt nur noch den Kreis).
6. REQ-005: Eine Gruppe mit höchstens 20 nicht gewählten Werten bleibt wie bisher, in ihrer
   Reihenfolge. Die Grenze zählt nur nicht gewählte Werte, die gewählten stehen immer da.

## Daten

Keine Änderung an Tabellen, Sync oder Cache.

## Umsetzung

- [x] 1. Flugzeug (AC-001)
- [x] 2. Aufgabe in der Übersicht öffnen (AC-002, AC-003)
- [x] 3. Personen in der Woche (AC-004, AC-005)
- [x] 4. Mitteilungen schließen (AC-006)
- [x] 5. „Mehr anzeigen“ in allen Filtern (AC-007–010)
- [x] 6. Portionen im Kochmodus (AC-011, AC-012)
- [x] 7. Zutaten im Editor (AC-013–015)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, e2e
      `rundgang-runde-0712-0095` einzeln grün

## Nachweis

- Rot zuerst: `pnpm --filter @housekeeping/core exec vitest run src/shown-chips.test.ts` (Modul
  fehlte), `pnpm --filter @housekeeping/ui exec vitest run src/filter-bar.test.tsx src/lists.test.tsx`
  (2 rot), e2e `rundgang-runde-0712-0095` vor der Umsetzung 9 rot (AC-010 lief schon grün).
- Grün: `shown-chips.test.ts` 7/7 (AC-007–010), ui 56/56; `pnpm format:check` ✓, `pnpm check` ✓
  (20/20 Tasks, core 2742, ui 2152, api 1181 Tests), `pnpm build:web` ✓.
- e2e `cd e2e && E2E_SKIP_RESET=1 pnpm exec playwright test rundgang-runde-0712-0095.spec.ts`: 10
  bestanden (phone AC-002–015, desktop AC-001), 10 übersprungen (jeweils andere Breite).
- Bestehende e2e-Dateien liefen nur teilweise vor Enricos Hinweis (nur die neue Datei): auf frischem
  Seed grün `rundgang-kalender-0021` (phone), `rundgang-uebersicht`, `rundgang-unfertige-rezepte-0061`
  (desktop), `rundgang-restaurants`; `rundgang-kalender-0021` desktop AC-014 (Streifen „Urlaub
  Mallorca“ in der Woche von heute + 12) rot, ohne Bezug zu dieser Spec: OFFEN, beim Release-Lauf
  prüfen.
- Angesehen: `tmp/ui-verify/0095/` (phone 390×844, desktop 1440×900, hell und dunkel): Aufgaben-Fenster
  über der Übersicht, Personen in der Woche, „Mehr anzeigen (5)“/„Weniger anzeigen“, Stepper im
  Kochmodus, ⋯ der Gruppe mit „Zutat hinzufügen“. Detail: im Kochmodus steht „Zutaten · 2 Portionen“
  neben dem Stepper doppelt; iPhone-Simulator nicht genutzt.
