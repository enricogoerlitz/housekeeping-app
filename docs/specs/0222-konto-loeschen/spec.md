---
status: umgesetzt
datum: 2026-12-23
---

# 0222 — Konto löschen

**Quelle:** Befund S-03 (Sicherheitsprüfung Review 11), Enricos Freigabe vom 23.12.2026; Regel
„Deleting a household or account deletes its data“ (`.claude/rules/10-security.md`).
**Kritischer Pfad:** ja — Anmeldung, Löschen von Daten, Mandantentrennung, Migration.

## Ziel

Wer die App nicht mehr nutzen will, löscht sein Konto und seine persönlichen Daten selbst in den
Einstellungen. Vorher steht da, welche Haushalte man verlässt und welche ganz gelöscht werden.
Danach ist das Gerät leer, und die Anmeldeseite sagt, dass das Konto gelöscht ist.

## Nicht-Ziele

- Kein Löschen eines anderen Kontos, auch nicht durch den Eigentümer eines Haushalts.
- Keine Wiederherstellung und keine Wartefrist.
- Kein Export der eigenen Daten vor dem Löschen.
- „Haushalt verlassen“ und „Haushalt löschen“ ändern sich nicht (Specs 0018, 0027, 0111, 0133).

## Anforderungen

Beispiel: Nadja ist mit Enrico in „Enrico & Nadja“ und allein in „WG Köln“.

**REQ-001 — Der Weg dorthin.** „Konto löschen“ steht unter Einstellungen › Profil und auf
„Willkommen“ (angemeldet ohne Haushalt), in Housekeeping und in Sport. Offline: nur online, grau mit
„Offline – zum Bearbeiten brauchst du Netz“.

- AC-001: Angenommen Nadja ist angemeldet · Wenn sie Einstellungen › Profil öffnet · Dann gibt es dort
  „Konto löschen“, auf dem Handy und am Desktop; ohne Haushalt steht es auf „Willkommen“
- AC-002: Angenommen das Gerät ist offline · Dann ist der Knopf grau mit dem Offline-Hinweis; geht das
  Netz erst im Fenster weg, ist „Konto löschen“ dort grau, und gesendet wird nichts

**REQ-002 — Die Rückfrage nennt die Folgen.** Ein Fenster nennt die Haushalte beim Namen, startet
auf „Abbrechen“ und verlangt das Wort „löschen“. Offline: nur online.

- AC-003: Angenommen das Beispiel · Wenn Nadja „Konto löschen“ wählt · Dann nennt das Fenster „Enrico &
  Nadja“ als Haushalt, den sie verlässt und in dem Gemeinsames bleibt, „WG Köln“ als Haushalt, der mit
  allen Inhalten und Fotos gelöscht wird, ihre persönlichen Daten samt Sport, und dass es sich nicht
  rückgängig machen lässt; der Fokus steht auf „Abbrechen“
- AC-004: Angenommen das Fenster ist offen · Wenn sie nichts oder „ja“ eintippt · Dann bleibt „Konto
  löschen“ grau; „löschen“ (Groß-/Kleinschreibung und Leerzeichen am Rand egal) gibt ihn frei
- AC-005: Angenommen zwei Änderungen warten noch in der Offline-Warteschlange · Dann steht im Fenster
  „2 Änderungen sind noch nicht gesendet. Beim Löschen gehen sie verloren.“
- AC-006: Angenommen Enrico hat „Enrico & Nadja“ verlassen, während das Fenster offen ist · Wenn Nadja
  bestätigt · Dann wird nichts gelöscht, das Fenster nennt „Enrico & Nadja“ jetzt bei den zu löschenden
  Haushalten, sagt „Inzwischen hat sich etwas geändert“ und verlangt das Wort noch einmal

