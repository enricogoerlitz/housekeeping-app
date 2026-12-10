---
status: umgesetzt
datum: 2026-12-10
---

# 0108 — Einkaufsgang gemeinsam und gespeichert

> **Teilweise ersetzt durch Spec 0119 (10.12.2026, Enricos Korrektur):** „Fertig“ schließt
> „Einkaufen“ nur; der Einkaufsgang endet mit „Einkauf beenden“ (oben auf der Einkaufsliste, ⋯ in
> „Einkaufen“), mit Rückfrage. „Fertig“ beendet ihn nur mit, wenn nichts mehr offen und nichts ein
> andermal ist. Damit gelten nicht mehr wörtlich: REQ-002 („endet nur mit ‚Fertig‘“), AC-008,
> AC-009 und AC-010 (dort heißt es jetzt „Einkauf beenden“ statt „Fertig“) und Entscheidung 5
> („Rückgängig“ nach „Fertig“ entfällt).

**Quelle:** Enrico, 10.12.2026: Der Einkaufsgang soll nicht mehr nur auf dem Gerät leben. Fortschritt,
„Im Wagen“ und „ein andermal“ bleiben beim Verlassen, Neuladen und Gerätewechsel erhalten; es gibt
**einen** Einkaufsgang je Einkaufsliste (= Haushalt) für alle Mitglieder; er endet nur mit „Fertig“.
**Kritischer Pfad:** ja: Migration, RLS, Sync, Laden-Warteschlange (ADR-0008, Nachtrag 2026-12-10).

## Ziel

Enrico und Nadja kaufen zusammen ein oder lösen sich ab. Wer „Einkaufen“ öffnet, steigt in den
laufenden Einkaufsgang ein: derselbe Fortschritt, dasselbe „Im Wagen“, dieselben Posten „ein
andermal“. Verlassen, Neuladen oder ein anderes Gerät ändern daran nichts. Erst „Fertig“ beendet den
Einkaufsgang, für alle.

## Nicht-Ziele

- Mehrere Einkaufsgänge gleichzeitig je Haushalt (z. B. je Markt) oder ein Verlauf vergangener
  Einkaufsgänge.
- „Rückgängig“ nach „Fertig“ holt den Einkaufsgang zurück: es holt wie bisher nur die Posten zurück.
- Abhaken, „Nicht da“, Hinzufügen und Bereich zuordnen ändern: sie bleiben, wie sie sind.

## Schon erledigt

- Einkaufsgang je Gerät mit Fortschritt und „Im Wagen“: Spec 0025, REQ-013; „Ein andermal
  einkaufen“ im ⋯: Spec 0102. Beides übernimmt diese Spec, nur Ort und Lebensdauer ändern sich.

## Anforderungen

**REQ-001 — Ein Einkaufsgang je Haushalt.** Öffnen von „Einkaufen“ tritt dem laufenden Einkaufsgang
des Haushalts bei oder startet einen. Gestartet wird mit einer vom Gerät vergebenen Kennung; der
Server hält höchstens einen je Haushalt. Offline: offline vollständig (Laden-Warteschlange).

- AC-001: Angenommen kein Einkaufsgang läuft · Wenn Enrico „Einkaufen“ öffnet · Dann läuft sofort ein
  Einkaufsgang mit „0/3“ Und er kommt beim Server an Und Nadjas Gerät hat ihn auch
- AC-002: Angenommen Enricos Einkaufsgang läuft · Wenn Nadja „Einkaufen“ öffnet · Dann sieht sie
  denselben Fortschritt Und es gibt keinen zweiten Einkaufsgang
- AC-003: Angenommen Enrico ist offline · Wenn er „Einkaufen“ öffnet und „Gangbrot“ ein andermal legt
  · Dann läuft der Einkaufsgang auf seinem Gerät Und beides kommt mit Netz beim Server an
- AC-004 (Rand): Angenommen Enrico startet offline, Nadja online · Wenn Enricos Gerät wieder Netz hat
  · Dann gibt es einen Einkaufsgang (Nadjas) Und Enricos „ein andermal“ gilt darin

