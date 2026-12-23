---
status: umgesetzt
datum: 2026-12-23
---

# 0232 — Sport: Laufen und Bouldern richtig eintragen

**Quelle:** F1 bis F5 und Lücke L4 aus dem Sport-Test „Ausdauer und Klettern“
(`tmp/sport-3/test/ausdauer-klettern.md`), von Enrico am 23.12.2026 freigegeben, Details frei.
**Kritischer Pfad:** ja: Offline-Warteschlange (neuer Schlüssel im Training), Edge Function mit KI.

## Ziel

Wer einen Intervalllauf, einen Boulder-Abend oder eine gemeinsame Wanderung einträgt, findet danach
genau das im Training: Abschnitte statt erfundener Kilometerzeiten, Routen statt leerer Sätze, und die
Strecke bei beiden. Kein Tipp geht daneben, weil die Seite springt, und kein getippter Wert ist nach
dem Neuladen weg.

## Nicht-Ziele

- Keine Auswertung je Sportart, keine Laufziele, keine Tops je Grad (L1 bis L3), kein Zirkel (L5).
- Keine Bestzeit je Abschnitt und kein Diagramm.
- Kein Umrechnen alter Läufe: Was als Kilometerzeit gespeichert ist, bleibt so stehen.
- Übungs-Abgleich, Satz-Blatt und Vorlagen (Spec 0231), Start-Blatt (0230), Warteschlange (0228).

## Anforderungen

### Die Seite steht still (F1)

**REQ-001 — „Wird gesendet“ schiebt nichts.** Der Hinweis hat auf der Trainingsseite und „Im Studio“
einen festen Platz unter den Chips und erscheint erst, wenn das Senden länger als zwei Sekunden dauert;
in den Zeilen der Trainings ebenso. Offline: offline vollständig (ohne Netz steht er nach 2 s da).

- AC-001: Angenommen eine Route · Wenn ich fünfmal schnell „+“ tippe und jede Antwort 350 ms braucht ·
  Dann hat sie fünf Versuche mehr Und nichts auf der Seite hat sich bewegt
- AC-002: Angenommen kein Netz oder ein langsamer Server · Wenn zwei Sekunden vergangen sind · Dann
  steht „Wird gesendet“ da, ohne dass sich etwas verschiebt

**REQ-002 — Der Klick nach dem Verlassen eines Felds trifft.** Ein Wert erscheint erst, wenn der Tipp,
der das Feld verlässt, sein Ziel erreicht hat. Offline: offline vollständig.

- AC-003: Angenommen ein getippter Puls oder eine getippte Strecke · Wenn ich direkt „G2“ anklicke ·
  Dann sind Wert und Belastung gespeichert
- AC-004: Angenommen ein getippter Wert · Wenn ich das Feld mit Tab oder Enter verlasse · Dann ist er
  sofort gespeichert; bei Escape nicht

### Bouldern aus Text (F2)

**REQ-003 — „Mit KI ausfüllen“ kennt Routen.** In einer Sportart mit Routen werden Farbe, Grad,
Versuche, Ergebnis (Flash, Top, Projekt, nicht geschafft oder offen), Name, Ort und Bemerkung zu Routen
in der Reihenfolge des Textes, die genannte Dauer zur Dauer. Offline: nur online (KI).

- AC-005: Angenommen „blau 6A flash, rot 6b+ 4 versuche top, das schwarze projekt an der höhle 6C 5
  versuche nicht geschafft“ · Wenn ich ausfülle · Dann stehen drei Routen da, die dritte als Projekt mit
  5 Versuchen und der Notiz „an der Höhle“, und keine Übung
- AC-006: Angenommen „90 min bouldern“ oder „1,5 Stunden“ dabei · Dann ist die Dauer 90 min Und die
  Notiz bleibt leer
- AC-007: Angenommen drei Zeilen, von denen die App nur eine selbst liest · Dann stehen die Routen in
  der Reihenfolge der Zeilen und keine doppelt
