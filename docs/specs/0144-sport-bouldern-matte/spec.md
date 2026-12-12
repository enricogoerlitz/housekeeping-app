---
status: umgesetzt
datum: 2026-12-11
---

# 0144 — Sport: Bouldern, Klettern und Matte

> **Teilweise ersetzt durch Spec 0148** (Trainingsbuch, 11.12.2026): AC-033 („dann die Pause“ nach
> dem Satz-Countdown) gilt nicht mehr: ▶ zählt herunter und hakt ab, danach startet keine Pause.
> „Fertig“ mit Zusammenfassung (REQ-004) entfällt; „Satz bearbeiten“ (REQ-010) ist durch die Felder
> der Satz-Tabelle ersetzt.

**Quelle:** Sport-Phase 7, Teil 2 „Bouldern, Klettern und Matte“ (Auftrag vom 11.12.2026; Enrico hat
die Phasen 0–8 freigegeben und ist beim Bauen nicht erreichbar – Unklares entscheidet der Agent und
hält es unter „Entscheidungen“ fest). Konzept `docs/product/sport/README.md`, Abschnitte 4
(Grundform „Routen“, Erfassungsart „Versuch“), 5 (`log_form` `routes`) und 6 („Matte, Bouldern,
einfache Sportarten“); `startkatalog.md` (Bouldern und Klettern mit Grundform Routen; Matte/Core und
Mobility mit Übungen nach Zeit oder Wiederholungen). Baut auf 0111 (Dokument, Offline-Warteschlange,
ADR-0024), 0130 (Sportarten mit Erfassungsform), 0131 (Timer), 0132 (Trainingsmodus,
`workout_doc_valid`), 0135 (Mitschrift), 0137 (Bestwerte, Fortschritt) und 0139 (Muster: eigene
Spalte mit eigener Prüfung). Gesammelt auf `feat/sport` (Skill `sammelzweig`). **Kritischer Pfad:**
ja: Migration (Dokument und Prüfung der Datenbank), Sync und Offline-Warteschlange.

## Ziel

In der Boulderhalle tippe ich je Versuch einmal auf „Versuch“ und beim Durchstieg auf „Top“; die
nächste Route lege ich mit einem Tipp auf ihren Grad oder ihre Farbe an – auch im Keller ohne Netz.
Bei „Fertig“ sehe ich „4 / 6 Tops · 2 Flash · schwerster 6B+“, auf „Heute“ steht mein schwerster Top
als neuer Bestwert, und „Fortschritt“ zeigt, wie Nadja und ich klettern. Auf der Matte laufen Plank
3 × 45 s mit Countdown, und Sit-ups fragen nicht nach Gewicht.

## Nicht-Ziele

- Wand-Fotos je Route, Hallen-Katalog mit gesetzten Routen, Routen-Ranglisten.
- Eigene Gradskalen je Halle, V-Skala (USA) und Farben mit fester Schwierigkeitsreihenfolge
  (Entscheidungen 3, 4).
- Erweiterung des KI-Vertrags der Mitschrift um Routen (Entscheidung 13); Routen-Zeilen liest das
  Gerät selbst.
- Ein Countdown für Wiederholungen oder Sätze nach Gewicht; Zirkel-Timer bleiben, wie sie sind.
- Routen als Übungen im Übungskatalog umbauen: die Übungen „Boulder“ und „Route“ (Erfassungsart
  „Versuch“) bleiben unverändert für gemischte Trainings.

## Anforderungen

### Das Dokument

**REQ-001 — Routen im Training.** Ein Training trägt eine Liste von Routen (`routes`), höchstens 100;
jede Route hat eine eigene ID, optional einen Grad, eine Farbe und einen Namen (1–40 Zeichen), die
Zahl der Versuche (0–999) und optional ein Ergebnis „Flash“, „Top“, „Projekt“ oder „Nicht geschafft“
(ohne Ergebnis: offen). Gerät (Zod) und Datenbank prüfen dieselben Grenzen (Entscheidung 6).
Offline: offline vollständig (Dokument über die Warteschlange, ADR-0024).

- AC-001: Angenommen ein Training „Bouldern“ mit den Routen „6A · Gelb · 1 Versuch · Flash“ und
  „6B+ · Schwarz · 4 Versuche · Projekt“ · Wenn es gespeichert und auf einem zweiten Gerät abgeglichen
  wird · Dann hat es dort dieselben Routen in derselben Reihenfolge (Unit Mapping + Backend)
