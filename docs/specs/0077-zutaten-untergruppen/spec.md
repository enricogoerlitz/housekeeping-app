---
status: freigegeben
datum: 2026-12-03
---

# 0077 — Zutaten in Untergruppen

**Quelle:** Enricos Anmerkung vom 03.12. (`tmp/TMP.md`). **Kritischer Pfad:** nein (Feld und Prüfung bleiben, siehe
Entscheidung 1).

## Ziel

Ein Rezept kann aus mehreren Teilen bestehen, die man auf- und zuklappt: „Desserts/Waffeln“, „Desserts/Kuchen“,
„Desserts/Joghurt/Frozen“. Damit lassen sich ganze Menüs in einem Rezept ordnen, und Sammlungen werden später
überflüssig.

## Nicht-Ziele

- Sammlungen bleiben vorerst unverändert; ihr Ausbau ist vorgemerkt (Entscheidung 5).
- Keine Untergruppen bei Schritten.
- Die Einkaufsliste kennt weiter keine Gruppen.

## Anforderungen

**REQ-001 — Pfad im Gruppennamen.** `/` trennt Ebenen, höchstens drei. Leerraum um `/` zählt nicht, leere Teile
entfallen, Groß/Klein ist wie heute gleich. Offline vollständig (Anzeige), Schreiben braucht Netz.

- AC-001: Angenommen Zutaten in „Desserts/Waffeln“, „desserts / Kuchen“ und „Desserts“ · Wenn das Rezept öffnet · Dann
  steht eine Gruppe „Desserts“ mit ihren Zutaten und den Untergruppen „Waffeln“ und „Kuchen“
- AC-002: Angenommen „a/b/c/d“ oder mehr als 60 Zeichen im ganzen Pfad · Wenn Enrico speichert · Dann nennt das Feld die
  Grenze und speichert nicht
- AC-003: Angenommen „Salz/Pfeffer“ als Gruppe eines alten Rezepts · Wenn es öffnet · Dann steht „Pfeffer“ unter „Salz“,
  und Umbenennen in „Salz & Pfeffer“ löst das auf

**REQ-002 — Einrücken und Klappen.** Jede Ebene ist etwas eingerückt und hat Abstand; Gruppennamen stehen kräftiger als
heute und klappen ihren Teil auf und zu, in der Lese- wie in der Bearbeiten-Ansicht. Zu Beginn ist alles offen; der
Zustand bleibt auf dem Gerät je Rezept. Im Kochmodus ist die Ordnung dieselbe. Offline vollständig.

- AC-004: Angenommen „Desserts“ mit zwei Untergruppen · Wenn Enrico „Desserts“ zuklappt · Dann steht dort „3 Zutaten“
  (alle Ebenen zusammen), und nach Neuladen ist es weiter zu
- AC-005: Angenommen eine zugeklappte Gruppe · Wenn Enrico „Auf die Liste“ wählt · Dann sind ihre Zutaten dabei

**REQ-003 — Gruppen bearbeiten.** Im Bearbeiten-Modus hat jede Gruppe und Untergruppe ⋯ mit „Umbenennen“,
„Untergruppe hinzufügen“, „Gruppe löschen“ (Gruppe samt Zutaten, mit Rückfrage und Rückgängig). Umbenennen einer Gruppe
nimmt ihre Untergruppen mit. Offline lesend.

- AC-006: Angenommen „Desserts/Waffeln“ und „Desserts/Kuchen“ · Wenn Enrico „Desserts“ in „Nachtisch“ umbenennt · Dann
  heißen beide „Nachtisch/…“
- AC-007: Angenommen „Desserts“ mit 8 Zutaten in Untergruppen · Wenn Enrico „Gruppe löschen“ wählt · Dann fragt ein
  Fenster „8 Zutaten löschen?“, und Rückgängig stellt sie an ihrer Stelle her
