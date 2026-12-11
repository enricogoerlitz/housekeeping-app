---
status: umgesetzt
datum: 2026-12-11
---

# 0135 — Sport: Mitschrift mit Erkennung und KI

> **Teilweise ersetzt durch Spec 0149** (Mitschrift unten, 11.12.2026): Das Blatt „Aus der
> Mitschrift“ mit `−`/`+` und „N Zeilen eintragen“ (REQ-003), die Zeilen mit „✓ “ (REQ-004), das
> Lernen des Alias (AC-011) und die Mitschrift oben auf der Seite (REQ-009) gelten nicht mehr.
> „Eintragen“ schreibt direkt ins Training, mit Rückgängig. Weiter gelten Erkennung, Zuordnung, KI
> und Bilder.

**Quelle:** Sport-Phase 4, Teil 1 (Konzept `docs/product/sport/README.md`, Abschnitt 6 „Mitschrift →
Vorschlag (KI)“, Abschnitt 13 Weg 1 „Screenshots + KI“, Abschnitt 15 Wiederverwendung, KI Zeile 9
und „Offline im Training“, Abschnitt 16 „übernommene Screenshots bleiben nur in kleiner Fassung“,
Abschnitt 18 offene Fragen 1 und 6 mit den Empfehlungen entschieden: das Feld heißt „Mitschrift“,
das Übernehmen ihres Textes „Eintragen“). Entwurf `bilder/phone-vorschlag.png`. Enrico, 11.12.2026:
Phasen 0–8 freigegeben. Baut auf 0111 (Dokument, Offline-Warteschlange), 0130 (Katalog mit Aliasen)
und 0132 (Trainingsmodus, Mitschrift als Text, Einheiten). Gesammelt auf `feat/sport` (Skill
`sammelzweig`). **Kritischer Pfad:** ja: Edge Function mit KI, Bilder der Nutzer im Speicher,
Migration und Sync des Trainings.

## Ziel

Im Studio tippe oder diktiere ich nebenbei „bank 3x8 75“ in die Mitschrift, hänge Screenshots aus
Apple Fitness oder ein Foto vom Trainingsplan an und tippe „Eintragen“. Die App macht daraus Übungen
mit Sätzen, ich prüfe und ändere sie in einem Blatt und trage sie mit einem Tipp ins Training ein.
Übliche Zeilen versteht die App selbst, auch im Keller ohne Netz; den Rest und die Bilder liest die
KI. Gelöst, wenn Enrico im Flugmodus „Bankdrücken 3x8 75“ und „Kniebeuge 80kg 5/5/5“ einträgt und
beide Übungen mit ihren Sätzen im Training stehen, und er danach online zwei Screenshots eines Laufs
anhängt und Dauer und Notiz übernimmt.

## Nicht-Ziele

- Laufen und Strecken als eigene Erfassungsform mit Distanz, Pace, Abschnitten (eigene Spec der
  Läufe, Sport-Phase 4). Ein Lauf aus einem Screenshot setzt hier nur Dauer und Notiz (REQ-007).
- Soll-Werte, „wie geplant“, geplante Übungen verstehen (Phase 6), Bouldern mit „blau top 3“.
- Die KI automatisch starten, sobald wieder Netz da ist; Bilder ohne „Eintragen“ hochladen.
- Suche nach Bedeutung für Übungsnamen (ADR-0022); Apple Health direkt lesen.
- Gespeicherte Bilder eines Trainings einzeln löschen oder groß ansehen.

## Anforderungen

### Erkennen und zuordnen

**REQ-001 — Eigene Erkennung.** Die App liest jede neue Zeile der Mitschrift selbst (reine Logik in
`packages/core/src/sport/`): Name vorne, dann Sätze als „3x8“, „3×8“, „3 x 8“ (Sätze × Wdh.),
„3x8x75“, Gewicht als „75“, „75kg“, „77,5“, „20er“, „@ 40“, „à 60“, Wiederholungen als „5/5/5“ oder
„10 12 12“, Zeit als „45s“, „45 sek“, „2 min“, „1:30“, Strecke als „2000m“ oder „2,5 km“; mehrere
Gruppen mit „,“ oder „;“ („bank 2x8 75, 1x6 77,5“). Eine Zeile mit etwas, das die Regeln nicht
kennen, gilt als nicht erkannt und geht an die KI (REQ-005). Zeilen, die mit „✓“ beginnen, sind schon
eingetragen und werden nicht mehr gelesen. Offline: offline vollständig.

- AC-001: Angenommen die Zeile „Bankdrücken 3x8 75“ · Wenn sie erkannt wird · Dann ist es
  „Bankdrücken“ mit drei Sätzen 8 × 75 kg (Unit)
- AC-002: Angenommen die Zeile „Kniebeuge 80kg 5/5/5“ · Wenn sie erkannt wird · Dann ist es
  „Kniebeuge“ mit drei Sätzen 5 × 80 kg (Unit)
