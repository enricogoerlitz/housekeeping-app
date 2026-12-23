---
status: umgesetzt
datum: 2026-12-23
---

# 0229 — Sport: Training und Termin gehören zusammen

**Quelle:** Sport-Test „Zu zweit“ vom 23.12.2026 (`tmp/sport-3/test/zu-zweit.md`), Fehler 1, 2 und 6,
Lücken A und C. Enrico hat die Details freigegeben. **Kritischer Pfad:** ja: Sync,
Offline-Warteschlange, Migration, Löschen.

## Ziel

Ein geplantes Training steht immer an dem Tag, an dem sein Termin steht, für alle, die mittrainieren.
Wer den Termin im Kalender verschiebt, löscht oder zurückholt, muss an die Trainings nicht denken; wer
den gemeinsamen Plan in Sport verschiebt, verschiebt ihn für beide. Was schon gemacht ist, bleibt am
Tag, an dem es gemacht wurde. Und ohne Empfang im Studio lässt sich ein Training immer starten.

## Nicht-Ziele

- Doppelt gestartete Paare (Fehler 3) und die gemeinsame Trainingsseite (Fehler 4, 7): Spec 0230.
- Ohne Netz einen Termin anlegen, verschieben oder löschen: Termine bleiben Online-Schreiben.
- Ein ohne Termin gestartetes Training von selbst an einen Termin hängen (Entscheidung 9).

## Anforderungen

### Termin im Kalender

**REQ-001 — Der Termin nimmt seine geplanten Trainings mit.** Bekommt ein Termin einen anderen Tag,
bekommen ihn auch seine geplanten Trainings, die aller Personen. Das gilt für jeden Weg: Zuhause,
Sport-Kalender, Ziehen, ein einzelner Termin einer Serie, „Serie bearbeiten“, KI-Agent. Quelle: Fehler 1.
Offline: nur online (Termine); ein Gerät ohne Netz bekommt den neuen Tag beim Abgleich.

- AC-001: Angenommen „S3Z Gym“ am Montag mit den Plänen von Enrico und Nadja · Wenn Enrico den Termin
  auf Mittwoch verschiebt · Dann stehen beide Pläne auf beiden Geräten am Mittwoch
- AC-002: Angenommen AC-001 · Wenn Enrico „Rückgängig“ tippt · Dann stehen Termin und beide Pläne wieder
  am Montag
- AC-003: Angenommen ein Termin einer Serie am Donnerstag mit einem Plan · Wenn nur dieser Termin auf
  Freitag geht · Dann steht der Plan am Freitag Und „Termin wieder am alten Tag“ bringt ihn zurück
- AC-004: Angenommen Pläne an kommenden Donnerstagen einer Serie · Wenn „Serie bearbeiten“ den Wochentag
  auf Freitag stellt · Dann hängen die Pläne an den Freitagen, die am nächsten liegen
- AC-005: Angenommen ein Termin wird vorgemerkt (ohne Tag) · Dann behalten seine Pläne ihren Tag Und
  bekommt er wieder einen Tag, ziehen sie mit
- AC-006: Angenommen ein Termin geht weiter in die Zukunft, als ein Training geplant werden kann (ein
  Jahr) · Dann gelingt das Verschieben Und das Training behält seinen Tag
- AC-007: Angenommen ein Plan kommt mit dem alten Tag an, nachdem sein Termin verschoben ist (ohne Netz
  geplant, alte App-Version) · Dann speichert der Server ihn am Tag des Termins
- AC-008: Angenommen Trainings aus der Zeit vor dieser Spec, deren Termin schon woanders steht · Wenn
  die Migration läuft · Dann stehen die geplanten am Tag ihres Termins, die gemachten unverändert
- AC-009: Angenommen „Wiederholen“ macht aus dem Termin eine Serie, oder „Einmalig“ aus dem Serien-Termin
  einen einzelnen · Dann hängen seine Trainings am neuen Termin
