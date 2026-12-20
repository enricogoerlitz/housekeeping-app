---
status: freigegeben
datum: 2026-12-20
---

# 0163 — Gruppen in Reisetaschen

**Quelle:** Wunsch von Enrico vom 20.12.2026: „Gruppen in Reisetaschen einführen, wie die
Zutatengruppen bei Rezepten“; Plan und Entscheidungen am selben Tag freigegeben. **Kritischer
Pfad:** ja: Migration (neue Spalten, `apply_changes`, `adopt_bag_changes`,
`restore_packing_items`), Sync (Cache-Form).

## Ziel

Eine volle Reisetasche lässt sich gliedern – „Kleidung“, „Hygiene“, „Kleidung/Unterwegs“ –, genau
wie die Zutaten eines Rezepts. Die Packliste einer Reise zeigt die Packstücke jeder Tasche in diesen
Gruppen, sodass man beim Packen Schublade für Schublade vorgeht. Packen und Auspacken bleiben so
schnell und offline wie bisher.

## Nicht-Ziele

- Keine Gruppe an der Reisetasche selbst und keine Gruppe über mehrere Taschen hinweg.
- Keine Änderung an „je Tag“-Mengen, am Packen offline (ADR-0013) oder am KI-Agent.
- Keine Gruppen im Bereich „Gepackt (n)“ der Packliste: er bleibt eine flache Liste.
- Keine Gruppen-Auswahl beim schnellen Anlegen („+ Packstück“, Eingabezeile der Reisetasche); die
  Gruppe setzt man im Fenster des Packstücks oder über ⋯ der Gruppe.

## Anforderungen

### Reisetasche

**REQ-001 — Gruppe am Packstück.** Ein Packstück einer Reisetasche hat optional eine Gruppe: ein
Pfad, „/“ trennt höchstens drei Ebenen, zusammen 1–60 Zeichen, genau wie bei Zutaten (Spec 0077).
Das Fenster des Packstücks hat das Feld „Gruppe“ mit dem Hinweis wie bei Zutaten, an Packstücke
angepasst („„/“ macht Untergruppen, z. B. Kleidung/Warm“), und den Gruppen der Tasche als Vorschläge. Quelle: Wunsch. Offline: offline lesend
(Speichern braucht Netz wie jede Änderung an der Tasche).

- AC-001: Angenommen „Strand“ mit „Badehose 2×“ ohne Gruppe · Wenn ich im Fenster „Kleidung“ als
  Gruppe eintrage und „Speichern“ tippe · Dann steht „Badehose 2×“ unter der Gruppe „Kleidung“
- AC-002: Angenommen „Strand“ hat Packstücke in „Kleidung“ · Wenn ich ein anderes Packstück öffne ·
  Dann steht „Kleidung“ als Vorschlag unter dem Feld „Gruppe“; ein Tipp setzt sie
- AC-003: Angenommen das Fenster eines Packstücks · Wenn ich „a/b/c/d“ oder 61 Zeichen als Gruppe
  eintrage · Dann steht „Höchstens drei Ebenen, getrennt mit „/““ bzw. „Höchstens 60 Zeichen“ und
  „Speichern“ ist gesperrt
- AC-004: Angenommen ein Packstück in „Kleidung“ · Wenn ich das Feld „Gruppe“ leere und speichere ·
  Dann steht es wieder oben ohne Überschrift
- AC-005: Angenommen ein Aufruf schreibt eine Gruppe mit 61 Zeichen, Zeilenumbruch oder leer direkt in
  die Datenbank · Wenn er läuft · Dann lehnt die Datenbank ihn ab (pgTAP)

**REQ-002 — Anzeige in Gruppen.** Die Reisetasche zeigt erst die Packstücke ohne Gruppe ohne
Überschrift, dann jede Gruppe in der Reihenfolge ihres ersten Packstücks, mit Untergruppen darin,
jede einklappbar; der Zustand bleibt auf dem Gerät. Quelle: Wunsch („wie Rezepte“). Offline: offline
vollständig.

