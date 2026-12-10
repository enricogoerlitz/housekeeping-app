---
status: entwurf
datum: 2026-12-10
---

# 0111 — Sport: Trainings eintragen, auch ohne Netz

**Quelle:** Enrico, 10.12.2026 (Phase 0 „einfaches Trainings-Log: Sportart, Dauer, Notiz, Datum,
Person“; Offline vollständig von Anfang an, Entscheidung 18 bestätigt; ein Training = ein Dokument,
letzter Stand gewinnt). Konzept `docs/product/sport/README.md`, Entwürfe `phone-heute.png`,
`desk-heute.png`. Entscheidung zum Offline-Weg: [ADR-0024](../../adr/0024-training-ohne-netz.md).
Baut auf Spec 0110. **Kritischer Pfad:** ja: Migration, RLS, Sync und Offline-Warteschlange,
Löschen.

## Ziel

Nach dem Training trage ich in ein paar Tipps ein, was ich gemacht habe: Sportart, Dauer, Datum, für
wen, eine Notiz. Das geht auch im Studio im Keller ohne Netz; die App schickt es nach, sobald wieder
Netz da ist, und dann sehen es alle im Haushalt. Gelöst, wenn Enrico im Flugmodus „Krafttraining ·
58 min“ einträgt, ändert und wieder löscht, und Nadja nach dem Abgleich genau den letzten Stand sieht.

## Nicht-Ziele

- Übungen und Sätze erfassen, Trainingsmodus, Mitschrift, Timer, Bestwerte (spätere Phasen). Das
  Dokument hat das Feld `exercises` schon, es bleibt in dieser Spec leer.
- Planen, Kalender-Bezug, „gemeinsam trainieren“, ein Training für zwei Personen auf einmal.
- Personen-Filter „Alle · Nur ich · Nadja“, Duell, Auswertung.
- Sportarten umbenennen, löschen oder sortieren; Übungs- und Gerätekatalog.
- Zusammenführen gleichzeitiger Änderungen zweier Geräte am selben Training (der jüngere Stand
  gewinnt ganz, ADR-0024).

## Anforderungen

### Eintragen

**REQ-001 — Training eintragen.** Ein Blatt „Training eintragen“ mit Sportart (Pflicht, Chips,
zuletzt benutzte zuerst), Name (optional, höchstens 80 Zeichen, z. B. „Oberkörper“), Datum (Standard
heute, nicht in der Zukunft), Dauer in Minuten (Pflicht, 1 bis 1 440, Schnellwahl 30 · 45 · 60 · 90),
Person (Standard ich, Chips aller Mitglieder, ausgeblendet bei nur einem Mitglied) und Notiz
(optional, mehrzeilig, höchstens 2 000 Zeichen). „Speichern“ oben rechts. Offline: offline
vollständig.

- AC-001: Angenommen Enrico ist in Sport, online · Wenn er „Krafttraining“, Name „Oberkörper“, 58
  Minuten, heute, Notiz „Schulter ok“ speichert · Dann steht „Oberkörper“ mit „Enrico · Mi 09.12. ·
  58 min“ oben unter „Zuletzt“ Und Nadja sieht es nach dem Abgleich auf ihrem Gerät
- AC-002: Angenommen Enrico ist offline · Wenn er „Laufen“, 45 Minuten speichert · Dann steht
  „Laufen“ sofort unter „Zuletzt“ mit „Wird gesendet“ Und es gibt keinen Offline-Hinweis gegen das
  Speichern
- AC-003: Angenommen das Blatt ist offen · Wenn keine Sportart gewählt oder die Dauer leer oder 0
  ist · Dann ist „Speichern“ deaktiviert
- AC-004: Angenommen heute ist der 09.12.2026 · Wenn ich das Datum wähle · Dann ist der 10.12.2026
  nicht wählbar Und der 01.12.2026 schon
- AC-005: Angenommen Enrico ist in Sport · Wenn er bei Person „Nadja“ wählt und speichert · Dann
  steht das Training mit „Nadja · …“ in der Liste
