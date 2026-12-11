---
status: umgesetzt
datum: 2026-12-11
---

# 0142 — Sport: Vorlagen und „Wie letztes Mal“

> **Teilweise ersetzt durch Spec 0148** (Trainingsbuch, 11.12.2026): Vorlagen und „Wie letztes Mal“
> übernehmen Werte statt Soll (REQ-001, REQ-005, REQ-007): ein Satz der Vorlage ist ein offener Satz
> mit Werten. „Jetzt starten“ legt das Training für heute an und öffnet seine Seite, es läuft
> nichts.

**Quelle:** Sport-Phase 6, Teil 2 (`tmp/sport-plan/PLAN.md`, Abschnitt 3 „Phase 6“, dort noch
`0116-vorlagen-wie-letztes-mal`); Konzept `docs/product/sport/README.md`, Abschnitte 4 („Vorlage“), 5
(`workout_templates`), 6 („Training anlegen“: der Name kommt aus der Vorlage), 8 („Woher ein Plan
kommt“: Vorlage und „Wie letztes Mal“) und 10 („Trainings“: Pläne mit geplanten Trainings und
Vorlagen); Entwurf `phone-plaene.png`. Enrico, 11.12.2026: Phasen 0–8 freigegeben, unklare Punkte
entscheidet der Agent mit Empfehlung (unten). Baut auf 0111, 0130, 0132, 0136, 0139 und vor allem
[0140](../0140-sport-soll-ist/spec.md) (Planen-Blatt, Soll-Sätze, Fortschreibung). Gesammelt auf
`feat/sport` (Skill `sammelzweig`). **Kritischer Pfad:** ja: Migration, neue Tabelle mit RLS, Sync,
Löschen.

## Ziel

Enrico trainiert montags immer „Oberkörper A“. Nach einem guten Training tippt er „Als Vorlage
speichern“; ab dann steht „Oberkörper A“ unter „Trainings“ → „Pläne“. Am nächsten Montag wählt er im
Start-Blatt „Krafttraining“ und „Oberkörper A“ und tippt „Starten“: alle Übungen stehen mit ihren
Soll-Sätzen da. Wenn er keine Vorlage will, tippt er „Wie letztes Mal“: das letzte Krafttraining
steht als Plan da, mit der Fortschreibung (Bankdrücken +2,5 kg). Nadja sieht „Oberkörper A“ auch und
kann sie für sich einplanen. Gelöst, wenn beides ohne Abtippen geht und eine Vorlage sich wie ein
geplantes Training bearbeiten lässt.

## Nicht-Ziele

- „Für mich übernehmen“, „auch für Nadja“ und „Gemeinsam trainieren“ (Spec 0143, parallel).
- Eine Vorlage von Hand ohne Training anlegen („Neue Vorlage“): Vorlagen entstehen per „Als Vorlage
  speichern“ (Konzept Abschnitt 8); ein geplantes Training ist der Weg, eine von Grund auf zu bauen.
- Vorlagen ohne Netz anlegen, ändern oder löschen (Regel 4; im Studio braucht man sie nur zum Lesen
  und Starten, das geht offline).
- Vorlagen für Strecken-, Routen- oder einfache Sportarten (Soll für Strecke und Route kommt mit den
  mehrwöchigen Plänen); mehrwöchige Pläne („10 km in 8 Wochen“) und Zirkel in Vorlagen.
- Eine Verbindung „aus Vorlage X“ am Training (`template_id`): siehe Entscheidung 6.

## Anforderungen

### Vorlagen

**REQ-001 — Als Vorlage speichern.** Auf der Seite eines fertigen oder geplanten Trainings mit
Übungen steht „Als Vorlage speichern“. Ein Blatt fragt den Namen (vorbelegt mit dem Namen des
Trainings, sonst der Sportart); „Speichern“ legt eine Vorlage mit Sportart und Übungen an: abgehakte
Sätze werden mit ihrem Ist zum Soll, offene Sätze mit Soll behalten ihr Soll, andere Sätze fallen
weg. Offline: nur online (Knopf aus mit „Offline – zum Bearbeiten brauchst du Netz“).

