---
status: umgesetzt
datum: 2026-12-11
---

# 0132 — Sport: Trainingsmodus

> **Teilweise ersetzt durch Spec 0148** (Trainingsbuch, 11.12.2026): Der Trainingsmodus mit
> laufender Uhr (REQ-002), Kacheln mit Tippen/Halten und das Blatt „Satz bearbeiten“ (REQ-004), die
> Pause beim Abhaken (REQ-008), „Fertig“ (REQ-010), „Training vergessen?“ (REQ-011) und der Zustand
> „läuft“ (REQ-014) gelten nicht mehr. Ein Training ist eine Seite `/sport/trainings/<id>` mit
> Satz-Tabelle; „Im Studio“ ersetzt den dunklen Vollbild-Modus. Weiter gelten Starten (REQ-001),
> Übung hinzufügen (REQ-003, jetzt mit Mehrfachauswahl), Einheiten (REQ-005), „Letztes Mal“
> (REQ-006, jetzt als Spalte), Bestwert (REQ-007, jetzt als Stern) und die Mitschrift (REQ-009).

**Quelle:** Sport-Phase 2 „Trainingsmodus“ (`tmp/sport-plan/PLAN.md`, Abschnitt 3 „Phase 2“ und
Abschnitt 2 C, Punkte 22, 23, 26, 27, 28, 29); Konzept `docs/product/sport/README.md`, Abschnitte
4–8, 10 und 15 („Offline im Training“); Entwürfe `phone-training.png`, `phone-fertig.png`,
`desk-heute.png`. Enrico, 11.12.2026: Phasen 0–8 freigegeben, Frage 9 des Konzepts („vergessenes
Training“) mit der Empfehlung entschieden. Baut auf 0111 (Trainings-Log, ADR-0024), 0130 (Katalog)
und 0131 (Timer). Gesammelt auf `feat/sport` (Skill `sammelzweig`). **Kritischer Pfad:** ja:
Migration, Sync und Offline-Warteschlange, Löschen.

## Ziel

Im Studio tippe ich auf „Training starten“, wähle „Krafttraining“ und erfasse mein Training am Handy
mit einem Daumen: Übung suchen, Satz mit `+` wiederholen, mit einem Tipp abhaken, die Pause läuft von
selbst. Ich sehe, was ich letztes Mal geschafft habe, und ein neuer Bestwert fällt auf. Am Ende zeigt
„Fertig“, was ich gemacht habe. Das alles geht im Keller ohne Netz. Gelöst, wenn Enrico im Flugmodus
„Bankdrücken“ mit 8 × 75, 8 × 75, 6 × 77,5 kg erfasst, „Fertig“ tippt, und Nadja nach dem Abgleich
das Training mit diesen drei Sätzen sieht.

## Nicht-Ziele

- Erkennung der Mitschrift („bank 2x8 75“ → Sätze), KI, Diktat und Bilder der Mitschrift (Phase
  „Mitschrift“); hier ist die Mitschrift nur Text.
- Laufen und Strecken-Sportarten mit Distanz, Pace und Abschnitten; Bouldern mit Top/Flash.
  Sportarten mit der Erfassungsform „Strecke“ oder „Routen“ werden hier wie „einfach“ erfasst.
- Planen mit Soll und Ist, Fortschreibung „Nächstes Mal“, Einplanen, Vorlagen, „Wie letztes Mal“
  (Phase 6); geplant ↔ gemacht in „Fertig“.
- Kalender-Bezug („McFit · 18:00“), Personen-Filter „Alle · Nur ich“, gemeinsam trainieren, ein
  Training eines anderen übernehmen.
- Ein Training für eine andere Person starten (nachträglich eintragen und ändern geht weiter, Spec
  0111).
- Gleichzeitige Änderungen zweier Geräte am selben Training zusammenführen (der jüngere Stand gewinnt
  ganz, ADR-0024).

## Anforderungen

### Starten

**REQ-001 — Training starten.** _Ersetzt durch Spec 0150, REQ-001 bis REQ-003: ein Blatt „Training starten“ mit Für, Tag, Sportart und Womit; ohne Nebenknöpfe._ Am Handy wird der Mittelknopf ⊕ der Tab-Leiste zu „Training
starten“; am Desktop steht „Training starten“ oben rechts auf „Heute“ und „Trainings“. Er öffnet das
Blatt „Training starten“ mit Sportart (Chips, zuletzt benutzte zuerst) und Name (optional), Hauptknopf
„Starten“; darunter „Nachträglich eintragen“, das das Blatt aus Spec 0111 öffnet. „Starten“ legt mein
Training im Zustand „läuft“ mit Startzeit an und öffnet den Trainingsmodus. Läuft schon ein Training
von mir, führt der Knopf direkt hinein (höchstens eins je Person). Die Schnellstart-Chips auf „Heute“
öffnen das Blatt mit ihrer Sportart. Offline: offline vollständig.

- AC-001: Angenommen Enrico hat kein laufendes Training · Wenn er ⊕ tippt, „Krafttraining“ wählt,
  „Oberkörper“ eingibt und „Starten“ tippt · Dann öffnet der Trainingsmodus mit „Oberkörper“ und
  „0:00“ Und auf „Trainings“ steht „Oberkörper“ mit „läuft“
- AC-002: Angenommen Enrico hat das laufende Training „Oberkörper“ · Wenn er ⊕ tippt · Dann öffnet
  sofort der Trainingsmodus von „Oberkörper“ Und es entsteht kein zweites Training
- AC-003: Angenommen das Blatt „Training starten“ · Wenn keine Sportart gewählt ist · Dann ist
  „Starten“ aus
- AC-004: Angenommen das Blatt „Training starten“ · Wenn ich „Nachträglich eintragen“ tippe · Dann
  öffnet „Training eintragen“ (Spec 0111) mit der gewählten Sportart
