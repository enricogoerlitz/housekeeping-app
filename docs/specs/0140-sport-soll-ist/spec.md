---
status: umgesetzt
datum: 2026-12-11
---

# 0140 — Sport: Planen mit Soll und Ist, Fortschreibung und Einplanen

> **Teilweise ersetzt durch Spec 0148** (Trainingsbuch, 11.12.2026): Soll und Ist (REQ-001,
> REQ-004), „Geplant ↔ gemacht“ unter „Fertig“ (REQ-005), die Fortschreibung (REQ-006, REQ-008) und
> „Einplanen“ unter „Fertig“ (REQ-009) gelten nicht mehr: ein geplanter Satz ist ein Satz mit Werten
> ohne Haken, der Status folgt dem Inhalt. „Steigern um“ (REQ-007) bleibt und treibt „+2,5 kg“ im
> Kopf der Übung; Planen (REQ-002) und „Als Nächstes“ (REQ-010) bleiben.

**Quelle:** Sport-Phase 6, Teil 1 (`tmp/sport-plan/PLAN.md`, Abschnitt 3 „Phase 6“, Abschnitt 2
Punkte 7, 21, 28); Konzept `docs/product/sport/README.md`, Abschnitte 5 (`progression_step`), 6
(„Training anlegen“), 8 („Soll und Ist“, „Woher ein Plan kommt“, „Abarbeiten – Abweichen ist normal“,
„Geplant ↔ gemacht und Fortschreibung“), 15 („Offline im Training“) und 18 (offene Frage 3: Regeln
2,5 / 5 / 1 kg, halten, −10 % nach zweimal verfehlt, je Übung änderbar – Empfehlung angenommen);
Entwürfe `phone-training.png`, `phone-fertig.png`. Enrico, 11.12.2026: Phasen 0–8 freigegeben,
unklare Punkte entscheidet der Agent mit Empfehlung (unten). Baut auf 0111, 0130, 0132, 0135, 0136, 0137. Gesammelt auf `feat/sport` (Skill `sammelzweig`). **Kritischer Pfad:** ja: Migration
(Dokument-Schema, Prüfung in der Datenbank), Sync und Offline-Warteschlange.

## Ziel

Enrico beendet sein Training „Oberkörper“ und sieht sofort, was geplant war und was er gemacht hat
(„Bankdrücken · Soll 3 × 8 · 75 → 8·8·6 bis 77,5“). Die App schlägt fürs nächste Mal vor:
Bankdrücken 77,5 kg, Latzug halten. Mit einem Tipp steht das nächste Training für Freitag am
McFit-Termin, und am Freitag tippt er „Starten“: Alle Sätze stehen als Soll da, ein Tipp hakt einen
Satz wie geplant ab, Halten ändert ihn. Gelöst, wenn das im Keller ohne Netz klappt und Nadja das
geplante Training danach am Termin sieht.

## Nicht-Ziele

- Vorlagen („Oberkörper A“, „Als Vorlage speichern“) und „Wie letztes Mal“ (Phase 6, Teil 2).
- „Für mich übernehmen“, „auch für Nadja“ und „Gemeinsam trainieren“ (Phase 7). Das Datenmodell
  lässt sie zu (ein geplantes Training ist ein ganz normales Dokument einer Person).
- „Nur fürs nächste Mal merken“ ohne Datum (Konzept Abschnitt 8, Punkt 4) und mehrwöchige Pläne.
- Fortschreibung für Laufen, Intervalle und Bouldern (Konzept-Tabelle); hier nur die Erfassungsarten
  der Übungen. Strecke und Versuche werden gehalten.
- KI beim Planen („KI, bau mir einen Plan“).

## Anforderungen

### Geplantes Training

**REQ-001 — Zustand „geplant“ mit Soll-Sätzen.** Ein Training ist „geplant“, „läuft“ oder „fertig“.
Ein geplantes Training hat keinen Start und keine Dauer; sein Tag darf bis ein Jahr in der Zukunft
liegen (und in der Vergangenheit: ein verpasster Plan bleibt geplant). Jeder Satz kann ein **Soll**
tragen – Wiederholungen, Gewicht, Zeit, Strecke, wie die Erfassungsart es braucht – neben dem **Ist**
(die Werte aus Spec 0132). Das Schema in `packages/core` und die Datenbank prüfen dieselben Grenzen.
Offline: offline vollständig.

