---
status: umgesetzt
datum: 2026-12-11
---

# 0154 — Sport: Review-Fixes Trainingsseite und Mitschrift

**Quelle:** Review 2 von Sport 2.0 (`tmp/__REVEWS/__0004_sport/REVIEW-2.md`, Abschnitt 4: R-03 bis
R-08, R-10, R-11, R-15, R-18, R-28, R-29.2, R-30, R-32, R-34, R-37, R-38, „Seite am Desktop
zentriert“) und Enricos Nachtrag R-41 (Mitschrift als eine Eingabe wie im KI-Agent). Ziel bleibt
der Plan `PLAN.md`, Abschnitte 4–6, 9–11. Baut auf 0148, 0149, 0151. Gesammelt auf `feat/sport-2`.
**Kritischer Pfad:** ja: Edge Function mit KI (`ai-workout-capture`, was sie zu lesen bekommt), Sync
und Offline-Warteschlange (Übung mit Sätzen anlegen, Zeitsatz-Stopp mit Rückgängig).

## Ziel

Im Studio am Handy geht alles mit einem Tipp: Notiz an einen Satz, Übung mit den Sätzen vom letzten
Mal hinzufügen, Plank mit ▶ laufen lassen, Mitschrift eintragen und sehen, wo es gelandet ist. Die
Mitschrift sieht aus wie die Eingabe des KI-Agent, die Tabelle hat Platz, und am Desktop steht die
Seite mittig. Gelöst, wenn Enrico die Befunde von Review 2 auf Handy und Desktop nicht mehr findet.

## Nicht-Ziele

- Starten, Planen, Heute, Kalender, gemeinsames Training anlegen (0155).
- Navigation, Katalog, Geräte, Dialog-Aussehen, Zuhause (0156).
- Gelbe Werte in „Fortschritt“ markieren: sie zählen dort bis zur Bestätigung nicht (REQ-008).

## Anforderungen

### Trainingsseite

**REQ-001 — Notiz mit einem Tipp (R-03).** Satz-⋯ › „Notiz“, Übungs-⋯ › „Notiz“, der Chip
„Notiz“, eine vorhandene Notiz und „Dauer“ öffnen ihr Blatt am iPhone mit der Tastatur, ohne
Nachspringen; ein Tipp ins Feld schreibt. Offline: offline vollständig.

- AC-001: Angenommen das iPhone · Wenn ich Satz-⋯ › „Notiz“ tippe · Dann steht das Blatt über der
  Tastatur mit dem Cursor im Feld und springt nicht

**REQ-002 — Blätter schließen sicher (R-04).** Nach „Dauer“ lässt sich „Notiz“ speichern und
schließen; die Blätter der Seite haben eigene Schlüssel. Offline: offline vollständig.

- AC-002: Angenommen ich habe eben „Dauer 45“ gespeichert · Wenn ich die Notiz „Sport2“ speichere ·
  Dann ist das Blatt zu, die Notiz steht im Kopf und die Konsole meldet keinen doppelten Schlüssel

**REQ-003 — Übung kommt mit Sätzen (R-05).** „Übung hinzufügen“ legt je gewählter Übung so viele
offene Sätze an wie beim letzten Mal dieser Person, mit dessen Werten (unsichere Werte bleiben leer,
REQ-008); ohne letztes Mal einen leeren offenen Satz. Offline: offline vollständig.

- AC-003: Angenommen „Dips“ letztes Mal 10 · 10 · 10 · 12 · 12 · Wenn ich Dips hinzufüge · Dann hat
  sie fünf offene Sätze 10, 10, 10, 12, 12
- AC-004: Angenommen „Hip Thrust“ noch nie gemacht · Wenn ich sie hinzufüge · Dann hat sie einen
  leeren offenen Satz

**REQ-004 — Zeitsätze mit ▶ (R-06).** In einer Übung „Zeit“ hakt eine getippte Zeit nicht ab, sie
ist die Vorgabe für ▶; ▶ steht an jedem offenen Satz mit Zeit. Wer den Countdown nach dem Vorlauf
stoppt, bekommt die gehaltene Zeit eingetragen und „Rückgängig“, das den Satz wie vorher herstellt.
Ersetzt 0148, REQ-013 für Zeitsätze. Offline: offline vollständig.

