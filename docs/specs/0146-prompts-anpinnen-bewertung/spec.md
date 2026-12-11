---
status: umgesetzt
datum: 2026-12-11
---

# 0146 — Bewertungen ohne „ד, Prompts anpinnen

**Quelle:** Enricos Notizen vom 11.12.2026, wörtlich: „„x“ bei Bewertungen weg -> keine Bewertung im
FE löschen!“ und „Prompts sollte man userbasiert „anpinnen“ können, sodass diese immer oben sind“.
Details hat der Bau-Agent selbst entschieden (Auftrag: nicht nachfragen, Empfehlung unter
„Entscheidungen“). **Kritischer Pfad:** ja: Migration, neue synchronisierte Tabelle, RLS.

## Ziel

Eine gesetzte Bewertung lässt sich nur noch ändern, nicht mehr löschen: das × neben den eigenen Sternen
ist überall weg. Und jede und jeder im Haushalt pinnt die Prompts an, die sie oft braucht; diese
stehen in der Prompt-Liste immer oben – nur bei ihr, Nadjas Liste bleibt, wie sie ist.

## Nicht-Ziele

- Bewertungen anderer ändern oder löschen; die Sterne anderer bleiben nur zum Ansehen.
- Eine Server-Sperre gegen das Löschen von Bewertungen (siehe Entscheidung 2).
- Angepinnte Prompts für den ganzen Haushalt, Reihenfolge per Ziehen, eine eigene Gruppe mit
  Überschrift „Angepinnt“.
- Anpinnen ohne Netz (Schreiben ist online, Regel 4).

## Anforderungen

### Bewertungen

**REQ-001 — Kein Löschen einer Bewertung in der App.** Neben den eigenen Sternen steht kein ×
(„Bewertung … löschen“) mehr: weder an einem Kalendereintrag, einem Termin einer Serie, in „Besuche“
(Rezept, Restaurant, Aktivität) noch an einer Reise. Die Sterne lassen sich weiter ändern; eine
gesetzte Bewertung bleibt (mindestens ½ Stern). „Kommentar“ bleibt, wie es ist. Ersetzt Spec 0119,
REQ-004 (AC-014–AC-016). Offline: offline lesend (Ändern braucht Netz, wie bisher).

- AC-001: Angenommen meine 4 Sterne am Kalendereintrag „P0146 Pizza“ von gestern · Wenn ich das Fenster
  öffne · Dann steht neben meinen Sternen kein × Und „Kommentar“ steht da
- AC-002: Angenommen AC-001 · Wenn ich den zweiten Stern tippe · Dann stehen 2 Sterne da Und beim
  Server auch
- AC-003: Angenommen meine 5 Sterne an der vergangenen Reise „P0146 Ostsee“ · Wenn ich die Reise
  öffne · Dann steht neben meinen Sternen kein × Und 3 Sterne lassen sich setzen
- AC-004: Angenommen „Besuche“ des Restaurants „P0146 Pizza“ mit meiner Bewertung · Dann steht dort
  kein × Und meine Sterne zeigen den geänderten Wert
- AC-005: Angenommen ich bin offline · Dann sind meine Sterne ausgegraut mit dem Offline-Hinweis Und
  es gibt kein ×

### Prompts anpinnen

**REQ-002 — Anpinnen und lösen.** Im ⋯ jedes Prompts steht „Anpinnen“, bei einem angepinnten
„Nicht mehr anpinnen“ – für jeden Prompt des Haushalts, eigene und fremde. Ein kurzer Hinweis
bestätigt („„Resteessen“ angepinnt“ / „„Resteessen“ nicht mehr angepinnt“). Offline: offline
lesend (beides braucht Netz; ausgegraut mit Hinweis).

- AC-006: Angenommen Nadjas Prompt „P0146 Einkauf sortieren“ · Wenn ich in seinem ⋯ „Anpinnen“ wähle ·
  Dann erscheint „„P0146 Einkauf sortieren“ angepinnt“ Und der Prompt steht oben mit Pin-Zeichen
- AC-007: Angenommen „P0146 Einkauf sortieren“ ist bei mir angepinnt · Wenn ich „Nicht mehr anpinnen“
  wähle · Dann steht er wieder an seinem Platz nach Titel, ohne Pin-Zeichen
- AC-008: Angenommen ich bin offline · Dann sind „Anpinnen“ und „Nicht mehr anpinnen“ ausgegraut mit
  „Offline – zum Bearbeiten brauchst du Netz“ Und die angepinnten stehen weiter oben

