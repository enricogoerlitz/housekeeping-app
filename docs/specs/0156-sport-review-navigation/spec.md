---
status: freigegeben
datum: 2026-12-11
---

# 0156 — Sport: Review-Fixes Navigation, Katalog, Dialoge

**Quelle:** Review 2 zu Sport 2.0 (`tmp/__REVEWS/__0004_sport/REVIEW-2.md`), Befunde R-16, R-17,
R-19, R-22 bis R-27 und R-35; Enrico am 11.12.2026: alles beheben, auch NTH, ohne zweite
Review-Runde. Baut auf 0148 und 0152. Gesammelt auf `feat/sport-2` (Skill `sammelzweig`).
**Kritischer Pfad:** nein (keine Migration, kein Sync, keine Rechte; Löschen nur in der Optik der
Rückfrage).

## Ziel

Löschen sieht überall wie Löschen aus, nicht wie „OK“. Geräte lesen sich wie die Übungen als
Liste, die Zirkel-Vorlagen haben keinen Mülleimer in der Zeile, und Leiste und Seitenleiste
markieren immer den Ort, an dem man ist. In Zuhause tippt man Packstücke in Serie. Gelöst, wenn
Enrico am Desktop „Vorlage löschen“ ohne grünen Knopf sieht, die 72 Geräte als eine Liste scannt
und in der Packliste „Pullover“, „Socken“, „Mütze“ ohne erneutes „+ Packstück“ einträgt.

## Nicht-Ziele

- Kein neuer Wechsel in die installierte andere App (PWA, Spec 0152 Nicht-Ziele): in der
  installierten App öffnet der Wechsler die andere Adresse wie bisher.
- Keine Änderung an Trainingsseite, Mitschrift und Im Studio (0154) sowie Start-Blatt, Heute,
  Kalender-Inhalt und Trainingsliste (0155); hier nur der Knopf „Zuhause-Kalender“ im Kalenderkopf.
- Keine rote Farbe für „Löschen“: Löschen ist neutral wie „Haushalt endgültig löschen“.
- Kein Wischen zum Löschen der Zirkel-Vorlagen (das ⋯ reicht für eine kurze Liste).

## Anforderungen

**REQ-001 — Rückfragen zum Löschen nicht im Akzent (R-16).** Jede Rückfrage, deren Knopf
„Löschen“, „Entfernen“ oder „Zurückziehen“ heißt, ist destruktiv (DESIGN.md, „Akzent“ und
„Fensterkopf“): der Knopf steht nicht im Akzent (Handy: Text in Schriftfarbe im Kopf, ab Tablet ein
neutraler Knopf) und neben „Abbrechen“ gibt es kein ✕. Das gilt für Sport und Zuhause, weil beide
dieselbe Rückfrage nutzen. „Vorlage löschen“ sagt dazu: „Trainings aus dieser Vorlage bleiben
erhalten.“ Offline: wie bisher (Knopf grau mit Hinweis, wo die Aktion Netz braucht).

- AC-001: Angenommen der Desktop und die Seite einer Vorlage · Wenn ich „Vorlage löschen“ tippe ·
  Dann fragt ein Dialog mit „Trainings aus dieser Vorlage bleiben erhalten.“, „Abbrechen“ und
  „Löschen“, ohne ✕, und „Löschen“ hat nicht die Akzentfarbe
- AC-002: Angenommen das Handy und „Übung bearbeiten“ · Wenn ich „Löschen“ tippe · Dann steht im
  Kopf „Abbrechen · „…“ löschen? · Löschen“, ohne ✕, „Löschen“ nicht in der Akzentfarbe
- AC-003: Angenommen Zuhause am Desktop · Wenn ich eine Reise löschen will · Dann hat die Rückfrage
  ebenfalls kein ✕ und kein „Löschen“ im Akzent; „Änderungen verwerfen?“ bleibt wie bisher

**REQ-002 — Geräte als Liste wie die Übungen (R-17).** Die Ansicht „Liste“ der Geräte ist eine
Liste mit einer Zeile je Gerät (Name, darunter Körperteile · Anzahl Übungen; Art ist die
Gruppe), eine Spalte, wie „Übungen“. Mit Fotos steht das Vorschaubild klein am Zeilenanfang.
„Kacheln“ bleibt wie bisher (nur mit Fotos, Spec 0152 AC-022). Offline: offline lesend.