- AC-005: Angenommen Plank ohne Sätze · Wenn ich „+ Satz“ tippe und „1:00“ eintrage · Dann ist der
  Satz offen und hat ▶
- AC-006: Angenommen ▶ läuft seit 2 s nach dem Vorlauf · Wenn ich stoppe · Dann steht „Satz 1: 0:02
  eingetragen · Rückgängig“; „Rückgängig“ macht ihn wieder offen mit 1:00

**REQ-005 — Platz für die Tabelle am Handy (R-07, R-34).** Auf der Trainingsseite gibt es am Handy
keine Tab-Leiste (wie im KI-Agent, der Zurück-Pfeil führt zurück); der Platzhalter der Mitschrift
ist einzeilig, mit Tastatur wächst sie höchstens auf 3 Zeilen, ohne auf 5; das Ende der Seite
bleibt über der Mitschrift erreichbar. Ein Toast steht auf jeder Sport-Seite über der Timer-Leiste.
Offline: offline vollständig.

> Ersetzt durch 0157 (REQ-004: die Mitschrift unten entfällt, damit auch ihre Höhe.)

- AC-007: Angenommen das iPhone · Wenn ich ein Training öffne · Dann gibt es keine Tab-Leiste und
  „Nächstes Mal planen“ lässt sich über die Mitschrift scrollen
- AC-008: Angenommen ein laufender Zirkel-Timer auf „Heute“ am Handy · Wenn ein Toast kommt · Dann
  steht er über der Timer-Leiste

**REQ-006 — Übung führt zu ihrem Verlauf (R-28).** Der Name einer Übung aus dem Katalog ist ein
Link zu ihrer Seite (Bestwert, Letzte Male). Offline: offline lesend.

- AC-009: Angenommen „Bankdrücken“ im Training · Wenn ich den Namen tippe · Dann öffnet die Seite
  „Bankdrücken“ mit ihrem Verlauf

**REQ-007 — „Letztes Mal“ nur einmal (R-29.2).** Die Zeile unter der Tabelle nennt nur noch den
Tag: „Zuletzt am Do 10.12.“; die Werte stehen in der Spalte „Zuletzt“. Offline: offline vollständig.

- AC-010: Angenommen Bankdrücken letztes Mal am Do 10.12. · Wenn ich die Übung sehe · Dann steht
  darunter „Zuletzt am Do 10.12.“ ohne Werte

**REQ-008 — Unsichere Werte zählen nicht (R-08).** Ein gelber, nicht bestätigter Wert zählt nicht
in Bestwert (Stern, Fortschritt, Übungsseite) und wird nicht als Vorgabe übernommen; in der Spalte
„Zuletzt“ steht er mit „?“. Offline: offline vollständig.

- AC-011: Angenommen gestern Klimmzüge 8 × 25 kg gelb · Wenn ich heute 8 × 20 kg trage · Dann hat
  heute den Stern und „Zuletzt“ zeigt „8 × 25 ?“

**REQ-009 — Am Desktop mittig (Abweichung §4).** Trainingsseite und Vorlagenseite stehen am Desktop
gleich breit mittig, Kopf, Inhalt und Mitschrift in einer Spalte. Offline: offline vollständig.

- AC-012: Angenommen der Desktop mit 1440 px · Wenn ich ein Training öffne · Dann ist der Rand links
  und rechts der Spalte gleich

**REQ-010 — Im Studio ganz dunkel (R-15).** Am Desktop zeigt „Im Studio“ keine Seitenleiste; am
iPhone ist die Statusleiste dunkel. Offline: offline vollständig.

- AC-013: Angenommen der Desktop · Wenn ich ⛶ tippe · Dann gibt es keine Seitenleiste; „Schließen“
  bringt sie zurück