**REQ-003 — Angepinnte oben, je Person.** Angepinnte Prompts stehen in jedem Filter („Alle“, „Meine“,
ein Mitglied) vor den anderen, mit einem Pin-Zeichen am Zeilenende; unter ihnen der zuletzt
angepinnte zuerst, die übrigen wie bisher nach Titel. Was ich anpinne, sieht nur ich: Nadjas Liste
und ihre Pins bleiben unberührt. Wird ein Prompt gelöscht, gehen seine Pins mit. Offline: offline
vollständig (Lesen aus dem Cache).

- AC-009: Angenommen „P0146 Alpha“, „P0146 Beta“, „P0146 Gamma“ und ich pinne erst „P0146 Gamma“, dann
  „P0146 Beta“ an · Dann steht die Liste „P0146 Beta“, „P0146 Gamma“, „P0146 Alpha“
- AC-010: Angenommen ich habe „P0146 Gamma“ angepinnt · Wenn Nadja die Prompts öffnet · Dann steht er bei
  ihr an seinem Platz nach Titel, ohne Pin-Zeichen
- AC-011: Angenommen „P0146 Gamma“ ist angepinnt und „Meine“ zeigt ihn · Dann steht er auch unter
  „Meine“ oben
- AC-012: Angenommen „P0146 Gamma“ ist angepinnt · Wenn jemand ihn löscht · Dann ist er samt Pin weg,
  ohne Fehler auf einem anderen Gerät
- AC-013: Angenommen ein Mitglied eines anderen Haushalts, ein abgemeldeter Aufruf oder Nadja für meinen
  Pin · Dann sieht, setzt oder löscht es keinen Pin von mir Und kann keinen Prompt eines fremden
  Haushalts anpinnen
- AC-014: Angenommen eine Kennung, die kein Prompt ist, oder „anpinnen“ ohne Ja/Nein · Dann lehnt der
  Server ab und nichts ändert sich

## Entscheidungen

1. **Nur das × fällt weg (REQ-001).** Die Sterne selbst kennen kein „0“ (Tippen, Ziehen und Tastatur
   bleiben bei mindestens ½ Stern); die einzigen Lösch-Wege waren das × an `VisitStars` (Kalendereintrag,
   Termin, „Besuche“) und an der Reise. Der Hinweis „Bewertung gelöscht“ mit „Rückgängig“ entfällt mit
   ihm. Ersetzt Spec 0119, REQ-004, AC-014–AC-016, Spec 0120, Nicht-Ziel 2 und AC-010, und in der
   Oberfläche das Löschen eigener Sterne aus Spec 0079 (REQ-005 „Besuche“, REQ-007 Kalendereintrag)
   und Spec 0098, AC-003 (Kommentar geht mit den Sternen): die Regeln bleiben im Server, die App
   bietet den Weg nicht mehr an.
2. **Server bleibt, wie er ist (REQ-001).** `set_recipe_rating`, `set_visit_rating`, `set_trip_rating`
   u. a. nehmen weiter `null` (nimmt die eigene Bewertung zurück). Das ist in Ordnung: es betrifft nur
   die eigene Zeile des Aufrufers (RLS und `auth.uid()`), und die App braucht es intern – „Rückgängig“
   der Übernahme eines Serientermins (`rateVisit(taken, null)`) und ältere installierte App-Versionen
   mit ×. Enricos Regel gilt der Oberfläche, nicht dem Datenmodell; eine Sperre wäre eine
   Datenmodell-Änderung ohne Nutzen.
3. **Eigene Tabelle `saved_prompt_pins` (REQ-002, REQ-003)** mit Schlüssel (Haushalt, Prompt,
   Mitglied), wie `recipe_favorites`: ein Pin je Person und Prompt, `created_at` = angepinnt am.
   Fremdschlüssel auf `saved_prompts` und `household_members` mit `on delete cascade` (AC-012, ein
   ausgetretenes Mitglied nimmt seine Pins mit).
4. **Pins sieht nur, wem sie gehören (AC-010, AC-013).** RLS: Lesen, Einfügen und Löschen nur der
   eigenen Zeilen (`member_id = auth.uid()`) im eigenen Haushalt, kein Ändern (keine Spalte zu ändern,
   kein Update-Grant). Andere brauchen fremde Pins nicht (Datensparsamkeit). Die Löschspur
   (`deleted_records`, für den ganzen Haushalt lesbar) verrät nur „Prompt-Kennung:Mitglied-Kennung“
   eines gelösten Pins – hingenommen, kein Inhalt.
