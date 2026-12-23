---
status: umgesetzt
datum: 2026-12-11
---

# 0138 — Sport: Ziele

**Quelle:** Konzept `docs/product/sport/README.md`, Abschnitte 10 (Messen ist erwünscht, ohne Punkte
und Wochensieger; alle sehen alles, Filter „Nur ich“) und 11 „Ziele“ (Häufigkeit, Menge, Leistung,
Gemeinsam); Entwurf „Pläne und Ziele“ in `mockups.html` (`phone-plaene`). Enrico, 11.12.2026:
Sport-Phasen 0–8 freigegeben; diese Spec ist Teil 2 der Auswertung (Phase „Heute mit Duell,
Fortschritt, Ziele“), Teil 1 ist [0137](../0137-sport-heute-fortschritt/spec.md). Gesammelt auf
`feat/sport` (Skill `sammelzweig`), geht mit den anderen Sport-Specs nach `develop`.
**Kritischer Pfad:** ja: Migration, neue Tabelle mit RLS, Sync, Löschen.

## Ziel

Jede Person setzt sich in Sport Ziele – „3 × pro Woche“, „100 km im Monat“, „Bankdrücken 90 kg bis
31.03.“ – und Enrico und Nadja können sich ein gemeinsames Ziel setzen („Gemeinsam 400 km in 2027“).
Auf „Heute“ zeigt ein Balken je Ziel, wie weit man ist, mit Hochrechnung; unter „Fortschritt“ steht
die Ziellinie im Diagramm der Übung, mit der Schätzung, ob der Trend bis zum Datum reicht. Gelöst,
wenn Enrico „3 × pro Woche“ setzt, nach zwei Trainings „2 von 3 · noch 4 Tage“ auf „Heute“ sieht,
Nadja das Ziel sieht, aber nicht ändern kann, und ein erreichtes oder abgelaufenes Ziel unter
„Abgeschlossen“ landet.

## Nicht-Ziele

- Punkte, Ranglisten oder wer „mehr“ zum gemeinsamen Ziel beigetragen hat (Konzept Abschnitt 10).
- Lauf-Ziele mit Zeit für eine Strecke („5 km unter 25:00“) und km aus Läufen: Trainings tragen noch
  keine Strecke; das kommt mit dem Erfassen nach Strecke (Phase 4, eigene Spec). Bis dahin zählen km
  nur aus Sätzen mit Strecke (Entscheidung 6).
- Fortschreibungs-Regeln (Phase 6): die Antwort auf „reicht es?“ ist hier ein einfacher linearer
  Trend, als Schätzung beschriftet.
- Ziele ohne Netz anlegen, ändern, archivieren oder löschen (Regel 4: online, wie alles außer Einkauf,
  Packen und Trainings).
- Erinnerungen oder Mitteilungen an der Glocke zu Zielen; ein Tab „Ziele“ unter „Trainings“ (die
  Tab-Leiste von Sport baut Spec 0136).
- Ziele für eine andere Person setzen; Ziele für Sportarten, Muskelgruppen oder Körpergewicht.

## Anforderungen

Beispiele: heute ist Mi 09.12.2026 (KW 50 = 07.–13.12.), Haushalt Enrico und Nadja. „Training“ heißt
ein fertiges Training (Spec 0137, Entscheidung 2).

### Ziele setzen

> Ergänzt durch 0234: Häufigkeit und Menge für eine Sportart; neue Art „Strecke in Zeit“.

**REQ-001 — Häufigkeit.** Im Blatt „Ziel setzen“ wählt man „Häufigkeit“, eine Anzahl Trainings und
„pro Woche“ oder „pro Monat“, dazu den Zeitraum: „Jede Woche“ (laufend, ab der aktuellen Woche),
„Nur diese Woche“ oder „Nur nächste Woche“ (beim Monat entsprechend). Jedes fertige Training der
Person zählt, gleich welche Sportart. Offline: offline lesend (Speichern braucht Netz, Regel 4).

- AC-001: Angenommen Enrico unter „Ziele“ · Wenn er „Ziel setzen“ wählt, „Häufigkeit“, „3“, „pro
  Woche“ und „Speichern“ · Dann steht „3 × pro Woche“ unter „Aktiv“ mit seinem Punkt Und Nadja sieht
  es nach dem Abgleich
- AC-002: Angenommen das Blatt mit „Häufigkeit“ · Wenn die Anzahl „0“, „15“ (pro Woche), „61“ (pro
  Monat), „2,5“ oder leer ist · Dann steht unter dem Feld, was erlaubt ist („Zwischen 1 und 14“, „Ohne
  Nachkommastelle“; leer: Hinweis an „Speichern“) Und „Speichern“ ist aus Und der Server lehnt
  solche Werte ab (Unit, pgTAP)