- AC-002: Angenommen eine Route mit Grad „6Z“, 1 000 Versuchen, einem Namen mit 41 Zeichen oder einem
  Objekt als unbekanntem Feld, oder 101 Routen · Wenn das Gerät sie prüft · Dann lehnt Zod sie ab Und
  `save_workout` antwortet `invalid_workout` (Unit + pgTAP)
- AC-003: Angenommen eine Route mit einem unbekannten Feld `wall: "Überhang"` und dem Ergebnis
  `onsight` einer neueren App · Wenn diese App das Training ändert · Dann bleiben `wall` und
  `onsight` erhalten Und die Route zeigt „offen“ (Unit)
- AC-004: Angenommen ein Training mit Routen auf dem Server · Wenn eine App ohne Routen (Stand 0139)
  das Dokument ohne `routes` sendet · Dann bleiben die Routen gespeichert (pgTAP)
- AC-005: Angenommen ein Mitglied eines anderen Haushalts oder eine Abgemeldete · Wenn sie
  `save_workout` mit Routen für Enricos Haushalt aufruft oder `routes` direkt ändert · Dann wird
  nichts gespeichert (pgTAP)

**REQ-002 — Grad, Farbe, Name.** Bouldern nutzt die Fontainebleau-Skala („4“ … „8C+“, groß
geschrieben), Klettern die UIAA-Skala („5-“ … „11+“) und nimmt französische Grade („6a+“, klein
geschrieben) an (Entscheidung 3). Eingegebene Grade werden je Sportart vereinheitlicht („6a+“ beim
Bouldern → „6A+“). Farben: Gelb, Grün, Blau, Rot, Schwarz, Weiß, Lila, Orange, Pink, Grau (Entscheidung
4). Eine Route ohne Grad, Farbe und Namen heißt „Route 3“ nach ihrer Stelle. Offline: offline
vollständig.

- AC-006: Angenommen „Bouldern“ · Wenn ich „6a+“ als Grad eingebe · Dann steht „6A+“; bei „Klettern“
  bleibt „6a+“, und „7-“ ist ein gültiger Grad; „6Z“, „13“ und „7a-“ sind keine (Unit)
- AC-007: Angenommen beim Klettern die Grade „7-“ (UIAA), „6b+“ (französisch) und „7“ (UIAA) · Dann
  ist „7“ der schwerste und „7-“ der leichteste (Unit)
- AC-008: Angenommen eine Route nur mit der Farbe „Blau“ an dritter Stelle · Dann heißt sie „Blau“;
  ohne alles heißt sie „Route 3“ (Unit)

### Erfassen

**REQ-003 — Routen im Trainingsmodus.** Im Trainingsmodus einer Sportart mit Erfassungsform
„Routen“ steht oben die Zeile „Nächste Route“ mit Grad-Chips (rund um den zuletzt gewählten Grad)
und Farb-Chips: ein Tipp legt eine offene Route an, die oben in der Liste erscheint. Jede offene Route
hat „Versuch“ (+1 Versuch) und „Top“ (+1 Versuch und Ergebnis: „Flash“ beim ersten Versuch, sonst
„Top“). Ein Tipp auf die Karte öffnet „Route bearbeiten“ (Grad, Farbe, Name, Versuche, Ergebnis,
„Route löschen“); Löschen bietet „Rückgängig“. Offline: offline vollständig.

- AC-009: Angenommen ein laufendes „Bouldern“ ohne Routen · Wenn ich „6A“ in „Nächste Route“ tippe ·
  Dann steht oben eine offene Route „6A“ mit „0 Versuche“ (Unit + e2e)
- AC-010 (ersetzt durch 0161, Entscheidung 3: − / + und „Top“ als Schalter): Angenommen die offene Route „6A“ · Wenn ich zweimal „Versuch“ und dann „Top“ tippe · Dann
  steht „Top · 3 Versuche“; tippe ich bei einer neuen Route gleich „Top“, steht „Flash“ (Unit + e2e)
- AC-011: Angenommen die Route „6A · Flash“ · Wenn ich in „Route bearbeiten“ die Versuche auf 3
  stelle · Dann ist das Ergebnis „Top“; wähle ich „Flash“, sind es 1 Versuch (Unit)
