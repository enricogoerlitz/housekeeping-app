---
status: umgesetzt
datum: 2026-12-23
---

# 0234 — Sport: Laufziele und Zirkel überall

**Quelle:** Lücken L2 und L5 aus dem Sport-Test „Ausdauer und Klettern“ (23.12.2026,
`tmp/sport-3/test/ausdauer-klettern.md`); Konzept `docs/product/sport/README.md`, Abschnitte 6 und 11. Enrico hat
beide Themen freigegeben, Details frei. **Kritischer Pfad:** ja: Migration, neue Tabelle mit RLS, Sync, Löschen,
Offline-Warteschlange (Eintrag ins Training).

## Ziel

„10 km pro Woche“ zählt beim Läufer nur noch die Läufe, wenn er das so will, und „5 km unter 25:00“ geht als Ziel: Er
sieht seine beste Zeit, was fehlt und den Verlauf. Der eigene Zirkel vom Handy steht auch auf dem iPad und bei
Nadja, und nach „Geschafft“ steht im Training, wie lange er ging und was es war.

## Nicht-Ziele

- Punkte, Ranglisten, Erinnerungen, Vorhersagen („reicht es?“) für Zeiten.
- Ziele je Grad beim Klettern, für Körperteile oder Gewicht; gemeinsame Ziele auf Zeit.
- Zirkel ohne Netz speichern, ändern oder löschen; Stationen als Übungen im Training.
- Ohne Namen gestartete Zirkel auf anderen Geräten.

## Anforderungen

### Ziele

**REQ-001 — Ziel für eine Sportart.** Bei „Häufigkeit“ und „Menge“ wählt man „Alle Sportarten“ oder eine. Offline:
offline lesend (Speichern braucht Netz).

- AC-001: Angenommen 5,2 km gelaufen und 22 km Rad gefahren · Wenn ich „10 km“, „Laufen“, „pro Woche“ setze · Dann
  heißt es „10 km Laufen pro Woche“ und zeigt 5,2 von 10 km Und zurück auf „Alle Sportarten“ zählt es 27,2
- AC-002: Angenommen „Häufigkeit“ oder „Stunden“, auch „Gemeinsam“ · Dann zählen nur Trainings der Sportart
- AC-003: Angenommen ein Ziel von vorher · Dann zählt es wie bisher und sagt „alle Sportarten“
- AC-004: Angenommen „1 × Yoga pro Woche“ und eine Woche nur mit einem Lauf · Dann bricht die Serie

**REQ-002 — Strecke in Zeit.** Ein eigenes Ziel „5 km“, „10 km“ oder eine eigene Strecke unter einer Zeit bis zu einem
Tag, für Laufen oder eine andere Sportart mit Strecke. Offline: offline lesend.

- AC-005: Angenommen Läufe über 5 km in 27:40 vor dem Ziel, danach 27:00 und 26:10 · Dann zeigt „5 km unter 25:00 bis
  31.3.“ „bisher 26:10 · noch 1:10“, „Zuletzt 27:40 · 27:00 · 26:10“ und geöffnet die Linie mit der Ziellinie; beim
  Setzen steht die bisher schnellste Zeit
- AC-006: Angenommen ein Lauf · Dann gilt die Ø-Zeit eines Laufs von mindestens dieser Strecke oder, wenn schneller,
  die schnellsten vollen Kilometer am Stück; andere Teilstücke beweisen keine Zeit
- AC-007: Angenommen ein Lauf mit Abschnitten oder der Belastung „Intervalle“ · Dann zählt er nicht
- AC-008: Angenommen genau 25:00 · Dann ist es nicht erreicht; 24:50 ab dem ersten Tag des Ziels erreicht es, eine
  schnellere Zeit von davor nicht; nach dem letzten Tag ist es abgelaufen, ohne Meldung davor
- AC-009: Angenommen Läufe einer anderen Person, eine andere Sportart, ein Plan oder zu kurze · Dann „noch keine Zeit“
- AC-010: Angenommen keine Strecke, 99 m, 0:59, kein Tag oder „Gemeinsam“ · Dann lehnen App und Server ab
- AC-011: Angenommen fremder Haushalt, abgemeldet oder Nadja bei Enricos Ziel · Dann nichts zu lesen bzw. zu ändern

**REQ-003 — Die veröffentlichte App läuft weiter.** Offline: entfällt (Server und alte App).

