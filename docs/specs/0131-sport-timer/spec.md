---
status: umgesetzt
datum: 2026-12-11
---

# 0131 — Sport: Pausen-Timer und Zirkel-Timer

**Quelle:** Sport-Konzept `docs/product/sport/README.md`, Abschnitt 6 („Pausen-Timer und
Zirkeltraining“) und 10 (Volt, Grundsätze); Prüfung `tmp/sport-plan/PLAN.md` (Zeile `0107-sport-timer`,
Punkt 31 „Zeitzirkel“); Enricos Freigabe der Sport-Phasen 0–8 (11.12.2026). Sammelzweig `feat/sport`
(Skill `sammelzweig`); kommt mit dem Sport-Thema nach `develop`. **Kritischer Pfad:** nein (nur auf
dem Gerät, keine Datenbank, keine Anmeldung, kein Sync).

## Ziel

Im Studio will ich zwischen zwei Sätzen mit einem Tipp eine Pause von 90 Sekunden laufen lassen und
für ein Zirkeltraining („3 Runden, 6 Stationen, 45 s Arbeit, 15 s Pause“) einen Timer, der mich mit
Tönen und großer Farbe durch die Runden führt, ohne dass ich aufs Handy schauen muss. Der Timer
stimmt auch nach Neuladen, Seitenwechsel oder kurz gesperrtem Bildschirm, geht ohne Netz und sagt
ehrlich, wann das iPhone keinen Ton machen kann. Gelöst, wenn Enrico auf „Heute“ „1:30“ tippt, die
Pause im Vollbild abläuft, und ein „Tabata 8 × 20/10“ bis „Geschafft · 4:00“ durchläuft.

## Nicht-Ziele

- Verknüpfung mit Übungen und Sätzen eines Trainings: Pausen-Timer startet beim Abhaken, Dauer je
  Übung, Zirkel als Satzart „Zeit“ speichern (kommt mit der Spec zum Trainingsmodus).
- Datenbank-Tabelle oder Sync für Vorlagen; Vorlagen auf andere Geräte bringen.
- Ton, Vibration oder Benachrichtigung bei gesperrtem Bildschirm oder im Hintergrund (geht in einer
  Web-App nicht verlässlich, Entscheidung 7).
- Sprachansagen („Noch 10 Sekunden“), eigene Töne wählen, Timer nach Wiederholungen statt Zeit,
  mehrere Timer gleichzeitig.
- Timer in Zuhause (Kochmodus behält seine eigenen Timer, Spec 0023/0056).

## Anforderungen

### Pausen-Timer

**REQ-001 — Pause mit einem Tipp.** Auf „Heute“ starten „1:00“, „1:30“, „2:00“ und „3:00“ sofort eine
Pause von 60, 90, 120 bzw. 180 s und öffnen den Timer im Vollbild. Dort ändern „−15 s“ und „+15 s“ die
Pause, „Überspringen“ beendet sie sofort; am Ende steht „Pause vorbei“ mit „Fertig“ und „Nochmal“.
„−15 s“ kürzt nie unter die schon gelaufene Zeit: was übrig bliebe, endet die Pause. Offline: offline
vollständig.

- AC-001: Angenommen „Heute“ · Wenn ich „1:30“ tippe · Dann öffnet der Timer mit „Pause“ und „1:30“
  Und eine Sekunde später steht „1:29“
- AC-002: Angenommen eine Pause mit 1:00 übrig · Wenn ich „+15 s“ tippe · Dann steht „1:15“ Und nach
  „−15 s“ wieder „1:00“
- AC-003: Angenommen eine Pause mit 0:10 übrig · Wenn ich „−15 s“ tippe · Dann ist die Pause vorbei
  Und es steht „Pause vorbei“
- AC-004: Angenommen eine laufende Pause · Wenn ich „Überspringen“ tippe · Dann steht „Pause vorbei“
  Und „Nochmal“ startet dieselbe Dauer neu

### Zirkel-Timer