**REQ-002 — Menge.** „Menge“ ist eine Zahl „km“ oder „Stunden“ je „Woche“, „Monat“, „Quartal“ oder
„Jahr“, mit demselben Zeitraum wie REQ-001. Stunden zählen die Dauer der Trainings, km die Strecke
der abgehakten Sätze mit Strecke (Entscheidung 6); das Blatt sagt das bei „km“. Offline: offline
lesend.

- AC-003: Angenommen Enrico · Wenn er „Menge“, „20“, „Stunden“, „pro Quartal“ speichert · Dann steht
  „20 Stunden im Quartal“ unter „Aktiv“
- AC-004: Angenommen das Blatt mit „Menge“ und „km“ · Dann steht dort „Zählt die Strecke abgehakter
  Sätze, z. B. Laufband oder Rudergerät. Läufe mit Strecke kommen später dazu.“
- AC-005: Angenommen das Blatt mit „Menge“ · Wenn „0“, „10000“ km, „2001“ Stunden oder „1,25“ steht ·
  Dann ist „Speichern“ aus mit dem Hinweis unter dem Feld Und der Server lehnt es ab (Unit, pgTAP)

**REQ-003 — Leistung.** „Leistung“ ist eine Übung aus dem Katalog mit der Erfassungsart „Gewicht ×
Wdh.“, „Wiederholungen“ oder „Zeit“, ein Zielwert in deren Einheit (kg, Wdh., m:ss) und ein Datum
„Bis“ nach heute. Offline: offline lesend.

- AC-006: Angenommen Enrico · Wenn er „Leistung“, die Übung „Bankdrücken“, „90“ und „Bis 31.03.2027“
  speichert · Dann steht „Bankdrücken 90 kg bis 31.3.“ unter „Aktiv“
- AC-007: Angenommen „Leistung“ mit „Plank“ (Zeit) · Wenn er „2:00“ einträgt · Dann heißt das Ziel
  „Plank 2:00 bis …“
- AC-008: Angenommen das Blatt mit „Leistung“ · Wenn keine Übung gewählt ist, der Zielwert „0“,
  „1001“ kg oder „abc“ ist oder „Bis“ heute oder früher · Dann ist „Speichern“ aus mit Hinweis Und der
  Server lehnt ein Leistungsziel ohne Übung oder Datum ab (Unit, pgTAP)
- AC-009: Angenommen die Übungssuche im Blatt · Dann bietet sie nur Übungen mit „Gewicht × Wdh.“,
  „Wiederholungen“ oder „Zeit“ an, ohne Tippen Enricos zuletzt trainierte (Unit)

**REQ-004 — Gemeinsam.** Bei „Häufigkeit“ und „Menge“ wählt man „Für mich“ oder „Gemeinsam“ (nur mit
mehr als einer Person im Haushalt). Ein gemeinsames Ziel gehört dem Haushalt: es zählt die Trainings
aller, und jedes Mitglied kann es ändern, archivieren und löschen. Offline: offline lesend.

- AC-010: Angenommen Enrico · Wenn er „Menge“, „Gemeinsam“, „400“ km, „pro Jahr“, „Nur 2027“
  speichert · Dann steht „Gemeinsam 400 km in 2027“ mit „startet am 1.1.“ Und Nadja kann es öffnen
  und ändern
- AC-011: Angenommen „Leistung“ · Dann gibt es keine Wahl „Gemeinsam“ Und der Server lehnt ein
  gemeinsames Leistungsziel ab (pgTAP)

### Ändern, löschen, archivieren

**REQ-005 — Ändern und löschen.** Ein Tipp auf ein Ziel öffnet es. Eigene und gemeinsame Ziele
lassen sich ändern (Werte, Zeitraum, Datum; nicht die Art und nicht für wen) und löschen; Löschen
hat „Rückgängig“. Ziele einer anderen Person öffnen nur zum Lesen. Offline: offline lesend.

- AC-012: Angenommen Enricos „3 × pro Woche“ · Wenn er „4“ einträgt und speichert · Dann steht „4 ×
  pro Woche“ da, auch bei Nadja
- AC-013: Angenommen Enricos Ziel · Wenn er „Ziel löschen“ wählt · Dann ist es weg Und „Ziel gelöscht“
  mit „Rückgängig“ erscheint Und „Rückgängig“ bringt es mit denselben Werten zurück