- AC-012: Angenommen 100 Routen · Dann sind die Chips aus mit „Höchstens 100 Routen“ (Unit + UI)
- AC-013: Angenommen eine Route „Gelb“ · Wenn ich „Route löschen“ und dann „Rückgängig“ tippe · Dann
  steht sie wieder an ihrer Stelle (Unit)

**REQ-004 — „Fertig“ mit Zusammenfassung.** „Fertig“ eines Trainings mit Routen zeigt „Tops 4 / 6“,
„Flash 2“ und „Schwerster 6B+“ (der schwerste Top oder Flash mit Grad; ohne ihn „–“), darunter je
Route eine Zeile („6B+ · Schwarz“ / „Top · 4 Versuche“) mit Pokal bei einem neuen Bestwert; dazu wie
bisher Dauer in Minuten und Notiz. Offline: offline vollständig.

- AC-014: Angenommen 6 Routen, davon 2 Flash (5C, 6A), 2 Top (6A+, 6B+), 1 Projekt, 1 offen · Wenn ich
  „Fertig“ tippe · Dann steht „4 / 6“, „2“ und „6B+“ (Unit + e2e)
- AC-015: Angenommen nur Routen mit Farbe, ohne Grad · Dann steht „Schwerster –“ (Unit)

**REQ-005 — Nachtragen, Seite und Zeile.** Die Seite eines Trainings mit Routen zeigt dieselbe Liste
(ohne „Versuch“/„Top“-Knöpfe) mit „Route hinzufügen“; ein Tipp öffnet „Route bearbeiten“. So lassen
sich Routen nachträglich eintragen. In „Trainings“ steht unter der Zeile „4 Tops · 2 Flash ·
schwerster 6B+“ (ohne Top „6 Routen · kein Top“). Offline: offline vollständig.

- AC-016: Angenommen ein fertiges „Klettern“ ohne Routen · Wenn ich auf seiner Seite „Route
  hinzufügen“ tippe, „7-“ und „Top“ mit 2 Versuchen wähle und „Hinzufügen“ tippe · Dann steht die
  Route „7- · Top · 2 Versuche“ (e2e)
- AC-017: Angenommen Nadjas Bouldern mit 4 Tops, davon 2 Flash, schwerster 6B+ · Dann zeigt seine Zeile
  „4 Tops · 2 Flash · schwerster 6B+“; mit 1 Top „1 Top · schwerster 6B+“ (Unit + e2e)

### Auswertung

**REQ-006 — Bestwerte der Routen.** Je Person und Sportart: „Schwerster Top“ (Top oder Flash) und
„Schwerster Flash“. Ein Bestwert zählt nur gegen frühere Trainings derselben Person und Sportart mit
einem Wert (ohne Geschichte keiner, wie 0132/0139). Sie stehen in „Neue Bestwerte“ auf „Heute“
(„Schwerster Top · Bouldern“ / „6B+ · Enrico · Mi 9.12.“) neben denen der Übungen und Strecken.
Offline: offline vollständig.

- AC-018: Angenommen Enricos frühere Bouldern-Tops bis 6B · Wenn er heute 6B+ topt · Dann ist
  „Schwerster Top · 6B+“ ein neuer Bestwert; bei 6B nicht (Unit)
- AC-019: Angenommen sein erstes Bouldern mit Tops · Dann gibt es keinen Bestwert (Unit)
- AC-020: Angenommen ein früherer Flash 6A und ein Top 6B · Wenn er 6A+ flasht · Dann ist „Schwerster
  Flash · 6A+“ ein Bestwert, „Schwerster Top“ nicht (Unit)
- AC-021: Angenommen ein Bestwert der Routen vor 30 Tagen · Dann steht er nicht in „Neue Bestwerte“
  (Unit)

**REQ-007 — Routen im Fortschritt.** „Fortschritt“ zeigt, wenn die gezeigten Personen im Zeitraum
Routen haben, den Abschnitt „Routen“: je Person und Sportart „Enrico · Bouldern“ mit Tops, Flash und
schwerstem Top im Zeitraum, darunter die Trainings neueste zuerst („Mi 9.12. · Enrico · 4 Tops ·
6B+“). Ohne Routen gibt es den Abschnitt nicht. Offline: offline vollständig.

- AC-022: Angenommen Enrico mit zwei Bouldern-Trainings (3 und 4 Tops, schwerster 6A+ und 6B+) und
  Nadja mit einem Klettern (2 Tops, 7-) in 12 Wochen · Dann stehen „Enrico · Bouldern: 7 Tops · 3
  Flash · schwerster 6B+“ und „Nadja · Klettern: 2 Tops · 0 Flash · schwerster 7-“ (Unit + e2e)
