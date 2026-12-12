---
status: umgesetzt
datum: 2026-12-11
---

# 0143 — Sport: Für mich kopieren, auch für Nadja, gemeinsam trainieren

> **Teilweise ersetzt durch Spec 0148** (Trainingsbuch, 11.12.2026): Trainingsmodus zu zweit
> (REQ-007) und die Pause je Person (REQ-008) gelten nicht mehr: ein gemeinsames Training zeigt je
> Übung eine Tabelle pro Person, ohne Pausen. „Beenden“ (REQ-009) entfällt, nichts muss beendet
> werden. Das Kopier-Blatt hat nur noch den Knopf „Kopieren“; im ⋯ steht zusätzlich „Für Nadja
> kopieren“.
>
> **Teilweise ersetzt durch Spec 0151** (Gemeinsames Training, 11.12.2026): Wer dazukommt, bekommt
> seine eigenen Werte vom letzten Mal statt einer Kopie mit Gewichten (REQ-006, AC-020, AC-021),
> ohne Herkunft und ohne „Plan folgt“; dazunehmen geht ab heute bei jedem Status, verbunden wird nur
> mit derselben Sportart. Auf der Trainingsseite stehen statt „Gemeinsam mit Nadja“ (REQ-010) der
> Filter „Alle · Enrico · Nadja“ und ⋯ „Nadja dazunehmen“.

**Quelle:** Sport-Phase 7 (`tmp/sport-plan/PLAN.md`, Abschnitt 2 Punkte 18 und 19); Konzept
`docs/product/sport/README.md`, Abschnitte 5 (`group_id`, `copied_from_id`), 8 („Mehrere Trainings am
selben Termin: eigenes, übernehmen, gemeinsam“), 9 (Kalendereintrag mit allen Trainings), 14
(„Gemeinsam trainieren live“) und 18 („Mehrere Trainings je Termin“, „Für beide planen“, offene Frage
6: Kopieren heißt „Für mich kopieren“); Entwurf `phone-gemeinsam.png`. Enrico, 11.12.2026: Phasen
0–8 freigegeben, unklare Punkte entscheidet der Agent mit Empfehlung (unten). Baut auf 0111, 0130,
0131, 0132, 0136, 0140, 0141, 0145. Gesammelt auf `feat/sport` (Skill `sammelzweig`). **Kritischer
Pfad:** ja: Migration (Dokument-Spalten, Prüfung in der Datenbank), Sync und Offline-Warteschlange,
Schreiben in das Training eines anderen Mitglieds.

## Ziel

Enrico und Nadja gehen zusammen zu McFit. Nadja sieht am Termin Enricos geplantes „Oberkörper“ und
tippt „Für mich kopieren“: Sie hat dieselben Übungen und Sätze, aber mit **ihren** Gewichten
(„Bankdrücken 3 × 8 · 35 kg“). Plant Enrico für Freitag, hakt er „Auch für Nadja“ an, und Nadjas Plan
wächst mit seinem mit. Im Studio tippt er „Gemeinsam trainieren“: Der Trainingsmodus zeigt je Übung
eine Zeile pro Person, ein Tipp auf Nadjas Kachel hakt ihren Satz ab, und „Pause Nadja 0:48 – dann
ist Enrico dran“ sagt, wer dran ist. Gelöst, wenn das auf einem Handy im Keller ohne Netz klappt und
danach beide ihr eigenes Training mit eigener Fortschreibung haben.

## Nicht-Ziele

- „Wieder gemeinsam“ beim Einplanen unter „Fertig“ (Konzept Abschnitt 8): „Einplanen“ bleibt wie in
  Spec 0140; gemeinsam planen geht über „Training planen“ mit „Auch für Nadja“.
- Eine gemeinsame Gruppe wieder auflösen („Allein weiter“); wer nicht mehr mitmacht, beendet oder
  löscht sein Training.
- Zusammenführen von Sätzen, wenn zwei Handys **dasselbe** Training gleichzeitig ändern: es bleibt bei
  „der letzte Stand gewinnt“ (ADR-0024).
- Vorlagen und „Wie letztes Mal“ (Spec 0142), Aktionen in Zuhauses Terminfenster (dort führt jede
  Zeile nach Sport, wo die Aktionen stehen).