**REQ-011 — Rückgängig nach dem Löschen (R-38).** Wer über `/sport/training?id=` kommt und das
Training löscht, landet auf der Trainingsliste und sieht „… gelöscht · Rückgängig“. Offline: offline
vollständig.

- AC-014: Angenommen ich öffne `/sport/training?id=<id>` · Wenn ich das Training lösche · Dann steht
  der Toast mit „Rückgängig“

**REQ-012 — Screenreader (R-30).** Felder heißen „Bankdrücken Satz 1, Wiederholungen“ (gemeinsam
„Nadja, Bankdrücken Satz 1, Wiederholungen“), ✓ und ⋯ ebenso mit Übung; „Mitmachen“ heißt „Bei
Kniebeuge mitmachen“ bzw. „Nadja bei Kniebeuge mitmachen lassen“. Offline: —

> Ersetzt durch 0159 (REQ-001): Zellen statt Felder; der Screenreader liest „Bankdrücken Satz 1, gemacht, 8 × 80 kg“.

- AC-015: Angenommen Bankdrücken mit einem Satz · Wenn der Screenreader das erste Feld liest · Dann
  hört er „Bankdrücken Satz 1, Wiederholungen“

### Übung hinzufügen

**REQ-013 — Auswahl bleibt sichtbar (R-18).** Übungen, die schon im Training stehen, tragen „im
Training“. Beim Suchen stehen gewählte Übungen, die nicht zur Suche passen, oben unter „Ausgewählt“,
angehakt. Offline: offline vollständig.

- AC-016: Angenommen Bankdrücken im Training · Wenn ich das Blatt öffne · Dann steht bei
  Bankdrücken „im Training“
- AC-017: Angenommen ich habe Dips angehakt · Wenn ich „Klimm“ suche · Dann steht Dips angehakt
  unter „Ausgewählt“ und Klimmzüge unter den Treffern

### Mitschrift

**REQ-014 — Eine Eingabe wie im Agent (R-41, R-37).** Die Mitschrift ist eine runde Eingabe wie die
des KI-Agent: links ＋ „Bild anhängen“, der Text, 🎤 und rechts darin der runde Knopf „Eintragen“
(Name für den Screenreader, Tooltip am Desktop); gleich am Handy, am Desktop und im Studio. Ohne
Text ist der Knopf grau, auch im Dunkelmodus nicht grünlich. Der Platzhalter „Für Nadja: …“ passt
in eine Zeile. Offline: offline vollständig.

> Ersetzt durch 0157 (REQ-005: statt der Eingabe unten das Blatt „Mit KI ausfüllen“.)

- AC-018: Angenommen die Trainingsseite · Wenn ich die Mitschrift sehe · Dann ist sie eine Eingabe
  mit ＋, Text, 🎤 und dem Knopf „Eintragen“ darin, ohne Knopf daneben

**REQ-015 — Toast zum Prüfen (R-10, R-32).** Nach „Eintragen“ steht der Toast 10 s fest unten über
der Mitschrift; „1 Wert prüfen“ ist ein Knopf, der zum gelben Wert scrollt und ihn zum Ändern
öffnet. Die erste eingetragene Zeile kommt in Sicht über der Mitschrift. Offline: offline
vollständig.

> Ersetzt durch 0157 (REQ-005: der Toast kommt nach „Ausfüllen“, das Blatt schließt.)

- AC-019: Angenommen „bank 8x25g“ eingetragen · Wenn ich im Toast „1 Wert prüfen“ tippe · Dann steht
  das gelbe Feld mit dem Cursor in Sicht
- AC-020: Angenommen eine Übung weit unten · Wenn die Mitschrift dort einträgt · Dann scrollt die
  Seite, bis die Zeile über der Mitschrift steht

**REQ-016 — KI mit Zusammenhang und klarer Meldung (R-11).** Die App liest „Dips 10, 10, 8“ selbst
(drei Sätze). Braucht eine Zeile die KI, bekommt sie bei Übungs-Sportarten den ganzen Text, damit
„letzter Satz war schwer“ am letzten Satz der Übung davor landet. Scheitert die KI oder erkennt sie
nichts, steht über dem Feld „„Dips zehn“ nicht verstanden – schreib z. B. „Dips 3x10““; der Text
bleibt. Offline: wie 0149 (die eigene Erkennung trägt ein, der Rest wartet).

