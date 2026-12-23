---
status: freigegeben
datum: 2026-12-22
---

# 0200 — Sport: Fenster, Tastatur und Start-Blatt

**Quelle:** Review 11, `tmp/ux-review-11/sport-code.md` (SC11-01 bis SC11-03),
`sport-handy.md` (SH11-01, -02, -03, -07 bis -11, -15, -17, -18), `sport-ablaeufe.md` (SA11-05,
-07, -13, -14, -15, -17, -18, -19). Enrico hat Sport-Reviews und -Fixes für diese Phase
freigegeben. **Kritischer Pfad:** nein (nur Oberfläche und Vorwahlen; Sync, Warteschlange und
Plan-Logik bleiben unberührt, die macht Spec 0201).

## Ziel

Sport-Fenster verhalten sich wie die des Haushalts: Tastatur mit dem Tipp, Rückfrage vor dem
Verwerfen, Hinweise an einem festen Platz. Das Start-Blatt wählt vor, was zu mir passt, sagt, warum
„Starten“ grau ist, und baut sich nicht um, während ich tippe. Im Training sieht man die erste
Übung früher.

## Nicht-Ziele

- Gemeinsames Training offline, „Nächstes Mal planen“ für zwei, Termin-Geister (Spec 0201).
- Startbild mit Logo: Das Startbild bleibt wie im Haushalt eine Fläche in der Grundfarbe
  (Spec 0044, Entscheidung 7).
- Hinweise des Haushalts: Ihre Regel „unten, sonst oben“ (Spec 0033, 0184) bleibt.
- Keine e2e-Tests (Auftrag); betroffene e2e-Stellen stehen unter „Entscheidungen“.

## Anforderungen

### Tastatur und Fenster

**REQ-001 — Notiz und Namen mit Vorschlagsleiste (SC11-01).** Notiz (Training, Übung, Satz,
Route), „Als Vorlage speichern“ und „Vorlage umbenennen“ öffnen die Tastatur gleich mit
Vorschlagsleiste wie im Haushalt seit Spec 0199. Offline: offline vollständig.

- AC-001: Angenommen ein Training · Wenn ich „Notiz“, „Als Vorlage speichern“ oder den Stift der
  Vorlage tippe · Dann ruft der Tipp `openKeyboardNow({ autoCorrect: true })`

**REQ-002 — Cursor im zweiten Schritt (SC11-02).** „Übung wählen …“ im Ziel-Fenster und „Zurück“
aus „„X“ anlegen“ in „Übung hinzufügen“ geben der Suche Cursor und Tastatur im selben Tipp
(`focusAfterChange`). Offline: offline vollständig.

- AC-002: Angenommen das Ziel-Fenster „Leistung“ · Wenn ich „Übung wählen …“ tippe · Dann steht der
  Cursor im Suchfeld und die Tastatur ist da
- AC-003: Angenommen „„Rudern“ anlegen“ · Wenn ich „Zurück“ tippe · Dann steht der Cursor wieder in
  „Übung suchen“

**REQ-003 — „Änderungen verwerfen?“ überall (SC11-03, SH11-17).** „Training bearbeiten“,
„Zirkel-Timer“, Route, „Training starten“ und „Übung hinzufügen“ fragen mit `discardFirst`, wenn
etwas getippt oder angekreuzt ist. Offline: offline vollständig.

- AC-004: Angenommen in „Übung hinzufügen“ sind zwei Übungen angekreuzt · Wenn ich „Abbrechen“
  tippe · Dann fragt das Fenster „Änderungen verwerfen?“
- AC-005: Angenommen ich habe in „Training bearbeiten“ die Notiz geändert · Wenn ich nach unten
  wische · Dann kommt dieselbe Frage; ohne Änderung schließt es sofort

**REQ-004 — Treffer vor „Ausgewählt“ (SH11-01).** Beim Suchen stehen die Treffer direkt unter dem
Feld, die angekreuzten Übungen außerhalb der Treffer danach. Offline: offline vollständig.

- AC-006: Angenommen „Bankdrücken“ und „Kniebeuge“ angekreuzt · Wenn ich „dips“ tippe · Dann ist
  der erste Abschnitt „Treffer“ mit „Dips“, „Ausgewählt“ folgt