**REQ-002 — Er endet nur mit „Fertig“.** Verlassen, Neuladen und Gerätewechsel beenden den
Einkaufsgang nicht. „Fertig“ beendet ihn für alle; die Marken „ein andermal“ enden mit ihm. Das
Aufräumen der Abgehakten bleibt wie bisher online. Offline: „Fertig“ beendet ihn sofort auf dem Gerät
und mit Netz beim Server.

- AC-005: Angenommen „Gangmilch“ ist abgehakt und „Gangbrot“ ein andermal („1/2“) · Wenn Enrico
  „Einkaufen“ verlässt und wieder öffnet · Dann steht „1/2“ Und „1 ein andermal · Zeigen“
- AC-006: Angenommen dasselbe · Wenn Enrico die Seite neu lädt oder Nadja „Einkaufen“ öffnet · Dann
  steht dort „1/2“ Und „1 ein andermal · Zeigen“
- AC-007: Angenommen beide sind in „Einkaufen“ · Wenn Nadja „Gangeier“ abhakt · Dann steht bei beiden
  „2/2“
- AC-008: Angenommen der Einkaufsgang läuft mit „Gangbrot“ ein andermal · Wenn Nadja „Fertig“ tippt ·
  Dann gibt es beim Server keinen Einkaufsgang mehr Und „Gangbrot“ ist bei allen wieder dabei Und das
  nächste Öffnen startet einen neuen
- AC-009: Angenommen Enrico ist offline · Wenn er „Fertig“ tippt · Dann endet der Einkaufsgang auf
  seinem Gerät sofort Und mit Netz beim Server; zweimal beendet ist harmlos
- AC-010: Angenommen Enrico ist in „Einkaufen“ · Wenn Nadja „Fertig“ tippt · Dann endet der
  Einkaufsgang mit dem nächsten Abgleich auch bei Enrico Und Enrico kauft in einem neuen weiter
  („0/1“)
- AC-018: Angenommen Enrico hat im Einkaufsgang „Gangmilch“ abgehakt und „Gangbrot“ ein andermal
  gelegt („1/2“) · Wenn Nadja „Einkaufen“ öffnet · Dann steht dort „Enrico (Test) kauft gerade
  ein · 1 von 2“

**REQ-003 — „Ein andermal“ für alle.** „Ein andermal einkaufen“ (Spec 0102) und „Doch heute
einkaufen“/„Rückgängig“ gelten für den Einkaufsgang des Haushalts und damit bei allen Mitgliedern.
Offline: offline vollständig (Laden-Warteschlange).

- AC-011: Angenommen Enrico legt „Milch“ ein andermal · Dann sieht Nadja „1 ein andermal“ Und nach
  „Doch heute einkaufen“ steht „Milch“ bei beiden wieder in ihrem Bereich
- AC-012: Angenommen offline · Wenn Enrico „ein andermal“ und gleich „Rückgängig“ tippt · Dann geht
  nichts an den Server
- AC-013: Angenommen Enrico legt „Milch“ und Nadja zugleich „Butter“ ein andermal · Dann sind beide
  ein andermal
- AC-014 (Rand): Angenommen Nadja holt „Milch“ zurück, Enricos „ein andermal“ für „Milch“ kommt
  danach an · Dann ist „Milch“ ein andermal (zuletzt angekommen gewinnt)
- AC-015 (Rand): Angenommen „Milch“ ist ein andermal · Wenn jemand „Milch“ abhakt · Dann steht sie
  unter „Im Wagen“ und zählt als gekauft (Abhaken gewinnt, Spec 0102, AC-009)

**REQ-004 — Nur der eigene Haushalt, nichts Halbes.** Starten, Beenden und „ein andermal“ gehen nur
im eigenen Haushalt; Ungültiges wird abgewiesen, Verschwundenes ignoriert. Offline: entfällt.

- AC-016: Angenommen Ben gehört zu einem anderen Haushalt oder niemand ist angemeldet · Wenn er dort
  einen Einkaufsgang startet, beendet oder einen Posten ein andermal legt · Dann wird es abgewiesen
  oder bewirkt nichts Und Bens eigener Einkaufsgang bleibt unberührt