- AC-021: Angenommen „Dips 10, 10, 8“ · Wenn die App sie liest · Dann sind es drei Sätze 10, 10, 8
  ohne KI
- AC-022: Angenommen „Bankdrücken 1x8 60“ und „letzter Satz war schwer“ · Wenn die KI liest · Dann
  bekommt sie beide Zeilen
- AC-023: Angenommen die KI antwortet mit einem Fehler · Wenn ich „Eintragen“ tippe · Dann steht über
  dem Feld, welche Zeile nicht verstanden wurde, mit einem Beispiel

### Satz-Tabelle

**REQ-017 — Kein Haken, Plan statt Zuletzt (R-42, Enrico 11.12.).** Die Spalte ✓ entfällt.
Gemacht ist ein Satz, wenn man einen Wert einträgt (`ticksOnEntry`, Zeitsätze wie REQ-004), wenn
man auf seinen Plan bzw. „Zuletzt“ tippt („wie geplant“), mit Übungs-⋯ › „Alle wie geplant“, mit
▶ oder aus der Mitschrift. Die Spalte neben der Nummer zeigt je Satz seinen **Plan** (kräftig),
sonst grau „Zuletzt“; sie heißt „Plan“, sobald ein Satz der Übung einen hat. In einem Training bis
heute sind die Felder eines offenen Satzes leer, der Plan steht grau als Platzhalter; ein gemachter
Satz ist hinterlegt und zeigt sein Ergebnis, der Plan bleibt daneben stehen. Übungs-⋯ › „Plan
ändern“ macht die Felder der offenen Sätze zum Plan, bis „Fertig“; „+2,5 kg“ ändert den Plan. Wer
die Felder eines gemachten Satzes leert, macht ihn wieder offen mit seinem Plan. In einem Training
nach heute (Plan) und in Vorlagen sind die Felder der Plan, die Spalte zeigt „Zuletzt“, nichts
wird gemacht. Ersetzt 0148, REQ-005/REQ-013 (Spalte ✓, „Alle Sätze abhaken“). Offline: offline
vollständig.

> Ersetzt durch 0157 (REQ-001, REQ-003: kein Plan als Platzhalter in den Feldern (sie bleiben leer, der Plan steht in der Spalte) und kein „+2,5 kg“.)

> Ersetzt durch 0159 (REQ-001–REQ-005): keine Spalte „Plan“ und keine Felder; eine offene Zelle zeigt blass ihren Plan, ein Tipp macht sie wie geplant, andere Werte über die Maske (AC-024, AC-025, AC-029).

- AC-024: Angenommen heute Bankdrücken, Satz 3 offen mit Plan 8 × 82,5 · Wenn ich die Übung sehe ·
  Dann gibt es kein ✓, die Spalte heißt „Plan“ und zeigt „8 × 82,5“, die Felder sind leer mit „8“
  und „82,5“ als Platzhalter
- AC-025: Angenommen derselbe Satz · Wenn ich „7“ Wdh. eintrage · Dann ist er gemacht mit 7 × 82,5
  und „Plan“ zeigt weiter „8 × 82,5“
- AC-026: Angenommen Satz 4 offen mit Plan 8 × 87,5 · Wenn ich auf „8 × 87,5“ tippe · Dann ist er
  gemacht mit 8 × 87,5
- AC-027: Angenommen Klimmzüge ohne Plan, Satz 3 offen, letztes Mal 7 × 15 · Wenn ich auf „7 × 15“
  unter „Zuletzt“ tippe · Dann ist Satz 3 gemacht mit 7 × 15
- AC-028: Angenommen zwei offene Sätze mit Plan und einer ohne · Wenn ich „Alle wie geplant“ wähle ·
  Dann sind die zwei gemacht mit ihren Planwerten und der dritte bleibt offen