- AC-003: Angenommen die Zeile „Plank 3x45s“ · Wenn sie erkannt wird · Dann ist es „Plank“ mit drei
  Sätzen zu 45 s (Unit)
- AC-004: Angenommen die Zeile „Rudern 10 12 12 @ 40“ · Wenn sie erkannt wird · Dann ist es
  „Rudern“ mit 10, 12 und 12 Wdh. zu je 40 kg (Unit)
- AC-005: Angenommen die Zeilen „bank 2x8 75, 1x6 77,5“, „schulter 2x10 20er“, „Klimmzüge 3x10“,
  „Rudergerät 2000m 8:10“ und „bank 8x77,5“ · Wenn sie erkannt werden · Dann sind es 8 × 75, 8 × 75,
  6 × 77,5 kg; 2 × 10 × 20 kg; 3 × 10 Wdh.; 2 000 m in 8:10; 8 × 77,5 kg (Unit)
- AC-006: Angenommen die Zeilen „bank wie geplant, letzter nur 6“, „Schulter zwickt“, „3x8 75“ und
  „bank 3x8 1200“ · Wenn sie erkannt werden · Dann ist keine davon erkannt (Unit)
- AC-007: Angenommen die Mitschrift „✓ bank 3x8 75“ und „rudern 3x12 50“ · Wenn neue Zeilen gesucht
  werden · Dann ist nur „rudern 3x12 50“ neu (Unit)

**REQ-002 — Zuordnung zum Katalog.** Jede erkannte oder von der KI gelesene Übung wird über Namen und
Aliase der Übungen des Haushalts gesucht (Suchen-oder-anlegen-Regel, Spec 0130) und über die Übungen
dieses Trainings: gleicher Name oder Alias → „bekannt“ („„rudern“ → Rudern am Kabel“); ähnlich
geschrieben oder Teil eines Namens → „Meintest du …?“ mit höchstens zwei Vorschlägen, der erste ist
gewählt; sonst „+ „Name“ anlegen“ mit der Erfassungsart aus den Werten. Wähle ich einen Vorschlag für
ein anderes Wort, lernt die Übung es als Alias. Offline: offline vollständig (anlegen im Katalog und
Alias lernen brauchen Netz; offline kommt die neue Übung nur ins Training, Spec 0132, Entscheidung 10).

- AC-008: Angenommen der Katalog mit „Rudern am Kabel“ (Alias „rudern“) · Wenn „rudern 3x12 50“
  zugeordnet wird · Dann ist es „Rudern am Kabel“, „bekannt“, mit „„rudern“ → Rudern am Kabel“
- AC-009: Angenommen der Katalog mit „Kniebeuge“ · Wenn „Kniebeugn 3x5 80“ zugeordnet wird · Dann
  steht „Meintest du:“ mit „Kniebeuge“ gewählt (Unit)
- AC-010: Angenommen kein Katalog-Eintrag passt zu „Landmine Press“ · Wenn „Landmine Press 3x10 30“
  zugeordnet wird · Dann steht „+ „Landmine Press“ anlegen · Gewicht × Wdh.“ gewählt (Unit)
- AC-011: Angenommen online, „Kniebeugn“ wurde „Kniebeuge“ zugeordnet · Wenn ich eintrage · Dann hat
  „Kniebeuge“ den Alias „Kniebeugn“
- AC-012: Angenommen „Bankdrücken“ steht schon im Training · Wenn „bank 1x6 77,5“ eingetragen wird ·
  Dann bekommt diese Übung einen Satz mehr und es gibt keine zweite Karte (Unit)

### Vorschlag und Eintragen

**REQ-003 — „Eintragen“ öffnet den Vorschlag.** Unter der Mitschrift stehen Diktat, „Bild anhängen“
und der Hauptknopf „2 Zeilen eintragen“ (bzw. „1 Bild eintragen“, „2 Zeilen, 1 Bild eintragen“),
aus, solange nichts Neues da ist. Er öffnet das Blatt „Aus der Mitschrift“ (Entwurf
`phone-vorschlag.png`): „Abbrechen“, Titel, „Eintragen“ oben rechts; darunter „2 Zeilen → 2
Übungen, 5 Sätze. Antippen zum Ändern.“; je Übung Name, Körperteil und „bekannt“ oder „Neu?“, die
Zuordnung, und je Satz `−`/`+` für die Werte der Erfassungsart und ✓ zum Abwählen; unten „Eingetragene
Zeilen werden in der Mitschrift durchgestrichen und nicht noch einmal gelesen. Die Mitschrift selbst
bleibt.“ Offline: offline vollständig (der Teil der eigenen Erkennung).

- AC-013: Angenommen die Mitschrift „rudern 3x12 50“ und „bank 2x8 75“ · Wenn ich hinsehe · Dann
  heißt der Knopf „2 Zeilen eintragen“ Und ein Tipp öffnet „Aus der Mitschrift“ mit „2 Zeilen → 2
  Übungen, 5 Sätze. Antippen zum Ändern.“