- AC-008: Angenommen die KI nennt einen unbekannten Grad („V4“), über 999 Versuche oder einen zu langen
  Text · Dann fehlt nur dieser Wert oder er steht gekürzt in der Notiz, die Route bleibt
- AC-009: Angenommen ein Training ohne Routen (Kraft) · Wenn die KI trotzdem Routen liefert · Dann
  werden sie nicht eingetragen

**REQ-004 — Ältere Apps bekommen die alte Antwort.** Nur wer `routesAndLaps: true` mitschickt, bekommt
Routen, Abschnitte und die Dauer; ohne das Zeichen bleibt die Antwortform wie in v2026.12.19, und der Prompt nennt die neuen Felder nicht.

- AC-010: Angenommen eine Anfrage ohne das Zeichen · Dann nennen Prompt und Schema die neuen Felder nicht Und die Antwort besteht das strenge Schema der alten App
- AC-011: Angenommen abgemeldet, fremder Haushalt oder ein anderer Wert als `true` · Dann 401, 403, 400
  ohne KI-Aufruf

### Intervalle (F3, L4)

**REQ-005 — Abschnitte statt falscher Kilometer.** Ein Lauf hat Abschnitte: Einlaufen, Intervall, Pause,
Auslaufen, je mit eigener Strecke und Zeit, soweit genannt. Offline: von Hand vollständig, Text nur
online.

- AC-012: Angenommen „2 km einlaufen 12:30, 6x400 m in 1:45 mit 200 m Trabpause 1:20, 1 km auslaufen“ ·
  Wenn ich ausfülle · Dann stehen 14 Abschnitte da (Einlaufen, 6 × 400 m mit je einer Pause,
  Auslaufen ohne Zeit), Strecke 6,6 km, Belastung „Intervalle“, keine Zeit, keine Kilometerzeit und
  keine Zwischenzeit
- AC-013: Angenommen alle Abschnitte haben eine Zeit · Dann ist die Zeit des Laufs ihre Summe; eine im
  Text genannte Gesamtzeit oder -strecke geht vor
- AC-014: Angenommen „1 km 5:52, 1 km 5:44, 0,5 km 2:50“ · Dann bleiben es Kilometerzeiten; sobald ein
  Stück davor kein ganzer Kilometer ist, werden alle zu Abschnitten
- AC-015: Angenommen eine gewählte Belastung oder ein gespeicherter Lauf mit Kilometerzeiten · Wenn ich
  ausfülle oder nur ansehe · Dann bleibt die Belastung, und der alte Lauf sieht aus wie zuvor

- AC-031: Angenommen ein Lauf mit Abschnitten, gleich welcher Belastung · Wenn ich „Fortschritt“ (Spec 0233)
  ansehe · Dann zählen seine Kilometer und die längste Strecke Und er fehlt in Pace, „Ø letzte 4“ und den
  Bestzeiten über 5 und 10 km

**REQ-006 — Abschnitte von Hand.** Mit der Belastung „Intervalle“ gibt es „Abschnitt“ und „Pause“ mit
Strecke (m) und Zeit statt der Kilometerzeiten. Offline: offline vollständig.

- AC-016: Angenommen „Intervalle“ · Wenn ich „Abschnitt“ tippe, 400 und 1,45 eintrage, „Pause“ mit 200
  und 1,20 und noch einmal „Abschnitt“ · Dann hat der neue Abschnitt schon 400 m und keine Zeit
- AC-017: Angenommen Strecke und Zeit des Laufs sind leer oder die Summe der Abschnitte · Wenn ich
  einen Abschnitt ändere · Dann folgen sie der Summe; selbst eingetragene Werte bleiben
- AC-018: Angenommen Strecke „abc“ oder „5“, Zeit „1,2“ oder „0,00“ · Dann wird der Wert mit Grund
  abgelehnt und der alte steht wieder da
- AC-019: Angenommen 100 Abschnitte · Dann ist „Abschnitt“ gesperrt

**REQ-007 — Alte Apps und die Datenbank nehmen es.** Abschnitte stehen als ein Text im Training
(`track.laps`). Offline: offline vollständig, Zusammenführen als eigenes Feld (Spec 0223).