- AC-036: Angenommen ein späterer Serien-Termin mit Plan ist verschoben · Wenn „Einmalig“ an einem früheren
  Termin die Serie beendet · Dann bleibt der Plan am verschobenen Tag

**REQ-002 — Gemachtes behält seinen Tag.** Sobald ein Satz abgehakt ist (oder ein Versuch, eine Dauer,
eine Strecke eingetragen), gilt das ganze Training als gemacht: Es bleibt mit allen Sätzen an seinem Tag,
auch mit den offenen. Quelle: Fehler 1, 2. Offline: offline vollständig.

- AC-010: Angenommen Enrico hat am Montag 1 von 3 Sätzen abgehakt, Nadja keinen · Wenn der Termin auf
  Mittwoch geht · Dann bleibt Enricos Training mit allen drei Sätzen am Montag Und Nadjas steht am
  Mittwoch
- AC-011: Angenommen AC-010 · Dann steht am Mittwoch nur Nadjas Training unter dem Termin Und Enricos Seite
  zeigt „Termin wählen“ statt eines Termins an einem anderen Tag
- AC-012: Angenommen Nadja hakt ohne Netz am Montag Sätze ab, während Enrico den Termin auf Mittwoch
  verschiebt · Wenn sie wieder Netz hat · Dann stehen ihre Sätze gemacht am Montag, auf beiden Geräten
- AC-013: Angenommen Nadja ändert ohne Netz ihren Plan (kein Haken), während der Termin umzieht · Wenn sie
  wieder Netz hat · Dann steht ihre Änderung im Plan am neuen Tag
- AC-014: Angenommen ein Termin wird auf heute verschoben · Wenn ich das Training über den Termin öffne
  und einen Satz eintrage · Dann ist er heute gemacht, nicht geplant

**REQ-003 — „Rückgängig“ hängt die Trainings wieder an.** Quelle: Fehler 6 (Spec 0225, Nicht-Ziel). Offline:
nur online.

- AC-015: Angenommen ein Termin mit zwei Trainings · Wenn ich ihn entferne und „Rückgängig“ tippe · Dann
  hängen beide wieder daran, auch das gemachte
- AC-016: Angenommen Nadja hat ihr Training inzwischen an einen anderen Termin gehängt · Wenn Enrico
  „Rückgängig“ tippt · Dann bleibt ihres dort
- AC-037: Angenommen Nadja hat ihren Plan inzwischen auf einen anderen Tag gelegt · Wenn Enrico „Rückgängig“
  tippt · Dann bleibt ihrer dort
- AC-017: Angenommen jemand anderes, ein fremder Haushalt, abgemeldet oder nach mehr als einer Stunde ·
  Wenn ein Termin mit dieser Id angelegt wird · Dann hängt sich nichts an

**REQ-004 — Entfernen fragt nach den geplanten Trainings.** Hat ein Termin geplante Trainings, bietet die
Frage beides an: mit ihnen entfernen oder nur den Termin. Gemachte bleiben immer. Gilt für „Entfernen“,
„Termin absagen“ und „Serie löschen“, in Zuhause und in Sport. Quelle: Lücke C. Offline: nur online.

- AC-018: Angenommen ein Termin mit den Plänen von Enrico und Nadja · Wenn ich „Entfernen“ tippe · Dann
  steht da „Daran hängen 2 geplante Trainings (Enrico, Nadja).“ mit „Termin und Trainings entfernen“, „Nur den
  Termin entfernen“ und „Abbrechen“
- AC-019: Angenommen AC-018 · Wenn ich die Trainings mitnehme und „Rückgängig“ tippe · Dann sind Termin und
  beide Trainings zurück, verknüpft, mit ihren Sätzen
- AC-020: Angenommen am Termin hängt auch ein gemachtes Training · Wenn ich die Trainings mitnehme · Dann
  bleibt das gemachte Und die Frage sagt es
