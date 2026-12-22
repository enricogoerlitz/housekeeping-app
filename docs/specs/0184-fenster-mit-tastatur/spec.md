---
status: umgesetzt
datum: 2026-12-22
---

# 0184 — Fenster mit Tastatur: Feldwechsel, Weiter bearbeiten, Fertig

**Quelle:** UX-Review 10 vom 22.12.2026, Paket 0184 (`tmp/ux-review-10/PAKETE.md`).

- „sollte“:
  - F10-01, F10-02 und F10-03 (`fenster-formulare.md`).
  - E10-01, E10-02 und E10-03 (`einkauf-kalender-haushalt.md`).
  - F10-04, der Hinweis über einem Kopf-Knopf.
- Nice-to-have:
  - F10-05 bis F10-10.
  - E10-05, E10-07, E10-09 und E10-11.
  - C10-01, C10-04 und C10-05 (`code.md`).

Enrico hat alle „sollte“ und Nice-to-have freigegeben. **Kritischer Pfad:** nein. Geändert werden
nur die Tastatur-Engine, `Sheet`, die Hinweise und die Rückfrage; Daten und Sync bleiben unberührt.

## Ziel

Fenster und Felder bewegen sich mit der Tastatur in **einem** Zug:

- Ein Feld, das schon ganz zu sehen ist, bleibt stehen.
- Ein hohes Fenster steigt mit der Tastatur, nicht erst nach ihr.
- „Weiter bearbeiten“ lässt das Fenster stehen.
- Ein Hinweis oben verdeckt keinen Kopf-Knopf.

## Nicht-Ziele

- Der Fokus nach dem Tipp bleibt, wie er ist (Spec 0181, Entscheidung 1).
- Agent-Chat und Seiten sind Paket 0185, Wischen Paket 0186, Fensterkopf und Logik Paket 0187.
- Nichts in Sport.

## Anforderungen

**REQ-001 — Ein hohes Fenster steigt mit der vorhergesagten Tastatur.**

- Kennt die Engine die Bewegung der Tastatur schon beim Tipp (Spec 0179), gilt das auch für
  Fenster, die höher sind als der Platz über der Tastatur (`foreseen`).
- Das Fenster wartet dann nicht mehr auf die Meldung der Tastatur.
- Der Inhalt fährt das Feld auf dem Compositor an seinen Platz, mit der Tastatur und ohne
  Rückweg.
- Die erste Tastatur nach dem Laden ist nicht vorhergesagt und kommt wie bisher.

Quelle: F10-03, E10-01. Offline: offline vollständig.

- AC-001: Angenommen ein hohes Fenster und eine vorhergesagte Tastatur · Wenn ich in „Zusatz“ tippe · Dann steht das Fenster schon beim Tipp auf der kommenden Tastatur
- AC-002: Angenommen dasselbe · Wenn die Tastatur kommt · Dann fährt der Inhalt das Feld in einer Web Animation mit der Tastatur an seinen Platz, ohne Bild-Gleiten danach

**REQ-002 — „Weiter bearbeiten“ lässt ein hohes Fenster stehen.**

- Nach der Rückfrage wartet die Tastatur nur auf ihre Rückkehr.
- Ein hohes Fenster gilt in dieser Zeit weiter als „mit Tastatur“; es sackt nicht ab.
- Stand die Rückfrage über einer Seite, bekommt deren Feld den Cursor zurück
  (`focusFieldBelow`). Der eigene Merker in `confirm-dialog.tsx` entfällt (C10-05).

Quelle: F10-02, E10-03, C10-05. Offline: offline vollständig.

- AC-004: Angenommen ein hohes Fenster mit Tastatur und die Rückfrage „Änderungen verwerfen?“ · Wenn ich „Weiter bearbeiten“ tippe · Dann bleibt das Fenster auf seiner Höhe
- AC-005: Angenommen die Rückfrage öffnete über einem Feld der Seite · Wenn ich „Weiter bearbeiten“ tippe · Dann hat dieses Feld wieder den Cursor

**REQ-003 — Feldwechsel: Ein sichtbares Feld bleibt stehen.**