- AC-006: Angenommen „Strand“ mit „Sonnenbrille“ ohne Gruppe, „Badehose“ in „Kleidung“ und
  „Sonnencreme“ in „Pflege“ · Wenn ich die Tasche öffne · Dann steht „Sonnenbrille“ oben ohne
  Überschrift, darunter „Kleidung“ (1 Packstück), darunter „Pflege“
- AC-007: Angenommen „Kleidung“ ist aufgeklappt · Wenn ich auf „Kleidung“ tippe · Dann sind ihre
  Packstücke verborgen und es steht „1 Packstück“; nach dem Neuladen ist sie noch zugeklappt
- AC-008: Angenommen eine Tasche ohne Gruppen · Wenn ich sie öffne · Dann sieht sie aus wie bisher

**REQ-003 — Gruppe bearbeiten.** ⋯ an einer Gruppe bietet „Packstück hinzufügen“ (landet in der
Gruppe), „Umbenennen“ (mit Untergruppen), „Untergruppe hinzufügen“ (nicht auf der dritten Ebene) und
„Gruppe löschen“ (mit allen Packstücken darin, nach Rückfrage). Jede Aktion ist ein Aufruf. Quelle:
Wunsch („wie im Rezept-Editor“). Offline: offline lesend.

- AC-009: Angenommen „Kleidung“ mit „Badehose“ und „Kleidung/Warm“ mit „Pulli“ · Wenn ich „Kleidung“
  in „Anziehsachen“ umbenenne · Dann stehen „Badehose“ in „Anziehsachen“ und „Pulli“ in
  „Anziehsachen/Warm“
- AC-010: Angenommen „Kleidung“ und „Pflege“ · Wenn ich „Pflege“ in „kleidung“ umbenenne · Dann gibt es
  eine Gruppe „Kleidung“ mit den Packstücken beider
- AC-011: Angenommen „Kleidung/Warm/Oben“ · Wenn ich ⋯ dieser Gruppe öffne · Dann ist „Untergruppe
  hinzufügen“ gesperrt („Höchstens drei Ebenen“)
- AC-012: Angenommen „Pflege“ mit 2 Packstücken · Wenn ich „Gruppe löschen“ wähle · Dann fragt „2
  Packstücke löschen?“; nach „Löschen“ sind beide weg, andere Gruppen bleiben
- AC-013: Angenommen ⋯ von „Kleidung“ → „Packstück hinzufügen“ · Wenn ich „2 Socken“ übernehme · Dann
  steht „Socken 2×“ am Ende von „Kleidung“
- AC-014: Angenommen ⋯ von „Kleidung“ → „Untergruppe hinzufügen“ „Warm“ → „Pulli“ · Wenn ich übernehme ·
  Dann steht „Pulli“ in „Kleidung/Warm“

**REQ-004 — Ordnen in der Gruppe.** Ziehen und die Pfeile verschieben ein Packstück nur innerhalb
seiner Gruppe; die Reihenfolge der Gruppen bleibt dabei. Quelle: Plan. Offline: offline lesend.

- AC-015: Angenommen „Kleidung“ mit „Badehose“, „Shorts“ und danach „Pflege“ · Wenn ich „Badehose“ in
  „Kleidung“ nach unten schiebe · Dann steht „Shorts“ vor „Badehose“ und „Kleidung“ weiter vor „Pflege“

### Packliste der Reise

**REQ-005 — Gruppe kommt mit.** Wird eine Reisetasche an eine Reise gehängt (neue Reise,
„+ Reisetasche hinzufügen“), tragen die Packstücke der Packliste die Gruppe ihrer Vorlage;
„Duplizieren“ einer Tasche behält die Gruppen. Quelle: Plan. Offline: offline lesend.

