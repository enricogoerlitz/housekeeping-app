---
status: umgesetzt
datum: 2026-12-11
---

# 0157 — Sport: Feinschliff nach dem Vorschau-Test (Steigern, Felder, KI, Wechsel)

**Quelle:** Enricos Test der Vorschau von Sport 2.0 (0148–0156) am 12.12.2026, Entscheidungen A–D
(im Auftrag dieser Spec, nicht noch einmal zu fragen). **Kritischer Pfad:** ja: Edge Function mit KI
(`ai-workout-capture`, nur neuer Einstieg), Offline-Warteschlange der Trainings (Eintragen schreibt
weiter über `save_workout`); Migration (Spalten aus `exercises`, Entscheidung 1).

## Ziel

Enrico trägt Krafttraining von Hand in die Tabelle ein. Was ihn dabei störte, ist weg: kein
„+2,5 kg“, keine grauen Zahlen in leeren Feldern, die wie schon eingetragen aussehen, keine
Mitschrift, die immer unten steht. Die KI braucht er nur zum Übernehmen, etwa eines Laufs aus
Screenshots von Apple Fitness: dafür gibt es den Knopf „Mit KI ausfüllen“. Der Wechsel zur anderen
App steht nur noch in den Einstellungen. Gelöst, wenn er das auf Handy und Desktop so vorfindet.

## Nicht-Ziele

- Die Erkennung selbst ändern: eigene Lesung, `ai-workout-capture`, `mergeAiReading`, gelbe Werte,
  „Rückgängig“ und „Nadja: …“ bleiben, wie sie sind; nur Einstieg und Oberfläche ändern sich.
- Kalender, Start- und Planen-Blatt (`training-start.tsx`, `plan-choice.tsx`, `sport-calendar.tsx`
  außer dem Kopf): das baut Spec 0158 parallel.
- Links zur anderen App, die zum Inhalt gehören (Training im Eintrag-Blatt von Zuhause, Aktivität in
  Sport), bleiben.
- Plan, „Alle wie geplant“, „Plan ändern“ und der Tipp auf Plan/„Zuletzt“ bleiben unverändert.

## Anforderungen

### Satz-Tabelle

**REQ-001 — Kein Steigern-Knopf (A).** Der Knopf „+2,5 kg“ / „+1 Wdh.“ / „+5 s“ im Kopf einer
Übung entfällt, im eigenen Training wie in der Karte eines gemeinsamen Trainings. Das Übungs-⋯
bleibt, wie es ist. Offline: offline vollständig.

- AC-001: Angenommen heute Bankdrücken mit zwei offenen Sätzen 50 und 55 kg · Wenn ich die Übung
  sehe · Dann gibt es keinen Knopf „+2,5 kg“, nur ⋯
- AC-002: Angenommen ein gemeinsames Training mit Nadja, Filter „Alle“ · Wenn ich die Karte
  „Kniebeuge“ sehe · Dann hat keine der beiden Tabellen „+2,5 kg“

**REQ-002 — „Steigern um“ im Katalog (folgt aus A).** Ohne den Knopf wirkt „Steigern um“ und
„Fortschreibung“ in „Übung bearbeiten“ nirgends mehr (Spec 0140, REQ-007 treibt nur noch ihn).
Beides entfällt (Entscheidung 1). Offline: nur online (Katalog).

- AC-003: Angenommen der Katalog · Wenn ich „Bankdrücken“ im Katalog bearbeite · Dann gibt es
  weder „Fortschreibung“ noch „Steigern um“, Name, Erfassungsart und Gerät bleiben

**REQ-003 — Leere Felder ohne graue Werte (B).** Ein offener Satz zeigt leere Eingabefelder, ohne
grauen Plan und ohne graues „Zuletzt“ darin. Der Plan steht nur in der Spalte daneben („Plan“
kräftig, sonst grau „Zuletzt“); ein Tipp darauf macht den Satz gemacht, ein gemachter Satz ist
grün hinterlegt. Gilt auch für Trainings nach heute und Vorlagen: ihre Felder zeigen den Plan als
echte Werte, ein leeres Feld bleibt leer. Zeitsätze: Entscheidung 5. Offline: offline vollständig.