- AC-005: Angenommen Enrico ist offline · Wenn er ein Training startet · Dann öffnet der
  Trainingsmodus wie online Und das Training steht mit „Wird gesendet“ in der Liste

**REQ-002 — Trainingsmodus.** Ein Bildschirm ohne Tab-Leiste, immer Volt dunkel (Konzept 10): oben
„‹“ (verlässt den Modus, das Training läuft weiter), Name (sonst Sportart), die laufende Zeit seit dem
Start und „Fertig“; darunter der Chip des Pausen-Timers, solange einer läuft. Die Mitte zeigt bei der
Erfassungsform „Übungen“ die Übungen als Karten mit ihren Sätzen als Kacheln und „Übung hinzufügen“;
bei allen anderen Sportarten nur Zeit und Mitschrift. Der Bildschirm bleibt an. Verlässt man den
Modus, steht über der Tab-Leiste (Desktop: unten in der Seitenleiste) „Oberkörper · 34:12 ›“, die
zurückführt. Offline: offline vollständig.

- AC-006: Angenommen „Oberkörper“ läuft seit 34 min 12 s · Wenn ich den Trainingsmodus ansehe · Dann
  steht oben „Oberkörper“ und „34:12“ Und eine Sekunde später „34:13“
- AC-007: Angenommen Darstellung „Hell“ · Wenn ich den Trainingsmodus öffne · Dann ist der
  Hintergrund Graphit
- AC-008: Angenommen der Trainingsmodus von „Oberkörper“ · Wenn ich „‹“ tippe und auf „Heute“ bin ·
  Dann steht über der Tab-Leiste „Oberkörper · 34:12“ Und ein Tipp darauf öffnet den Trainingsmodus
- AC-009: Angenommen ein laufendes „Tennis“ (Erfassungsform „einfach“) · Wenn ich den Trainingsmodus
  ansehe · Dann gibt es kein „Übung hinzufügen“ Und die Mitschrift steht da
- AC-010: Angenommen `/sport/training` ohne laufendes Training · Wenn ich die Adresse öffne · Dann
  steht „Kein laufendes Training“ mit „Training starten“

### Übungen und Sätze

**REQ-003 — Übung hinzufügen.** „Übung hinzufügen“ öffnet ein Blatt mit Suche über Namen und Aliase
der Übungen des Katalogs (Spec 0130); ein Tipp fügt die Übung mit Namen, Bezug und Erfassungsart
ans Ende. Ohne Treffer: „+ „Landmine Press“ anlegen“ mit Wahl der Erfassungsart; online legt das die
Übung auch im Katalog an, offline kommt sie nur ins Training (Hinweis im Blatt). Eine Übung lässt sich
aus dem Training entfernen (mit „Rückgängig“). Höchstens 50 Übungen. Offline: offline vollständig
(ein neuer Katalog-Eintrag braucht Netz, Grund: Katalog offline lesend, Spec 0130).

- AC-011: Angenommen der Trainingsmodus · Wenn ich „Übung hinzufügen“ tippe, „bank“ suche und
  „Bankdrücken“ tippe · Dann steht die Karte „Bankdrücken“ mit „Brust“ ohne Sätze
- AC-012: Angenommen online, die Suche „Landmine Press“ ohne Treffer · Wenn ich „+ „Landmine Press“
  anlegen“ und „Gewicht × Wdh.“ wähle · Dann steht die Karte im Training Und „Landmine Press“ unter
  „Übungen“ im Katalog
- AC-013: Angenommen offline, die Suche „Landmine Press“ ohne Treffer · Wenn ich sie anlege · Dann
  steht die Karte im Training Und im Katalog gibt es sie nicht Und das Blatt sagt „Offline – die Übung
  kommt nur in dieses Training.“
- AC-014: Angenommen „Bankdrücken“ mit zwei Sätzen im Training · Wenn ich „Übung entfernen“ tippe ·
  Dann ist die Karte weg Und „Rückgängig“ im Hinweis bringt sie mit beiden Sätzen zurück

**REQ-004 — Sätze per Tipp.** In der Karte: `+` legt einen Satz mit den Werten des letzten Satzes
an, offen (gestrichelt); ohne Satz mit den Werten des letzten Satzes von „Letztes Mal“, ohne beides
öffnet sich „Satz bearbeiten“. Ein Tipp auf einen offenen Satz hakt ihn ab (voll), ein Tipp auf einen
abgehakten nimmt das zurück. Halten öffnet „Satz bearbeiten“ mit den Feldern der Erfassungsart
(„Gewicht × Wdh.“: Wdh. und kg; „Wiederholungen“: Wdh. und optional kg; „Zeit“: Zeit; „Strecke/Zeit“:
Meter und Zeit; „Versuch“: Versuche), „Speichern“ und „Satz löschen“. Höchstens 50 Sätze je Übung.
Offline: offline vollständig.

- AC-015: Angenommen „Bankdrücken“ mit dem Satz 8 × 75 kg · Wenn ich `+` tippe · Dann steht ein
  zweiter Satz „8 × 75“ gestrichelt
- AC-016: Angenommen ein offener Satz 8 × 75 · Wenn ich ihn tippe · Dann ist er voll Und hat eine
  Abhak-Zeit Und ein zweiter Tipp macht ihn wieder offen
- AC-017: Angenommen ein Satz 8 × 75 · Wenn ich ihn halte, Wdh. „6“ und Gewicht „77,5“ eingebe und
  speichere · Dann steht „6 × 77,5“
- AC-018: Angenommen ein Satz · Wenn ich ihn halte und „Satz löschen“ tippe · Dann ist er weg
- AC-019: Angenommen „Plank“ (Zeit) ohne Satz und ohne „Letztes Mal“ · Wenn ich `+` tippe · Dann
  öffnet „Satz bearbeiten“ mit dem Feld „Zeit“ Und „1:00“ ergibt den Satz „1:00“