- AC-006: Angenommen ein Haushalt mit nur Enrico · Wenn er das Blatt öffnet · Dann gibt es keine
  Auswahl „Person“ Und das Training gehört Enrico
- AC-007: Angenommen Enrico hat zuletzt „Tennis“ eingetragen · Wenn er das Blatt öffnet · Dann steht
  „Tennis“ als erste Sportart

**REQ-002 — Einstiege.** Am Handy: Tab-Leiste „Heute · ⊕ · Trainings“; der große Mittelknopf öffnet
das Blatt. Am Desktop: Seitenleiste „Heute“, „Trainings“ und oben rechts auf „Heute“ der Knopf
„Training eintragen“. Auf „Heute“ Schnellstart-Chips der drei zuletzt benutzten Sportarten (ohne
Verlauf: die ersten drei der Startwerte), die das Blatt mit dieser Sportart öffnen. Offline: offline
vollständig.

- AC-008: Angenommen Enrico ist am Handy auf „Heute“ · Wenn er auf den Mittelknopf tippt · Dann öffnet
  „Training eintragen“
- AC-009: Angenommen Enrico ist auf „Heute“ · Wenn er den Chip „Laufen“ tippt · Dann öffnet das Blatt
  mit „Laufen“ gewählt

**REQ-003 — Sportarten.** Jeder Haushalt hat die 18 Sportarten aus dem Startkatalog mit Symbol,
bestehende und neue Haushalte. Im Blatt legt „+ Neue Sportart“ eine weitere an (Name eindeutig je
Haushalt, Groß-/Kleinschreibung und Leerzeichen egal). Offline: offline lesend – Anlegen einer
Sportart braucht Netz, weil sie ein Katalog-Eintrag ist (ADR-0024 deckt nur Trainings ab).

- AC-010: Angenommen ein neu angelegter Haushalt · Wenn ich das Blatt öffne · Dann stehen
  „Krafttraining“, „Laufen“ und 16 weitere Sportarten zur Wahl
- AC-011: Angenommen online · Wenn ich „+ Neue Sportart“ „Padel“ anlege · Dann ist „Padel“ gewählt
  Und bei Nadja nach dem Abgleich wählbar
- AC-012: Angenommen „Tennis“ gibt es · Wenn ich „ tennis “ anlegen will · Dann wird „Tennis“ gewählt
  statt einer zweiten Sportart
- AC-013: Angenommen offline · Wenn ich das Blatt öffne · Dann ist „+ Neue Sportart“ deaktiviert mit
  „Offline – zum Bearbeiten brauchst du Netz“ Und alle anderen Felder gehen

### Anzeigen

**REQ-004 — „Zuletzt“ und „Trainings“.** „Heute“ zeigt unter „Zuletzt“ die fünf neuesten Trainings
des Haushalts; die Seite „Trainings“ (`/sport/trainings`) alle, neueste zuerst (Datum, dann
Änderung), mit Monatsüberschrift. Zeile: Symbol der Sportart, Name oder sonst Sportart, darunter
„Person · Wochentag Datum · Dauer“ und der Anfang der Notiz in „…“. Offline: offline vollständig
(aus dem lokalen Speicher).

- AC-014: Angenommen Trainings am 07.12. und 09.12. · Wenn ich „Trainings“ öffne · Dann steht das vom
  09.12. oben unter „Dezember 2026“
- AC-015: Angenommen „Tennis“ ohne Name, 90 Minuten, Notiz „Aufschlag üben“, Nadja, Fr 04.12. · Wenn
  ich die Zeile ansehe · Dann steht „Tennis“ und „Nadja · Fr 04.12. · 90 min · „Aufschlag üben““
- AC-016: Angenommen der Haushalt hat kein Training · Wenn ich „Heute“ oder „Trainings“ öffne · Dann
  steht „Noch keine Trainings“ mit „Training eintragen“