**REQ-002 — Zirkel einstellen.** „Zirkel“ auf „Heute“ öffnet das Blatt „Zirkel-Timer“ mit Runden
(1–99), Stationen je Runde (1–30), Arbeit (5 s–60 min), Pause (0 s–60 min), Rundenpause (0 s–60 min),
Vorlauf (0–60 s, Standard 10 s), optional einem Namen (bis 40 Zeichen) und optional Stationsnamen
(bis 40 Zeichen je Station). Zeiten ändern „−“/„+“ in Schritten von 5 s (unter 1 min), 15 s (bis
5 min) und 30 s (darüber); daneben steht die Gesamtdauer. „Starten“ oben rechts. Offline: offline
vollständig.

- AC-005: Angenommen das Blatt mit 1 Runde, 1 Station · Wenn ich „Runden“ auf 3, „Stationen“ auf 6,
  Arbeit 45 s, Pause 15 s, Rundenpause 1:00 stelle · Dann steht „Dauer 19:15“ (Vorlauf 10 s nicht
  mitgezählt)
- AC-006: Angenommen Arbeit steht auf 5 s · Wenn ich „Arbeit weniger“ tippe · Dann bleibt es bei 5 s
  Und „−“ ist deaktiviert
- AC-007: Angenommen Arbeit 55 s · Wenn ich „Arbeit mehr“ tippe · Dann steht 1:00 Und noch einmal
  „mehr“ ergibt 1:15
- AC-008: Angenommen gespeicherte Einstellungen mit Runden 0 oder Stationsname über 40 Zeichen ·
  Wenn die App sie liest · Dann verwirft sie diesen Eintrag Und bietet ihn nicht an

**REQ-003 — Ablauf.** Vorlauf → Arbeit Station 1 → Pause → Arbeit Station 2 → … → nach der letzten
Station einer Runde die Rundenpause (ist sie 0, die normale Pause) → nächste Runde → nach der
letzten Arbeit „Geschafft“. Phasen mit 0 s entfallen. Offline: offline vollständig.

- AC-009: Angenommen 2 Runden × 2 Stationen, 20 s/10 s, Rundenpause 30 s, Vorlauf 10 s · Wenn der
  Ablauf erzeugt wird · Dann ist er Vorlauf 10 · Arbeit 20 · Pause 10 · Arbeit 20 · Rundenpause 30 ·
  Arbeit 20 · Pause 10 · Arbeit 20
- AC-010: Angenommen 8 Runden × 1 Station, 20 s/10 s, Rundenpause 0 · Wenn der Ablauf erzeugt wird ·
  Dann wechseln 8 × Arbeit 20 und 7 × Pause 10 Und am Ende steht keine Pause
- AC-011: Angenommen Pause 0 und Vorlauf 0 · Wenn der Ablauf erzeugt wird · Dann folgen die
  Arbeitsphasen direkt aufeinander

**REQ-004 — Steuern.** Im Vollbild: „Pausieren“/„Weiter“, „Überspringen“ (zur nächsten Phase) und
„Zurück“ (eine Station zurück: aus einer Arbeit an den Anfang der vorigen Arbeit, aus einer Pause an
den Anfang der Arbeit davor; in der ersten Arbeit an deren Anfang). „Beenden“ zeigt den Abschluss mit
der Zeit bis dahin. Offline: offline vollständig.

- AC-012: Angenommen Arbeit Station 3 läuft · Wenn ich „Zurück“ tippe · Dann läuft Arbeit Station 2
  von vorn
- AC-013: Angenommen die Pause nach Station 3 · Wenn ich „Zurück“ tippe · Dann läuft Arbeit Station 3
  von vorn
- AC-014: Angenommen Arbeit Station 2 mit 0:30 übrig · Wenn ich „Pausieren“ tippe und 2 min warte ·
  Dann steht weiter „0:30“ Und nach „Weiter“ läuft es ab 0:30
- AC-015: Angenommen die letzte Arbeit · Wenn ich „Überspringen“ tippe · Dann steht „Geschafft“

> Ergänzt durch 0152 (REQ-009): eine Zirkel-Vorlage wird erst nach einem Dialog gelöscht.

> Geändert durch 0234 (REQ-004): Vorlagen mit Namen gehören dem Haushalt; Starten ersetzt keine.

