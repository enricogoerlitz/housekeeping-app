---
status: freigegeben
datum: 2026-12-07
---

# 0099 — Reisen und Urlaube bewerten

**Quelle:** Enrico, Notizen vom 07.12.2026 („Reisen / Urlaube bewerten können, inkl. bei ‚Wie war’s‘
auf der Übersicht“); am 07.12. gewählt: Sterne je Person und optionaler Kommentar wie bei Besuchen,
„Wie war’s?“ fragt nach dem Ende jede mitgereiste Person. **Kritischer Pfad:** ja: Migration, neue
synchronisierte Tabelle, RLS.

## Ziel

Nach einer Reise oder einem Urlaub frage mich die Übersicht „Wie war’s?“, und ich gebe Sterne und
optional einen Kommentar. Auf der Reise sehe ich die Bewertungen aller, die dabei waren.

## Nicht-Ziele

- Bewertung einzelner Tage oder Orte einer Reise.
- Entwürfe bewerten (Spec 0030, REQ-004: ein Entwurf hat noch nicht stattgefunden).
- Durchschnitte in Listen sortieren oder filtern.

## Anforderungen

**REQ-001 — Sterne und Kommentar an der Reise.** Wer auf einer Reise steht (Personen der Reise), kann
sie ab ihrem letzten Tag mit halben Sternen bewerten und optional kommentieren (höchstens 1000
Zeichen, Kommentar nur mit Sternen); zurücknehmen nimmt den Kommentar mit. Die Reise zeigt den
Durchschnitt und je Person Sterne und Kommentar. Offline: offline lesend.

- AC-001: Angenommen „Mallorca“ endete gestern, Enrico war dabei · Wenn er ★ 5 und „Traumhaft“ gibt ·
  Dann zeigt die Reise „★ 5,0“ und „Enrico · ★ 5 · Traumhaft“ Und Nadjas Gerät auch
- AC-002: Angenommen die Reise beginnt morgen · Dann gibt es keine Sterne (Hinweis „Bewerten nach der
  Reise“)
- AC-003: Angenommen Nadja war nicht auf der Reise · Dann kann sie nicht bewerten Und der Server lehnt ab
- AC-004: Angenommen ein Entwurf · Dann gibt es keine Sterne
- AC-005: Angenommen ein Mitglied eines anderen Haushalts oder abgemeldet · Dann lehnt der Server ab

**REQ-002 — „Wie war’s?“ fragt nach Reisen.** „Wie war’s?“ auf der Übersicht fragt jede Reise (kein
Entwurf, Entscheidung 2), deren letzter Tag zwischen gestern und
365 Tagen zurück liegt, bei der ich dabei war und die ich noch nicht bewertet habe – im selben Stapel
wie die Besuche, nach Datum einsortiert. Ein Tipp öffnet Sterne und Kommentar wie bei Besuchen (Spec
0098, REQ-002). Offline: lesen offline, bewerten nur online.

- AC-006: Angenommen „Mallorca“ endete vorgestern und ich war dabei · Dann steht „Mallorca“ mit
  „Reise · bis vorgestern“ im Stapel
- AC-007: Angenommen ich habe „Mallorca“ bewertet · Dann steht sie nicht mehr im Stapel

## Entscheidungen

1. Neue Tabelle `trip_ratings` (Haushalt, Reise, Mitglied, Sterne, Kommentar), geschrieben nur über
   `set_trip_rating(trip, stars, comment)` (security definer, prüft Mitgliedschaft, Teilnahme, Ende,
   kein Entwurf), synchronisiert wie `visit_ratings`.
2. Bewertet werden alle Arten einer Reise (Reise, Urlaub zu Hause …), nur Entwürfe nicht; die Personen
   der Reise sind die Teilnehmenden.
3. Ein Name der Reise ist ihre Notiz, sonst „Reise vom 1.–8.12.“.

## Daten

Neu: `trip_ratings` (synchronisiert, Tombstones), Funktion `set_trip_rating`. Geht mit der Reise, dem
Mitglied (Austritt) oder dem Haushalt.