- AC-017: Angenommen der Einkaufsgang ist schon beendet, der Posten gelöscht oder es läuft keiner ·
  Wenn „ein andermal“ ankommt · Dann passiert nichts, ohne Fehler; fehlt der Wert oder die Kennung,
  wird es als ungültig abgewiesen

## Entscheidungen

1. **Datenmodell:** neue Tabelle `shopping_runs` (eine Zeile je laufendem Einkaufsgang, eindeutig je
   Haushalt; Beginn = `created_at` vom Server) und Spalte `shopping_items.later_run_id` (Marke „ein
   andermal“ für genau diesen Einkaufsgang). Welche Posten zum Einkaufsgang gehören, wird abgeleitet,
   nicht gespeichert: offen, oder abgehakt seit Beginn (`checked_at ≥ created_at`); offline Abgehakte
   ohne `checked_at` zählen mit. Von mir entschieden: keine Posten-Liste, die zwei Geräte gegeneinander
   überschreiben könnten.
2. **Konfliktregeln:** Starten heißt „beitreten oder anlegen“ (`insert … on conflict do nothing`);
   die Kennung des Geräts gilt nur, wenn sonst keiner läuft. Kam ein anderer Start zuerst an, werden
   die wartenden Einträge des Geräts auf dessen Kennung umgeschrieben (`remapQueue`). „Ein andermal“
   ist je Posten gesetzt oder nicht (Menge statt Liste): verschiedene Posten stören sich nie,
   derselbe Posten – zuletzt angekommen gewinnt. Abhaken gewinnt über „ein andermal“. Beenden ist
   idempotent und trifft nur den genannten Einkaufsgang; „ein andermal“ für einen beendeten oder
   fremden Einkaufsgang bewirkt nichts; „zurück“ löscht nur die Marke desselben Einkaufsgangs.
3. **Ende:** `end_shopping_run` löscht die Zeile; der Fremdschlüssel `on delete set null` nimmt die
   Marken mit und setzt damit `updated_at` der Posten, sodass alle Geräte es per Abgleich erfahren.
4. **Laden-Warteschlange:** drei neue Laden-Aktionen `startRun`, `endRun`, `later` (ADR-0008, Nachtrag
   2026-12-10), je eine RPC. Damit funktionieren Start, „ein andermal“ und „Fertig“ im Laden ohne
   Netz. Ersetzt Spec 0102, Entscheidung 2 („keine Offline-Schreibaktion“).
5. **„Fertig“** beendet den Einkaufsgang auch offline; das Aufräumen der Abgehakten bleibt online
   (Spec 0003, Entscheidung 6). „Rückgängig“ nach „Fertig“ holt nur die Posten zurück.
6. **Beendet jemand anderes** den Einkaufsgang, während ich in „Einkaufen“ bin, startet mein Gerät
   einen neuen; nach meinem eigenen „Fertig“ nicht, bis ich „Einkaufen“ wieder öffne. Höchstens drei
   automatische Starts je Öffnen, damit eine dauerhaft abgelehnte Anfrage keine Schleife wird.
7. **Ersetzt:** Spec 0025, REQ-013 / Entscheidung 19 (Einkaufsgang im Sitzungsspeicher des Tabs) und
   Spec 0102, AC-003 („Nadja sieht ‚Milch‘ weiter“), AC-008 („Verlassen beendet“), Entscheidung 1–2
   und die Nicht-Ziel-Zeile „mit anderen teilen“.
8. **„… kauft gerade ein · 1 von 4“ zählt den Einkaufsgang** wie der Fortschritt daneben („1/4“),
   auf „Einkaufen“ und auf der Liste; ohne laufenden Einkaufsgang wie bisher die ganze Liste. Von
   Claude entschieden (Koordination, 10.12.), Grund: eine Zahl, eine Bedeutung. Ändert Spec 0006,
   AC-011 („die ganze Liste“) für die Zeit eines Einkaufsgangs (AC-018).

## Daten