- AC-033: Angenommen Nadja hat ohne Netz schon Sätze abgehakt, während Enrico Termin und Pläne entfernt ·
  Wenn sie wieder Netz hat · Dann ist ihr Training mit diesen Sätzen wieder da
- AC-034: Angenommen Nadja hat trainiert, bevor das Löschen ihres Plans beim Server ankommt, oder der Abgleich
  nach dem Entfernen scheitert · Dann bleibt ihr Training Und kein Hinweis behauptet, die Trainings seien weg
- AC-035: Angenommen Nadjas Training ist mit ihren Sätzen wieder da und Enricos Gerät weiß es noch nicht ·
  Wenn er „Rückgängig“ tippt · Dann bleiben ihre Sätze gemacht (auch nach „Training löschen“)
- AC-021: Angenommen der Server lehnt das Entfernen ab, oder die App geht vor seiner Antwort zu · Dann sind
  Termin und Trainings noch da
- AC-022: Angenommen ein Termin ohne geplantes Training · Dann fragt es wie bisher

### In Sport

**REQ-005 — Den gemeinsamen Plan verschieben heißt für beide.** „Termin ändern“ an einem gemeinsamen Plan
gibt den Plänen der anderen, die am selben Tag stehen, denselben Tag und Termin; ebenso „Starten“ an einem
gemeinsamen Plan von einem früheren Tag. Ein Hinweis sagt es, mit „Rückgängig“. Quelle: Fehler 2. Offline:
offline vollständig (Trainings; Termine wie Spec 0201, REQ-006).

- AC-023: Angenommen der gemeinsame Plan am Montag · Wenn Enrico „Termin ändern“ › „Mittwoch“ wählt · Dann
  stehen beide am Mittwoch am selben Termin, ein neuer Termin hat beide „dabei“ Und der Hinweis sagt „Auch für
  Nadja verschoben: Mi 30.12.“
- AC-024: Angenommen AC-023 · Wenn Enrico „Rückgängig“ tippt · Dann stehen beide wieder am Montag am alten
  Termin, auch wenn er mit weggeräumt war, Und ein dafür angelegter Termin ist weg
- AC-025: Angenommen Nadja hat schon Sätze abgehakt · Wenn Enrico verschiebt · Dann wandert nur sein Plan Und
  der Hinweis sagt „Nadja hat schon trainiert – ihr Training bleibt am Mo 28.12.“
- AC-026: Angenommen Nadja hakt ohne Netz ab, während Enrico verschiebt · Dann bleiben ihre Sätze am Montag
  (wie AC-012)
- AC-027: Angenommen Enricos eigenes Training ist schon gemacht · Wenn er seinen Tag ändert · Dann ändert
  sich nur seiner
- AC-028: Angenommen Nadja hat ihren Plan nach dem Verschieben noch einmal verschoben oder angefangen · Wenn
  Enrico „Rückgängig“ tippt · Dann bleibt ihrer, wie er ist

**REQ-006 — Ohne Netz starten geht immer.** Ohne Netz steht unter „Termin“ statt „Neuer Termin“ die Wahl
„Ohne Termin“; sie ist gewählt, wenn kein Termin passt. Den Termin wählt man später auf der Trainingsseite.
Quelle: Lücke A. Offline: das ist die Offline-Regel.

- AC-029: Angenommen kein Netz, heute kein Termin oder nur fremde · Wenn ich „Training starten“ öffne · Dann
  ist „Ohne Termin“ gewählt, „Starten“ ist an Und da steht „Offline – den Termin wählst du später auf der
  Trainingsseite.“
- AC-030: Angenommen AC-029 · Wenn ich starte, Sätze eintrage und wieder Netz habe · Dann ist alles
  gesendet Und „Termin wählen“ hängt das Training an einen Termin
- AC-031: Angenommen kein Netz und genau ein passender Termin · Dann ist er gewählt (unverändert)
- AC-032: Angenommen Netz · Dann gibt es „Ohne Termin“ nicht (unverändert, Spec 0158, REQ-005)

