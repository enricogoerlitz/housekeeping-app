---
status: umgesetzt
datum: 2026-12-22
---

# 0199 — Tastatur-Reste nachgemessen

**Quelle:** Spec 0189, „Offene Fragen“: E10-07, S10-07, N10-05, F10-05 und F10-10 konnten am
22.12. bei Last ~110 nicht gemessen werden (`tmp/ux-review-11/offen-reste.md`,
`tmp/ux-review-10/*.md`). Enrico hat die Arbeit freigegeben. **Kritischer Pfad:** nein (nur
Oberfläche, es wird nichts anders gelesen oder geschrieben).

## Ziel

Ein kleines Fenster mit Namensfeld („Markt anlegen“, „Bereich anlegen“, „Haushalt umbenennen“)
kommt mit der Tastatur in einer Bewegung an und macht danach keinen Schritt mehr nach oben. Nach
„Notiz hinzufügen“ steht das Notizfeld sofort und kriecht nicht nach. Die übrigen Reste sind neu
gemessen und haben einen Stand mit Beleg.

## Nicht-Ziele

- Die Vorgabe des versteckten Felds selbst (ohne Korrektur, Spec 0168, Entscheidung 5; I-03)
  bleibt; nur die genannten Fenster geben die Art ihres Felds mit.
- Keine Änderung an Vorhersage, Fenster-Gleiten oder Wischen; keine e2e-Tests (Auftrag).

## Anforderungen

**REQ-001 — Die Tastatur kommt gleich mit Vorschlagsleiste (F10-05, F10-10).** Öffnet ein Tipp ein
Fenster, dessen erstes Feld ein normales Textfeld mit Autokorrektur ist, öffnet `openKeyboardNow`
die Tastatur schon mit dessen Vorschlagsleiste. Ursache gemessen: Das versteckte Feld hat keine
Korrektur, iOS ergänzt die Leiste erst bei der Übergabe ans Feld; die Tastatur wächst dann um
27 pt (`visualViewport` 411 → 384 in Safari, 443 → 416 installiert), und das Fenster oder sein
Inhalt zieht ein zweites Mal nach. Offline: vollständig (Fenster öffnen braucht kein Netz; Anlegen
bleibt wie bisher online).

- AC-001: Angenommen „Märkte & Bereiche“ · Wenn ich „+“ („Markt anlegen“ oder „Bereich anlegen“)
  tippe · Dann kommt das Fenster mit der Tastatur in einer Bewegung Und macht danach keinen
  Schritt nach oben
- AC-002: Angenommen „Haushalt & Mitglieder“ · Wenn ich den Stift („Haushalt umbenennen“) tippe ·
  Dann gilt dasselbe
- AC-003: Angenommen ein Bereich · Wenn ich „Umbenennen“ tippe · Dann gilt dasselbe
- AC-004: Angenommen ein Restaurant ohne Notiz · Wenn ich „Notiz hinzufügen“ tippe · Dann steht
  das Notizfeld mit der Tastatur an seinem Platz Und rollt danach nicht mehr nach

## Entscheidungen

1. F10-05 / F10-10: `openKeyboardNow({ autoCorrect: true })` an den vier Stellen, wie „Was
   fehlt?“ (Spec 0168, AC-012). Die Vorgabe des versteckten Felds bleibt ohne Korrektur: ein
   Umschalten für alle Fenster hätte Such- und Linkfelder (ohne Korrektur) umgekehrt wachsen
   lassen und I-03 berührt. Regel im Skill `mobile-sheets-keyboard` ergänzt. Von mir entschieden.
2. F10-05, „Einplanen“ gleich nach dem Tab-Wechsel: **Grenze.** Die Tastatur kommt dort 163–285 ms
   nach dem Tipp statt wie vorhergesagt nach 115–152 ms (Median der letzten Tipps, Spec 0179);
   das Fenster läuft mit der Vorhersage vor. Ohne verlässlichen Startzeitpunkt der Tastatur nicht
   lösbar (wie Spec 0189, Entscheidung 2).
3. S10-07: **Grenze**, nur noch ohne gelernte Zeit. Mit gelernter Zeit war die Liste in 0 von 15
   Läufen zu früh gekürzt. Ohne (erste Tastatur einer Art, `app-tall` noch leer, oder ein Kaltstart
   über 1,5 s) in 2 von 3: `ps07c` ~6 Bilder, `ps07a` 1–2 Bilder ~27 pt. Ohne Vorhersage kommt die
   Tastatur wie bisher (Spec 0179, D-02); die Seite dann bis zum Ende des Anstiegs zu halten, würde
   den Weg ändern, den Fenster und schwebende Felder ohne Vorhersage nehmen.
4. E10-07 und N10-05: **erledigt** (siehe Nachweis).

## Daten

Entfällt: nur Oberfläche.

## Umsetzung

- [x] 1. Neu messen: E10-07, S10-07, N10-05, F10-05, F10-10, Fenster nach Spec 0190
- [x] 2. Test rot (AC-001 bis AC-004), dann die vier Aufrufe
- [x] 3. Skill `mobile-sheets-keyboard`, Regel 2
- [x] Nachweis: `pnpm format:check && pnpm check` grün; iPhone-Simulator hell und dunkel

## Nachweis

- Test zuerst rot (`tmp/ux-review-11/fix-0199/red/keyboard-traits.txt`: 4 failed), dann grün:
  `apps/app/scripts/keyboard-traits.test.mjs` (AC-001 bis AC-004).
- iPhone-Simulator (iOS 27.2, Safari und installierte App), Last bei jeder Messung unter 20
  (`uptime` 4–17; Läufe bei Last 26–84 verworfen und wiederholt). Videos, Logs und Bilder in
  `tmp/ux-review-11/fix-0199/` (`v/`, `probe/`); Fensterlage je Bild per Markierung (`track.py`).

| Befund                      | Stand    | Läufe vorher → nachher | Beleg                                                                                          |
| --------------------------- | -------- | ---------------------- | ---------------------------------------------------------------------------------------------- |
| F10-05 kleine Fenster       | behoben  | 9/9 → 0/18             | Schritt 28–35 pt nach Übergabe `mk1-3`, `hm1-3`, `hmd1-3`; danach `mkf*`, `bf*`, `ar*`, `hmf*` |
| F10-05 „Einplanen“ nach Tab | Grenze   | 6/6                    | Tastatur 163–285 ms statt ~140 ms, `ka1-3`, `kad1-3`                                           |
| F10-10 Notiz kriecht        | behoben  | 4/4 → 0/6              | 27 pt nach 350 ms, `f10a-d`; danach `f10f1-3`, `f10fd1-3` (eine Tastaturmeldung)               |
| E10-07 Ziehen mit Tastatur  | erledigt | 0/6                    | größter Schritt 40–60 pt, nie vor dem Finger, `e07a-c`, `e07d1-3`                              |
| S10-07 Suchliste gekürzt    | Grenze   | 0/15, ungelernt 2/3    | `s07*`, `ps07*`, `pt1-4`, `pd1-3` (Entscheidung 3)                                             |
| N10-05 Kopf nach Wisch      | erledigt | 0/6                    | Kopf kommt mit dem Inhalt zur Ruhe (`settle.py`), `n05a-c`, `n05d1-3`                          |
| Fenster nach Spec 0190      | ruhig    | 3/3                    | Schließen mit Tastatur `cl1`, `cl2`, `cld1`; Ziehen siehe E10-07                               |

- e2e nicht gelaufen (Auftrag).