- AC-020: Angenommen „Satz bearbeiten“ · Wenn Gewicht „abc“ oder „1001“ oder Wdh. „-1“ steht · Dann
  ist „Speichern“ aus mit dem Grund

**REQ-005 — Einheiten und Eingabe.** Gewicht nur in kg, mit Komma oder Punkt, höchstens zwei
Nachkommastellen, 0 bis 1 000; angezeigt mit Komma („77,5“, „80“). Zeit als „m:ss“ oder „h:mm:ss“
(„28:30“, „1:28:30“), eine Zahl allein sind Sekunden; bis 24 h. Wiederholungen und Versuche ganze
Zahlen 0 bis 999, Strecke ganze Meter 0 bis 100 000. Reine Logik in `packages/core/src/sport/`.
Offline: offline vollständig.

- AC-021: Angenommen die Eingabe „77,5“, „77.5“ oder „ 80 “ · Wenn sie gelesen wird · Dann ist es
  77,5 bzw. 80 kg Und „77,555“, „7,7,5“ und „-5“ sind ungültig (Unit)
- AC-022: Angenommen 77,5 und 80 kg · Wenn sie angezeigt werden · Dann steht „77,5“ und „80“ (Unit)
- AC-023: Angenommen „28:30“, „1:28:30“, „45“ · Wenn sie gelesen werden · Dann sind es 1 710, 5 310
  und 45 s Und „1:75“, „1:28:61“ und „25:00:00“ sind ungültig (Unit)
- AC-024: Angenommen 45, 1 710 und 5 310 s · Wenn sie angezeigt werden · Dann steht „0:45“, „28:30“
  und „1:28:30“ (Unit)

**REQ-006 — „Letztes Mal“.** Unter den Sätzen einer Übung steht grau, was dieselbe Person beim
letzten anderen Training mit dieser Übung abgehakt hat: „Letztes Mal (Mo 7.12.): 3 × 8 · 72,5 kg“;
verschiedene Sätze als „8·8·6 · bis 77,5 kg“. Dieselbe Übung heißt gleicher Katalog-Bezug, sonst
gleicher Name (`normalizeText`). Ohne früheres Training steht nichts. Offline: offline vollständig.
_Ersetzt durch Spec 0154, REQ-007: unter der Tabelle steht nur „Zuletzt am Mo 7.12.“, die Werte
stehen je Satz in der Spalte „Zuletzt“._

- AC-025: Angenommen Enrico hat am Mo 7.12. Bankdrücken 3 × 8 mit 72,5 kg abgehakt · Wenn er heute
  „Bankdrücken“ hinzufügt · Dann steht „Letztes Mal (Mo 7.12.): 3 × 8 · 72,5 kg“
- AC-026: Angenommen nur Nadja hat Bankdrücken gemacht · Wenn Enrico „Bankdrücken“ hinzufügt · Dann
  steht kein „Letztes Mal“ (Unit)
- AC-027: Angenommen Sätze 8 × 75, 8 × 75, 6 × 77,5 · Wenn sie zusammengefasst werden · Dann steht
  „8·8·6 · bis 77,5 kg“ (Unit)

**REQ-007 — Bestwert.** Der beste abgehakte Satz einer Übung in diesem Training bekommt einen Rahmen
und „Bestwert“, wenn er alle abgehakten Sätze derselben Person in früheren Trainings mit dieser Übung
übertrifft: bei „Gewicht × Wdh.“ höheres Gewicht, bei gleichem Gewicht mehr Wdh.; bei „Wiederholungen“
mehr Wdh.; bei „Zeit“ länger; bei „Strecke/Zeit“ weiter. Ohne früheren Satz gibt es keinen Rahmen.
Offline: offline vollständig.

- AC-028: Angenommen Enricos bester früherer Satz Bankdrücken 8 × 75 kg · Wenn er 6 × 77,5 abhakt ·
  Dann hat dieser Satz den Rahmen mit „Bestwert“
- AC-029: Angenommen bester früherer Satz 8 × 75 · Wenn er 8 × 75 und 9 × 75 abhakt · Dann hat nur
  9 × 75 den Rahmen (Unit)
- AC-030: Angenommen Enrico macht „Bankdrücken“ zum ersten Mal · Wenn er Sätze abhakt · Dann hat
  keiner den Rahmen (Unit)

**REQ-008 — Pause beim Abhaken.** Das Abhaken eines Satzes startet den Pausen-Timer (Spec 0131) ohne
den Bildschirm zu wechseln; der Chip „Pause 1:12“ im Kopf öffnet ihn im Vollbild. Dauer: die Pause
dieser Übung im Training, sonst die Pause derselben Übung bei „Letztes Mal“, sonst 90 s. Ändert man
die Pause mit „−15 s“/„+15 s“, merkt sich die Übung im Training die neue Dauer. Offline: offline
vollständig.

- AC-031: Angenommen „Bankdrücken“ ohne gemerkte Pause und ohne „Letztes Mal“ · Wenn ich einen Satz
  abhake · Dann steht im Kopf „Pause 1:30“ Und der Trainingsmodus bleibt offen
- AC-032: Angenommen die Pause von „Bankdrücken“ läuft · Wenn ich im Vollbild „+15 s“ tippe und den
  nächsten Satz abhake · Dann läuft die Pause mit 1:45
- AC-033: Angenommen Enrico hatte letztes Mal bei „Kniebeuge“ 2:30 Pause · Wenn er heute einen Satz
  Kniebeuge abhakt · Dann läuft die Pause mit 2:30 (Unit)
- AC-034: Angenommen ein abgehakter Satz · Wenn ich ihn zurücknehme · Dann startet keine Pause

### Mitschrift und Fertig

**REQ-009 — Mitschrift.** Unten im Trainingsmodus ein Textfeld „Mitschrift“ (höchstens 4 000
Zeichen), das gespeichert wird, sobald ich kurz nicht tippe oder den Modus verlasse, mit dem
Training (ganzes Dokument über die Offline-Warteschlange); daneben dezent „gespeichert“ oder „wird
gesendet“. Die Mitschrift steht danach in der Ansicht des Trainings. Offline: offline vollständig.