- AC-023: Angenommen keine Routen im Zeitraum · Dann fehlt der Abschnitt „Routen“ (Unit)

### Offline und ältere Apps

**REQ-008 — Warteschlange und ältere Apps.** Speichern geht wie jedes Training über die
Offline-Warteschlange; eine abgelehnte Fassung zeigt „Nicht gespeichert“ wie 0111. Routen, die diese
App-Version nicht lesen kann, bleiben unbekannt und werden beim Ändern nicht mitgeschickt, so dass der
Server sie behält (wie 0139, Entscheidung 17). Offline: offline vollständig.

- AC-024: Angenommen kein Netz · Wenn ich im Trainingsmodus eine Route „6A“ anlege und „Top“ tippe ·
  Dann steht „wird gesendet“ Und nach dem Netz hat der Server die Route (Unit Warteschlange + e2e)
- AC-025: Angenommen ein gespeicherter Wert `routes` ist für diese App unlesbar · Wenn ich das Training
  ändere · Dann geht das Dokument ohne `routes` (Unit api)

### Mitschrift

**REQ-009 — Routen-Zeilen selbst erkennen.** In einem Training einer Routen-Sportart erkennt die App
Zeilen wie „6a flash“, „gelb top 3 Versuche“, „blau 3 versuche top, schwarz nicht“ und „7- projekt“
ohne KI: je Abschnitt (getrennt durch Komma oder Semikolon) eine Route mit Grad und/oder Farbe und
Ergebnis und/oder Versuchen. Der Vorschlag zeigt sie als Zeilen „6A · Flash“, je abwählbar; „Eintragen“
hängt sie an die Routen an. Andere Zeilen gehen wie bisher an die KI. Offline: offline vollständig.

- AC-026: Angenommen ein Bouldern und „6a flash“ · Dann liest die App Grad „6A“, Ergebnis „Flash“, 1
  Versuch (Unit)
- AC-027: Angenommen „gelb top 3 Versuche“ · Dann Farbe „Gelb“, „Top“, 3 Versuche; „blau 3 versuche
  top, schwarz nicht“ ergibt zwei Routen, die zweite „Schwarz · Nicht geschafft“ (Unit)
- AC-028: Angenommen „Krafttraining“ und „6a flash“ oder ein Bouldern und „bank 3x8 80“ · Dann liest
  die App „6a flash“ nicht als Route bzw. „bank“ wie bisher als Übung (Unit)
- AC-029: Angenommen ein Bouldern mit der Zeile „gelb top“ · Wenn ich „1 Zeile eintragen“ und
  „Eintragen“ tippe · Dann hat das Training eine Route „Gelb · Top“ Und die Zeile ist „✓“ (Unit + e2e)

### Matte, Core und Mobility

**REQ-010 — Sätze ohne Gewicht.** „Satz bearbeiten“ einer Übung „Zeit“ zeigt nur „Zeit“, einer Übung
„Wiederholungen“ nur „Wdh.“ und darunter den Knopf „Zusatzgewicht“, der „kg (optional)“ einblendet; ein
Satz, der schon Gewicht hat, zeigt das Feld gleich (Entscheidung 10). `+` wiederholt den letzten Satz
wie bisher. Offline: offline vollständig.

- AC-030: Angenommen „Sit-ups“ (Wiederholungen) ohne Satz · Wenn ich `+` tippe · Dann zeigt „Satz
  bearbeiten“ nur „Wdh.“ und „Zusatzgewicht“, kein „kg“ (UI + e2e)
- AC-031: Angenommen „Plank“ (Zeit) · Wenn ich `+` tippe · Dann zeigt das Blatt nur „Zeit“ Und „45“
  wird zu „0:45“ (Unit + e2e)
- AC-032: Angenommen „Klimmzüge“ mit dem Satz „8 Wdh. · 10 kg“ · Wenn ich ihn bearbeite · Dann steht
  „kg (optional)“ mit „10“ gleich da (Unit)