- Wechselt der Cursor bei offener Tastatur in ein Feld, das ganz zu sehen ist, bewegt sich nichts.
  Das gilt für ˄ ˅ und für einen Tipp.
- Die Nachbarfelder zählen nur im Moment des Fokus, nicht beim späteren Nachziehen.
- Wächst danach die Tastatur, zum Beispiel um ihre Vorschläge, bleibt ein ganz sichtbares Feld
  auch im Randabstand stehen.
- Ein verdecktes Feld gleitet in einem Zug an seinen Platz, höchstens 80 pt pro Bild.

Quelle: F10-01. Offline: offline vollständig.

- AC-006: Angenommen ein Fenster mit Tastatur · Wenn der Cursor in ein ganz sichtbares Feld wechselt · Dann bleibt der Inhalt stehen, auch wenn das nächste Feld verdeckt ist
- AC-007: Angenommen dasselbe · Wenn das Feld verdeckt ist · Dann steht es vor dem Fokus an seinem Platz und gleitet dorthin
- AC-008: Angenommen „Adresse“ nach „Name“ in „Restaurant anlegen“ · Wenn die Tastatur um ihre Vorschläge wächst · Dann bleibt „Adresse“ stehen; nur ein Feld, das sie verdeckt, kommt nach oben

**REQ-004 — Ein Hinweis oben weicht den Kopf-Knöpfen aus.**

- Passt der Hinweis nicht unter den Kopf, steht er neben den Knöpfen: erst links, dann rechts.
- Nur wenn beides nicht geht, steht er wie bisher in der Mitte.

Quelle: F10-04. Offline: offline vollständig.

- AC-012: Angenommen „Erleben“ mit „+“ rechts oben · Wenn „… gelöscht“ erscheint · Dann steht der Hinweis links oben und verdeckt keinen Knopf

**REQ-005 — Aufräumen in der Engine.**

- `makeRoom` gibt den Platz unter dem Inhalt sauber zurück, auch wenn er zweimal hintereinander
  gemacht wird (C10-01).
- `useKeyboardGlide` beendet beim Entfernen seine Animation und gibt den Überlauf zurück (C10-04).

Quelle: C10-01, C10-04. Offline: offline vollständig.

- AC-010: Angenommen zweimal Platz unter zwei Bereichen gemacht · Wenn die Zeit um ist · Dann haben beide keinen Rand mehr
- AC-011: Angenommen eine laufende Gleit-Animation · Wenn die Komponente verschwindet · Dann ist die Animation beendet und der Überlauf zurück

## Entscheidungen

1. **Grauer Pfeil ˅ ist hingenommen.** Ein sichtbares Feld bleibt beim Wechsel stehen, auch wenn
   iOS dadurch ˅ grau zeigt, weil das nächste Feld nicht zu sehen ist (wie F9-12, Spec 0181).
   Das Hochschieben für den Pfeil war der Sprung aus F10-01.
2. **E10-02 nicht weiter verfolgt.** Nach ✓ zeichnet WebKit 40–80 ms nichts. Das Fenster fährt
   schon ab dem ersten Bild auf dem Compositor mit, sichtbar wird es aber erst danach.
   - Versucht: die Tastatur gleich nach dem Blur (Microtask) als weg nehmen und die Fenster mit
     `flushSync` sofort rendern.
   - Ergebnis: kein messbarer Gewinn (Stand 2–6 Bilder, Sprung 28–49 pt, wie ohne).
   - Deshalb verworfen; es hätte 14 Tests auf asynchron umgestellt.
3. **Kein Randabstand beim Nachziehen.** Nach dem Fokus bleibt ein ganz sichtbares Feld auch im
   Randabstand stehen. Das gilt für Fenster wie für Seiten (Spec 0182, REQ-004). Beim Fokus selbst
   gilt der Abstand weiter.

## Offene Fragen

- OFFEN: Nicht bearbeitet oder nicht geprüft wurden:
  - F10-05, F10-06, F10-07, F10-08 und F10-10.
  - E10-07, E10-09 und E10-11.

  F10-06 und F10-10 sind vermutlich durch REQ-001 und REQ-003 kleiner geworden.