- AC-020: Angenommen die Datenbank ohne Änderung · Wenn ein Lauf mit Abschnitten gespeichert wird · Dann
  steht er unverändert da; eine Liste statt des Textes wird abgelehnt, ebenso ein fremder Haushalt
- AC-021: Angenommen Nadja ändert ohne Netz die Abschnitte und Enrico den Puls · Wenn sie sendet · Dann
  gilt beides
- AC-022: Angenommen ein Text, den diese App nicht lesen kann · Dann öffnet sich das Training trotzdem,
  ohne Abschnitte

### Gemeinsame Strecke (F4)

**REQ-008 — „Auch für Nadja“.** Bei einem gemeinsamen Lauf, einer Fahrt oder Wanderung steht unter der
Strecke eine Zeile je Mitperson: ihre Werte, oder „Auch für Nadja“, solange ihr etwas fehlt, das ich
eingetragen habe. Offline: offline vollständig.

- AC-023: Angenommen 12,4 km, 3:10 h und 540 m bei mir und nichts bei Nadja · Wenn ich „Auch für Nadja“
  tippe · Dann hat ihr Training dieselben Werte (auch Belastung und Abschnitte) und ist gemacht; Puls,
  Kalorien, Schritte, Watt und Ziel bleiben leer
- AC-024: Angenommen Nadja hat schon eine andere Strecke oder Zeit · Dann steht ihr Wert da und nichts
  wird angeboten; einzelne eigene Werte (Höhenmeter) bleiben beim Übernehmen
- AC-025: Angenommen übernommen · Wenn ich „Rückgängig“ tippe · Dann fehlt bei ihr nur, was übernommen
  wurde und noch gleich ist
- AC-026: Angenommen die Strecke kam aus „Mit KI ausfüllen“ · Wenn ich in der Meldung „Auch für Nadja“
  und dann „Rückgängig“ tippe · Dann ist beides zurückgenommen, bei ihr und bei mir
- AC-027: Angenommen ein ausgetretenes Mitglied · Dann wird nichts angeboten

### Getipptes bleibt (F5)

**REQ-009 — Ein offenes Feld überlebt Neuladen und Zurück.** Lädt die App neu, geht sie in den
Hintergrund oder geht der Browser zurück, wird ein gültiger getippter Wert gespeichert. Offline: offline
vollständig.

- AC-028: Angenommen „5,2“ im offenen Feld Strecke · Wenn ich neu lade oder im Browser zurückgehe · Dann
  ist der Lauf 5,2 km lang
- AC-029: Angenommen ein halber Wert („5,“, „28,3“) oder ein geleertes Feld · Wenn ich neu lade · Dann
  bleibt der gespeicherte Wert und es erscheint keine Meldung
- AC-030: Angenommen „5“ getippt und kurz zu einer anderen App gewechselt · Wenn ich zurückkomme und
  „,23“ weitertippe · Dann stand das Feld noch offen Und es gilt 5,23; mit Escape gilt der Wert von vor
  dem Tippen

## Entscheidungen

1. „Wird gesendet“ steht im Abstand unter den Chips (eigene Ebene, keine Höhe) statt darüber, erst nach
   2 s. „Nicht gespeichert“ bleibt oben: es ist selten und verlangt eine Entscheidung.
2. REQ-002 gilt für alle Felder in der Zeile (`InlineField`), nicht nur für den Hinweis: auch Bestwert,
   Distanzbereich und ein neuer Kilometer verschoben den Tipp. Der Wert wird vor dem Ziel-Knopf
   gespeichert, der Knopf arbeitet also schon mit ihm.
3. **Abschnitte sind ein Text** (`track.laps`, z. B. `w2000/750 l400/105 r200/80 c1000/`), nicht `splits`
   und keine neue Liste. Eine Liste lehnt die Datenbank und jede ältere App ab; `splits` verlangen
   Strecke und Zeit, also eine erfundene Zeit fürs Auslaufen, und ältere Apps zeigten sie als
   Kilometer. Unbekannte einfache Werte behalten alle Versionen (wie `unsure`, Spec 0149). Keine
   Migration, `CACHE_VERSION` bleibt.