- AC-014: Angenommen im Vorschlag „Satz 1“ von „Rudern am Kabel“ mit 12 × 50 kg · Wenn ich beim
  Gewicht `+` und bei den Wdh. `−` tippe · Dann steht 11 × 52,5 kg (Schritte 1 Wdh., 2,5 kg, 5 s,
  100 m; nie unter 0) (Unit für die Schritte)
- AC-015: Angenommen der Vorschlag · Wenn ich ✓ bei „Satz 3“ abwähle · Dann steht oben „… 4 Sätze“
  Und „Satz 3“ kommt nicht ins Training
- AC-016: Angenommen die Mitschrift nur mit „✓ bank 3x8 75“ oder leer · Wenn ich hinsehe · Dann ist
  „Eintragen“ aus

**REQ-004 — Eintragen ins Training.** „Eintragen“ im Blatt schreibt die gewählten Sätze als
abgehakte Sätze (Abhak-Zeit = jetzt) in das Training, an die vorhandene Übung oder als neue Übung am
Ende, und setzt vor jede gelesene Zeile der Mitschrift „✓ “; alles als ein neuer Stand des Dokuments
über die Offline-Warteschlange (ADR-0024). Außerhalb des Bearbeitens zeigt die Mitschrift eingetragene
Zeilen durchgestrichen und blass; im Feld steht das „✓“, und wer es löscht, lässt die Zeile noch
einmal lesen. „Abbrechen“ ändert nichts. Offline: offline vollständig.

- AC-017: Angenommen offline, die Mitschrift „Bankdrücken 3x8 75“ und „Kniebeuge 80kg 5/5/5“ · Wenn
  ich „2 Zeilen eintragen“ und im Blatt „Eintragen“ tippe · Dann stehen „Bankdrücken“ mit 3 abgehakten
  Sätzen 8 × 75 und „Kniebeuge“ mit 3 × 5 × 80 im Training Und beide Zeilen sind durchgestrichen Und
  der Knopf ist aus Und nach dem Netz sieht Nadja diesen Stand
- AC-018: Angenommen das Blatt „Aus der Mitschrift“ · Wenn ich „Abbrechen“ tippe · Dann ändert sich
  weder das Training noch die Mitschrift
- AC-019: Angenommen ein Training mit 50 Übungen · Wenn ein Vorschlag mit einer neuen Übung
  eingetragen wird · Dann bleibt es bei 50 Übungen und die übrigen Werte kommen hinzu (Unit)

### KI und Bilder

**REQ-005 — KI für den Rest.** Nicht erkannte Zeilen und neue Bilder gehen mit „Eintragen“ in einem
Aufruf an die Edge Function `ai-workout-capture`, zusammen mit der Sportart, den Übungen des Trainings
(als Daten) und dem Übungskatalog des Haushalts mit Aliasen (liest der Server mit den Rechten der
Person); die Antwort ist ein festes Schema (Übungen mit Sätzen, Lauf-Werte, Notiz) und kommt in
denselben Vorschlag, mit „KI“ an der Übung. Während die KI liest, zeigt das Blatt „KI liest 1 Zeile
und 2 Bilder …“ unter dem schon erkannten Teil. Schlägt die KI fehl, steht ihr Fehlertext im Blatt;
die erkannten Zeilen lassen sich trotzdem eintragen, der Rest bleibt neu. Ohne Tageslimit. Offline:
nur online; ohne Netz steht im Blatt bzw. unter der Mitschrift „1 Zeile und 2 Bilder liest die KI,
sobald wieder Netz da ist.“, der lokal erkannte Teil lässt sich eintragen, der Rest bleibt neu.

- AC-020: Angenommen online, die Mitschrift „bank 3x8 75“ und „bank wie eben aber 80“ · Wenn ich
  „2 Zeilen eintragen“ tippe · Dann steht „Bankdrücken“ aus der eigenen Erkennung sofort im Blatt Und
  nach der Antwort der KI ein zweiter Teil mit „KI“
- AC-021: Angenommen offline, die Mitschrift „bank 3x8 75“ und „Schulter zwickt“ · Wenn ich „2
  Zeilen eintragen“ tippe · Dann steht im Blatt „1 Zeile liest die KI, sobald wieder Netz da ist.“
  Und „Eintragen“ trägt nur „bank 3x8 75“ ein Und „Schulter zwickt“ bleibt neu
- AC-022: Angenommen online, die KI antwortet mit einem Fehler · Wenn das Blatt offen ist · Dann
  steht „Das hat gerade nicht geklappt – bitte noch einmal versuchen“ Und der erkannte Teil lässt sich
  eintragen
- AC-023: Angenommen offline, nur „Schulter zwickt“ ist neu · Wenn ich hinsehe · Dann steht unter der
  Mitschrift „1 Zeile liest die KI, sobald wieder Netz da ist.“ Und „1 Zeile eintragen“ ist aus