- AC-035: Angenommen der Trainingsmodus · Wenn ich „rudern 3x12 50“ tippe und 1 s warte · Dann steht
  „gespeichert“ Und nach dem Neuladen steht die Mitschrift wieder da
- AC-036: Angenommen offline · Wenn ich die Mitschrift ändere · Dann steht „wird gesendet“ Und nach
  dem Netz „gespeichert“ Und Nadja sieht sie nach dem Abgleich

**REQ-010 — Fertig.** „Fertig“ zeigt „Oberkörper · fertig“ mit Dauer, „Sätze“ (abgehakt / alle) und
„Volumen“ (Summe Wdh. × kg der abgehakten Sätze; ab 1 000 kg in t mit einer Nachkommastelle), je
Übung ihre Zusammenfassung mit Bestwert-Zeichen, darunter „Dauer in Minuten“ (vorbelegt mit der Zeit
seit dem Start) und „Notiz“. Bei Sportarten ohne Erfassungsform „Übungen“ nur Dauer und Notiz.
„Speichern“ oben rechts setzt das Training auf „fertig“ und öffnet seine Ansicht; „‹“ führt zurück
ins Training. Offene Sätze bleiben im Training. Offline: offline vollständig.

- AC-037: Angenommen „Oberkörper“ seit 58 min mit Bankdrücken 8 × 75, 8 × 75, 6 × 77,5 abgehakt und
  ein offener Satz · Wenn ich „Fertig“ tippe · Dann steht „58 min“, „Sätze 3 / 4“ und „Volumen 1,7 t“
- AC-038: Angenommen „Fertig“ · Wenn ich die Dauer auf 55 ändere, „Schulter ok“ als Notiz eingebe und
  „Speichern“ tippe · Dann ist das Training „fertig“ mit 55 min Und seine Ansicht öffnet
- AC-039: Angenommen ein laufendes „Tennis“ · Wenn ich „Fertig“ tippe · Dann gibt es nur „Dauer in
  Minuten“ und „Notiz“
- AC-040: Angenommen „Fertig“ · Wenn die Dauer leer oder 0 ist · Dann ist „Speichern“ aus

**REQ-011 — Vergessenes Training.** Läuft ein Training seit mehr als 6 h, schlägt die App „fertig“
vor: im Trainingsmodus und auf „Heute“ steht „Läuft seit 7 h – fertig mit dem letzten Satz um
18:52?“ mit „Fertig um 18:52“, das „Fertig“ mit der Dauer bis zum zuletzt abgehakten Satz öffnet
(ohne abgehakten Satz ohne Dauer). Hat eine Person zwei laufende Trainings (zwei Geräte), führt
„Training starten“ ins neueste. Offline: offline vollständig.

- AC-041: Angenommen „Oberkörper“ gestartet um 18:00, letzter Satz um 18:52, jetzt 1:30 · Wenn ich
  „Heute“ öffne · Dann steht „Läuft seit 7 h – fertig mit dem letzten Satz um 18:52?“ Und „Fertig um
  18:52“ öffnet „Fertig“ mit „52“ Minuten
- AC-042: Angenommen ein Training läuft seit 5 h 59 min · Wenn ich „Heute“ öffne · Dann gibt es den
  Vorschlag nicht (Unit)
- AC-043: Angenommen Enrico hat zwei laufende Trainings von 17:00 und 18:00 · Wenn er „Training
  starten“ tippt · Dann öffnet das von 18:00 (Unit)

### Ansicht, Liste, Senden

**REQ-012 — Ansicht eines Trainings.** Ein Tipp auf ein Training in „Zuletzt“ oder „Trainings“ öffnet
seine Seite (`/sport/trainings/<id>`): Sportart, Person, Tag, Dauer oder „läuft“, Notiz, Mitschrift,
die Übungen mit ihren Sätzen (Tipp = „Satz bearbeiten“, `+`, „Übung hinzufügen“, Bestwert,
„Letztes Mal“ wie im Trainingsmodus) und „Zuletzt geändert von Nadja“, wenn nicht die Person selbst
zuletzt geändert hat. „Bearbeiten“ öffnet das Blatt aus Spec 0111 (bei einem laufenden ohne Dauer),
ein laufendes hat „Weiter trainieren“, „Training löschen“ wie Spec 0111. Am Desktop ist die Seite
breit genug für alle Sätze nebeneinander. Die Zeile in den Listen zeigt „· 3 Übungen“ und darunter
die Namen der Übungen. Ein Training eines ehemaligen Mitglieds bleibt nur lesbar. Offline: offline
vollständig.

- AC-044: Angenommen „Oberkörper“ mit Bankdrücken und Latzug · Wenn ich die Zeile auf „Trainings“
  ansehe · Dann steht „Enrico · Mi 9.12. · 2 Übungen · 58 min“ Und darunter „Bankdrücken · Latzug“
- AC-045: Angenommen die Zeile „Oberkörper“ · Wenn ich sie tippe · Dann öffnet die Seite mit beiden
  Übungen und ihren Sätzen Und ein Tipp auf einen Satz öffnet „Satz bearbeiten“
- AC-046: Angenommen Nadja hat Enricos Training zuletzt geändert · Wenn Enrico die Seite öffnet ·
  Dann steht „Zuletzt geändert von Nadja“
- AC-047: Angenommen ein Training eines ehemaligen Mitglieds · Wenn ich seine Seite öffne · Dann gibt
  es kein `+`, kein „Übung hinzufügen“ und kein „Bearbeiten“, nur „Training löschen“