- AC-024: Angenommen Nadja hat früher einen Haushalt verlassen und ist jetzt in keinem · Wenn sie auf
  „Willkommen“ „Konto löschen“ wählt · Dann nennt das Fenster nur das Profil als gelöscht und sagt, dass
  im früheren Haushalt alles von damals ohne ihren Namen stehen bleibt, auch Trainings, Körperdaten und
  KI-Chats; derselbe Satz steht im Fenster auch mit Haushalten

**REQ-003 — Haushalte mit anderen Mitgliedern.** Die Person verlässt sie über `private.remove_member`
wie bei „Haushalt verlassen“; Gemeinsames bleibt. Offline: nur online.

- AC-007: Angenommen Nadja hat in „Enrico & Nadja“ Rezepte, Kalendereinträge, Artikel und Kommentare
  angelegt · Wenn sie ihr Konto löscht · Dann bleibt alles für Enrico da, Kommentare stehen unter
  „Ehemaliges Mitglied“, und keine Zeile von Enrico ändert ihren Inhalt
- AC-008: Angenommen Nadja ist Eigentümerin eines Haushalts mit Enrico und Tom · Wenn sie ihr Konto
  löscht · Dann ist Eigentümer, wer von beiden zuerst beigetreten ist

**REQ-004 — Haushalte ohne andere Mitglieder.** Sie werden vorher ganz gelöscht, auf dem Weg von
„Haushalt löschen“ (Fotos, Videos, Foundry-Gespräche, dann `delete_household`). Offline: nur online.

- AC-009: Angenommen „WG Köln“ hat Fotos und einen Chat · Wenn Nadja ihr Konto löscht · Dann gibt es
  danach weder Zeilen noch Dateien von „WG Köln“ noch das Foundry-Gespräch
- AC-010: Angenommen es gibt noch einen Haushalt, dessen einziges Mitglied Nadja ist · Wenn
  `delete_account` direkt aufgerufen wird · Dann lehnt der Server mit `household_remaining` ab und
  nichts ist geändert

**REQ-005 — Persönliche Daten.** Alles, was nur der Person gehört, wird gelöscht (Tabelle unter
„Daten“), auch in Haushalten, die bleiben. Offline: nur online.

- AC-011: Angenommen Nadja hat in „Enrico & Nadja“ Bewertungen, Favoriten, Trainings, Gewichtseinträge,
  Körperprofil, eigene Ziele und Mitteilungseinstellungen · Wenn sie ihr Konto löscht · Dann gibt es
  davon keine Zeile mehr, auch nicht als „Ehemaliges Mitglied“; Enricos und die gemeinsamen Ziele bleiben
- AC-012: Angenommen Nadja hat zwei KI-Chats begonnen und Enrico einen · Wenn sie ihr Konto löscht ·
  Dann sind ihre beiden samt Foundry-Gespräch weg, seiner bleibt; ein Chat, der noch da ist, lässt
  `delete_account` mit `ai_chats_remaining` ablehnen
- AC-013: Angenommen „WG Bonn“ hat Nadjas Adresse eingeladen · Wenn sie ihr Konto löscht · Dann ist die
  Einladung weg, und eine neue Anmeldung geht nur nach einer neuen Einladung; Einladungen, die sie in
  „Enrico & Nadja“ ausgesprochen hat, bleiben ohne ihren Namen

**REQ-006 — Reihenfolge und Fehler.** Reihenfolge: eigene Chats in gemeinsamen Haushalten, dann die
eigenen Haushalte, zuletzt `delete_account` in einer Transaktion (persönliche Zeilen, Austritte,
Konto). Offline: nur online.

- AC-014: Angenommen ein Schritt schlägt fehl (Foundry, Fotos, Netz, `delete_account`) · Dann bleibt
  Nadja angemeldet, das Fenster sagt „Dein Konto ist noch da“ und wie es weitergeht, und ein zweiter
  Versuch macht beim Rest weiter
- AC-015: Angenommen `delete_account` schlägt mitten in der Transaktion fehl · Dann ist sie noch
  Mitglied, und keine ihrer Zeilen fehlt
