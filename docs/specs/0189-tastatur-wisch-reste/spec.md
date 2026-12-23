---
status: umgesetzt
datum: 2026-12-22
---

# 0189 — Tastatur- und Wisch-Reste (Triage nach Review 10)

**Quelle:** Triage `tmp/ux-review-11/offen-reste.md` (Punkte „machbar“), Befunde aus
`tmp/ux-review-10/*.md`. Enrico hat die Arbeit freigegeben: Fragen ohne kritischen Pfad entscheide
ich selbst und halte sie hier fest. **Kritischer Pfad:** nein (nur Oberfläche, es wird nichts
anders geschrieben als bisher).

## Ziel

Jeden offenen Rest aus Review 10 neu messen. Was noch da ist und sich klein lösen lässt, wird
behoben; was nicht mehr auftritt, wird mit Beleg als erledigt geführt; was an WebKit oder an einer
früheren Entscheidung hängt, wird als Grenze mit Begründung festgehalten.

## Nicht-Ziele

- Alles, was die Triage als Plattformgrenze oder „nur echtes Gerät“ führt (F10-08, E10-11,
  `CLOSING_LOCK_MAX_MS`), und Sport.
- Kein neuer Fokuswechsel nach dem Tipp (Spec 0181, Entscheidung 1; Skill-Regel 2).
- Keine e2e-Tests (Auftrag: keine bis zum Release).

## Anforderungen

**REQ-001 — Neu messen.** Jeder Befund aus der Triage wird im iPhone-Simulator nachgestellt und
bekommt einen Stand (behoben, teilweise, erledigt, Grenze) mit Beleg. Offline: entfällt.

**REQ-002 — Fehlgeschlagenes „Speichern“ gibt den Cursor ins fehlerhafte Feld (F10-09).** Scheitert
„Speichern“ auf der Rezeptseite an einem Textfeld, bekommt das erste Feld mit Fehler in der
Reihenfolge der Seite im selben Tipp den Cursor (auf dem iPhone mit Tastatur). Offline: Speichern
braucht Netz wie bisher; die Prüfung und der Cursor gehen auch offline.

- AC-001: Angenommen Rezept „Lasagne“ im Bearbeiten, Vorlauf „Bohnen einweichen“, „Stunden
  vorher“ „999“ · Wenn ich „Speichern“ tippe · Dann steht „1 bis 168 Stunden“ unter dem Feld Und
  der Cursor steht in „Stunden vorher“
- AC-002: Angenommen zusätzlich ein leerer Titel · Wenn ich „Speichern“ tippe · Dann bekommt
  „Titel“ den Cursor (das erste Feld der Seite)
- AC-003: Angenommen der einzige Fehler ist ein Schritt oder „Erst für jede Zutat einen Artikel
  wählen“ · Wenn ich „Speichern“ tippe · Dann bewegt sich der Cursor nicht (kein Textfeld)

## Entscheidungen

1. F10-09: `fieldToFocus` (core) wählt aus den Fehlern von `validatePageDraft` das erste Textfeld;
   `usePageEditor` hält die Felder über `fieldRef` und fokussiert im Tipp auf „Speichern“. Kein
   Fokus nach einer Pause (Regel 2). Von mir entschieden.
2. E10-06 / N10-06 (Ziehen oder Wischen mit offener Tastatur): **Grenze.** Nachgestellt (Einkauf ›
   „+ Posten“ › Liste ziehen; Erleben › Suche › Tab wischen). Ursache: Im Zug startet iOS die
   Tastatur 0–150 ms nach dem Blur, und WebKit zeichnet danach 50–130 ms nichts (`rafgap` 63–127
   ms in `probe/e06j.log`, `n06b.log`). Vier Varianten probiert und verworfen, alle wechselnd
   (Feld läuft vor und verschwindet hinter der Tastatur, oder es steht und springt nach):
   `keyboardAwayFirst` im Zug; dasselbe ohne Verzögerung; `leave(0)` sofort am Blur; Gleiten vor
   dem Blur mit Blur zwei Bilder später und Nachstellen der Startzeit. Ohne verlässlichen
   Startzeitpunkt der Tastatur ist das nicht sicher zu lösen. Von mir entschieden.
3. E10-09 (˅ in einem Feld ohne Nachbarn wirkt nicht): **Grenze.** iOS liest die Nachbarn beim
   Fokus (Spec 0181, Entscheidung 3); neu lesen ginge nur mit einem Fokus-Sprung (Regel 2
   verbietet ihn), ein verstecktes fokussierbares Feld käme in die VoiceOver- und Tab-Reihenfolge.
4. S10-08 (Notizen-Feld rollt ~150 pt): **kein Fehler nach Spec.** Das Feld war nicht ganz zu
   sehen (Unterkante 384 pt, sichtbar bis 360 pt = Höhe 384 − Safari-Leiste 24), also gilt die
   Regel „ins obere Drittel“ (`keyboardRevealScrollTop`); Spec 0182, AC-012 („bleibt stehen“) gilt
   nur für ganz sichtbare Felder.