**REQ-005 — Vorlagen auf dem Gerät.** Jeder Start eines Zirkels merkt seine Einstellungen als Vorlage
auf diesem Gerät: mit Namen unter dem Namen (gleicher Name ersetzt), ohne Namen als „8 × 20/10“
(gleiche Einstellungen ersetzen). Im Blatt stehen die Vorlagen oben, zuletzt benutzte zuerst,
höchstens 12; ein Tipp übernimmt sie ins Blatt, „Vorlage entfernen“ löscht sie. Beim ersten Öffnen
stehen „Tabata“ (8 × 20/10) und „Bauch“ (6 × 45/15) da. Offline: offline vollständig.

- AC-016: Angenommen die Vorlagen „Tabata“ und „Bauch“ · Wenn ich „Bauch“ starte · Dann steht beim
  nächsten Öffnen „Bauch“ vor „Tabata“
- AC-017: Angenommen 12 Vorlagen · Wenn ich einen neuen Zirkel „Beine“ starte · Dann steht „Beine“
  vorn Und die am längsten nicht benutzte ist weg
- AC-018: Angenommen die Vorlage „Tabata“ · Wenn ich „Vorlage entfernen“ tippe und die App neu lade ·
  Dann ist „Tabata“ nicht mehr da
- AC-019: Angenommen ich starte zweimal 3 × 6 · 45/15 ohne Namen · Wenn ich die Vorlagen ansehe · Dann
  steht „3 Runden · 6 × 45/15“ nur einmal

### Vollbild, Ton, Leiste

**REQ-006 — Stand aus der Uhr.** Der Timer speichert Start, Pausen und Änderungen auf dem Gerät und
rechnet den Stand aus der Uhrzeit; nach Neuladen, Seitenwechsel oder gesperrtem Bildschirm stimmt er.
Offline: offline vollständig.

- AC-020: Angenommen Arbeit Station 2 mit 0:30 übrig · Wenn ich die Seite neu lade · Dann steht der
  Timer auf „0:29“ oder „0:30“ in Station 2
- AC-021: Angenommen ein Zirkel läuft · Wenn der Bildschirm 40 s gesperrt war · Dann zeigt der Timer
  beim Entsperren die Phase und Zeit wie ohne Sperre Und spielt die verpassten Töne nicht nach
- AC-022: Angenommen ein beschädigter gespeicherter Timer · Wenn die App startet · Dann läuft kein
  Timer Und kein Fehler erscheint

> Ergänzt durch 0152 (REQ-011): `/sport/timer` ohne laufenden Timer zeigt das Einrichten des Zirkels mit „Starten“, keinen Verweis auf „Heute“.

**REQ-007 — Vollbild.** Der Timer ist immer dunkel (Volt dunkel), auch bei „Hell“: Phase groß in ihrer
Farbe (Vorlauf Bernstein, Arbeit Limette, Pause und Rundenpause Blau), große tabellarische Ziffern,
darunter „Runde 2/3 · Station 4/6“ und in Pausen „Als Nächstes: Plank“; in der Arbeit der Stationsname.
Am Handy ohne Tab-Leiste; am Desktop neben der Seitenleiste. „Schließen“ (oben links) lässt den Timer
weiterlaufen. Abschluss: „Geschafft“, Gesamtzeit, „Fertig“ und „Nochmal“. Bei reduzierter Bewegung
kein Aufleuchten mit Übergang, nur ein kurzer Farbwechsel. Offline: offline vollständig.

- AC-023: Angenommen Darstellung „Hell“ · Wenn ein Zirkel in der Arbeit läuft · Dann ist der
  Hintergrund Graphit Und „Arbeit“ in Limette
- AC-024: Angenommen ein Zirkel 3 × 6 mit Station 4 „Plank“ · Wenn die Pause nach Station 3 läuft ·
  Dann steht „Runde 1/3 · Station 3/6“ Und „Als Nächstes: Plank“
- AC-025: Angenommen Tabata 8 × 20/10 mit Vorlauf 10 s ohne Pausieren · Wenn er durchläuft · Dann
  steht „Geschafft“ mit „Gesamtzeit 4:00“
- AC-026: Angenommen die Farben der Phasen · Wenn der Kontrast-Test läuft · Dann haben Arbeit, Pause
  und Vorlauf auf dem Hintergrund mindestens 4,5 : 1