- AC-014: Angenommen Nadja öffnet Enricos „3 × pro Woche“ · Dann steht „Nur Enrico kann dieses Ziel
  ändern.“ ohne „Speichern“ und ohne „Ziel löschen“ Und Nadja kann es auch über die API nicht
  anlegen, ändern oder löschen (pgTAP)
- AC-015: Angenommen offline · Wenn ich „Ziele“ öffne · Dann sehe ich alle Ziele Und „Ziel setzen“,
  „Speichern“, „Archivieren“ und „Ziel löschen“ sind aus mit „Offline – zum Bearbeiten brauchst du
  Netz“

**REQ-006 — Abgeschlossen und Archiv.** Ein Ziel ist „abgeschlossen“, wenn es erreicht ist (ein
Leistungsziel; ein Ziel mit nur einem Zeitraum, dessen Summe den Zielwert erreicht), sein letzter
Tag vorbei ist („abgelaufen“) oder jemand es archiviert hat. „Archivieren“ hat „Rückgängig“; ein
archiviertes Ziel holt „Wieder aufnehmen“ zurück. Abgeschlossene Ziele stehen unter „Ziele“ im
Abschnitt „Abgeschlossen“ mit „Erreicht am 12.2.“, „Abgelaufen am 31.3.“ oder „Archiviert am 9.12.“.
Offline: offline lesend.

- AC-016: Angenommen Enricos „Bankdrücken 90 kg bis 31.3.“ und am 12.02. ein Training mit 90 kg × 3 ·
  Dann steht es unter „Abgeschlossen“ mit „Erreicht am 12.2.“ (Unit)
- AC-017: Angenommen „Bankdrücken 90 kg bis 31.3.“ ohne 90 kg · Wenn der 01.04. ist · Dann steht es
  unter „Abgeschlossen“ mit „Abgelaufen am 31.3.“ (Unit)
- AC-018: Angenommen Enricos „3 × pro Woche“ · Wenn er „Archivieren“ wählt · Dann steht es unter
  „Abgeschlossen“ mit „Archiviert am 9.12.“ Und „Ziel archiviert“ mit „Rückgängig“ erscheint Und
  „Wieder aufnehmen“ holt es zurück unter „Aktiv“
- AC-019: Angenommen keine Ziele · Wenn ich „Ziele“ öffne · Dann steht „Noch keine Ziele“ mit „Ziel
  setzen“ Und ohne abgeschlossene Ziele gibt es keinen Abschnitt „Abgeschlossen“

### Fortschritt eines Ziels

**REQ-007 — Häufigkeit mit Serie.** Ein Häufigkeitsziel zeigt die Trainings im laufenden Zeitraum
(Woche Mo–So, Kalendermonat) gegen den Zielwert als Balken mit „2 von 3 · noch 4 Tage“, ab Erreichen
„3 von 3 · erreicht“, und die Serie: wie viele Zeiträume in Folge das Ziel erreicht wurde („4 Wochen
in Folge“, ab 2); der laufende zählt, sobald er erreicht ist, und bricht die Serie nicht, solange er
läuft. Offline: offline vollständig (aus dem Cache).

- AC-020: Angenommen „3 × pro Woche“ und Enrico mit Trainings am Mo 07.12. und Mi 09.12. · Dann zeigt
  der Balken 2/3 mit „2 von 3 · noch 4 Tage“ (Unit + e2e)
- AC-021: Angenommen „3 × pro Woche“ seit KW 46 und je 3 Trainings in KW 47, 48, 49, in KW 46 nur 2, in
  KW 50 bisher 1 · Dann steht „3 Wochen in Folge“ (Unit)
- AC-022: Angenommen ein laufendes Training und eines von Nadja · Dann zählt keines für Enricos Ziel
  (Unit)

**REQ-008 — Menge mit Hochrechnung.** Ein Mengenziel zeigt die Summe im laufenden Zeitraum als
Balken mit „38 von 100 km · noch 22 Tage“ und ab dem zweiten Tag des Zeitraums die Hochrechnung bis
zu seinem Ende („Hochrechnung ≈ 127 km“): Summe ÷ vergangene Tage × Tage des Zeitraums. Offline:
offline vollständig.

- AC-023: Angenommen „100 km im Monat“ und bis 09.12. 38 km aus Laufband-Sätzen · Dann steht „38 von
  100 km · noch 22 Tage“ und „Hochrechnung ≈ 131 km“ (Unit)
