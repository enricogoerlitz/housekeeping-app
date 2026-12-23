---
status: umgesetzt
datum: 2026-12-21
---

# 0171 — Logik, Texte und Blätter (Review 5)

**Quelle:** UX-Review 5 vom 21.12.2026, Paket 0171 (`tmp/ux-review-5/PAKETE.md`): BL-02–BL-05,
BL-07–BL-10, BL-12–BL-18, TF-10, TF-11, TF-12, TF-14, TF-21, TF-22, TS-13, WN-16. Enrico hat alle
„sollte“ und Nice-to-have freigegeben. **Kritischer Pfad:** nur TF-21 (Löschen und Migration, REQ-012,
siehe „Risiken“); BL-02 berührt den Haushaltswechsel im Gerätezustand, nicht Sync oder Cache
(Entscheidung 1).

## Ziel

Was die App meldet, stimmt: Ein Haushaltswechsel wird nur gemeldet, wenn er geschehen ist; Reste
sagen, was es gibt; Getipptes geht nicht ohne Rückfrage verloren. Gleiche Dinge heißen gleich und
sehen gleich aus (Löschen in Tinte, „KI-Agent“), Knöpfe stehen dort, wo man sie braucht, und Hinweise
oben schieben die Seite nicht ruckartig.

## Nicht-Ziele

- Keine Änderung am Fensterkopf selbst (Titel in der Kopfzeile oder darunter, `useTitleFit`): das
  gehört zu Paket 0167 (Fenster und Tastatur).
- Keine neuen Speichern-Wörter: „Anlegen“, „Einplanen“, „Speichern“ bleiben benannte Hauptknöpfe
  nach DESIGN.md („Fensterkopf“).
- Kein neues Verhalten beim Wischen und Navigieren (BL-01, BL-06, BL-11: Paket 0169).

## Anforderungen

### Logik

**REQ-001 — Wechsel nur melden, wenn er geschah.** „Du bist jetzt in …“ erscheint nur, wenn der
Haushalt danach wirklich der aktive ist; sonst „Wechseln hat nicht geklappt – bitte noch einmal.“
Quelle: BL-02. Offline: offline vollständig (Wechsel ist Gerätezustand).

- AC-001: Angenommen Enrico ist in „Enrico & Nadja“ und Mitglied von „WG Köln“ · Wenn er zu „WG Köln“
  wechselt · Dann ist „WG Köln“ aktiv und `switchHousehold` meldet `true`
- AC-002: Angenommen ein Haushalt, den das Gerät nicht kennt · Wenn zu ihm gewechselt werden soll ·
  Dann bleibt der aktive Haushalt und `switchHousehold` meldet `false`
- AC-003: Angenommen Enrico wechselt zu „WG Köln“, während ein Abgleich läuft · Wenn der Abgleich
  danach fertig wird · Dann bleibt „WG Köln“ aktiv

**REQ-002 — Reste nennen das Gericht.** Ein Reste-Eintrag heißt überall „Reste von <Gericht>“
(Fenster, Kalender, Mitteilung); nur ohne bekanntes Gericht „Reste von <Wochentag>“. Sein Fenster
zeigt das Foto des Rezepts und „Rezept öffnen“, aber kein „Auf die Liste“. Quelle: BL-04. Offline:
offline vollständig (lesen).

- AC-004: Angenommen „Reste“ von „Mango-Curry“ (Sonntag) · Wenn ich den Namen lese · Dann heißt er
  „Reste von Mango-Curry“
- AC-005: Angenommen Reste eines Freitext-Eintrags „Pizza“ · Wenn ich den Namen lese · Dann heißt er
  „Reste von Pizza“; ohne Rezept und Text „Reste von Donnerstag“, ohne Quelle „Reste“
- AC-006: Angenommen Reste von „Mango-Curry“ mit Foto · Wenn ich das Fenster des Eintrags öffne ·
  Dann stehen Foto und „Rezept öffnen“, „Auf die Liste“ fehlt