- AC-001: Angenommen ein Dokument „geplant“ für den Fr 18.12. mit Bankdrücken 3 × Soll 8 × 75 ·
  Wenn es gespeichert wird · Dann nimmt es das Schema (Unit) und die Datenbank (pgTAP) an
- AC-002: Angenommen ein geplantes Dokument mit Start oder Dauer, ein Tag mehr als ein Jahr voraus,
  Soll-Wiederholungen 1000, Soll-Gewicht −5 oder ein Soll als Text · Wenn es gespeichert wird · Dann
  lehnen Schema (Unit) und `save_workout` (pgTAP) es ab
- AC-003: Angenommen ein laufendes oder fertiges Training · Wenn es einen Tag nach morgen bekommt ·
  Dann lehnt die Datenbank ab wie bisher (pgTAP)
- AC-004: Angenommen ein Mitglied eines anderen Haushalts oder abgemeldet · Wenn es ein geplantes
  Training speichert oder liest · Dann lehnt der Server ab Und es sieht nichts (pgTAP)

**REQ-002 — Training planen.** _Ersetzt durch Spec 0150, REQ-001 und REQ-008: Planen im Start-Blatt (Tag nicht heute) und „Nächstes Mal planen“._ „Training planen“ legt bewusst vorher ein geplantes Training an:
Sportart, Name, Tag (heute bis ein Jahr voraus), Person. Danach öffnet seine Seite; dort kommen
Übungen dazu und ein Tipp auf `+` oder einen Satz trägt das **Soll** ein. Zu finden in „Training
starten“ („Für später planen“) und am Termin im Sport-Kalender, mit Tag und Verweis: an künftigen
Terminen „Training planen“, an heutigen „Training starten“ → „Für später planen“. „Bearbeiten“ eines geplanten Trainings zeigt keine Dauer.
Offline: offline vollständig.

- AC-005: Angenommen „Training starten“ · Wenn ich „Für später planen“ wähle, „Krafttraining“,
  „Oberkörper“ und „morgen“ eintrage und „Planen“ tippe · Dann öffnet die Seite „Oberkörper“ mit
  „geplant“ Und das Training steht unter „Als Nächstes“
- AC-006: Angenommen ein geplantes Training „Oberkörper“ ohne Übungen · Wenn ich „Bankdrücken“
  hinzufüge und im Satz „8“ und „75“ eintrage · Dann steht dort ein Satz „8 × 75 Soll“ Und das
  Dokument trägt `targetReps: 8`, `targetWeightKg: 75` ohne Ist
- AC-007: Angenommen der künftige Termin „McFit“ am Fr 18.12. im Sport-Kalender · Wenn ich „Training
  planen“ tippe und „Planen“ · Dann hängt das geplante Training an diesem Termin mit Tag 18.12.
- AC-008: Angenommen ich bin offline · Wenn ich ein Training plane · Dann steht es sofort da mit „Wird
  gesendet“ Und nach dem Netz sieht Nadja es

**REQ-003 — Geplantes Training starten.** „Starten“ (auf seiner Seite, unter „Als Nächstes“, am
Termin, und in „Training starten“ für ein heute oder früher geplantes Training von mir) macht es
„laufend“ ab jetzt mit dem heutigen Tag und öffnet den Trainingsmodus. Jeder Soll-Satz steht dort als
offener Satz mit dem Soll als Wert. Der Verweis auf den Termin bleibt nur, wenn der geplante Tag
heute ist. Läuft schon ein Training von mir, führt „Starten“ hinein und das geplante bleibt geplant
(Spec 0132, Entscheidung 2). Nur meine eigenen geplanten Trainings lassen sich starten. Offline:
offline vollständig.

- AC-009: Angenommen „Oberkörper“ für heute geplant mit Bankdrücken 3 × Soll 8 × 75 · Wenn ich
  „Starten“ tippe · Dann läuft der Trainingsmodus Und Bankdrücken zeigt drei gestrichelte Sätze „8 ×
  75 · Soll“
- AC-010: Angenommen „Oberkörper“ für Freitag am McFit-Termin geplant · Wenn ich es am Donnerstag
  starte · Dann trägt es Donnerstag als Tag Und hängt an keinem Termin mehr (Unit)
- AC-011: Angenommen ein Training von mir läuft · Wenn ich ein geplantes starte · Dann öffnet das
  laufende Und das geplante bleibt „geplant“
- AC-012: Angenommen Nadjas geplantes Training · Wenn Enrico seine Seite öffnet · Dann gibt es kein
  „Starten“ (Unit + e2e)

