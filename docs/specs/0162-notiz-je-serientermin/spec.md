---
status: umgesetzt
datum: 2026-12-20
---

# 0162 — Notiz je Serientermin und Kleinigkeiten (Quick-Release)

**Quelle:** Rückmeldungen von Enrico und Nadja vom 20.12.2026 (Notizfeld, Besuche, Reisetasche, Icon,
Teilen, KI-Agent); Entscheidungen 1A, 2A (20.000 Zeichen), 3A, 4A am selben Tag. **Kritischer Pfad:**
ja: Migration (neue Tabelle, Daten der Serien-Notiz umziehen, Spalte nicht mehr beschrieben), RLS,
Sync (neue synchronisierte Tabelle), Edge Function `ai-agent` (nur die Anzeige des Verlaufs).

## Ziel

Jeder Termin einer Serie hat seine eigene Notiz – z. B. die Jahresvorsätze am „Jahr planen“ vom
1.1.2027 –, lang genug für viel Text, und man kann sie überall öffnen, bearbeiten und speichern, ohne
dass der Text beim Tippen wegspringt. Dazu kleine Verbesserungen: kürzere Besuchslisten, von der
Reisetasche in die Packliste der Reise, ein lila App-Symbol, Orte als Text mit Freunden teilen und
kein Kontext-Block mehr im Chat des KI-Agents.

## Nicht-Ziele

- Keine Notiz an der Serie selbst mehr und keine Notiz „für alle Termine“; die Spalte
  `activity_series.notes` wird nicht gelöscht (erst ein späteres Release, expand → contract).
- Keine Gruppen in Reisetaschen, kein Rezept-PDF und keine Sammlungs-Werkzeuge des Agents (eigene
  Specs danach).
- Kein Teilen als Text für Rezepte (das kommt mit dem PDF).
- Kein eigener Editor (Vollbild, Formatierungsleiste) für Notizen; nur das bestehende Feld wird ruhig.

## Anforderungen

### Notiz je Serientermin

**REQ-001 — Eigene Notiz je Termin.** Jeder Termin einer Serie hat eine eigene, optionale Notiz
(Markdown wie am Eintrag), gespeichert zu Serie und dem eigenen Tag des Termins; ein verschobener
Termin behält sie. „Serie bearbeiten“ hat kein Notizfeld mehr. Quelle: „für jeden Serien-Eintrag wird
es eine Notiz geben“. Offline: offline lesend (Schreiben braucht Netz wie jeder Eintrag).

- AC-001: Angenommen die Serie „Jahr planen“ jährlich ab 1.1.2027 · Wenn ich am Termin 1.1.2027
  „Vorsätze“ als Notiz speichere · Dann zeigt der Termin 1.1.2027 „Vorsätze“ und der Termin 1.1.2028
  keine Notiz
- AC-002: Angenommen der Termin 1.1.2027 mit Notiz · Wenn ich ihn auf den 2.1.2027 verschiebe · Dann
  zeigt der Termin am 2.1.2027 die Notiz
- AC-003: Angenommen ein Termin mit Notiz · Wenn ich das Feld leere und speichere · Dann hat der
  Termin keine Notiz mehr (die Zeile ist gelöscht)
- AC-004: Angenommen ein Termin mit Notiz · Wenn ich „Einmalig“ wähle oder „Übernehmen“ · Dann hat
  der neue Eintrag die Notiz des Termins
- AC-005: Angenommen „Serie bearbeiten“ ändert den Rhythmus ab heute (die Serie wird geteilt) · Wenn
  ein künftiger Termin eine Notiz hatte · Dann zieht die Notiz mit zur neuen Serie
- AC-006: Angenommen eine Serie mit Termin-Notizen · Wenn ich die Serie lösche · Dann sind ihre
  Notizen mit weg
- AC-007: Angenommen ein Mitglied eines anderen Haushalts oder niemand ist angemeldet · Wenn es die
  Notizen eines Termins liest oder schreibt · Dann sieht und ändert es nichts (pgTAP)

**REQ-002 — Bestehende Serien-Notizen umziehen.** Die Notiz einer Serie wandert einmalig an ihren
nächsten Termin ab dem Tag der Migration; hat die Serie keinen künftigen Termin, an ihren letzten.
Quelle: „Jahr planen“ am 1.1.2027 (Entscheidung 3A). Offline: –.

- AC-008: Angenommen eine Serie jährlich ab 1.1.2027 mit Notiz „x“ · Wenn die Migration am 20.12.2026
  läuft · Dann hat der Termin 1.1.2027 die Notiz „x“ und die Serie keine mehr