- AC-001: Angenommen Enricos fertiges „Oberkörper“ mit Bankdrücken 8 × 75, 8 × 75, 6 × 77,5 (alle
  abgehakt) und Latzug mit einem offenen Satz ohne Soll · Wenn er „Als Vorlage speichern“ tippt und
  „Oberkörper A“ speichert · Dann gibt es die Vorlage „Oberkörper A“ (Krafttraining) mit Bankdrücken
  Soll 8 × 75, 8 × 75, 6 × 77,5 Und ohne Latzug (Unit `templateFromWorkout`)
- AC-002: Angenommen ein geplantes Training „Beine“ mit Kniebeuge 3 × Soll 5 × 100 und Wadenheben ohne
  Satz · Wenn ich es als Vorlage speichere · Dann trägt die Vorlage Kniebeuge 3 × Soll 5 × 100 Und
  Wadenheben ohne Satz (Unit)
- AC-003: Angenommen ein laufendes Training oder eins ohne Übungen · Wenn ich seine Seite öffne ·
  Dann gibt es kein „Als Vorlage speichern“ (Unit `canSaveAsTemplate`)
- AC-004: Angenommen ein leerer Name, nur Leerzeichen oder 81 Zeichen · Wenn ich speichere · Dann
  sagt das Feld „1 bis 80 Zeichen“ (Unit) Und die Datenbank lehnt den Namen ab (pgTAP)
- AC-005: Angenommen ich bin offline · Wenn ich „Als Vorlage speichern“ ansehe · Dann ist „Speichern“
  aus mit „Offline – zum Bearbeiten brauchst du Netz“ (e2e-Muster der Ziele, Unit der Sperre)

**REQ-002 — Vorlagen unter „Pläne“.** _Ersetzt durch Spec 0150, REQ-011: „Geplant“ einmal, Abschnitt „Vorlagen“ immer sichtbar mit „Vorlage anlegen“._ „Trainings“ zeigt einen Abschnitt „Pläne“ mit „Geplant“ (die
geplanten Trainings von 0140) und „Vorlagen“: je Vorlage Symbol der Sportart, Name, „6 Übungen ·
zuletzt Mo 7.12.“ und „Jetzt starten“ (▶). Zuletzt benutzte zuerst, nie benutzte danach nach Name.
Vorlagen gehören dem Haushalt und stehen bei jedem Personen-Filter. Offline: offline lesend (aus dem
Cache).

- AC-006: Angenommen die Vorlagen „Oberkörper A“ (zuletzt trainiert Mo 7.12.), „Beine“ (zuletzt Mi
  9.12.) und „Rücken“ (nie) · Wenn ich „Trainings“ öffne · Dann stehen unter „Vorlagen“ „Beine“,
  „Oberkörper A“, „Rücken“ in dieser Reihenfolge Und „Oberkörper A“ sagt „6 Übungen · zuletzt Mo
  7.12.“ (Unit `sortTemplates`, `templateSubtitle`)
- AC-007: Angenommen der Filter „Nur ich“ und eine Vorlage, die Nadja gespeichert hat · Wenn ich
  „Trainings“ öffne · Dann steht sie unter „Vorlagen“
- AC-008: Angenommen keine geplanten Trainings und keine Vorlagen · Dann gibt es keinen Abschnitt
  „Pläne“

**REQ-003 — Seite der Vorlage.** Ein Tipp öffnet die Seite der Vorlage: Name, Sportart, „von
Nadja“, die Übungen mit ihren Soll-Sätzen im Planen-Editor von 0140 (Übung hinzufügen und entfernen,
`+`, Satz bearbeiten). „Umbenennen“ (Stift) ändert den Namen, „Vorlage löschen“ löscht sie mit
„Rückgängig“. Jedes Mitglied darf jede Vorlage ändern und löschen. Offline: nur online (Editor
gesperrt mit dem Offline-Hinweis; Lesen geht).

- AC-009: Angenommen die Vorlage „Oberkörper A“ · Wenn ich „Latzug“ hinzufüge und im Satz „12“ und
  „50“ eintrage · Dann steht dort „12 × 50 · Soll“ Und nach dem Sync sieht Nadja den Satz