- AC-029: Angenommen „Plan ändern“ · Wenn ich bei Satz 4 „90“ kg eintrage und „Fertig“ tippe · Dann
  ist Satz 4 offen mit Plan 8 × 90
- AC-030: Angenommen Satz 2 gemacht 7 × 52,5 mit Plan 8 × 52,5 · Wenn ich beide Felder leere · Dann
  ist er offen mit Plan 8 × 52,5
- AC-031: Angenommen ein Training morgen · Wenn ich es öffne · Dann sind die Felder der Plan, die
  Spalte heißt „Zuletzt“, es gibt kein ✓ und Eintippen macht nichts gemacht
- AC-032: Angenommen Satz 3 offen mit Plan 8 × 82,5 · Wenn die Mitschrift „Bankdrücken 7x82,5“
  einträgt · Dann ist er gemacht mit 7 × 82,5 und sein Plan 8 × 82,5 bleibt
- AC-033: Angenommen ein gemachter Satz mit Plan · Wenn ich ihn per „Für mich kopieren“, als Vorlage
  oder „Nächstes Mal planen“ übernehme · Dann ist er offen mit den Werten als Plan, ohne alten Plan

## Entscheidungen

1. **Zeitsätze haken beim Eintippen nicht ab** (REQ-004): Die Zeit ist dort die Vorgabe für ▶;
   gemacht ist er mit ✓, mit dem Ende von ▶ oder aus der Mitschrift. Sonst gäbe es nach dem Tippen
   nie ein ▶ (R-06). Ersetzt 0148, REQ-013 nur für die Erfassungsart „Zeit“.
2. **Frühes Stoppen trägt ein, mit Rückgängig** (statt Rückfrage): ein Tipp weniger im Normalfall,
   und der Fehlstart ist mit einem Tipp weg (R-06). Ersetzt 0148, Entscheidung 8 nicht, ergänzt sie.
3. **Tab-Leiste am Handy weg auf der Trainingsseite** (REQ-005): wie der KI-Agent ist sie eine Seite
   mit Eingabe unten; die Leiste nahm der Tabelle ein Viertel des Platzes. Am Desktop bleibt die
   Seitenleiste, außer im Studio (REQ-010).
4. **KI bekommt den ganzen Text** (REQ-016), wenn eine Zeile sie braucht, und ersetzt dann die
   eigene Lesung dieses Teils; offline oder bei einem Fehler bleibt die eigene Lesung. Grund: ohne
   die Zeile davor kann sie „letzter Satz“ keiner Übung zuordnen (lokal geprüft: die Bemerkung
   landete als „die Übung ist nicht angegeben“ in der Trainings-Notiz). Nur Übungs-Sportarten;
   Strecke und Routen bleiben wie 0149.
5. **Unsichere Werte** werden bei Vorgaben (Übung hinzufügen, „+ Satz“ aus „Letztes Mal“) leer
   gelassen statt still übernommen.
6. **Toast mit zweitem Knopf und fester Stelle**: `toast.show` bekommt `secondary` (Text und
   Aktion) und `place: 'bottom'`; nur die Mitschrift nutzt beides.
7. **Mitschrift wiederverwendet die Agent-Eingabe** (`DictationField` mit `round`, `composer`,
   `left`, `trailing`), die schon geteilt ist; nichts wird aus dem Agent herausgelöst, sein Aussehen
   bleibt. Gesperrt ist „Eintragen“ der ruhige graue Kreis (`soft`) statt des blassen Akzents
   (R-37); der Tooltip am Desktop kommt aus `useTooltip`, das `packages/ui` dafür exportiert.
8. **„1 Wert prüfen“ steht nur als Knopf im Toast**, nicht zusätzlich im Text („10 Sätze
   eingetragen · 1 Wert prüfen · Rückgängig“).
9. **Eine neue Übung ohne letztes Mal kommt mit einem leeren Satz** (AC-004, wie im Review
   vorgeschlagen); die e2e-Rundgänge 0140, 0142, 0143, 0144 (Matte), 0148, 0150, 0152 tippen
   deshalb ein „+ Satz“ weniger bzw. leeren die Tabelle zuerst.