- AC-004: Angenommen kein Gerät hat ein Foto · Wenn ich am Desktop „Geräte“ öffne · Dann stehen
  die Geräte einer Art untereinander in einer Liste, keine zwei Geräte nebeneinander, jede Zeile
  höchstens 72 px hoch

**REQ-003 — Zirkel-Vorlagen ohne Mülleimer, gewählte markiert (R-22).** In „Vorlagen“ des
Zirkel-Timers hat jede Zeile statt des Papierkorbs ein ⋯ mit „Löschen“ (Rückfrage wie bisher,
Spec 0152 AC-026). Die Vorlage, deren Werte gerade im Formular stehen, ist mit einem Haken markiert. Offline:
offline vollständig (auf dem Gerät).

- AC-005: Angenommen eine Zirkel-Vorlage · Wenn ich ihre Zeile ansehe · Dann gibt es keinen
  Papierkorb, sondern „Mehr zu …“ (⋯) mit „Löschen“; erst „Löschen“ im Dialog entfernt sie
- AC-006: Angenommen zwei Zirkel-Vorlagen · Wenn ich eine antippe · Dann ist genau diese markiert;
  ändere ich danach „Runden“, ist keine mehr markiert

**REQ-004 — Feinschliff Fortschritt und Abschnittsköpfe (R-23).** In „Trainings mit …“ steht
„Wdh. je Satz“ ganz da (breitere Spalte, Umbruch statt „…“). Ein Abschnittskopf mit Knopf
(„Übungen · Alle Übungen“, „Vorlagen · Vorlage anlegen“) stellt beide auf eine Mittellinie (gilt
für alle Abschnitte mit Knopf, auch in Zuhause). Am Handy stehen die Zeitraum-Chips in einer
Zeile, die seitlich scrollt. Offline: offline vollständig.

- AC-007: Angenommen ein Training mit sechs Sätzen „10 · 8 · 8 · 8 · 8 · 6“ · Wenn die Tabelle am
  Desktop steht · Dann zeigt die Zeile die ganze Folge ohne „…“
- AC-008: Angenommen der Abschnitt „Übungen“ mit „Alle Übungen“ · Wenn er steht · Dann liegen die
  Mitten von Überschrift und Knopf höchstens 2 px auseinander
- AC-009: Angenommen das Handy (390 px) auf „Fortschritt“ · Wenn die Seite steht · Dann stehen
  „4 Wochen“ und „1 Jahr“ auf derselben Höhe

**REQ-005 — Die Leiste markiert den Ort (R-24, R-35).** Die Seiten Zirkel-Timer und Im Studio
markieren keinen Eintrag der Seitenleiste und keinen Tab (statt „Heute“). Am Handy markieren
„Übungen“ und die Seite einer Übung den Tab, von dem man kam, ohne einen solchen „Fortschritt“
(„Übungen“ hängt am Handy an „Fortschritt“, Spec 0152 REQ-003). Am Desktop bleibt „Übungen“
markiert (Spec 0152 AC-004). Offline: offline vollständig.

- AC-010: Angenommen der Desktop · Wenn ich `/sport/timer` öffne · Dann ist kein Eintrag der
  Seitenleiste markiert
- AC-011: Angenommen das Handy auf „Fortschritt“ · Wenn ich „Alle Übungen“ und dann eine Übung
  tippe · Dann ist auf beiden Seiten „Fortschritt“ markiert
- AC-012: Angenommen das Handy · Wenn ich `/sport/uebungen/<id>` direkt öffne · Dann ist
  „Fortschritt“ markiert

**REQ-006 — Wechsel zu Zuhause eindeutig, im selben Tab (R-25).** _Der Knopf „Zuhause-Kalender“: entfällt mit 0158._ Im Browser öffnen „Zu
Zuhause“/„Zu Sport“ (Kopf, Seitenleiste, Einstellungen, ⊞ Verwalten) und der Kalenderknopf die
andere App im selben Tab, so häufen sich keine Tabs; zurück geht es mit „Zurück“ des Browsers. In
der installierten App bleibt es wie bisher. Der Kalenderknopf heißt „Zuhause-Kalender“ (ab Tablet
„Im Zuhause-Kalender öffnen“); der Wechsler bleibt nur das Haus-Symbol. Offline: lädt die andere
Adresse aus ihrem Cache oder gar nicht (wie bisher).