- AC-010: Angenommen die Vorlage „Oberkörper A“ · Wenn ich sie in „Oberkörper B“ umbenenne · Dann
  heißt sie überall „Oberkörper B“
- AC-011: Angenommen die Vorlage „Rücken“ · Wenn ich „Vorlage löschen“ tippe · Dann ist sie weg Und
  „Rückgängig“ holt sie mit ihren Übungen zurück Und Trainings, die aus ihr entstanden, bleiben
  unverändert (ergänzt durch 0152, AC-025: vorher fragt ein Dialog)
- AC-012: Angenommen ich bin offline · Wenn ich die Seite der Vorlage öffne · Dann sehe ich ihre
  Übungen Und „Übung hinzufügen“, Umbenennen und Löschen sind gesperrt mit „Offline – zum Bearbeiten
  brauchst du Netz“
- AC-013: Angenommen eine Vorlage, die es nicht mehr gibt · Wenn ich ihre Adresse öffne · Dann steht
  „Vorlage nicht gefunden“ mit „Zu den Trainings“

**REQ-004 — Aus der Vorlage einplanen.** _Ersetzt durch Spec 0150, REQ-001: „Einplanen“ öffnet das Start-Blatt mit Vorlage und Tag._ „Einplanen“ auf der Seite der Vorlage öffnet das
Planen-Blatt von 0140 mit Sportart, Name und der Vorlage vorgewählt. Der Tag ist wie bei „Einplanen“
in 0140 vorgewählt: der nächste Termin der Serie, an der zuletzt nach dieser Vorlage trainiert wurde,
sonst in einer Woche. Das Planen-Blatt zeigt die Sport-Termine des gewählten Tags als „Termin“ mit
„Ohne Termin“, der erste passende vorgewählt. „Planen“ legt das geplante Training mit den Übungen und
Soll-Sätzen der Vorlage an. Offline: offline vollständig (das geplante Training geht durch die
Warteschlange).

- AC-014: Angenommen „Oberkörper A“, zuletzt trainiert am Di 15.12. an der Serie „McFit“ (Di und Fr),
  heute Mi 16.12. · Wenn ich „Einplanen“ tippe · Dann ist „Fr 18.12.“ vorgewählt mit dem Termin „McFit“
  Und „Planen“ legt „Oberkörper A“ am 18.12. am Termin mit den Soll-Sätzen der Vorlage an (Unit
  `templatePlanDay`, e2e)
- AC-015: Angenommen im Planen-Blatt ist ein Tag ohne Sport-Termin gewählt · Dann steht unter „Termin“
  nur „Ohne Termin“ Und das geplante Training hängt an keinem Termin
- AC-016: Angenommen ich bin offline · Wenn ich aus einer Vorlage einplane · Dann steht das geplante
  Training sofort da mit „Wird gesendet“

**REQ-005 — Aus der Vorlage starten.** „Jetzt starten“ (Seite und Zeile der Vorlage) startet ein
Training von mir mit Sportart, Name und den Soll-Sätzen der Vorlage und öffnet den Trainingsmodus;
die Sätze stehen wie bei einem gestarteten geplanten Training (0140, REQ-003). Läuft schon ein
Training von mir, öffnet es und nichts Neues entsteht. Offline: offline vollständig.

- AC-017: Angenommen die Vorlage „Oberkörper A“ mit Bankdrücken 3 × Soll 8 × 75 · Wenn ich „Jetzt
  starten“ tippe · Dann läuft „Oberkörper A“ Und Bankdrücken zeigt drei gestrichelte Sätze „8 × 75 ·
  Soll“ (Unit `startTraining` mit Übungen, e2e)
- AC-018: Angenommen mein Training läuft · Wenn ich „Jetzt starten“ an einer Vorlage tippe · Dann
  öffnet das laufende Und es entsteht kein zweites (Unit)

### Start- und Planen-Blatt

