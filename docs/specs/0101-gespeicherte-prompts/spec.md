---
status: freigegeben
datum: 2026-12-07
---

# 0101 — Gespeicherte Prompts im AI Agent

**Quelle:** Enrico, Notizen vom 07.12.2026 („Prompts speichern … über das Plus-Symbol: ‚Fotos oder
Dateien anhängen‘ und darunter ‚Prompts‘ … Liste mit Filter ‚Meine Prompts‘ bzw. die Leute aus dem
Haushalt; Titel groß, darunter klein der Anfang … neu anlegen … an Nachrichten ein Symbol ‚Als Prompt
anlegen‘“). Am 07.12. gewählt: alle im Haushalt dürfen Prompts bearbeiten und löschen; Einfügen setzt
den Text ins Eingabefeld (nicht senden). **Kritischer Pfad:** ja: Migration, neue synchronisierte
Tabelle, RLS.

## Ziel

Ich speichere Prompts, die ich oft brauche, mit einem Namen, und füge sie im AI Agent mit zwei Tipps
ins Eingabefeld ein – auch die von Nadja.

## Nicht-Ziele

- Platzhalter/Variablen im Prompt, Ordner, Sortieren per Ziehen.
- Prompts mit anderen Haushalten teilen.
- Antworten des Agenten als Prompt speichern (nur eigene Nachrichten).

## Anforderungen

**REQ-001 — „+“ mit zwei Wegen.** „+“ im Eingabefeld öffnet ein kleines Menü: „Fotos oder Dateien
anhängen“ (wie bisher: Handy Fotos/Dateien, Desktop Dateiauswahl) und „Prompts“. Offline: „Prompts“
offline lesbar; der Agent selbst braucht Netz.

- AC-001: Angenommen der AI Agent · Wenn ich „+“ tippe · Dann stehen „Fotos oder Dateien anhängen“ und
  „Prompts“ da Und „Fotos oder Dateien anhängen“ öffnet die Dateiauswahl

**REQ-002 — Prompt-Liste.** „Prompts“ öffnet ein Fenster mit allen Prompts des Haushalts: Titel groß,
darunter klein der Anfang des Textes (eine Zeile) und wer ihn angelegt hat; Filter-Chips „Alle“,
„Meine“ und je weiterem Mitglied ihr Name. Ein Tipp fügt den Text ins Eingabefeld ein (leeres Feld:
ersetzt; sonst angehängt mit Leerzeile) und schließt das Fenster; nichts wird gesendet. Leer: „Noch
keine Prompts“ mit „Neuer Prompt“. Offline: offline vollständig (aus dem Cache).

- AC-002: Angenommen die Prompts „Wochenplan vegetarisch“ (Enrico) und „Einkauf sortieren“ (Nadja) ·
  Wenn ich „Meine“ wähle · Dann steht nur „Wochenplan vegetarisch“ da
- AC-003: Angenommen das Eingabefeld ist leer · Wenn ich „Wochenplan vegetarisch“ tippe · Dann steht
  sein Text im Eingabefeld Und das Fenster ist zu Und nichts ist gesendet
- AC-004: Angenommen im Feld steht schon „Hallo“ · Dann steht danach „Hallo“, eine Leerzeile und der
  Prompt

**REQ-003 — Anlegen, bearbeiten, löschen.** „Neuer Prompt“ öffnet ein Formular mit „Titel“ (höchstens
80 Zeichen) und „Prompt“ (höchstens 8000 Zeichen, mehrere Zeilen); beides nötig. Jeder Prompt hat ⋯
mit „Bearbeiten“ und „Löschen“ (mit Nachfrage) – für alle im Haushalt. Offline: offline lesend
(Speichern braucht Netz).

- AC-005: Angenommen „Neuer Prompt“ · Wenn ich Titel „Resteessen“ und einen Text speichere · Dann steht
  „Resteessen“ in der Liste Und auf Nadjas Gerät auch
- AC-006: Angenommen ein leerer Titel · Dann steht „Bitte einen Titel eintragen“ und nichts wird gespeichert
- AC-007: Angenommen Nadjas Prompt · Wenn ich ihn bearbeite oder lösche · Dann gelingt es
- AC-008: Angenommen ein Mitglied eines anderen Haushalts oder abgemeldet · Dann sieht und ändert es nichts

**REQ-004 — Aus einer Nachricht anlegen.** An jeder eigenen gesendeten Nachricht im Chat gibt es ein
Symbol „Als Prompt speichern“; es öffnet das Formular mit dem Text der Nachricht, der Titel ist leer
(Fokus dort), der Text bearbeitbar. Offline: wie REQ-003.

- AC-009: Angenommen meine Nachricht „Plane drei vegetarische Abende“ · Wenn ich „Als Prompt speichern“
  wähle · Dann öffnet das Formular mit diesem Text und leerem Titel

## Entscheidungen