### Ändern und Löschen

**REQ-005 — Training ändern.** Ein Tipp auf die Zeile öffnet das Blatt mit den Werten, „Speichern“
schreibt das ganze Training neu. Jedes Mitglied darf jedes Training des Haushalts ändern. Je Training
gewinnt der zuletzt geänderte Stand (ADR-0024). Offline: offline vollständig.

- AC-017: Angenommen „Oberkörper · 58 min“ · Wenn Enrico offline die Dauer auf 62 ändert · Dann steht
  sofort „62 min“ mit „Wird gesendet“ Und nach dem Senden ohne den Hinweis
- AC-018 (Konflikt): Angenommen Enricos Handy ist offline und er ändert um 18:30 die Notiz · Wenn Nadja
  um 19:00 online die Dauer ändert und Enricos Handy um 20:00 sendet · Dann gilt auf allen Geräten
  Nadjas Stand
- AC-019 (Konflikt): Angenommen Nadja ändert um 18:30 online · Wenn Enrico um 19:00 offline ändert und
  um 20:00 sendet · Dann gilt auf allen Geräten Enricos Stand ganz

**REQ-006 — Training löschen.** Im Blatt „⋯“ → „Löschen“; der Hinweis „„Oberkörper“ gelöscht“ hat
„Rückgängig“. Löschen gewinnt gegen ältere Änderungen anderer Geräte. Offline: offline vollständig.

- AC-020: Angenommen „Oberkörper“ · Wenn Enrico es offline löscht · Dann verschwindet es sofort Und
  nach dem Senden auch bei Nadja
- AC-021: Angenommen Enrico hat „Oberkörper“ gelöscht · Wenn er im Hinweis „Rückgängig“ tippt · Dann
  steht es wieder da Und nach dem Abgleich auch bei Nadja, mit derselben Kennung
- AC-022 (Konflikt): Angenommen Nadjas Gerät hat offline eine Änderung an „Oberkörper“ · Wenn Enrico
  es inzwischen online gelöscht hat und Nadjas Gerät sendet · Dann bleibt es gelöscht Und Nadja sieht
  keinen Fehler
- AC-023: Angenommen Enrico trägt offline ein Training ein · Wenn er es vor dem Senden wieder löscht
  · Dann geht nichts an den Server

### Senden ohne Netz

**REQ-007 — Nachreichen und Fehlerwege.** Trainings gehen immer über die Offline-Warteschlange (online
sofort). Vorübergehende Fehler werden wiederholt; abgelehnte Trainings bleiben mit „Nicht gespeichert“
und „Verwerfen“ sichtbar; Abmelden warnt mit der Zahl ungesendeter Änderungen; unterhalb der
Mindestversion wartet das Senden. Offline: offline vollständig.

- AC-024: Angenommen zwei Trainings warten offline · Wenn das Netz zurückkommt · Dann werden beide
  gesendet Und „Wird gesendet“ verschwindet
- AC-025: Angenommen ein wartendes Training · Wenn die App neu geladen oder aktualisiert wird · Dann
  wartet es weiter Und wird später gesendet
- AC-026: Angenommen der Server lehnt ein Training dauerhaft ab · Wenn die Antwort kommt · Dann steht
  es mit „Nicht gespeichert“ da Und „Verwerfen“ entfernt es Und es wird nicht noch einmal gesendet,
  bis ich es ändere
- AC-027: Angenommen ein ungesendetes Training · Wenn ich „Abmelden“ wähle · Dann warnt die App mit
  „1 Änderung ist noch nicht gesendet. Beim Abmelden geht sie verloren.“ vor dem Abmelden
- AC-028: Angenommen die App liegt unter der Mindestversion · Wenn ich ein Training eintrage · Dann
  steht es mit „Wird gesendet“ da Und wird erst nach dem Update gesendet
- AC-029: Angenommen ein Laden-Eintrag und ein Training warten · Wenn das Netz zurückkommt · Dann
  kommen beide an Und Einkaufen und Packen verhalten sich wie vor dieser Spec (alle bisherigen Tests
  grün)