**REQ-006 — Vorlage wählen.** _Ersetzt durch Spec 0150, REQ-002: Vorlagen stehen unter „Womit“._ Im Start-Blatt und im Planen-Blatt (neues geplantes Training) steht
nach der Sportart „Vorlage“ mit Chips: „Wie letztes Mal“ (REQ-007) und die Vorlagen der gewählten
Sportart, zuletzt benutzte zuerst. Ein Chip wählt, ein zweiter Tipp hebt die Wahl auf; darunter steht,
was kommt („Oberkörper A · 6 Übungen“). Der Name wird mit dem der Vorlage vorbelegt, solange ich keinen
eigenen eingetippt habe. „Starten“ startet mit den Soll-Sätzen (REQ-005), „Für später planen“ nimmt
die Wahl ins Planen-Blatt mit, „Planen“ legt den Plan mit ihnen an. Ohne Vorlagen und ohne letztes
Training fehlt „Vorlage“. Offline: offline vollständig.

- AC-019: Angenommen „Krafttraining“ mit den Vorlagen „Beine“ (zuletzt gestern) und „Oberkörper A“
  (vor einer Woche) · Wenn ich im Start-Blatt „Krafttraining“ wähle · Dann stehen „Wie letztes Mal“,
  „Beine“, „Oberkörper A“ in dieser Reihenfolge
- AC-020: Angenommen ich wähle „Oberkörper A“ · Dann steht im Namen „Oberkörper A“ Und „Starten“
  startet „Oberkörper A“ mit den Soll-Sätzen der Vorlage
- AC-021: Angenommen ich wähle „Laufen“ · Dann gibt es keine Vorlage-Chips (Laufen hat keine Übungen)
- AC-022: Angenommen ich habe „Oberkörper A“ gewählt · Wenn ich „Für später planen“ und „Planen“
  tippe · Dann öffnet das geplante „Oberkörper A“ mit den Soll-Sätzen der Vorlage

**REQ-007 — Wie letztes Mal.** „Wie letztes Mal“ übernimmt das letzte fertige Training der Person
(Start: ich; Planen: die gewählte Person) in der gewählten Sportart – an einem Termin zuerst das
letzte an derselben Aktivität (Eintrag oder Serie). Jede Übung bekommt als Soll den Vorschlag der
Fortschreibung von 0140: mit Soll die Regeln (+ Schritt, halten, −10 %), ohne Soll das Ist („wie
heute“). Ohne passendes Training fehlt der Chip. Offline: offline vollständig.

- AC-023: Angenommen Enricos letztes Krafttraining „Oberkörper“ ohne Soll mit Bankdrücken 8 × 75,
  8 × 75 · Wenn er „Wie letztes Mal“ wählt und startet · Dann läuft „Oberkörper“ mit Bankdrücken
  2 × Soll 8 × 75 (Unit `likeLastTime`)
- AC-024: Angenommen das letzte Krafttraining hatte Bankdrücken 3 × Soll 8 × 75, alle erreicht · Dann
  bringt „Wie letztes Mal“ 3 × Soll 8 × 77,5 (Fortschreibung gewinnt) Und eine verfehlte Übung bringt
  ihr altes Soll (Unit)
- AC-025: Angenommen Enricos letztes Krafttraining war am Di bei „John Reed“, das davor am Mo an der
  Serie „McFit“ · Wenn er am heutigen McFit-Termin „Mein Training starten“ → „Wie letztes Mal“ wählt ·
  Dann kommt das Training vom Montag (Unit)
- AC-026: Angenommen Nadja hat noch kein fertiges Krafttraining, nur ein geplantes oder ein laufendes ·
  Wenn sie „Krafttraining“ wählt · Dann gibt es kein „Wie letztes Mal“ (Unit)
- AC-027: Angenommen ich plane für Nadja · Wenn ich „Wie letztes Mal“ wähle · Dann kommt Nadjas
  letztes Training, nicht meins (Unit)

### Daten und Sicherheit