> Ersetzt durch 0159 (REQ-001, REQ-003): keine Tabellenfelder mehr; die Maske „Satz N“ ist für offene Sätze leer, der Plan steht darüber zum Übernehmen (AC-004–AC-009).

- AC-004: Angenommen heute Bankdrücken, Satz 3 offen mit Plan 8 × 82,5 · Wenn ich die Übung sehe ·
  Dann sind beide Felder leer ohne Platzhalter und die Spalte „Plan“ zeigt „8 × 82,5“
- AC-005: Angenommen derselbe Satz · Wenn ich auf „8 × 82,5“ tippe · Dann ist er gemacht, grün
  hinterlegt, und die Felder zeigen „8“ und „82,5“
- AC-006: Angenommen heute Klimmzüge ohne Plan, Satz 3 offen, letztes Mal 7 × 15 · Wenn ich die
  Übung sehe · Dann sind die Felder leer und die Spalte „Zuletzt“ zeigt grau „7 × 15“
- AC-007: Angenommen Satz 2 gemacht 7 × 52,5 mit Plan 8 × 52,5 · Wenn ich beide Felder leere · Dann
  ist er offen, die Felder sind leer und die Spalte zeigt „8 × 52,5“
- AC-008: Angenommen ein Training morgen, Satz 2 ohne Gewicht, letztes Mal 8 × 60 · Wenn ich es
  öffne · Dann zeigt das Gewichtsfeld von Satz 2 nichts, „Zuletzt“ zeigt „8 × 60“
- AC-009: Angenommen Plank, Satz 1 offen mit „1:00“, letztes Mal 0:45 · Wenn ich die Übung sehe ·
  Dann steht „1:00“ als Wert im Feld (nicht grau), ▶ daneben, der Satz ist nicht grün; ein leerer
  Plank-Satz zeigt kein graues „0:45“ im Feld

### Mit KI ausfüllen

**REQ-004 — Knopf statt Mitschrift-Leiste (C).** Die Trainingsseite hat unten keine Mitschrift mehr
und „Im Studio“ auch nicht. Stattdessen steht im Kopf der Trainingsseite ✨ „Mit KI ausfüllen“
(Handy: Symbol mit Namen für den Screenreader, ab Tablet mit Text), ruhig wie „Mit KI ändern“ eines
Rezepts. Die Timer-Leiste eines laufenden Zirkels bleibt unten. Kein Knopf für ein Training ohne
Person, ein Training einer Ehemaligen und „Im Studio“. Offline: nur online — der Knopf ist grau mit
„Offline – zum Bearbeiten brauchst du Netz“, weil die KI Netz braucht.

- AC-010: Angenommen ein Training von heute am iPhone · Wenn ich es öffne · Dann steht unten keine
  Eingabe und im Kopf ✨ „Mit KI ausfüllen“ neben ⛶ und ⋯
- AC-011: Angenommen offline · Wenn ich ✨ tippe · Dann öffnet nichts und der Hinweis „Offline – zum
  Bearbeiten brauchst du Netz“ steht am Knopf
- AC-012: Angenommen „Im Studio“ · Wenn ich die Seite sehe · Dann gibt es weder Mitschrift noch ✨
- AC-013: Angenommen ein laufender Zirkel-Timer · Wenn ich die Trainingsseite öffne · Dann steht die
  Timer-Leiste unten, ein Toast darüber

