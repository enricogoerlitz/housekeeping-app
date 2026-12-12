---
status: umgesetzt
datum: 2026-12-10
---

# 0111 — Sport: Trainings eintragen, auch ohne Netz

**Quelle:** Enrico, 10.12.2026 (Phase 0 „einfaches Trainings-Log: Sportart, Dauer, Notiz, Datum,
Person“; Offline vollständig von Anfang an, Entscheidung 18 bestätigt; ein Training = ein Dokument,
letzter Stand gewinnt). Konzept `docs/product/sport/README.md`, Entwürfe `phone-heute.png`,
`desk-heute.png`. Entscheidung zum Offline-Weg: [ADR-0024](../../adr/0024-training-ohne-netz.md).
Baut auf Spec 0110; 0110 und 0111 gehen **zusammen in die nächste Veröffentlichung** (Enrico,
10.12.2026). **Kritischer Pfad:** ja: Migration, RLS, Sync und Offline-Warteschlange, Löschen.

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
- Eigene Sportarten anlegen, Sportarten umbenennen, löschen oder sortieren; Übungs- und Gerätekatalog.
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

**REQ-003 — Sportarten als feste Liste.** Zur Wahl stehen die 18 Sportarten aus dem Startkatalog
mit Name und Symbol, fest im Code (`packages/core`) mit stabilen Schlüsseln; das Training speichert den
Schlüssel. Eigene Sportarten gibt es in dieser Phase nicht. Ein Schlüssel, den diese App-Version nicht
kennt (von einer neueren Version), wird als „Sonstiges“ angezeigt und beim Ändern unverändert
zurückgeschickt. Offline: offline vollständig (die Liste ist Teil der App).

- AC-010: Angenommen ein beliebiger Haushalt · Wenn ich das Blatt öffne · Dann stehen
  „Krafttraining“, „Laufen“ und 16 weitere Sportarten zur Wahl Und es gibt kein „+ Neue Sportart“
- AC-011: Angenommen ein Training mit dem Schlüssel `padel`, den diese Version nicht kennt · Wenn ich
  es in der Liste ansehe und die Dauer ändere · Dann steht es mit Name und Symbol von „Sonstiges“ da
  Und gespeichert wird weiter `padel`
- AC-012: Angenommen der Server kennt `padel` nicht · Wenn ein Training mit `padel` ankommt · Dann
  lehnt er ab (pgTAP)
- AC-013: Angenommen offline · Wenn ich das Blatt öffne · Dann sind alle 18 Sportarten wählbar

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
schreibt das ganze Training neu. Jedes Mitglied darf jedes Training des Haushalts ändern (außer
Trainings ehemaliger Mitglieder, REQ-009). Je Training gewinnt der zuletzt **geänderte** Stand nach
der Uhr des Geräts, gekappt auf die Serverzeit (ADR-0024; entschieden von Enrico, 10.12.2026).
Offline: offline vollständig.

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

**REQ-008 — Mandant, Anmeldung, gültige Daten.** Trainings sieht und ändert nur, wer Mitglied des
Haushalts ist. Der Server nimmt nur gültige Trainings an. Offline: entfällt (Regel des
Servers).

- AC-030: Angenommen ein Training von Enricos Haushalt · Wenn ein Mitglied eines anderen Haushalts es
  liest, speichert oder löscht · Dann sieht es nichts Und nichts ändert sich (pgTAP)
- AC-031: Angenommen abgemeldet (`anon`) · Wenn `workouts`, `save_workout` oder `delete_workout`
  aufgerufen werden · Dann ist das verweigert (pgTAP)
- AC-032: Angenommen die Kennung eines Trainings aus einem anderen Haushalt · Wenn ich ein Training
  mit dieser Kennung für meinen Haushalt speichere · Dann ändert sich das fremde Training nicht Und der
  Eintrag gilt als abgelehnt (pgTAP)
- AC-033: Angenommen ein neues oder geändertes Training · Wenn die Person kein Mitglied des Haushalts
  ist oder der Sportart-Schlüssel nicht in der Liste steht · Dann lehnt der Server ab (pgTAP)