- Neu: `public.shopping_runs (id, household_id, created_at, updated_at)`, eindeutig `(household_id)`,
  RLS nur Lesen für Mitglieder, Grant nur `select`, Sync-Trigger (Zeitstempel, Löschspur),
  registriert in `sync_pull`. Geschrieben nur über `start_shopping_run`, `end_shopping_run`,
  `set_shopping_item_later` (`security definer`, `search_path = ''`, nicht für `anon`).
- Neu: `shopping_items.later_run_id uuid` mit Fremdschlüssel `(household_id, later_run_id)` →
  `shopping_runs (household_id, id)` `on delete set null`; nie über `apply_changes` (`NEVER_SENT`).
- Keine personenbezogenen Daten. Cache-Form: neue Tabelle und neue, leere Spalte; ältere Geräte legen
  ganze Zeilen ab, daher kein neuer `CACHE_VERSION` (wie Spec 0101).
- Entfällt: der Schlüssel `housekeeping.shopping-run` im Sitzungsspeicher (wird nicht mehr gelesen).

## Risiken

| Risiko                                                   | Gegenmaßnahme                                                                                                       | Test                                       |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Fremder Haushalt startet, beendet oder markiert          | Mitgliedschaft in jeder Funktion; `resolve_store_item` nur im eigenen Haushalt; RLS nur Lesen                       | pgTAP `shopping_runs` (AC-016)             |
| Abgemeldet ruft auf                                      | `auth.uid()`-Prüfung, kein Grant für `anon`                                                                         | pgTAP (AC-016)                             |
| Kennung eines fremden Einkaufsgangs übernommen           | Beitreten nur im eigenen Haushalt; fremde Kennung → `run_id_taken`; Marke nur mit Fremdschlüssel im selben Haushalt | pgTAP (AC-016), Vertragstest               |
| Direktes Schreiben an RLS vorbei                         | Tabelle nur `select`; `later_run_id` nicht in `apply_changes`                                                       | pgTAP, `schema_lint`, Core `sync-diff`     |
| Zwei gleichzeitige Starts → zwei Einkaufsgänge           | eindeutig je Haushalt, `on conflict do nothing`, Umschreiben der Warteschlange                                      | pgTAP (AC-004), API, Core (AC-004)         |
| Beenden erreicht andere Geräte nicht                     | Löschspur der Zeile; `set null` setzt `updated_at` der Posten                                                       | pgTAP (AC-008), API (AC-008, AC-010)       |
| Ungültige Eingabe                                        | `invalid_value` (22023) für fehlende Werte                                                                          | pgTAP (AC-017)                             |
| Fehlschlag (Netz, Ablehnung) blockiert die Warteschlange | vorübergehend: wiederholen; dauerhaft: verwerfen, Überlagerung verschwindet                                         | API „failures never block the queue“       |
| Schleife bei dauerhaft abgelehntem Start                 | höchstens drei automatische Starts je Öffnen (Entscheidung 6)                                                       | Code-Review                                |
| Fake-Server weicht von der Datenbank ab                  | Vertragstest gegen den lokalen Stack                                                                                | `contract.integration.test.ts` (Spec 0108) |

## Umsetzung

- [x] 1. pgTAP `shopping_runs.test.sql` rot, Migration `shopping_runs` (Tabelle, Spalte, drei RPCs,
      `sync_pull`); `manage_household`, `sync_pull`, `schema_lint` angepasst (AC-001–AC-017)
- [x] 2. Core: `currentShoppingRun`, `inShoppingRun`, `splitLater`, `runProgress`, `finishSummary` auf
      Basis der Tabelle; Laden-Warteschlange `startRun`, `endRun`, `later` mit Wirkung, Umschreiben,
      Zusammenfassen (AC-001–AC-004, AC-008–AC-013, AC-017)
- [x] 3. API: Transport (Supabase, Fake), Mapping, `HouseholdData.shoppingRuns`, `useShoppingRun`,
      `joinShoppingRun`, `postponeItem`, `bringBackItem`, `endShoppingRun`; Vertragstest
- [x] 4. App: `useJoinedShoppingRun` statt Sitzungsspeicher, „Fertig“ beendet den Einkaufsgang
      (AC-005–AC-010); „kauft gerade ein“ zählt den Einkaufsgang (AC-018)