## Entscheidungen

1. **Die Regel lebt in der Datenbank**, nicht in den Befehlen: Trigger am Termin und an den Ausnahmen einer
   Serie, dazu eine Prüfung beim Speichern eines Trainings. Nur so gilt sie für jeden Weg und auch für die
   schon ausgelieferte App (v2026.12.19). Ein Befehl im Gerät hätte Zuhause, Sport, Ziehen und Agent einzeln
   gebraucht und wäre bei einem Abbruch halb fertig.
2. **Ein mitgezogenes Training gilt als geändert:** `edited_at` steigt um eine Mikrosekunde. Damit passt die
   Basis eines Geräts mit wartenden Änderungen nicht mehr, und es führt zusammen (Spec 0223), statt den alten
   Tag zurückzuschreiben. Nicht um mehr, damit bei „derselbe Satz“ weiter die echte Zeit zählt und
   Einträge ohne Basis nicht verworfen werden.
3. **Gemacht heißt: das ganze Training** (`status`, Spec 0148, Entscheidung 1). Ein halb gemachtes
   Training zu teilen, hieße zwei Trainings aus einem; die offenen Sätze zu verschieben, nähme ihnen die
   Übungen. Wer den Rest später machen will, hat „Nächstes Mal planen“.
4. **Beim Zusammenführen zählt der Tag dessen, der trainiert hat**, unabhängig von der Uhrzeit (AC-012,
   AC-026). Haben beide denselben Tag, bleibt der Termin. Ändert Spec 0223, Entscheidung 4.
5. **Ein gemachtes Training behält die Verknüpfung**, wenn sein Termin wegzieht, wird dort aber nicht mehr
   gezeigt, solange die Tage nicht gleich sind. So bringt „Rückgängig“ alles zurück, ohne dass am neuen Tag
   ein altes Training steht oder „Mein Training öffnen“ zum alten führt.
6. **REQ-005 ersetzt Spec 0158, Entscheidung 10 und AC-028.** Der Grund von damals (kein fremdes Dokument
   schreiben) ist seit dem Zusammenführen (0223) weg. Mit gehen nur Pläne derselben Gruppe vom selben Tag.
7. **Der Termin geht mit dem gemeinsamen Plan** wie mit einem eigenen (Spec 0201, REQ-006), wenn nur diese
   Trainings daran hängen und nur diese Personen „dabei“ sind. Ersetzt dort Entscheidung 4 für den Fall, dass
   beide gehen. „Rückgängig“ legt ihn mit derselben Id wieder an.
8. **REQ-006 ersetzt Spec 0158, REQ-007, AC-022 und Entscheidung 9.** Es gilt überall, wo ein Termin gewählt
   wird (Starten, Nächstes Mal planen, Kopieren, Termin ändern).
9. **Kein Termin von selbst nach dem Netz:** Welche Aktivität, welche Uhrzeit, und ob der andere inzwischen
   einen eingetragen hat, wäre geraten, und ein falscher Eintrag stünde im Kalender beider.
10. **„Serie bearbeiten“, „Wiederholen“, „Einmalig“** legen einen neuen Termin mit neuer Id an; welcher zu
    welchem gehört, weiß nur der Befehl. Deshalb hängt das Gerät die Trainings um, sobald der Server die
    Änderung hat. Bei einem anderen Wochentag gilt der nächstgelegene Termin ab heute.
11. **Der KI-Agent fragt beim Entfernen nicht nach den Trainings**, er entfernt nur den Termin; die Pläne
    bleiben stehen, „Rückgängig“ hängt sie wieder an. Löschen von Trainings bleibt dem Menschen.
12. **„Termin absagen“ bekommt „Rückgängig“**, wenn Trainings mitgehen: Sonst wären sie ohne Weg zurück.
    „Serie löschen“ hat wie bisher keins; dort sagt es die Frage.