- AC-016: Angenommen die Antwort auf `delete_account` ging verloren oder der Aufruf kommt ein zweites
  Mal · Dann ist das kein Fehler: Die App erkennt, dass es das Konto nicht mehr gibt, und zeigt dasselbe
  Ergebnis

- AC-022: Angenommen der letzte Schritt bekommt keine Antwort und der Abgleich danach auch nicht · Dann
  sagt das Fenster „Ob dein Konto gelöscht ist, zeigt sich, sobald wieder eine Verbindung da ist“ statt
  „noch da“, auch beim nächsten Versuch ohne Verbindung

**REQ-007 — Nur das eigene Konto.** `delete_account` wirkt auf `auth.uid()`; die mitgeschickte ID
vergleicht es nur damit. Wechselt die Anmeldung unterwegs, hört die App auf. Offline: nur online.

- AC-017: Angenommen jemand ist nicht angemeldet, oder die mitgeschickte ID ist leer oder nicht die der
  angemeldeten Person · Wenn `delete_account` aufgerufen wird · Dann lehnt der Server ab
  (`not_authenticated`, `wrong_person`), bevor er irgendetwas anderes prüft oder ändert
- AC-018: Angenommen Ben löscht sein Konto · Dann sind Konto, Profil und alle Daten von Enrico, Nadja und
  ihren Haushalten unverändert
- AC-019: Angenommen Nadjas Zugangstoken gilt nach dem Löschen noch bis zu einer Stunde · Dann liest sie
  damit keine Zeile und kann keinen Haushalt anlegen

- AC-023: Angenommen Nadjas Löschen läuft in einem Tab, und in einem zweiten meldet sie sich ab und
  Enrico an · Wenn der laufende Schritt (Chat, Haushalt oder der letzte davor) endet · Dann sendet die App
  keinen weiteren, sagt „Inzwischen hat sich die Anmeldung geändert“, und von Enrico ist nichts berührt,
  auch seine Sitzung nicht

**REQ-008 — Danach.** Das Gerät wird geleert wie beim Abmelden, und die Anmeldeseite sagt es. Offline:
entfällt.

- AC-020: Angenommen das Löschen ist fertig · Dann steht auf der Anmeldeseite „Dein Konto ist gelöscht.“,
  und Cache, Offline-Warteschlange und Sitzung sind auf dem Gerät leer
- AC-021: Angenommen Nadja ist auf einem zweiten Gerät angemeldet · Wenn es abgleicht · Dann meldet es sich
  ab und leert sich (wie bisher: „Dein Konto gibt es nicht mehr – bitte melde dich neu an.“)

## Entscheidungen

1. **Ersetzt das Nicht-Ziel „Kein Konto löschen“ aus Spec 0027.** Wer nur den letzten Haushalt löscht
   oder verlässt, behält das Konto weiterhin.
2. **`security definer`-Funktion statt Edge Function.** `postgres` darf auf dem gehosteten Projekt
   Zeilen in `auth.users` löschen (am 23.12.2026 in der Vorschau nur lesend geprüft:
   `has_table_privilege` für `auth.users`, `auth.audit_log_entries` und `auth.flow_state`; RLS ist dort an
   und ohne Regel, `postgres` hat aber `BYPASSRLS`; alle Fremdschlüssel kaskadieren oder leeren). So liegen Austritte, persönliche Zeilen und Konto in **einer** Transaktion; eine Edge
   Function bräuchte den Server-Schlüssel und könnte dazwischen abbrechen. Kein neues Geheimnis.
3. **Trainings, Körperdaten und eigene Ziele werden gelöscht**, abweichend vom Austritt (Specs 0111,
   0133, 0138: sie bleiben als „Ehemaliges Mitglied“). Es sind Gesundheitsdaten einer Person; im
   Haushalt zu zweit wäre „Ehemaliges Mitglied“ keine Anonymisierung. Gemeinsame Ziele und Vorlagen
   bleiben.