5. **Schreiben über `set_saved_prompt_pin(prompt_id, pinned)`**, `security invoker`: die RLS ist die
   Kontrolle, die Funktion sucht nur den Haushalt des Prompts (unter RLS) und ist idempotent (erneutes
   Anpinnen behält die Zeit, Lösen eines nicht angepinnten tut nichts). Ein Aufruf statt Diff-Weg, wie
   die Favoriten (`COMPOSITE_TABLES`, `RPC_ONLY`).
6. **Reihenfolge (REQ-003):** angepinnte zuerst, zuletzt angepinnt zuerst (neue Pins sind meist die
   gerade wichtigen); die übrigen wie bisher nach Titel. Keine Zwischenüberschrift: das Pin-Zeichen
   reicht bei einer kurzen Liste.
7. **Anpinnen im ⋯-Menü (REQ-002),** über „Bearbeiten“ und „Löschen“ – das vorhandene Muster der Zeile.
   Wischen bleibt „Löschen“ (Spec 0101), ein langes Drücken gibt es in Listen der App nicht. Das
   Pin-Zeichen (Symbol `pin`, Akzentfarbe, 16 pt) steht am Zeilenende vor ⋯; der Bildschirmleser liest
   „angepinnt“ im Namen der Zeile.
8. **`sync_pull` wird ergänzt, nicht neu geschrieben.** Der Sammelzweig `feat/sport` definiert
   `sync_pull` mit eigenen Tabellen neu und liegt in der gemeinsamen lokalen Datenbank schon an. Die
   Migration hängt `saved_prompt_pins` per `pg_get_functiondef` hinter `saved_prompts` an die
   vorhandene Fassung an und bricht ab, wenn die Stelle fehlt; so bleiben beide Listen erhalten, egal in
   welcher Reihenfolge die Zweige gemergt werden. `sync_pull.test.sql` listet die Tabellen und fällt
   auf, wenn eine fehlt.
9. **Cache-Form:** neue Tabelle mit ganzen Zeilen, ältere Geräte laden sie beim nächsten Abgleich ganz
   (kein `since` für sie); daher kein neuer `CACHE_VERSION` (wie Spec 0101, 0108).

## Daten

Neu: `public.saved_prompt_pins (household_id, prompt_id, member_id, created_at, updated_at)`, Schlüssel
(household_id, prompt_id, member_id), Index (household_id, updated_at), Sync-Trigger mit Löschspur
`prompt_id:member_id`, in `sync_pull`. Grants: `select`, `insert (household_id, prompt_id, member_id)`,
`delete` an `authenticated`, nichts an `anon`. Neu: `public.set_saved_prompt_pin(uuid, boolean)`.
Im Gerät: `SavedPrompt.pins` (Mitglied → angepinnt am; dank RLS nur der eigene). Personenbezogen: wer
welchen Prompt angepinnt hat, nur für sie selbst sichtbar. Bewertungen: keine Änderung an Schema oder
Daten.

## Risiken

| Risiko                                                            | Gegenmaßnahme                                                                                     | Test                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Fremder Haushalt liest oder setzt Pins                            | RLS über `my_household_ids()`, FK (Haushalt, Prompt)                                              | pgTAP `saved_prompt_pins` (AC-013) |
| Abgemeldet                                                        | keine Grants an `anon`, Funktion nicht für `anon`                                                 | pgTAP, `schema_lint`               |
| Nadja setzt oder löscht Enricos Pin, liest ihn                    | RLS `member_id = auth.uid()` für select, insert, delete                                           | pgTAP (AC-010, AC-013)             |
| Prompt eines fremden Haushalts anpinnen                           | Funktion findet ihn unter RLS nicht → `prompt_not_found`                                          | pgTAP (AC-013)                     |
| Ungültige Eingabe (keine Kennung, `pinned` null)                  | `invalid_pinned`, `prompt_not_found`                                                              | pgTAP (AC-014)                     |
| Pin bleibt nach Löschen des Prompts liegen                        | FK `on delete cascade` mit Löschspur                                                              | pgTAP, Backend-Test (AC-012)       |
| Zweig `feat/sport` verliert seine `sync_pull`-Tabellen            | Anhängen statt Neuschreiben (Entscheidung 8)                                                      | `sync_pull.test.sql`               |
| Offline-Schreiben                                                 | `commit` wirft offline, Menüpunkte ausgegraut                                                     | Backend-Test, e2e (AC-008)         |
| Löschspur zeigt Mitgliedern „Prompt:Mitglied“ eines gelösten Pins | hingenommen (Entscheidung 4): nur Kennungen, nur im eigenen Haushalt, wie `notification_settings` | pgTAP (Entscheidung 4)             |