**REQ-011 — Satz-Countdown für Zeit-Sätze.** Im Trainingsmodus startet ein Tipp auf einen offenen
Satz einer Übung „Zeit“ den Countdown des Satzes mit 5 s Vorlauf (Timer aus 0131, mit Tönen): die
Kachel zeigt die Restzeit, oben steht „Plank 0:42“. Läuft er ab, ist der Satz abgehakt und die Pause
der Übung startet wie beim Abhaken (0132, REQ-008). Ein Tipp während der Arbeit hakt den Satz mit der
gehaltenen Zeit ab („Stopp“), ein Tipp im Vorlauf bricht ab; „Beenden“ im Timer hakt nichts ab; Halten
bearbeitet wie bisher. Ein abgehakter Zeit-Satz wird mit einem Tipp zurückgenommen. Offline: offline
vollständig (Timer auf dem Gerät).

- AC-033: Angenommen „Plank“ mit dem offenen Satz 0:45 · Wenn ich ihn tippe · Dann läuft „Gleich:
  Plank 0:05“, dann „Plank 0:45“ Und nach 50 s ist der Satz abgehakt Und die Pause läuft (Unit + e2e)
- AC-034: Angenommen der Countdown „Plank“ steht nach 30 s Arbeit · Wenn ich die Kachel tippe · Dann
  ist der Satz mit „0:30“ abgehakt (Unit)
- AC-035: Angenommen der Vorlauf läuft · Wenn ich die Kachel tippe · Dann gibt es keinen Countdown
  mehr und der Satz bleibt offen; „Beenden“ im Timer lässt ihn ebenfalls offen (Unit)
- AC-036: Angenommen der Countdown lief ab, während die Seite neu geladen wurde · Dann ist der Satz
  nach dem Laden abgehakt, genau einmal (Unit)

### Regeln des Servers

**REQ-012 — Prüfung in der Datenbank.** `workouts.routes` prüft eine eigene Regel
(`private.workout_routes_valid`) mit den Grenzen von REQ-001; `save_workout` liest `routes`
(fehlt der Schlüssel: gespeicherte Routen bleiben; `null` leert sie), `guard_workout` setzt
`updated_by` auch bei geänderten Routen. RLS, `sync_pull` und `delete_workout` bleiben. Offline:
entfällt.

- AC-037: Angenommen Nadja ändert die Routen von Enricos Training · Dann steht danach „Zuletzt
  geändert von Nadja“ (pgTAP `updated_by`)
- AC-038: Angenommen ein Dokument mit `routes: null` · Wenn es gespeichert wird · Dann hat das Training
  keine Routen mehr (pgTAP)

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico nicht erreichbar; Empfehlungen des Agenten, im
Vorschau-Test prüfen):

1. **Eine Spalte `routes jsonb`** (nicht null, Standard `[]`) statt Routen als Sätze einer Übung:
   Eine Route hat eigene Felder (Grad, Farbe, Ergebnis), die Grundform „Routen“ ist neben „Übungen“
   und „Strecke“ eine eigene Erfassung, und die Prüfung der Übungen (`workout_exercises_valid`)
   ändert parallel Spec 0140. Muster wie `track` (0139): eigene Prüfung, `save_workout` liest den
   Schlüssel nur, wenn er da ist.
2. **Routen-Sportart** = Erfassungsform `routes` der Sportart (0130), vor dem Laden die Schlüssel
   `bouldering` und `climbing`. Ein Training, das schon Routen hat, zeigt sie in jeder Sportart.
3. **Grade:** Bouldern Fontainebleau (in Hallen in Deutschland üblich), Klettern UIAA (DAV-Hallen)
   und französisch (viele kommerzielle Hallen). Vergleich über eine Zahl: Fb/französisch = Ziffer +
   Buchstabe a/b/c in Dritteln + „+“ als Sechstel; UIAA über eine feste Tabelle auf französisch
   (5 = 5a, 6 = 6a, 7- = 6b, 7 = 6c, 8 = 7a+, 9 = 7c+, 10 = 8b+, 11 = 9a); beim Bouldern sind Grade ohne
   Buchstaben Fb-Grade („5+“). Format für Zod und Datenbank: `^(1[0-2]|[1-9])([a-cA-C]\+?|[+-])?$`.
   V-Skala nicht (in deutschen Hallen selten); später als eigene Spec.
4. **Farben ohne Reihenfolge:** Farben sind je Halle anders schwer, darum zählt nur der Grad für
   „schwerster“. Zehn Schlüssel (`yellow`, `green`, `blue`, `red`, `black`, `white`, `purple`,
   `orange`, `pink`, `grey`); unbekannte Schlüssel einer neueren App (`^[a-z_]{1,20}$`) bleiben
   erhalten und zeigen keinen Punkt. Die Farbwerte stehen in `packages/ui` (`HOLD_COLORS`).