4. **„Eigene Chats“ sind die, die die Person begonnen hat** (`ai_chats.created_by`). Sie gehen mit
   Foundry-Gespräch, auch wenn andere darin geschrieben haben; was sie in Chats anderer schrieb, bleibt.
5. **Kommentare, Feedback und gespeicherte Prompts bleiben ohne Namen**, wie beim Austritt (Spec 0109).
6. **Wort statt Name:** „löschen“, weil es um mehrere Haushalte gehen kann; Groß-/Kleinschreibung egal,
   weil Handys den ersten Buchstaben groß schreiben.
7. **Das Fenster hängt über der App, nicht in den Einstellungen:** Mit dem letzten Haushalt verschwinden
   sie, während das Löschen noch läuft; Fortschritt und Fehler müssen sichtbar bleiben.
8. **Erst abgleichen, dann löschen.** Vor dem ersten Schritt sendet die App die Warteschlange und holt
   den neuesten Stand. Weicht er von dem ab, was das Fenster nannte, fragt sie neu (AC-006). Der Server
   prüft den gefährlichen Fall unabhängig davon (AC-010).
9. **Fotos an Trainings-Mitschriften** in gemeinsamen Haushalten löscht der nächtliche Foto-Aufräumer
   (`media_orphans`, nach spätestens zwei Tagen), sobald die Trainings weg sind. Ein eigener Schritt
   davor könnte Trainings ohne Fotos zurücklassen.
10. **Einträge des Anmeldeprotokolls** (`auth.audit_log_entries`) enthalten Name und E-Mail und gehen
    deshalb mit.
11. **Keine erneute Google-Anmeldung vor dem Löschen.** Die Sitzung reicht wie für „Haushalt löschen“;
    der Schutz ist das getippte Wort. Restrisiko: ein entsperrtes, fremdes Gerät.
12. **Sicherungen** behalten gelöschte Daten bis zum Ende ihrer Frist (31 Tage täglich, 366 Tage
    monatlich, ADR-0015); nach einer Wiederherstellung wird die Löschung nachgeholt (`betrieb.md`).

13. **Kein Löschen beim Verlassen und kein Nachziehen.** Was in früher verlassenen Haushalten steht, hat
    keinen Bezug zur Person mehr und lässt sich nicht zuordnen; das Fenster sagt es (AC-024).
14. **`auth.flow_state`** (nicht beendete Google-Anmeldungen, evtl. mit Google-Token) hat keinen
    Fremdschlüssel und wird deshalb ausdrücklich gelöscht.

## Daten

Migration `20261223060000_delete_account.sql`: `private.delete_account(uuid)` und die Hülle
`public.delete_account(expected_profile_id)`; keine neue Tabelle oder Spalte.

