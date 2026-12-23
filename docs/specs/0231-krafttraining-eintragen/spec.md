---
status: umgesetzt
datum: 2026-12-23
---

# 0231 — Sport: Krafttraining schneller eintragen

**Quelle:** Sport-Test „Kraft“ vom 23.12.2026 (Befunde F1, F2, L2, L3), Enrico lässt die Details
offen. **Kritischer Pfad:** nein. Kein Schema, keine neue Schreibart: Trainings gehen weiter über
`save_workout` mit Offline-Warteschlange, Vorlagen online. Die KI bekommt einen Satz mehr Anweisung.

## Ziel

Wer im Studio „latz 3x10 57,5“ schreibt, findet die Sätze beim geplanten Latzug, nicht bei einer
anderen Übung. Wer mehr Gewicht nimmt als geplant, trägt die nächsten Sätze mit einem Tipp ein.
Was man sich beim letzten Mal notiert hat (Sitzhöhe, Griff, „nächstes Mal 60“), steht beim nächsten
Mal da. Und eine Vorlage lässt sich auf neue Gewichte bringen, ohne dass zwei gleich heißen.

## Nicht-Ziele

- Kein Knopf „+2,5 kg“ und keine Steigerung von selbst (Spec 0157, Entscheidung A): Offene Sätze
  behalten ihren Plan, bis jemand tippt.
- Die Meldung, wenn die KI ausfällt (Spec 0230), und das Beginnen ohne Netz (Spec 0229).
- „Umbenennen“ einer Vorlage und „Vorlage anlegen“ prüfen den Namen weiter nicht.

## Anforderungen

### Mitschrift

**REQ-001 — Die Zeile geht zur Übung dieses Trainings (F1).** Eine Kurzform sucht zuerst unter den
Übungen des Trainings, dann unter denen, die die Person zuletzt gemacht hat, dann im Katalog. Passen
im Training mehrere gleich gut, fragt das Blatt. „Nadja: …“ sucht in Nadjas Training. Offline: nur
online, wie bisher (Spec 0157, Entscheidung 6).

- AC-001: Angenommen im Training steht „Latzug breit“ · Wenn ich „latz 3x10 57,5“ ausfülle · Dann
  füllen die Werte die offenen Sätze von „Latzug breit“; ebenso rudern, beinbeuger, trizeps, waden,
  bank, schulter, presse und curls mit der Übung, die im Training steht
- AC-002: Angenommen im Training steht nur „Schrägbankdrücken“ · Wenn ich „Bankdrücken 3x8 60“
  schreibe · Dann kommt „Bankdrücken“ dazu: ein ausgeschriebener Name gilt, wie er dasteht
- AC-003: Angenommen „Bankdrücken“ und „Kurzhantel-Bankdrücken“ stehen im Training · Wenn ich „bank
  3x8 60“ schreibe · Dann ist es „Bankdrücken“; „latz b“ ist „Latzug breit“
- AC-004: Angenommen „Latzug breit“ und „Latzug eng“ stehen im Training · Wenn ich „latz 3x10 57,5“
  ausfülle · Dann ist nichts eingetragen, der Text bleibt, und darunter steht „„latz“ kann „Latzug
  breit“ oder „Latzug eng“ sein – schreib dazu, welche Übung du meinst“
- AC-005: Angenommen keine Ruderübung steht im Training und zuletzt habe ich an der Maschine gerudert
  · Wenn ich „rudern 3x10 50“ schreibe · Dann ist es „Rudern an der Maschine“
- AC-006: Angenommen Enrico plant „Latzug breit“, Nadja „Latzug eng“ · Wenn dort „latz 3x10 57,5“ und
  „Nadja: latz 3x10 30“ steht · Dann bekommt jede Person ihre Übung
- AC-007: Angenommen „Latzug breit“ steht im Training · Wenn ich „latz 3x10 57,5“ und „letzter Satz
  war schwer“ schreibe · Dann liest die KI „Latzug breit 3x10 57,5“ und die Notiz landet dort
- AC-008: Angenommen auf einem Foto steht nur „Latzug“ und beide stehen im Training · Wenn die KI es
  liest · Dann stehen die Werte gelb bei der ersten Übung („… Werte prüfen“)

### Vorlage

**REQ-002 — Vorlage ersetzen (F2).** „Als Vorlage speichern“ mit einem Namen, den schon eine Vorlage
derselben Sportart trägt, bietet „Ersetzen“ an. Offline: nur online, wie jede Vorlage.

- AC-009: Angenommen die Vorlage „Oberkörper A“ gibt es · Wenn ich das Blatt mit diesem Namen öffne ·
  Dann steht dort, dass es sie gibt und was „Ersetzen“ tut, und der Knopf heißt „Ersetzen“; mit einem
  anderen Namen heißt er „Speichern“