10. **Dunkle Browserleisten über `body` und nur solange die Seite vorne ist** (REQ-010): Safari 26
    färbt Status- und Adressleiste nach dem Seitenhintergrund, und `expo-system-ui` malt ihn auf
    `body`; `theme-color` allein reichte nicht. Die Sport-Tabs lassen das Studio nach „Schließen“
    gemountet, deshalb gilt das Dunkel per `useFocusEffect` nur, solange es vorne ist. Betrifft auch
    den Timer, der denselben Hook nutzt.
11. **Der Plan eines gemachten Satzes als eigene Werte `planReps`, `planWeightKg`, `planDurationS`,
    `planDistanceM`, `planAttempts`** (REQ-017) statt eines Objekts `plan`: Der Server nimmt an
    einem Satz nur Werte ohne Objekt an (`workout_exercises_valid`, unbekannte Schlüssel nur
    skalar), so braucht es keine Migration – wie `unsure` in 0149. Gelesen wird tolerant: ein
    unlesbarer Planwert fällt weg, der Satz bleibt. Regel: Die Werte eines offenen Satzes sind
    sein Plan; wird er gemacht, wandern die Werte, die er offen hatte, in `plan…` (nur wenn er
    welche hatte); leert man ihn, kommen sie zurück und `plan…` und `doneAt` gehen. Kopien
    (gemeinsam, Vorlage, „Nächstes Mal planen“) nehmen nur die Werte (`setValuesOf`). Der
    Cache-Stand bleibt: alte Zeilen bleiben gültig, die neuen Felder sind optional.
12. **Zeitsätze bleiben bei REQ-004**: Eine getippte Zeit ist dort der Plan für ▶, ihre Felder
    zeigen ihn wie im Plan; gemacht wird ein Zeitsatz mit ▶, mit dem Tipp auf den Plan oder aus
    der Mitschrift. Sonst wäre Plank ohne Plan nach dem Eintippen sofort gemacht und ohne ▶ (R-06).
13. **Der Tipp auf Plan/„Zuletzt“ gilt nur für offene Sätze**: Ein gemachter Satz zeigt seinen Plan
    zum Vergleich, ein Tipp darauf überschreibt nichts versehentlich. „Zuletzt“ übernimmt nur
    sichere Werte (Entscheidung 5).

## Daten

Keine Schema-Änderung. Neue Sätze und Übungen gehen wie bisher als ganzes Dokument durch die
Warteschlange (`save_workout`). `ai-workout-capture`: dieselbe Anfrage, nur mehr Zeilen; die Zeilen
bleiben Daten, nicht Anweisungen.

## Risiken

| Risiko                                                            | Gegenmaßnahme                                                                       | Test                         |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------- |
| Mehr Text an die KI: Anweisungen in der Mitschrift                | Zeilen bleiben „nur Daten“ im Prompt, Antwort-Schema fest, Limit wie bisher         | Vitest Vertrag, Handler-Test |
| KI liest eine sonst lokal sichere Zeile falsch                    | Plausibilität markiert gelb wie bisher; Rückgängig; nur wenn eine Zeile sie braucht | Vitest AC-022                |
| Fremder Haushalt                                                  | unverändert: `requireMember`, `save_workout` mit Mitgliedschaft, RLS                | bestehende pgTAP             |
| Rückgängig nach Zeitsatz-Stopp überschreibt eine spätere Änderung | stellt nur diesen Satz her (`restoreSetState`), nicht das ganze Training            | Vitest AC-006                |
| Abgemeldet / offline                                              | KI nur online wie bisher; alles andere über die Warteschlange                       | bestehende Tests             |

## Umsetzung

- [x] 1. Core: Übung mit Sätzen vom letzten Mal, Zeitsatz ohne Haken, unsichere Werte ohne Bestwert
      und ohne Vorgabe, „Zuletzt am“, „Dips 10, 10, 8“, Picker „im Training“/„Ausgewählt“, ganzer
      Text an die KI (AC-003–AC-006, AC-010, AC-011, AC-016, AC-017, AC-021, AC-022)