**REQ-013 — Ohne Netz und Senden.** Jede Änderung im Trainingsmodus und in der Ansicht speichert das
ganze Training über die Offline-Warteschlange (Spec 0111, ADR-0024): sofort im lokalen Speicher,
ohne Offline-Sperre; der jüngere Stand gewinnt ganz, Löschen gewinnt. Solange etwas wartet, steht
dezent „wird gesendet“; abgelehnt „Nicht gespeichert“ mit „Verwerfen“. Offline: offline vollständig.

- AC-048: Angenommen offline · Wenn ich ein Training starte, zwei Übungen mit fünf Sätzen erfasse,
  Mitschrift schreibe und „Fertig“ speichere · Dann wartet höchstens ein Eintrag für dieses Training
  in der Warteschlange Und nach dem Netz sieht Nadja genau diesen Stand
- AC-049: Angenommen der Trainingsmodus mit einem wartenden Eintrag · Wenn ich hinsehe · Dann steht
  im Kopf klein „wird gesendet“ und kein Fehler-Rot
- AC-050: Angenommen ein Satz wurde offline abgehakt · Wenn der Server den Stand ablehnt · Dann zeigt
  der Trainingsmodus „Nicht gespeichert“ mit „Verwerfen“

**REQ-014 — Regeln des Servers.** Der Server nimmt nur gültige Trainings an: Zustand „läuft“ mit
Startzeit und ohne Dauer oder „fertig“ mit Dauer 60–86 400 s; Mitschrift null oder 1–4 000 Zeichen
ohne Steuerzeichen außer Zeilenumbruch; Übungen als Objekte mit höchstens 50 Sätzen, Sätze als
Objekte mit einfachen Werten; alles zusammen höchstens 64 KB. Er setzt „zuletzt geändert von“
(`updated_by`) selbst auf den angemeldeten Aufrufer. Mandant, Abmeldung und ehemalige Mitglieder wie
Spec 0111. Offline: entfällt (Regel des Servers).

- AC-051: Angenommen ein Training „läuft“ ohne Startzeit, „läuft“ mit Dauer, „fertig“ ohne Dauer,
  Mitschrift mit 4 001 Zeichen, eine Übung mit 51 Sätzen oder ein Satz mit einem Objekt als Wert ·
  Wenn es gespeichert wird · Dann lehnt der Server ab (pgTAP) Und das Schema in `packages/core` ebenso
  (Unit)
- AC-052: Angenommen Nadja speichert Enricos Training · Wenn es ankommt · Dann ist `updated_by`
  Nadja, auch wenn das Dokument etwas anderes sagt (pgTAP)
- AC-053: Angenommen ein Mitglied eines anderen Haushalts oder abgemeldet · Wenn es ein laufendes
  Training liest, speichert oder löscht · Dann sieht es nichts Und nichts ändert sich (pgTAP)
- AC-054: Angenommen ein Training mit Feldern, die diese App-Version nicht kennt (an Übung oder Satz) ·
  Wenn ich einen Satz abhake · Dann gehen diese Felder unverändert mit (Unit)

### Leere Zustände

**REQ-015 — Leere Zustände.** Trainingsmodus ohne Übung: „Noch keine Übung“ mit „Übung hinzufügen“;
Suche ohne Katalog-Treffer: nur „+ … anlegen“; Ansicht ohne Übungen bei „Übungen“-Sportarten: „Keine
Übungen erfasst“; ein unbekanntes Training unter `/sport/trainings/<id>`: „Training nicht gefunden“
mit „Zu den Trainings“. Offline: offline vollständig.

- AC-055: Angenommen ein frisch gestartetes „Krafttraining“ · Wenn der Trainingsmodus öffnet · Dann
  steht „Noch keine Übung“ mit „Übung hinzufügen“
- AC-056: Angenommen `/sport/trainings/<unbekannte id>` · Wenn ich die Seite öffne · Dann steht
  „Training nicht gefunden“ mit „Zu den Trainings“

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico schlief; Empfehlungen des Agenten, im Vorschau-Test
prüfen):

1. **Zustand im Dokument:** `status` „läuft“ (`running`) oder „fertig“ (`done`), `startedAt`; ein
   laufendes hat keine Dauer (`durationS` null). „Geplant“ kommt mit Phase 6 als dritter Wert.
2. **Höchstens ein laufendes je Person nur in der App**, nicht als Regel der Datenbank: Ein
   eindeutiger Index würde das offline gestartete Training eines zweiten Geräts dauerhaft ablehnen
   („Nicht gespeichert“), also Daten verlieren. Kommen zwei an, führt „Training starten“ ins neueste,
   das ältere bekommt nach 6 h den Vorschlag (REQ-011).
3. **Vergessen = 6 h nach dem Start** (Konzept, Frage 9). Ende = Abhak-Zeit des zuletzt abgehakten
   Satzes; ohne abgehakten Satz öffnet „Fertig“ ohne Dauer. Kein Abschluss ohne Tipp.
4. **⊕ wird „Training starten“** (Symbol ▶, Konzept 10: „Start“); am Desktop ersetzt „Training
   starten“ den Knopf „Training eintragen“, nachträglich eintragen geht über das Blatt. Ersetzt Spec
   0111, AC-008, AC-009 (die Chips öffnen jetzt „Training starten“) und Entscheidungen 4 und 13.
5. **Nur für mich starten:** Personen-Wahl gibt es beim Starten nicht; für andere bleibt
   „Nachträglich eintragen“ (Nicht-Ziel „für eine andere Person starten“).
6. **`+` legt einen offenen Satz an**, abgehakt wird mit einem Tipp; das hält „wiederholen“ und
   „gemacht“ auseinander und passt zu den gestrichelten Soll-Sätzen von Phase 6. Ein abgehakter Satz
   lässt sich mit einem Tipp zurücknehmen. In der Ansicht (nicht im Modus) öffnet ein Tipp „Satz
   bearbeiten“, damit beim Nachlesen nichts versehentlich zurückgenommen wird.