### Nur der eigene Haushalt

**REQ-008 — Mandant, Anmeldung, gültige Daten.** Trainings und Sportarten sieht und ändert nur, wer
Mitglied des Haushalts ist. Der Server nimmt nur gültige Trainings an. Offline: entfällt (Regel des
Servers).

- AC-030: Angenommen ein Training von Enricos Haushalt · Wenn ein Mitglied eines anderen Haushalts es
  liest, speichert oder löscht · Dann sieht es nichts Und nichts ändert sich (pgTAP)
- AC-031: Angenommen abgemeldet (`anon`) · Wenn `workouts`, `sport_types`, `save_workout` oder
  `delete_workout` aufgerufen werden · Dann ist das verweigert (pgTAP)
- AC-032: Angenommen die Kennung eines Trainings aus einem anderen Haushalt · Wenn ich ein Training
  mit dieser Kennung für meinen Haushalt speichere · Dann ändert sich das fremde Training nicht Und der
  Eintrag gilt als abgelehnt (pgTAP)
- AC-033: Angenommen ein Training · Wenn Person, Sportart oder Haushalt nicht zusammenpassen (Person
  kein Mitglied, Sportart eines anderen Haushalts) · Dann lehnt der Server ab (pgTAP)
- AC-034: Angenommen ein Training mit Dauer 0, Name über 80 Zeichen, Notiz über 2 000 Zeichen,
  `exercises` kein Array oder mit 51 Übungen, oder über 64 KB · Wenn es gespeichert wird · Dann lehnt
  der Server ab (pgTAP) Und das Zod-Schema in `packages/core` ebenso (Unit)
- AC-035: Angenommen ein gespeichertes `edited_at` eine Stunde in der Zukunft · Wenn es ankommt · Dann
  speichert der Server `now()` Und eine spätere echte Änderung gewinnt danach (pgTAP)
- AC-036: Angenommen ein Training wird gespeichert, geändert und gelöscht · Wenn ein zweites Gerät
  abgleicht · Dann bekommt es jeden Stand und die Löschung über den Delta-Sync (Trigger für
  `updated_at` und Grabstein, pgTAP und Vertragstest)

## Entscheidungen

1. **Ein Dokument je Training** (Enrico, 10.12.): eine Tabelle `workouts`; Übungen und Sätze als JSON
   in `exercises`, Schema in `packages/core` (`WorkoutSchema`: Übung `{id, name, sets}`, Satz
   `{id, reps?, weightKg?, durationS?, distanceM?}`, je höchstens 50). Das Feld kommt schon jetzt und
   bleibt leer, weil Warteschlangen-Eintrag und RPC das ganze Dokument tragen: Kommt es später dazu,
   müssten gespeicherte Einträge auf Geräten und die RPC das Format wechseln.
2. **Offline wie ADR-0024:** Geräte-ID, ganzes Dokument je Eintrag, Zusammenfassen je Training,
   zuletzt geändert gewinnt (`edited_at`, gekappt auf `now()`), Löschen gewinnt außer bei
   „Rückgängig“, abgelehnt bleibt sichtbar. Der Umbenennungs-PR (Laden- → Offline-Warteschlange) läuft
   vorher ohne Verhaltensänderung.
3. **Was die Entwürfe zusätzlich verlangen, klein gehalten:** optionaler **Name** („Oberkörper“,
   `desk-heute.png`) und **Symbol je Sportart** (Chips und Zeilen). Nicht übernommen: Ort („John
   Reed“), Übungszahl, Distanz, Bestwerte – sie kommen mit ihren Phasen.
4. **Mittelknopf ⊕ statt ▶:** Ohne Trainingsmodus öffnet er „Training eintragen“; mit dem
   Trainingsmodus wird er „Start“.