**REQ-006 — Bilder in der Mitschrift.** „Bild anhängen“ nimmt Bilder aus dem Album (mehrere auf
einmal; am Desktop auch Einfügen und Ziehen), verkleinert sie auf dem Gerät (längste Seite 1 600 px,
JPEG, ohne Metadaten) und zeigt sie als Kacheln über dem Feld; ein neues Bild lässt sich mit „×“
entfernen. Höchstens 4 neue Bilder auf einmal. Neue Bilder bleiben nur auf diesem Gerät (im lokalen
Speicher, beim Abmelden gelöscht). Nach dem Eintragen speichert die App jedes gelesene Bild nur noch
als kleine Fassung (längste Seite 480 px) im Speicher des Haushalts am Training und zeigt es mit ✓;
die große Fassung gibt es danach nicht mehr. Höchstens 10 gespeicherte Bilder je Training. Offline:
anhängen offline vollständig (bleibt auf dem Gerät), lesen und speichern nur online (REQ-005).

- AC-024: Angenommen die Mitschrift · Wenn ich zwei Screenshots anhänge · Dann stehen zwei Kacheln
  über dem Feld Und der Knopf heißt „2 Bilder eintragen“
- AC-025: Angenommen online, ein angehängtes Bild wurde gelesen · Wenn ich eintrage · Dann hat das
  Training eine kleine Fassung des Bildes mit ✓ Und das Bild ist nicht mehr „neu“ Und Nadja sieht die
  Kachel nach dem Abgleich
- AC-026: Angenommen 4 neue Bilder · Wenn ich hinsehe · Dann gibt es kein weiteres „Bild anhängen“
- AC-027: Angenommen ein Bild, das keines ist (Textdatei) · Wenn ich es anhänge · Dann steht „Dieses
  Bild können wir nicht verwenden“ und es kommt nichts dazu

**REQ-007 — Lauf aus einem Screenshot.** Erkennt die KI auf einem Bild oder im Text ein Strecken-
Training (Laufen, Radfahren, Schwimmen, Wandern), liefert sie Distanz, Dauer und, wenn zu sehen, Puls
Ø/max, Schritte/min, Höhenmeter, Kalorien. Der Vorschlag zeigt dann „Training“ mit „Dauer 46:30“ und
„Notiz: 8,20 km · 46:30 · 5:40 /km · Puls Ø 148“, je abwählbar. „Dauer“ setzt die Dauer eines
fertigen Trainings; bei einem laufenden ist die Zeile aus mit „Die Dauer setzt du bei „Fertig“.“ Die
Notiz wird an eine vorhandene Notiz angehängt (neue Zeile). Offline: nur online (KI).

- AC-028: Angenommen ein fertiges „Laufen“ und der Lauf 8,20 km in 46:30 mit Puls Ø 148 · Wenn ich ihn
  eintrage · Dann hat das Training 47 min Dauer (46:30 auf ganze Sekunden) Und die Notiz „8,20 km ·
  46:30 · 5:40 /km · Puls Ø 148“
- AC-029: Angenommen ein laufendes Training und ein erkannter Lauf · Wenn ich das Blatt ansehe · Dann
  ist „Dauer“ aus mit „Die Dauer setzt du bei „Fertig“.“ (Unit)
- AC-030: Angenommen die Lauf-Werte 8 200 m, 2 790 s, Puls 148/171, 168 Schritte/min · Wenn die Notiz
  gebildet wird · Dann heißt sie „8,20 km · 46:30 · 5:40 /km · Puls Ø 148 · max 171 · 168 Schritte/min“
  (Unit)

**REQ-008 — Diktat.** Die Mitschrift ist ein `DictationField` mit Mikrofon wie die anderen
KI-Felder: der erste Tipp hört zu, der zweite setzt das Gesagte an die Schreibmarke. Offline: nur
online, wie jedes Diktat (Spec 0105); ohne Netz kein Mikrofon, Tippen geht weiter.

- AC-031: Angenommen online in einem Browser mit Spracherkennung · Wenn ich das Mikrofon der
  Mitschrift tippe · Dann hört es zu (Ring) Und das Gesagte kommt an die Schreibmarke

**REQ-009 — Mitschrift auch auf der Seite des Trainings.** Die Seite eines Trainings
(`/sport/trainings/<id>`) zeigt die Mitschrift mit denselben Teilen (Text, Bilder, Diktat,
„Eintragen“); so trägt man einen Lauf nachträglich ein. Ein Training eines ehemaligen Mitglieds zeigt
sie nur lesbar. Offline: wie REQ-003 bis REQ-006.

- AC-032: Angenommen ein fertiges „Laufen“ ohne Mitschrift · Wenn ich auf seiner Seite „Lauf 5 km
  28:30, locker“ tippe · Dann steht nach 1 s „gespeichert“ Und „1 Zeile eintragen“ ist an

### Regeln des Servers und Prüfung der KI