- AC-024: Angenommen „20 Stunden im Quartal“ und Trainings mit 58 und 45 min · Dann steht „1,7 von
  20 Stunden“ (Unit)
- AC-025: Angenommen der erste Tag eines Zeitraums · Dann gibt es keine Hochrechnung (Unit)
- AC-026: Angenommen ein km-Ziel und im Haushalt noch kein Satz mit Strecke · Dann steht beim Ziel
  „0 von 100 km“ und „Noch keine Strecke erfasst“ (Unit)

**REQ-009 — Leistung mit Trend.** Ein Leistungsziel zeigt den besten Wert der Übung in den letzten
12 Wochen gegen den Zielwert als Balken mit „80 kg · bis 31.3.“ und die Schätzung, ob der Trend
reicht: eine Gerade durch die besten Werte je Training der letzten 12 Wochen (mindestens 3
Trainings über mindestens 7 Tage), fortgeschrieben bis „Bis“: „Trend reicht: ≈ 92,5 kg am 31.3.
(geschätzt)“ oder „Trend reicht nicht: ≈ 86 kg am 31.3. (geschätzt)“; zu wenig Trainings: „Für
eine Schätzung braucht es 3 Trainings mit Bankdrücken“. Offline: offline vollständig.

- AC-027: Angenommen Enrico mit Bankdrücken 70 kg (14.10.), 75 kg (11.11.), 80 kg (09.12.) und Ziel 90
  kg bis 31.03.2027 · Dann steht „80 kg · bis 31.3.“ Und „Trend reicht: ≈ 100 kg am 31.3.
  (geschätzt)“ (Unit)
- AC-028: Angenommen 80, 80, 80 kg · Dann steht „Trend reicht nicht: ≈ 80 kg am 31.3. (geschätzt)“
  (Unit)
- AC-029: Angenommen zwei Trainings mit Bankdrücken · Dann steht „Für eine Schätzung braucht es 3
  Trainings mit Bankdrücken“ (Unit)

**REQ-010 — Gemeinsam: ein Balken, zwei Farben.** Ein gemeinsames Ziel zeigt einen Balken mit einem
Abschnitt je Person in ihrer Personenfarbe (Trainings ehemaliger Mitglieder grau), ohne Rangfolge.
Vor dem ersten Tag steht „startet am 1.1.“ ohne Balken. Offline: offline vollständig.

- AC-030: Angenommen „Gemeinsam 10 × pro Monat“, Enrico mit 3 und Nadja mit 2 Trainings im Dezember ·
  Dann zeigt der Balken 5/10, davon 3 in Enricos und 2 in Nadjas Farbe, mit „5 von 10 · noch 22
  Tage“ (Unit + e2e)

### Wo Ziele stehen

**REQ-011 — Ziele auf „Heute“.** „Heute“ zeigt den Abschnitt „Ziele“ mit je einem Balken für die
aktiven und bevorstehenden Ziele der gezeigten Personen (Personen-Filter, Spec 0137) und die
gemeinsamen Ziele, dazu Ziele, die in den letzten 7 Tagen erreicht wurden („erreicht ✓“). „Alle
Ziele“ öffnet die Seite „Ziele“. Ohne Ziele steht dort leise „Noch keine Ziele“ mit „Ziel setzen“.
Offline: offline lesend.

- AC-031: Angenommen Enricos „3 × pro Woche“ und Nadjas „100 km im Monat“ · Wenn Enrico „Heute“ mit
  „Nur ich“ öffnet · Dann steht unter „Ziele“ nur „3 × pro Woche“ Und mit „Alle“ beide, jeweils mit
  dem Punkt der Person
- AC-032: Angenommen ein archiviertes und ein vor 10 Tagen erreichtes Ziel · Dann stehen sie nicht
  auf „Heute“ (Unit)
- AC-033: Angenommen keine Ziele · Wenn ich „Heute“ öffne · Dann steht unter „Ziele“ „Noch keine
  Ziele“ mit „Ziel setzen“, das das Blatt öffnet

> Ersetzt durch 0152 (REQ-002, REQ-004): „Ziele“ ist ein Reiter von „Fortschritt“ (`?reiter=ziele`), `/sport/ziele` leitet dorthin; „Ziel setzen“ nur im Kopf.

**REQ-012 — Seite „Ziele“.** Unter `/sport/ziele` stehen „Aktiv“ (aktive und bevorstehende) und
„Abgeschlossen“ (REQ-006), je Ziel Titel, Person, Balken und Zeile wie auf „Heute“, oben der
Personen-Filter und „Ziel setzen“. Desktop und Tablet: Seitenleiste, Gruppe „Auswertung“ mit
„Ziele“. Handy: „Alle Ziele“ auf „Heute“ und „Ziele“ in den Sport-Einstellungen (Abschnitt „Körper“
wird „Auswertung“). Offline: offline lesend.