13. **Ein gelöschter Plan, an dem ohne Netz trainiert wurde, kommt wieder** (AC-033), auch nach „Training
    löschen“ oder „herausnehmen“. Ändert ADR-0024 („Löschen gewinnt“) nur für diesen Fall; ein schon
    gemachtes Training bleibt gelöscht wie bisher (Spec 0201, AC-001; Spec 0223, AC-011).
14. **Der Termin geht zuerst, die Trainings danach**, wenn der Server geantwortet hat und der neueste Stand
    da ist. So bleibt bei einem Abbruch höchstens ein Plan ohne Termin übrig, nie ein Termin ohne Pläne.
15. **Mit dem Termin löscht der Server nur, was bei ihm noch geplant ist:** eigene Funktion
    `delete_planned_workout`, die Bedingung steht im `delete` selbst. `delete_workout` und die ausgelieferte App
    bleiben unverändert; ein vierter Parameter hätte zwei Überladungen ergeben. Der Hinweis nach dem Entfernen
    nennt nur den Termin, weil die Trainings erst danach gehen.
16. **Ohne bekannte Basis schlägt gemacht offen** (Satz und ganzes Training, AC-035), unabhängig von der
    Uhrzeit. Ergänzt Spec 0223, Entscheidung 6.

## Daten

Migration `20261223070000_trainings_follow_termin.sql`, nur ergänzend: `private.guard_workout` ersetzt, zwei
Trigger an `meal_plan_entries` (Tag geändert; gelöscht und wieder angelegt), einer an
`activity_series_exceptions`, `private.deletions` kennt die Art `trainings` (nur Ids und Tag, höchstens knapp zwei
Stunden). Einmalig bekommen geplante Trainings den Tag ihres Termins (AC-008). Keine Spalte, keine Policy, keine
Signatur, kein `CACHE_VERSION`-Sprung.

## Risiken

| Risiko                                                                                      | Gegenmaßnahme                                                                                   | Test                                       |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Wartende Sätze der Partnerin gehen beim Umzug verloren                                      | `edited_at` steigt, das Gerät führt zusammen (Entscheidung 2)                                   | `commands-0229` AC-012, AC-013             |
| Gemachte Sätze landen auf einem künftigen Tag                                               | `status` im Trigger, Regel beim Zusammenführen                                                  | pgTAP AC-010, `merge-workout` AC-012       |
| Fremder Haushalt oder abgemeldet verschiebt Trainings                                       | Trigger mit Rechten der aufrufenden Person, Haushalt im Filter, RLS                             | pgTAP „foreign“, „signed out“              |
| Jemand hängt über eine geratene Id Fremdes an                                               | gemerkt vom Server, nur für die löschende Person, eine Stunde, ihr Haushalt                     | pgTAP AC-017                               |
| Trigger lässt das Verschieben eines Termins scheitern                                       | Tag außerhalb des Erlaubten wird übersprungen                                                   | pgTAP AC-006                               |
| „Serie löschen“ schiebt Trainings zurück                                                    | Trigger wirkt nur, solange es die Serie gibt                                                    | pgTAP „series goes“                        |
| Trainings gelöscht, Termin nicht                                                            | erst der Termin, dann die Trainings (Entscheidung 14)                                           | `commands-0229` AC-021                     |
| Mit dem Termin geht etwas schon Gemachtes                                                   | Stand wird vor dem Löschen geholt und geprüft; ohne Netz Gemachtes kommt wieder (13)            | `commands-0229` AC-020, AC-033             |
| Termin zieht um, während ein Plan gespeichert wird                                          | Sperre auf Termin bzw. Serie                                                                    | zwei Sitzungen von Hand (Termin)           |
| Wartende oder veraltete Löschung trifft Gemachtes                                           | `delete_planned_workout` (Entscheidung 15)                                                      | pgTAP und `commands-0229` AC-034           |
| „Rückgängig“ öffnet gemachte Sätze                                                          | Entscheidung 16                                                                                 | `merge-workout` und `commands-0229` AC-035 |
| Alte App (v2026.12.19) hakt ohne Netz ab, während der Plan umzieht                          | Akzeptiert: Die Sätze bleiben, das Training steht danach am neuen Tag, auch nach einem Neuladen | –                                          |
| Gemachtes Training bewusst gelöscht, während die Antwort auf Nadjas Speichern verloren ging | Akzeptiert: Ihr Gerät legt es wieder an (`sendTraining`); lieber zu viel als verlorene Sätze    | –                                          |