### Abarbeiten

**REQ-004 — Soll und Ist im Trainingsmodus.** Ein Tipp auf einen offenen Soll-Satz hakt ihn ab wie
geplant (Ist = Soll); Halten öffnet „Satz bearbeiten“ mit dem Soll vorbelegt, gespeichert wird das
Ist. Ein abgehakter Satz, der vom Soll abweicht, zeigt beides: groß das Ist, klein „Soll 8 × 75“;
vorgelesen „Soll 8 × 75 · Ist 7 × 75“. Überspringen, zusätzliche Sätze und Übungen bleiben wie in
Spec 0132. Offline: offline vollständig.

- AC-013: Angenommen der offene Satz „8 × 75 · Soll“ · Wenn ich ihn antippe · Dann ist er abgehakt
  mit 8 × 75 Und zeigt kein „Soll“ mehr
- AC-014: Angenommen der offene Satz „8 × 75 · Soll“ · Wenn ich ihn halte, „7“ eintrage und „Abgehakt“
  speichere · Dann zeigt er „7 × 75“ und klein „Soll 8 × 75“ Und heißt vorgelesen „Satz 1: Soll 8 × 75
  · Ist 7 × 75“
- AC-015: Angenommen ein Satz ohne Soll · Wenn ich ihn ansehe · Dann sieht er aus wie in Spec 0132

### Fertig, Fortschreibung, Einplanen

**REQ-005 — Geplant ↔ gemacht.** „Fertig“ zeigt je Übung: ✓ „wie geplant“, ↑ „mehr“, ↓ „weniger“, ✕
„ausgelassen“ oder ＋ „extra“, mit den Zahlen („Soll 3 × 8 · 75 kg → 8·8·6 · bis 77,5 kg“). Ohne
Soll im Training bleibt die Zusammenfassung von Spec 0132. Offline: offline vollständig.

- AC-016: Angenommen Bankdrücken Soll 3 × 8 · 75, gemacht 3 × 8 mit 75, 75, 77,5 · Wenn ich „Fertig“
  tippe · Dann steht „Bankdrücken“ mit „mehr“ Und „Soll 3 × 8 · 75 kg → 3 × 8 · bis 77,5 kg“ Und
  gemacht 8·8·6 heißt „weniger“ mit „Soll 3 × 8 · 75 kg → 8·8·6 · bis 77,5 kg“ (Unit:
  `planComparison`)
- AC-017: Angenommen Latzug Soll 3 × 12 · 57,5, gemacht 12·10·9 · Wenn ich „Fertig“ tippe · Dann steht
  „weniger“ Und Schulterdrücken genau wie geplant steht mit „wie geplant“ Und eine nicht gemachte
  Übung mit „ausgelassen“ Und eine ungeplante mit „extra“ (Unit)

**REQ-006 — Regeln der Fortschreibung.** Je Übung ein Vorschlag fürs nächste Mal, fest im Code,
ohne KI, aus dem eigenen Verlauf der Person: alle Soll-Sätze gemacht und erreicht → **+ Schritt**;
teilweise erreicht → **halten**; zum zweiten Mal in Folge nicht erreicht → **−10 %** (gerundet auf
den Schritt); ausgelassen → halten. Schritt: Gewicht × Wdh. 2,5 kg, Beine und Kreuzheben 5 kg,
Kurzhantel 1 kg; Wiederholungen +1 Wdh.; Zeit +5 s; Strecke/Zeit und Versuche halten. Eine Übung ohne
Soll (extra) wird mit ihrem Ist wieder vorgeschlagen („wie heute“). Offline: offline vollständig.

- AC-018: Angenommen Bankdrücken Soll 3 × 8 · 75, alle drei 8 × 75 abgehakt · Wenn die Fortschreibung
  rechnet · Dann ist der Vorschlag 3 × 8 · 77,5 mit „+2,5 kg“ (Unit)
- AC-019: Angenommen Kniebeuge (Beine) erreicht · Dann +5 kg Und Kurzhantel-Curls erreicht · Dann +1
  kg Und Kreuzheben (Rücken) erreicht · Dann +5 kg Und Sit-ups (Wiederholungen) erreicht · Dann +1
  Wdh. Und Plank (Zeit) erreicht · Dann +5 s (Unit)