> Ersetzt durch 0157 (REQ-007: der Wechsel steht nur noch in den Einstellungen.)

- AC-013: Angenommen Sport im Browser · Wenn ich „Zu Zuhause“ tippe · Dann öffnet Zuhause im selben
  Tab und es gibt keinen zweiten Tab
- AC-014: Angenommen der Kalender am Handy · Wenn der Kopf steht · Dann heißt der Knopf
  „Zuhause-Kalender“ und der Wechsler daneben ist „Zu Zuhause“ mit Haus-Symbol

**REQ-007 — ⊕ zeigt ein Plus (R-26).** Die Mitte der Handy-Leiste zeigt ein Plus statt ▶; ihr Name
bleibt „Training starten“. Offline: —

- AC-015: Angenommen das Handy · Wenn die Leiste steht · Dann zeigt „Training starten“ das Symbol
  „plus“, nicht „play“

**REQ-008 — „+ Übung anlegen“, „+ Gerät anlegen“ (R-27).** Die Kopfknöpfe heißen „Übung anlegen“
und „Gerät anlegen“ (am Handy „+“), die Fenster „Übung anlegen“ / „Gerät anlegen“ mit Hauptknopf
„Anlegen“; beim Ändern bleibt „Übung bearbeiten“ mit „Speichern“ (DESIGN.md, „Wörter“). Offline:
Anlegen nur online (wie bisher).

- AC-016: Angenommen „Übungen“ am Desktop · Wenn die Seite steht · Dann heißt der Kopfknopf „Übung
  anlegen“, im Reiter „Geräte“ „Gerät anlegen“
- AC-017: Angenommen ich tippe „Übung anlegen“ · Wenn das Fenster öffnet · Dann heißt es „Übung
  anlegen“ und sein Hauptknopf „Anlegen“

**REQ-009 — Packstücke in Serie (R-19, Zuhause).** „+ Packstück“ an einer Reisetasche der
Packliste bleibt nach „Anlegen“ (oder Return) offen: das Feld ist leer und hat den Fokus, darunter
steht, was schon angelegt ist („Angelegt: Pullover 4×, Socken“), „Abbrechen“ heißt dann „Fertig“.
Return im leeren Feld schließt, sobald etwas angelegt ist; vorher bleibt „Name fehlt“. Der
Schalter „Auch in der Reisetasche …“ bleibt für das nächste Packstück stehen. Offline: nur online
(wie bisher).

- AC-018: Angenommen „+ Packstück“ bei „Strand“ · Wenn ich „Pullover“ + Return und „2 Socken“ +
  „Anlegen“ tippe · Dann stehen beide am Ende von „Strand“, das Fenster ist offen, das Feld leer,
  und der Knopf heißt „Fertig“
- AC-019: Angenommen ein Packstück ist angelegt · Wenn ich Return im leeren Feld tippe · Dann
  schließt das Fenster; ohne angelegtes Packstück zeigt „Anlegen“ im leeren Feld „Name fehlt“

## Entscheidungen

1. **R-16 für beide Apps:** Die Rückfrage (`ConfirmDialog`) ist eine für Zuhause und Sport. Sie nur
   in Sport neutral zu machen, hieße zwei Optiken für dieselbe Frage; DESIGN.md („Akzent“: Löschen
   nie im Akzent) gilt für beide. Deshalb leitet die Rückfrage `destructive` aus dem Knopf ab
   („Löschen“, „Entfernen“, „Zurückziehen“), überschreibbar je Aufruf. `packages/ui` ändert sich
   dafür nicht (`destructive` gibt es dort seit Review 03.12.).
2. **R-17, Ursache:** Die „Liste“ aus Spec 0145 waren die Karten-Zeilen der Zuhause-Listen in
   Spalten nach Breite (320 px je Spalte), am Desktop also drei Karten nebeneinander. Ersetzt
   Spec 0145 REQ-001 (Liste in Spalten) für die Geräte; die Kacheln bleiben.