- AC-016: Angenommen „Strand“ mit „Badehose“ in „Kleidung“ · Wenn ich „Strand“ an die Reise „Mallorca“
  hänge · Dann steht „Badehose“ in der Packliste unter „Kleidung“
- AC-017: Angenommen „Strand“ mit Gruppen · Wenn ich „Duplizieren“ wähle · Dann hat „Strand (Kopie)“
  dieselben Gruppen

**REQ-006 — Änderungen übernehmen.** Eine geänderte Gruppe eines Packstücks der Reisetasche zählt als
Abweichung kommender Packlisten („1 geändert“); „Übernehmen“ setzt die Gruppe an offenen Packstücken,
gepackte bleiben, neue kommen mit Gruppe. Quelle: Plan. Offline: nur online (wie bisher).

- AC-018: Angenommen „Badehose“ steht offen in der Packliste von „Mallorca“ ohne Gruppe · Wenn ich in
  „Strand“ ihre Gruppe auf „Kleidung“ setze und bei „Mallorca“ „Übernehmen“ tippe · Dann steht sie in
  der Packliste unter „Kleidung“
- AC-019: Angenommen „Badehose“ ist in „Mallorca“ schon gepackt · Wenn ich übernehme · Dann bleibt ihre
  Gruppe wie sie war (pgTAP: `adopt_bag_changes` ändert gepackte nicht)
- AC-020: Angenommen eine ältere App schickt `adopt_bag_changes` ohne `item_group` · Wenn der Aufruf
  läuft · Dann bleibt die Gruppe offener Packstücke erhalten (pgTAP)

**REQ-007 — Packliste in Gruppen.** Die Packliste zeigt in jeder Tasche die offenen Packstücke wie die
Reisetasche: ohne Gruppe zuerst ohne Überschrift, dann die Gruppen, einklappbar. Packen und Auspacken
bleiben ein Tipp, offline, wie bisher (ADR-0013); die Gruppe ist dort nur Anzeige. „Gepackt (n)“
bleibt flach. Quelle: Wunsch. Offline: offline vollständig.

- AC-021: Angenommen „Mallorca“ mit „Sonnenbrille“ ohne Gruppe und „Badehose“ in „Kleidung“ · Wenn ich
  die Packliste öffne · Dann steht „Sonnenbrille“ oben in „Strand“, darunter „Kleidung“ mit „Badehose“
- AC-022: Angenommen ich bin offline · Wenn ich „Badehose“ in „Kleidung“ abhake · Dann ist sie gepackt
  und wandert nach „Gepackt (1)“; „Kleidung“ verschwindet, wenn nichts Offenes mehr darin ist
- AC-023: Angenommen ein Packstück der Packliste · Wenn ich es entferne und „Rückgängig“ tippe · Dann
  steht es wieder in seiner Gruppe

**REQ-008 — Gruppe eines Packstücks der Packliste.** Das Fenster eines Packstücks der Packliste hat
das Feld „Gruppe“ wie die Reisetasche, mit den Gruppen dieser Tasche der Packliste als Vorschlag; auch
ein von Hand angelegtes Packstück bekommt so eine Gruppe. Mit „Auch in der Reisetasche … ändern /
speichern“ gilt die Gruppe auch dort. Quelle: Plan. Offline: offline lesend.

- AC-024: Angenommen „Ladekabel“ von Hand in „Strand“ der Packliste · Wenn ich „Technik“ als Gruppe
  speichere · Dann steht es in der Packliste unter „Technik“, die Reisetasche bleibt unverändert
- AC-025: Angenommen „Badehose“ aus „Strand“ · Wenn ich „Kleidung“ mit „Auch in der Reisetasche
  „Strand“ ändern“ speichere · Dann steht sie in Packliste und Reisetasche unter „Kleidung“

### Daten und Mandanten