**Security-Check** (`security-auditor` über den Diff, 23.12.2026): 0 kritisch, 1 hoch, 1 mittel, 2 niedrig, alle
behoben: gemachte Trainings der Partnerin gingen mit dem Termin (Entscheidungen 13 und 14), Trainings gelöscht
bei Abbruch (14), Pläne Ehemaliger wurden beim „Rückgängig“ verschoben, Serien-Termin ohne Sperre. Kein
Mandanten-Leck, keine Rechteausweitung. Ein Deadlock zwischen Verschieben und Speichern ist möglich; das
Gerät sendet dann erneut.

## Umsetzung

- [x] 1. Migration und pgTAP (AC-001, AC-003, AC-005 bis AC-008, AC-010, AC-015 bis AC-017)
- [x] 2. Core: Zusammenführen, Anzeige am Termin, Terminwahl ohne Netz (AC-011, AC-012, AC-029 bis AC-032)
- [x] 3. Api: gemeinsam verschieben, Entfernen mit Trainings, Umhängen, Test-Server (AC-002, AC-004, AC-009,
      AC-012, AC-013, AC-018 bis AC-028)
- [x] 4. App: Hinweise, Frage beim Entfernen, „Ohne Termin“
- [x] Nachweis: `pnpm format:check && pnpm check`, pgTAP, `/security-check`, zwei Browser und Desktop

## Nachweis

- Rot zuerst (Logs in `tmp/sport-3/fix-0229/red/`): pgTAP 16 von 47, core 8 von 20, api 10 von 24 ohne die Regeln der
  Datenbank, nach dem Security-Check 3 von 28. Danach grün: pgTAP 48, core 20, api 28.
- Von Hand in der lokalen Datenbank: Nachtrag für alte Pläne (AC-008, in `begin … rollback`) und ein Plan, der
  gespeichert wird, während sein Termin umzieht (zwei Sitzungen): beide am neuen Tag.
- Browser gegen eigene Dev-Server und die lokale Datenbank, Skript `tmp/sport-3/fix-0229/browser/cases.cjs`:
  Enrico WebKit iPhone 15 (Zuhause und Sport), Nadja Chromium Pixel 7 dunkel, dazu Desktop 1280. Letzter
  Durchgang 34/34:

| Anforderung  | Prüfung                                                                                | Läufe |
| ------------ | -------------------------------------------------------------------------------------- | ----- |
| REQ-001      | Zuhause Mo → Mi, Sport-Kalender → heute, Serien-Termin, Ziehen am Desktop; Rückgängig  | 9/9   |
| REQ-002      | Gemachtes bleibt; Nadja ohne Netz, Enrico verschiebt                                   | 6/6   |
| REQ-003, 004 | Entfernen mit und ohne Trainings, Absagen, Rückgängig; Nadja trainiert dabei ohne Netz | 9/9   |
| REQ-005      | Gemeinsamen Plan verschieben, Hinweis, Rückgängig                                      | 6/6   |
| REQ-006      | Ohne Netz ohne Termin starten, später „Termin wählen“                                  | 4/4   |

- Nur mit Tests geprüft, nicht im Browser: KI-Agent, „Serie bearbeiten“, „Wiederholen“, „Einmalig“, „Serie
  löschen“ und die alte App-Version gegen die neue Datenbank.