## Anforderungen

### Daten

**REQ-001 — Gemeinsam und kopiert im Dokument.** Ein Training kann eine Gruppe tragen (`groupId`:
alle Trainings mit derselben Gruppe werden zusammen durchgegangen) und seine Herkunft (`copiedFromId`:
das Training, von dem es kopiert wurde). Eine gespeicherte Gruppe bleibt, auch wenn ein späterer
Stand keine mitbringt; eine Herkunft, die es im Haushalt nicht gibt, wird zu keiner. Schema in
`packages/core` und Datenbank prüfen dasselbe. Offline: offline vollständig.

- AC-001: Angenommen ein Dokument mit `groupId` und `copiedFromId` eines Trainings im Haushalt · Wenn
  es gespeichert wird · Dann nehmen Schema (Unit) und `save_workout` (pgTAP) es an und beide Werte
  stehen in der Zeile
- AC-002: Angenommen ein Training mit Gruppe · Wenn ein Stand ohne Gruppe (`null`) gespeichert wird ·
  Dann bleibt die Gruppe (pgTAP) Und ein Stand mit anderer Gruppe ersetzt sie
- AC-003: Angenommen `groupId` als Zahl, `copiedFromId` „abc“ oder die eigene ID als Herkunft · Wenn
  gespeichert wird · Dann lehnen Schema (Unit) und `save_workout` (pgTAP) ab
- AC-004: Angenommen `copiedFromId` eines Trainings eines anderen Haushalts oder eines unbekannten ·
  Wenn gespeichert wird · Dann steht keine Herkunft in der Zeile (pgTAP)
- AC-005: Angenommen ein Mitglied eines anderen Haushalts oder abgemeldet · Wenn es ein Dokument mit
  Gruppe speichert · Dann lehnt der Server ab (pgTAP)
- AC-006: Angenommen Nadja ändert die Gruppe von Enricos Training · Dann steht sie als „Zuletzt
  geändert von“ (pgTAP `updated_by`)

### Für mich kopieren

**REQ-002 — Kopie mit meinen Gewichten.** Eine Kopie hat dieselbe Sportart, denselben Namen und
dieselben Übungen (Name, Katalog-Bezug, Erfassungsart, Pause) mit gleich vielen Sätzen als **Soll**:
ein abgehakter Satz gibt sein Ist, sonst sein Soll, sonst seine Werte. Das **Gewicht** kommt aus dem
Verlauf der Person: aus ihrem letzten Mal derselben Übung, Satz für Satz (fehlt der Satz, ihr letzter);
hat sie die Übung nie gemacht, bleibt das Gewicht leer. Routen (Spec 0144) kommen als offene Routen
mit (Grad, Farbe, Name; ohne Versuche und Ergebnis). Notiz, Mitschrift, Bilder und Strecke werden
nicht kopiert. Offline: offline vollständig (aus dem Cache).

- AC-007: Angenommen Enricos Bankdrücken 3 × 8 · 75 und Nadjas letztes Bankdrücken 10 × 30, 10 × 35 ·
  Wenn Nadja es kopiert · Dann hat ihre Kopie 3 × Soll 8 mit 30, 35, 35 kg (Unit)
- AC-008: Angenommen Nadja hat „Latzug“ nie gemacht · Wenn sie Enricos Latzug 3 × 12 · 57,5 kopiert ·
  Dann steht 3 × Soll 12 ohne Gewicht (Unit)
- AC-009: Angenommen Enricos fertiges Training mit 8 × 75 abgehakt und einem offenen Satz mit Soll 8 ×
  75 · Dann übernimmt die Kopie das Ist des abgehakten und das Soll des offenen (Unit) Und Notiz und
  Mitschrift nicht Und Enricos Boulder „6A · Blau · Top“ steht bei Nadja als „6A · Blau“ ohne Versuch