**REQ-008 — Töne, Aufleuchten, Vibration, Bildschirm an.** 3, 2 und 1 s vor dem Ende einer Phase ein
kurzer Ton; Arbeit beginnt mit einem hohen, Pause mit einem tiefen Ton, „Geschafft“ und „Pause
vorbei“ mit drei steigenden Tönen; jeder Phasenwechsel lässt den Bildschirm in der Farbe der neuen
Phase kurz aufleuchten; wo das Gerät es kann (Android), vibriert es dazu. Solange ein Timer läuft,
bleibt der Bildschirm an (Wake Lock), auch außerhalb des Vollbilds in Sport. Offline: offline
vollständig.

- AC-027: Angenommen Arbeit 20 s bei 0:04 übrig · Wenn 4 s vergehen · Dann kommen drei kurze Töne und
  ein tiefer Ton (Pause beginnt)
- AC-028: Angenommen der Timer sprang durch „Überspringen“ oder nach einer Sperre · Wenn der nächste
  Takt läuft · Dann kommen keine Töne für die übersprungene Zeit
- AC-029: Angenommen ein Gerät ohne `navigator.vibrate` (iPhone) · Wenn eine Phase wechselt · Dann
  kommen Ton und Aufleuchten ohne Fehler

**REQ-009 — Grenzen ehrlich sagen.** Im Blatt „Zirkel-Timer“ steht unter „Ton“: „Bei gesperrtem
Bildschirm gibt es keinen Ton. Darum bleibt er an, solange ein Timer läuft.“ Wo das Gerät die
Einstellung kennt (iPhone, `navigator.audioSession`), dazu der Schalter „Ton trotz Stummschalter“ mit
„Pausiert dabei Musik aus anderen Apps.“; aus ist das iPhone bei Stummschalter still und die Musik
läuft weiter. Die Wahl gilt für beide Timer und bleibt auf dem Gerät. Offline: offline vollständig.

- AC-030: Angenommen ein Gerät mit `navigator.audioSession` · Wenn ich „Ton trotz Stummschalter“
  einschalte und einen Timer starte · Dann ist `navigator.audioSession.type` „playback“
- AC-031: Angenommen ein Gerät ohne `navigator.audioSession` (Desktop) · Wenn ich das Blatt öffne ·
  Dann gibt es den Schalter nicht Und der Satz zum gesperrten Bildschirm steht da

**REQ-010 — Leiste über der Tab-Leiste.** Läuft ein Timer und bin ich woanders in Sport, steht am
Handy über der Tab-Leiste eine schmale Leiste „Zirkel · Runde 3/8 · 0:23 ›“ (ein Zirkel mit einer
Runde: „Station 4/6“; Vorlauf: „Zirkel · Vorlauf · 0:07“; Pause: „Pause · 1:12“; angehalten: „ ·
angehalten“; zu Ende: „Zirkel · Geschafft“ bzw. „Pause vorbei“); am Desktop dieselbe Leiste unten in
der Seitenleiste über der Person. Ein Tipp öffnet das Vollbild. Ohne Timer gibt es keine Leiste.
Offline: offline vollständig.

- AC-032: Angenommen ein Zirkel mit 8 Runden in Runde 3, 0:23 übrig · Wenn ich „Schließen“ tippe ·
  Dann steht über der Tab-Leiste „Zirkel · Runde 3/8 · 0:23“ Und ein Tipp darauf öffnet den Timer
- AC-033: Angenommen kein Timer · Wenn ich „Heute“ öffne · Dann gibt es keine Timer-Leiste
- AC-034: Angenommen ein Zirkel ist geschafft und ich bin auf „Trainings“ · Wenn ich die Leiste sehe ·
  Dann steht „Zirkel · Geschafft“ Und „Fertig“ im Vollbild nimmt sie weg

**REQ-011 — Einstieg.** Auf „Heute“ steht unter dem Schnellstart der Sportarten der Abschnitt „Timer“
mit „1:00“, „1:30“, „2:00“, „3:00“ und „Zirkel“. Weitere Einstiege siehe Entscheidung 3. Ein neuer
Start ersetzt einen laufenden Timer. Offline: offline vollständig.