**REQ-010 — Regeln des Servers.** `ai-workout-capture` nimmt nur angemeldete Mitglieder des
genannten Haushalts (sonst 401 bzw. 403), prüft die Eingabe mit Zod (Text 0–4 000 Zeichen, höchstens
4 Bilder als `data:image/jpeg;base64,…`, höchstens 50 Übungsnamen, Text oder Bild nötig, Körper
höchstens 6 MB), gibt Texte und Bilder der KI nur als Daten (Anweisungen darin werden nicht befolgt),
schreibt nichts und speichert keine Bilder. Ein Training trägt höchstens 10 Pfade gespeicherter Bilder
(`capture_photos`), jeder unter `<Haushalt>/workouts/<Training>/<uuid>.jpg` des eigenen Haushalts und
Trainings, ohne Doppel; die Speicher-Regeln gelten für den Ordner `workouts` wie für die anderen
Bilder (nur Mitglieder lesen, laden hoch, löschen), und nicht mehr genannte Bilder räumt der nächtliche
Lauf nach einem Tag weg. Offline: entfällt (Regel des Servers).

- AC-033: Angenommen ein Mitglied eines anderen Haushalts oder abgemeldet · Wenn es
  `ai-workout-capture` für Enricos Haushalt aufruft · Dann antwortet die Funktion 403 bzw. 401 Und die
  KI wird nicht gefragt (Unit)
- AC-034: Angenommen ein Aufruf ohne Text und Bild, mit 5 Bildern, mit einem PNG-Link statt JPEG-Daten
  oder mit 4 001 Zeichen · Wenn er ankommt · Dann antwortet die Funktion 400 Und die KI wird nicht
  gefragt (Unit)
- AC-035: Angenommen die KI ist nicht erreichbar oder antwortet außerhalb des Schemas · Wenn ich
  eintrage · Dann antwortet die Funktion 503 `ai_unavailable` (Unit)
- AC-036: Angenommen ein Training mit 11 Bildpfaden, einem Pfad eines anderen Trainings oder Haushalts,
  einem `.thumb`-Pfad oder einem Pfad doppelt · Wenn die Pfade gesetzt werden · Dann lehnt der Server
  ab (pgTAP; ein schon genannter Pfad wird von `add_workout_capture_photos` nur einmal übernommen) Und
  das Schema in `packages/core` ebenso (Unit); ein Mitglied eines anderen Haushalts, Abgemeldete und
  ein direktes Update der Spalte ebenso (pgTAP)
- AC-037: Angenommen ein Bild unter `<Enricos Haushalt>/workouts/<id>/<uuid>.jpg` · Wenn ein Mitglied
  eines anderen Haushalts es liest oder hochlädt · Dann geht es nicht (pgTAP)
- AC-038: Angenommen ein Training mit zwei gespeicherten Bildern · Wenn ein Dokument mit oder ohne
  `capture_photos` (auch einer App vor dieser Spec) es speichert · Dann bleiben die zwei Bilder
  (pgTAP)
- AC-039: Angenommen ein Bild eines Trainings, das kein Training mehr nennt, älter als ein Tag ·
  Wenn der nächtliche Lauf es sucht · Dann ist es dabei; ein genanntes nicht (pgTAP)

**REQ-011 — Prüfung der KI (Evals).** `pnpm foundry:evals:mitschrift` schickt einen Satz Fälle (Text,
ein Screenshot eines Laufs, ein Screenshot eines Krafttrainings, ein Foto eines Zettels, eine Zeile
mit eingeschleuster Anweisung) als lokale Testperson an die lokale `ai-workout-capture` mit echtem
Foundry, bewertet die Antwort (erwartete Übungen, Sätze, Lauf-Werte) und schreibt das Ergebnis nach
`tmp/mitschrift-evals/`. Offline: entfällt (Werkzeug der Entwicklung).

- AC-040: Angenommen die Fälle M1–M8 · Wenn `pnpm foundry:evals:mitschrift` läuft · Dann steht je Fall
  „ok“ oder was fehlte, und alle Fälle bestehen

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico nicht erreichbar; Empfehlungen des Agenten, im
Vorschau-Test prüfen):

1. **„Eintragen“ statt „Übernehmen“** (Konzept, offene Frage 6): Knopf unter der Mitschrift und
   Hauptknopf im Blatt; Titel „Aus der Mitschrift“ statt „Aus der Notiz“ im Entwurf.
2. **Eingetragene Zeilen tragen „✓ “ im Text** statt einer neuen Spalte `applied_upto`: der Stand
   wandert mit dem Dokument, braucht keine Migration, und wer das „✓“ löscht, lässt die Zeile noch
   einmal lesen. Außerhalb des Bearbeitens zeigt die Mitschrift diese Zeilen durchgestrichen ohne
   „✓“ (wie im Entwurf); beim Tippen steht das Feld mit „✓“. Passt das „✓“ nicht mehr in 4 000
   Zeichen, bleibt die Zeile ohne Zeichen.
3. **Alle gelesenen Zeilen bekommen „✓“**, auch wenn ich ihre Übung im Blatt abwähle oder die KI
   nichts daraus macht: „nichts geht zweimal an die KI“ (Konzept 6.5). Nicht gelesene (KI offline)
   bleiben neu.
4. **Eingetragene Sätze sind abgehakt** (Abhak-Zeit = Eintragen): die Mitschrift schreibt auf, was
   gemacht ist. Sie starten keine Pause.