**REQ-008 — Vorlagen im Haushalt.** Eine Vorlage gehört dem Haushalt; gespeichert wird, wer sie
angelegt hat (vom Server gesetzt). Jedes Mitglied liest, ändert und löscht jede Vorlage seines
Haushalts; niemand sonst sieht oder ändert sie. Name 1–80 Zeichen ohne Steuerzeichen, eine bekannte
Sportart, Übungen wie im Trainingsdokument (höchstens 50 Übungen à 50 Sätze, 64 KiB). Geht die
Person, bleibt die Vorlage ohne „von …“. Offline: nur online (schreiben), offline lesend.

- AC-028: Angenommen ein Mitglied eines anderen Haushalts oder abgemeldet · Wenn es Vorlagen liest,
  anlegt, ändert oder löscht · Dann sieht es keine Und jede Änderung wird abgelehnt (pgTAP)
- AC-029: Angenommen eine Vorlage mit unbekannter Sportart, leerem Namen, Übungen als Text oder 51
  Übungen · Wenn sie gespeichert wird · Dann lehnt die Datenbank ab (pgTAP) Und die App prüft vorher
  (Unit `WorkoutTemplateSchema`)
- AC-030: Angenommen Enrico legt eine Vorlage an und schickt `created_by` = Nadja · Dann steht Enrico
  als Ersteller (pgTAP) Und niemand kann `created_by` oder die Sportart ändern (pgTAP)
- AC-031: Angenommen eine Vorlage wird geändert oder gelöscht · Dann rückt `updated_at` vor bzw.
  steht ein Eintrag in `deleted_records` Und `sync_pull` liefert beides (pgTAP)

## Entscheidungen

1. **Haushaltsweit, mit Ersteller** (`created_by`, vom Server gesetzt wie `activities.created_by`).
   Grund: Enrico und Nadja teilen Pläne (Konzept Abschnitt 8, „alle sehen alles“, Abschnitt 5); jedes
   Mitglied darf ändern und löschen wie bei Trainings (Spec 0111).
2. **Eine Tabelle `workout_templates` mit den Übungen als JSON** in derselben Form wie im
   Trainingsdokument (`exercises`, nur Soll-Felder), statt `workout_templates` +
   `workout_template_items`. Grund: Konzept Abschnitt 5, Entscheidung vom 10.12. (Training als
   Dokument); so prüfen `WorkoutExerciseSchema` und `private.workout_exercises_valid` beide gleich
   (ändert Spec 0144 die Prüfung, gilt sie auch hier), und der Planen-Editor von 0140 bearbeitet eine
   Vorlage unverändert.
3. **Nur online über den Diff-Pfad** (`apply_changes`), keine Warteschlange. Grund: Regel 4; Vorlagen
   ändert man zu Hause, im Studio liest und startet man sie (beides offline).
4. **Sätze der Vorlage** (AC-001, AC-002): abgehakt → Ist als Soll; offen mit Soll → Soll; sonst weg.
   Übungen ohne übrigen Satz fallen weg, außer aus einem geplanten Training (dort ist eine Übung ohne
   Satz gewollt). Versuche haben kein Soll (0140).
5. **Sportart der Vorlage fest**; ändern lassen sich Name und Übungen (keine Update-Berechtigung auf
   `sport_key`, `created_by`, `household_id`).
6. **„Zuletzt benutzt“ ohne `template_id`:** das neueste laufende oder fertige Training des Haushalts
   mit derselben Sportart und demselben Namen (ohne Groß/Klein und Leerzeichen). Grund: der Name kommt
   aus der Vorlage (Konzept Abschnitt 6); kein neues Feld im Trainingsdokument, also kein Eingriff in
   `save_workout`, das 0143 und 0144 gerade ändern, und es gilt offline sofort. Wer ein Training
   umbenennt, löst es von der Vorlage – bewusst hingenommen.
7. **Fortschreibung gewinnt bei „Wie letztes Mal“** (AC-024): `nextTimeSuggestions` von 0140 liefert
   für Übungen mit Soll die Regeln, ohne Soll das Ist („wie heute“). Grund: wer verfehlt hat, soll
   nicht das niedrigere Ist als neues Soll bekommen; wer erreicht hat, steigert – wie „Nächstes Mal“.
   Übungen ohne abgehakten Satz und ohne Soll fallen weg.