7. **Pausen-Dauer ohne neue Spalte im Katalog:** die Übung im Training trägt `restS`; Standard ist
   die Pause derselben Übung beim letzten Mal, sonst 90 s. „Die zuletzt gewählte Dauer merkt sich die
   Übung“ (Konzept 6) gilt so je Person über ihre Trainings. Der Timer-Lauf trägt dazu, aus welcher
   Übung er kam (`TimerRun.source`).
8. **„Dieselbe Übung“** = gleicher Katalog-Bezug (`exerciseId`), sonst gleicher `normalizeText` des
   Namens; so zählen auch offline angelegte und umbenannte Übungen.
9. **Bestwert nur gegen frühere Trainings derselben Person**, und nur der beste Satz dieses Trainings
   bekommt den Rahmen (wie im Entwurf: nur „6 × 77,5“). Ohne Geschichte kein Rahmen, sonst wäre jede
   erste Übung ein Bestwert. 1RM-Schätzung kommt mit „Fortschritt“.
10. **Neue Übung offline nur im Training:** Katalog-Einträge brauchen Netz (Spec 0130). Das Training
    trägt Name und Erfassungsart als Kopie; „Letztes Mal“ findet sie über den Namen. Das Konzept
    („vorläufig, beim Senden angelegt“) bleibt für später.
11. **Erfassungsart als Kopie an der Übung im Training** (`logType`), damit Felder und Anzeige auch
    nach dem Löschen der Katalog-Übung stimmen. Unbekannte Werte zeigt die App wie „Gewicht × Wdh.“
    und schickt sie unverändert zurück.
12. **Unbekannte Felder an Übung und Satz bleiben erhalten** (`looseObject`), damit eine ältere
    App-Version die Felder einer neueren (z. B. Soll-Werte aus Phase 6) beim Abhaken nicht löscht
    (Hinweis aus dem Security-Check von 0111).
13. **Die Datenbank prüft jetzt die Form der Übungen** (Objekte, Sätze ≤ 50, keine tieferen
    Verschachtelungen); erledigt das offene Risiko „tief verschachteltes `exercises`“ von 0111.
14. **Einheiten:** nur kg; Komma oder Punkt; höchstens zwei Nachkommastellen (1,25-kg-Scheiben);
    Grenzen Gewicht 1 000 kg, Wdh. 999, Strecke 100 000 m (ganze Meter), Zeit 24 h. Eine Zahl ohne
    Doppelpunkt sind Sekunden („60“ = 1:00), weil Zeit-Sätze kurz sind (Plank).
15. **Volumen** zählt jeden abgehakten Satz mit Wdh. und kg (auch „Wiederholungen“ mit Zusatzgewicht).
16. **Offene Sätze bleiben bei „Fertig“** im Training und zählen in „Sätze 3 / 4“; sie stehen
    gestrichelt in der Ansicht und lassen sich löschen.
17. **„Speichern“ statt „Sichern“** (DESIGN.md „Wörter“: das Training gibt es schon).
18. **Mitschrift** heißt im Code `capture` (Spalte `workouts.capture`); gespeichert 1 s nach dem
    letzten Tippen und beim Verlassen. Die Notiz bleibt die Bemerkung in „Fertig“ (Glossar).
19. **`updated_by` setzt der Server** im Trigger aus `auth.uid()` beim Anlegen und immer, wenn sich
    ein Inhalt (Sportart, Name, Tag, Zustand, Start, Dauer, Notiz, Mitschrift, Übungen,
    `edited_at`) oder die Person ändert – nicht beim Austritt eines Mitglieds, der nur `member_id`
    leert. So hilft auch ein direkter Schreibzugriff ohne neues `edited_at` nicht am Namen vorbei
    (Security-Check). Das Gerät schickt es nicht. Angezeigt nur in der Ansicht und nur, wenn es nicht
    die Person des Trainings ist.
20. **Adressen:** Trainingsmodus `/sport/training?id=<id>` (eine Seite ohne Tab-Leiste wie
    `/sport/timer`, ohne `id` mein laufendes), Ansicht `/sport/trainings/<id>` im Bereich „Trainings“.
21. **Strecke und Routen wie „einfach“** in diesem Schritt (Nicht-Ziel), damit Laufen schon mit Dauer
    und Notiz gestartet werden kann.
22. **Datum** eines gestarteten Trainings ist der Kalendertag des Geräts beim Start.
23. **Mitschrift am Ende des Inhalts**, nicht unten angeheftet wie im Entwurf: angeheftet würde sie
    mit offener Tastatur die Sätze verdecken; das Anheften kommt mit „übernehmen“ (Phase
    „Mitschrift“).
24. **Halten = 450 ms**; „Satz bearbeiten“ gibt es zusätzlich als Bedienhilfen-Aktion des Satzes.
25. **`+` ohne Satz und ohne „Letztes Mal“** öffnet „Satz bearbeiten“ leer (Platzhalter vom letzten
    Mal, wenn es eins gibt); mit Werten legt es den Satz an.
26. **„Abgehakt“ in „Satz bearbeiten“**, damit ein schon gemachter Satz in einem Schritt erfasst und
    ein abgehakter am Satz selbst zurückgenommen werden kann.
27. **Ohne Suchtext zeigt „Übung hinzufügen“ meine zuletzt benutzten Übungen** (höchstens 8), damit
    der übliche Plan ohne Tippen geht.
28. **Eine Leiste:** Läuft ein Training, trägt seine Leiste auch die Pause („Oberkörper · 34:12 ·
    Pause 1:12“) und die Timer-Leiste aus 0131 bleibt weg.
29. **Die Zeile über den Übungen ist immer gleich hoch** (Pause und „wird gesendet“ kommen und gehen
    mit jedem Tipp), damit die Sätze unter dem Daumen nicht springen – Befund aus dem Simulator.