**REQ-003 — „Für mich kopieren“.** Auf der Seite eines Trainings einer anderen Person und am Termin
(Sport-Kalender) steht „Für mich kopieren“. Das Blatt zeigt, was kommt („4 Übungen · Gewichte aus
deinem Verlauf“), den Tag (heute bis ein Jahr; vorgewählt der Tag des Trainings, wenn er nicht
vorbei ist, sonst heute) und „Gemeinsam trainieren“ (nur an einem laufenden oder geplanten Training
am gewählten Tag). „Planen“ legt meine geplante Kopie an und öffnet sie; heute heißt der Knopf
„Jetzt starten“ und startet sie, daneben „Nur planen“. Läuft schon ein Training von mir, gibt es nur
„Planen“. Am selben Tag bleibt der Termin des Trainings. Nicht an eigenen Trainings und nicht an
denen Ehemaliger. Offline: offline vollständig.

- AC-010: Angenommen Nadjas Seite von Enricos geplantem „Oberkörper“ am Fr 18.12. · Wenn sie „Für mich
  kopieren“ und „Planen“ tippt · Dann öffnet ihr geplantes „Oberkörper“ am 18.12. am selben Termin
  Und Enricos Training bleibt unverändert
- AC-011: Angenommen Enricos fertiges Training von gestern · Wenn Nadja „Für mich kopieren“ öffnet ·
  Dann ist heute vorgewählt Und „Jetzt starten“ startet ihre Kopie im Trainingsmodus
- AC-012: Angenommen Enricos eigenes Training · Wenn er seine Seite öffnet · Dann gibt es kein „Für
  mich kopieren“ (e2e)
- AC-013: Angenommen ich bin offline · Wenn ich kopiere · Dann steht die Kopie sofort da mit „Wird
  gesendet“ (Unit der Warteschlange)

### Auch für Nadja

**REQ-004 — Beim Planen für andere mit.** Im Blatt „Training planen“ (Spec 0140) steht unter „Person“
je anderem Mitglied „Auch für Nadja“ (aus). Angehakt bekommt Nadja beim Planen ein eigenes geplantes
Training am selben Tag und Termin, als Kopie (REQ-002) und gemeinsam mit meinem. In einem Haushalt
mit einer Person fehlt die Option. Offline: offline vollständig.

> Ersetzt durch 0155 (REQ-005): im Start-Blatt kein „Auch für Nadja“ mehr; „Gemeinsam“ nimmt alle über „Mitmachen“ mit ihren eigenen Werten dazu.

- AC-014: Angenommen Enrico plant „Oberkörper“ für Fr 18.12. mit „Auch für Nadja“ · Wenn er „Planen“
  tippt · Dann gibt es zwei geplante Trainings am 18.12., Enricos und Nadjas, mit derselben Gruppe
- AC-015: Angenommen ein Haushalt mit nur Enrico · Wenn er „Training planen“ öffnet · Dann steht dort
  kein „Auch für“ (e2e)
- AC-016: Angenommen „Person“ ist Nadja · Dann heißt die Option „Auch für Enrico“ (Unit/e2e)

**REQ-005 — Der mitgeplante Plan folgt.** Solange beide geplant sind und Nadja ihren mitgeplanten
Plan nicht selbst umgebaut hat (gleiche Übungen, gleich viele Sätze, gleiche Soll-Werte außer dem
Gewicht), übernimmt er jede Änderung an Übungen und Sätzen meines Plans – mit ihren Gewichten; was
sie an Gewichten eingetragen hat, bleibt. Hat sie umgebaut, bleibt ihr Plan, wie er ist. Offline:
offline vollständig (zwei Dokumente durch die Warteschlange).

- AC-017: Angenommen Enricos leerer Plan mit Nadjas mitgeplantem leeren Plan · Wenn er „Bankdrücken“
  mit Soll 8 × 75 hinzufügt · Dann hat Nadjas Plan Bankdrücken mit Soll 8 und ihrem Gewicht (Unit)
- AC-018: Angenommen Nadja hat in ihrem Plan ein Gewicht auf 32,5 gesetzt · Wenn Enrico einen Satz
  hinzufügt · Dann bleibt ihr 32,5 Und der neue Satz kommt dazu (Unit)
- AC-019: Angenommen Nadja hat „Hip Thrust“ in ihren Plan genommen · Wenn Enrico danach etwas ändert ·
  Dann bleibt Nadjas Plan unverändert (Unit) Und Enricos Plan folgt Nadjas nie

### Gemeinsam trainieren