5. **Ergebnis und Versuche:** „Versuch“ zählt einen Versuch, „Top“ zählt den erfolgreichen Versuch mit;
   Top beim ersten Versuch ist „Flash“. Im Blatt setzt „Flash“ die Versuche auf 1, mehr als 1 Versuch
   macht aus „Flash“ „Top“. Ein „Top“ aus der Mitschrift ohne Versuche bleibt „Top“ mit 0 Versuchen
   (unbekannt), die Karte zeigt dann nur „Top“. Ergebnis-Schlüssel `flash`, `top`, `project`,
   `fail`; unbekannte (`^[a-z_]{1,20}$`) bleiben erhalten und zeigen „offen“.
6. **Grenzen (Zod = Datenbank):** höchstens 100 Routen, Versuche ganze 0–999, Name 1–40 Zeichen ohne
   Steuer- und unsichtbare Zeichen (Regel der Notiz), die ganze Liste höchstens 32 KB
   (`ROUTES_MAX_BYTES`); unbekannte Felder nur einfache Werte (0132, Entscheidung 12). Erst die
   Migration, dann die App (0132, Entscheidung 33).
7. **Neue Route oben** (ersetzt durch 0161: Routen in Listenreihenfolge, zuerst geklettert oben):
   Die Liste zeigt die neueste Route zuerst, damit „Versuch“ und „Top“ der
   aktuellen Route unter dem Daumen liegen; gespeichert wird in der Reihenfolge des Anlegens.
8. **Grad-Chips rund um den letzten Grad:** zehn Chips, drei Grade darunter bis sechs darüber auf
   der Skala der Sportart (man steigert sich eher, als dass man leichter klettert); ohne Route rund um
   den schwersten Top des letzten Trainings derselben Person und Sportart, sonst „6A“ bzw. „6“; am
   Ende der Skala verschoben. Dazu die Farb-Chips und „Mehr …“ (Blatt mit Name). Ein Chip legt die
   Route sofort an (ein Tipp), Name und Feineres im Blatt.
9. **Bestwerte nur über den Grad**, je Person und Sportart (Bouldern und Klettern getrennt), gegen
   frühere fertige Trainings; der Bestwert-Rahmen hängt an der Route mit dem schwersten Grad.
10. **„Wiederholungen“ ohne Gewichtsfeld**, aber mit „Zusatzgewicht“: Das Konzept nennt Zusatzgewicht
    optional (Klimmzüge mit Gürtel), der Auftrag will kein Gewichtsfeld bei Matte-Übungen. Ein Knopf
    hält beides zusammen. Ersetzt Spec 0132, REQ-004 für die Felder von „Wiederholungen“.
11. **Satz-Countdown statt eigenem Timer:** Der Countdown ist ein Zirkel-Lauf aus 0131 mit einer
    Station (5 s Vorlauf, Arbeit = Zeit des Satzes, mindestens 5 s) und dem Bezug auf den Satz. Abhaken
    und Pause startet der Timer-Rahmen von Sport, so klappt es auch, wenn ich die Seite gewechselt oder
    neu geladen habe; der Lauf wird danach durch die Pause ersetzt, so hakt nichts doppelt ab. Ersetzt
    Spec 0132, AC-016 für offene Sätze „Zeit“ im Trainingsmodus (Tipp = Countdown statt Abhaken).
12. **Mitschrift:** Routen-Zeilen nur in Trainings einer Routen-Sportart (wie Strecken-Zeilen, 0139
    Entscheidung 11). Wörter: Ergebnis „flash“, „top“, „projekt“/„project“, „nicht“/„nicht geschafft“/
    „fail“; Versuche „3 Versuche“, „3 Versuch“, „3 v“; Farben deutsch (auch „gruen“, „weiss“).
13. **KI-Vertrag nicht erweitert:** Routen stehen kaum auf Screenshots, und eine Erweiterung brauchte
    Anweisung, Vertrag, Deno-Test und neue Eval-Läufe gegen Foundry. Unlesbare Zeilen gehen wie
    bisher an die KI. Kommt später mit einem Fall aus der Halle.
14. **Begriffe:** „Route“ (ein Boulder oder eine Kletterroute; im Glossar bisher als Wort für die
    Strecke ausgeschlossen, das bleibt), „Grad“, „Versuch“, „Top“, „Flash“, „Projekt“, „Nicht
    geschafft“, „Satz-Countdown“.