- AC-012: Angenommen v2026.12.19 bekommt beide neuen Ziele und eine Zirkel-Vorlage · Dann zeigt sie „Strecke in Zeit“
  und die Vorlage nicht, alles andere wie bisher Und was sie ändert, lässt Sportart und Strecke stehen

### Zirkel-Vorlagen

**REQ-004 — Im Haushalt.** Vorlagen mit Namen gehören dem Haushalt. Offline: Ansehen und Starten vollständig,
Speichern, Ändern und Löschen nur online.

- AC-013: Angenommen „Bauch“ auf Enricos Handy gespeichert · Dann steht sie auf seinem iPad und bei Nadja, auch ohne
  Netz startbar, die hier zuletzt gestartete zuerst
- AC-014: Angenommen ein neuer Name · Wenn ich mit Netz starte oder „Als Vorlage speichern“ tippe · Dann ist sie im
  Haushalt; ohne Netz steht sie mit „nur auf diesem Gerät“ da
- AC-015: Angenommen „Bauch“ mit anderen Werten · Wenn ich nur starte · Dann bleibt die Vorlage; „Vorlage „Bauch“
  ändern“ ändert sie für alle, mit „Rückgängig“
- AC-016: Angenommen ich lösche sie nach der Rückfrage · Dann ist sie überall weg Und „Rückgängig“ bringt sie zurück

**REQ-005 — Einmal übernehmen.** Was ein Gerät gespeichert hat, kommt beim ersten Öffnen mit Netz in den Haushalt.
Offline: nur online, vorher bleibt es auf dem Gerät.

- AC-017: Angenommen dieselbe Vorlage auf zwei Geräten, ein zweiter Versuch oder eine verlorene Antwort · Dann steht
  sie einmal da; gleicher Name mit anderen Werten ergibt „Rücken 2“; „Tabata“ und „Bauch“ als Beispiele bleiben,
  wo sie sind
- AC-026: Angenommen kein Netz oder der Server lehnt eine ab · Dann bleibt genau diese auf dem Gerät und wird beim
  nächsten Mal wieder versucht
- AC-018: Angenommen leerer oder zu langer Name, 0 Runden, 31 Stationen, ein gefälschter Ersteller · Dann lehnt der
  Server ab bzw. setzt selbst ein, wer es war
- AC-019: Angenommen fremder Haushalt oder abgemeldet · Dann nichts zu lesen und zu schreiben
- AC-020: Angenommen Lea verlässt den Haushalt oder löscht ihr Konto · Dann bleibt ihre Vorlage ohne Person

### Der Zirkel im Training

**REQ-006 — „Geschafft“ steht im Training.** Ein Zirkel, der aus einem Training gestartet wurde, trägt sich dort ein.
Offline: offline vollständig (Warteschlange).

- AC-021: Angenommen „Bauch“ mit 3 Runden à 6 × 45/15 im Training ohne Dauer · Wenn er durchläuft · Dann hat es die
  Dauer 19:15 und die Notiz „Zirkel „Bauch“ · 3 Runden · 18 Intervalle 45/15 · 19:15“, auch wenn ich woanders bin
- AC-022: Angenommen eine eigene Dauer oder Notiz · Dann bleibt die Dauer, und die Zeile kommt unter die Notiz
- AC-023: Angenommen eingetragen · Wenn ich „Rückgängig“ tippe · Dann gehen nur Zeile und Dauer, die noch so dastehen
- AC-024: Angenommen „Beendet“, das meiste übersprungen oder kein offenes Training · Dann steht nichts von selbst da,
  sondern „In „Oberkörper“ eintragen“ oder „Als Training eintragen“
- AC-025: Angenommen zwei offene Fenster oder ein Neuladen · Dann steht es einmal da

## Entscheidungen

1. **Sportart als Spalte, `null` = alle.** Alte Ziele bleiben unverändert. Titel mit dem Namen der Sportart („10 km
   Laufen pro Woche“), damit jede Sportart ohne eigene Grammatik passt. Bei km stehen nur Sportarten mit Strecke zur
   Wahl. Es zählt die Sportart des Trainings: Laufband-Sätze in einem Krafttraining zählen nicht als Laufen.
2. **„Strecke in Zeit“ ist eine eigene Art (`kind = 'distance'`)**, keine Spielart von „Leistung“: Die
   veröffentlichte App lässt eine unbekannte Art weg (`toSportGoal`), eine „Leistung“ ohne Übung zeigte sie falsch.