- AC-034: Angenommen ein Training mit Dauer 0, Name über 80 Zeichen, Notiz über 2 000 Zeichen,
  `exercises` kein Array oder mit 51 Übungen, oder über 64 KB · Wenn es gespeichert wird · Dann lehnt
  der Server ab (pgTAP) Und das Zod-Schema in `packages/core` ebenso (Unit)
- AC-035: Angenommen ein gespeichertes `edited_at` eine Stunde in der Zukunft · Wenn es ankommt · Dann
  speichert der Server `now()` Und eine spätere echte Änderung gewinnt danach (pgTAP)
- AC-036: Angenommen ein Training wird gespeichert, geändert und gelöscht · Wenn ein zweites Gerät
  abgleicht · Dann bekommt es jeden Stand und die Löschung über den Delta-Sync (Trigger für
  `updated_at` und Grabstein, pgTAP und Vertragstest)

### Ehemalige Mitglieder

**REQ-009 — Trainings bleiben, wenn jemand den Haushalt verlässt.** Verlässt jemand den Haushalt
(oder wird entfernt), bleiben seine Trainings stehen, ohne Bezug zur Person, und zeigen „Ehemaliges
Mitglied“ statt des Namens. Jedes aktuelle Mitglied darf ein solches Training löschen (mit
„Rückgängig“), aber nicht mehr ändern – wie Kommentare ehemaliger Mitglieder (Spec 0109). Offline:
offline vollständig (Löschen); die Person-Leerung macht der Server.

- AC-037: Angenommen Nadja hat „Laufen · 45 min“ eingetragen · Wenn sie den Haushalt verlässt · Dann
  steht das Training bei Enrico nach dem Abgleich mit „Ehemaliges Mitglied · Sa 05.12. · 45 min“
- AC-038: Angenommen ein Training eines ehemaligen Mitglieds · Wenn Enrico es antippt · Dann öffnet es
  nur zum Lesen Und im „⋯“ gibt es nur „Löschen“
- AC-039: Angenommen ein Training eines ehemaligen Mitglieds · Wenn Enrico es offline löscht · Dann
  verschwindet es sofort Und nach dem Senden auf allen Geräten
- AC-040: Angenommen Enricos Gerät hat offline eine Änderung an Nadjas Training · Wenn Nadja inzwischen
  ausgetreten ist und das Gerät sendet · Dann lehnt der Server ab Und das Training zeigt „Nicht
  gespeichert“ mit „Verwerfen“ (pgTAP + Unit)
- AC-041: Angenommen ein Training eines ehemaligen Mitglieds · Wenn ein Mitglied es über
  `save_workout` ändern oder einer Person zuordnen will · Dann lehnt der Server ab (pgTAP)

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
5. **Mitglied verlässt den Haushalt** (Enrico, 10.12.2026): Die Trainings bleiben. Der Fremdschlüssel
   `(household_id, member_id)` auf die Mitgliedschaft leert beim Austritt nur `member_id`
   (`on delete set null (member_id)`); das ändert die Zeile, also kommt sie mit neuem `updated_at` über
   den Delta-Sync auf alle Geräte. `member_id` ist danach leer, und die Oberfläche zeigt „Ehemaliges
   Mitglied“. Ein Training ohne Person ist nur noch löschbar, von jedem Mitglied – wie Kommentare
   ehemaliger Mitglieder (Spec 0109). Neue Trainings brauchen immer ein aktuelles Mitglied. Folge: Die
   Trainingsdaten (Gesundheitsnähe) bleiben im Haushalt, siehe „Risiken“.
6. **Sportarten als feste Liste im Code** (Enrico, 10.12.2026), keine Tabelle in dieser Phase.
   `SPORT_TYPES` in `packages/core` mit 18 stabilen Schlüsseln (`strength`, `cardio`, `functional`,
   `mat`, `mobility`, `running`, `cycling`, `swimming`, `hiking`, `walking`, `bouldering`, `climbing`,
   `tennis`, `table_tennis`, `badminton`, `yoga`, `class`, `other`), je mit deutschem Namen und Symbol
   aus `startkatalog.md`. Die Spalte `workouts.sport_key` prüft der Server gegen dieselbe Liste
   (Check in der Migration, ein Test hält beide gleich). **Ein Schlüssel wird nie umbenannt oder neu
   vergeben.** Eine neue Sportart ist eine Migration (Check erweitern) plus App-Version; ältere Apps
   zeigen sie als „Sonstiges“ und schicken den Schlüssel unverändert zurück.
   **Späterer Umzug in eine Tabelle (Katalog-Phase):** Risiko sind Einträge, die dann noch offline in
   Warteschlangen warten und einen Schlüssel statt einer ID tragen. Weil die Schlüssel stabil sind,
   bleibt der Umzug klein: Die Tabelle bekommt je Haushalt die 18 Zeilen mit genau diesen Schlüsseln,
   `workouts` behält `sport_key` als Verweis `(household_id, sport_key)` (oder bekommt eine ID, die der
   Server beim Speichern aus dem Schlüssel ableitet). Ein alter Eintrag mit Schlüssel bleibt so
   gültig; es gibt kein Umschreiben auf dem Gerät.