**REQ-005 — Das Blatt „Mit KI ausfüllen“.** ✨ öffnet ein Blatt wie „Mit KI ausfüllen“ eines Rezepts:
mehrzeiliges Feld mit 🎤 (wo Diktat geht), darunter die angehängten Bilder mit ✕, ＋ „Bild
anhängen“, am Desktop auch Einfügen (⌘V) und Hineinziehen; „Ausfüllen“ (✨) und „Abbrechen“. Ohne
Text und Bild ist „Ausfüllen“ grau. „Ausfüllen“ liest wie bisher (erst die App, dann die KI für den
Rest und die Bilder), schreibt ins Training, schließt das Blatt und zeigt den Toast „3 Sätze
eingetragen · Rückgängig“ (10 s, bei gelben Werten „1 Wert prüfen“); die Seite scrollt zur ersten
Zeile. Im gemeinsamen Training wie bisher: „Nadja: …“ geht an Nadja, mit Filter „Nadja“ schreibt es
in ihr Training („Für Nadja: …“ im Feld). Offline: nur online (REQ-004).

- AC-014: Angenommen ein Lauf von heute ohne Strecke und ein Screenshot von Apple Fitness · Wenn ich
  ihn anhänge und „Ausfüllen“ tippe · Dann ist das Blatt zu, die Strecke steht im Training und der
  Toast bietet „Rückgängig“
- AC-015: Angenommen „Dips 10, 10, 8“ · Wenn ich „Ausfüllen“ tippe · Dann hat Dips drei gemachte Sätze
  10, 10, 8 und „Rückgängig“ nimmt sie zurück
- AC-016: Angenommen die KI antwortet mit einem Fehler · Wenn ich „Ausfüllen“ tippe · Dann bleibt das
  Blatt offen, über dem Feld steht „„…“ nicht verstanden – schreib z. B. …“, Text und Bilder bleiben
- AC-017: Angenommen „bank 3x8 75“ und „letzter Satz war schwer“, die KI versteht nur die erste Zeile
  nicht · Wenn sie liest · Dann ist eingetragen, was gelesen ist, und das Blatt zeigt den Rest
- AC-018: Angenommen ein leeres Feld ohne Bild · Wenn ich das Blatt sehe · Dann ist „Ausfüllen“ grau
- AC-019: Angenommen Filter „Alle“ im Training mit Nadja · Wenn ich „Nadja: Kniebeuge 3x8 60“
  ausfülle · Dann stehen die Sätze in Nadjas Training und der Toast sagt „Nadja: 3 Sätze eingetragen“
- AC-020: Angenommen das Blatt liest gerade · Wenn ich die Verbindung verliere · Dann bleibt der Text
  im Blatt und die Meldung sagt, dass es nicht geklappt hat; nichts wird halb eingetragen

**REQ-006 — Was im Blatt steht, bleibt (Entscheidung 2).** Text und angehängte Bilder
bleiben bis „Ausfüllen“ am Training wie bisher der Entwurf der Mitschrift; wer das Blatt schließt
oder die Seite verlässt, findet sie beim nächsten Öffnen wieder. Offline: offline lesend (der
Entwurf ist da, „Ausfüllen“ braucht Netz).

- AC-021: Angenommen ich habe „Lauf 5 km“ getippt und ein Bild angehängt · Wenn ich das Blatt
  schließe und wieder öffne · Dann stehen Text und Bild noch da

### Wechsel zur anderen App

**REQ-007 — Wechsel nur in den Einstellungen (D).** Kopf und Seitenleiste zeigen in Sport und
Zuhause keinen Wechsel zur anderen App mehr (Symbol neben dem Namen der Seitenleiste, Symbol im
Handy-Kopf von Heute, Trainings, Kalender, Fortschritt, „Zu Sport“ im Handy-Kopf von „Verwalten“).
Er steht nur in den Einstellungen, direkt über „Version …“: „Zu Sport“ in Zuhause, „Zu Zuhause“ in
Sport. Links im Inhalt bleiben. Offline: offline vollständig (der Link öffnet eine Adresse).

- AC-022: Angenommen Sport am iPhone · Wenn ich Heute, Trainings, Kalender oder Fortschritt öffne ·
  Dann stehen rechts im Kopf nur die Glocke (falls fällig) und mein Bild