- AC-035: Angenommen „Heute“ am Handy und am Desktop · Wenn ich den Abschnitt „Timer“ ansehe · Dann
  stehen dort „1:00“, „1:30“, „2:00“, „3:00“ und „Zirkel“
- AC-036: Angenommen das Gerät ist offline · Wenn ich „Zirkel“ öffne und „Tabata“ starte · Dann läuft
  der Timer wie online

## Entscheidungen

Gebaut am 11.12.2026, Enrico schlief (Freigabe Phasen 0–8); Empfehlungen des Agenten, im
Vorschau-Test prüfen:

1. **Eigenständig:** kein Bezug zu Trainings oder Übungen; der Pausen-Timer kommt in der Spec zum
   Trainingsmodus an die Sätze (Konzept Abschnitt 6).
2. **Ablauf-Regeln:** Stationen je Runde (Konzept: „Anzahl Zyklen bzw. Stationen je Runde“) als
   eigener Wert; nach der letzten Station einer Runde ersetzt die Rundenpause die Pause, ist sie 0,
   gilt die Pause (so ist „Tabata“ einfach 8 Runden × 1 Station mit Rundenpause 0); nach der letzten
   Arbeit keine Pause. Grenzen: Runden 1–99, Stationen 1–30, Arbeit 5 s–60 min, Pausen bis 60 min,
   Vorlauf bis 60 s, Namen bis 40 Zeichen.
3. **Einstiege:** „Heute“ (Abschnitt „Timer“) und die Leiste zurück. Nicht in der Tab-Leiste (die hat
   „Heute · ⊕ · Trainings“; der Timer ist ein Werkzeug, kein Bereich) und nicht als Eintrag der
   Seitenleiste. Empfehlung für später: im Trainingsmodus als Chip im Kopf (Konzept), dann zusätzlich
   in „⋯“ des Trainingsmodus der Zirkel.
4. **Vorlagen in den Geräte-Einstellungen** (`housekeeping.settings.v1`, Feld `timerTemplates`),
   geprüft mit Zod; ungültige Einträge fallen weg. Jeder Start merkt die Vorlage (gleicher Name bzw.
   gleiche Einstellungen ohne Namen ersetzen), höchstens 12. „Tabata“ und „Bauch“ aus dem Konzept als
   Startwerte, solange das Gerät noch keine Liste gespeichert hat; danach sind sie normale Vorlagen.
5. **Laufender Timer** ebenfalls in den Geräte-Einstellungen (`timerRun`): Start, verschobener Start
   (Überspringen und Zurück verschieben ihn), Summe der Pausen, Zeitpunkt des Anhaltens bzw. Beendens.
   Daraus rechnet `packages/core/src/sport/interval-timer.ts` alles; geschrieben wird nur bei einer
   Aktion, nie im Takt. Abmelden lässt Vorlagen und Timer stehen (keine Haushaltsdaten).
6. **Gesamtzeit** = Zeit vom Start bis zum Ende ohne angehaltene Zeit, mit Vorlauf; Überspringen
   verkürzt sie, Zurück verlängert sie (so lange hat es wirklich gedauert).
7. **iPhone-Ton (Grenzen):** Web Audio folgt auf dem iPhone dem Stummschalter, solange
   `navigator.audioSession.type` nicht „playback“ ist; „playback“ spielt trotz Stummschalter, pausiert
   aber Musik anderer Apps (MDN „AudioSession: type“, W3C Audio Session, WebKit-Bugs 237322 und
   261554). Darum Standard aus (Musik läuft weiter, Ton nur ohne Stummschalter), Schalter „Ton trotz
   Stummschalter“ für Training ohne Musik. Bei gesperrtem Bildschirm oder im Hintergrund hält iOS die
   Seite an: kein Ton, keine Vibration. Darum Wake Lock, solange ein Timer läuft, und Rechnen mit
   Uhrzeiten. Safari kann nicht vibrieren (`navigator.vibrate` fehlt). Was davon im Simulator
   nachweisbar ist, steht im Nachweis; Stummschalter und Sperre bleiben Gerätetest.
8. **Töne ohne Audiodatei** (Web Audio wie der Kochmodus, `chime.ts`): eigenes Modul
   `features/sport/timer-sound.ts`; freigeschaltet im Tipp, der den Timer startet.