**REQ-003 — Sammlung: Abbrechen führt zurück.** Öffnet „Rezept hinzufügen“ in der Ansicht einer
Sammlung den Bearbeiten-Modus nur für das Fenster, beendet „Abbrechen“ im Fenster ohne Übernahme
auch den Bearbeiten-Modus. Nach „Übernehmen“ bleibt er (Spec 0037). Quelle: BL-05. Offline: offline
lesend (Hinzufügen braucht Netz).

- AC-007: Angenommen die Ansicht von „Sommerfest“ · Wenn ich „Rezept hinzufügen“ und im Fenster
  „Abbrechen“ tippe · Dann steht die Ansicht ohne Bearbeiten-Modus
- AC-008: Angenommen die Seite war schon im Bearbeiten-Modus · Wenn ich das Fenster abbreche · Dann
  bleibt der Bearbeiten-Modus

**REQ-004 — Getipptes fragt vor dem Verwerfen.** „Serie bearbeiten“ (Zurück und Schließen),
„Reisetasche anlegen/umbenennen“ und „Neuer Haushalt“ fragen „Änderungen verwerfen?“, sobald etwas
getippt ist, wie die übrigen Fenster (`discardFirst`). Quelle: TF-10. Offline: offline vollständig.

- AC-009: Angenommen „Serie bearbeiten“ mit geändertem Zusatz · Wenn ich „Zurück“ tippe · Dann fragt
  „Änderungen verwerfen?“; „Weiter bearbeiten“ lässt den Zusatz stehen
- AC-010: Angenommen „Serie bearbeiten“ ohne Änderung · Wenn ich „Zurück“ tippe · Dann steht ohne
  Frage wieder die Ansicht des Termins
- AC-011: Angenommen „Reisetasche anlegen“ mit Namen „R5 Drei“ · Wenn ich das Fenster schließe ·
  Dann fragt „Änderungen verwerfen?“
- AC-012: Angenommen „Haushalt wechseln“ mit „R5 WG“ im Feld „Neuer Haushalt“ · Wenn ich ✕ tippe ·
  Dann fragt „Änderungen verwerfen?“; leer schließt es ohne Frage

**REQ-005 — Keine Dublette des eben Angelegten.** Das Fenster „Aktivität anlegen“ warnt nach
„Anlegen“ nicht „Gibt es schon: <dieselbe Aktivität>“, während es geht. Quelle: TF-12. Offline:
offline lesend.

- AC-013: Angenommen „Aktivität anlegen“ mit „R5 Aktivität“ · Wenn ich „Anlegen“ tippe · Dann
  erscheint im gehenden Fenster kein „Gibt es schon“ und „Anlegen“ wird nicht grau

**REQ-006 — Cursor ans Ende.** Ein Tipp in ein Notizfeld eines Fensters, das den Cursor noch nicht
hat, setzt den Cursor ans Textende, wie im installierten Web-App-Fenster schon heute. Quelle: TF-11.
Offline: offline vollständig.

- AC-014: Angenommen das Fenster eines Eintrags mit Notiz „R5 Notiz“ auf dem iPhone · Wenn ich rechts
  neben den Text tippe und „X“ tippe · Dann steht „R5 NotizX“

### Texte und Aussehen

**REQ-007 — Löschen in Tinte, Abbrechen grau.** In Rückfragen und Fenstern, deren Hauptknopf
löscht, entfernt oder zurückzieht, steht dieser kräftig in Tinte, „Abbrechen“ grau; nie Rot. Quelle:
TS-13, WN-16, TF-14. Offline: –.

- AC-015: Angenommen die Rückfrage „„R5 Testposten“ löschen?“ · Wenn sie erscheint · Dann ist
  „Löschen“ in Tinte und „Abbrechen“ grau, keines rot oder im Akzent; „Verwerfen“ bleibt im Akzent

**REQ-008 — Einheitliche Wörter.** „KI-Agent“ statt „AI Agent“ in der ganzen Oberfläche; in
„Einkaufen“ heißt der Ausgang „Zur Liste“, solange noch etwas offen ist, sonst „Fertig“; im
Artikelfenster der Liste heißt der Hauptknopf „Speichern“, das Mengenfeld „Eigene Menge“ mit
verständlichem Hinweis, eine leere „Menge“-Zeile entfällt; „Passt so“ heißt „Übernehmen“; im
Bedarfsfenster sagt „schon auf der Liste: 1×, kommt dazu“, was passiert; „Neu anlegen“ in
„Hinzufügen“ hat „‹ Zurück“ wie der Freitext-Schritt; die Notiz eines Serientermins hat
„Abbrechen · Speichern“ rechts wie ein Kommentar; „Entwurf verwerfen?“ nur noch für eine
Rezeptseite, die nie gespeichert war. Quelle: BL-09, BL-15, BL-16, BL-17, TF-14. Offline: –.