- AC-009: Angenommen eine wöchentliche Serie ab 1.12.2026 mit Notiz und abgesagtem Termin 22.12. ·
  Wenn die Migration am 20.12. läuft · Dann bekommt der Termin 29.12. die Notiz
- AC-010: Angenommen eine beendete Serie (letzter Termin 10.12.2026) mit Notiz · Wenn die Migration
  läuft · Dann bekommt der Termin 10.12.2026 die Notiz

**REQ-003 — Notiz überall speichern.** Die Notiz eines Termins lässt sich aus der Notiz-Ansicht der
Übersicht, aus dem Termin-Fenster und aus dem Kalender öffnen, bearbeiten und speichern. Quelle: Fehler
„findet den Eintrag nicht“. Offline: offline lesend.

- AC-011: Angenommen ein Serientermin mit Notiz auf der Übersicht · Wenn ich die Notiz öffne,
  „Bearbeiten“, Text ändere und „Speichern“ tippe · Dann ist die Notiz gespeichert und es erscheint
  kein Fehler
- AC-012: Angenommen die Serie wurde auf einem anderen Gerät gelöscht · Wenn ich die Notiz speichere ·
  Dann steht „Die Serie gibt es nicht mehr.“ und der Text bleibt im Feld

**REQ-004 — 20.000 Zeichen.** Eine Notiz (Eintrag und Serientermin) hat höchstens 20.000 Zeichen, in
der Datenbank, in der Prüfung der App und als `maxLength` jedes Notizfeldes. Quelle: Entscheidung 2A.

- AC-013: Angenommen ein Text mit 20.000 Zeichen · Wenn ich ihn als Notiz speichere · Dann ist er
  gespeichert
- AC-014: Angenommen ein Text mit 20.001 Zeichen oder einem Steuerzeichen · Wenn er gespeichert werden
  soll · Dann lehnen App und Datenbank ihn ab („Höchstens 20.000 Zeichen“)

**REQ-005 — Termin wie Eintrag.** Das Fenster eines Serientermins zeigt oben das Foto des Rezepts, des
Restaurants oder der Aktivität wie das Fenster eines Eintrags, und die Notiz in normaler Textgröße.
Quelle: Rückmeldung. Offline: offline vollständig (Foto aus dem Gerätespeicher).

- AC-015: Angenommen eine Serie einer Aktivität mit Foto · Wenn ich einen Termin öffne · Dann steht
  das Foto oben (`entry-photo`); ohne Foto steht keins
- AC-016: Angenommen ein Termin mit Notiz · Wenn ich ihn öffne · Dann steht die Notiz in der Größe des
  Fließtextes, nicht klein

**REQ-006 — Ruhiges Notizfeld.** Ein mehrzeiliges Feld behält beim Tippen seine Scrollposition; es
springt weder in die Mitte noch ans Ende, wenn ich mitten im Text schreibe. Quelle: „springt einfach
so in die Mitte“. Offline: offline vollständig.

- AC-017: Angenommen ein Notizfeld mit 80 Zeilen, nach unten gescrollt · Wenn ich in Zeile 60 ein
  Zeichen tippe · Dann bleibt die Scrollposition des Feldes gleich
- AC-018: Angenommen das Feld wächst noch (unter seiner Höchsthöhe) · Wenn ich am Ende tippe · Dann
  wächst es mit und der Cursor bleibt sichtbar

### Kleinigkeiten

**REQ-007 — Besuche in Fünferschritten.** „Gekocht“, „Besuche“ und „Geplant“ an Rezept, Restaurant,
Aktivität und Sammlung zeigen je höchstens 5 Termine, darunter „Mehr anzeigen“ für die nächsten 5.
Quelle: „sonst wird die Seite elendig lang“. Offline: offline vollständig.

- AC-019: Angenommen 12 vergangene Besuche · Wenn ich die Seite öffne · Dann stehen 5, darunter „Mehr
  anzeigen“; nach zwei Tipps stehen 12 und „Mehr anzeigen“ ist weg
- AC-020: Angenommen 5 oder weniger Termine · Wenn ich die Seite öffne · Dann gibt es kein „Mehr
  anzeigen“

**REQ-008 — Kommende Reisen an der Reisetasche.** Die Reisetasche zeigt „Kommende Reisen“: die nicht
vergangenen Reisen, deren Packliste diese Tasche enthält, mit Fortschritt; ein Tipp öffnet die Reise mit
ihrer Packliste. Quelle: Rückmeldung. Offline: offline vollständig (Abhaken offline wie bisher).

- AC-021: Angenommen die Tasche „Kulturbeutel“ steckt in der Packliste der Reise „Mallorca“ nächste
  Woche · Wenn ich die Tasche öffne · Dann steht „Mallorca“ unter „Kommende Reisen“, ein Tipp öffnet
  das Fenster der Reise