- AC-023: Angenommen der Desktop · Wenn ich Sport oder Zuhause öffne · Dann steht im Kopf der Seitenleiste nur
  der Haushalt, ohne Knopf „Sport“ bzw. „Zuhause“ daneben
- AC-024: Angenommen Zuhause am iPhone · Wenn ich „Verwalten“ öffne · Dann steht im Kopf kein „Zu
  Sport“
- AC-025: Angenommen Sport · Wenn ich die Einstellungen öffne · Dann steht unten „Zu Zuhause“ direkt
  über „Version …“; in Zuhause „Zu Sport“
- AC-026: Angenommen ein Training im Eintrag-Blatt des Zuhause-Kalenders · Wenn ich es öffne · Dann
  öffnet es weiter Sport

## Entscheidungen

1. **„Steigern um“ / „Fortschreibung“ im Katalog** (REQ-002). Ohne „+2,5 kg“ wirken
   sie nirgends. A: aus „Übung bearbeiten“, `packages/core` und per Migration aus `exercises`
   (`progression_step`, `progression_rule`) entfernen — Pro: keine toten Felder und Spalten, Sport ist
   nicht produktiv / Contra: Migration mit Vertrags-Kopf, Cache-Stand steigt. B: nur Oberfläche und
   Code entfernen, Spalten bleiben — Pro: keine Migration / Contra: tote Spalten. C: alles lassen —
   Contra: ein Feld ohne Wirkung. **Gewählt: A** („keine Altlasten“; Enrico hat den Plan am 12.12.
   mit den Empfehlungen freigegeben).
2. **Entwurf aufbewahren** (REQ-006). A: `workouts.capture` und die lokal
   angehängten Bilder bleiben, das Blatt öffnet mit ihnen — Pro: nichts geht beim Schließen oder bei
   einem Fehler verloren, der ungelesene Rest bleibt wie bisher; keine Migration an `save_workout`,
   das Spec 0158 vielleicht gleichzeitig ändert / Contra: ein unsichtbarer Entwurf, der beim
   nächsten Öffnen wieder da ist. B: Text nur im Blatt, Schließen fragt „Verwerfen?“ wie beim
   Rezept; die Spalte `capture` und der Entwurfs-Code entfallen per Migration — Pro: wie das Rezept,
   weniger Code / Contra: Migration an `save_workout` mit Kollisionsgefahr zu 0158, ein Fehlstart
   kostet die Eingabe. **Gewählt: A** (Freigabe 12.12.).
3. **✨ im Kopf, nicht unter den Übungen** (selbst entschieden): gleiches Muster wie „Mit KI ändern“
   eines Rezepts (Symbol am Handy, Text ab Tablet), unabhängig von der Sportart (ein Lauf hat keinen
   Abschnitt „Übungen“) und nicht klebend. Der Kopf hat Platz (⛶, ⋯).
4. **Nicht „Im Studio“** (selbst entschieden): Das Studio ist fürs Eintippen an der Hantelbank; das
   Übernehmen aus Screenshots passiert auf der Trainingsseite.
5. **Zeitsätze bleiben bei 0154, Entscheidung 12** (selbst entschieden): Die Zeit eines Zeitsatzes ist
   ein echter Wert, die Vorgabe für ▶, schwarz statt grau; der Satz ist erst mit ▶, dem Tipp auf den
   Plan oder „Ausfüllen“ gemacht (nicht grün). Grau „Zuletzt“ im leeren Feld entfällt auch dort.
   Grund: sonst ginge Plank ohne Plan nicht mehr mit „1:00“ tippen und ▶ (0154, AC-005).
6. **Ganz ohne Netz kein Eintragen mehr** (selbst entschieden, folgt aus C): Bisher trug die eigene
   Erkennung offline ein und der Rest wartete. Der Knopf ist offline grau; der Wartetext
   (`captureWaitingText`) und die Warte-Logik entfallen. Ersetzt 0149, REQ-002 (Offline-Teil).
