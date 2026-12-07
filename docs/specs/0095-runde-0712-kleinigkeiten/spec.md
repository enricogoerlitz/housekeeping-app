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
Sammlungen und Restaurants wie bei Aktivitäten, wer dabei ist („Enrico und Nadja“, „Enrico + 2“).
Ersetzt Spec 0041, AC-014 (nur Aktivitäten). Offline: offline vollständig.

- AC-004: Angenommen „Lasagne“ heute mit Enrico und Nadja · Wenn ich die Woche öffne · Dann steht
  unter „Lasagne“ „Enrico (Test) und Nadja (Test)“
- AC-005: Angenommen ein Freitext-Eintrag oder Reste · Dann steht darunter niemand

**REQ-004 — „Alle bestätigen“ schließt die Mitteilungen.** Nach „Alle bestätigen“ geht das Fenster
der Mitteilungen ganz zu. Offline: offline vollständig (Bestätigen ist lokal, Spec 0013).

- AC-006: Angenommen zwei Mitteilungen · Wenn ich „Alle bestätigen“ wähle · Dann ist das Fenster zu
  Und die Glocke zeigt keine Zahl mehr

**REQ-005 — Lange Filterlisten kürzen.** In jedem Filterfenster (Rezepte, Restaurants, Aktivitäten)
zeigt eine Chip-Gruppe mit mehr als 20 Werten nur die gewählten und die ersten 20 (häufigste zuerst,
wie bisher sortiert); „Mehr anzeigen (n)“ klappt den Rest auf, „Weniger anzeigen“ wieder zu.
Offline: offline vollständig.

- AC-007: Angenommen 25 Schlagworte an Rezepten · Wenn ich den Filter öffne · Dann stehen 20
  Schlagwort-Chips da Und „Mehr anzeigen (5)“
- AC-008: Angenommen der Filter ist zu · Wenn ich „Mehr anzeigen (5)“ wähle · Dann stehen alle 25 da
  Und „Weniger anzeigen“
- AC-009: Angenommen ein gewähltes Schlagwort steht auf Platz 24 · Wenn ich den Filter öffne · Dann
  steht es vorn unter den sichtbaren Chips
- AC-010: Angenommen 20 oder weniger Werte · Dann gibt es keinen „Mehr anzeigen“-Knopf

**REQ-006 — Portionen im Kochmodus.** Der Kochmodus hat denselben Portionen-Stepper wie die
Rezeptseite; die Mengen der Zutaten und „Heute gekocht eintragen“ folgen ihm. Offline: offline
vollständig.

- AC-011: Angenommen „Lasagne“ für 4 Portionen mit „500 g Hackfleisch“ im Kochmodus · Wenn ich auf 2
  Portionen stelle · Dann steht „250 g Hackfleisch“ Und der Kopf nennt „2 Portionen“
- AC-012: Angenommen 1 Portion · Dann ist „–“ nicht wählbar

**REQ-007 — Zutaten im Rezept-Editor direkt bearbeiten.** Im Bearbeiten-Modus öffnet ein Tipp auf
eine Zutat „Zutat bearbeiten“; das ⋯ einer Gruppe hat zusätzlich „Zutat hinzufügen“, das „Zutat
anlegen“ mit dieser Gruppe öffnet. Offline: offline lesend (Speichern des Rezepts braucht Netz,
wie bisher).

- AC-013: Angenommen „Lasagne“ im Bearbeiten-Modus · Wenn ich auf „Hackfleisch“ tippe · Dann geht
  „Zutat bearbeiten“ für „Hackfleisch“ auf
- AC-014: Angenommen die Gruppe „Soße“ · Wenn ich in ihrem ⋯ „Zutat hinzufügen“ wähle · Dann geht
  „Zutat anlegen“ auf Und im Feld „Gruppe“ steht „Soße“
- AC-015: Angenommen eine Zutat wird gerade gezogen (Reihenfolge) · Wenn ich sie loslasse · Dann
  geht kein Fenster auf

## Entscheidungen

1. REQ-002 nutzt das vorhandene `ChoreSheet` im Fenster über der Übersicht (wie die Glocke), kein
   Sprung in den Kalender: die Übersicht bleibt stehen.
2. REQ-005 als eine Komponente für alle Chip-Gruppen; 20 ist Enricos Zahl („nach so 20“).
3. REQ-006: der Wert steht wie auf der Rezeptseite in der Adresse (`portionen`), damit Zurück und
   Neuladen ihn behalten.

## Daten

Keine Änderung an Tabellen, Sync oder Cache.

## Umsetzung

- [ ] 1. Flugzeug (AC-001)
- [ ] 2. Aufgabe in der Übersicht öffnen (AC-002, AC-003)
- [ ] 3. Personen in der Woche (AC-004, AC-005)
- [ ] 4. Mitteilungen schließen (AC-006)
- [ ] 5. „Mehr anzeigen“ in allen Filtern (AC-007–010)
- [ ] 6. Portionen im Kochmodus (AC-011, AC-012)
- [ ] 7. Zutaten im Editor (AC-013–015)
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, e2e
      `rundgang-runde-0712-0095` einzeln grün

## Nachweis