**REQ-006 — Gemeinsam beginnen.** „Gemeinsam trainieren“ steht auf der Seite eines laufenden oder
geplanten Trainings (meins oder eines anderen) und am Termin. An Nadjas Training: Läuft eins von mir,
werden meins und ihres verbunden; sonst bekommt ihr laufendes Training eine laufende Kopie für mich
ab jetzt, ihr geplantes öffnet „Für mich kopieren“ mit „Gemeinsam trainieren“ an. An meinem Training
wähle ich die Person: Läuft eins von ihr (und meins läuft), werden sie verbunden; sonst bekommt sie
eine Kopie mit ihren Gewichten, laufend ab jetzt bzw. geplant am selben Tag. Nicht im Haushalt mit
einer Person, nicht an fertigen Trainings, nicht wenn alle schon dabei sind. Offline: offline
vollständig.

- AC-020: Angenommen Nadjas laufendes „Beine“ und kein Training von mir · Wenn ich „Gemeinsam
  trainieren“ tippe · Dann läuft meine Kopie mit Nadjas Übungen und meinen Gewichten Und der
  Trainingsmodus zeigt beide
- AC-021: Angenommen mein laufendes „Oberkörper“ · Wenn ich „Gemeinsam trainieren“ und „Nadja“ wähle
  · Dann läuft Nadjas Kopie ab jetzt in derselben Gruppe (Unit)
- AC-022: Angenommen mein laufendes und Nadjas laufendes Training · Wenn ich an ihrem „Gemeinsam
  trainieren“ tippe · Dann haben beide dieselbe Gruppe und keins ist neu (Unit)

**REQ-007 — Trainingsmodus zu zweit.** Ist das Training in einer Gruppe, zeigt der Trainingsmodus im
Kopf „Oberkörper · gemeinsam“ und die Personen mit ihrer Farbe, je Übung eine Karte mit einer Zeile
pro Person (Personenpunkt, ihre Sätze, `+`). Eine Übung, die nur eine Person hat, trägt „nur Nadja“.
Ein Tipp auf eine Kachel hakt den Satz in **deren** Training ab, Halten bearbeitet ihn; „Übung
hinzufügen“ fügt sie allen laufenden hinzu, der Papierkorb entfernt sie bei allen (mit
„Rückgängig“). Was auf dem anderen Handy erfasst wird, erscheint über den Sync. Ein geplantes
Training der Gruppe von heute steht als „Nadjas Training ist geplant“ mit „Starten“ da (startet es
ab jetzt). Offline: offline vollständig.

- AC-023: Angenommen Enricos und Nadjas laufendes Training in einer Gruppe, beide mit Bankdrücken,
  nur Nadja mit „Hip Thrust“ · Wenn ich den Trainingsmodus öffne · Dann steht Bankdrücken mit zwei
  Zeilen Und „Hip Thrust“ mit „nur Nadja“ (Unit `groupExerciseCards` + e2e)
- AC-024: Angenommen die Gruppenansicht auf Enricos Handy · Wenn er Nadjas offenen Satz antippt · Dann
  ist er in Nadjas Training abgehakt Und Enricos Training ist unverändert (e2e)
- AC-025: Angenommen Nadja hakt auf ihrem Handy einen Satz ab · Wenn der Sync läuft · Dann zeigt
  Enricos Gruppenansicht ihn abgehakt (e2e mit zwei Seiten)
- AC-026: Angenommen ich bin offline · Wenn ich für Nadja und mich je einen Satz abhake · Dann gehen
  beide Dokumente durch die Warteschlange Und kommen nach dem Netz an (Unit der Warteschlange)

**REQ-008 — Pause je Person.** Ein abgehakter Satz startet die Pause **dieser Person** (Spec 0131,
Pause der Übung wie bisher). Im Trainingsmodus steht je laufender Pause „Pause Nadja 0:48“; ruht nur
eine von zwei Personen, steht dahinter „– dann ist Enrico dran“. Meine Pause bleibt der Timer von
Spec 0131 (Leiste, Vollbild), die der anderen laufen daneben auf diesem Gerät, auch nach dem Neuladen.
Offline: offline vollständig (nur auf dem Gerät).

- AC-027: Angenommen Nadjas Pause läuft noch 48 s und Enrico ruht nicht · Dann heißt es „Pause Nadja
  0:48 – dann ist Enrico dran“ (Unit)