8. **Quelle von „Wie letztes Mal“:** nur fertige Trainings derselben Person und Sportart mit
   mindestens einer übernommenen Übung; am Termin zuerst eins an derselben Aktivität (über
   `workoutsAtActivity` von 0136, also Eintrag oder Serie), sonst das neueste. Nur bei Sportarten mit
   Übungen (AC-021).
9. **Ein Plan-Weg:** Vorlage und „Wie letztes Mal“ liefern nur Übungen; „Planen“ geht durch
   `planTraining` (0140) und „Starten“ durch `startTraining`, das mit Übungen das Training über
   `planWorkout` + `startPlannedWorkout` (0140) baut. Neue IDs je Übung und Satz.
10. **„Termin“ im Planen-Blatt** (REQ-004): die Termin-Wahl aus „Einplanen“ von 0140 (`PlanChoice`)
    steht jetzt auch im Planen-Blatt für neue geplante Trainings; vorgewählt ist der Termin, von dem
    aus geplant wird, sonst der erste Sport-Termin des Tags (der Serie der Quelle zuerst), sonst „Ohne
    Termin“. Ersetzt in Spec 0140 „hängt nur am Termin, solange der Tag bleibt“ durch eine sichtbare
    Wahl. Der Tag aus „Einplanen“ an der Vorlage folgt 0140, Entscheidung 10 (nächster Termin der
    Serie, sonst heute + 7); „Für später planen“ bleibt bei heute bzw. dem Tag des Termins.
11. **Wahl als Chips** unter „Vorlage“ im Start- und im Planen-Blatt; „Nachträglich eintragen“
    ignoriert sie (ein vergangenes Training hat Ist, kein Soll). Der Name wird vorbelegt, solange das
    Feld leer ist oder noch den vorbelegten Namen trägt.
12. **„Pläne“ in „Trainings“:** ein Abschnitt mit den Gruppen „Geplant“ (0140) und „Vorlagen“, statt
    eines eigenen Reiters (Konzept Abschnitt 10 nennt Liste · Pläne · Ziele; Reiter kommen, wenn
    „Trainings“ umgebaut wird). Vorlagen stehen bei jedem Personen-Filter (Entscheidung 1).
13. **„Als Vorlage speichern“** nur an fertigen und geplanten Trainings mit Übungen, nicht an
    laufenden (die ändern sich noch) und nicht an denen Ehemaliger (die lassen sich nur löschen).
    Danach eine Meldung „Vorlage „Oberkörper A“ gespeichert“ mit „Öffnen“.
14. **Namen müssen nicht eindeutig sein.** Grund: keine Pflicht ohne Nutzen; zwei gleich benannte
    Vorlagen derselben Sportart teilen sich „zuletzt“ (Entscheidung 6).
15. **Adresse** `/sport/trainings/vorlagen/<id>` (unter „Trainings“, Zurück führt dorthin).
16. **Löschen mit „Rückgängig“** fügt die Vorlage mit derselben ID wieder ein (wie Ziele, Spec 0138).
17. `CACHE_VERSION` steigt auf 41 (neue Tabelle im Cache; 40 hat Spec 0144 genommen).
18. **Unbekannte Sportart** (AC-029): `WorkoutTemplateSchema` nimmt wie das Training jeden Schlüssel
    an, damit eine Vorlage einer neueren App-Version im Cache bleibt; vorher prüft
    `canSaveAsTemplate` (`isSportKey`), die Datenbank lehnt den Rest ab.
19. **„Jetzt starten“ bei laufendem Training** (AC-018): öffnet das laufende mit der Meldung „Erst
    das laufende Training beenden“, wie „Starten“ an einem geplanten Training (0140).
20. **Seite der Vorlage, die verschwindet:** Wird sie auf einem anderen Gerät gelöscht, kehrt die
    Seite dorthin zurück, woher sie geöffnet wurde (wie die Seite eines Trainings).

## Daten