- AC-016: Angenommen Verwalten, die Leiste in „KI zuerst“ und der Agent · Wenn ich sie ansehe · Dann
  steht „KI-Agent“, nirgends „AI Agent“
- AC-017: Angenommen „Einkaufen“ mit offenen Posten · Wenn ich die Kopfzeile ansehe · Dann heißt der
  Ausgang „Zur Liste“; ist nichts mehr offen, heißt er „Fertig“
- AC-018: Angenommen der Posten „Möhren“ ohne Zählmenge · Wenn ich sein Fenster öffne · Dann heißen
  Hauptknopf „Speichern“ und Feld „Eigene Menge“, und ohne Menge fehlt die Zeile „Menge“
- AC-019: Angenommen „Wie war's?“ mit „Letztes Mal ★ 5“ · Wenn ich die Karte ansehe · Dann heißt der
  Knopf „Übernehmen“

**REQ-009 — Hinweise oben gleiten und stapeln sich nicht.** Die Leiste „Offline – …“ fährt in
etwa 0,2 s ein und aus, statt die Seite in einem Bild zu schieben; offline steht der Tipp „Zum
Home-Bildschirm“ nicht zusätzlich darüber. Quelle: BL-03, BL-18. Offline: das ist der Offline-Fall.

- AC-020: Angenommen eine Seite ohne Hinweis · Wenn die Verbindung weggeht · Dann wächst der Bereich
  oben in ~0,2 s von der Höhe der Statusleiste auf seine volle Höhe; zurück ebenso
- AC-021: Angenommen offline in Safari mit offenem Tipp · Wenn ich oben schaue · Dann steht nur
  „Offline – …“; mit Netz kommt der Tipp wieder
- AC-022: Angenommen „Bewegung reduzieren“ · Wenn die Verbindung weggeht · Dann steht die Leiste
  sofort da

**REQ-010 — Hinweis steht gleich an seinem Platz.** Ein Hinweis, der oben stehen muss, erscheint
im ersten Bild oben, nicht erst unten. Quelle: BL-07. Offline: –.

- AC-023: Angenommen unten liegt ein Knopf, wo der Hinweis stünde · Wenn der Hinweis erscheint ·
  Dann steht er schon im ersten gezeichneten Bild oben

**REQ-011 — Knöpfe dort, wo man sie braucht.** Im Reiter „KI“ des Foto-Fensters steht „Erzeugen“
neben „Vorlage hochladen“ direkt unter den Stilen; „Neu“ hat eine eigene Gruppe „Kalender“ und unter
„Haushalt“ „Aufgabe“; „Kommende Packlisten“ öffnet die Reise an ihrer Packliste; der Schalter
„Auswahlmodus“ hat ein anderes Symbol als der schwebende Auswahl-Knopf; der Auswahl-Knopf ist
weg, solange eine Seite im Bearbeiten-Modus ist. Quelle: BL-08, BL-10, BL-12, BL-13, BL-14.
Offline: offline lesend („Neu“ ist offline grau wie bisher).

> **Nachtrag 23.12.2026 (Enrico):** Der Schalter „Auswahlmodus“ in „Erleben“ hat wieder das
> Klemmbrett mit Liste wie der schwebende Auswahl-Knopf; ⊕ steht nur an den einzelnen Einträgen.
> Ersetzt den Teil zu BL-12.

- AC-024: Angenommen „Neu“ auf der Übersicht · Wenn ich es öffne · Dann stehen die Gruppen
  „Kalender“ (Kalendereintrag), „Erleben“, „Haushalt“ (Aufgabe), „Liste“, „Verwalten“; „Aufgabe“
  öffnet „Aufgabe anlegen“ über der Übersicht (`/?fenster=neu-aufgabe`)