3. **R-19, Ursache:** nicht aus Spec 0153 (die änderte `trip-add-item-sheet.tsx` nicht); das
   Fenster schließt seit Spec 0012 (AC-031) nach einem Packstück. Ergänzt Spec 0012 AC-031.
4. **R-24/R-35:** Zirkel-Timer und Im Studio gehören zu keinem Abschnitt der Leiste (wie die
   Einstellungen, Abschnitt `verwalten`). Ein Abschnitt ohne Tab auf dem Handy (`katalog`) behält
   den zuletzt markierten Tab, sonst „Fortschritt“ (neue Eigenschaft `keepTab` der Leiste, nur
   Sport nutzt sie).
5. **R-25:** Gleicher Tab nur im Browser; in der installierten App würde die fremde Adresse in der
   App selbst laden und dort hängen bleiben, also bleibt es dort beim bisherigen Öffnen.
6. Ersetzt: Spec 0152 AC-010 und AC-023 nur im Wortlaut („Gerät anlegen“ statt „Neues Gerät“).

## Daten

Keine Schemaänderung, kein Sync. Gelesen wird wie bisher aus dem Cache.

## Umsetzung

- [x] 1. e2e `rundgang-sport-0156.spec.ts` und `rundgang-packliste-0156.spec.ts` rot
- [x] 2. Rückfrage destruktiv, Vorlagen-Text (AC-001–AC-003)
- [x] 3. Geräte-Liste (AC-004), Zirkel-Vorlagen (AC-005, AC-006)
- [x] 4. Fortschritt-Tabelle, Abschnittskopf, Zeitraum-Chips (AC-007–AC-009)
- [x] 5. Markierung (AC-010–AC-012), Wechsel und Kalenderknopf (AC-013, AC-014), ⊕ (AC-015)
- [x] 6. Wörter (AC-016, AC-017)
- [x] 7. Packstücke in Serie (AC-018, AC-019)
- [x] 8. Selbsttest Handy (Simulator) und Desktop, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot → grün:** e2e `rundgang-sport-0156.spec.ts` vor der Umsetzung rot auf dem Desktop (4 von 4:
  „Neue Übung“ statt „Übung anlegen“, „Neues Gerät“, Abschnittskopf 11 px versetzt, „Heute“ auf
  `/sport/timer` markiert). Die Rückfrage allein noch einmal rot gezeigt (Default `destructive`
  ausgeschaltet): Desktop mit ✕ (`exercise-delete-confirm-close`), Handy dunkel „Löschen“ in
  Limette statt Schriftfarbe. `rundgang-packliste-0156.spec.ts` rot mit dem alten Fenster (nach dem
  ersten Packstück zu). Core `navigation-0156.test.ts` 5 rot (`highlightedTab is not a function`,
  `/sport/timer` → `sport`), UI `lists.test.tsx` „AC-008“ rot. Danach alles grün.
- **e2e grün** auf Handy und Desktop, hell und dunkel (eigener Server 8851/8852, ohne DB-Reset):
  `rundgang-sport-0156` 8/8 je Schema, `rundgang-packliste-0156` 2/2 je Schema. Angepasst und
  grün (Handy): `rundgang-sport-timer-0131` (⋯ statt Papierkorb), `rundgang-sport-0152`,
  `rundgang-sport-ansicht-0145`. Angepasst, nicht gelaufen (setzen die DB zurück):
  `rundgang-reisetaschen` (AC-031 schließt mit „Fertig“), `dev/smoke` (`trip-add-item-done`).
- **Selbsttest Simulator (iPhone 18 Pro Max, Safari, hell und dunkel):** ⊕ mit Plus; Fortschritt →
  „Alle Übungen“ → „Bankdrücken“ mit „Fortschritt“ markiert; Geräte als Liste; „Gerät löschen“ mit
  „Löschen“ in Schriftfarbe ohne ✕ (abgebrochen); Zirkel-Vorlage mit Haken und ⋯; Kalenderkopf
  „Zuhause-Kalender“; das Haus öffnet Zuhause im selben Tab; Packliste „Kulturbeutel“: zwei
  Packstücke nacheinander, Tastatur bleibt nach Return und nach „Anlegen“, „Fertig“, Return im
  leeren Feld schließt (Testposten danach entfernt). Desktop per Playwright, hell und dunkel.