- AC-022: Angenommen keine kommende Reise nutzt die Tasche · Wenn ich sie öffne · Dann gibt es den
  Abschnitt nicht

**REQ-009 — Lila App-Symbol.** Das App-Symbol (PWA, Favicon, Apple-Touch) hat einen lila Grund
(`#5B3FA0`, Akzent von Lavendel) mit dem Haus in Weiß. Quelle: Entscheidung 4A. Offline: –.

- AC-023: Angenommen der Web-Build · Wenn ich `icons/icon.svg` und die PNGs ansehe · Dann ist der Grund
  `#5B3FA0` und das Haus `#FFFFFF`

**REQ-010 — Ort mit Freunden teilen.** Im Menü ⋯ von Restaurant und Aktivität steht „Mit Freunden
teilen“; es teilt einen Text mit Name, Adresse (falls vorhanden) und Karten-Link (eigener
`mapsUrl`, sonst ein Google-Maps-Link aus Koordinaten oder Name und Adresse) über das Teilen-Menü des
Geräts, ohne Teilen-Menü wird der Text kopiert („Text kopiert“). Quelle: Rückmeldung. Offline: offline
vollständig.

- AC-024: Angenommen „Trattoria Roma“, „Hauptstr. 1, Berlin“ ohne eigenen Link · Wenn ich „Mit
  Freunden teilen“ wähle · Dann enthält der Text den Namen, die Adresse und
  `https://www.google.com/maps/search/?api=1&query=…`
- AC-025: Angenommen eine Aktivität ohne Adresse und Koordinaten · Wenn ich teile · Dann enthält der
  Text den Namen und einen Maps-Suchlink mit dem Namen
- AC-026: Angenommen das Gerät kann nicht teilen · Wenn ich teile · Dann ist der Text kopiert

**REQ-011 — Kein Kontext im Chat.** Der Kontext-Block (Ort, Zeit, Hinweise), den die App jeder
Nachricht für den Agent mitgibt, erscheint nie im Chatverlauf. Ursache laut Produktion (Chats
12.–19.12.2026): der Agent schrieb den Block selbst an den Anfang seiner Antwort. Quelle: Chat
fc8e6100. Offline: nur online (Chat).

- AC-027: Angenommen eine Antwort des Agents beginnt mit „[KONTEXT] Ort: keiner · Heute: Sa, 12.12.2026
  [/KONTEXT]“ · Wenn sie gestreamt wird oder ich den Chat lade · Dann zeigt sie nur den Text danach
- AC-028: Angenommen eine Antwort enthält „[KONTEXT]“ mitten im Text oder einen nie geschlossenen Block
  · Wenn ich sie sehe · Dann bleibt der Text vollständig

## Entscheidungen

1. Notiz je Termin in einer neuen Tabelle `activity_series_notes` (Serie + eigener Tag + Notiz), nicht
   als Spalte an den Ausnahmen: eine Ausnahme bedeutet „Termin fällt aus oder liegt anders“, das bleibt
   so (Entscheidung 1A). Ersetzt Spec 0119, REQ-002 und deren Nicht-Ziel „eine Notiz gilt für die ganze
   Serie“.
2. Höchstens 20.000 Zeichen für `meal_plan_entries.notes` und die neue Tabelle (Entscheidung 2A);
   ersetzt 1000 aus Spec 0071 REQ-011 und Spec 0119.
3. Umzug auf den nächsten Termin ab dem Tag der Migration, sonst den letzten (Entscheidung 3A). Die
   Migration rechnet die Termine in SQL für die Rhythmus-Arten der App; findet sie keinen Termin
   (Serie ohne Termine), bleibt die Notiz an der Serie stehen und wird nicht mehr angezeigt.
4. `activity_series.notes` bleibt als Spalte bestehen, wird von der App nicht mehr geschrieben oder
   gelesen und in einem späteren Release entfernt.
5. Eine Termin-Notiz an einem Tag, den die Serie nach einer Änderung nicht mehr hat, bleibt gespeichert
   und wird nicht angezeigt (kein Löschen ohne Nachfrage).
6. Lila des Symbols = Akzent des Themas Lavendel `#5B3FA0`, Haus weiß (Entscheidung 4A). iOS zeigt das
   neue Symbol erst nach erneutem „Zum Home-Bildschirm“.

## Daten

- Neu: `activity_series_notes` (`id`, `household_id`, `series_id` → `activity_series` mit Löschen, `on`
  als `on_date`, `notes`, `created_at`, `updated_at`), eindeutig je Serie und Tag; RLS, Grants,
  `updated_at`-Trigger, Lösch-Trigger, Delta-Sync, Cache-Version erhöht. Schreiben über `apply_changes`.