- AC-020: Angenommen Latzug Soll 3 × 12 · 57,5, gemacht 12·10·9, beim letzten Mal erreicht · Dann
  „halten“ mit 3 × 12 · 57,5 Und war es beim letzten Mal auch nicht erreicht · Dann „−10 %“ mit 3 ×
  12 · 52,5 (Unit)
- AC-021: Angenommen eine Übung ohne Soll mit 3 × 12 · 50 gemacht · Dann „wie heute“ 3 × 12 · 50 Und
  eine Übung ohne Soll und ohne abgehakten Satz fällt weg (Unit)
- AC-022: Angenommen eine ausgelassene Übung mit Soll · Dann „halten“ mit dem alten Soll Und sie
  zählt beim nächsten Mal nicht als „nicht erreicht“ (Unit)

**REQ-007 — Schritt und Regel je Übung.** In „Übung bearbeiten“ (Katalog) stehen „Steigern um“ (leer
= Standard der Übung, z. B. „Standard: 2,5 kg“) und „Fortschreibung“: „Steigern“ (die Regeln oben)
oder „Halten“ (immer dasselbe Soll). Beides gilt für alle im Haushalt. Offline: nur online (der
Katalog ist eine Online-Schreibung, Spec 0130).

> Ersetzt durch 0157 (REQ-002: „Steigern um“ und „Fortschreibung“ entfallen mit „+2,5 kg“, die Spalten auch.)

- AC-023: Angenommen Bankdrücken mit „Steigern um“ 1,25 · Wenn es erreicht ist · Dann ist der
  Vorschlag +1,25 kg (Unit)
- AC-024: Angenommen Latzug mit „Halten“ · Wenn es erreicht oder zweimal verfehlt ist · Dann bleibt
  das Soll (Unit)
- AC-025: Angenommen „Steigern um“ 0, −1, 1001 oder Text · Wenn ich speichere · Dann sagt das Feld
  „Zwischen 0,25 und 1000“ Und die Datenbank lehnt den Wert ab (pgTAP)

**REQ-008 — Nächstes Mal.** Unter „Nächstes Mal“ steht je Übung der Vorschlag („3 × 8 · 77,5“) mit
dem Grund („+2,5 kg“, „halten“, „−10 %“, „wie heute“) und `−`/`+`, die das Soll dieses einen
nächsten Mals um den Schritt ändern (nie unter 0). Offline: offline vollständig.

- AC-026: Angenommen der Vorschlag Bankdrücken 3 × 8 · 77,5 · Wenn ich `−` tippe · Dann steht 3 × 8 ·
  75 Und die Katalog-Übung bleibt unverändert
- AC-027: Angenommen Sit-ups 3 × 20 Wdh. · Wenn ich `+` tippe · Dann steht 3 × 21 Wdh. (Unit)

**REQ-009 — Einplanen fürs nächste Mal.** Unter „Nächstes Mal“ steht „Einplanen“ (aus, auf Wunsch
einschalten): Tag vorgewählt ist der nächste Termin derselben Serie („Fr 18.12. · McFit 18:00 · nächster Termin der
Serie“), sonst derselbe Wochentag in einer Woche; ein anderer Tag ist wählbar, und am gewählten Tag
ein passender Termin oder „Ohne Termin“. „Speichern“ beendet das Training und legt ein **zweites**
Training „geplant“ mit den Vorschlägen als Soll an – gleiche Person, Sportart und Name; beides geht
als je ein Dokument durch die Offline-Warteschlange. Offline: offline vollständig.

- AC-028: Angenommen Enricos Training am Di 15.12. an der Serie „McFit“ (Di und Fr) · Wenn er „Fertig“
  und „Speichern“ tippt · Dann ist das Training fertig Und es gibt ein geplantes „Oberkörper“ am Fr
  18.12. am Termin mit Bankdrücken 3 × Soll 8 × 77,5
- AC-029: Angenommen „Einplanen“ aus · Wenn ich speichere · Dann entsteht kein zweites Training
- AC-030: Angenommen ich bin offline · Wenn ich „Speichern“ tippe · Dann stehen beide Trainings sofort
  da mit „Wird gesendet“ Und kommen nach dem Netz beim Server an (Unit der Warteschlange)
- AC-031: Angenommen ein Training ohne Serie am Mi 16.12. · Wenn ich „Fertig“ öffne · Dann ist „Mi
  23.12.“ vorgewählt Und ein McFit-Eintrag an diesem Tag als Termin

### Anzeige