- AC-028: Angenommen beide Pausen laufen · Dann stehen „Pause Nadja 0:48“ und „Pause Enrico 1:10“,
  kürzere zuerst, ohne „dann ist“ (Unit)
- AC-029: Angenommen ich hake Nadjas Satz ab · Dann startet ihre Pause Und meine laufende Pause bleibt
  (e2e)

**REQ-009 — Beenden.** „Fertig“ beendet das eigene Training wie bisher (eigenes Geplant ↔ gemacht,
eigene Fortschreibung, eigenes Einplanen). Laufen andere Trainings der Gruppe, steht je Person
„Nadjas Training auch beenden“: an, wenn zuletzt ich ihr Training geändert habe (ich habe für sie
erfasst), sonst aus. Angehakt endet ihres mit ihrer Dauer bis zum letzten Satz (sonst bis jetzt) und
ihrer Notiz. Offline: offline vollständig.

- AC-030: Angenommen ich habe für Nadja erfasst · Wenn ich „Fertig“ öffne · Dann ist „Nadjas Training
  auch beenden“ an Und „Speichern“ beendet beide (Unit `finishPartner` + e2e)
- AC-031: Angenommen Nadja erfasst auf ihrem Handy · Wenn ich „Fertig“ öffne · Dann ist der Schalter
  aus Und ihr Training läuft nach dem Speichern weiter

### Anzeige und Glocke

**REQ-010 — Gemeinsam sichtbar.** Die Seite eines Trainings in einer Gruppe zeigt „Gemeinsam mit
Nadja“ mit Sprung zu ihrem Training; am Termin trägt die Zeile „· gemeinsam“. Am Termin im
Sport-Kalender stehen unter jedem Training einer anderen Person „Für mich kopieren“ und (laufend oder
geplant) „Gemeinsam trainieren“. Offline: offline lesend (aus dem Cache), die Aktionen offline
vollständig.

- AC-032: Angenommen Nadjas „Beine · läuft“ am heutigen McFit-Termin · Wenn ich den Termin öffne ·
  Dann stehen „Nadja · Beine · läuft“, „Für mich kopieren“ und „Gemeinsam trainieren“ (e2e)
- AC-033: Angenommen mein Training ist mit Nadjas verbunden · Dann steht auf meiner Seite „Gemeinsam
  mit Nadja“ Und am Termin „Enrico · Oberkörper · läuft · gemeinsam“ (Unit Label + e2e)

**REQ-011 — „Für dich geplant“ in der Glocke.** Hat jemand anderes ein geplantes Training für mich
angelegt oder zuletzt geändert, steht in Sports Glocke „Enrico hat für dich geplant“ mit „Oberkörper
· Fr 18.12.“; ein Tipp öffnet das Training. Gilt für Pläne ab heute, bis ich sie bestätige oder
selbst ändere. Offline: offline lesend.

- AC-034: Angenommen Enrico plant mit „Auch für Nadja“ · Wenn Nadja Sport öffnet · Dann steht „Enrico
  hat für dich geplant“ Und ein Tipp öffnet `/sport/trainings/<id>` (Unit `sportNotices`)
- AC-035: Angenommen ein eigener Plan, ein Plan von gestern oder ein von mir zuletzt geänderter · Dann
  keine Mitteilung (Unit)

## Entscheidungen

1. **Zwei Spalten statt Felder im JSON:** `workouts.group_id` und `workouts.copied_from_id` (uuid,
   leer erlaubt), wie `plan_entry_id`. Grund: Zeilen-Felder sind Spalten (Spec 0136), das JSON hält
   nur Übungen; keine Tabelle für Gruppen (Konzept Abschnitt 5).
2. **Gruppe „klebt“:** `save_workout` behält eine gespeicherte Gruppe, wenn der Stand `null`
   bringt; ein anderer Wert ersetzt sie. Grund: verbindet Enricos Handy Nadjas Training, während ihr
   Handy noch den alten Stand ohne Gruppe sendet, ginge die Verbindung sonst verloren (letzter Stand
   gewinnt, ADR-0024). Folge: auflösen geht nicht (Nicht-Ziel). Herkunft genauso.
3. **Herkunft nur im Haushalt:** eine `copied_from_id`, die kein Training dieses Haushalts ist, wird
   leer gespeichert (wie Termin-Verweise, Spec 0136); kein Fremdschlüssel, damit Löschen der Quelle
   nichts ändert. Ein Training ist nie seine eigene Kopie.