| Was                                                                                                                                              | Haushalt bleibt                                              | Haushalt nur mit dieser Person |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------ |
| `auth.users`, Identitäten, Sitzungen, Anmeldeprotokoll, `auth.flow_state`                                                                        | gelöscht                                                     | gelöscht                       |
| `profiles` (Name, E-Mail, Farbe, Ernährung, Abneigungen, Ansicht)                                                                                | gelöscht (Kaskade)                                           | gelöscht                       |
| `household_members` (mit Sport-Farbe), `notification_settings`, `saved_prompt_pins`                                                              | gelöscht                                                     | gelöscht                       |
| Bewertungen und Favoriten: `recipe_`, `restaurant_`, `activity_`, `visit_`, `trip_ratings`, `*_favorites`, `feedback_votes`                      | gelöscht                                                     | gelöscht                       |
| `trip_members`                                                                                                                                   | gelöscht; eine Reise ohne weitere Reisende geht mit          | gelöscht                       |
| Sport: `workouts`, `weight_entries`, `body_profiles`, eigene `sport_goals`                                                                       | gelöscht (Entscheidung 3)                                    | gelöscht                       |
| Sport: `workout_templates.created_by`, `circuit_templates.created_by` (Spec 0234), `workouts.updated_by`                                         | bleiben ohne Person                                          | gelöscht                       |
| `ai_chats` (selbst begonnen) und Foundry-Gespräche                                                                                               | gelöscht                                                     | gelöscht                       |
| `item_comments`, `feedback`, `saved_prompts` (`author_id`)                                                                                       | bleiben ohne Person                                          | gelöscht                       |
| `activities.created_by`, `meal_plan_entries` (`cook_id`, `updated_by`), `chores`, `chore_events`, `shopping_items`, `shopping_runs`, `packing_*` | bleiben ohne Person                                          | gelöscht                       |
| `household_invitations`: an die eigene Adresse                                                                                                   | gelöscht, in jedem Haushalt                                  | gelöscht                       |
| `household_invitations`: selbst ausgesprochen (`invited_by`)                                                                                     | bleiben ohne Person                                          | gelöscht                       |
| `private.deletions` („Rückgängig“ der Person, 1 Stunde)                                                                                          | gelöscht                                                     | gelöscht                       |
| `meal_plan_entries.eater_ids`, `activity_series.eater_ids`, `chores.assignment`, `deleted_records`, `storage.objects.owner`                      | behalten höchstens die ID ohne Konto dahinter (wie Austritt) | gelöscht                       |
| Fotos und Videos                                                                                                                                 | bleiben; Fotos an Mitschriften räumt der Aufräumer ab        | gelöscht                       |
| Profilbild, Push-Abos                                                                                                                            | gibt es nicht (nur Farbe; ADR-0017)                          | —                              |
| Gerät: Cache, Warteschlange, Entwürfe, Sitzung                                                                                                   | geleert                                                      | geleert                        |

## Risiken

| Risiko                                                                                                                                              | Gegenmaßnahme                                                                                                                                  | Test                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Jemand löscht ein fremdes Konto                                                                                                                     | gelöscht wird immer `auth.uid()`; `anon` ohne Recht                                                                                            | pgTAP AC-017, AC-018              |
| Konto weg, Haushalt ohne Mitglied bleibt                                                                                                            | `household_remaining` unter Sperre von Profil und Haushalten, dieselbe Transaktion                                                             | pgTAP AC-010                      |
| Zwei Mitglieder löschen ihr Konto gleichzeitig                                                                                                      | beide sperren die Haushaltszeile; die zweite Person sieht sich allein und wird abgelehnt                                                       | zwei Sitzungen (Nachweis)         |
| Anmeldung wechselt in einem anderen Tab, während das Löschen läuft (Tabs teilen sich die Sitzung)                                                   | Server vergleicht die erwartete Person zuerst; App prüft vor jeder Anfrage Sitzung und gespeicherte Person und beendet nie eine fremde Sitzung | pgTAP AC-017, api AC-023, Browser |
| RLS auf `auth.users` macht das Löschen still wirkungslos                                                                                            | gab es das Profil und wurde keine Zeile gelöscht: `account_not_deleted`, alles zurück                                                          | pgTAP AC-015                      |
| Früher verlassene Haushalte behalten Trainings, Körperdaten und Chats ohne Person (Specs 0111, 0133); nach dem Austritt ist niemand mehr zuzuordnen | bewusst so; das Fenster sagt es, auch auf „Willkommen“                                                                                         | core AC-024                       |
| Fenster sagt „noch da“, obwohl das Konto weg ist                                                                                                    | unbekannter Ausgang hat einen eigenen Text                                                                                                     | api AC-022                        |
| Haushalt wird gelöscht, ohne dass die Rückfrage ihn nannte                                                                                          | Abgleich und Vergleich vor dem ersten Schritt; `begin_household_deletion` prüft „letztes Mitglied“                                             | api AC-006                        |
| Daten anderer Mitglieder gehen mit                                                                                                                  | jedes `delete` filtert auf die eigene ID; Austritt über `remove_member`                                                                        | pgTAP AC-007, AC-011              |
| Neue Tabelle mit Personenbezug wird vergessen                                                                                                       | pgTAP prüft alle Fremdschlüssel auf Mitgliedschaft und Profil: keine Zeile zeigt danach auf die Person                                         | pgTAP AC-011                      |
| Abbruch mittendrin                                                                                                                                  | Konto zuletzt, eine Transaktion; vorherige Schritte sind wiederholbar                                                                          | api AC-014, pgTAP AC-015          |
| Foundry-Inhalte bleiben                                                                                                                             | `ai_chats_remaining`                                                                                                                           | pgTAP AC-012, api AC-014          |
| Token gilt nach dem Löschen noch bis zu 1 Stunde                                                                                                    | ohne Mitgliedschaft liest RLS nichts; Anlegen scheitert am Fremdschlüssel                                                                      | pgTAP AC-019                      |