**REQ-010 — Als Nächstes, Liste, Termin.** _Termin: ersetzt durch 0158, REQ-005._ _Teilweise ersetzt durch Spec 0150, REQ-009 und REQ-010: Überfälliges steht unter „Nicht gemacht“, nicht unter „Als Nächstes“._ „Heute“ zeigt „Als Nächstes“: die geplanten Trainings
(Personen-Filter von Spec 0137), früheste zuerst, höchstens fünf, mit „Starten“ für meine von heute
oder früher. „Trainings“ zeigt sie oben unter „Geplant“, nicht in den Monaten. Am Termin stehen sie
in der Liste („Enrico · Oberkörper · geplant“); ist mein geplantes Training dort, heißt der Knopf an
einem heutigen Termin „Mein Training starten“ (startet das geplante), sonst „Mein Training öffnen“.
Geplante zählen nicht in „Zuletzt“, Duell, Serien und Fortschritt. Offline: offline lesend (aus dem
Cache) und Starten offline vollständig.

- AC-032: Angenommen „Oberkörper“ morgen und „Beine“ (Nadja) übermorgen geplant · Wenn ich „Heute“
  öffne · Dann steht „Als Nächstes“ mit „Oberkörper · morgen“ vor „Beine“ Und unter „Zuletzt“ steht
  keins davon
- AC-033: Angenommen „Nur ich“ · Dann steht Nadjas geplantes Training nicht unter „Als Nächstes“
- AC-034: Angenommen ein geplantes Training · Wenn ich „Trainings“ öffne · Dann steht es unter
  „Geplant“ mit „geplant“ in der Zeile und nicht unter dem Monat
- AC-035: Angenommen mein geplantes „Oberkörper“ am heutigen Termin „McFit“ · Wenn ich den Termin
  öffne · Dann steht „Mein Training starten“ Und ein Tipp startet „Oberkörper“ mit seinen Soll-Sätzen
- AC-036: Angenommen nur geplante Trainings · Wenn ich die Woche im Duell ansehe · Dann zählt keins
  (Unit)

## Entscheidungen

1. **Soll im selben Satz.** Ein Satz trägt `targetReps`, `targetWeightKg`, `targetDurationS`,
   `targetDistanceM` neben dem Ist (`reps`, `weightKg`, …). Beim Starten wird das Soll als Ist in den
   offenen Satz kopiert, so bleibt das Abhaken aus Spec 0132 unverändert („Tipp = wie geplant“).
   Grund: ein Satz = Soll und Ist in einer Zeile (Konzept Abschnitt 5), Vergleich ohne Zuordnung.
2. **Dritter Zustand `planned`** statt eigener Tabelle; Tag bis heute + 365 Tage in der App, + 366
   (UTC) in der Datenbank wegen der Zeitzone. Grund: Konzept Abschnitt 8, ein Dokument bleibt ein
   Dokument (ADR-0024). Die Tag-Grenze hängt am heutigen Tag und steht deshalb nicht im
   `WorkoutSchema` (das kennt kein „heute“), sondern in `planDateProblem`, das jedes Planen,
   Bearbeiten und Einplanen prüft.
3. **Starten an einem anderen Tag** nimmt den heutigen Tag und löst den Verweis auf den Termin eines
   anderen Tags. Grund: wie „Nachträglich eintragen“ in Spec 0136 hängt ein Training nur am Termin
   seines Tags.
4. **Schritt und Regel im Katalog**: neue Spalten `exercises.progression_step` (numeric, leer =
   Standard) und `exercises.progression_rule` (`increase` · `hold`, Standard `increase`), statt
   eines Felds im Dokument. Grund: das Konzept führt `progression_step` an der Übung (Abschnitt 5),
   „je Übung einstellbar“ meint die Übung des Haushalts, und eine Einstellung im Dokument müsste von
   Training zu Training weitergetragen werden. Übungen ohne Katalog-Bezug nehmen den Standard.
5. **Standard-Schritt:** Kurzhantel (Name der Übung oder ihres Geräts enthält „kurzhantel“) 1 kg vor
   Beine (erster oder weiterer Körperteil „Beine“) oder Name mit „kreuzheben“ 5 kg, sonst 2,5 kg
   (Gewicht × Wdh.); Wiederholungen 1 Wdh.; Zeit 5 s. Strecke/Zeit und Versuche haben keinen Schritt
   (halten). Grund: Konzept-Tabelle, Katalog kennt Körperteil und Gerät, aber keine Hantelart.