- AC-034: Angenommen Desktop · Wenn ich in der Seitenleiste „Ziele“ wähle · Dann öffnet „Ziele“ Und
  der Eintrag ist markiert
- AC-035: Angenommen Handy · Wenn ich auf „Heute“ „Alle Ziele“ tippe · Dann öffnet „Ziele“ Und
  „‹ Heute“ führt zurück

**REQ-013 — Ziellinie unter „Fortschritt“.** Im Diagramm einer Übung steht je Leistungsziel einer
gezeigten Person mit passendem Wert (Gewicht → „Gewicht“, Wiederholungen, Zeit) eine gestrichelte
Linie in ihrer Farbe beim Zielwert; die Achse reicht bis zum Zielwert. Unter dem Diagramm steht je
Ziel „Ziel 90 kg bis 31.3.“ mit der Trendzeile aus REQ-009. Offline: offline vollständig.

- AC-036: Angenommen Enricos „Bankdrücken 90 kg bis 31.3.“ · Wenn er unter „Fortschritt“ „Bankdrücken“
  mit „Gewicht“ ansieht · Dann gibt es eine Ziellinie bei 90 Und darunter „Ziel 90 kg bis 31.3. ·
  Trend reicht …“ (Unit + e2e)
- AC-037: Angenommen derselbe Fall mit „Volumen“ oder „1RM geschätzt“ · Dann gibt es keine Ziellinie
  (Unit)

### Ehemalige Mitglieder und Sicherheit

**REQ-014 — Ziele beim Austritt.** Verlässt jemand den Haushalt, bleiben seine eigenen Ziele ohne
Person mit „Ehemaliges Mitglied“ unter „Abgeschlossen“; jedes Mitglied darf sie nach einer Rückfrage
löschen, niemand ändern. Gemeinsame Ziele bleiben, wie sie sind. Offline: offline lesend.

- AC-038: Angenommen Lea mit einem Ziel verlässt den Haushalt · Dann steht es unter „Abgeschlossen“
  mit „Ehemaliges Mitglied“ (pgTAP + Unit)
- AC-039: Angenommen das Ziel eines ehemaligen Mitglieds · Wenn Enrico es öffnet · Dann gibt es nur
  „Ziel löschen“ mit Rückfrage Und über die API ändert er es nicht und übernimmt es nicht (pgTAP)

**REQ-015 — Nur der eigene Haushalt.** Ziele sieht nur, wer Mitglied des Haushalts ist; Abgemeldete
nichts; kein Ziel wandert in einen anderen Haushalt oder zu einer anderen Person; jede Änderung
erreicht alle Geräte über den Abgleich. Offline: entfällt (Regel des Servers).

- AC-040: Angenommen ein Mitglied eines anderen Haushalts · Wenn es Ziele liest, anlegt, ändert oder
  löscht · Dann sieht es nichts Und nichts ändert sich (pgTAP)
- AC-041: Angenommen abgemeldet (`anon`) · Wenn `sport_goals` gelesen oder geschrieben wird · Dann
  ist das verweigert (pgTAP)
- AC-042: Angenommen ein eigenes Ziel · Wenn es in einen anderen Haushalt, zu einer anderen Person
  oder zu „Gemeinsam“ wechseln soll · Dann lehnt der Server ab (pgTAP)
- AC-043: Angenommen ein Ziel · Wenn es angelegt, geändert und gelöscht wird · Dann setzt der Server
  `updated_at`, legt einen Grabstein an, und `sync_pull` liefert `sport_goals` (pgTAP)

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico nicht erreichbar; Empfehlungen des Agenten, im
Vorschau-Test prüfen):

1. **Eine Tabelle `sport_goals` auf dem Diff-Weg** (`apply_changes`, wie Körperdaten, Spec 0133):
   jede Aktion ändert eine Zeile, „Rückgängig“ ist das Gegenstück des Diffs. Kein eigenes RPC.
2. **„Gemeinsam“ ist eine eigene Spalte `shared`**, nicht `member_id = null`: `null` heißt schon
   „Ehemaliges Mitglied“ (Spec 0111, 0133). Gemeinsam ⇒ keine Person.