5. B10-08 / B10-15 (Fenster erscheint erst bei ~75–80 %): **Grenze.** Das erste gezeichnete Bild
   kommt nach dem Rendern (Filter-Fenster: Tipp 7127 ms, erstes Bild 7302 ms an der
   Ausgangslage, das nächste 53 ms später bei ~75 %). Lösbar nur mit einer Pause vor dem Zeigen,
   die Spec 0116, AC-007 ausschließt, oder einer anderen Kurve. Nicht geändert.
6. F10-06 (Zusammenführen): **teilweise.** „Zurück“ zeigt den leeren Kopf nur noch kaum (2–3
   Bilder bei Stillstand des Entwicklungsservers, `mg2b`). Das Absacken (~90 pt während die
   Tastatur steigt, `mg1a`) bleibt: Der Schritt ist kürzer, das Fenster muss sich ihm anpassen
   (Spec 0090, REQ-007), und das geschieht im Gleiten mit der Tastatur (`followPlace`). Nicht
   geändert, OFFEN.
7. F7-11 (Link-Feld nach ˅ mit Umschalttaste): **Grenze**, schon von Spec 0181, Entscheidung 1
   hingenommen; der Wechsel per ˅ geht nicht über den Stellvertreter, ein Sprung über ihn wäre der
   verbotene Fokuswechsel.
8. F10-07 und N10-09: **erledigt** (Nachstand, siehe Nachweis).

## Offene Fragen

- OFFEN: E10-07, S10-07, N10-05, F10-05 und F10-10 nicht neu gemessen. Am 22.12. lief die
  Maschine mit Last ~110 (viele parallele Prüfungen), der lokale Cache meldete „DeviceWriteStalled“
  und die Sitzung fiel zweimal ab; Bildmessungen in dieser Lage sind nicht aussagekräftig. Stand
  aus Spec 0184/0185/0186 gilt weiter. Nachgemessen in Spec 0199 (F10-05, F10-10 behoben; E10-07, N10-05
  erledigt; S10-07 und „Einplanen“ Grenze).
- OFFEN: „↓“ bleibt nach dem Öffnen der Tastatur (0185, Entscheidung 9) und „+“-Menü macht den
  Chat 168 px höher (0182): lokal nicht nachstellbar, weil der Agent lokal nicht antwortet (kein
  langer Chat). In einem leeren Chat ändert das „+“-Menü weder Chat- noch Feldhöhe (Playwright
  390 × 844: Feld 114 px vor und nach dem Öffnen); das Menü liegt absolut über dem Feld.
- OFFEN: F10-06 Absacken (Entscheidung 6).

## Daten

Entfällt: nur Oberfläche, nichts Neues gelesen oder geschrieben.

## Umsetzung

- [x] 1. Befunde neu messen (REQ-001)
- [x] 2. `fieldToFocus` in core, rot dann grün (AC-001 bis AC-003)
- [x] 3. `usePageEditor.fieldRef`, Kopf, Zubereitung und Notizen hängen ihre Felder an (AC-001)
- [x] 4. Skill `mobile-sheets-keyboard`, Regel 3: Cursor nach fehlgeschlagenem „Speichern“
- [x] Nachweis: `pnpm format:check && pnpm check` grün; iPhone-Simulator hell und dunkel;
      Desktop 1440 × 900

## Nachweis

- Test zuerst rot (`tmp/ux-review-11/fix-0189/red/f10-09.txt`: 3 failed, `fieldToFocus` fehlte),
  dann grün: `packages/core/src/page-editor.test.ts` (AC-002, AC-003; 44 passed).
- iPhone-Simulator, Bilder und Videos in `tmp/ux-review-11/fix-0189/` (`v/`, Logs in `probe/`):

| Befund          | Stand     | Läufe | Beleg                                                            |
| --------------- | --------- | ----- | ---------------------------------------------------------------- |
| F10-09          | behoben   | 3/3   | hell mit Tastatur `f9kl`, hell ohne `f9o`, dunkel `f9dark`       |
| E10-06 / N10-06 | Grenze    | 2/2   | `e06b`, `e06c`, Varianten `e06d`–`e06p`; `n06b`                  |
| E10-09          | Grenze    | 1/1   | `k45` (˅ an, kein `focusin`)                                     |
| F10-07          | erledigt  | 0/4   | `zu2`, `zu07d` (dunkel): Menge antippen, Artikel bleibt zu sehen |
| S10-08          | nach Spec | 1/1   | `probe/s08b.log` (Feld 284 → 134 pt, nicht ganz sichtbar)        |
| N10-09          | erledigt  | 0/1   | `ck09a`: Timer vor der Landung da, danach kein Sprung            |
| B10-08 / B10-15 | Grenze    | 2/2   | `b15a` (Tastatur-Fenster), `b15b` (Filter-Fenster)               |
| F10-06          | teilweise | 1/1   | `mg1a` (Absacken), `mg2b` (Zurück)                               |

- Desktop 1440 × 900 (Playwright, `tmp/ux-review-11/fix-0189/desk/desk.mjs`): Lasagne bearbeiten,
  „Stunden vorher“ „999“, „Speichern“ → Fehler „1 bis 168 Stunden“, Cursor in „Stunden vorher“
  (`desk-1-save.png`); „Abbrechen“ verwirft, keine Seitenfehler.
- e2e nicht gelaufen (Auftrag).