6. **„Erreicht“** heißt: jeder Satz mit Soll ist abgehakt und erreicht jedes Soll (Wdh. ≥, Gewicht
   ≥, Zeit ≥, Strecke ≥). Mindestens ein Soll-Satz abgehakt, aber nicht alles erreicht = „nicht
   erreicht“; kein Soll-Satz abgehakt = „ausgelassen“ (halten, zählt nicht als Fehlversuch).
   „Zweimal in Folge“ vergleicht mit dem letzten **fertigen** Training derselben Person, in dem die
   Übung Soll hatte und nicht ausgelassen war. −10 % nur bei Gewicht × Wdh. mit Gewicht; sonst
   halten. Gerundet auf ein Vielfaches des Schritts, nie unter 0.
7. **Ohne Gewicht** (Körpergewicht bei Gewicht × Wdh.): Steigern heißt +1 Wdh. je Satz.
8. **„Geplant ↔ gemacht“:** wie geplant = alle Soll-Sätze genau erreicht und keine zusätzlichen; mehr
   = erreicht und mindestens ein Wert darüber oder zusätzliche Sätze; weniger = nicht erreicht.
9. **`−`/`+`** ändern nur den Vorschlag dieses Mals, nicht den Katalog (Konzept: „direkt mit −/+
   änderbar“).
10. **Einplanen ist aus, bis man es einschaltet** (Konzept Abschnitt 1: „auf Wunsch gleich im
    Kalender eingeplant“; sonst sammelt jedes Training ungewollt einen Plan an). Eingeschaltet ist der
    Tag vorgewählt: nächster Termin derselben Serie in den nächsten 60 Tagen,
    sonst heute + 7; am gewählten Tag wird der erste passende Sport-Termin vorgewählt (wie
    `linkCandidates` aus Spec 0136), „Ohne Termin“ wählbar. „Fürs nächste Mal merken“ ohne Tag
    kommt nicht (Nicht-Ziel).
11. **Am Termin** heißt der Knopf an künftigen Terminen „Training planen“ (ersetzt Spec 0136,
    Entscheidung 10 „künftige Termine haben keinen Knopf“); hängt mein geplantes Training an einem
    heutigen Termin, startet „Mein Training starten“ dieses. Zuhauses „Training planen“ öffnet Sport
    mit `starten=1` und dort gleich das Planen-Blatt (ersetzt in Spec 0136 AC-017 „`starten=1` vor
    dem Termin öffnet nur das Fenster“; e2e 0136 angepasst).
12. **„Training starten“** zeigt oben meine geplanten Trainings von heute und früher mit „Starten“
    (Konzept Abschnitt 6: „Gibt es für heute schon ein geplantes Training, öffnet „Starten“ dieses“);
    eine Sportart wählen und „Starten“ legt weiter ein neues an.
13. **Starten nur für eigene** geplante Trainings: der Trainingsmodus gehört der Person (Spec 0132);
    für Nadja planen geht über „Training planen“ mit Person, übernehmen kommt in Phase 7.
14. Die Seite eines geplanten Trainings zeigt „geplant“ statt Dauer und „Starten“ als Hauptaktion;
    „Bearbeiten“ öffnet das Blatt ohne Dauer mit Tagen ab heute.
15. Die Fortschreibung rechnet beim Öffnen von „Fertig“ aus dem lokalen Cache; mit Netz oder ohne
    ist das Ergebnis gleich (reine Funktionen in `packages/core/src/sport/plan.ts`).
16. `CACHE_VERSION` steigt (neue Spalten an `exercises`, neuer Zustand an `workouts`).
17. **„Einplanen“ nur mit Vorschlägen:** „Nächstes Mal“ und „Einplanen“ stehen nur bei Sportarten mit
    Übungen und mindestens einer Übung mit Soll oder abgehaktem Satz; Laufen ohne Übungen plant man
    über „Für später planen“.
18. Nach `−`/`+` heißt der Grund „angepasst“ statt „+2,5 kg“, damit die Zahl nicht lügt.
19. Unter „Einplanen“ steht der gewählte Tag mit Termin („Fr 18.12. · Ohne Termin“); die Tages-Chips
    (`DateChips`, auch in Aufgaben) rollen einen vorgewählten Tag außerhalb der Sicht einmal hinein.
20. Ein geplantes Training darf jedes Mitglied ändern und löschen (wie jedes Training, Spec 0111),
    starten nur die Person selbst (Entscheidung 13).