7. **Datum** ist das Kalenderdatum des Geräts (`date`), keine Uhrzeit. Der Server erlaubt höchstens
   „morgen“ nach seiner Uhr, damit Zeitzonen nicht stören; die App lässt nur bis heute wählen.
8. **Dauer** wird in Sekunden gespeichert (`duration_s`, 60 bis 86 400), damit spätere Timer genau
   sind; eingegeben wird in Minuten.
9. **Begriffe:** Die Seite heißt „Trainings“, nicht „Verlauf“ (belegt: Haushaltsplan); die Notiz am
   Training ist dieselbe [Notiz](../../../.agents/glossary.md#notiz) wie an Rezept oder Reise.

Beim Bauen entschieden (11.12.2026, Enrico schlief; Empfehlungen des Agenten, im Vorschau-Test prüfen):

10. **Tag wie überall in der App:** „Fr 4.12.“ (`choreDayLabel`) statt „Fr 04.12.“ in den Kriterien.
11. **Hauptknopf nach DESIGN.md „Wörter“:** „Eintragen“ für ein neues Training, „Speichern“ beim
    Ändern; Titel „Training eintragen“ bzw. „Training bearbeiten“.
12. **Löschen als letzter Knopf im Fenster** („Training löschen“) statt „⋯“ (DESIGN.md: Löschen im
    Fenster eines Eintrags ist dessen letzter Knopf). Ein Training eines ehemaligen Mitglieds öffnet
    schreibgeschützt mit „Ehemaliges Mitglied – das Training lässt sich nur noch löschen“ und nur
    diesem Knopf (AC-038 sinngemäß).
13. **„Training eintragen“ am Desktop** oben rechts auf „Heute“ und auf „Trainings“, nicht zusätzlich
    in der Seitenleiste (ein Knopf je Bildschirm). Ohne Trainings bietet der leere Zustand denselben
    Knopf. Am Handy öffnet ⊕ in der Tab-Leiste das Blatt (`NavItem.action`, Seitenleisten lassen
    es aus).
14. **„Trainings“ ist ein eigener Bereich** (`trainings`, Start `/sport/trainings`), damit sein Tab
    markiert ist; `/sport/einstellungen` bleibt im Bereich `sport`.
15. **Abgelehntes Löschen bleibt sichtbar** als „Nicht gespeichert“; „Verwerfen“ nimmt das Löschen
    zurück. Ein abgelehnter Stand (z. B. AC-040) zeigt bis „Verwerfen“ die lokal gewählte Person.
16. **„Rückgängig“ einer nie gesendeten Löschung ist ein normales Speichern** (ohne `restore`): Das
    Gerät hat auf dem Server nichts gelöscht, ein Grabstein dort stammt von jemand anderem, und
    dessen Löschen gewinnt (Security-Check). Nur wenn das Löschen schon unterwegs war, bleibt es beim
    Wiederherstellen.
17. **Offline-Hinweis in Sport:** „Offline – Trainings eintragen geht, sie werden später gesendet“.

## Daten

- **Sportarten:** keine Tabelle; feste Liste `SPORT_TYPES` in `packages/core` (Entscheidung 6).
- **Neu `workouts`** (Trainingseinheit): `id` (vom Gerät), `household_id`, `member_id` (leer nach
  Austritt, Entscheidung 5), `sport_key` (Check gegen die Liste), `name` (null oder 1–80 Zeichen), `date`, `duration_s`, `note` (null oder bis
  2 000), `exercises jsonb not null default '[]'` (Array, höchstens 50, Zeile höchstens 64 KB),
  `edited_at` (vom Gerät, gekappt), `created_at`, `updated_at` (Trigger). Index
  `(household_id, date desc)`. Nicht in der Allowlist von `apply_changes`; geschrieben nur über
  `save_workout(p_household_id, p_workout, p_restore)` und `delete_workout(p_household_id, p_id,
p_edited_at)` (`security invoker`).
- RLS mit getrennten Policies für select/insert/update/delete, Grants nur für
  `authenticated` und nur was gebraucht wird, Lösch-Trigger in `deleted_records`, Realtime-Signal,
  `sync_pull`. Cache-Version + 1.
- **Personenbezogen:** Trainings einer Person (Dauer, Sportart, Notiz) sind für den Haushalt
  sichtbar (Enrico, 09.12.). Verlässt jemand den Haushalt, bleiben sie ohne Personenbezug
  (Entscheidung 5); was in Name und Notiz steht, bleibt wie geschrieben.
- **Auf dem Gerät:** Einträge `saveWorkout`/`deleteWorkout` in der Offline-Warteschlange (Schlüssel
  `queue`), abgelehnte mit Markierung.

## Risiken

| Risiko                                                                                                     | Gegenmaßnahme                                                                                               | Test                                                              |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Mitglied eines fremden Haushalts liest oder ändert Trainings                                               | RLS je Operation; RPCs `security invoker` prüfen Mitgliedschaft                                             | pgTAP (AC-030)                                                    |
| Abgemeldet erreicht Tabellen oder RPCs                                                                     | keine Grants für `anon`                                                                                     | pgTAP (AC-031)                                                    |
| Geräte-ID trifft fremdes Training und überschreibt es                                                      | Upsert nur bei passendem Haushalt, sonst abgelehnt                                                          | pgTAP (AC-032)                                                    |
| Person aus anderem Haushalt, unbekannter Sportart-Schlüssel                                                | Fremdschlüssel `(household_id, member_id)`; Check auf die Liste                                             | pgTAP (AC-012, AC-033)                                            |
| Trainingsdaten (gesundheitsnah) bleiben nach dem Austritt im Haushalt                                      | bewusst entschieden (Enrico, 10.12.); ohne Personenbezug, jedes Mitglied kann sie löschen                   | pgTAP + Unit (AC-037 bis AC-039)                                  |
| Austritt bricht Sync oder lässt Person sichtbar                                                            | Leeren per Fremdschlüssel ändert `updated_at`; Anzeige „Ehemaliges Mitglied“                                | pgTAP + Unit (AC-037)                                             |
| Veralteter Eintrag ändert Training eines ehemaligen Mitglieds                                              | `save_workout` lehnt ab, wenn die gespeicherte Person leer ist oder die gesendete kein Mitglied             | pgTAP (AC-040, AC-041)                                            |
| Liste im Code und Check in der Datenbank laufen auseinander                                                | Test vergleicht beide; Schlüssel nie umbenennen                                                             | Unit + pgTAP (AC-011, AC-012)                                     |
| Ungültiges oder riesiges Dokument                                                                          | Zod im Gerät; Prüfungen und Größengrenze in der Datenbank                                                   | Unit + pgTAP (AC-034)                                             |
| Veralteter Offline-Stand überschreibt neueren                                                              | Vergleich `edited_at`, gekappt auf `now()`                                                                  | pgTAP + Unit (AC-018, AC-019, AC-035)                             |
| Gelöschtes Training kommt durch alten Eintrag zurück                                                       | Grabstein sperrt, nur `restore` legt wieder an                                                              | pgTAP (AC-022), Unit (AC-021, AC-023)                             |
| Abgelehntes Training geht still verloren                                                                   | bleibt als „Nicht gespeichert“ mit „Verwerfen“                                                              | Unit `core` (AC-026)                                              |
| Umbenennung bricht Einkaufen oder Packen                                                                   | eigener PR ohne Verhaltensänderung, Schlüssel `queue` bleibt                                                | alle bisherigen Tests grün; gespeicherte Einträge lesbar (AC-029) |
| Ungesendetes geht beim Abmelden verloren                                                                   | Warnung mit Anzahl                                                                                          | Unit (AC-027)                                                     |
| Sync verpasst Änderungen oder Löschungen                                                                   | `updated_at`-Trigger, Lösch-Trigger, `sync_pull`, Vertragstest                                              | pgTAP + `contract.integration.test.ts` (AC-036)                   |
| „Rückgängig“ einer ungesendeten Löschung holt fremdes Löschen zurück (Security-Check, behoben)             | ohne `restore`, außer das Löschen war schon unterwegs (Entscheidung 16)                                     | Unit `offline-queue.test.ts`, `commands-workouts.backend.test.ts` |
| Direktes Schreiben über PostgREST in einen fremden Haushalt (Security-Check)                               | RLS je Operation; Grants nur `authenticated`                                                                | pgTAP: Einfügen, Ändern, Löschen als Ben (AC-030)                 |
| Tief verschachteltes `exercises` (bis 64 KB) belastet Abgleich der Geräte (Security-Check, niedrig, offen) | nur Mitglieder desselben Haushalts; Mapping fällt auf `[]` zurück; Tiefenprüfung kommt mit der Übungs-Phase | —                                                                 |
| Mitglied umgeht `edited_at`-Regel oder belebt einen Grabstein direkt (Security-Check, Hinweis)             | im Haushalt vertraut (ADR-0011); Haushaltsgrenze, Person und Grenzen hält auch der Direktweg                | pgTAP                                                             |
| Ältere App überschreibt Übungen, die sie nicht lesen kann (Security-Check, Hinweis)                        | in dieser Phase gibt es keine Übungen; mit der Übungs-Phase rohe `exercises` zurücksenden                   | —                                                                 |

## Umsetzung

- [x] 0. Voraussetzung: Spec 0110; ADR-0024 von Enrico angenommen
- [x] 1. PR ohne Verhaltensänderung: Laden-Warteschlange → Offline-Warteschlange
      (`offline-queue.ts`, `OfflineQueueEntry`, Engine), Schlüssel `queue` bleibt; alle Tests grün
      (AC-029)
- [x] 2. Migration (Skill `db-change`): `workouts` mit Check auf die Sportart-Schlüssel, Fremdschlüssel
      zur Mitgliedschaft mit `on delete set null (member_id)`, RLS, Grants, Trigger, `sync_pull`;
      pgTAP rot zuerst (AC-012, AC-030 bis AC-037, AC-040, AC-041)
- [x] 3. RPCs `save_workout`/`delete_workout` mit der Regeltabelle aus ADR-0024; pgTAP je Zeile
      (AC-018 bis AC-022, AC-032, AC-035)
- [x] 4. `packages/core`: `SPORT_TYPES` mit Test gegen den Check der Migration, `WorkoutSchema`, Eintragsarten, Zusammenfassen, Überlagerung, „abgelehnt“,
      `unsentChangeCount`; Unit-Tests rot zuerst (AC-021, AC-023, AC-026, AC-027, AC-034)
- [x] 5. `packages/api`: Senden, Antworten `saved`/`stale`/`deleted`, Hooks; Cache-Version (AC-024,
      AC-025, AC-028)
- [x] 6. Blatt „Training eintragen“ mit Sportart, Name, Datum, Dauer, Person, Notiz (AC-001 bis
      AC-007, AC-010, AC-011, AC-013)
- [x] 7. Tab-Leiste mit Mittelknopf ⊕ (kleine Erweiterung von `TabBar` in `packages/ui`), Seitenleiste,
      Schnellstart-Chips (AC-008, AC-009)
- [x] 8. „Zuletzt“ auf „Heute“, Seite „Trainings“, Ändern, Löschen mit „Rückgängig“, ehemalige
      Mitglieder (AC-014 bis AC-017, AC-020, AC-037 bis AC-039)
- [x] 9. `docs/architecture/sync.md` Nachtrag, `AGENTS.md` Regel 4, `.claude/rules/31-sync.md`,
      Glossar „Offline-Warteschlange“; ADR-0024 auf `angenommen`
- [x] 10. `/security-check` und `spec-auditor`; Funde beheben oder unter „Risiken“
- [x] 11. Selbsttest: Desktop (Playwright) und iPhone-Simulator, hell und dunkel; zwei Browser, einer
      offline (AC-018, AC-022, AC-024)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` und `pnpm exec supabase test db`
      grün

## Nachweis

- Datenbank (Aufgaben 2, 3): pgTAP `workouts.test.sql` erst rot („function does not exist“, 91/91;
  dann 25/104 an der Größenprüfung), dann grün; nach dem Security-Check drei Fälle für direktes
  Schreiben als Mitglied eines fremden Haushalts dazu (grün ohne Rot: die Policies stimmten schon),
  jetzt 107 Tests. Ganze Suite `pnpm exec supabase test db`: 77 Dateien, 3391 Tests, PASS.
  Vertragstest `contract.integration.test.ts` (Trainings) gegen den lokalen Stack grün. Migration
  lokal mit `supabase migration up --local`, ohne Reset.
- Warteschlange und Senden (Aufgaben 4, 5): core `offline-queue.test.ts` (18 neue, rot: Funktionen
  fehlten, z. B. AC-023) und `workouts.test.ts`; api `commands-workouts.backend.test.ts` (24 von 26
  rot gegen einen Platzhalter, dann grün; jetzt 28), `transport-supabase.test.ts` (2 rot). Die
  Regeltabelle des Fake-Servers (`transport-fake.test.ts`, 6 Tests) lief nicht rot. Entscheidung 16:
  `offline-queue.test.ts` AC-021 rot („restore: true“), dann grün; der Fall „Nadja löscht
  dazwischen“ in `commands-workouts.backend.test.ts` danach geschrieben.
- Oberfläche (Aufgaben 6–8): core `workout-labels.test.ts` (rot: Modul fehlte), `url-params.test.ts`
  Bereich `trainings` (rot), ui `shell.test.tsx` Aktions-Eintrag der Tab-Leiste (rot), Seitenleiste
  ohne ihn (nach der Umsetzung). e2e `rundgang-sport-0111.spec.ts` 3/3 und `rundgang-sport-0110` 2/2
  (`E2E_SKIP_RESET=1`, Projekt `phone`, Daten „Sport …“ danach gelöscht): AC-001, AC-003, AC-004,
  AC-005, AC-008, AC-009, AC-013, AC-014, AC-016, AC-002, AC-017, AC-020, AC-023, AC-024 mit
  zweitem Gerät (Nadja). Erst nach der Umsetzung geschrieben, nicht rot gezeigt.
- Selbsttest Playwright gegen den Dev-Server: Handy hell/dunkel (Eintragen, offline eintragen,
  ändern, löschen, nie Gesendetes löschen, nach dem Netz sieht Nadja auf einem zweiten Gerät genau
  den letzten Stand; „Rückgängig“), Desktop hell/dunkel (Seitenleiste „Heute“/„Trainings“, Knopf
  oben rechts, Monatsüberschrift). Befunde behoben: doppelter Knopf „Training eintragen“ in der
  Seitenleiste, Link „Alle“ ohne Anforderung, Fenster wurde beim Schließen hart entfernt.
- iPhone-Simulator (iPhone 17, Safari, statischer Sport-Build): „Heute“ hell mit Tab-Leiste und ⊕,
  Blatt mit allen 18 Sportarten, eingetragen, „Zuletzt“ dunkel, „Training bearbeiten“ dunkel,
  gelöscht mit „Rückgängig“ im Hinweis. Flugmodus gibt es im Simulator nicht (er teilt das Netz des
  Macs, das Abschalten träfe die geteilte lokale Datenbank); offline ist mit Playwright
  (`setOffline`) und in den Backend-Tests belegt. Gerätetest im Flugmodus: in der Vorschau.
- `pnpm format:check && pnpm check && pnpm build:web` (beide Varianten) grün: Tasks 20/20, Abdeckung
  core 96,5 %, api 93,9 %, ui 96,2 %; `check-web-export: home …` und `sport …`.
- Security-Check (`security-auditor`): 0 kritisch/hoch/mittel, 3 niedrig (Entscheidung 16 behoben,
  pgTAP für direktes Schreiben ergänzt, Tiefe von `exercises` unter „Risiken“), 3 Hinweise unter
  „Risiken“. `spec-auditor`: Server, Sync und Warteschlange durch Tests gedeckt; die Bedienung im
  Blatt danach mit dem e2e-Rundgang belegt; Abweichungen siehe Entscheidungen 10–17.