3. **Rechte:** ein eigenes Ziel legt nur die Person an, ändert und löscht nur sie (RLS `member_id =
auth.uid()`, wie Körperdaten); ein gemeinsames jedes Mitglied; Ziele anderer nur lesen. Es gibt
   keinen Update-Grant auf `member_id`, `shared`, `kind` und `household_id`: ein Ziel wechselt nie
   Person, Art oder Haushalt.
4. **Arten und Grenzen:** Häufigkeit 1–14 je Woche, 1–60 je Monat (ganze Zahlen); Menge 1–9 999 km
   oder 0,5–2 000 Stunden, je eine Nachkommastelle; Leistung 1–1 000 kg (eine Nachkommastelle),
   1–999 Wdh., 0:01–24:00:00. Leistungsziele nur für die Erfassungsarten „Gewicht × Wdh.“,
   „Wiederholungen“ und „Zeit“: „Strecke/Zeit“ und „Versuch“ haben kein „besser“, das ohne Strecke
   und Pace sinnvoll wäre. Der Wert folgt der Erfassungsart (Gewicht bei „Gewicht × Wdh.“).
5. **Zeiträume sind Kalenderzeiträume** (Woche Mo–So, Monat, Quartal, Jahr) nach dem Tag des
   Trainings. „Jede Woche“ beginnt mit der laufenden Woche, die ganz zählt, auch Trainings vor dem
   Anlegen. „Nur diese/nächste …“ setzt Anfang und Ende des einen Zeitraums. Gespeichert als
   `starts_on`/`ends_on` (Ende leer = laufend).
6. **km zählen aus Sätzen mit Strecke**: die Summe `distanceM` der abgehakten Sätze der Übungen mit
   der Erfassungsart „Strecke/Zeit“ (Laufband, Rudergerät), an einer Stelle (`workoutDistanceM`).
   Kommt die Strecke am Training (Phase 4), zählt diese Funktion sie mit, ohne Änderung an Zielen. Bis
   dahin sagen Blatt und Ziel, was zählt (AC-004, AC-026), statt die Art zu verstecken.
7. **Stunden = Dauer der fertigen Trainings**, angezeigt mit einer Nachkommastelle.
8. **Serie nur bei Häufigkeit** (Konzept), gerechnet wie die Wochenserie (Spec 0137, Entscheidung 3),
   ab dem ersten Zeitraum des Ziels.
9. **Hochrechnung linear** über die vergangenen Tage des Zeitraums, ab Tag 2, mit „≈“; nur für das
   laufende Ziel.
10. **Trend statt Fortschreibung:** kleinste Quadrate über den besten Wert je Training der letzten
    12 Wochen (Tage als x), ab 3 Trainings über mindestens 7 Tage, ausgewertet am Tag „Bis“; kg auf
    0,5 gerundet. Immer „(geschätzt)“. Wenn Phase 6 Fortschreibungs-Regeln bringt, kann sie diese
    Schätzung ersetzen. „Aktueller Wert“ = bester der letzten 12 Wochen; „erreicht“ = erstes Training
    ab `starts_on` mit einem Wert ≥ Ziel.
11. **Abgeschlossen wird berechnet** (erreicht, abgelaufen), archiviert ist eine Spalte
    `archived_on`: so verschwindet ein erreichtes Ziel ohne Klick, und ein laufendes („3 × pro
    Woche“) lässt sich beenden, ohne es zu löschen. Ein abgelaufenes Ziel holt man durch Ändern des
    Datums zurück.
12. **Erreichte Ziele bleiben 7 Tage auf „Heute“** mit „erreicht ✓“, damit man den Erfolg sieht.
13. **Eigene Seite „Ziele“** (`/sport/ziele`, Herkunft `ziele`) unter „Auswertung“; das Konzept sieht
    Ziele als Tab unter „Trainings“ – die Tabs baut Spec 0136, sie kann die Seite dort einhängen.
    Am Handy heißt der Einstellungs-Abschnitt „Körper“ jetzt „Auswertung“ mit „Körper und Gewicht“
    und „Ziele“.
14. **Titel aus den Werten**, kein freier Name: „3 × pro Woche“, „100 km im Monat“, „20 Stunden im
    Quartal“, „Bankdrücken 90 kg bis 31.3.“, „Gemeinsam 400 km in 2027“ (ein Zeitraum: „in 2027“,
    „im Dezember 2026“, „im 1. Quartal 2027“, „in KW 51“).
15. **Personen-Filter:** „Heute“ und „Ziele“ zeigen die Ziele der gezeigten Personen und immer die
    gemeinsamen (sie gehören allen). Ziele ehemaliger Mitglieder nur bei „Alle“.