**REQ-005 — Lange drücken bringt die Tastatur (SH11-03).** Lange drücken auf eine Satz-Zelle öffnet
die Satz-Maske beim Loslassen, also im Tipp, mit Cursor und Ziffernblock. Offline: offline
vollständig.

- AC-007: Angenommen eine offene Zelle „12 × 20 Plan“ · Wenn ich lange drücke und loslasse · Dann
  steht die Maske mit Cursor in „Wdh.“ und Ziffernblock

**REQ-006 — „übernehmen“ behält die Tastatur (SH11-07).** Die Zeile „Wie Satz 1 … übernehmen“ ist
ein Werte-Knopf (Spec 0176): Feld und Tastatur bleiben. Offline: offline vollständig.

- AC-008: Angenommen die Satz-Maske mit Tastatur · Wenn ich „übernehmen“ tippe · Dann stehen die
  Werte in den Feldern und die Tastatur bleibt

**REQ-007 — „Mit KI ausfüllen“ mit Cursor (SH11-10).** ✨ öffnet das Fenster mit Cursor und
Tastatur im Feld. Offline: nur online (KI).

- AC-009: Angenommen ein Training online · Wenn ich ✨ tippe · Dann steht der Cursor in „Was hast du
  gemacht?“ und die Tastatur ist da

**REQ-008 — Im Dunkeln dunkel (SH11-15).** „Im Studio“ und der Zirkel-Timer zeigen den Tipp „Zum
Home-Bildschirm“ nicht; die Tastatur folgt dort dem dunklen Grund, soweit iOS es erlaubt.

- AC-010: Angenommen Safari ohne Installation, Tipp nicht geschlossen · Wenn ich „Im Studio“ öffne ·
  Dann steht kein Tipp-Banner über der Ansicht; zurück auf der Trainingsseite ist er wieder da

### Hinweise

**REQ-009 — Ein Platz für die Hinweise im Training (SH11-08, SH11-09, SA11-18).** Hinweise beim
Eintragen, Löschen und Ausfüllen auf der Trainingsseite stehen immer unten, wie der Hinweis nach
„Mit KI ausfüllen“ seit Spec 0154, und nie über dem Titel; „Übung hinzufügen“ und „Nächstes Mal
planen“ halten sie frei (`useToastAvoid`). In einem gemeinsamen Training nennen sie die Person.
„Vorlage … gespeichert · Öffnen“ endet, sobald ich die Trainingsseite verlasse.

- AC-011: Angenommen ein gemeinsames Training, Filter „Nadja“ · Wenn ich Nadjas Plan-Zelle tippe ·
  Dann steht unten „Nadja, Bankdrücken Satz 1: 10 × 30 kg eingetragen“
- AC-012: Angenommen ein gemeinsames Training, Filter „Enrico“ · Wenn „Mit KI ausfüllen“ drei Sätze
  einträgt · Dann sagt der Hinweis „Enrico: 3 Sätze eingetragen“
- AC-013: Angenommen „Vorlage „Push“ gespeichert · Öffnen“ steht · Wenn ich die Seite verlasse ·
  Dann ist der Hinweis weg

### Start-Blatt

**REQ-010 — Meine Sportart vorgewählt (SH11-02).** Ohne Plan des Tages ist die Sportart vorgewählt,
die die gewählte Person („Ich“, „Nadja“) zuletzt gemacht hat (Spec 0150, AC-004).

- AC-014: Angenommen mein letztes Training war Krafttraining, Nadjas Bouldern · Wenn ich „+“ tippe
  · Dann ist „Krafttraining“ gewählt; mit „Für: Nadja“ „Bouldern“

**REQ-011 — Nichts baut sich um, während ich wähle (SH11-11).** Kommt ein Plan von einem anderen
Gerät an, bleiben Sportart und „Womit“ wie sie waren; der Plan steht als weitere Zeile unter
„Womit“. Neu vorgewählt wird nur, wenn ich Person, Tag oder Sportart ändere.

- AC-015: Angenommen das Start-Blatt mit „Leer“ und getipptem Namen · Wenn ein Plan für heute
  ankommt · Dann bleiben „Leer“, Termin und Name stehen, „Heute: …“ erscheint als Zeile

