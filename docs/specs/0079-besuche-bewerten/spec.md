---
status: freigegeben
datum: 2026-12-03
---

# 0079 — Jeden Besuch bewerten

**Quelle:** Enricos Anmerkung vom 03.12. (`tmp/TMP.md`); Konzept freigegeben am 03.12.. **Kritischer Pfad:** ja:
Migration, RLS, Sync, Löschen.

## Ziel

Jedes Mal zählt: Nach einem Essen, Restaurantbesuch oder Ausflug gibt jede Person Sterne für genau dieses Mal. Am
Eintrag steht der Durchschnitt aller Bewertungen des Haushalts und darunter, wie es jeweils war. Was man von früher
kennt, lässt sich weiter ohne Besuch bewerten.

## Nicht-Ziele

- Kein Text und kein Foto je Besuch (die Notiz am Kalendereintrag gibt es schon).
- Keine Bewertung für „Frei“ und „Reste“.
- Alte Bewertungen werden keinem Besuch nachträglich zugeordnet.

## Anforderungen

**REQ-001 — „Wie war's?“ bewertet das Mal.** Die Sterne auf der Übersicht gelten dem Kalendereintrag. Jeder Eintrag der
letzten drei Tage wird einzeln gefragt, auch zweimal dasselbe Gericht. Schreiben nur online. _Seit Spec 0094: jeder
offene Besuch bis 365 Tage zurück; eine Bewertung von Hand am Eintrag hält die Frage nicht mehr zurück._

- AC-001: Angenommen Nadja und Enrico waren gestern bei „Mario“ · Wenn Enrico 4 Sterne gibt · Dann gilt das für diesen
  Besuch, Nadja wird weiter gefragt
- AC-002: Angenommen Pizza vorgestern und gestern · Wenn die Übersicht öffnet · Dann fragt sie nach beiden

**REQ-002 — Erste Bewertung gilt auch am Eintrag.** Hat die Person am Eintrag noch keine Bewertung, wird die des Besuchs
dort mit eingetragen; hat sie schon eine, kommt nur die des Besuchs dazu.

- AC-003: Angenommen „Mario“ ohne Bewertung von Enrico · Wenn er den Besuch mit 4 bewertet · Dann steht am Restaurant
  „Du 4“ und am Besuch 4
- AC-004: Angenommen „Mario“ mit „Du 5“ · Wenn er den Besuch mit 3 bewertet · Dann bleibt „Du 5“, der Besuch hat 3

**REQ-003 — Durchschnitt des Haushalts.** Angezeigt, sortiert und gefiltert wird überall der Durchschnitt aus allen
Bewertungen am Eintrag und aller Besuche, von allen Mitgliedern, auf eine Nachkommastelle. Eine übernommene erste
Bewertung (REQ-002) zählt einmal, nicht doppelt. Offline lesend.

- AC-005: Angenommen AC-003, danach ein zweiter Besuch mit 2 · Wenn Enrico „Mario“ ansieht · Dann steht 3,0 (4 und 2),
  nicht 3,3
- AC-006: Angenommen AC-004 · Wenn er „Mario“ ansieht · Dann steht 4,0 (5 und 3)

**REQ-004 — Ohne Besuch bewerten.** Wie heute am Rezept, Restaurant oder der Aktivität. Die eigene Bewertung dort zu
ändern, löst sie vom Besuch und zählt ab dann eigenständig. Schreiben nur online.

- AC-007: Angenommen „Alter Krug“, nie im Kalender · Wenn Enrico 4,5 gibt · Dann steht 4,5 als Durchschnitt

**REQ-005 — Verlauf am Eintrag.** „Besuche“ (bei Rezepten „Gekocht“) listet die Male mit Datum, Sternen je Person und
Notiz, neueste zuerst; die eigenen Sterne eines Males lassen sich dort setzen, ändern und löschen. Offline lesend.

- AC-008: Angenommen drei Besuche, einer unbewertet · Wenn Enrico den Verlauf öffnet und den unbewerteten bewertet · Dann
  ändert sich der Durchschnitt sofort
- AC-009: Angenommen Enrico war laut „Wer ist dabei?“ nicht dabei · Wenn er den Verlauf ansieht · Dann kann er diesen
  Besuch nicht bewerten

**REQ-006 — Kalendereintrag gelöscht oder „Nicht gemacht“.** Die Bewertungen dieses Males verschwinden mit. Im Kalender fragt
das Löschen vorher nach und hat kein „Rückgängig“ (Entscheidung 6); „Nicht gemacht“ zurückgenommen, sind sie wieder da.
Wurde die erste Bewertung am Eintrag daraus übernommen, bleibt sie dort als eigene stehen.