## Risiken

| Risiko                                    | Gegenmaßnahme                                 | Test                 |
| ----------------------------------------- | --------------------------------------------- | -------------------- |
| Fremder Haushalt / abgemeldet             | Mitgliedschaft in `set_trip_rating`, RLS      | pgTAP `trip_ratings` |
| Nicht-Teilnehmer bewertet                 | Prüfung gegen `trip_members`                  | pgTAP                |
| Bewertung vor Ende / Entwurf              | Prüfung `to_on <= heute` (Haushalts-Zeitzone) | pgTAP                |
| Direktes Schreiben an der Funktion vorbei | keine Schreib-Grants auf die Tabelle          | pgTAP                |

## Umsetzung

- [x] 1. Migration, RLS, `set_trip_rating`, `sync_pull`, pgTAP (AC-001–005)
- [x] 2. Typen, Mapping, Sync, Befehl mit Backend-Tests
- [x] 3. Core: Reisen in „Wie war’s?“ (AC-006, AC-007)
- [x] 4. UI: Sterne/Kommentar an der Reise, Stapel in „Wie war’s?“
- [x] 5. e2e `rundgang-reisen-bewerten-0099`
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`

## Nachweis

Aufgaben 2–4 (07.12.2026, Branch `feat/0098-0099-ui`):

- Tests zuerst rot gezeigt: `pnpm --filter @housekeeping/api exec vitest run
src/commands-trip-ratings.backend.test.ts` (9 rot, „rateTrip is not a function“) und Core
  `trip-ratings.test.ts` (Modul fehlte), danach grün: Core `trip-ratings.test.ts` (AC-001–AC-004,
  AC-006, AC-007, Name „Reise vom 1.–8.12.“, Einsortierung im Stapel); API
  `commands-trip-ratings.backend.test.ts` 9 Tests (AC-001–AC-005, letzter Tag, Kommentar bleibt beim
  Ändern der Sterne, Zurücknehmen mit „Rückgängig“, offline, Reise löschen) über den Fake-Server
  (emuliert `set_trip_rating`).
- `pnpm format && pnpm format:check && pnpm check`: grün; `pnpm build:web`: grün (siehe 0098).
- UI angesehen (Handy und Desktop, hell und dunkel): Reise im Stapel „Wie war’s?“ („Reise“ · „bis
  vorgestern“), Fenster mit Sternen und Kommentar, im Reisefenster „Bewertung ★ 4,5“ mit Sternen und
  Kommentar je Person; Bewerten aus „Wie war’s?“ gegen die lokale Datenbank geprüft. Für die Tests
  braucht es keine vergangene Reise im Demo-Seed (Testhaushalt per API).
- e2e `e2e/rundgang-reisen-bewerten-0099.spec.ts` (07.12., nach dem Rebase auf `develop`): `cd e2e && E2E_SKIP_RESET=1 pnpm exec playwright test rundgang-kommentare-0098.spec.ts rundgang-reisen-bewerten-0099.spec.ts --reporter=line` grün (Projekt `phone`; `desktop` führt die Datei nicht), auch mit `--repeat-each=3` (6 von 6). Behoben: der Titel im Fenster „Wie war’s?“ hatte dieselbe Test-ID wie die Überschrift des Fensters (App, jetzt `recap-sheet-name`); `rpc` in `e2e/helpers.ts` las die leere Antwort einer `void`-Funktion als JSON; der Rundgang lud die Seite neu, bevor der zweite Aufruf (Kommentar nach den Sternen) beim Server war (Test, wartet jetzt auf den Server).
- Abweichungen: Im Durchschnitt zählen nur Sterne von Personen, die noch auf der Reise stehen (wie bei
  Besuchen). „Rückgängig“ nach „Reise löschen“ bringt die Bewertungen nicht zurück (der Server löscht
  sie mit der Reise; seit Spec 0225 kommen sie zurück). Ohne eigene Sterne öffnet „Kommentar“ nichts; der Kommentar wird mit den Sternen
  über `set_trip_rating` gespeichert.