21. Die Schnellstart-Chips auf „Heute“ („zuletzt genutzte Sportarten“) übergehen geplante Trainings.
22. Ein geplantes Training erscheint am Termin, in der Liste der Aktivität und auf seiner Seite mit
    „geplant“; „Im Kalender eintragen“ hängt es an einen Termin seines Tages.

## Daten

- `workouts.status` erlaubt zusätzlich `planned`; `workout_doc_valid` verlangt für `planned` weder
  Start noch Dauer; `workout_exercises_valid` prüft `targetReps` (ganz 0–999), `targetWeightKg`
  (0–1000), `targetDurationS` (ganz 0–86400), `targetDistanceM` (0–100000); `guard_workout` und
  `save_workout` lassen für `planned` den Tag bis Serverdatum + 366 zu. Additiv; jede gespeicherte
  Zeile bleibt gültig.
- `exercises.progression_step numeric` (leer oder 0,25–1000) und `exercises.progression_rule text not
null default 'increase'` (`increase` · `hold`), Grants für insert/update. Additiv.
- `apply_changes`: die Erlaubnisliste von `exercises` nimmt `progression_step` und `progression_rule`
  auf (insert und patch); sonst unverändert gegenüber dem Stand mit `sport_goals` (Spec 0138).
- Gelesen: Trainings und Katalog aus dem Cache. Geschrieben: Trainings über die Warteschlange, der
  Katalog über den Diff-Pfad (online). Keine neuen personenbezogenen Daten.

## Risiken

| Risiko                                                                             | Gegenmaßnahme                                                                                                                                                                                         | Test                                             |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Ein Dokument, das das Gerät annimmt, lehnt der Server ab (oder umgekehrt)          | Gleiche Grenzen in `WorkoutSchema` und `workout_doc_valid`; Tests auf beiden Seiten                                                                                                                   | Unit `workouts.test.ts` AC-002, pgTAP AC-001–003 |
| Ein Gerät mit altem Stand liest `planned` als „fertig“ ohne Dauer                  | Sport sammelt auf `feat/sport`, keine veröffentlichte Version liest Trainings; Cache-Version                                                                                                          | `pnpm check`                                     |
| Geplante Trainings verfälschen Duell, Serien und Bestwerte                         | Auswertung zählt nur `done`; „Zuletzt“ filtert geplante                                                                                                                                               | Unit AC-036                                      |
| Fremder Haushalt oder abgemeldet plant oder liest                                  | RLS und `save_workout` wie Spec 0111 (Mitgliedschaft)                                                                                                                                                 | pgTAP AC-004                                     |
| Fertig speichert das Training, aber nicht den Plan (oder umgekehrt)                | Zwei unabhängige Dokumente, beide in der Warteschlange; ein abgelehnter Plan bleibt sichtbar                                                                                                          | Unit AC-030                                      |
| Falscher Katalogwert für den Schritt                                               | Check in der Datenbank, Prüfung im Blatt                                                                                                                                                              | pgTAP AC-025                                     |
| `apply_changes` wird von 0138/0139 parallel ersetzt und verliert die neuen Spalten | Migration nach 0138/0139 (Zeitstempel), Funktion vom aktuellen Stand inkl. `sport_goals`; pgTAP schreibt beide Spalten über `apply_changes`                                                           | pgTAP AC-023                                     |
| Ein Mitglied startet das geplante Training eines anderen (Entscheidung 13)         | Bewusst nur eine Regel der App: jedes Mitglied darf jedes Training ändern (Spec 0111), der Server erzwingt die Haushaltsgrenze, nicht die Person; keine Rechteausweitung (`/security-check`, Hinweis) | Unit AC-012 (`startPlannedTraining`)             |
| „Fertig“ und „Einplanen“ sind zwei Schreibvorgänge statt einer RPC                 | Bewusst: zwei unabhängige Dokumente, jedes für sich gültig; fällt der Plan weg, bleibt das fertige Training richtig (ADR-0024, letzter Stand je Dokument)                                             | Unit AC-030                                      |

## Umsetzung

- [x] 1. Schema in `packages/core/src/workouts.ts`: `planned`, Soll-Felder, Tag-Grenze (AC-001–003)
- [x] 2. Reine Logik `packages/core/src/sport/plan.ts`: Starten, Soll-Anzeige, Vergleich,
      Fortschreibung, `−`/`+`, Einplanen, „Als Nächstes“ (AC-009–027, AC-028, AC-031, AC-032)