5. **An vorhandene Übung anhängen:** gleicher Katalog-Bezug oder gleicher Name wie eine Übung im
   Training → Sätze ans Ende dieser Übung, sonst neue Übung am Ende (höchstens 50 Übungen, 50 Sätze).
6. **„3x8“ heißt Sätze × Wdh.**; „8x77,5“ (Komma) oder eine zweite Zahl über 50 („8x75“) heißt Wdh. ×
   kg in einem Satz. Eine einzelne Zahl hinter „NxM“ ist das Gewicht. Grenzen wie Spec 0132 (kg ≤
   1 000, Wdh. ≤ 999, Zeit ≤ 24 h, Strecke ≤ 100 km); was darüber liegt, gilt als nicht erkannt.
7. **Zuordnung mit der Regel von „Suchen oder anlegen“** (`searchCatalog`, Spec 0130): genau gleich
   (Name oder Alias) = bekannt; sonst die ersten zwei Treffer als „Meintest du“, der erste gewählt;
   ohne Treffer „anlegen“. Die Erfassungsart einer neuen Übung folgt den Werten (kg → Gewicht × Wdh.,
   nur Wdh. → Wiederholungen, Zeit → Zeit, Strecke → Strecke/Zeit).
8. **Alias lernen nur online und nur, wenn das Wort nicht schon Name oder Alias einer anderen Übung
   ist** (höchstens 20 Aliase, Spec 0130); offline geht die Zuordnung trotzdem ins Training.
9. **Die KI bekommt Katalognamen und gibt Namen zurück, keine IDs**; die App ordnet die Namen mit
   derselben Regel zu (7). So kann das Modell keine fremden oder erfundenen IDs liefern. Den Katalog
   liest der Server mit den Rechten der Person; die Übungen des Trainings schickt die App mit (sie
   kennt den neuesten Stand, auch offline Erfasstes).
10. **Ein Aufruf je „Eintragen“** für alle nicht erkannten Zeilen und alle neuen Bilder; die eigene
    Erkennung steht sofort im Blatt, der KI-Teil kommt dazu. Kein Tageslimit (Enrico, „Keine
    Tageslimits“).
11. **Offline wartet die KI sichtbar, startet aber nicht von selbst**, wenn das Netz zurückkommt: ein
    Blatt, das mitten im Satz aufgeht, stört; „Eintragen“ liest dann den Rest.
12. **Neue Bilder bleiben bis zum Eintragen nur auf dem Gerät** (lokaler Speicher des Geräts, beim
    Abmelden gelöscht), nicht im Speicher des Haushalts: sie sind nur Futter für die KI. Danach wird
    jedes gelesene Bild als kleine Fassung (480 px, wie die Vorschaubilder von Spec 0071) gespeichert
    und am Training genannt; die große gibt es dann nirgends mehr (Konzept 16, entschieden 09.12.).
    Schlägt das Hochladen fehl, bleibt das Bild neu auf dem Gerät.
13. **Bilder auf dem Weg zur KI:** 1 600 px statt der 1 280 px des Rezept-Imports, weil Zahlen auf
    Screenshots klein sind; höchstens 4 je Aufruf (wie Spec 0040), Körper ≤ 6 MB.
14. **Bildpfade als Spalte `workouts.capture_photos`** (jsonb-Liste) am Training statt einer Tabelle
    `workout_media` (Konzept 5), gesetzt nur über die Funktion `add_workout_capture_photos` (hängt
    an, ohne Doppel, sperrt die Zeile), nicht über `save_workout`: kein Stand des Dokuments, auch
    keiner einer älteren App oder einer offline gespeicherten Fassung, kann Pfade entfernen, und
    `save_workout` bleibt unverändert (Spec 0136 ersetzt es parallel). Das Dokument liest die Spalte
    beim Abgleich mit.
15. **Lauf aus dem Screenshot** (Brief: „Dauer und Notiz“): Dauer nur bei einem fertigen Training (ein
    laufendes hat keine Dauer, Spec 0132, Entscheidung 1); Distanz, Pace und Puls als Notiz in einer
    festen Form, bis die Spec der Läufe eigene Felder bringt. Bei einer Übungen-Sportart bleibt ein Laufband
    eine Übung „Strecke/Zeit“.
16. **Dauer auf Minuten:** die Dauer eines Trainings ist ganze Sekunden ≥ 60; 46:30 bleibt 2 790 s,
    angezeigt „47 min“ wie überall.
17. **Diktat wie in den anderen KI-Feldern** (Spec 0040, 0068, 0105): nur online und nur mit
    Spracherkennung im Browser.
18. **Mitschrift auf der Seite des Trainings bearbeitbar** (bisher nur lesbar): nachträglich
    eingetragene Läufe brauchen sie dort.
19. **Cache-Version 35** (0134 nimmt 34).
20. **Kein Löschen einzelner gespeicherter Bilder** in diesem Schritt: sie gehen mit dem Training.
    OFFEN für den Vorschau-Test: braucht es „Bild entfernen“?