- OFFEN: F10-09 („Stunden vorher“ ohne Fokus) gehört in die Prüflogik des Rezept-Formulars, nicht
  in die Engine. Das ist ein eigenes kleines Paket.
- E10-05 (Zurückscrollen im Posten-Fenster) ließ sich nicht nachstellen (0/1).

## Daten

| Paket | Neu                                                                                                                 |
| ----- | ------------------------------------------------------------------------------------------------------------------- |
| ui    | `KeyboardState.foreseen`, `typedField()`; `keyboardRevealScrollTop` mit `stays`; `toastEdge`/`topPlace` mit `align` |
| app   | `confirm-dialog.tsx` ohne eigenen Feld-Merker                                                                       |

## Umsetzung

- [x] Tests rot: AC-001, 002, 004, 005, 006, 007, 008, 010, 011, 012
      (`tmp/ux-review-10/fix-0184/red/`)
- [x] REQ-001: `foreseen` im Zustand; `tallForExpected` und `comingSheetShift` warten nur ohne
      Vorhersage; `rideFrom` fährt den Inhalt mit `motionAnimation`
- [x] REQ-002: `foreseen` bleibt über die Höhenkorrektur; `focusFieldBelow` mit Seitenfeld
- [x] REQ-003: Moment `tap`/`switch`/`later` in `reveal`; `stays`; `page` auch für `later`
- [x] REQ-004: `topPlace` mit `align`, `ToastHost` richtet aus
- [x] REQ-005: `makeRoom` mit eigenem Datensatz; Aufräumen in `useKeyboardGlide`
- [x] Skill `mobile-sheets-keyboard`, Regel 1: `focusFieldBelow` gilt auch für Seitenfelder
- [x] `pnpm format:check && pnpm check`

## Nachweis

**Tests:**

- Erst rot, dann grün: AC-001, AC-002, AC-004 bis AC-008 und AC-010 bis AC-012.
- Ohne Rot-Lauf hinzugekommen: zwei reine Tests zu `stays` in `keyboard-reveal.test.ts`.
- ui: 2579 Tests grün.

**iPhone-Simulator:** Safari und installierte App, nach jedem Build zweimal kalt gestartet. Die
Videos liegen in `tmp/ux-review-10/fix-0184/v/`. Werte je Bild: Tastatur oben / Fenster oben /
Feld oben in pt.

| Befund                            | Ergebnis                                | Belege                                                                                                                                                          |
| --------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E10-01 / F10-03 erster Tipp       | behoben 3/3 Safari, 3/3 PWA, 2/2 dunkel | Ein Zug, kein Rückweg, Feld nie verdeckt (`f-e01a`–`c`, `p-e01a`–`c`, `d-e01a`/`b`). Start ±20–110 ms zur Tastatur, je nach gelernter Verzögerung               |
| E10-03 / F10-02 Weiter bearbeiten | behoben 3/3                             | Fenster bleibt auf 75, Feld driftet ≤ 4 pt (`f-e03a`–`c`); vorher 75→134→75                                                                                     |
| F10-01 Feldwechsel                | behoben: sichtbar 7/7, verdeckt 2/2     | Tipp „Adresse“ 3/3 und ˅ Maps→Adresse 3/3 ohne Bewegung (`h-f01a`–`c`, `h-f01da`–`c`), Küche sichtbar 1/1; verdeckte Küche ein Zug ≤ 32 pt/Bild (`h-f01kb`/`c`) |
| E10-02 ✓ / Anlegen                | nicht behoben (WebKit), 3/3 wie vorher  | Fenster steht 2–6 Bilder, dann 28–58 pt (`g-e02a`–`c`); Entscheidung 2                                                                                          |
| F10-04 Hinweis über Kopf-Knopf    | behoben 3/3                             | „r10a Pizzeria gelöscht“ links oben, „+“ frei (`h-f04a`–`c`)                                                                                                    |
| E10-05 Zurückscrollen             | nicht nachgestellt 0/1                  | Hoch und wieder runter geht (`e05-all.png`)                                                                                                                     |
| C10-01, C10-04, C10-05            | behoben                                 | Unit-Tests AC-010, AC-011, AC-005                                                                                                                               |