3. „Unter 25:00“ heißt schneller als 25:00. „Noch“ rechnet bis zur Zielzeit.
4. War eine Zeit vor dem Ziel schon schneller, zählt für „bisher“ nur, was seit seinem ersten Tag kam. Sonst stünde ein
   offenes Ziel mit einer Zeit da, die es schon erfüllt.
5. **Eine Rechnung für alle Bestzeiten:** `timeFor` (Spec 0139, 0233) nimmt jetzt auch die schnellsten vollen Kilometer
   am Stück und lässt „Intervalle“ aus. So nennen Ziel, „Fortschritt“ und „Neue Bestwerte“ dieselbe Zeit (ergänzt
   Spec 0139, Entscheidung 9). Nur Stücke von genau 1 km: Ältere Läufe tragen Intervalle ohne ihre Pausen als
   „Kilometerzeiten“ (Spec 0232, F3).
6. Kein Trend und keine Vorhersage für Zeiten: Wetter, Strecke und Tagesform machen zwei Läufe zu verschieden.
7. Das neue Ziel meldet sich nicht mit „Läuft bald ab“ an der Glocke (Enrico: keine Erinnerungen); „erreicht“ wie bei
   allen Zielen.
8. Die alte App zählt bei „10 km Laufen“ alles, bis sie neu geladen ist; löscht sie das Ziel und holt es zurück, fehlt
   die Sportart. Hingenommen: Die Web-App lädt sich beim nächsten Öffnen neu.
9. **Name einmal je Haushalt** (eindeutiger Index ohne Groß/Klein): So kann auch ein gleichzeitiges Übernehmen auf
   zwei Geräten nichts doppeln.
10. **Starten ändert keine Haushalts-Vorlage** (ersetzt Spec 0131, REQ-005 „gleicher Name ersetzt“): Heute zwei statt
    drei Runden soll Nadja nicht treffen. Geändert wird mit dem Knopf. Die Werte merkt sich das Gerät ohne Namen.
11. Ein neuer Name wird beim Starten mit Netz gespeichert, wie bisher jeder Start. Ohne Netz wird nichts vorgemerkt,
    das später von selbst gesendet würde (`31-sync.md`); der Knopf holt es nach.
12. Ohne Namen gestartete bleiben auf dem Gerät. Schon gespeicherte ohne Namen werden mitgenommen und heißen wie ihre
    Werte („3 Runden · 6 × 45/15“), damit nichts verloren geht.
13. „Zuletzt gestartet“ merkt sich jedes Gerät selbst; ein Start schreibt nichts auf den Server und geht offline.
14. **„Offenes Training“ ist das, aus dem der Zirkel gestartet wurde.** Ein Zirkel von woanders bietet das Training von
    heute an, statt sich hineinzuschreiben.
15. Dauer sekundengenau und ohne Vorlauf (wie „Gesamtzeit“). Unter einer Minute nur die Zeile: kürzer nimmt das
    Training keine Dauer. Ein zweiter Zirkel fügt nur seine Zeile an: Die Dauer könnte inzwischen eine eigene sein.
16. „Als Training eintragen“ legt ein Training „Functional“ von heute an; die Sportart lässt sich dort ändern.
    „Rückgängig“ nimmt es wieder weg, solange nichts anderes darin steht.

## Daten

Migration `20261223080000_sport_goals_per_sport_and_circuit_templates.sql`, nur ergänzend:

- `sport_goals`: `sport_key` (null = alle), `distance_m` (100 m bis 1 000 km), `kind` auch `distance` (`target` = Sekunden).
- Neu `circuit_templates`: Name (1–40), Runden, Stationen, Zeiten, Stationsnamen, `created_by` (setzt der Server).
  RLS mit vier Regeln, kein Recht für `anon`, `attach_sync_triggers`, `apply_changes`, `sync_pull`.
- `CACHE_VERSION` 48. Gerät: `timerTemplatesTaken`, `circuitUses`; im laufenden Timer `workoutId`, `entry`.

| Löschen                    | `circuit_templates`                        | `sport_goals`                       |
| -------------------------- | ------------------------------------------ | ----------------------------------- |
| Haushalt gelöscht          | gelöscht (Kaskade)                         | gelöscht (Kaskade)                  |
| Haushalt verlassen         | bleibt, `created_by` leer (Fremdschlüssel) | bleibt ohne Person (Spec 0138)      |
| Konto gelöscht (Spec 0222) | bleibt, `created_by` leer                  | eigene gelöscht, gemeinsame bleiben |

## Risiken