- Neue Tabelle `workout_templates` (`id`, `household_id`, `created_by` → Mitglied, bei Austritt
  `null`, `name` 1–80, `sport_key` (`private.is_sport_key`), `exercises jsonb`
  (`private.workout_exercises_valid`, ≤ 64 KiB), `created_at`, `updated_at`), Index `(household_id,
updated_at)`, RLS je Operation über `private.my_household_ids()`, Grants: `select`, `delete`,
  `insert (id, household_id, name, sport_key, exercises, created_by)`, `update (name, exercises)`;
  Trigger `updated_at`, `deleted_records`, `created_by` vom Server. Additiv.
- `apply_changes`: `workout_templates` in der Erlaubnisliste (insert wie die Grants, patch `name`,
  `exercises`, delete); sonst unverändert vom Stand 0140. `sync_pull`: die Tabelle in der Liste;
  sonst unverändert vom Stand 0138.
- Gelesen: Vorlagen, Trainings, Termine aus dem Cache. Geschrieben: Vorlagen online, Trainings über
  die Warteschlange. Personenbezogen nur der Ersteller (wie bei Aktivitäten).

## Risiken

| Risiko                                                                               | Gegenmaßnahme                                                                                                                            | Test                      |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Fremder Haushalt oder abgemeldet liest oder ändert Vorlagen                          | RLS je Operation, Grants nur für `authenticated`, `apply_changes` prüft die Mitgliedschaft                                               | pgTAP AC-028              |
| Vorlage in einen fremden Haushalt verschieben                                        | keine Update-Berechtigung auf `household_id`, `with check` der Policy                                                                    | pgTAP AC-028              |
| Ersteller fälschen                                                                   | Trigger setzt `created_by := auth.uid()`; kein Update-Recht                                                                              | pgTAP AC-030              |
| Ungültige oder riesige Übungen                                                       | Check `workout_exercises_valid` + 64 KiB in der Datenbank, `WorkoutTemplateSchema` in der App                                            | pgTAP AC-029, Unit AC-029 |
| Änderung oder Löschen erreicht die Geräte nicht                                      | Sync-Trigger (`updated_at`, `deleted_records`), Eintrag in `sync_pull`, Cache-Version                                                    | pgTAP AC-031              |
| `apply_changes`/`sync_pull` von 0143/0144 parallel ersetzt                           | Funktion vom aktuellen Stand, Rebase vor dem PR; pgTAP schreibt die Tabelle über `apply_changes`                                         | pgTAP                     |
| Starten aus der Vorlage ohne Netz verliert die Sätze                                 | Starten und Planen gehen als Dokument durch die Warteschlange; die Vorlage wird nur gelesen                                              | Unit AC-016, AC-017       |
| „Wie letztes Mal“ nimmt das Training einer anderen Person                            | `likeLastTime` filtert nach Person; Planen für Nadja nimmt ihre                                                                          | Unit AC-027               |
| Riesiges `exercises` kostet Prüfzeit (Security-Check: niedrig)                       | Der Check prüft erst die Größe (64 KiB), dann die Struktur; `workout_exercises_valid` selbst bleibt unverändert (gehört 0140/0144)       | pgTAP AC-029              |
| „Rückgängig“ macht die Rückgängig-Tippende zur Erstellerin (Security-Check: Hinweis) | Bewusst so: der Trigger setzt `created_by` immer vom Server; „von …“ hat keine Rechte-Bedeutung, jedes Mitglied darf jede Vorlage ändern | –                         |

## Umsetzung

- [x] 1. Core `packages/core/src/sport/templates.ts`: Schema, `templateFromWorkout`,
      `canSaveAsTemplate`, `templateNameProblem`, `templateLastUsed`, `sortTemplates`,
      `templateSubtitle`, `templatePlanDay`, `likeLastTime`, `planExercises` (AC-001–004, AC-006,
      AC-014, AC-019, AC-023–027, AC-029)
- [x] 2. Migration `workout_templates`, `apply_changes`, `sync_pull`; pgTAP (AC-004, AC-028–031)
- [x] 3. `packages/api`: Cache, Mapping, Tabellen, Befehle `saveWorkoutAsTemplate`,
      `renameWorkoutTemplate`, `changeWorkoutTemplate`, `deleteWorkoutTemplate`, `planTraining` und
      `startTraining` mit Übungen, Fake-Transport, Cache-Version (AC-009–011, AC-016–018)