- AC-025: Angenommen „Reisetaschen“ mit „Urlaub Mallorca“ unter „Kommende Packlisten“ · Wenn ich
  die Zeile tippe · Dann steht im Reisefenster die Packliste oben
- AC-026: Angenommen eine Auswahl mit Einträgen und ein Rezept im Bearbeiten-Modus · Wenn ich die
  Seite ansehe · Dann liegt kein Auswahl-Knopf über dem Titelfeld

**REQ-012 — Löschen klappt auch mit Endzeit.** Eine Aktivität oder ein Restaurant lässt sich
löschen, auch wenn ein vergangener Eintrag eine Endzeit hat („18:00–20:00“); der Eintrag wird
Freitext ohne Zeiten, „Rückgängig“ bringt beide Zeiten zurück. Quelle: TF-21. Offline: offline
lesend (Löschen ist ein Schreibvorgang).

- AC-027: Angenommen „Kino“ steht gestern mit 18:00–20:00 im Kalender · Wenn ich „Kino“ lösche
  und danach „Rückgängig“ tippe · Dann klappt das Löschen, der Eintrag ist zwischendurch Freitext
  ohne Zeiten und danach wieder „Kino“ 18:00–20:00; ebenso ein Restaurant; ein Abgemeldeter und
  ein Fremder können nicht löschen

## Entscheidungen

1. BL-02 ließ sich nicht wieder erzeugen. Die Logik von `switchHousehold` und dem Abgleich hält auch,
   wenn ein Abgleich während des Wechsels läuft (AC-003, Test grün ab dem ersten Lauf). Abgesichert
   wird die Meldung: `switchHousehold` gibt zurück, ob gewechselt wurde, und der Hinweis prüft beim
   Erscheinen den aktiven Haushalt. Sync und Cache bleiben unverändert, darum kein kritischer Pfad.
2. Der Rest-Name entsteht in `entryName` (core), also gilt er auch für Mitteilungen. Ein SQL-Spiegel
   existiert seit `notices_instead_of_push` nicht mehr. Ersetzt Spec 0020, AC-019 („Reste von
   Donnerstag“ im Kalender) für Reste mit bekanntem Gericht.
3. Kein Rot (Enrico, 21.12.; DESIGN.md Grundsatz 3 bleibt): „Löschen“ steht kräftig in Tinte
   (am Handy Text-Knopf `quiet`, ab Tablet gefüllter `secondary`), „Abbrechen“ daneben grau
   (`Button muted`, ab Tablet `ghost`). Ergänzt Spec 0156, REQ-001: „nie im Akzent“ bleibt.
4. „KI-Agent“ ersetzt Spec 0067, Entscheidung 35 („AI Agent“), passend zum Glossar.
5. „Passt so“ heißt „Übernehmen“ (ändert Spec 0020, REQ-009, nur das Wort).
6. Die Hinweisleisten gleiten mit CSS-Übergang der Höhe; der Wechsel des oberen Abstands zwischen
   Seite und Hinweisbereich geschieht bei der Höhe der Statusleiste, darum ohne Sprung.
7. „Erzeugen“ steht vor „Vorlage hochladen“ in einer Zeile; der Schalter „Aktuelles Foto als
   Vorlage“ steht darüber, weil er vor dem Erzeugen gilt.
8. TF-21: `private.delete_activity` und `delete_restaurant` machten vergangene und heutige Einträge
   zu Freitext, ließen aber `ends_at` stehen; das verletzt `meal_plan_entries_ends_at_only_timed`,
   das ganze Löschen schlug fehl. Eine additive Migration (nur Funktionsrümpfe) leert `ends_at` mit
   `starts_at`, legt es im Schnappschuss ab und stellt es bei „Rückgängig“ wieder her. Ältere
   Schnappschüsse ohne `ends_at` stellen es wie bisher als leer her.
9. TF-22 nicht gebaut: lokal nicht wieder erzeugt (OFFEN). Der Chat entsteht über `create_ai_chat`
   in einer kurzen Transaktion; ohne Nachstellung wäre jede Änderung am Abgleich geraten.