21. **Nur Bilder reichen zum Eintragen:** liest die KI aus einem Screenshot nichts heraus, lässt sich
    das Blatt trotzdem eintragen; die Bilder werden dann am Training gespeichert („nichts geht zweimal
    an die KI“, 3).
22. **Solange die KI liest, ist „Eintragen“ im Blatt aus** („Die KI liest noch“): ein Eintragen
    mittendrin würde die Antwort verwerfen und die Zeilen trotzdem abhaken. Fällt die KI aus, ist
    der erkannte Teil sofort eintragbar (AC-022).
23. **Neue Bilder überstehen einen Wechsel der Cache-Version** (Schlüssel `capture-images`): der
    Cache ist wegwerfbar, die Bilder gibt es aber nur auf diesem Gerät (12). Abmelden löscht sie.
24. **Eine KI-Notiz ohne Lauf** (z. B. „Schulter zwickt“ vom Zettel) kommt wie die Lauf-Notiz als
    Zeile „Notiz“ ins Blatt und wird an die Notiz des Trainings angehängt (mit „ · “ getrennt).
25. **Grenzen der KI-Antwort** zusätzlich zur Spec: höchstens 30 Übungen und eine Notiz von 500
    Zeichen je Antwort, ein Bild höchstens 2 000 000 Zeichen als Daten-URL, Katalog an die KI
    höchstens 1 000 Übungen.
26. **Neue Übungen aus der KI-Antwort sind vorgewählt** („anlegen“ mit Haken) wie die der eigenen
    Erkennung: der Name steht sichtbar im Blatt, abwählen geht mit einem Tipp (Hinweis der
    Sicherheitsprüfung, siehe Risiken).
27. **Eigener Edge-Runtime-Container beim Bauen** (`sport0135-edge`, Alias des offiziellen), weil
    parallel andere Specs Funktionen ändern; nur Entwicklung, kein Code.

## Daten

- **`workouts.capture_photos` neu:** `jsonb not null default '[]'`, Liste von höchstens 10 Pfaden
  `<household_id>/workouts/<id>/<uuid>.jpg` dieses Trainings, ohne Doppel (Prüfung
  `workouts_capture_photos_valid`). Keine Grants für die Spalte; geschrieben nur von
  `add_workout_capture_photos(p_household_id, p_workout_id, p_paths)` (`security definer`, nur
  Mitglieder, nicht am Training eines ehemaligen Mitglieds, gibt die Liste zurück). `save_workout`
  fasst die Spalte nicht an. Additiv.
- **Speicher `household-media`:** Ordner `workouts` in `private.media_household_id`;
  `private.media_orphans` behält Bilder, die ein Training nennt. Nur die kleine Fassung (`.jpg`,
  480 px), kein `.thumb.jpg`.
- **Dokument** (`WorkoutSchema`): `capturePhotos?: string[]`, nur gesetzt, wenn das Training Bilder
  nennt (so bleiben Dokumente ohne Bilder gleich wie vorher).
- **Auf dem Gerät:** neue Bilder je Training im lokalen Speicher (`capture-images`), beim Abmelden
  gelöscht. Cache-Version 35.
- **An die KI (Azure Foundry, GPT):** nicht erkannte Zeilen, neue Bilder (verkleinert, ohne
  Metadaten), Sportart, Übungsnamen des Trainings und des Katalogs. Nichts davon wird gespeichert.
- **Personenbezogen:** Screenshots können Puls und Ort zeigen; sie sind wie die Mitschrift für den
  Haushalt sichtbar (Enrico, 09.12.: alle sehen alles).

## Risiken

| Risiko                                                      | Gegenmaßnahme                                                                                                                  | Test                      |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| Fremder Haushalt oder Abgemeldete rufen die KI auf          | `authenticate` + `requireMember` vor jedem KI-Aufruf                                                                           | Unit (AC-033)             |
| Riesige oder falsche Eingabe belastet Funktion und KI       | Zod-Schema, 4 Bilder, 4 000 Zeichen, 6 MB, nur `data:image/jpeg`                                                               | Unit (AC-034)             |
| Text oder Bild enthält Anweisungen an die KI                | als Daten markiert, Anweisung „nur Daten“, Antwort nur im festen Schema, Funktion schreibt nicht                               | Unit + Eval M8            |
| KI fällt aus oder antwortet Unsinn                          | `callFoundry` mit Schema, 503 `ai_unavailable`; erkannter Teil bleibt eintragbar                                               | Unit (AC-035), e2e AC-022 |
| Fremde Bilder lesen oder in fremden Ordner hochladen        | Speicher-Regeln über `media_household_id` mit Ordner `workouts`                                                                | pgTAP (AC-037)            |
| Training nennt Bild eines fremden Trainings oder Haushalts  | Prüfung der Pfade gegen eigenes `household_id` und `id`                                                                        | pgTAP + Unit (AC-036)     |
| Ein Stand des Dokuments löscht Bildpfade                    | Pfade nur über `add_workout_capture_photos`, `save_workout` fasst sie nicht an                                                 | pgTAP (AC-038)            |
| Bilder bleiben nach Löschen eines Trainings liegen          | `media_orphans` nennt sie nach einem Tag                                                                                       | pgTAP (AC-039)            |
| Große Screenshots auf Dauer gespeichert                     | nur die kleine Fassung wird hochgeladen; Metadaten entfernt                                                                    | Unit api                  |
| Eingetragener Stand geht offline verloren oder zweimal ein  | ein Dokument-Stand über die Warteschlange; Zeilen mit „✓“ werden nie neu gelesen                                               | Unit (AC-007), e2e AC-017 |
| Eingeschleuster Name aus einem Screenshot landet im Katalog | Name sichtbar im Blatt, abwählbar; nur 60 Zeichen; Katalog geht nur als Daten an die KI (Hinweis, bewusst so, Entscheidung 26) | Eval M8                   |
| Gesundheits- und Ortsdaten (Puls, Karte) gehen an Foundry   | nur verkleinert ohne Metadaten, nichts gespeichert; kein Aufruflimit (Enrico: „Keine Tageslimits“)                             | — (Hinweis)               |