4. Die KI nennt Wiederholungen („6 ×“), die App schreibt sie aus und rechnet die Summen. Eine Pause
   liegt zwischen zwei Abschnitten: nach dem letzten Intervall nur, wenn noch etwas folgt.
5. Eine Summe steht nur da, wenn sie aus allen Abschnitten folgt. Eine Pause mit Zeit und ohne Strecke
   zählt 0 m (Stehpause).
6. Teilstrecken aus Bild oder Text, die keine Kilometer sind, werden ebenfalls Abschnitte (ergänzt Spec
   0161, Entscheidung 8 und Spec 0139, AC-024 für diesen Fall).
7. „Belastung“ wird nur gesetzt, wenn sie leer ist und mindestens zwei Intervalle dastehen.
8. Mit „Intervalle“ entfallen die leeren Kilometerfelder; vorhandene Kilometerzeiten bleiben sichtbar.
9. „Abschnitt“ übernimmt nur die Strecke des letzten, die Zeit bleibt leer; „Pause“ übernimmt beides,
   weil Pausen gleich bleiben.
10. Ganze Zahlen sind Meter („400“), mit Komma Kilometer („1,5“); unter 10 m wird abgelehnt.
11. Braucht eine Zeile die KI, bekommt sie jetzt auch bei Strecke und Routen den ganzen Text (ersetzt
    Spec 0154, AC-022 für diese beiden): sonst fehlen Reihenfolge und Zusammenhang.
12. Der Ort einer Route steht in ihrer Notiz; ein eigenes Feld gibt es nicht.
13. „Auch für Nadja“ übernimmt nur, was beim gemeinsamen Weg gleich ist: Strecke, Zeit, Höhenmeter,
    Belastung, Kilometerzeiten oder Abschnitte.
14. „Rückgängig“ nach dem Knopf auf der Seite nimmt nur ihren Teil zurück: Meine Werte stehen in offenen
    Feldern. Kam meine Strecke aus der KI, nimmt es beides zurück (AC-026).
15. Beim Wechsel in den Hintergrund wird gespeichert, obwohl die Zahl halb sein kann („5“ von „5,23“):
    Das Feld bleibt offen und der spätere Wert gilt; beendet das System die App, ist „5“ besser als
    nichts. Geleert oder ungültig wird nichts gespeichert.
16. Beim Neuladen reicht die Warteschlange nicht: Ihr Schreiben auf das Gerät ist in dem Moment noch
    nicht fertig (Chromium 0/3). Der getippte Text geht deshalb sofort in den Speicher des Tabs
    (`sessionStorage`, höchstens zwei Minuten, weg beim Abmelden) und wird nach dem Laden eingetragen,
    wenn dort noch der Wert von vorher steht.
17. Am Telefon lässt ein Tipp auf einen Chip die Tastatur und das Feld offen; auch dann wird der getippte
    Wert vor dem Chip gespeichert.
18. Ohne Netz schiebt der allgemeine Streifen „1 Änderung wartet auf Netz“ (alle Seiten) die Seite einmal;
    er gehört nicht zu Sport und bleibt.

## Daten

`workouts.track`: neuer Schlüssel `laps` (Text, höchstens 100 Abschnitte); keine Migration, keine neue
Spalte, keine Policy. Anfrage an `ai-workout-capture`: `routesAndLaps`; Antwort: `routes`, `run.laps`,
`durationS`. Nichts davon wird im Server gespeichert oder protokolliert. Function und Prompt gehen mit
dem Release live.

## Risiken