9. **Farben der Phasen** als eigene Tokens `TIMER_PHASE_COLORS` in `packages/ui` (nur Volt dunkel,
   weil der Timer immer dunkel ist): Vorlauf Bernstein, Arbeit Limette, Pause Blau. Ziffern in der
   Phasenfarbe auf Graphit; Kontrast-Test wie bei den Themes.
10. **Vollbild am Desktop** im Inhaltsbereich neben der Seitenleiste (wie Kochmodus); Seitenleiste
    bleibt zum Wechseln.
11. **„Beenden“ ohne Rückfrage:** führt zum Abschluss mit der Zeit bis dahin; dort „Nochmal“. Ein
    neuer Start (Heute oder Blatt) ersetzt einen laufenden Timer ohne Rückfrage.
12. **Pausen-Timer** hat dieselben Knöpfe „Pausieren“/„Weiter“ wie der Zirkel, aber kein „Zurück“;
    „−15 s“/„+15 s“ nur beim Pausen-Timer.
13. **Nach dem Neuladen** läuft der Timer weiter, aber Safari erlaubt Ton und Wake Lock erst nach einer
    Geste (im Simulator gemessen: ohne Tipp kein `AudioContext`, kein Wake Lock). Darum weckt die
    erste Berührung irgendwo beide wieder, ohne eigenen Knopf (nicht als Extra-Klick gebaut).
14. **Hinweise der Hülle** (offline, Update, „Zum Home-Bildschirm“) stehen wie auf jeder Seite auch
    über dem Vollbild; sie sind schließbar bzw. vorübergehend.
15. OFFEN (Gerätetest iPhone): Im Simulator blieb der `AudioContext` mit „Ton trotz Stummschalter“
    (`playback`) bei gesperrtem Bildschirm `running` und plante weiter Töne ein; ohne ihn wurde er
    beim ersten Ton `interrupted`. Ob ein echtes iPhone die Seite gesperrt weiterlaufen lässt, zeigt
    nur das Gerät. Bis dahin sagt die Oberfläche vorsichtig „Bei gesperrtem Bildschirm gibt es keinen
    Ton“; klingt es auf dem Gerät gesperrt mit dem Schalter, wird der Satz angepasst.

## Daten

Nur auf dem Gerät, in den Geräte-Einstellungen `housekeeping.settings.v1` (AsyncStorage, im Web
`localStorage` der Sport-Adresse): `timerTemplates` (Name, Einstellungen, zuletzt benutzt),
`timerRun` (laufender Timer), `timerSoundWhenMuted`. Keine Tabelle, kein Sync, keine
personenbezogenen Daten. Entfällt: Datenbank, Migration.

## Umsetzung

- [x] 1. `packages/core/src/sport/interval-timer.ts`: Ablauf, Stand aus der Uhr, Pausieren, Weiter,
      Überspringen, Zurück, ±15 s, Beenden, Gesamtzeit, Töne zwischen zwei Takten, Texte der Leiste;
      Tests rot zuerst (AC-001 bis AC-004, AC-009 bis AC-015, AC-020, AC-021, AC-025, AC-027, AC-028,
      AC-032 bis AC-034)
- [x] 2. `packages/core/src/sport/timer-templates.ts`: Schema, Lesen, Merken, Entfernen, Bezeichnung,
      Schritte der Zeiten, Dauer (AC-005 bis AC-008, AC-016 bis AC-019, AC-022)
- [x] 3. `packages/ui`: `TIMER_PHASE_COLORS`, Kontrast-Test (AC-026)
- [x] 4. App: Geräte-Einstellungen, `TimerProvider` im Sport-Rahmen (Takt, Töne, Wake Lock),
      `timer-sound.ts`, Vollbild `/sport/timer`, Blatt „Zirkel-Timer“, Abschnitt „Timer“ auf „Heute“,
      Leiste (AC-023, AC-024, AC-029 bis AC-031, AC-035, AC-036)
- [x] 5. e2e `e2e/rundgang-sport-timer-0131.spec.ts`, lokal mit eigener Konfiguration `tmp/0131` (kein Reset): Pause, Zirkel, Leiste, Neuladen, offline
- [x] 6. Selbsttest Desktop (Playwright) und iPhone-Simulator, hell, dunkel, reduzierte Bewegung;
      Simulator: Web Audio läuft, `audioSession`, kein `vibrate`, Stand nach Sperre