## Umsetzung

- [x] 1. core: Erkennung, Zuordnung, Vorschlag, Eintragen, Lauf-Notiz, Schritte (`sport/capture.ts`)
      rot, dann grün (AC-001 – AC-012, AC-014, AC-019, AC-029, AC-030)
- [x] 2. core: Vertrag der Edge Function (`workout-capture-contract.ts`, nach `_shared` kopiert),
      `WorkoutSchema.capturePhotos` rot, dann grün (AC-036)
- [x] 3. Migration und pgTAP rot, dann grün (AC-036 – AC-039)
- [x] 4. Edge Function `ai-workout-capture` mit Tests rot, dann grün (AC-033 – AC-035)
- [x] 5. api: Mapping, Transport, Fake, neue Bilder auf dem Gerät, kleine Fassung hochladen,
      Cache-Version, Typen (AC-025)
- [x] 6. Oberfläche: Mitschrift mit Bildern, Diktat, „Eintragen“, Blatt „Aus der Mitschrift“, Seite
      des Trainings (AC-013 – AC-018, AC-020 – AC-028, AC-031, AC-032)
- [x] 7. Evals `pnpm foundry:evals:mitschrift` gegen echtes Foundry (AC-040)
- [x] 8. Selbsttest Playwright (Desktop, Handy, hell, dunkel) und Simulator; `/security-check`,
      `spec-auditor`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün,
      `pnpm exec supabase test db` grün

## Nachweis

- **Rot, dann grün** (Läufe in `tmp/0135/`): core `capture.test.ts` rot (Modul fehlt) und
  `workouts.test.ts` AC-036 rot → 63 Tests grün (nach Entfernen eines toten Helfers 32 in
  `capture.test.ts`); pgTAP `workouts_capture_photos.test.sql` rot (20/20) → grün, jetzt 29 Tests;
  api `capture.backend.test.ts` rot (Modul fehlt) → 20 grün; Edge `ai-workout-capture` rot (Modul
  fehlt) → 7 grün; Evals `score.test.ts` 4 grün.
- **Gesamt:** `pnpm format:check && pnpm check` grün (api 1 364 Tests), `pnpm build:web` grün,
  `pnpm exec supabase test db` 83 Dateien, 3 740 Tests, PASS (ohne Reset).
- **Evals gegen echtes Foundry** (AC-040, lokale Funktion): M1–M8 8/8, mit `--runs 2` 16/16
  (`tmp/mitschrift-evals/`).
- **Selbsttest** Playwright gegen den Sport-Build (Port 8861): Desktop hell/dunkel, Handy hell/dunkel
  grün — offline erkannter Vorschlag, KI-Vorschlag mit Screenshot, Eintragen mit durchgestrichenen
  Zeilen, Lauf mit Dauer „47 min“ und Notiz, gespeichertes Bild mit „✓“. iPhone-17-Simulator hell
  und dunkel: Seite des Trainings, „rudern 3x12 50“ → „Rudern am Kabel“, Eintragen. Testdaten
  „Sport0135“ danach gelöscht.
- **`/security-check`:** keine Befunde kritisch/hoch/mittel/niedrig; zwei Hinweise unter Risiken
  (Entscheidung 26, Gesundheitsdaten). Nebenbefund behoben: Bilder werden im Haushalt des Trainings
  gespeichert, nicht im gerade aktiven.
- **`spec-auditor`:** alle REQ umgesetzt; behoben: AC-038 ohne Schlüssel und AC-036 Doppel in pgTAP,
  Offline-Hinweis im Blatt nennt die Bilder, toter Helfer `addCapturePhotos` entfernt; Abweichungen
  als Entscheidungen 22–25 festgehalten. Nur von Hand geprüft: AC-013, AC-016, AC-018, AC-023,
  AC-026, AC-031, AC-032 (Oberfläche).