| Risiko                                          | Gegenmaßnahme                                           | Test                                     |
| ----------------------------------------------- | ------------------------------------------------------- | ---------------------------------------- |
| Alte App bekommt Felder, die sie ablehnt        | altes Schema, Prompt ohne neue Felder                   | `handler.test.ts` AC-010                 |
| Datenbank lehnt das Training ab, Eintrag hängt  | einfacher Text, von allen Versionen angenommen          | pgTAP `workouts_run_route_values` AC-020 |
| Zusammenführen verliert Abschnitte              | eigenes Feld der Strecke                                | `laps.test.ts` AC-021                    |
| Unlesbarer Text leert das Training              | nachsichtig lesen, unbekannte Stücke auslassen          | `laps.test.ts` AC-022                    |
| KI liefert Unsinn oder folgt einer Anweisung    | Zod-Grenzen, Werte einzeln verworfen, Texte nur Daten   | `capture-0232.test.ts` AC-008, Eval B7   |
| Offenes Feld im Tab-Speicher ist fremd oder alt | mit Zod gelesen, nur dieses Training, 2 min, alter Wert | `track-place.test.ts` AC-028             |
| „Auch für Nadja“ überschreibt ihre Werte        | füllt nur Fehlendes, geprüft auf dem aktuellen Stand    | `track-share.test.ts` AC-024, API-Test   |
| Fremder Haushalt oder abgemeldet                | unverändert `requireMember`, RLS und `save_workout`     | `handler.test.ts` AC-011, pgTAP AC-020   |

**Sicherheits-Check (`/security-check`, 23.12.2026)** auf den eigenen Diff (Edge Function, Vertrag, Tab-Speicher,
Warteschlange): zwei Befunde, beide behoben. [niedrig] Der Tab-Speicher wurde ungeprüft gelesen, ein
veränderter Eintrag hätte die Seite abstürzen lassen; jetzt Zod. [niedrig] Bis zu 2500 ausgeschriebene
Abschnitte aus einer KI-Antwort; jetzt höchstens 100. Unverändert geprüft: Anmeldung und Mitgliedschaft vor
dem KI-Aufruf, Texte nur als Daten, kein Protokoll von Text oder Werten, `save_workout` und RLS ohne Änderung.

## Umsetzung

- [x] 1. Core: Abschnitte, Lesung, Teilen (AC-005 bis AC-009, AC-012 bis AC-019, AC-021 bis AC-025)
- [x] 2. Vertrag, Edge Function, Prompt, Evals (AC-005, AC-006, AC-010 bis AC-012)
- [x] 3. `InlineField` (AC-003, AC-004, AC-028 bis AC-030)
- [x] 4. Trainingsseite: Hinweis, Abschnitte, Mitpersonen, Meldung (AC-001, AC-002, AC-016, AC-023, AC-026)
- [x] 5. pgTAP (AC-020), Glossar, `/security-check`
- [x] Nachweis: `pnpm format:check && pnpm check` grün, WebKit, Pixel 7, Desktop, hell und dunkel

## Nachweis

- Rot zuerst: core (Dateien fehlten), `inline-field` 4, Edge 2, API 1; Protokolle in
  `tmp/sport-3/fix-0232/red/`.
- Browser mit 350 ms je Antwort (WebKit iPhone 15 / Pixel 7 / Desktop): Puls dann Belastung 4/4 je Gerät
  (vorher Desktop 0/4), Strecke dann Wettkampf 3/3, fünfmal „+“ 3/3 ohne Bewegung (vorher Pixel 0/3),
  „Wird gesendet“ nach 3,5 s da und nach 1 s nicht. Neuladen 3/3, Browser zurück 3/3, halbe oder leere Eingabe
  3/3 (vorher 0/6 und 0/2). Abschnitte von Hand, „Auch für Nadja“ mit „Rückgängig“ und Ändern bei ihr je 1/1.
- Echte KI mit der Function dieses Zweigs: neue Fälle B1 bis B7 und I1 bis I6 13/13, alte Fälle M1 bis M11
  11/11, in der App Bouldern und Intervalle auf iPhone und Pixel 2/2; Anfrage der alten App 2/2 mit ihrem
  strengen Schema.
- pgTAP `workouts_run_route_values`, `workouts_track`, `workouts_routes` grün (86).
- Hell und dunkel angesehen (iPhone, Pixel, Desktop). Nicht geprüft: echtes iPhone und Simulator, vom System
  beendete App.