- AC-010: Angenommen ein bewerteter Besuch, dessen Kalendereintrag entfernt wurde · Wenn derselbe Eintrag über einen
  vorhandenen Weg zurückkommt (heute nur „Rückgängig“ an einem Vorschlag des AI Agent) · Dann sind die Sterne wieder da
- AC-011: Angenommen AC-003 · Wenn der Besuch gelöscht wird · Dann bleibt „Du 4“ am Restaurant

## Konzept

- **Neue Tabelle `visit_ratings`:** ein Eintrag je Kalendereintrag und Person. Die drei vorhandenen Tabellen bleiben als
  „Bewertung am Eintrag“ und bekommen eine Spalte `from_entry_id` (leer = von Hand), damit die übernommene Bewertung
  nicht doppelt zählt.
- **Bestehende Daten** (57 Bewertungen in Produktion: 11 Rezepte, 20 Restaurants, 26 Aktivitäten) **bleiben unverändert**
  als Bewertung am Eintrag. Die Migration fügt nur hinzu, es wird nichts umgerechnet und nichts gelöscht. Wer den
  Eintrag in den letzten drei Tagen schon bewertet hat, wird dafür nicht noch einmal gefragt.
- **Alte App-Version** schreibt weiter die Bewertung am Eintrag und sieht keine Besuche. Kein `min_app_version` nötig.

## Entscheidungen

1. Gilt für Rezepte, Restaurants und Aktivitäten überall gleich (Enrico, 03.12.).
2. Die übernommene erste Bewertung zählt einmal (AC-005; Enrico, 03.12.: A).
3. Jede Bewertung zählt gleich, egal von wem und wie oft jemand bewertet (freigegeben mit dem Konzept).
4. Sortierung „Bewertung“ in Restaurants und Aktivitäten nutzt künftig den Durchschnitt statt der eigenen Sterne.
5. Ein Serientermin ohne eigenen Eintrag wird beim Bewerten zu einem echten Kalendereintrag, wie bei „Übernehmen“.
   „Wie war's?“ fragt deshalb auch nach Serienterminen; „Nicht gemacht“ macht daraus einen Eintrag, der nicht war.
6. Einen Kalendereintrag zu löschen behält nur die Rückfrage, kein „Rückgängig“ in der Oberfläche: Die Frage vor dem Löschen
   reicht (Enrico, 03.12.). Der Teil auf dem Server bleibt für Wege, auf denen ein Eintrag zurückkommt (AC-010).

## Offene Fragen

Beim Bauen entschieden, bitte prüfen (je `OFFEN`):

- Solange die Bewertung am Eintrag aus einem Besuch übernommen ist, folgt sie ihm: Ändert man den Besuch, ändert sie sich
  mit; löscht man dort die eigenen Sterne, geht sie mit. Nur beim Löschen des Kalendereintrags bleibt sie (REQ-006).
- Das Wiederherstellen der Sterne auf dem Server nutzt heute nur ein Weg in der App: „Rückgängig“ an einem Vorschlag des AI
  Agent, der einen Kalendereintrag entfernt hat. Rezept, Restaurant und Aktivität zu löschen hat seit Spec 0036 kein
  „Rückgängig“ in der Oberfläche (`restore_*` ruft dort niemand auf); Verschieben und Ändern lassen den Eintrag stehen und
  brauchen es nicht. Soll das „Rückgängig“ des AI Agent nach Entscheidung 6 bleiben?
- „Gekocht“ listet auch die Male, an denen das Rezept in einer geplanten Sammlung stand („mit „Grillabend““), wie „Zuletzt
  gekocht“ sie zählt; Sterne gibt es dort keine, sie gehören der Sammlung.
- An Aktivitäten heißt der Abschnitt jetzt „Besuche“ statt „Verlauf“ (Wortlaut REQ-005).
- Vergangene Serientermine stehen erst in „Besuche“, wenn sie bewertet oder übernommen wurden (wie bisher).
- „Wann ist heute?“ beim Bewerten prüft der Server nach der Zeitzone des Haushalts.

## Daten