- AC-008: Angenommen es gibt „Kuchen“ und „Torte“ in „Desserts“ · Wenn Enrico „Torte“ in „Kuchen“ umbenennt · Dann sind
  sie eine Gruppe mit allen Zutaten

**REQ-004 — Aus Rezept übernehmen.** Der Rezeptname wird zur obersten Gruppe, die Gruppen der Quelle stehen darunter
(heute gehen sie verloren). Ein `/` im Rezeptnamen wird zu „–“. Wird es tiefer als drei Ebenen oder länger als 60
Zeichen, fasst die App die untersten Ebenen zusammen bzw. kürzt den Rezeptnamen. Offline lesend.

- AC-009: Angenommen „Waffeln“ mit den Gruppen „Teig“ und „Topping“ · Wenn Enrico es in „Brunch“ übernimmt · Dann gibt es
  dort „Waffeln/Teig“ und „Waffeln/Topping“
- AC-011: Angenommen „Lasagne“ (2 Portionen) mit „Fleisch“ und „Vegetarisch“ · Wenn Enrico je 2 Portionen übernimmt ·
  Dann stehen gemeinsame Zutaten einmal für 4 in „Lasagne“, die eigenen für je 2 in „Lasagne/Fleisch“ und
  „Lasagne/Vegetarisch“
- AC-012: Angenommen dieselbe Lasagne · Wenn er nur „Vegetarisch“ übernimmt · Dann steht alles in „Lasagne
  (Vegetarisch)“, mit nur der Standardvariante in „Lasagne“
- AC-013: Angenommen das Rezept ist gewählt · Wenn alle Zähler auf 0 stehen · Dann ist „Übernehmen“ ausgegraut; vorbelegt
  ist die Standardvariante mit den Portionen der Seite, und ein Rezept ohne Varianten kommt wie bisher sofort
- AC-014: Angenommen eine Quelle mit eigenen Gruppen und „Rind/Schwein“ als Variante · Wenn Enrico mehrere Varianten
  übernimmt · Dann heißt die Untergruppe „Rind–Schwein“, die Gruppen der Quelle stehen darunter, zu Tiefes und Langes wird
  wie oben zusammengefasst oder gekürzt, und keine Zutat fehlt

**REQ-005 — AI Agent und KI-Rezept kennen das.** Beide lesen und schreiben Gruppen als Pfad. Nur online.

- AC-010: Angenommen ein Rezept ohne Gruppen · Wenn Enrico „ordne die Zutaten in Hauptgericht und Beilage/Kartoffelsalat“
  schreibt · Dann schlägt der Agent genau diese Pfade vor, ohne Zutaten zu ändern

## Entscheidungen

1. Kein neues Feld: der Pfad steht in `RecipeIngredient.group` (1–60 Zeichen, Prüfung bleibt). Ältere Clients zeigen
   „Desserts/Waffeln“ als normalen Gruppennamen. Damit gibt es keine Migration und kein `min_app_version`.
2. Drei Ebenen: mehr passt am Handy nicht lesbar nebeneinander.
3. OFFEN: 60 Zeichen gelten für den ganzen Pfad. Annahme: reicht; mehr bräuchte eine Migration der Prüfung.
4. Ziehen zwischen Gruppen bleibt wie heute nicht möglich, die Gruppe ändert man an der Zutat.
5. **Vorgemerkt:** Sammlungen entfallen in einer späteren Spec. Vorher: vorhandene Sammlungen zählen und in Rezepte mit
   Untergruppen überführen; bis dahin bekommen sie nichts Neues.

6. „Umbenennen“ zeigt den ganzen Pfad („Desserts/Torte“), nicht nur den eigenen Namen. Nur so geht AC-003 (aus
   „Salz/Pfeffer“ wird „Salz & Pfeffer“) und eine Gruppe lässt sich unter eine andere legen. Zu tiefe oder zu lange
   Untergruppen nennt das Feld („Mit den Untergruppen: Höchstens …“). Ein leerer Name löst die Gruppe auf, wie bisher.