4. **„Ihre Gewichte“** = das Ist ihres letzten Mals derselben Übung (`lastTimeOf`), Satz für Satz,
   fehlt der Satz ihr letzter; nie gehabt → leer (Konzept Abschnitt 8: „hat sie die Übung noch nie
   gemacht, bleibt das Gewicht leer“). Nicht die Fortschreibung: die rechnet nur „Fertig“ aus einem
   eigenen Soll, eine Kopie hat für sie noch keins. Wdh., Zeit und Strecke kommen aus der Quelle.
5. **Kopie geplant oder gestartet:** „Für mich kopieren“ plant standardmäßig; „Jetzt starten“ nur
   heute und nur ohne laufendes eigenes Training (eins je Person, Spec 0132).
6. **„Auch für Nadja“ legt ihren Plan sofort an und lässt ihn folgen** (REQ-005), weil das Blatt
   „Training planen“ ohne Übungen anlegt (Spec 0140) und sie erst auf der Seite dazukommen. Folgen
   nur vom Original zur Kopie (`copiedFromId`) derselben Gruppe, solange beide geplant sind und die
   Kopie im Aufbau gleich ist; sonst wäre „nur Nadja“ im Plan unmöglich.
7. **Gemeinsam am eigenen Training verbinden statt kopieren**, wenn die andere Person schon ein
   laufendes hat: zwei Trainings bleiben zwei (Konzept: „beide haben weiter ihr eigenes“).
8. **Für andere erfassen ist erlaubt** (alle im Haushalt dürfen alles, Spec 0111); der Server prüft
   die Haushaltsgrenze und dass die Person Mitglied ist, nicht wer schreibt. In der Gruppe darf ich
   auch das geplante Training der anderen Person starten (ersetzt für Gruppen Spec 0140,
   Entscheidung 13 „Starten nur für eigene“), damit ein Handy für beide reicht.
9. **Gruppenansicht:** Reihenfolge meiner Übungen, dann die übrigen der anderen; gleiche Übung =
   gleicher Katalog-Bezug, sonst gleicher Name (`sameExercise`). „Übung hinzufügen“ für alle, weil
   „nur ich“ über das eigene Handy oder die eigene Seite geht. „Letztes Mal“ steht in der
   Gruppenansicht nicht (Platz; je Person auf der eigenen Seite).
10. **Pausen der anderen nur auf dem erfassenden Gerät**, in den Geräte-Einstellungen
    (`timerRests`, höchstens 8): ein Timer ist Gerätezustand (Spec 0131, REQ-006), nicht synchron.
11. **Beenden einzeln, beide auf Wunsch:** jeder bekommt sein eigenes „Fertig“; der Schalter für die
    anderen ist an, wenn ich ihr Training zuletzt geändert habe (`updatedBy`, sonst ein noch nicht
    gesendeter Stand von diesem Gerät). Ihre Dauer wie „Fertig um …“ (Spec 0132, REQ-011).
12. **Glocke ja** (Spec 0141): Wer für mich plant, verändert meinen Plan – ohne Mitteilung sähe Nadja
    es nur zufällig unter „Als Nächstes“. Schlüssel `plannedforme:<id>:<Tag>`; weg mit Bestätigen oder
    sobald sie den Plan selbst ändert.
13. **„Für mich kopieren“ ersetzt „Für mich übernehmen“** (Konzept, offene Frage 6, entschieden).
14. `CACHE_VERSION` steigt auf 42 (neue Spalten in `workouts`; 40 hat Spec 0144, 41 Spec 0142).
15. **Routen beim Kopieren** (Spec 0144): Grad, Farbe und Name kommen mit, Versuche und Ergebnis nicht
    – sie sind das Ist der anderen Person, die Kopie ist ein Plan. Routen folgen beim Mitplanen
    (REQ-005) nicht; das Folgen betrifft Übungen und Sätze.