- [x] 5. e2e `rundgang-einkaufsgang-0108` (zwei Geräte), `rundgang-ein-andermal-0102` angepasst
- [x] 6. Doku: ADR-0008 Nachtrag, `31-sync.md`, `sync.md`, Glossar, Spec 0102 und 0025 markiert
- [x] Nachweis: `pnpm format:check && pnpm check`, `pnpm exec supabase test db`

## Nachweis

- Rot zuerst: pgTAP `shopping_runs.test.sql` (Funktionen fehlen), Core `shopping-mode.test.ts` und
  `store-queue.test.ts` (neue Funktionen und Einträge fehlen), API
  `commands-shopping-run.backend.test.ts` (Modul fehlt). Danach grün: pgTAP ganze Suite 75 Dateien,
  3264 Tests; Core 138 Dateien, 2844 Tests; API 63 Dateien, 1237 Tests (davon neu 13).
- Gegen den lokalen Stack (`SUPABASE_LOCAL=1`, ohne Reset): `contract.integration.test.ts` 6/6 (neu:
  Start/Beitritt, Marke, Ende mit `set null`, fremder Haushalt), `shopping-list.integration.test.ts`
  2/2.
- e2e (`E2E_SKIP_RESET=1`, Projekt `phone`): `rundgang-einkaufsgang-0108` 2/2 (Enrico und Nadja auf
  zwei Geräten, eigener Haushalt, danach gelöscht), `rundgang-ein-andermal-0102` 3/3. Die e2e-Tests
  liefen erst nach der Umsetzung (nicht rot gezeigt). `rundgang-einkauf` (AC-042) beendet vorher
  einen laufenden Einkaufsgang; lokal nicht gelaufen, weil die Datei die Demodaten neu lädt.
- `pnpm format && pnpm check` grün (beim ersten Lauf unter Last zwei Zeit-Tests in
  `photos-remote.backend.test.ts` und `seed-sql.test.ts` rot, einzeln und im zweiten Lauf grün);
  `supabase/seed.sql` und `preview-seed.sql` neu erzeugt (Spalte `later_run_id`).
- pgTAP zuletzt: 74 von 75 Dateien grün; `ai_chat_answers.test.sql` Test 22 zählt alle Zeilen von
  `private.ai_chat_answers` und scheitert an Daten einer parallel laufenden Sitzung in der geteilten
  lokalen Datenbank (vorher im selben Zweig grün, unabhängig von dieser Spec).
- Selbsttest gegen den Dev-Server (eigener Haushalt, danach gelöscht): Enrico auf dem Handy
  (390×844) hakt ab und legt „Vollkornbrot“ ein andermal, verlässt „Einkaufen“ und kommt zurück
  („1/4“); Nadja am Desktop (1440×900) sieht „1/4“, „Im Wagen (1)“, „1 ein andermal“, hell und
  dunkel. iPhone-Simulator (iPhone 17 Pro, Safari, als Nadja): derselbe Einkaufsgang, „Fertig“
  beendet ihn, „Vollkornbrot“ ist zurück, neuer Einkaufsgang „0/4“; dunkel: ⋯ „Ein andermal
  einkaufen“, nach Neuladen weiter „1/3“ und „1 ein andermal“. Befund: „kauft gerade ein · 1 von 5“ neben „1/4“ → Entscheidung 8, umgesetzt.
- Entscheidung 8 (AC-018): Core `shopping-list.test.ts` „spec 0108 AC-018“ rot („2 von 4“ statt
  „1 von 2“), danach grün; e2e `rundgang-einkaufsgang-0108` prüft die Zeile bei Nadja.
- Security-Check (Diff, `security-auditor`): keine Befunde, zwei Hinweise. `run_id_taken` verrät nur,
  dass eine zufällige Kennung anderswo als Einkaufsgang existiert (nicht ausnutzbar); ein offenes
  „Einkaufen“ startet nach fremdem „Fertig“ neu (gewollt, Entscheidung 6, begrenzt).