7. „Untergruppe hinzufügen“ fragt erst den Namen, dann die erste Zutat: Eine Gruppe ohne Zutat gibt es nicht. Auf der
   dritten Ebene ist der Eintrag ausgegraut („Höchstens drei Ebenen“).
8. Der Auf-/Zu-Zustand gilt je Rezept und Gruppenname, in Lesen und Bearbeiten gemeinsam, und wird beim Abmelden
   gelöscht. Der Kochmodus beginnt weiter mit allem offen (Spec 0073).
9. OFFEN: „Unterste Ebenen zusammenfassen“ (REQ-004) heißt hier „b – c“ als ein Name, damit nichts verloren geht. Ist eine
   Gruppe der Quelle sehr lang, behält der Rezeptname mindestens 20 Zeichen und die Gruppe wird gekürzt.
10. OFFEN: Im Chat führt „ordne die Zutaten …“ über `change_recipe` zur Karte „Mit KI ändern“, dort steht der Vorschlag
    (Spec 0067). Der Agent liest die Gruppen mit `list_recipes`, Feld `ingredient_groups`.
11. „Aus Rezept übernehmen“ lässt die Varianten der Quelle mit denselben Zählern wie „Auf die Liste“ wählen, auch mehrere
    zugleich (Enrico, 03.12.). Die Kopie legt im Zielrezept keine Varianten an: Es sind Zutaten in Gruppen. Heißt eine
    Gruppe der gemeinsamen Zutaten wie eine Variante, stehen beide zusammen in ihr.

## Daten

`recipes.ingredients[].group`, Auf-/Zu-Zustand lokal. Entfällt: Schema-Änderung.

## Umsetzung

- [x] 1. Pfad-Logik in `packages/core/src/ingredient-groups.ts` (AC-001–AC-003)
- [x] 2. Anzeige, Klappen, Kochmodus (AC-004, AC-005)
- [x] 3. ⋯ an Gruppen (AC-006–AC-008)
- [x] 4. Übernehmen aus Rezept (AC-009), KI und Agent (AC-010)
- [x] 5. Glossar: „Untergruppe“
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; Simulator und Desktop durchgeklickt

## Nachweis

- Unit-Tests zuerst rot, dann grün: `ingredient-groups`, `recipe-editor`, `page-editor`, `recipe-draft`,
  `recipe-proposal`, `agent-tools` (core), `fold-group` (ui), `ai-recipe-draft` (edge), `foundry` (YAML = core).
- e2e `rundgang-untergruppen-0077.spec.ts` (AC-002, AC-004 – AC-009; ändert nichts dauerhaft) 5/5 grün; die betroffenen
  Fälle aus `rundgang-rezept-0074` und `rundgang-rezepte-kochmodus` 4/4 grün.
  Nach dem Merge von develop noch einmal 5/5 grün, aber an einer Kopie der Lasagne: Ein anderer Lauf hatte die des
  gemeinsamen lokalen Seeds geändert. Die Datei setzt den Seed deshalb jetzt selbst zurück (`freshSeed`).
- `pnpm format:check`, `pnpm check` und `pnpm build:web` nach dem Merge grün.
- AC-010 einmal mit dem echten Modell über `draftRecipe` (Schnitzel mit Kartoffelsalat): genau „Hauptgericht“ und
  „Beilage/Kartoffelsalat“, Zutaten und Schritte unverändert. Der Weg über den Chat läuft erst mit der neuen
  Agent-Version der Pipeline und ist noch nicht durchgespielt.
- Desktop 1440 × 900 und Handy-Viewport 390 × 844 (Touch), hell und dunkel: Lesen, Zuklappen, Neuladen, Bearbeiten, ⋯,
  Umbenennen, Untergruppe, Löschen mit Rückgängig, Kochmodus. Der iPhone-Simulator war belegt und steht noch aus.