15. **Cache-Version 40** (nach 0140 mit 39), da die Zeile eine neue Spalte hat.
16. **Rundgänge in `e2e/`** (`rundgang-sport-routen-0144`, `rundgang-sport-matte-0144`) wie 0145,
    damit sie in der vollen Suite mitlaufen; hier mit eigener Konfiguration `tmp/0144/pw.config.ts`
    gegen den Sport-Server 8941 ohne Reset.
17. **Satz-Countdown nur im Trainingsmodus:** Auf der Seite eines Trainings öffnet ein Tipp auf einen
    Satz „Zeit“ weiter „Satz bearbeiten“ (wie vor 0144). Der Test von 0132 (Felder „Wiederholungen“)
    ist an Entscheidung 10 angepasst.
18. **Bestwert schon bei „Fertig“:** Ein laufendes Training zählt als aktuelles Training für
    `newRouteBests` (sonst zeigte „Fertig“ nie den Pokal), nie als früheres.
19. **Routen neben Übungen:** Hat ein Training einer Routen-Sportart auch Übungen (etwa aus der
    Mitschrift), stehen Routen und Übungen untereinander; keine verdrängt die andere.
20. **Mit 0140 zusammengeführt:** `save_workout`/`guard_workout` sind die Fassung von 0140 plus
    `routes`. Ein offener Soll-Satz „Zeit“ zählt seine Soll-Zeit herunter. „Zusatzgewicht“ steht neben
    „Abgehakt“, und das fehlt beim Soll wie in 0140.

## Daten

- **`workouts.routes jsonb not null default '[]'`** neu, Prüfung `workouts_routes_valid` mit
  `private.workout_routes_valid(jsonb)`; Grants `insert (routes)`, `update (routes)` für
  `authenticated` (Vertrauensmodell ADR-0011). `save_workout` liest `routes` (Schlüssel fehlt:
  unverändert; `null`: leer); `guard_workout` zählt `routes` zu den Inhaltsfeldern. Bestehende Zeilen:
  `[]`.
- **Dokument** (`WorkoutSchema.routes`): `[{id, grade?, color?, name?, attempts, result?}]`, offen für
  fremde einfache Felder; fehlt der Schlüssel, ist der Stand unbekannt.
- **Gerät:** der Timer-Lauf (`timerRun` in den Einstellungen des Geräts) trägt beim Satz-Countdown den
  Bezug `set` (Training, Übung, Satz).
- **Personenbezogen:** nichts Neues; Routen sind wie Sätze für den Haushalt sichtbar.

## Risiken

| Risiko                                                                 | Gegenmaßnahme                                                                                    | Test                          |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------- |
| Fremder Haushalt oder Abgemeldete lesen oder schreiben Routen          | RLS und Grants aus 0111 unverändert; `save_workout` prüft Mitgliedschaft wie bisher              | pgTAP (AC-005)                |
| Ungültige oder tief verschachtelte Routen belasten andere Geräte       | Zod im Gerät, `workout_routes_valid` in der Datenbank mit denselben Grenzen, 32 KB               | Unit + pgTAP (AC-002)         |
| Ältere App löscht die Routen beim Ändern                               | `save_workout` behält `routes`, wenn der Schlüssel fehlt; unlesbare Routen werden nicht gesendet | pgTAP (AC-004), Unit (AC-025) |
| Bestehende Zeilen verletzen die neue Regel                             | neue Spalte mit Standard `[]`                                                                    | pgTAP                         |
| Direktes Update der Routen behält falsches „geändert von“              | `guard_workout` vergleicht `routes` mit                                                          | pgTAP (AC-037)                |
| Parallel geänderte `save_workout`/`guard_workout` (0140) überschrieben | beim Rebase beide Fassungen zusammenführen, pgTAP aller `workouts*`-Dateien                      | pgTAP                         |
| Satz-Countdown hakt doppelt oder nach „Beenden“ ab                     | Lauf wird beim Abhaken durch die Pause ersetzt; `endedAt` hakt nicht ab                          | Unit (AC-035, AC-036)         |
| Countdown hakt einen fremden oder gelöschten Satz ab                   | Abhaken nur über `changeTraining` des eigenen Trainings und nur, wenn der Satz offen ist         | Unit                          |

## Umsetzung