**REQ-009 — Abgesichert wie jede Spalte.** Die Gruppe ist eine Spalte an `packing_bag_items` und
`packing_items`, nur für Mitglieder des Haushalts les- und schreibbar, über `apply_changes`
(Allowlist), synchronisiert. Quelle: Regel 30-database. Offline: –.

- AC-026: Angenommen ein Mitglied eines anderen Haushalts oder niemand ist angemeldet · Wenn es die
  Gruppe eines Packstücks liest oder per `apply_changes` ändert · Dann sieht und ändert es nichts
  (pgTAP)

## Entscheidungen

1. Die Gruppe ist ein Pfad wie bei Zutaten (Spec 0077): „/“ trennt höchstens drei Ebenen, 1–60
   Zeichen; Groß-/Kleinschreibung und Leerzeichen zählen nicht. Die Logik kommt aus
   `packages/core/src/ingredient-groups.ts` (wiederverwendet, nicht kopiert); Rezepte bleiben gleich.
2. Spalte `item_group` (nicht `group`, ein reserviertes Wort) an beiden Tabellen, nullable, mit
   Check 1–60 Zeichen ohne Steuerzeichen; die Ebenen prüft die App (wie bei Rezepten).
3. Die Kopie in der Packliste trägt die Gruppe; `adopt_bag_changes` setzt sie nur, wenn der Aufruf
   sie mitschickt (ältere App-Versionen löschen so keine Gruppe); `restore_packing_items` bringt sie
   zurück.
4. Gruppe löschen fragt vorher und hat kein „Rückgängig“, wie das Entfernen eines Packstücks der
   Tasche.
5. Ordnen innerhalb einer Gruppe schreibt `sort` aller Packstücke der Tasche in der angezeigten
   Reihenfolge; so bleibt die Reihenfolge der Gruppen stabil.
6. Zugeklappte Gruppen merkt sich das Gerät wie bei Rezepten (`foldedGroups`, je Reisetasche bzw. je
   Tasche der Packliste).
7. Die Übersicht („Reisetasche · …“-Karte) zeigt keine Packstücke und bleibt unverändert.
8. OFFEN: Neue Packstücke über die Eingabezeile landen ohne Gruppe (Annahme: Gruppe danach setzen oder
   über ⋯ der Gruppe anlegen, siehe Nicht-Ziele).
9. „Umbenennen“ einer Gruppe der Tasche verlangt einen Namen („Name fehlt“); anders als im
   Rezept-Editor löst ein leerer Name die Gruppe nicht auf, weil jede Änderung sofort gespeichert wird.
10. In der Packliste stehen die Gruppen eine Ebene leiser als der Name der Tasche (Ebene 2 von
    `FoldGroup`), damit „Kleidung“ nicht wie eine weitere Tasche aussieht; ihre Reihenfolge ist die der
    Reisetasche, auch wenn das erste Packstück einer Gruppe schon gepackt ist (`shownGroups`).
11. Die Baumdarstellung der Zutatengruppen (`IngredientGroupTree`, `useGroupFolding`) wird für
    Packstücke wiederverwendet, mit eigener Anzahl („3 Packstücke“); Rezepte zeigen weiter „3 Zutaten“.

## Daten

- Neu: `packing_bag_items.item_group text null`, `packing_items.item_group text null`, je Check
  `…_item_group_valid`; Grants für Einfügen und Ändern; `apply_changes`-Allowlist beider Tabellen.
- Geändert: `private.adopt_bag_changes` (Einfügen und Ändern mit Gruppe), `private.restore_packing_items`
  (mit Gruppe). `set_packing_items_packed` bleibt unverändert. `sync_pull` liefert die Spalten über
  `to_jsonb` ohne Änderung.
- Cache-Version erhöht (neue Felder); Typen neu erzeugt. Expand-only, nichts gelöscht.
- Personenbezogen: keine neuen Daten.

## Risiken