- AC-010: Angenommen dieses Blatt · Wenn ich „Ersetzen“ tippe · Dann gibt es weiter eine Vorlage
  „Oberkörper A“, mit den Übungen und Werten dieses Trainings
- AC-011: Angenommen ich habe ersetzt · Wenn ich „Rückgängig“ tippe · Dann hat die Vorlage wieder
  ihre alten Übungen und Werte
- AC-012: Angenommen ich bin offline, oder jemand hat die Vorlage inzwischen gelöscht · Wenn ich
  ersetzen will · Dann ändert sich nichts und es steht da, warum

### Sätze

**REQ-003 — „Wie Satz 1“ mit einem Tipp (L2).** Der zuletzt gemachte Satz der Übung lässt sich für den
nächsten übernehmen: im Blatt des Satzes und, wenn er vom Plan abweicht, als Knopf unter den Zellen.
Offline: offline vollständig.

- AC-013: Angenommen Satz 1 ist 8 × 62,5, Satz 2 offen mit Plan 8 × 60 · Wenn ich Satz 2 lange drücke
  und „Wie Satz 1: 8 × 62,5 kg – eintragen“ tippe · Dann ist Satz 2 gemacht mit 8 × 62,5, das Blatt
  ist zu und „Rückgängig“ steht da; Satz 3 bleibt offen mit 8 × 60
- AC-014: Angenommen Satz 1 ist wie geplant, noch keiner ist gemacht oder sein Wert ist gelb · Wenn
  ich die Übung ansehe · Dann gibt es keinen Knopf, auch nicht bei einem Plan 60, 65, 70 kg; im Blatt
  fehlt die Zeile, wenn sie dasselbe sagt wie der Plan
- AC-015: Angenommen alle Sätze sind gemacht · Wenn ich „+“ und „Wie Satz 3 … eintragen“ tippe · Dann
  ist Satz 4 gemacht mit diesen Werten
- AC-016: Angenommen Satz 1 ist 8 × 62,5, Satz 2 und 3 offen mit Plan 8 × 60 · Wenn ich „Satz 2 wie
  Satz 1: 8 × 62,5 kg“ unter den Zellen tippe · Dann ist Satz 2 gemacht und der Knopf nennt Satz 3;
  ein Tipp auf die Zelle selbst trägt weiter 8 × 60 ein. Bei Zeitsätzen gibt es den Knopf nicht

### Notizen

**REQ-004 — Notizen vom letzten Mal (L3).** Unter „Zuletzt am …“ stehen leise die Notizen der Übung
und ihrer Sätze aus diesem letzten Training, im Training wie in einem Plan. Offline: offline lesend.

- AC-017: Angenommen am 4.12. steht bei Bankdrücken „Nächstes Mal 60 kg, Griff enger“ und an Satz 1
  „Sitz 4“ · Wenn ich das nächste Training mit Bankdrücken öffne · Dann steht unter „Zuletzt am Fr
  4.12.“ „Nächstes Mal 60 kg, Griff enger · Satz 1: Sitz 4“
- AC-018: Angenommen dieselbe Notiz steht an allen drei Sätzen · Wenn ich sie sehe · Dann steht sie
  einmal da („Satz 1 bis 3: Sitz 4“); eine lange ist nach zwei Zeilen gekürzt, ein Tipp zeigt alles
- AC-019: Angenommen ein gemeinsames Training · Wenn ich es ansehe · Dann stehen bei jeder Person nur
  ihre eigenen Notizen

## Entscheidungen

1. **Rang einer Kurzform:** ausgeschriebener Name (Training, dann Katalog) · Namensanfang oder anderer
   Name, dann Wortanfang oder Wortende, jeweils erst im Training, dann in den zuletzt gemachten ·
   anderer Name im Katalog · Teil eines Namens im Katalog · Tippfehler. Nur mitten im Wort zählt fast
   nichts: „bank“ ist nicht „Schrägbankdrücken“. Das Wortende zählt, weil es im Deutschen die Übung
   nennt („presse“ → Brustpresse).
2. **Der andere Name entscheidet im Training nicht allein.** „rudern“ ist im Startkatalog der andere
   Name von „Rudern am Kabel“. Steht auch „Rudern an der Maschine“ im Training, fragt das Blatt: Den
   anderen Namen hat die App vergeben, nicht der Mensch.
3. **„Zuletzt gemacht“** sind die 40 zuletzt benutzten verschiedenen Übungen der Person. Dort wird
   nicht gefragt, die neueste gewinnt: Nichts davon steht heute auf dem Plan.
4. **Gefragt wird wie bei einer nicht verstandenen Zeile:** Meldung im Blatt, Text bleibt. Solange die
   Frage offen ist, wird gar nichts eingetragen und die KI nicht gerufen; sonst verlöre „letzter Satz
   war schwer“ seine Zeile und die KI würde raten. Ein Buchstabe genügt als Antwort („latz b“).
   Ändert Spec 0149, Entscheidung 3 (die App wählt selbst) nur für mehrere Treffer im Training.