Aus dem Security-Check (23.12.2026), keine Befunde ab „mittel“; bewusst so belassen:

- niedrig: Wer mit im Haushalt ist, kann das Löschen verzögern, indem er in einem Chat der Person gerade
  schreibt (`chat_busy`). Vertrauen im Haushalt; ein neuer Versuch genügt.
- Hinweis: Mit dem alten Zugangstoken (höchstens 1 Stunde) lassen sich Edge Functions ohne Haushaltsbezug
  noch aufrufen, wie nach jedem Abmelden; Daten sind nicht mehr erreichbar.
- Hinweis: Schlägt beim Löschen eines Haushalts der KI-Agent fehl, sind dessen Fotos schon weg, wie bei
  „Haushalt löschen“ (Spec 0027). Hat die Person eigene Chats in gemeinsamen Haushalten, fällt der
  Ausfall vorher auf.

## Umsetzung

- [x] 1. Migration, pgTAP `delete_account.test.sql`, Liste in `schema_lint` (AC-007 bis AC-013, AC-015 bis AC-019)
- [x] 2. core: Plan, Texte, Wort (AC-003 bis AC-006)
- [x] 3. api: `deleteAccount`, Ende der Sitzung, Fake-Server, Typen (AC-006, AC-009, AC-012, AC-014, AC-016, AC-020)
- [x] 4. App: Knopf, Fenster, Anmeldeseite (AC-001 bis AC-005, AC-020)
- [x] 5. `betrieb.md`, `sync.md`, Glossar, Verweis in Spec 0027
- [x] Nachweis (23.12.2026): pgTAP, core und api zuerst rot, dann grün; `pnpm format:check && pnpm check`
      grün. pgTAP `delete_account` 45/45. Zwei Sitzungen gleichzeitig in der lokalen Datenbank: beide
      Mitglieder löschen ihr Konto → die zweite Person bekommt `household_remaining`; Haushalt anlegen
      gegen Löschen → der eine wartet, dann lehnt der andere ab. Browser mit Wegwerf-Konten, Desktop
      hell und dunkel, Handy (Pixel 7) hell und dunkel: Fokus auf „Abbrechen“, Wort, offline, KI-Agent
      nicht erreichbar, letzter Schritt gescheitert, zweiter Versuch, echtes Foundry-Gespräch und Foto
      weg, zweites Gerät abgemeldet, verlorene Antwort, „Willkommen“; in Sport AC-006. Nicht im Browser:
      AC-005 (Unit-Test). e2e nicht gelaufen (Enricos Vorgabe bis zum Release).
- [x] Nachbesserung nach dem unabhängigen Audit (23.12.2026), Tests zuerst rot: AC-017 mit erwarteter
      Person, AC-015 `account_not_deleted`, `auth.flow_state`, AC-022, AC-023, AC-024. Im Browser mit zwei
      Tabs: Löschen hängt im KI-Agenten, der andere Tab meldet eine zweite Person an → danach keine
      weitere Anfrage, beide Konten, Haushalte und die neue Sitzung unberührt.