- [x] 1. core: `route-schema.ts` (Schema, Grenzen, Grade, Farben, Ergebnisse) und `routes.ts`
      (Ändern, Namen, Vergleich, Zusammenfassung, Bestwerte, Fortschritt, Zeile), `WorkoutSchema.routes`
      (AC-001–AC-023)
- [x] 2. core: Mitschrift-Erkennung und Vorschlag mit Routen (AC-026–AC-029)
- [x] 3. Migration `workouts_routes` + pgTAP (AC-002, AC-004, AC-005, AC-037, AC-038)
- [x] 4. api: Mapping, Dokument für `save_workout`, Warteschlange, Fake-Transport, Cache-Version
      (AC-001, AC-024, AC-025)
- [x] 5. App: Routen im Trainingsmodus, „Fertig“, Seite, Zeile, Bestwerte, Fortschritt, Vorschlag
      (AC-009–AC-017, AC-022)
- [x] 6. core + App: Satzfelder „Wiederholungen“/„Zeit“, Satz-Countdown (AC-030–AC-036)
- [x] 7. Glossar, Konzept-Verweis, README
- [x] 8. e2e (`e2e/rundgang-sport-routen-0144`, `…-matte-0144`, Konfiguration `tmp/0144`) + Selbsttest Desktop/Handy hell/dunkel, Simulator hell/dunkel
- [x] 9. `/security-check`, `spec-auditor`
- [x] Nachweis (unten)

## Nachweis

- **Rot zuerst:** core `routes.test.ts` (Modul fehlte), `capture.test.ts` (6 rot), `set-form.test.ts`
  (2 rot), `interval-timer.test.ts` (6 rot, dann 1 rot für das Abhaken), api (5 + 1 Warteschlange
  rot, `capture.backend` 1 rot für „nur Routen gewählt“), pgTAP `workouts_routes` (Spalte fehlte,
  31/32 rot); nach dem Audit `routes.test.ts` 2 rot (Bestwert bei „Fertig“, Zeile im Fortschritt).
  Ausgaben in `tmp/0144/red-*.txt`.
- **Grün:** core `src/sport` 334/334, core gesamt, api gesamt, ui `hold-color` 5/5; pgTAP
  `workouts_routes` 33/33, alle `workouts*` und `schema_lint` grün. Zwei fremde Rote im gemeinsamen
  lokalen Stand (`manage_household` 55, `sync_pull` 4) kommen von der Tabelle `saved_prompt_pins`
  eines anderen Zweigs, nicht von 0144.
- **e2e** gegen den Sport-Server 8941 ohne Reset (`tmp/0144/pw.config.ts`): Telefon und Rechner je
  3/3 grün (Routen live, offline, „Fertig“, Seite, Zeile, Fortschritt, Mitschrift, Löschen mit
  Rückgängig; Matte ohne Gewicht, Satz-Countdown). Die Rundgänge entstanden nach der Oberfläche; rot
  gezeigt ist die Logik darunter (Unit, pgTAP).
- **Selbsttest:** Playwright Telefon und Rechner, hell und dunkel (Trainingsmodus, Blatt „Route
  bearbeiten“, „Fertig“, Seite, Trainings, Fortschritt); iPhone-18-Pro-Max-Simulator hell und dunkel
  (Trainingsmodus, „Top“, Grad-Chip, Blatt). Testdaten „Sport0144 …“ danach gelöscht (0 Zeilen).
- **`/security-check`:** keine Befunde; ein Hinweis: `save_workout`/`guard_workout` bauen auf der
  Fassung von 0140 auf (Migration `20261211100810`), 0140 muss vor bzw. mit 0144 in `feat/sport`
  sein, Vorschau-DB per Reset.
- **`spec-auditor`:** behoben – Routen verschwanden neben Übungen (Entscheidung 19), Pokal bei
  „Fertig“ erschien nie (Entscheidung 18), „Versuch“/„Top“ auch an Projekt/Nicht geschafft (jetzt nur
  offene Routen), Zeile im Fortschritt „4 Tops · 6B+“, Abgemeldete beim direkten Update (pgTAP).
  Offen (nur Test, Verhalten gebaut): UI-Teil von AC-012 (100 Routen) und AC-015 („Schwerster –“),
  Tipp im Vorlauf (AC-035).
- **Nach dem Rebase auf 0140:** Cache-Version 40; pgTAP aller `workouts*` grün; e2e Telefon 0132,
  0140 und beide 0144-Rundgänge 11/11 grün.
- `pnpm format` und `pnpm check` grün.