5. **KI:** Gelesene Zeilen gehen mit dem gefundenen Namen mit (AC-007), und die Anweisung von
   `ai-workout-capture` stellt das Training vor den Katalog. Ohne den Satz machte die KI aus „waden 3
   Sätze zu 15“ bei geplantem „Wadenheben sitzend“ 2 von 2 Mal „Wadenheben stehend“.
6. **„eintragen“ speichert, „übernehmen“ füllt die Felder.** „Plan“ und „Zuletzt“ bleiben zum
   Übernehmen und Ändern (Spec 0159, AC-009). „Wie Satz N“ trägt sofort ein, auch bei „+“ (ersetzt
   Spec 0159, Entscheidung 6 für ein Training bis heute; im Plan bleibt es). Kleine Abweichung: Den
   gemachten Satz antippen und die Zahl ändern.
7. **Ein Knopf unter den Zellen statt langem Drücken** (AC-016): Er steht nur da, wenn jemand vom Plan
   abgewichen ist, und nennt Satz und Werte. Der Tipp auf die Zelle behält seine Bedeutung. Verworfen:
   Tipp auf die Zelle trägt die neuen Werte ein (die Zelle zeigt den Plan, das wäre eine Steigerung
   von selbst); kleine Felder in der Zelle (zu klein für den Daumen).
8. **Auch der erste schwerere Satz geht ohne langes Drücken:** Tipp auf die Zelle (Plan eingetragen),
   noch ein Tipp (Blatt mit den Werten), Gewicht ändern. Das ging schon.
9. **„Zuletzt gemacht“ in einer Übung** ist der Satz mit der jüngsten Abhak-Zeit, nicht der letzte in
   der Reihe; unsicher gelesene Werte werden nicht angeboten.
10. **Vorlage:** Gleich heißt gleiche Sportart und gleicher Name ohne Rücksicht auf Groß- und
    Kleinschreibung. Kein dritter Knopf „trotzdem zweite anlegen“: ein anderer Name genügt. Das
    „Rückgängig“ bleibt beim Verlassen der Seite stehen und nimmt nichts zurück, was jemand danach
    geändert hat (Spec 0191). Tragen schon zwei Vorlagen den Namen, wird die erste ersetzt.
11. **Notizen nur vom letzten Mal,** nicht von früher: sonst bliebe „Nächstes Mal 60 kg“ für immer
    stehen. Notizen offener Sätze zählen mit („Schulter zwickt“, Satz ausgelassen).

## Daten

Gelesen: Trainings, Katalog und Vorlagen aus dem lokalen Cache. Geschrieben: das Training
(`save_workout`), beim Ersetzen die Übungen und der Name der Vorlage; Ersteller und Kennung bleiben.
Keine Schema-Änderung, keine neuen personenbezogenen Daten.

## Umsetzung

- [x] 1. Core: Rang der Kurzformen, Frage, Namen für die KI (AC-001–AC-008)
- [x] 2. Core und API: Vorlage finden und ersetzen, Namens-Blatt (AC-009–AC-012)
- [x] 3. Core: „Wie Satz N“; Zeile im Blatt und Knopf unter den Zellen (AC-013–AC-016)
- [x] 4. Notizen vom letzten Mal (AC-017–AC-019)
- [x] 5. Selbsttest iPhone 15 (WebKit), Pixel 7, Desktop, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot → grün:** `tmp/sport-3/fix-0231/red/`: `capture-start-catalog.test.ts` (Startkatalog, 28 von
  44 rot), `krafttraining-0231.test.ts` (13 von 13, danach AC-014 mit steigendem Plan), Vorlage
  ersetzen (2 von 2); danach alle grün.
- **KI live** (Handler im Prozess, echter Katalog, 7 Zeilen, die nur die KI liest): vorher 12 von 14
  („waden“ falsch), nachher 21 von 21; die 11 Fälle von `foundry:evals:mitschrift` 11 von 11.
- **Selbsttest** (Entwicklungs-Server, Playwright): iPhone 15 (WebKit) hell und dunkel, Pixel 7 hell
  und dunkel, Desktop 1280 × 800 hell und dunkel; Blatt und Knopf auch ohne Netz, „Rückgängig“ für
  Blatt, Knopf, „+“ und Vorlage, gemeinsames Training mit Nadja, „Nächstes Mal planen“, „Im Studio“.
- **Tipps** für 3 × 8 mit 62,5 statt 60 kg: vorher 24 (3 × lange drücken, 8, kg-Feld, 6 2 , 5,
  Speichern), jetzt 10 (Satz 1 wie bisher, dann je einer); für drei Übungen 72 → 30.