- [x] 4. App: „Als Vorlage speichern“, „Pläne“ mit Vorlagen, Seite der Vorlage, Vorlage-Chips im
      Start- und Planen-Blatt, Termin im Planen-Blatt (AC-005–022)
- [x] 5. e2e `e2e/rundgang-sport-vorlagen-0142.spec.ts` (Telefon und Desktop, lokal über
      `tmp/0142/pw.config.ts` ohne Reset), Selbsttest Playwright hell/dunkel, Simulator hell/dunkel
- [x] 6. Glossar, Konzept-README, Spec-README
- [x] 7. `/security-check`, `spec-auditor`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, `pnpm exec supabase test db`

## Nachweis

- **Rot → grün:**
  - Core `templates.test.ts`: rot, weil das Modul fehlte, dann grün (heute 21 Tests). Später kamen `templateWorkout` (AC-009) und die Prüfung der Sportart in `canSaveAsTemplate` (AC-029) dazu, jeweils erst rot.
  - `url-params.test.ts` (`trainingsvorlage`): rot, dann grün.
  - api `commands-templates.backend.test.ts`: rot, weil das Modul fehlte, dann 12 grün.
  - `backend.test.ts`: Cache-Version 41.
  - pgTAP `workout_templates.test.sql`: rot, weil die Tabelle fehlte, dann 52 grün.
  - In der geteilten lokalen DB schlagen nur fremde Prüfungen fehl: `sync_pull` Test 4 und `manage_household` Test 55 wegen `saved_prompt_pins` (develop-Linie), `schema_lint` Test 13 wegen `workout_routes_valid`.
- **`pnpm format && pnpm check`:** grün (20/20 Tasks).
- **e2e** `rundgang-sport-vorlagen-0142.spec.ts`, Telefon und Desktop, lokal über `tmp/0142/pw.config.ts` ohne Reset: grün.
- **Gegenprobe e2e** 0140, 0132, 0136, routen-0144 und matte-0144 auf dem Telefon, 0140 auch auf dem Desktop: grün.
  - Rot ist nur 0111 „offline, then a second device“: der Test wählt bei „Laufen“ noch `workout-minutes-45`, aber seit 0139 hat Laufen eine Strecke. Das gab es schon vorher; 0142 hat es nicht verursacht.
- **Selbsttest:**
  - Playwright auf Telefon und Desktop, hell und dunkel: Seite des Trainings, Namens-Blatt, Meldung, Seite der Vorlage, „Pläne“, Start-Blatt mit Chip, Planen-Blatt mit Vorlage und Termin.
  - iPhone-18-Pro-Simulator, hell und dunkel: „Pläne“ → Vorlage → Seite → „Einplanen“, vorgewählt Fr 18.12. mit „Ohne Termin“.
  - Daher kommt die sichtbare Überschrift „Termin“ über den Termin-Chips (AC-015).
- **`spec-auditor`:**
  - 24 von 31 Kriterien waren belegt.
  - Nachgezogen:
    - e2e für AC-007 („Nur ich“), AC-021 und AC-022
    - der Hinweis „1 bis 80 Zeichen“ auch bei leerem Namen (AC-004)
    - Prüfung der Sportart vor dem Speichern (AC-029, Entscheidung 18)
    - „von …“ entfällt nach Austritt (REQ-008)
    - „Als Vorlage speichern“ offline gesperrt (REQ-001)
    - Serie der gewählten Quelle zuerst im Planen-Blatt (Entscheidung 10)
  - Ohne e2e bleiben AC-008 (die geteilte DB hat immer Pläne) und AC-015. Beide sind im Code; AC-015 hat der Selbsttest im Simulator gezeigt.
- **`/security-check`:** kein kritischer, hoher oder mittlerer Befund. Den niedrigen Befund (Reihenfolge der Größenprüfung) habe ich behoben. Der Hinweis steht unter „Risiken“.