- [x] 7. Glossar: Pausen-Timer, Zirkel-Timer, Runde, Station, Vorlauf, Rundenpause, Timer-Vorlage
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot zuerst, dann grün:** `interval-timer.test.ts` und `timer-templates.test.ts` (Module fehlten,
  dann 51 Tests grün; danach `timerTexts` rot mit „timerTexts is not a function“, 4 Tests, dann grün;
  zusammen 55); `contrast.test.ts` AC-026 (4 rot: `TIMER_PHASE_COLORS` fehlte, dann grün).
  `big-digits.test.tsx` erst nach dem Baustein geschrieben (nicht rot gezeigt).
- **e2e** (`rundgang-sport-timer-0131.spec.ts`, Playwright-Uhr, Sport-Dev-Server 8821, Konfiguration
  `tmp/0131/pw.config.ts`, ohne Datenbank-Reset, keine Daten geschrieben): 3/3 grün – Pause mit einem
  Tipp, ±15 s, −15 s über das Ende, Überspringen, Nochmal, Fertig (AC-001–AC-004, AC-033, AC-035);
  Zirkel aus „Bauch“ mit 3 Runden, „Dauer 17:25“, Stationsname „Plank“ als „Als Nächstes“, Leiste
  „Zirkel · Runde 1/3 · 0:xx“, Pausieren, Neuladen, 2 min später dieselbe Zeit, Beenden, Vorlage
  zuletzt benutzt zuerst, Tabata bis „Geschafft“ mit „4:00“ von „Heute“ aus (AC-014, AC-016,
  AC-020, AC-023–AC-025, AC-032, AC-034); offline Vorlage entfernen und Tabata starten, ohne
  `audioSession` kein Schalter (AC-018, AC-031, AC-036). Rot gezeigt, indem der Abschnitt „Timer“
  kurz entfernt wurde (`sport-timer-section` nicht gefunden).
- **Selbsttest Playwright** (Handy 390 und Desktop 1440, hell und dunkel, reduzierte Bewegung):
  „Heute“ mit „Timer“, Blatt, Vorlauf, Arbeit, Pause, angehalten, Leiste über der Tab-Leiste bzw.
  unten in der Seitenleiste (dort zweizeilig), Pausen-Timer. Befund behoben: am Desktop liefen die
  Knöpfe über die ganze Breite (jetzt Spalte 640 px), die Leiste in der Seitenleiste wurde
  abgeschnitten.
- **iPhone-Simulator** (iPhone Air, iOS-Safari, hell und dunkel, reduzierte Bewegung; Messskript nur
  lokal, nicht eingecheckt): nach dem Tipp auf „1:30“ `AudioContext` `running`, Wake Lock gehalten,
  `navigator.vibrate` fehlt, `navigator.audioSession` da (`auto`); mit „Ton trotz Stummschalter“
  `playback` (AC-030). Bildschirm 40 s gesperrt: Timer zählte richtig weiter; ohne Schalter wurde der
  `AudioContext` beim ersten Ton `interrupted` (kein Ton), mit Schalter blieb er `running`
  (Entscheidung 15); nach dem Entsperren stimmte die Zeit (AC-021), Wake Lock wieder gehalten.
  Neuladen: Timer läuft weiter, Ton und Wake Lock erst nach einer Berührung (Entscheidung 13, danach
  `running` und gehalten). Aufleuchten im Video: Anstieg in 50 ms, Abklingen in etwa 500 ms; mit
  reduzierter Bewegung ein Farbwechsel von etwa 250 ms ohne Übergang (vorher übersprang Reanimated ihn
  ganz – behoben mit `ReduceMotion.Never`).
- `pnpm format && pnpm check` grün (20/20; core 96,5 %, ui 96,2 % Zeilen), `pnpm build:web` grün für
  `home` und `sport`.
- Offen für den Gerätetest: Stummschalter, gesperrter Bildschirm mit „Ton trotz Stummschalter“
  (Entscheidung 15), Vibration auf Android.