16. **Ehemalige:** zusammengesetzter Fremdschlüssel `(household_id, member_id)` mit `on delete set
null (member_id)`, wie Trainings und Körperdaten. Ihre Ziele gelten als abgeschlossen. Löschen
    mit Rückfrage statt „Rückgängig“ (Rückgängig müsste personenlose Ziele annehmen, Spec 0133,
    Entscheidung 4).
17. **Ziellinie nur bei Leistungszielen** und nur im passenden Wert (REQ-013); Mengen- und
    Häufigkeitsziele haben auf „Fortschritt“ keine Linie, die Wochenbalken zeigen Trainings, nicht
    km.
18. **Die Übung eines Leistungsziels** speichert ID und Namen als Kopie (`exercise_id`,
    `exercise_name`, wie im Training): ein gelöschter Katalogeintrag lässt das Ziel stehen; gezählt
    werden Übungen im Training mit dieser ID, ohne ID mit demselben Namen.

## Daten

- **Neu `sport_goals`** (Ziel): `id`, `household_id`, `member_id` (null bei gemeinsamen Zielen und
  ehemaligen Mitgliedern), `shared boolean not null default false`, `kind` (`frequency` · `amount` ·
  `performance`), `period` (`week` · `month` · `quarter` · `year`, null bei Leistung), `metric`
  (`km` · `hours` bei Menge, `weight` · `reps` · `time` bei Leistung, sonst null), `exercise_id`,
  `exercise_name` (nur Leistung), `target numeric(7,2) not null` mit Prüfung auf eine
  Nachkommastelle (sonst würde „1,25“ still gerundet), `starts_on date not null`, `ends_on date`
  (Pflicht bei Leistung), `archived_on date`, Zeitstempel.
- Checks je Art (Entscheidung 4), `ends_on >= starts_on`, Daten 2000–2100, gemeinsam ⇒ ohne Person
  und nicht Leistung, Name 1–60 Zeichen ohne Steuerzeichen. RLS mit vier Policies (Lesen: Haushalt;
  Anlegen und Ändern: eigenes oder gemeinsames; Löschen: eigenes, gemeinsames oder ehemaliges),
  Grants nur `authenticated` (Update ohne `member_id`, `shared`, `kind`, `household_id`),
  `attach_sync_triggers`, Indizes `(household_id, updated_at)` und `(household_id, member_id)` (Fremdschlüssel zur
  Person), `sync_pull`, `apply_changes`. Cache-Version 37 (35 und 36 belegen Spec 0135 und 0136).
- Personenbezug: Ziele sind für den Haushalt sichtbar (Konzept: alle sehen alles), gehen mit dem
  Haushalt, bleiben beim Austritt ohne Person. Kein KI-Zugriff.

## Risiken

| Risiko                                                  | Gegenmaßnahme                                                                             | Test                                  |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------- |
| Fremder Haushalt liest oder schreibt Ziele              | RLS je Operation über `my_household_ids`, Grants nur `authenticated`                      | pgTAP (AC-040)                        |
| Abgemeldet erreicht die Tabelle                         | keine Grants für `anon`                                                                   | pgTAP (AC-041)                        |
| Mitglied legt oder ändert ein Ziel einer anderen Person | RLS: eigenes nur mit `member_id = auth.uid()`; gemeinsam nur mit `shared` und ohne Person | pgTAP (AC-014)                        |
| Ziel wechselt Haushalt, Person, Art oder wird gemeinsam | kein Update-Grant auf diese Spalten; Check gemeinsam ⇒ ohne Person                        | pgTAP (AC-042)                        |
| Ziel eines Ehemaligen geändert oder erfunden            | Policies verlangen Person oder `shared`; Löschen ohne „Rückgängig“                        | pgTAP (AC-039)                        |
| Ungültige Werte (Bereich, Art, fehlende Übung, Datum)   | Checks in der Tabelle, Prüfung im Gerät vor dem Senden                                    | pgTAP + Unit (AC-002, AC-005, AC-008) |
| Änderung erreicht andere Geräte nicht                   | `updated_at`- und Lösch-Trigger, `sync_pull`, Austritt als Update                         | pgTAP (AC-038, AC-043)                |
| Schreiben scheitert (offline, Server lehnt ab)          | online-only mit Hinweis; der Diff nimmt die lokale Änderung zurück, Toast                 | API-Test (abgelehntes Schreiben)      |
| „1,25“ würde still gerundet                             | `numeric(7,2)` mit Check auf eine Nachkommastelle                                         | pgTAP (AC-005)                        |
| `exercise_id` einer fremden Übung (Security-Hinweis)    | gewollt ohne Fremdschlüssel (Entscheidung 18); nur im Gerät gegen den eigenen Cache       | –                                     |
| Schätzung wird als Versprechen gelesen                  | immer „≈“ und „(geschätzt)“, erst ab 3 Trainings                                          | Unit (AC-027–AC-029)                  |