7. **Wiederverwendung**: Blatt, `DictationField`, `usePromptDictation`, `LoadingLines`,
   `pickImageFiles`, `useImageDropAndPaste` wie im Rezept-Blatt; `AiFillFields` selbst ist
   rezeptbezogen (Links, Web-Foto) und wird nicht herausgelöst. Die Lese-Logik zieht aus
   `capture-bar.tsx` unverändert in das Blatt; `useCaptureDock`, die Leiste unten und ihr
   Toast-Platz (`place: 'bottom'`) entfallen, der Toast steht an seiner üblichen Stelle.
8. **Grau nirgends im Feld** (selbst entschieden): auch in Trainings nach heute und Vorlagen, damit
   ein leeres Feld überall gleich aussieht; „Zuletzt“ steht dort in der Spalte.
9. **„Zu Sport“ auch aus dem Kopf von „Verwalten“** (selbst entschieden, Enrico: „nur in den
   Einstellungen“). `ExperienceSwitch` entfällt; Beschriftung „Zu Sport“ / „Zu Zuhause“ bleibt, der
   Knopf steht schon direkt über der Versionszeile, am Desktop unter der Abschnittsliste.
10. Ersetzt: 0148 REQ-006 (Satz zu „+2,5 kg“), AC-019 und Entscheidung 5; 0151 REQ-002 („+2,5 kg“ in
    der Karte); 0154 REQ-017 (Plan als Platzhalter, „+2,5 kg ändert den Plan“, AC-024 im Teil
    „Platzhalter“), REQ-005 (Höhe der Mitschrift), REQ-014, REQ-015 („über der Mitschrift“); 0149
    REQ-001 (unten angeheftet) und REQ-002 offline; 0152 REQ-007 und 0156 REQ-006 (Wechsel im Kopf);
    0140 REQ-007.

## Daten

Migration entfernt `exercises.progression_step` und `progression_rule`
(Vertrags-Kopf, `min_app_version()` bleibt '2026.12.1'), Typen und Abbildung in `packages/api`,
Cache-Stand steigt. `workouts.capture` bleibt (Entscheidung 2). Eintragen geht wie bisher als ganzes Training durch
die Warteschlange (`save_workout`); `ai-workout-capture` bekommt dieselbe Anfrage.

## Risiken

| Risiko                                                     | Gegenmaßnahme                                                           | Test                                 |
| ---------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------ |
| Blatt umgeht die bisherigen Prüfungen beim Lesen           | dieselbe Lese-Logik und Edge Function, nur verschoben; Zeilen nur Daten | bestehende Vitest- und Handler-Tests |
| Offline: Knopf tut so, als ginge es                        | Knopf grau mit Hinweis; „Ausfüllen“ prüft `online.disabled` noch einmal | Vitest Zustand des Blatts (AC-011)   |
| Fehler beim Lesen trägt halb ein oder verliert die Eingabe | Eigene Lesung trägt ein, Rest und Bilder bleiben im Blatt; Rückgängig   | Vitest AC-016, AC-017, AC-020        |
| Fremder Haushalt, abgemeldet                               | unverändert: `requireMember`, `save_workout` mit Mitgliedschaft, RLS    | bestehende pgTAP                     |
| Migration bricht ältere App-Stände                         | Sport nicht produktiv; Vertrags-Kopf, Cache-Stand steigt                | `scripts/ci/migrations.mjs`, pgTAP   |

## Umsetzung

- [x] 1. Core: Anzeige einer Zelle (Wert, kein Platzhalter; Zeitsatz) als reine Funktion, rot zuerst
      (AC-004–AC-009); `raiseLabel`, `raiseOpenSets` und ihre Tests weg (AC-001, AC-002)