- [x] 3. Migration: `planned`, Soll-Felder, Tag, `progression_step`/`progression_rule`; pgTAP
      (AC-001–004, AC-025)
- [x] 4. `packages/api`: Mapping, Katalog-Felder, `planTraining`, `startPlannedTraining`,
      Cache-Version, Fake-Transport (AC-008, AC-011, AC-030)
- [x] 5. App: Planen-Blatt, Seite, Trainingsmodus-Kacheln, Fertig mit Vergleich, Nächstes Mal,
      Einplanen; Heute „Als Nächstes“, Trainings „Geplant“, Termin-Blatt; Übung bearbeiten
      (AC-005–007, AC-009, AC-012–017, AC-026, AC-028–029, AC-032–035)
- [x] 6. e2e `e2e/rundgang-sport-0140.spec.ts` (Playwright, Desktop und Telefon, lokal über
      `tmp/0140/pw.config.ts` ohne Datenbank-Reset), Simulator hell/dunkel
- [x] 7. Glossar, Konzept-README, Spec-README
- [x] 8. `/security-check`, `spec-auditor`
- [x] Nachweis (unten)

## Nachweis

- **Rot → grün** (Ausgaben in `tmp/0140/red-*.txt` und `green-*.txt`): `workouts.test.ts` 2 rot →
  32 grün; `plan.test.ts` rot (Modul fehlt) → 36 grün, dazu Schritt-Eingabe (3 rot → 39 grün) und
  Termin-Vorwahl/Start am Termin (AC-007, AC-028, AC-031, AC-035: 3 rot → 42 grün);
  `workout-labels` 3 rot → 30 grün; „Zuletzt“ ohne geplante (AC-032) 1 rot → 33 grün; api
  `commands-plan-training.backend.test.ts` 10 rot (`planTraining` fehlt) → grün, Cache-Version 39
  rot → grün; pgTAP `workouts_plan.test.sql` rot (Spalten fehlen) → grün, dazu Schritt und Regel
  über `apply_changes` (AC-023, Tests 33–36) rot → grün. Nach dem Rebase auf 0139: „Fertig“ eines
  Laufs behält die Strecke (Regressionstest, sofort grün).
- **Gesamt** (nach Rebase auf `feat/sport` mit 0138, 0139, 0141, 0145): `pnpm format:check && pnpm
check` grün (core 3 389, api 1 402, ui 2 358, edge 584, foundry 47 Tests); `pnpm exec supabase test db`
  87 Dateien, 3 933 Tests, PASS (ohne Reset, lokale DB per `migration up`); `pnpm build:web`
  exportiert (vor dem Rebase).
- **e2e** (`tmp/0140/pw.config.ts`, Sport-Build Port 8911, Zuhause 8910, ohne Reset): 0140 und
  0145 auf Telefon und Desktop grün, 0132 und 0136 auf dem Telefon grün (16/16 und 4/4). Dafür:
  „Einplanen“ nicht mehr vorgewählt (Entscheidung 10 – vorher legte jedes „Fertig“ in 0132 einen Plan
  an); 0136 erwartet am künftigen Termin „Training planen“ (Entscheidung 11); 0132 wartet nach
  „Zurück“ aus dem Trainingsmodus, bis die Seite gewechselt hat (sonst überholte `router.back()` die
  nächste Adresse – nach 0145 zweimal rot). „Starten“ eines geplanten Trainings liegt bei 390 px
  ganz im Fenster neben dem Stift von 0145.
- **Selbsttest:** Playwright Telefon und Desktop, hell und dunkel (`tmp/0140/shots/`): Planen-Blatt,
  Seite mit Soll, Kacheln „Soll 8 × 75“, Halten zum Abweichen, „Fertig“ mit „Geplant ↔ gemacht“ und
  „Nächstes Mal“, Heute „Als Nächstes“, Trainings „Geplant“, Termin-Blatt, Übung mit Fortschreibung.
  iPhone-18-Pro-Simulator hell und dunkel: Heute, Starten, Kacheln, Halten, Fertig, Trainings.
  Testdaten „Sport0140“ danach gelöscht.
- **`/security-check`:** keine Befunde; ein Hinweis (Starten nur eigener Pläne ist eine Regel der
  App) unter Risiken.
- **`spec-auditor`:** fehlende Tests zu AC-007, AC-028, AC-031, AC-035 ergänzt; REQ-002 (Planen am
  heutigen Termin) und Entscheidung 14 (frühester Tag) nachgezogen; AC-002 dokumentiert.