5. OFFEN: **Mitglied verlässt den Haushalt.** Annahme: seine Trainings gehen mit (wie Abwesenheiten
   und Besuchsbewertungen; Fremdschlüssel `(household_id, member_id)` `on delete cascade`, Grabsteine
   je Training).
6. OFFEN: **Sportarten als Tabelle jetzt.** Annahme: `sport_types` mit Startwerten wie
   `activity_kinds` (Alternative: feste Liste im Code, später mit Datenmigration in eine Tabelle).
   Sportart löschen gibt es in dieser Spec nicht; der Fremdschlüssel ist `on delete restrict`, die
   Katalog-Phase entscheidet neu.
7. **Datum** ist das Kalenderdatum des Geräts (`date`), keine Uhrzeit. Der Server erlaubt höchstens
   „morgen“ nach seiner Uhr, damit Zeitzonen nicht stören; die App lässt nur bis heute wählen.
8. **Dauer** wird in Sekunden gespeichert (`duration_s`, 60 bis 86 400), damit spätere Timer genau
   sind; eingegeben wird in Minuten.
9. **Begriffe:** Die Seite heißt „Trainings“, nicht „Verlauf“ (belegt: Haushaltsplan); die Notiz am
   Training ist dieselbe [Notiz](../../../.agents/glossary.md#notiz) wie an Rezept oder Reise.

## Daten

- **Neu `sport_types`** (Sportart): `id`, `household_id`, `name`, `name_key` (eindeutig je
  Haushalt), `icon` (feste Auswahl), `sort`, `created_at`, `updated_at`. Startwerte (18, aus
  `startkatalog.md`) für alle bestehenden Haushalte in der Migration und per Trigger für neue.
  Anlegen über `apply_changes` (Allowlist `insert`: `id`, `household_id`, `name`, `name_key`,
  `icon`), kein Ändern und Löschen.
- **Neu `workouts`** (Trainingseinheit): `id` (vom Gerät), `household_id`, `member_id`,
  `sport_type_id`, `name` (null oder 1–80 Zeichen), `date`, `duration_s`, `note` (null oder bis
  2 000), `exercises jsonb not null default '[]'` (Array, höchstens 50, Zeile höchstens 64 KB),
  `edited_at` (vom Gerät, gekappt), `created_at`, `updated_at` (Trigger). Index
  `(household_id, date desc)`. Nicht in der Allowlist von `apply_changes`; geschrieben nur über
  `save_workout(p_household_id, p_workout, p_restore)` und `delete_workout(p_household_id, p_id,
p_edited_at)` (`security invoker`).
- Beide Tabellen: RLS mit getrennten Policies für select/insert/update/delete, Grants nur für
  `authenticated` und nur was gebraucht wird, Lösch-Trigger in `deleted_records`, Realtime-Signal,
  `sync_pull`. Cache-Version + 1.
- **Personenbezogen:** Trainings einer Person (Dauer, Sportart, Notiz) sind für den Haushalt
  sichtbar (Enrico, 09.12.). Verlässt jemand den Haushalt: siehe Entscheidung 5.
- **Auf dem Gerät:** Einträge `saveWorkout`/`deleteWorkout` in der Offline-Warteschlange (Schlüssel
  `queue`), abgelehnte mit Markierung.

## Risiken

| Risiko                                                       | Gegenmaßnahme                                                   | Test                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------- | ----------------------------------------------------------------- |
| Mitglied eines fremden Haushalts liest oder ändert Trainings | RLS je Operation; RPCs `security invoker` prüfen Mitgliedschaft | pgTAP (AC-030)                                                    |
| Abgemeldet erreicht Tabellen oder RPCs                       | keine Grants für `anon`                                         | pgTAP (AC-031)                                                    |
| Geräte-ID trifft fremdes Training und überschreibt es        | Upsert nur bei passendem Haushalt, sonst abgelehnt              | pgTAP (AC-032)                                                    |
| Person oder Sportart aus anderem Haushalt                    | zusammengesetzte Fremdschlüssel `(household_id, …)`             | pgTAP (AC-033)                                                    |
| Ungültiges oder riesiges Dokument                            | Zod im Gerät; Prüfungen und Größengrenze in der Datenbank       | Unit + pgTAP (AC-034)                                             |
| Veralteter Offline-Stand überschreibt neueren                | Vergleich `edited_at`, gekappt auf `now()`                      | pgTAP + Unit (AC-018, AC-019, AC-035)                             |
| Gelöschtes Training kommt durch alten Eintrag zurück         | Grabstein sperrt, nur `restore` legt wieder an                  | pgTAP (AC-022), Unit (AC-021, AC-023)                             |
| Abgelehntes Training geht still verloren                     | bleibt als „Nicht gespeichert“ mit „Verwerfen“                  | Unit `core` (AC-026)                                              |
| Umbenennung bricht Einkaufen oder Packen                     | eigener PR ohne Verhaltensänderung, Schlüssel `queue` bleibt    | alle bisherigen Tests grün; gespeicherte Einträge lesbar (AC-029) |
| Ungesendetes geht beim Abmelden verloren                     | Warnung mit Anzahl                                              | Unit (AC-027)                                                     |
| Sync verpasst Änderungen oder Löschungen                     | `updated_at`-Trigger, Lösch-Trigger, `sync_pull`, Vertragstest  | pgTAP + `contract.integration.test.ts` (AC-036)                   |

## Umsetzung

- [ ] 0. Voraussetzung: Spec 0110; ADR-0024 von Enrico angenommen
- [ ] 1. PR ohne Verhaltensänderung: Laden-Warteschlange → Offline-Warteschlange
      (`offline-queue.ts`, `OfflineQueueEntry`, Engine), Schlüssel `queue` bleibt; alle Tests grün
      (AC-029)
- [ ] 2. Migration (Skill `db-change`): `sport_types` mit Startwerten und Trigger, `workouts`, RLS,
      Grants, Trigger, `sync_pull`, Allowlist; pgTAP rot zuerst (AC-010 bis AC-012, AC-030 bis
      AC-036)
- [ ] 3. RPCs `save_workout`/`delete_workout` mit der Regeltabelle aus ADR-0024; pgTAP je Zeile
      (AC-018 bis AC-022, AC-032, AC-035)
- [ ] 4. `packages/core`: `WorkoutSchema`, Eintragsarten, Zusammenfassen, Überlagerung, „abgelehnt“,
      `unsentChangeCount`; Unit-Tests rot zuerst (AC-021, AC-023, AC-026, AC-027, AC-034)
- [ ] 5. `packages/api`: Senden, Antworten `saved`/`stale`/`deleted`, Hooks; Cache-Version (AC-024,
      AC-025, AC-028)
- [ ] 6. Blatt „Training eintragen“ mit Sportart, Name, Datum, Dauer, Person, Notiz, „+ Neue
      Sportart“ (AC-001 bis AC-007, AC-011 bis AC-013)
- [ ] 7. Tab-Leiste mit Mittelknopf ⊕ (kleine Erweiterung von `TabBar` in `packages/ui`), Seitenleiste,
      Schnellstart-Chips (AC-008, AC-009)
- [ ] 8. „Zuletzt“ auf „Heute“, Seite „Trainings“, Ändern, Löschen mit „Rückgängig“ (AC-014 bis
      AC-017, AC-020)
- [ ] 9. `docs/architecture/sync.md` Nachtrag, `AGENTS.md` Regel 4, `.claude/rules/31-sync.md`,
      Glossar „Offline-Warteschlange“; ADR-0024 auf `angenommen`
- [ ] 10. `/security-check` und `spec-auditor`; Funde beheben oder unter „Risiken“
- [ ] 11. Selbsttest: Desktop (Playwright) und iPhone-Simulator, hell und dunkel; zwei Browser, einer
      offline (AC-018, AC-022, AC-024)
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` und `pnpm exec supabase test db`
      grün