Neu: `visit_ratings` (`household_id`, `entry_id`, `member_id`, `stars` 0,5–5, Zeitstempel), Fremdschlüssel auf
`meal_plan_entries` mit `on delete cascade`, Schreiben nur über `set_visit_rating` für `auth.uid()`. Dazu Sync, RLS,
Löschprotokoll, Cache-Version, Agent-Werkzeuge. `from_entry_id` je Bewertungstabelle (`on delete set null`).
Personenbezogen: Sterne je Person, sichtbar für den Haushalt wie heute. Mit den Agent-Werkzeugen gehen Sterne je Person mit
Namen an Foundry (Kalender, Feld `ratings`, nur gezählte; Listen nur der Durchschnitt), wenn jemand den AI Agent danach
fragt.

## Risiken

| Risiko                                                                                   | Gegenmaßnahme                                                                                                                                                | Test                                                 |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| Bewerten für andere oder in fremdem Haushalt                                             | RPC schreibt nur `auth.uid()`, RLS lesend                                                                                                                    | pgTAP fremd, anon                                    |
| Bewerten, ohne dabei gewesen zu sein                                                     | RPC prüft `eater_ids`, Datum nicht in der Zukunft                                                                                                            | pgTAP ungültig                                       |
| Besuch gelöscht, Rückgängig verliert Sterne                                              | Wiederherstellen schreibt sie zurück                                                                                                                         | AC-010 Integration                                   |
| Zwei Geräte bewerten zugleich                                                            | ein Wert je Person und Mal, zuletzt geschrieben gilt                                                                                                         | Integration                                          |
| Rückgängig schiebt fremde Sterne unter                                                   | Server merkt sie sich selbst, nur für die löschende Person, gleiches Ziel, 1 Stunde                                                                          | pgTAP                                                |
| 2026.11.7 kennt die neue Tabelle nicht: ihr Abgleich bricht bei Zeilen ohne `id` ab      | `visit_ratings.id` (erzeugt, „Eintrag:Person“)                                                                                                               | pgTAP                                                |
| Haushalt löschen scheitert am neuen Trigger                                              | Trigger schreibt nichts, wenn der Haushalt schon weg ist                                                                                                     | pgTAP                                                |
| Rückgängig bindet eine inzwischen von Hand gesetzte Bewertung an den Besuch (REQ-004)    | nur binden, wenn seit dem Löschen unverändert oder im selben Wiederherstellen eingefügt                                                                      | pgTAP                                                |
| Zurückgenommene Sterne kommen später wieder                                              | Bewerten und Zurücknehmen verwerfen den alten Schnappschuss des Eintrags                                                                                     | pgTAP                                                |
| Sterne landen auf einem anderen Ziel, weil der Eintrag geändert wurde                    | `set_visit_rating` und `rate_occurrence` bekommen Art und Ziel mit; sonst `visit_changed`, die App sagt es                                                   | pgTAP, API-Test                                      |
| Bewerten und Löschen eines Rezepts warten aufeinander                                    | erst das Ziel, dann den Eintrag sperren, wie `delete_*`; Eintrag danach neu prüfen                                                                           | zwei Sitzungen vorher/nachher, pgTAP (Funktionstext) |
| Dabei sein und Datum sind keine harte Grenze: Mitglieder dürfen beides am Eintrag ändern | angenommen: Man setzt nur eigene Sterne, und sie zählen nur, solange man laut Eintrag dabei war und der Tag vorbei ist                                       | pgTAP, Core                                          |
| Gelöschter Besuch, anderes Mal noch offen                                                | bleibt: die zurückgebliebene Bewertung gilt als frisch von Hand, „Wie war's?“ fragt für die letzten drei Tage nicht mehr danach; im Verlauf weiter bewertbar | –                                                    |

## Umsetzung