- [x] 2. Core: Zustand des Blatts (bereit, offline, liest, Fehler), rot zuerst (AC-011, AC-016–AC-018,
      AC-020); `captureWaitingText` und Warte-Logik weg
- [x] 3. Katalog ohne „Steigern um“/„Fortschreibung“, Migration mit dem Skill `db-change` (AC-003)
- [x] 4. Satz-Tabelle und Übungskopf ohne Platzhalter und „+2,5 kg“ (AC-001–AC-009)
- [x] 5. ✨ im Kopf, Blatt „Mit KI ausfüllen“, Leiste unten und im Studio weg, Timer-Leiste bleibt
      (AC-010–AC-021)
- [x] 6. Wechsel aus Kopf und Seitenleiste, Einstellungen prüfen (AC-022–AC-026)
- [x] 7. „Ersetzt durch 0157“ in 0140, 0148, 0149, 0151, 0152, 0154, 0156; Glossar
      („Mitschrift“, „Eintragen“, „Steigern um“, „Sport“)
- [x] 8. e2e anpassen, nicht ausführen: 0110, 0132, 0148, 0149, 0151, 0152, 0154, 0155, 0156,
      routen-0144, vorlagen-0142, 0140, 0150
- [x] 9. Selbsttest Sport am Desktop (Playwright-Skript) und im Simulator, hell und dunkel; Zuhause
      Kopf und Seitenleiste am Desktop
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün
      und `pnpm exec supabase test db` grün

## Nachweis

- **Rot → grün (Vitest):** `packages/core/src/sport/feinschliff-0157.test.ts` erst 7 von 7 rot
  (`setFieldShown` fehlte, AC-004–AC-009), dann 4 von 4 rot (`captureCanFill`,
  `captureNotUnderstood`, AC-011, AC-014–AC-018), danach 11 von 11 grün. Entfernt, weil das
  Verhalten bewusst wegfällt: AC-019 aus `trainingsbuch.test.ts` („+2,5 kg“), die Tests zu
  Standard-Schritt und „Steigern um“ in `plan.test.ts`, der Wartetext in `capture.test.ts`, die
  Schritt-Tests in `commands-plan-training.backend.test.ts`; `backend.test.ts` erwartet
  `CACHE_VERSION` 44. Sport in core: 24 Dateien, 533 Tests grün; api: 1465 grün.
- **pgTAP:** `workouts_plan.test.sql` mit `hasnt_column` erst 2 von 27 rot, nach
  `supabase migration up` grün (inkl. `apply_changes` ohne die Spalten und fremder Haushalt).
- **Selbsttest Desktop (Playwright-Skript, einzelne Seiten), hell und dunkel:** Kopf mit „Mit KI
  ausfüllen“, keine Mitschrift unten, kein „+2,5 kg“, offene Sätze mit leeren Feldern und Plan in
  der Spalte, Plank zeigt „1:00“ mit ▶; Blatt „Dips 10, 10, 8“ → Blatt zu, drei Sätze, Toast
  „3 Sätze eingetragen · Rückgängig“; Einstellungen „Zu Zuhause“ über „Version dev“; Zuhause:
  Seitenleiste nur mit dem Haushalt, „Zu Sport“ in den Einstellungen.
- **Selbsttest iPhone Air (Simulator, Safari), hell und dunkel:** ✨ neben ⛶ und ⋯, Blatt mit
  „Abbrechen“/„Ausfüllen“, Feld, 🎤, „Bild anhängen“; Heute nur mit Bild im Kopf.
- **e2e:** nicht ausgeführt (Regel vom 11.12.); angepasst: 0110, 0132, 0140, 0148, 0149, 0150,
  0151, 0152, 0154, 0155, 0156, routen-0144, vorlagen-0142.
- `pnpm format:check && pnpm check` grün, `pnpm build:web` Exit 0.
- `/security-check` (Migration, Blatt, Wechsel): keine Befunde; `apply_changes` ist bis auf die zwei Schlüssel unverändert.