30. **„Fertig“ über die Adresse:** `/sport/training?id=…&fertig=1&dauer=52` öffnet „Fertig“
    vorbelegt; so führt „Fertig um 18:52“ auf „Heute“ direkt hinein. Dazu Schnellwahl 30/45/60/90
    min wie im Blatt aus 0111.
31. **Sportarten ohne Erfassungsform in der Tabelle** zählen als „Übungen“, wenn sie Krafttraining,
    Kardio (Geräte), Functional, Matte / Core oder Mobility sind; ein Training mit Übungen zeigt sie
    immer.
32. **Ein laufendes Training hat auf seiner Seite „Bearbeiten“ und „Weiter trainieren“**; das Blatt
    zeigt dann keine Dauer.
33. **Die Datenbank prüft dieselben Grenzen wie Zod**: Wdh. und Versuche ganze 0–999, kg 0–1 000,
    Zeit ganze 0–86 400 s, Strecke ganze 0–100 000 m, Name 1–60, Erfassungsart 1–40, Pause ganze
    0–3 600 s, IDs als UUID, Abhak-Zeit als ISO-Zeit mit Zone; unbekannte Felder nur einfache Werte.
    Start nicht vor 2020 und höchstens einen Tag in der Zukunft. Folge: Eine Grenze wird erst in einer
    Migration, dann in der App erweitert (Security-Check: ein zu großer Wert machte das Dokument auf
    anderen Geräten ungültig).
34. **Zweite Migration** `20261211100804_workouts_training_guard.sql` für diese Prüfungen und
    `updated_by`; die erste bleibt unverändert.
35. **Cache-Version 33** (0133 hat 32 genommen). Gewichte formatiert `formatKg` (`formatDecimal` gehört
    zu 0133).

## Daten

- **`workouts` neu:** `status text not null default 'done'` (`running` · `done`), `started_at
timestamptz` (Pflicht bei `running`), `capture text` (Mitschrift, null oder 1–4 000), `updated_by
uuid` (→ `profiles`, `on delete set null`, vom Trigger gesetzt). `duration_s` darf bei `running`
  null sein. Neue Prüfung `workouts_doc_valid` ersetzt `workouts_fields_valid` (Form der Übungen, 64 KB
  inklusive Mitschrift). Grants für `status`, `started_at`, `capture` bei insert/update; `updated_by`
  ohne Grant. `save_workout` nimmt die neuen Felder; `sync_pull` und `delete_workout` unverändert.
  Bestehende Zeilen werden `done` (Standardwert). Cache-Version + 1.
- **Dokument** (`WorkoutSchema`): `status`, `startedAt`, `durationS` (null bei „läuft“), `capture`,
  `updatedBy` (nur gelesen); Übung `{id, exerciseId?, name ≤ 60, logType?, restS?, sets}`; Satz
  `{id, reps?, weightKg?, durationS?, distanceM?, attempts?, doneAt?}`, beide offen für fremde Felder.
- **Auf dem Gerät:** `TimerRun` (Pausen-Timer) bekommt optional `source: {workoutId, exerciseId}`.
- **Personenbezogen:** Mitschrift und Sätze sind wie Notiz und Dauer für den Haushalt sichtbar
  (Enrico, 09.12.); `updated_by` zeigt, wer zuletzt geändert hat.

## Risiken

| Risiko                                                                 | Gegenmaßnahme                                                                         | Test                                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------- |
| Fremder Haushalt oder Abgemeldete lesen oder ändern laufende Trainings | RLS und Grants aus 0111 unverändert, neue Spalten in denselben Policies               | pgTAP (AC-053)                          |
| Gerät fälscht „zuletzt geändert von“                                   | Trigger setzt `updated_by := auth.uid()`, kein Grant auf die Spalte                   | pgTAP (AC-052)                          |
| Ungültiges oder tief verschachteltes Dokument belastet andere Geräte   | Zod im Gerät, `workouts_doc_valid` in der Datenbank                                   | Unit + pgTAP (AC-051)                   |
| Viele Tipps erzeugen viele Einträge oder verlieren Zwischenstände      | Warteschlange fasst je Training zusammen; jeder Stand baut auf dem überlagerten Cache | Unit `training-commands` (AC-048)       |
| Ältere App löscht unbekannte Felder beim Abhaken                       | `looseObject` für Übung und Satz                                                      | Unit (AC-054)                           |
| Zwei laufende Trainings einer Person (zwei Geräte offline)             | keine harte Regel, Start führt ins neueste, 6-h-Vorschlag                             | Unit (AC-043)                           |
| Abgelehntes Training geht im Modus verloren                            | „Nicht gespeichert“ mit „Verwerfen“ wie 0111                                          | Unit + e2e (AC-050, Ablehnung gestellt) |
| Direktes Update ohne neues `edited_at` behält falsches „geändert von“  | Trigger vergleicht alle Inhaltsfelder, nicht nur `edited_at` (Entscheidung 19)        | pgTAP                                   |
| Unsinnige Startzeit (`infinity`, 1900, Zukunft) stört Dauer und 6 h    | Prüfung in `workout_doc_valid` und im Trigger                                         | pgTAP                                   |
| Ein Wert jenseits der Grenzen macht das Training auf Geräten ungültig  | Grenzen in Datenbank und Zod gleich (Entscheidung 33); Rest: erst Migration, dann App | pgTAP + Unit (AC-051)                   |
| Bestehende Trainings werden durch die neue Prüfung ungültig            | Standard `done`, alte Zeilen haben Dauer und leere Übungen; Migration prüft vorher    | pgTAP (bestehende Zeile bleibt gültig)  |
| Migration bricht laufende Warteschlangen-Einträge alter Form           | `save_workout` nimmt fehlende `status`/`capture` als `done`/null                      | pgTAP (Dokument im Format von 0111)     |

## Umsetzung