- [x] 1. Migration mit RLS, Sync, pgTAP (`db-change`)
- [x] 2. Core: Durchschnitt, „Wie war's?“ je Eintrag (AC-001–AC-006)
- [x] 3. Verlauf und Bewerten am Eintrag (AC-007–AC-009), Löschen/Rückgängig (AC-010, AC-011)
- [x] 4. Listen, Sortierung, Agent-Werkzeuge; Glossar „Besuchsbewertung“
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`, `/security-check`

## Nachweis

- **Datenbank:** Migration nach 0080 lokal angewandt (nur `migration up`); Zahl und Summe der vorhandenen Bewertungen davor
  und danach gleich. pgTAP komplett grün (69 Dateien, 3063 Tests), darunter `visit_ratings.test.sql`: fremder Haushalt,
  abgemeldet, für andere, nicht dabei, späterer Tag, ungültige Sterne.
- **Integration** (`visits.integration.test.ts`, lokal und CI): zwei Geräte zugleich, Löschen und Wiederkommen, Serientermin.
- **Core, API:** `visit-ratings.test.ts` (zuerst rot), `commands-visits.backend.test.ts`; `pnpm check` 20 von 20.
- **Oberfläche:** `rundgang-besuche-0079.spec.ts` (eigener Haushalt, Handybreite) grün: AC-002, AC-003, AC-005, AC-008,
  AC-009, AC-011, offline. AC-010 nur ohne Oberfläche geprüft (pgTAP, API-Test, Integration). Bilder Desktop und Handybreite, hell
  und dunkel angesehen. Nicht am iPhone geprüft.
- **Alte App:** `withCompositeIds` aus v2026.11.7 nimmt die Zeilen mit `id` und bricht ohne `id` ab (Probe).
- **Sicherheitsprüfung:** eigene Prüfung ohne Befund; danach unabhängige Prüfung von PR 238 (nichts über „niedrig“). Ihre
  Befunde sind in `20261203160000_visit_ratings_audit.sql` und `agent-tools.ts` behoben, je Test zuerst rot gezeigt. Hinweis:
  Sterne gelöschter Einträge liegen bis zu einer Stunde in `private.deletions`, wie bei Rezepten.
- **Am iPhone (Simulator, 03.12.2026):** Ziehen über die Sterne von „Wie war’s?“ bewertet und wechselt nicht mehr den Tag
  (`tab-swipe-area.test.tsx`, `swipe-area.test.tsx`, zuerst rot). Die Sterne sind mit dem Finger 44 pt hoch zu treffen.
- **Nachgezogen (03.12.2026):** Die Karten im AI Agent (`agent-entities.tsx`) zeigen den Durchschnitt der Listen; im Simulator
  angesehen. „Wie war's?“ mit der Maus: Rutscht der nächste Eintrag unter den ruhenden Zeiger, bleiben seine Sterne leer, bis
  sich die Maus bewegt (`controls.test.tsx`, zuerst rot; Chromium und WebKit).

## Nachtrag (04.12.2026): Bewerten im Kalender

**Quelle:** Enrico, 04.12.: „Wenn ich in ‚Wie war's' bewerte, würde ich es im Kalender auch sehen an dem Eintrag, bzw.
kann es dort auch ändern.“

**REQ-007 — Sterne am Kalendereintrag.** Die Zeile eines Males zeigt in Woche, Tages-Fenster und Handy-Liste den
Durchschnitt seiner Besuchsbewertungen („★ 4,5“, wie REQ-003 auf eine Nachkommastelle); der Monat hat dafür keinen Platz.
Das Fenster des Eintrags zeigt unter „Wie war’s?“ dieselben Sterne wie „Besuche“ (Du zum Setzen, die anderen, wenn sie
bewertet haben) mit demselben Befehl wie „Wie war's?“. Ein vergangener Serientermin wird in seinem Fenster bewertet und
dabei ein Eintrag (Entscheidung 5). Lesen offline, Schreiben nur online.

- AC-012: Angenommen Enrico gab gestern „Mario“ in „Wie war's?“ 4 Sterne · Wenn er den Kalender öffnet · Dann steht an
  dem Eintrag „★ 4,0“; ein unbewertetes, späteres oder „Nicht gemacht“-Mal hat keine Sterne
- AC-013: Angenommen AC-012 · Wenn er den Eintrag öffnet und 3 Sterne gibt · Dann zeigen Fenster, Zeile und „Besuche“ des
  Restaurants 3; mit ✕ sind sie wieder weg
- AC-014: Angenommen „Mario“ steht morgen im Kalender · Wenn Enrico den Eintrag öffnet · Dann gibt es dort kein „Wie war’s?“
- AC-015: Angenommen „Tierpark“ als Serientermin vorgestern · Wenn Enrico ihn in seinem Fenster mit 5 bewertet · Dann
  schließt das Fenster mit „★ 5 für Tierpark“ und „Rückgängig“, im Kalender steht ein Eintrag mit „★ 5,0“

**Entscheidungen (04.12.):**

- Die Daten verknüpfen die Sterne schon mit dem Kalendereintrag (`visit_ratings.entry_id`); keine Migration.
- Wie „Wie war's?“ für Rezepte, Restaurants und Aktivitäten (Entscheidung 1), nicht nur für Besuche außer Haus.
- Die Zeile zeigt den Durchschnitt aller, die bewertet haben, nicht nur die eigenen Sterne (REQ-003: überall der
  Durchschnitt). Das Fenster zeigt jede Person einzeln.
- Kein zweites Bedienelement: das Fenster nutzt `VisitStars` aus „Besuche“, also auch dessen ✕ zum Löschen.

**Umsetzung:**

- [x] Core `visitAverage`, `visitRatedMessage` (zuerst rot)
- [x] Zeile (`EntryLine`), Eintragsfenster, Fenster des Serientermins
- [x] e2e `rundgang-kalender-bewerten-0079.spec.ts` (Handy und Desktop)

**Nachweis (04.12.):** `visit-ratings.test.ts` (AC-012, AC-015) und `rundgang-kalender-bewerten-0079.spec.ts` zuerst rot
(Sterne fehlten), dann grün auf phone und desktop; `rundgang-besuche-0079.spec.ts` weiter grün. `pnpm check` grün.
Angesehen Desktop 1440 und Handy 390 (hasTouch), hell und dunkel. Keine neue Datenfreigabe: es schreibt nur der
bestehende Befehl `set_visit_rating`/`rate_occurrence`. Am iPhone offen.

## Nachtrag (04.12.2026, Vorschau): „Wie war’s?“ an jedem vergangenen Mal

**Quelle:** Enrico in der Vorschau von PR 290: Sterne und „Wie war’s?“ nur an Restaurants, nicht an Rezepten und
Aktivitäten.

**Ursache:** Keine Art war ausgeschlossen; nachgestellt mit Rezept, Restaurant und Aktivität geht alles gleich
(AC-016). In der Vorschau ist Enrico ein eingeladenes, neues Mitglied von „Enrico & Nadja“; die Beispieldaten führen in
„Wer isst mit?“/„Wer ist dabei?“ die Beispiel-Mitglieder, nicht ihn. Nach AC-009 darf er dort nicht bewerten, und der
Abschnitt fiel ganz weg, ohne zu sagen warum. Wo er es sah, hatte er selbst eingeplant und war dabei.

**REQ-008 — Jedes vergangene Mal zeigt „Wie war’s?“.** An Rezept, Restaurant und Aktivität bis heute, nicht bei „Nicht
gemacht“, steht der Abschnitt immer, im Eintrag wie am Serientermin: mit den Sternen der anderen und, wer nicht dabei
war, dem Grund statt eigener Sterne. Die Regel, wer bewerten darf, bleibt (AC-009).

- AC-016: Angenommen gestern „Linsensuppe“ und „Tierpark“, Enrico war dabei · Wenn er sie im Kalender öffnet und 4 und 5
  gibt · Dann stehen an den Zeilen „★ 4,0“ und „★ 5,0“
- AC-017: Angenommen nur Nadja war dabei · Wenn Enrico den Eintrag öffnet · Dann steht unter „Wie war’s?“ „Bewerten
  kann, wer dabei war – trag dich unter „Wer isst mit?“ ein.“ (bei Aktivitäten „Wer ist dabei?“), ohne eigene Sterne

**Vorschau (entschieden 04.12., Koordination):** `scripts/preview-invites.mjs` trägt die Eingeladenen in „Wer isst
mit?“/„Wer ist dabei?“ der Beispiel-Einträge und -Serien von „Enrico & Nadja“ ein, wie die Beispiel-Mitglieder: ein
Trigger der Vorschau-Datenbank für alle, die danach beitreten, und sofort für alle, die schon Mitglied sind. Eine leere
Liste („alle“) bleibt leer, niemand steht doppelt, ein zweiter Lauf ersetzt den Trigger. Nur in der Vorschau
(`preview.yml`), keine Migration, nichts in Produktion.

**Nachweis (04.12.):** `visit-ratings.test.ts` (AC-017) und `rundgang-kalender-bewerten-0079.spec.ts` (AC-017) zuerst rot
(Abschnitt fehlte), dann grün auf phone und desktop; AC-016 war schon auf develop grün. `rundgang-besuche-0079.spec.ts`
grün, `pnpm check` grün. Vorschau: `preview-invites.test.mjs` zuerst rot (3), dann grün; das SQL lokal in einer
Transaktion mit `rollback` ausgeführt: ein später beitretendes Mitglied steht danach in allen 34 Beispiel-Einträgen mit
Essern (9 Aktivitäten, 16 Rezepte, 8 Restaurants, 1 Reste), ein zweiter Lauf ändert nichts.