16. **Die Gruppe eines Trainings ist seine `groupId`, sonst seine eigene ID** (`workoutGroupKey`):
    Wer dazukommt (Kopie mit „Gemeinsam trainieren“, „Auch für Nadja“, Verbinden zweier laufender
    Trainings), trägt sie in **sein eigenes** Training ein; das Training der anderen Person wird
    dafür nie geschrieben. Grund: im Selbsttest überschrieb das Verbinden Nadjas Training mit dem
    älteren Stand auf Enricos Handy, ihre gerade erfassten Übungen waren weg (ADR-0024, letzter Stand
    gewinnt). Folge: bei drei Personen wechselt beim Verbinden nur das eigene Training die Gruppe.
17. **Ein Satz-Countdown (Spec 0144) je Gerät:** tippt Enrico eine Zeit-Kachel von Nadja an, läuft er
    als Timer des Geräts (wie bisher), danach ihre Pause dort. Die Pausen der anderen
    (`timerRests`) sind still; Töne und Vollbild hat nur der Timer von Spec 0131.

## Daten

- `workouts.group_id uuid` und `workouts.copied_from_id uuid` (leer erlaubt), Check
  `copied_from_id <> id`, Index auf `(household_id, group_id)`; Grants insert/update für beide.
  `save_workout` nimmt `group_id`/`copied_from_id` (Text oder null) auf, behält bei null die
  gespeicherten (Entscheidung 2), prüft die Herkunft im Haushalt; `guard_workout` setzt `updated_by`
  auch bei geänderter Gruppe oder Herkunft. Additiv; jede gespeicherte Zeile bleibt gültig.
- Gelesen: Trainings aus dem Cache. Geschrieben: Trainings über die Warteschlange, auch das einer
  anderen Person im Haushalt. Geräte-Einstellung `timerRests` (Pausen anderer). Keine neuen
  personenbezogenen Daten.

## Risiken

| Risiko                                                                    | Gegenmaßnahme                                                                                                                   | Test                            |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Gerät nimmt `groupId`/`copiedFromId` an, Server lehnt ab (oder umgekehrt) | Gleiche Regeln in `WorkoutSchema` und `save_workout` (uuid oder null, nicht die eigene ID)                                      | Unit AC-003, pgTAP AC-001–003   |
| Ein Mitglied schreibt in das Training eines anderen                       | Gewollt (Entscheidung 8); RLS und `save_workout` erzwingen Haushalt und Mitgliedschaft; „Zuletzt geändert von“ zeigt es         | pgTAP AC-005, AC-006            |
| Fremder Haushalt oder abgemeldet setzt eine Gruppe                        | `save_workout` prüft Anmeldung und Mitgliedschaft vor allem anderen                                                             | pgTAP AC-005                    |
| Herkunft zeigt in einen fremden Haushalt                                  | Wird leer gespeichert (Entscheidung 3); verrät nichts, weil nichts darüber gelesen wird                                         | pgTAP AC-004                    |
| Ein alter Stand eines Handys löst die Gruppe                              | Gruppe klebt (Entscheidung 2)                                                                                                   | pgTAP AC-002                    |
| Zwei Handys ändern dasselbe Training gleichzeitig, ein Satz geht verloren | Bewusst ADR-0024; im Normalfall erfasst jeder sein eigenes oder ein Handy beide; Nicht-Ziel                                     | –                               |
| Für beide erfassen offline: ein Dokument kommt an, das andere nicht       | Zwei unabhängige Dokumente in der Warteschlange, jedes für sich gültig; ein abgelehntes bleibt mit „Nicht gespeichert“ sichtbar | Unit AC-026                     |
| Verbinden überschreibt Nadjas noch nicht angekommene Sätze                | Verbinden schreibt nur das eigene Training (Entscheidung 16)                                                                    | Unit API AC-020–022             |
| Direkter Tabellenzugriff umgeht `save_workout` (Security-Check, niedrig)  | `guard_workout` prüft dieselbe uuid-Form wie Zod für `group_id` und leert eine Herkunft außerhalb des Haushalts                 | pgTAP `workouts_together` 27–30 |
| „Plan folgt“ überschreibt Nadjas eigene Änderung                          | Folgen nur bei gleichem Aufbau; ihre Gewichte bleiben; nie von der Kopie zum Original                                           | Unit AC-017–019                 |

## Umsetzung