1. Neue Tabelle `saved_prompts` (Haushalt, `author_id` vom Server gesetzt, Titel, Text), geschrieben
   über `apply_changes`, Standard-RLS des Haushalts (alle Mitglieder dürfen alles, Enrico 07.12.).
2. Der Autor bleibt beim Bearbeiten durch andere unverändert (wer ihn angelegt hat).

## Daten

Neu: `saved_prompts` (synchronisiert, Tombstones). Personenbezogen: Text und Autor im Haushalt; tritt
das Mitglied aus, bleibt der Prompt ohne Autor.

## Risiken

| Risiko                          | Gegenmaßnahme                                   | Test                  |
| ------------------------------- | ----------------------------------------------- | --------------------- |
| Fremder Haushalt / abgemeldet   | Standard-RLS des Haushalts, keine `anon`-Grants | pgTAP `saved_prompts` |
| Autor gefälscht                 | Trigger setzt `author_id := auth.uid()`         | pgTAP                 |
| Zu lang, Steuerzeichen im Titel | Check-Constraints                               | pgTAP, Unit-Test      |

## Umsetzung

- [x] 1. Migration, RLS, `apply_changes`, `sync_pull`, pgTAP (AC-005–008)
- [x] 2. Typen, Mapping, Sync, Befehle mit Backend-Tests
- [x] 3. UI: „+“-Menü, Prompt-Liste mit Filter, Formular, Symbol an Nachrichten
- [x] 4. e2e `rundgang-prompts-0101`
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`

## Nachweis

- e2e einzeln (`E2E_SKIP_RESET=1`): `rundgang-prompts-0101` und die an das „+“-Menü angepassten Fälle in
  sechs Agent-Dateien – 16 bestanden; volle Suite erst beim Release.

**Task 2 (07.12.):**

- `packages/core/src/saved-prompts.ts`: `SavedPrompt`, Prüfung (`savedPromptErrors`: „Bitte einen Titel
  eintragen“, „Höchstens 80 Zeichen“, „Bitte einen Prompt eintragen“, „Höchstens 8000 Zeichen“, gezählt wie
  `char_length`), Bereinigung wie die Check-Constraints (Titel einzeilig, Tabs, CR und unsichtbare Zeichen
  raus), Vorschau-Zeile, Filter „Alle“/„Meine“/Mitglied (nach Titel sortiert), Einfügen (leer: ersetzt, sonst
  Leerzeile). `pnpm --filter @housekeeping/core exec vitest run src/saved-prompts.test.ts`: erst rot (Modul
  fehlte), dann 8/8 grün.
- `packages/api`: `saved_prompts` in `ID_TABLES`, `WRITABLE_COLUMNS` (`author_id` nur beim Einfügen),
  `PATCH_COLUMNS` (`title`, `prompt`), Mapping (Autor `null` ⇄ `''`), `HouseholdData.savedPrompts`,
  `useSavedPrompts`, `createSavedPrompt`/`updateSavedPrompt`/`deleteSavedPrompt` (Diff-Weg), Fake-Server mit
  Autor-Trigger und Check-Constraints. `pnpm --filter @housekeeping/api exec vitest run
src/saved-prompts.backend.test.ts`: erst rot (Modul fehlte), dann 7/7 grün (AC-005–AC-008, offline,
  ausgetretener Autor). Kein neuer `CACHE_VERSION` (neue Tabelle, Nachtrag in `docs/architecture/sync.md`).

**Task 3 (07.12.):**

- „+“ öffnet ein kleines Menü über dem Feld (im Feld-Container, damit Cursor und iPhone-Tastatur bleiben wie
  in Spec 1204, AC-067); „Fotos oder Dateien anhängen“ (offline ausgegraut mit Hinweis) und „Prompts“ (auch
  offline). `SavedPromptsSheet`: Liste mit Chips, Zeile „Titel“ und darunter „Autor · Anfang“, ⋯
  „Bearbeiten“/„Löschen“ (Nachfrage), Wischen zum Löschen am Handy, leer „Noch keine Prompts“ mit „Neuer
  Prompt“; Formular als Schritt im selben Fenster („Prompt anlegen“/„Prompt bearbeiten“, „Anlegen“/„Speichern“
  im Fensterkopf). „Als Prompt speichern“ (Symbol `bookmark-plus`) unter jeder eigenen Nachricht.
- Angesehen: Desktop 1440×900 und Handy 390×844, hell und dunkel (`tmp/ui-verify/0101/`); behoben: Autor
  brach in der Zeile um.
- Die bestehenden e2e-Dateien, die „+“ antippen, tippen danach „Fotos oder Dateien anhängen“
  (`agent-attach-files`).
- `pnpm format:check && pnpm check` grün, `pnpm build:web` grün.

**Task 4:** `e2e/rundgang-prompts-0101.spec.ts` geschrieben (AC-001–AC-009, offline), Typprüfung und Lint grün,
**noch nicht ausgeführt** (läuft beim Koordinator).