| Risiko                                             | Gegenmaßnahme                                                  | Test                                |
| -------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------- |
| Fremder Haushalt oder Abgemeldete lesen, schreiben | RLS je Operation, Rechte nur `authenticated`                   | pgTAP AC-011, AC-019                |
| Ersteller gefälscht oder Zeile verschoben          | Trigger setzt ihn, kein Update-Recht                           | pgTAP AC-018, AC-019                |
| Alte App stolpert über neue Ziele oder die Tabelle | unbekannte Art fällt weg, neue Spalten bleiben                 | AC-012 mit dem Code von v2026.12.19 |
| Vorlage geht bei der Übernahme verloren            | erst nach der Bestätigung vom Gerät genommen, einzeln gesendet | API AC-026                          |
| Doppelte nach verlorener Antwort oder zwei Geräten | Abgleich nach Name und Werten, eindeutiger Index               | API AC-017, pgTAP AC-017            |
| Konto weg, Name bleibt an der Vorlage              | Fremdschlüssel leert `created_by`                              | pgTAP `delete_account`, AC-020      |
| Eigene Dauer wird überschrieben                    | nur leere Dauer, geprüft auf dem aktuellen Stand               | core AC-022                         |
| Doppelter Eintrag aus zwei Fenstern                | gespeicherter Timer entscheidet, gleicher Text beim Mergen     | core AC-023, Browser AC-025         |
| Parallele Specs ändern `apply_changes`/`sync_pull` | Änderung an der geltenden Fassung, bricht bei Unerwartetem ab  | Migration, pgTAP `sync_pull`        |

**Sicherheits-Check (`/security-check`, 23.12.2026)** auf den eigenen Diff (Migration, Policies, Sync, Übernahme, Eintrag ins
Training): keine Befunde ab „mittel“. [niedrig, hingenommen] Wer sich ein Gerät mit einem anderen Haushalt teilt:
Noch nicht übernommene Vorlagen gehen in den Haushalt, der es zuerst mit Netz öffnet; es sind Zeiten und
selbst gewählte Namen, die auf diesem Gerät schon bisher jeder sah. Geprüft: Rechte und RLS je Operation, kein Zugriff für `anon`, Ersteller nur
vom Server, keine Verkettung von Eingaben zu SQL, gespeicherter Timer und Vorlagen mit Zod gelesen.

## Umsetzung

- [x] 1. Migration, pgTAP, Typen (AC-001, AC-003, AC-005, AC-010 bis AC-020)
- [x] 2. Core: Ziele, Bestzeit, Vorlagen, Eintrag (AC-001 bis AC-010, AC-017, AC-021 bis AC-024)
- [x] 3. API: Sync, Vorlagen, Übernahme (AC-013 bis AC-020, AC-026)
- [x] 4. App: Ziel-Fenster und Karte, Zirkel-Fenster, Timer
- [x] 5. Glossar, `/security-check`
- [x] Nachweis: `pnpm format:check && pnpm check` grün, pgTAP, WebKit, Pixel 7, Desktop, hell und dunkel

## Nachweis

- Rot zuerst: `tmp/sport-3/fix-0234/red/` (pgTAP, core 24, api 10).
- v2026.12.19 mit ihrem eigenen Code gegen die neuen Daten: 2/2; Ziel mit Sportart geändert, archiviert und
  zurückgeholt, Sportart und Strecke bleiben; unbekannte Tabelle ohne Folgen.
- Browser gegen die lokale Datenbank, je Fall einmal:

| Fall                                                               | iPhone 15 (WebKit) | Pixel 7 | Desktop |
| ------------------------------------------------------------------ | ------------------ | ------- | ------- |
| Ziele setzen (Laufen, 5 km, eigene Strecke mit Fehler)             | 1/1                | –       | –       |
| Ziele und Verlauf ansehen, dunkel auf iPhone und Desktop           | 2/2                | 1/1     | 2/2     |
| Übernahme vom Gerät, zweiter Start ohne Doppelte                   | 1/1                | –       | –       |
| „Geschafft“, Neuladen, „Rückgängig“, wieder eintragen              | 1/1                | –       | 1/1     |
| Woanders fertig (eigene Dauer bleibt), zwei Fenster, ohne Netz     | 3/3                | –       | –       |
| Nadja: ändern, zurück, starten, „Beenden“, neues Training, löschen | –                  | 1/1     | 1/1     |

- Nicht geprüft: echtes iPhone und Simulator, installierte App, gesperrter Bildschirm. e2e nicht gelaufen (Vorgabe).