- [x] 2. UI-Paket: Toast mit zweitem Knopf und fester Stelle (AC-019)
- [x] 3. Trainingsseite: Blätter (Tastatur, Schlüssel), Link zur Übung, Screenreader, mittig, ohne
      Tab-Leiste, Studio ohne Seitenleiste und dunkel, Umleitung (AC-001, AC-002, AC-007, AC-009,
      AC-012–AC-015)
- [x] 4. Mitschrift: Eingabe wie im Agent, Toast, Scrollen, Fehlermeldung (AC-018–AC-020, AC-023)
- [x] 5. Timer-Leiste hält den Toast frei (AC-008)
- [x] 6. Satz-Tabelle ohne Haken, Plan statt Zuletzt, „Alle wie geplant“, „Plan ändern“ (AC-024–AC-033)
- [x] 7. e2e `rundgang-sport-0154.spec.ts`, betroffene Rundgänge angepasst (nicht ausgeführt, s. u.)
- [x] 8. Selbsttest Handy (Simulator) und Desktop, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot → grün (Vitest):** `packages/core/src/sport/review-0154.test.ts` erst 16 von 16 rot
  (REQ-003–REQ-016), der Platzhalter-Test 1 rot, R-42 (REQ-017) 11 von 32 rot; danach grün. Sport
  in core: 19 Dateien, 512 Tests grün; angepasst, weil sich das Verhalten bewusst ändert:
  `trainingsbuch.test.ts` (AC-020 „Alle wie geplant“, AC-032 gleicher Wert = gemacht),
  `interval-timer.test.ts` (▶ behält den Plan), `capture.test.ts` (Platzhalter). UI-Paket: Toast
  mit zweitem Knopf und fester Stelle erst rot, dann grün (`overlay.test.tsx`).
- **KI lokal (R-11):** `ai-workout-capture` lokal mit `ALLOWED_ORIGINS` für den Testport (nicht
  eingecheckt); `pnpm foundry:evals:mitschrift --runs 1`: 11/11. Ein KI-Fehler (500) zeigt
  „„…“ nicht verstanden – schreib z. B. …“, der Text bleibt.
- **Selbsttest iPhone Air (Simulator, Safari, echte Tastatur), hell und dunkel:** Satz-⋯ › Notiz
  öffnet mit Tastatur und Cursor (R-03); Mitschrift als Agent-Eingabe, ohne Tastatur bis 5 Zeilen,
  mit höchstens 3; „Dips 10, 10, 8“ → 3 Sätze, Seite scrollt hin, Toast über dem Feld; „1 Wert
  prüfen“ öffnet das gelbe Feld; Studio: Status- und Safari-Leiste dunkel, nach „Schließen“ wieder
  hell (R-15); Satz-Tabelle: Platzhalter grau, „7“ eingetippt → Satz grün hinterlegt mit Plan
  „8 × 60“, Tipp auf „8 × 60“ → gemacht.
- **Selbsttest Desktop (Playwright-Skript, einzelne Seiten), hell und dunkel:** Seite mittig,
  Studio ohne Seitenleiste, Picker „im Training“/„Ausgewählt“, Plank ▶ mit Rückgängig, Satz-Tabelle
  (Kopf „Plan“, leere Felder mit Plan als Platzhalter, „Plan ändern“ … „Fertig“, Tipp auf Plan,
  Leeren macht offen).
- **e2e:** nach Enricos Regel vom 11.12. nicht mehr ausgeführt (nur beim Release). Davor liefen
  0154, 0149, 0148, 0140, 0143, 0150, 0152 (Test 1), matte-0144, vorlagen-0142, timer-0131 grün;
  0132 „Plan morgen“ scheiterte nur an Testdaten eines anderen Agenten in der geteilten DB
  („Öffnen“ statt „Planen“). Für R-42 angepasst, aber nicht ausgeführt: 0132, 0136, 0138, 0140,
  0142, 0143, 0144 (Matte), 0148, 0149, 0150, 0151, 0154.
- `pnpm format:check && pnpm check` grün, `pnpm build:web` Exit 0.