- Geändert: Prüfung von `meal_plan_entries.notes` auf 1..20.000 Zeichen.
- Einmalig: Serien-Notizen werden in die neue Tabelle kopiert und an der Serie geleert.
- Personenbezogen: Freitext des Haushalts wie bisher.

## Risiken

| Risiko                                             | Gegenmaßnahme                                                                          | Test                           |
| -------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------ |
| Fremder Haushalt liest/schreibt Termin-Notizen     | RLS je Operation, `household_id` erzwungen                                             | pgTAP fremder Haushalt, `anon` |
| Notiz verschwindet beim Umzug                      | Umzug in einer Migration, kopiert vor dem Leeren; nur leeren, wenn ein Termin gefunden | pgTAP AC-008–AC-010            |
| Serie eines anderen Haushalts als Ziel einer Notiz | Fremdschlüssel (`household_id`, `series_id`)                                           | pgTAP                          |
| Teilung der Serie verliert Notizen                 | gleicher Aufruf zieht Notizen ab dem Teilungstag um                                    | Vitest AC-005                  |
| Kontext-Filter schneidet Text der Person weg       | nur ein Block am Anfang einer Textstelle wird entfernt                                 | Vitest AC-028                  |
| Contract löscht eine noch nicht umgezogene Notiz   | Migration zieht erneut um und bricht ab, wenn danach eine Serie noch eine Notiz hat    | Probelauf (s. Nachweis)        |
| Ältere App schreibt die entfernte Spalte           | Mindestversion 2026.12.14 sperrt ältere Versionen beim Schreiben; Server lehnt ab      | pgTAP `activity_series_notes`  |

## Umsetzung

- [x] 1. Migration, pgTAP, Sync, Cache, Typen für `activity_series_notes` und 20.000 Zeichen (AC-001–AC-010, AC-013, AC-014)
- [x] 2. Core/API: Termin-Notiz lesen, schreiben, bei Verschieben, Einmalig, Übernehmen, Teilen, Löschen (AC-001–AC-006, AC-012)
- [x] 3. UI: Notiz am Termin-Fenster, Übersicht-Notiz speichert am Termin, „Serie bearbeiten“ ohne Notiz, Foto, Textgröße (AC-011, AC-015, AC-016)
- [x] 4. Ruhiges Notizfeld in `packages/ui` (AC-017, AC-018)
- [x] 5. Besuche in Fünferschritten (AC-019, AC-020)
- [x] 6. Kommende Reisen an der Reisetasche (AC-021, AC-022)
- [x] 7. Lila App-Symbol (AC-023)
- [x] 8. Mit Freunden teilen (AC-024–AC-026)
- [x] 9. Kontext-Block im Chat (AC-027, AC-028)
- [x] 10. Contract nach v2026.12.14 (Entscheidung 4): `activity_series.notes`, die Umzugshelfer und der
      Eintrag in `apply_changes` entfallen; Mindestversion 2026.12.14
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`,
      volle e2e-Suite vor dem Release, `/security-check` über den Diff

## Nachweis

- PRs #468 (Spec), #469 (Agent-Kontext), #470 (Notizfeld, Besuche), #471 (Reisetasche, Symbol,
  Teilen), #472 (Notiz je Serientermin, Migration `20261220194502_activity_series_notes_per_occurrence`).
- Rot zuerst: Vitest core (Agent-Filter 7, Besuche, Teilen, Reisetasche, Serien), `ui` (AC-017),
  `api` (11), pgTAP (`series_occurrence_notes`, 61 Tests); danach grün. CI je PR grün (pgTAP,
  Integration, Prüfungen).
- Ursache REQ-011 an den Produktions-Chats belegt (Antworten 12.–19.12. begannen mit
  `[KONTEXT] … [/KONTEXT]`).
- `/security-check` über #472: 0 kritisch/hoch/mittel; beide „niedrig“ behoben (Escapes statt
  Rohzeichen, Negativtest Umhängen auf fremde Serie).
- e2e: neu `rundgang-notiz-serientermin-0162`, angepasst 0119/0126; volle Suite vor dem Release
  (`e2e.yml` auf `develop`).
- Contract (Aufgabe 10, Migration `20261221091551_contract_series_notes`): pgTAP rot zuerst
  (`activity_series_notes` 6 von 8 rot), danach alle 96 Dateien grün. Produktion am 21.12.: 0 Serien
  mit Notiz, 1 Termin-Notiz. Der Abbruch der Migration ist an einer Serie ohne Termin geprüft
  (Transaktion, zurückgerollt).