10. BL-10 auf der Liste (Korb-Knopf über einer Zeile beim Scrollen) bleibt: die Liste endet mit Platz
    unter dem Knopf, jede Zeile lässt sich darunter hervorscrollen. Nur der Auswahl-Knopf im
    Bearbeiten-Modus wird gebaut (AC-026).
11. TF-14 „Einplanen“-Kopf (Titel springt in eigene Zeile) und BL-16 „Kopf ohne Titel“ liegen im
    Fensterkopf (`useTitleFit`, Paket 0167); hier nicht gebaut.
12. BL-14 „zwei ⋯ übereinander“: das ⋯ der Tasche gehört zu ihrem Abschnitt; durch den Sprung zur
    Packliste steht es nicht mehr unter dem ⋯ der Reise. Keine weitere Änderung.
13. BL-07: Beim Haushaltswechsel aus dem Fenster kommt der Hinweis erst, wenn die Kopie der alten
    Seite weg ist (`crossfadeScreen(…, onFaded)`), also sofort an seinem Platz auf der neuen Seite.
    Ersetzt dort Review 0004, N-18 („Hinweis kommt beim Überblenden“).
14. BL-10: Der Auswahl-Knopf weicht, solange irgendeine Seite im Bearbeiten-Modus ist
    (`useHideSelectionFab` im Seiteneditor von Rezept und Sammlung); Restaurant und Aktivität
    bearbeiten in einem Fenster, das ohnehin darüber liegt.
15. BL-13: „Aufgabe“ öffnet das bestehende Fenster „Aufgabe anlegen“ über der Übersicht.
16. TF-14: „Abbrechen · Speichern“ rechts gilt für die Notiz eines Serientermins; die übrigen
    Speichern-Wörter bleiben (Nicht-Ziele).
17. AC-009 ersetzt Spec 0126, AC-005 („Zurück“ verwirft ohne Frage): mit Änderung fragt es erst.

## Daten

Keine Tabelle ändert sich; die Migration `20261221185826_delete_converts_end_time` ersetzt drei
Funktionen (`private.delete_activity`, `private.delete_restaurant`,
`private.restore_converted_entries`). Neu in der Adresse: `/?fenster=neu-aufgabe` (Übersicht). Entfällt: –.

## Risiken

| Risiko                                                          | Gegenmaßnahme                                                                                | Test                                        |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Die neue Fassung öffnet das Löschen für Fremde oder Abgemeldete | Rümpfe 1:1 aus der letzten Fassung, nur `ends_at` ergänzt; `create or replace` behält Rechte | AC-027: anon 42501, Fremder löscht nicht    |
| „Rückgängig“ stellt eine Endzeit ohne Startzeit her             | `starts_at` und `ends_at` kommen gemeinsam aus dem Schnappschuss                             | AC-027: Rückgängig gibt beide Zeiten zurück |
| Alte Schnappschüsse brechen beim Rückgängig                     | fehlendes `ends_at` wird `null`, wie vor der Migration                                       | ganze pgTAP-Suite grün                      |

## Umsetzung

- [x] 1. `switchHousehold` meldet Erfolg, Hinweis nur bei Erfolg (AC-001–AC-003)
- [x] 2. Rest-Name in core, Foto und „Rezept öffnen“ im Eintragsfenster (AC-004–AC-006)
- [x] 3. Sammlung: Abbrechen beendet den Bearbeiten-Modus (AC-007, AC-008)
- [x] 4. Rückfragen vor dem Verwerfen (AC-009–AC-012)
- [x] 5. Keine Dublette des eben Angelegten (AC-013)
- [x] 6. Cursor ans Ende im Fenster (AC-014)
- [x] 7. Löschknöpfe in Tinte, „Abbrechen“ grau (AC-015)
- [x] 8. Wörter (AC-016–AC-019) und e2e-Texte angepasst
- [x] 9. Hinweisleisten gleiten, eine Leiste offline (AC-020–AC-022)
- [x] 10. Hinweis im ersten Bild am Platz (AC-023)
- [x] 11. Foto-KI, „Neu“, Packliste, Auswahl-Knöpfe (AC-024–AC-026)
- [x] 12. Löschen mit Endzeit: Migration und pgTAP (AC-027)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; iPhone-Simulator hell und
      dunkel, Desktop 1440 × 900 (Playwright)