- [x] 1. Schema `groupId`, `copiedFromId` in `packages/core/src/workouts.ts` (AC-001, AC-003)
- [x] 2. Reine Logik `packages/core/src/sport/together.ts`: Kopie mit Gewichten, Folgen,
      Gruppenkarten, Pausenzeile, Partner beenden; Label „gemeinsam“; Glocke (AC-007–009, AC-016–019,
      AC-021–023, AC-027–028, AC-030–031, AC-033–035)
- [x] 3. Migration und pgTAP `workouts_together.test.sql` (AC-001–006)
- [x] 4. `packages/api`: Mapping, Warteschlange, Fake-Transport, `copyTraining`, `trainTogether`,
      `planTraining` mit „auch für“, Folgen in `changeTraining`, `finishTrainingAndPlan` mit Partnern,
      Cache-Version (AC-013, AC-014, AC-020–022, AC-026, AC-030)
- [x] 5. App: Blatt „Für mich kopieren“, „Gemeinsam trainieren“, Planen-Blatt „Auch für“, Seite,
      Termin, Trainingsmodus zu zweit, Pausen je Person, „Fertig“ mit Partnern, Glocke
- [x] 6. e2e `e2e/rundgang-sport-0143.spec.ts` (lokal über `tmp/0143/pw.config.ts` ohne Reset),
      Selbsttest Playwright und Simulator hell/dunkel
- [x] 7. Glossar, Konzept-README, Spec-README
- [x] 8. `/security-check`, `spec-auditor`
- [x] Nachweis (unten)

## Nachweis

- **Rot zuerst:** core Schema (4 rot), `together.test.ts` (Modul fehlte; dann Pausen je Person 13
  rot, Gruppenschlüssel 7 rot), Glocke/Label (4 rot), Routen in der Kopie (2 rot), ui `PersonBadge`
  (4 rot), api Cache-Version und `commands-together` (1, dann 19 rot für Entscheidung 16), pgTAP
  `workouts_together` (Spalten fehlten; nach dem Security-Check 4 rot). Ausgaben in
  `tmp/0143/red-*.txt`.
- **Grün:** core `together` 24/24, api `commands-together` 14/14, `mapping` 41/41, pgTAP
  `workouts_together` 30/30, alle `workouts*`. Zwei fremde Rote im gemeinsamen lokalen Stand
  (`manage_household` 55, `sync_pull` 4) kommen von `saved_prompt_pins` eines anderen Zweigs, nicht von 0143.
- **Gesamt:** nach dem Rebase auf 0142 `pnpm format:check && pnpm check` 20/20 grün (davor zwei
  Zeit-Tests der Fotos, Spec 0071, nur unter Last mit parallelem e2e rot, allein grün).
- **e2e** gegen den Sport-Server 8931 ohne Reset (`tmp/0143/pw.config.ts`, eigener Haushalt
  „Sport0143 Zuhause“, danach gelöscht): Rechner und Telefon je 2/2 grün.
- **Selbsttest:** Playwright Rechner hell und Telefon dunkel (Gruppenansicht, Termin mit
  „Für mich kopieren“/„Gemeinsam trainieren“, Kopier-Blatt, Seite „Gemeinsam mit Nadja“, „Fertig“ mit
  Schalter); iPhone-Air-Simulator hell und dunkel (zwei Pausen „Pause Nadja“/„Pause Enrico“
  nebeneinander, Termin „· gemeinsam“).
- **Prüfungen:** `security-auditor`: zwei niedrige Befunde (Herkunft und Gruppen-uuid bei direktem
  Tabellenzugriff), behoben mit `20261211100814_workouts_together_guard.sql`. `spec-auditor`:
  Rundweg-Test ohne `routes` (behoben), REQ-006 an Nadjas Plan bei laufendem eigenen Training
  (behoben: verbindet jetzt), AC-029 „meine Pause bleibt“ (jetzt im e2e).
- **Offen:** AC-011 (heute vorgewählt) nur im e2e über „Jetzt starten“ geprüft, kein eigener
  Unit-Test; AC-015 (Nadja ändert ihren Plan, meiner bleibt) ohne e2e, nur Unit AC-018/019. Über die
  Spec hinaus: „Gemeinsam trainieren“ auch als Knopf im Trainingsmodus (REQ-006 nennt nur Seite und
  Termin) und `useTrainingChange`/`ExerciseSets` als geteilte Bausteine für die Gruppenansicht.