## Umsetzung

- [x] 1. pgTAP `sport_goals.test.sql` rot, dann Migration `sport_goals` mit Tabelle, Checks, RLS,
      Grants, `apply_changes`, `sync_pull`; `sync_pull`- und `manage_household`-Tests ergänzt
      (AC-002, AC-005, AC-008, AC-011, AC-014, AC-038 bis AC-043)
- [x] 2. core `sport/goals.ts`: Typen, Prüfungen, Zeiträume, Titel, Fortschritt, Serie, Hochrechnung,
      Trend, Status, Auswahl für „Heute“ und „Fortschritt“ (AC-002 bis AC-032, AC-036 bis AC-038)
- [x] 3. api: Tabelle, Mapping, Befehle, Hook, Fake-Server, Typen, Cache-Version (AC-001, AC-012,
      AC-013, AC-014, AC-018, AC-039)
- [x] 4. ui: `GoalBar`, Ziellinie in `LineChart` (AC-030, AC-036)
- [x] 5. Oberfläche: Blatt „Ziel setzen“, Seite „Ziele“, Abschnitt auf „Heute“, Ziellinie unter
      „Fortschritt“, Navigation (AC-001 bis AC-037)
- [x] 6. Glossar: Ziel, Häufigkeitsziel, Mengenziel, Leistungsziel, gemeinsames Ziel, Hochrechnung,
      Trend (Ziel), Ziele (Seite)
- [x] 7. `/security-check` und `spec-auditor`; Funde beheben oder unter „Risiken“
- [x] 8. Selbsttest: Desktop und Handy (Playwright), iPhone-Simulator, hell und dunkel; e2e
      `rundgang-sport-ziele-0138.spec.ts` mit eigener Konfiguration
- [x] Nachweis: `pnpm format && pnpm check`, `pnpm build:web` und `pnpm exec supabase test db` grün

## Nachweis

- Rot → grün: pgTAP `sport_goals.test.sql` 66/66 rot (Tabelle fehlt) → 85/85 grün, davon „1,25 km“
  erst rot, dann grün mit `numeric(7,2)` und Check; core `sport/goals.test.ts` rot (Modul fehlt) →
  35 grün, `chartGoalText` und `distanceHint` je erst rot; `url-params.test.ts` rot → grün; api
  `commands-goals.backend.test.ts` rot → 12 grün; ui `chart-layout`/`charts` 6 rot → 15 grün;
  `CACHE_VERSION` 37 erst rot (0136 belegt 36). Ausgaben in `tmp/0138/*-red.txt`.
- `pnpm format && pnpm check` grün (core 3277, api 1383, ui 2358 Tests, Coverage-Schwellen
  gehalten), `pnpm build:web` grün.
- `pnpm exec supabase test db` (geteilte lokale DB, ohne Reset): alle Dateien der Spec grün;
  `schema_lint` Test 13 und `writable_columns` Test 11 scheitern nur an noch nicht gemergten
  Migrationen anderer Agenten in derselben DB (`workouts_track`, `progression_rule`).
- e2e `rundgang-sport-ziele-0138.spec.ts` mit eigener Konfiguration (`tmp/0138/pw.config.ts`, Port
  8891, ohne Reset): 6/6 Handy und 6/6 Desktop; `rundgang-sport-fortschritt-0137` weiter 6/6.
- Selbsttest: Playwright Desktop und Handy, hell und dunkel (Heute, Ziele, Blatt neu/ändern,
  Fortschritt mit Ziellinie); iPhone-Simulator (iPhone Air) hell und dunkel: Ziele, Blatt mit
  Zifferntastatur, „Ziel gesetzt“, Heute. Gefunden und behoben: „Einheit“ stand am Handy schief
  neben dem Feld (jetzt darunter), „Alle Ziele“ als kleiner Link.
- `/security-check`: keine Befunde, ein Hinweis (`exercise_id` ohne Fremdschlüssel, gewollt).
  `spec-auditor`: AC-002/AC-005 angepasst bzw. behoben, Testlücken AC-026 (jetzt `distanceHint` in
  core) und AC-035 („‹ Heute“ im e2e) geschlossen, Glossar korrigiert.