## Umsetzung

- [x] 1. Bewertungen: × aus `VisitStars` und `TripRatings`, e2e mit Clear-Klicks angepasst (AC-001–AC-005)
- [x] 2. Migration `saved_prompt_pins`, RLS, Grants, `set_saved_prompt_pin`, `sync_pull`, pgTAP (AC-010, AC-012–AC-014)
- [x] 3. core: Reihenfolge mit Pins (AC-009, AC-011)
- [x] 4. api: Tabelle, Mapping, Fake, `toggleSavedPromptPin`, Backend-Tests (AC-006, AC-007, AC-012, offline)
- [x] 5. UI: ⋯ „Anpinnen“/„Nicht mehr anpinnen“, Pin-Zeichen, Hinweis (AC-006–AC-008)
- [x] 6. e2e `rundgang-bewertung-prompts-0146` (eigene Konfiguration, ohne Reset)
- [x] 7. Glossar, `docs/architecture/sync.md`, `/security-check`, `spec-auditor`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`

## Nachweis

**Rot → grün (11.12.):**

- pgTAP `supabase/tests/saved_prompt_pins.test.sql`: erst rot (`relation "public.saved_prompt_pins" does not
exist`, 0 von 32), nach der Migration 33/33 grün (mit dem Fall zur Löschspur, Entscheidung 4).
- core `src/saved-prompts.test.ts`: erst 3 rot (AC-009–AC-011), dann 14/14 grün.
- api `src/saved-prompt-pins.backend.test.ts`: erst 7/7 rot (`toggleSavedPromptPin` fehlte), dann 8/8 grün.
- e2e `rundgang-bewertung-prompts-0146` (eigene Konfiguration `tmp/0146/pw.config.ts`, Dev-Server 8950, ohne
  Reset) gegen die alte Oberfläche: 3 rot (× `entry-visit-clear` sichtbar; kein `-more-pin`; kein Pin-Zeichen),
  AC-012/AC-013 (nur Datenbank) grün; mit der neuen Oberfläche Handy und Desktop 8/8 grün.
- Angepasste ältere e2e (`besuche-0079`, `kalender-bewerten-0079`, `kommentare-0098`, `runde5-0119`,
  `vorschau-0120`) am Handy grün; `runde5-0119` AC-017 einmal mit 45,99994 statt 46 px rot (Rundung, ohne
  Bezug zur Änderung), danach 3/3 grün.

**Checks:** `pnpm format:check`, `pnpm check` (inkl. Seed-Prüfung: die Pins ändern den Seed nicht) und
`pnpm build:web` grün. `pnpm exec supabase test db`: 3317 Tests, 3 rot nur wegen der Tabellen und Funktionen
des Sammelzweigs `feat/sport`, die in der gemeinsamen lokalen Datenbank liegen (`sync_pull`, `schema_lint` 13,
`manage_household` 55 nennen nur Sport-Namen); auf frischer Datenbank prüft es die CI.

**Migration lokal:** `supabase migration up` verweigert, weil die Datenbank Migrationen des Sport-Zweigs kennt,
die dieser Zweig nicht hat; die Migration lief daher in einer Transaktion per `psql` samt Eintrag in
`supabase_migrations.schema_migrations`. `sync_pull` enthält danach beide Listen (Sport und `saved_prompt_pins`).

**Angesehen:** Playwright Handy 390×844 und Desktop 1440×900, hell und dunkel (Prompt-Liste mit Pins, ⋯-Menü,
Kalendereintrag und Reise ohne ×; `tmp/0146/shots/`); iPhone Air im Simulator hell und dunkel: anpinnen über ⋯,
Hinweis, Liste sortiert um, „Besuche“ ohne × (`tmp/0146/sim/`). Testdaten „P0146“ danach gelöscht.

**Prüfungen:** `/security-check` (Agent `security-auditor`): 0 kritisch/hoch/mittel; niedrig: Löschspur zeigt
Mitgliedern Kennungen gelöster Pins → hingenommen, Risiken-Zeile und pgTAP-Fall; Hinweis: spätere
`sync_pull`-Neuschreibungen auf `feat/sport` müssen `saved_prompt_pins` übernehmen (Übergabe-Notiz).
`spec-auditor`: AC-004 und AC-005 waren dünn belegt → AC-004 auf „Besuche“ eines Restaurants geschärft, AC-005
prüft jetzt den Offline-Hinweis (`aria-description`); Specs 0119 und 0120 tragen den Vermerk „abgelöst durch
0146“.