| Risiko                                          | Gegenmaßnahme                                                        | Test                           |
| ----------------------------------------------- | -------------------------------------------------------------------- | ------------------------------ |
| Fremder Haushalt liest oder ändert Gruppen      | RLS wie bisher, `household_id` erzwungen in `apply_changes`          | pgTAP fremder Haushalt, `anon` |
| Ungültige Gruppe (zu lang, Steuerzeichen, leer) | Check-Constraint an beiden Tabellen, App prüft vorher                | pgTAP, Vitest                  |
| Ältere App löscht Gruppen beim „Übernehmen“     | `adopt_bag_changes` setzt `item_group` nur, wenn mitgeschickt        | pgTAP AC-020                   |
| Allowlist-Patch trifft die falsche Stelle       | Ersetzung prüft, dass das Muster genau einmal vorkommt, sonst Fehler | Migration läuft, pgTAP         |
| Packen offline bricht                           | `set_packing_items_packed` und Offline-Queue unverändert             | e2e 0156, Vitest               |

Sicherheitsprüfung der Migration (Checkliste `security-check`, 20.12.): keine Befunde kritisch, hoch
oder mittel. Neue Spalten liegen unter den bestehenden Zeilen-Policies; Grants nur für
`authenticated` und nur Spalten; `restore_packing_items` (security definer) prüft Mitgliedschaft,
erzwingt `household_id`, Fremdschlüssel mit Haushalt verhindern fremde Taschen; die Ersetzung in
`apply_changes` nutzt nur feste Texte. Hinweis: Die Datenbank prüft die drei Ebenen nicht (nur die
App, wie bei Rezepten); tiefere Pfade zeigt die App auf der dritten Ebene zusammengefasst an, ohne
Schaden. Hinweis: Der Schutz gegen doppeltes Ausführen des Allowlist-Patches überspringt, sobald
`"item_group"` in `apply_changes` steht.

## Umsetzung

- [x] 1. Migration, pgTAP, Typen, Cache-Version, Mapping (AC-005, AC-019, AC-020, AC-026)
- [x] 2. Core: Gruppen der Tasche, Umbenennen, Löschen, Ordnen, Kopie, Abweichung (AC-001–AC-004,
      AC-006, AC-009–AC-018, AC-021, AC-022)
- [x] 3. API: Befehle mit Gruppe, Fake-Transport (AC-001, AC-009, AC-012, AC-013, AC-018, AC-023–AC-025)
- [x] 4. UI Reisetasche: Gruppen, ⋯, Feld „Gruppe“ (AC-001–AC-015)
- [x] 5. UI Packliste: Gruppen je Tasche, Feld „Gruppe“ (AC-021–AC-025)
- [x] 6. Demo-Daten mit Gruppen, e2e `rundgang-reisetaschen-gruppen-0163`, Screenshots
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`,
      e2e 0163 + Reisetaschen + Packliste 0156, Sicherheitsprüfung der Migration

## Nachweis

- Migration `20261220221824_packing_item_groups` (expand-only), Cache-Version 46.
- Rot zuerst: pgTAP `packing_item_groups` (Spalte fehlte, 0 von 49), Vitest core
  `packing-groups.test.ts` (Modul fehlte; später `shownGroups` fehlte), api
  `packing-groups.backend.test.ts` (10 von 10 rot); danach grün.
- `pnpm format:check && pnpm check && pnpm build:web` grün; `pnpm exec supabase test db`: 96 Dateien,
  4235 Tests grün.
- e2e lokal (phone): neu `rundgang-reisetaschen-gruppen-0163` (6 Tests), dazu `rundgang-reisetaschen`,
  `rundgang-packliste-0156`, `rundgang-reise-fenster`, `rundgang-fokus-fenster`,
  `rundgang-urlaub-reise-0080`: 43 grün.
- Screenshots Reisetasche und Packliste, Telefon 390×844 und Desktop 1440×900, hell und dunkel
  (`tmp/0163/`); daraus Entscheidung 10.