**REQ-012 — Termin vorgewählt oder Grund sichtbar (SA11-05).** Passt kein Termin des Tages zur
Sportart, ist online „Neuer Termin“ gewählt, auch bei mehreren fremden Terminen. Bleibt nichts
gewählt (mehrere passende), steht „Wähl einen Termin“ sichtbar unter den Termin-Chips. „An diesem
Tag“ steht am Ende des Blatts, Termin und Name davor. Ohne Sportart steht „Wähl eine Sportart“
unter den Sportart-Chips, damit klar ist, warum „Starten“ grau bleibt.

- AC-016: Angenommen heute „Eislaufen“ und „Krafttraining · 17:30“ · Wenn ich „Laufen“ wähle · Dann
  ist „Neuer Termin“ gewählt und „Starten“ geht
- AC-017: Angenommen heute zwei Termine „Krafttraining“ · Wenn ich Krafttraining wähle · Dann ist
  keiner gewählt und unter „Termin“ steht „Wähl einen Termin“

**REQ-013 — Gemeinsames Training einmal (SA11-07).** „An diesem Tag“ zeigt ein gemeinsames Training
als eine Zeile „Enrico + Nadja“ wie „Trainings“.

- AC-018: Angenommen heute „Push“ von Enrico und Nadja gemeinsam · Wenn ich das Start-Blatt öffne ·
  Dann steht „Push“ unter „An diesem Tag“ einmal

**REQ-014 — Dieselben Tage-Chips (SA11-17).** Alle Sport-Blätter mit Tag zeigen „Heute · Morgen“,
„Gestern“ nur, wo man Vergangenes einträgt (Start-Blatt für heute, Termin ändern, Gewicht), den
vorgeschlagenen Tag als eigenen Chip und immer „Datum …“. Ein Blatt, das zum Planen eines
späteren Tags öffnet („Einplanen“, Termin in der Zukunft), zeigt kein „Gestern“.

- AC-019: Angenommen die Vorlage › „Einplanen“ für Di 29.12. · Dann stehen „Heute · Morgen ·
  Di 29.12. · Datum …“, kein „Gestern“
- AC-020: Angenommen „Nächstes Mal planen“ mit Vorschlag Di 29.12. · Dann stehen „Heute · Morgen ·
  Di 29.12. · Datum …“

### Training und Katalog

**REQ-015 — Ein Weg zum Termin, Übungen weiter oben (SA11-13).** Der Tag-Chip im Kopf ist der eine
Weg, Tag und Termin zu ändern; „Termin ändern“ entfällt, „Termin wählen“ bleibt nur ohne Termin.
Die Zeile „Kalender: …“ steht unter den Übungen.

- AC-021: Angenommen ein Training am Termin „Krafttraining“ · Dann gibt es keinen Knopf „Termin
  ändern“, und „Übungen“ folgt direkt auf die Chips

**REQ-016 — Zeit mit Komma (SA11-14).** Hinweise zu Zeiten nennen die Schreibweise des Ziffernblocks:
„Zeit wie 28,30 oder 1,28,30“, im Satz „Zeit wie 1,30 oder 1,28,30, bis 24 h“.

- AC-022: Angenommen das Feld „Zeit“ · Wenn ich „1,5“ eingebe · Dann heißt der Hinweis „Zeit wie
  28,30 oder 1,28,30“

**REQ-017 — Erfassungsart vorgewählt (SA11-15).** „Übung anlegen“ wählt „Gewicht × Wdh.“ vor wie die
Übungsauswahl; „Anlegen“ geht nach dem Namen.

- AC-023: Angenommen „Übung anlegen“ · Wenn ich nur einen Namen tippe · Dann ist „Anlegen“ aktiv

**REQ-018 — Avatar in Sportfarbe (SA11-19).** In Sport zeigt mein Avatar (Seitenleiste, Kopf) meine
Sport-Personenfarbe, nicht die des Haushalts.

- AC-024: Angenommen Enrico ist in Sport grün · Dann ist sein Avatar in Sport grün, in Zuhause blau

**REQ-019 — Startbild wie im Haushalt (SH11-18).** Das Manifest von Sport nennt die helle
Grundfarbe und `color_scheme_dark` mit der dunklen, wie das des Haushalts.

- AC-025: Angenommen das Sport-Manifest · Dann ist `background_color` „#F2F2EE“ und
  `color_scheme_dark.background_color` „#0E1013“

## Entscheidungen