## Nachweis

- **Rot zuerst:** core 5, api 3 und ui 5 Tests rot vor der Umsetzung (dazu `top-notes` fehlte),
  Log in `tmp/ux-review-5/fix-0171/red.log`.
- **Grün (21.12.2026):** `pnpm format:check`, `pnpm check` (core 192, api 83 + 11 übersprungen,
  ui 147, edge 33, foundry 9 Testdateien; Abdeckung erfüllt) und `pnpm build:web` grün. e2e nicht
  lokal gelaufen (setzt die gemeinsame DB zurück); angepasste e2e-Dateien bestehen `typecheck`.
- **iPhone-Simulator (Safari, hell und dunkel)**, Bilder in `tmp/ux-review-5/fix-0171/`:
  „Neu“ mit „Kalender“ und „Haushalt › Aufgabe“, die „Aufgabe anlegen“ öffnet (`s02`, `s03`,
  `s33` dunkel); „Neuer Haushalt“ mit „R5 WG“ fragt bei ✕ (`s06`), leer nicht (`s07`); Wechsel
  nach „Test“: der Hinweis steht ab dem ersten Bild oben (`s08-switch-strip`); „Reste von
  Mango-Curry“ im Kalender und im Fenster mit Foto und „Rezept öffnen“ (`s11`, `s12`); Tipp rechts
  neben „notizx“ und „Y“ ergibt „notizxY“ (`s14`); Lösch-Rückfrage „Entfernen“ in Tinte, „Abbrechen“ grau (`s34-nored`, dunkel `s35-nored`); offline nur „Offline – …“ statt Tipp darüber (`s20-off-strip`);
  „KI-Agent“ in Verwalten (`s18`); Artikelfenster „Eigene Menge“, „Speichern“, ohne leere
  „Menge“ (`s22`); „Einkaufen“ mit „Zur Liste“ (`s23`); „Kommende Packlisten“ öffnet die Reise an
  der Packliste (`s25`); Reiter „KI“ mit „Erzeugen“ neben „Vorlage hochladen“ (`s27`).
- **Desktop 1440 × 900 (Playwright, hell und dunkel)**, `tmp/ux-review-5/fix-0171/desk/`:
  „KI-Agent“ in der Seitenleiste, „Neu ▾“ mit den neuen Gruppen, „Übernehmen“ in „Wie war's?“
  (`light-02-neu`); Offline-Leiste wächst in ~230 ms von 0 auf 44 px und schrumpft ebenso;
  Auswahl-Knopf da → im Bearbeiten-Modus weg → nach „Abbrechen“ wieder da (`*-06-recipe-edit`);
  „Sommerfest“ › „Rezept hinzufügen“ › „Abbrechen“ lässt keinen Bearbeiten-Modus zurück;
  „R5 Aktivität“ anlegen: in keinem Bild des gehenden Fensters „Gibt es schon“; „Reisetasche
  anlegen“ mit „R5 Drei“ fragt beim Abbrechen, leer nicht; Lösch-Rückfrage ohne Rot
  (`light-11-delete-nored`).
- **Nicht im Simulator geklickt:** „Serie bearbeiten › Zurück“ (AC-009, AC-010; keine Serie im
  lokalen Bestand), derselbe `discardFirst`-Weg wie die geprüften Fenster.
- **Ohne Rot (Enrico, 21.12.):** die neuen AC-015-Tests liefen gegen die rote Fassung rot
  (`tmp/ux-review-5/fix-0171/red-no-red.log`), danach grün. Simulator `s34-nored` (hell),
  `s35-nored` (dunkel); Desktop `light-11-delete-nored` und dunkel: „Löschen“ in Tinte,
  „Abbrechen“ grau.
- **Testdaten:** „r5 Notiztest“ und „R5 Aktivität“ wieder gelöscht.
- **TF-21 (AC-027, 21.12.):** `supabase/tests/delete_with_end_time.test.sql` lief rot (23514
  `meal_plan_entries_ends_at_only_timed`), nach der Migration grün; ganze pgTAP-Suite grün (97
  Dateien, 4225 Tests).