- [x] 1. core: Einheiten (`sport/units.ts`) rot, dann grün (AC-021 bis AC-024)
- [x] 2. core: `WorkoutSchema` mit Zustand, Mitschrift, offenen Feldern; Trainings-Logik
      (`sport/training.ts`: starten, Übung/Satz, Abhaken, „Letztes Mal“, Bestwert, Pause, Summen,
      vergessen) rot, dann grün (AC-015 bis AC-019, AC-025 bis AC-030, AC-033, AC-037, AC-042, AC-043,
      AC-051, AC-054)
- [x] 3. Migration und pgTAP rot, dann grün (AC-051 bis AC-053, alte Dokumente)
- [x] 4. api: Mapping, Dokument, Fake-Server, Befehle und Hooks, Cache-Version, Typen (AC-048 bis AC-050)
- [x] 5. Oberfläche: Starten, Trainingsmodus, Satz bearbeiten, Übung hinzufügen, Fertig, Leiste,
      Ansicht, Zeilen, leere Zustände (AC-001 bis AC-020, AC-031, AC-032, AC-034 bis AC-041,
      AC-044 bis AC-047, AC-055, AC-056)
- [x] 6. Glossar (Trainingsmodus, Mitschrift, „Letztes Mal“, Bestwert, laufendes Training)
- [x] 7. e2e `rundgang-sport-0132.spec.ts` mit eigener Konfiguration ohne Reset
- [x] 8. `/security-check` und `spec-auditor`; Funde beheben oder unter „Risiken“
- [x] 9. Selbsttest: Desktop und Handy (Playwright), iPhone-Simulator, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` und `pnpm exec supabase test db`
      grün

## Nachweis

- **Rot zuerst, dann grün (core):** `sport/units.test.ts` (Modul fehlte, dann 9 grün),
  `sport/training.test.ts` (Modul fehlte, dann grün; später `usesExercises` und
  `recentExerciseChoices` 4 rot, dann 38 grün), `sport/set-form.test.ts` (Modul fehlte, dann 5 grün),
  `workouts.test.ts` (Zustand, Mitschrift, offene Felder rot, dann grün; nach dem Security-Check
  „Objekt als unbekannter Wert“ 1 rot, dann 25 grün). `url-params.test.ts` (2 neue für `training`
  und `trainingseinheit`) erst nach dem Code geschrieben, nicht rot gezeigt. core gesamt 3 134 grün,
  api 1 329 grün (`commands-training.backend.test.ts` 10), Cache-Version 33.
- **pgTAP:** `workouts_training_mode.test.sql` (64) und `workouts_training_guard.test.sql` (21) erst
  rot (Spalten, Prüfung, Trigger fehlten: 53 von 64 rot; beim Guard 11 rot), dann grün; die 64-KB-Tests aus 0111
  füllen jetzt ein unbekanntes Feld statt eines zu langen Namens. Gesamt 81 Dateien, 3 674 Tests:
  alle eigenen grün; einzig `schema_lint` Test 13 schlug zuletzt fehl wegen
  `private.set_equipment_photos` aus einer fremden Migration (`20261211100805_equipment_photos`), die
  ein anderer Agent in die geteilte lokale Datenbank gespielt hat und die nicht auf diesem Zweig
  liegt.
- **e2e** (`rundgang-sport-0132.spec.ts`, Sport-Dev-Server 8831, `tmp/0132/pw.config.ts`, ohne
  Reset, Daten mit „Sport0132“ und danach gelöscht): 6/6 grün – ein Daumen (AC-001–003, 006, 008,
  011, 014–018, 020, 031, 032, 034, 035 mit Neuladen, 037, 038, 044, 045, 055); Keller offline und
  Nadja (AC-005, 013, 036, 046, 048, 049); einfache Sportart, leere Adressen, Graphit im hellen
  Modus, „Nachträglich eintragen“ mit Sportart, Seite eines laufenden Trainings (AC-004, 007, 009,
  010, 039, 056, REQ-012); vergessenes Training mit Playwright-Uhr (AC-041); Ablehnung durch den
  Server, gestellt mit 400/22023 (AC-050); neue Übung online im Katalog (AC-012). Dazu 0111 (3/3,
  angepasst an ⊕ = „Training starten“) und 0131 (3/3) grün.
- **Security-Check** (security-auditor): mittel – `updated_by` ließ sich mit direktem Update ohne
  `edited_at` umgehen → behoben (Entscheidung 19); niedrig – Startzeit unbegrenzt → behoben; niedrig
  – Grenzen nur im Gerät, ein Ausreißer leerte die Übungen auf anderen Geräten → behoben
  (Entscheidung 33); Hinweis – `looseObject` in Ordnung, jetzt nur einfache Werte. Alle mit pgTAP.
- **spec-auditor:** 46 von 56 AC mit Test; nachgezogen AC-004, 007, 012, 035 (Neuladen), 036, 050
  und „Bearbeiten“ bei laufendem Training (REQ-012), Glossar ergänzt. Ohne eigenen Test bleibt
  AC-047 (ehemaliges Mitglied: kein `+`, kein „Bearbeiten“; im Code über `readOnly`, wie 0111).
- **Selbsttest Playwright** (Handy 390 und Desktop 1440, hell und dunkel; Heute, Starten, leerer
  Modus, Übung suchen, Satz bearbeiten, Sätze mit Pause, Leiste, Fertig, Seite, Trainings, kein
  laufendes Training): in Ordnung; lange Namen werden in der Leiste und im Kopf von „Fertig“
  gekürzt.
- **iPhone-Simulator** (iPhone 17, iOS-Safari, hell und dunkel): Starten über den Chip, Übung
  suchen, Satz anlegen, Tipp hakt ab und startet die Pause, `+` kopiert, Halten öffnet „Satz
  bearbeiten“ ohne Text-Auswahl, Seite des laufenden Trainings mit beiden Knöpfen, Löschen mit
  Rückgängig. Befund behoben: die erscheinende Pause schob die Sätze unter dem Daumen nach unten
  (Entscheidung 29).