1. SH11-08: Ein fester Platz heißt unten (`place: 'bottom'`), wie Spec 0154 (R-10) es für „Mit KI
   ausfüllen“ schon festgelegt hat: in Daumennähe für „Rückgängig“, nie über Titel oder Kopf.
   Damit ist auch SA11-18 („über dem Titel“) für Sport gelöst; `packages/ui` ändert sich nicht.
2. SA11-18: „Seitenwechsel“ betrifft nur Hinweise, deren Knopf eine Seite öffnet („Öffnen“).
   „Rückgängig“ nach dem Löschen muss den Seitenwechsel überleben und bleibt.
3. SH11-09: Die Person steht im Hinweis, sobald das Training gemeinsam ist, auch im Filter einer
   Person und bei mir selbst.
4. SH11-01: Ersetzt Spec 0154, AC-017 („Ausgewählt“ über den Treffern).
5. SA11-05: Ersetzt Spec 0170, Entscheidung 15 (bei mehreren fremden Terminen keine Vorwahl).
6. SA11-13: „Termin ändern“ entfällt, der Tag-Chip öffnet dasselbe Fenster. e2e
   `rundgang-sport-0158.spec.ts` (Z. 115) tippt `workout-calendar-change`: vor dem Release auf
   `workout-page-day` umstellen (eingetragen in `tmp/ux-review-11/E2E-VOR-RELEASE.md`).
7. SA11-15: Ersetzt Spec 0130, AC-015, Teil „keine Erfassungsart gewählt“.
8. SH11-15: Den Tipp-Banner blendet die Ansicht aus, die ohnehin `useDarkBrowserChrome` setzt.
9. SA11-19: In Sport nimmt der Avatar den hellen Wert der Personenfarbe (weiße Schrift bleibt
   lesbar, auch im Dunkelmodus).
10. Grenze SH11-15: Die Tastatur in „Im Studio“ bleibt hell, solange das iPhone hell ist. Safari
    richtet sie nach dem System, nicht nach `color-scheme: dark` der Seite (im Simulator geprüft).
11. SH11-18: Ersetzt Spec 0110, AC-019, Teil „`background_color` dunkel“ (Test angepasst).
12. Grenze SH11-18: Das Startbild lässt sich nur auf einem echten iPhone prüfen (installierte PWA,
    Kaltstart); der Simulator zeigt beim Kaltstart kurz Schwarz.

## Umsetzung

- [x] 1. Quelltext-Tests rot: Tastatur, `focusAfterChange`, `discardFirst`, Hinweise, Manifest
      (AC-001 bis AC-013, AC-025)
- [x] 2. Core-Tests rot: Treffer-Reihenfolge, letzte Sportart, Termin-Vorwahl, Tage-Chips,
      Zeit-Hinweise, Start-Vorwahl halten (AC-006, AC-014 bis AC-017, AC-019, AC-020, AC-022)
- [x] 3. Umsetzung REQ-001 bis REQ-019
- [x] 4. Simulator (Safari, hell und dunkel) und Playwright Desktop/Handy
- [x] Nachweis: `pnpm format:check && pnpm check` grün

### Nachweis (22.12.2026)

- Rot zuerst: Core `review-0200.test.ts` 11 von 12 rot, Quelltext-Tests `sport-0200.test.mjs` und
  Manifest-Test 10 rot (Logs in `tmp/ux-review-11/fix-0200/red/`). Danach grün: Core 198 Dateien,
  4036 Tests; App-Quelltext-Tests 63/63.
- Playwright (Dev-Server Sport, Desktop hell, Handy dunkel): Termin vorgewählt, Rückfrage beim
  Schließen des Start-Blatts und der Übungsauswahl, Treffer vor „Ausgewählt“, kein „Termin ändern“,
  Hinweis „Öffnen“ unten und nach dem Zurück weg, gemeinsames Training einmal, Avatar grün,
  Kalender-Zeile unter den Übungen, Krafttraining als meine letzte Sportart vorgewählt, keine
  Konsolenfehler.
- iPhone-Simulator (Safari, hell und dunkel): Lange drücken öffnet die Satz-Maske mit Cursor und
  Ziffernblock; „übernehmen“ lässt Cursor und Tastatur stehen; Notiz mit Vorschlagsleiste; ✨ mit
  Cursor und Tastatur; „Im Studio“ dunkel, Tastatur hell (Entscheidung 10); Rückfrage beim Verwerfen
  der Satz-Maske; Start-Blatt dunkel mit Vorwahl, Termin vor „An diesem Tag“.
