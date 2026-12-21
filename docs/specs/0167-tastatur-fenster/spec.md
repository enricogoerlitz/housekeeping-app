---
status: umgesetzt
datum: 2026-12-21
---

# 0167 — Tastatur in Fenstern

**Quelle:** UX-Review 5 (`tmp/ux-review-5/`), Paket 0167: `code.md` F-02, F-03, F-04, F-05, F-08,
F-09, Dubletten D-01, D-04, D-05, D-06 und der Skill-Entwurf (§4); `tastatur-fenster.md` TF-01 bis
TF-08, TF-13, TF-15 bis TF-18, TF-20; nachgereicht TF-09 (aus 0169), aus 0170 SP-07 (Fokusfalle bei Fenstern aus
einem Menü) und aus 0171 TF-14 / BL-16 (Fensterkopf). Enrico hat am 21.12.2026 alle „sollte“ und Nice-to-have
freigegeben. **Kritischer Pfad:** nein (Bedienung, keine Daten).

## Ziel

Fenster und iPhone-Tastatur bewegen sich zusammen: Ein Fenster springt nicht, steht nicht über
leerer Fläche und verdeckt sein Feld nicht. Ein Feld, das im offenen Fenster erscheint, hat den
Cursor, und nie gibt es einen Cursor ohne Tastatur. Die zwei stillen Fallen, die das immer wieder
brachten, sind zentral abgesichert und in einem Skill beschrieben.

## Nicht-Ziele

- Sport (Spec 0170, auch F-01, F-06, F-07, `goal-sheet.tsx`, `catalog-pages.tsx`), Tastatur auf
  Seiten und im Agent-Chat (0168), Wischen und Navigation (0169), Texte und Logik (0171).
- Kein `opensKeyboard` an `Button`/`ListRow`/`Menu` (code.md F-04, Vorschlag B): erst, wenn die
  zentrale Absicherung nicht reicht.
- Das Anhalten von Safari, während iOS die Tastatur holt (~100–170 ms ohne Bild), bleibt: es lässt
  sich nicht abschalten, nur danach ohne Sprung aufholen.

## Anforderungen

### Fokus und Tastatur (die zwei Fallen)

**REQ-001 — `autoFocus` im schon offenen Fenster.** Ein Feld mit `autoFocus`, das erst im offenen
Fenster erscheint (zweiter Schritt, „Menge“, „Zur Suche“), bekommt den Cursor; am iPhone mit
Tastatur, und nie Cursor ohne Tastatur. Quelle: F-02, F-04, TF-20. Offline: offline vollständig.

- AC-001: Angenommen ein offenes Fenster am Computer · Wenn ein Feld mit `autoFocus` darin
  erscheint · Dann hat es den Cursor
- AC-002: Angenommen ein offenes Fenster am iPhone, ein Feld hat den Cursor · Wenn ein Feld mit
  `autoFocus` erscheint · Dann wandert der Cursor dorthin, die Tastatur bleibt
- AC-003: Angenommen ein offenes Fenster am iPhone ohne Tastatur · Wenn ein Feld mit `autoFocus`
  ohne `focusAfterChange` erscheint · Dann bekommt es keinen Cursor, und in der Entwicklung meldet
  die Konsole „use focusAfterChange“
- AC-004: Angenommen „Was soll auf die Liste?“, „Hinzufügen“ im Kalender · Wenn ich „Rezept
  wählen …“, „Menge“, „Freitext eintragen“ oder „Zur Suche“ tippe · Dann hat das neue Feld Cursor
  und Tastatur im selben Tipp

**REQ-002 — Fenster mit `autoFocus` ohne Tastatur im Tipp.** Öffnet am iPhone ein Fenster mit
`autoFocus`, ohne dass der Tipp `openKeyboardNow()` rief, öffnet es ruhig (kein Cursor) und meldet
das in der Entwicklung. Quelle: F-03, F-04. Offline: offline vollständig.

- AC-005: Angenommen iPhone, ein Tipp ohne `openKeyboardNow()` · Wenn ein Fenster mit
  `autoFocus`-Feld öffnet · Dann hat kein Feld den Cursor, und die Konsole nennt den Fenstertitel
- AC-006: Angenommen ein Artikel-Entwurf im KI-Agent · Wenn ich „Bearbeiten“ tippe · Dann öffnet
  „Artikel anlegen“ ohne Cursor; ohne Entwurf (von Hand) mit Cursor und Tastatur

**REQ-003 — „Weiter bearbeiten“ gibt das Feld zurück.** Nach „Weiter bearbeiten“ in „Änderungen
verwerfen?“ hat das Feld, in dem ich schrieb, wieder Cursor und Tastatur. Quelle: TF-17.
Offline: offline vollständig.

- AC-007: Angenommen ich schrieb in einem Fenster und tippte „Abbrechen“ · Wenn ich „Weiter
  bearbeiten“ tippe · Dann hat dasselbe Feld den Cursor; ohne offene Tastatur vorher bleibt es ruhig

### Fenster und Tastatur bewegen sich zusammen

**REQ-004 — Einfahrt mit der Tastatur ohne Sprung.** Ein Fenster, das mit der Tastatur des Tipps
einfährt, bewegt sich in keinem gezeichneten Bild um mehr als 80 pt. Quelle: TF-01. Offline: entfällt.

- AC-008: Angenommen „Aktivität anlegen“ fährt mit der Tastatur ein und Safari zeichnet nach einer
  Pause wieder · Wenn das nächste Bild kommt · Dann ist das Fenster höchstens 80 pt weiter

**REQ-005 — Tastatur geht, das Fenster folgt sofort.** Geht die Tastatur (Chip, „Speichern“,
„Anlegen“ bei offener Tastatur), sinkt das Fenster im selben Zug auf seinen Platz; es steht nie über
leerer Fläche und ist nie unten abgeschnitten. Quelle: TF-02, TF-03, TF-06. Offline: entfällt.

- AC-009: Angenommen ein Fenster auf der Tastatur · Wenn das Feld den Cursor verliert · Dann steht
  das Fenster ohne Tastatur, bevor die Seite dahinter neu zeichnet
- AC-010: Angenommen „Aktivität anlegen“ mit offener Tastatur · Wenn ich einen Art-Chip tippe ·
  Dann ist er beim ersten Tipp gewählt

**REQ-006 — Rückfrage über offener Tastatur kommt von unten.** „Änderungen verwerfen?“ über einer
offenen Tastatur fährt ruhig unten ein, nie erst auf den Platz der gehenden Tastatur; das Fenster
darunter taucht nicht ab. Quelle: TF-04 (R-22). Offline: entfällt.

- AC-011: Angenommen ein Fenster mit Entwurf und offener Tastatur · Wenn ich „Abbrechen“ tippe ·
  Dann steht die Rückfrage am unteren Rand, nie auf Tastaturhöhe

**REQ-007 — Tiefes Fenster, Feld angetippt.** In einem hohen Fenster ohne Tastatur gleitet das
angetippte Feld mit der Tastatur hoch; kein Bild bewegt es um mehr als 80 pt. Quelle: TF-05 (V-15).
Offline: entfällt.

- AC-012: Angenommen „Schritt anlegen“ ohne Tastatur · Wenn ich ins Textfeld tippe und Safari nach
  der Pause wieder zeichnet · Dann rückt der Inhalt je Bild höchstens 80 pt

**REQ-008 — Knöpfe am Kommentar bleiben sichtbar.** Öffnet „Kommentar“ im Eintragsfenster, sind
Feld und „Abbrechen“/„Speichern“ über der Tastatur ganz zu sehen. Quelle: TF-07. Offline: entfällt.

- AC-013: Angenommen ein Feld mit Knöpfen darunter, als Gruppe markiert · Wenn die Tastatur es
  aufdeckt · Dann liegt die ganze Gruppe im sichtbaren Bereich

**REQ-009 — Cursor nur im Feld.** Solange ein Feld mit dem Cursor zu seinem Platz gleitet, zeigt
Safari keinen Cursor daneben. Quelle: TF-08 (R-23). Offline: entfällt.

- AC-014: Angenommen ein angetipptes Feld wird aufgedeckt · Wenn der Inhalt dafür gleitet · Dann ist
  der Cursor währenddessen unsichtbar und danach wieder da

### Gehen und Kommen

**REQ-010 — Ziehen mit Entwurf.** Gezogen mit Entwurf federt das Fenster zurück, sobald die
Rückfrage kommt, statt erst ganz hinauszufahren. Quelle: TF-13. Offline: entfällt.

- AC-015: Angenommen ein Fenster, dessen Seite beim Schließen fragt · Wenn ich es wegziehe ·
  Dann hält es an, sobald die Rückfrage öffnet, und federt zurück

**REQ-011 — Inhalt bleibt beim Gehen.** Ein Fenster zeigt beim Hinausfahren, was es zuletzt zeigte;
geleerte Felder oder neue Zeilen erscheinen nicht mehr darin. Quelle: TF-15. Offline: entfällt.

- AC-016: Angenommen „Anlegen“ leert das Formular und schließt das Fenster · Wenn es hinausfährt ·
  Dann zeigt es den getippten Text bis zuletzt

**REQ-012 — Meldung an einem Platz.** Eine Meldung, die beim Schließen eines Fensters kommt,
erscheint erst, wenn es weg ist, und an ihrem endgültigen Platz. Quelle: TF-16. Offline: entfällt.

- AC-017: Angenommen „Anlegen“ zeigt „… angelegt“ und schließt das Fenster · Wenn das Fenster
  hinausfährt · Dann ist die Meldung unsichtbar und erscheint danach dort, wo sie bleibt

**REQ-013 — Eingabezeile bleibt beim Fenster-Öffnen.** Öffnet ein Fenster mit der Tastatur des
Tipps, steigt eine schwebende Eingabezeile der Seite nicht vorher mit. Quelle: TF-18. Offline: entfällt.

- AC-018: Angenommen der Agent-Chat mit seiner Eingabezeile · Wenn „Als Prompt speichern“ mit
  Tastatur öffnet · Dann steigt die Eingabezeile nicht über das einfahrende Fenster

**REQ-014 — Agent-Fenster ist ein `Sheet`.** Rezept, Restaurant oder Aktivität aus dem Chat öffnen am
Handy im zentralen Fenster (fast ganze Höhe), mit Ziehen, Tastatur und Rückweg an dieselbe Stelle.
Quelle: F-05. Offline: offline lesend (wie die Einträge).

- AC-019: Angenommen ein Rezept-Treffer im Chat am Handy · Wenn ich ihn öffne und schließe · Dann ist
  es das Fenster `agent-open-window` (Sheet), und der Chat steht an derselben Stelle

**REQ-016 — Fenster aus einem Menü bleibt oben.** Öffnet ein Fenster ohne Textfeld aus einem Menü
(der Fokus liegt wieder auf „⋯“), nimmt das Fenster selbst den Fokus; die Fokusfalle von
react-native-web springt nicht ans letzte Element und rollt den Inhalt nicht ans Ende. Quelle: 0170
SP-07 (dort nur für das Zirkel-Fenster gelöst). Offline: entfällt.

- AC-021: Angenommen ein Menü gibt den Fokus an „⋯“ zurück · Wenn daraus ein Fenster ohne Textfeld
  öffnet · Dann liegt der Fokus auf dem Fenster selbst und sein Inhalt steht oben

**REQ-017 — Ruhiger Fensterkopf.** Der Titel steht in der Mitte des Kopfes; passt er dort nicht
neben den breiteren Knopf, steht er in eigener Zeile darunter und bleibt dort, solange das Fenster
denselben Titel zeigt. Quelle: 0171 TF-14 („Einplanen“: ein Chip verschob den Kopf), BL-16
(wechselnde Zahl in „10 übernehmen“). Offline: entfällt.

- AC-022: Angenommen das Fenster „Einplanen“ mit „Abbrechen“ und einem breiteren rechten Knopf ·
  Wenn der Titel in der Mitte nicht passt · Dann steht er darunter und bleibt dort, auch wenn ein
  Chip den Knopf wieder kürzer macht (Und passt er, steht er in der Mitte des Kopfes)

**REQ-018 — Schritt zurück mit Tastatur.** Geht ein Fenster mit offener Tastatur einen Schritt
zurück, beginnt der Schritt oben und gleitet herein wie ohne Tastatur; er gleitet nicht von der
Stelle, an der das Feld des anderen Schritts stand. Quelle: TF-09 („Serie bearbeiten“ › „Zurück“:
Übersicht blass und verschoben, dann Schnitt). Offline: entfällt.

- AC-023: Angenommen „Serie bearbeiten“ mit dem Cursor in „Zusatz“, nach unten gerollt · Wenn ich
  „Zurück“ tippe · Dann steht die Übersicht oben, und wenn die Tastatur geht, gleitet nichts nach

### Aufräumen ohne Verhaltensänderung

**REQ-015 — Code und Skill.** Kein `scrollIntoView` neben dem Aufdecken (F-08); Fenstertausch im
Agent mit `handOverWindow` (F-09); Fenster-Zeiten aus
einem Modul (D-04); `InlineField.autoFocus` weg (D-05); direkte `ConfirmDialog` → `confirmFirst`, wo
kein eigener Zustand nötig ist (D-06); Skill `mobile-sheets-keyboard`. Quelle: code.md. Offline: entfällt.

- AC-020: Angenommen die bestehenden Tests · Wenn die Aufräumarbeiten drin sind · Dann laufen sie
  unverändert grün

## Entscheidungen

1. Zentral statt an jedem Aufrufer (code.md F-04, Vorschlag A): `Sheet` fokussiert späte
   `autoFocus`-Anmeldungen. Am iPhone nur, wenn schon ein Textfeld den Cursor hat; sonst bräuchte
   es einen Tipp, und der muss `focusAfterChange` rufen (Fokus außerhalb des Tipps gibt iOS keine
   Tastatur, 0117 Entsch. 7). Darum ziehen die Aufrufer von F-02 trotzdem `focusAfterChange` nach.
2. Die Prüfung „Tipp ohne `openKeyboardNow`“ gilt nur bei grobem Zeiger (Touch); Fenster mit
   `autoFocus={finePointer}` (Märkte) melden sich am Computer nicht.
3. Höchstens 80 pt je gezeichnetem Bild: bei 60 Bildern/s ist das die Geschwindigkeit einer normalen
   Einfahrt; nach Safaris Pause holt das Fenster in Schritten auf statt in einem Satz. Gemessen
   (21.12., „Aktivität anlegen“): 474 → 208 pt in einem Bild.
4. Das Fenster rendert sofort, wenn die Tastatur geht (eigene Anmeldung an `onKeyboardLayout`); die
   Seite dahinter wartet weiter 200 ms (0117 REQ-011). Gemessen: Fenster stand 230 ms unverändert
   auf Tastaturhöhe.
5. Eine Rückfrage, die öffnet, während kein Feld mehr den Cursor hat, nimmt die Tastatur als
   gehend (`keyboardLeaving`), statt sich auf sie zu setzen.
6. Ein Fenster rendert beim Gehen seinen letzten sichtbaren Inhalt (Titel, Aktionen, Schritt,
   Kinder); was die Seite beim Schließen leert, sieht man nicht mehr.
7. Agent-Fenster: `Sheet` mit `phoneShare` 0,94 und `suspended`, solange eine Seite darüber steht
   (statt es auszublenden); Titel ist die Art („Rezept“, „Restaurant“, „Aktivität“).
8. Das Fenster gleitet auf die gemeldete Tastatur nur noch nach Bildern (`glide` mit `distance`),
   nicht mehr per CSS-Übergang: der lief während Safaris Pause weiter und sprang danach. Ersetzt die
   CSS-Gleitung aus 0044 REQ-002 / 0091 REQ-015; die Tests 0117 AC-007 und B-02 prüfen jetzt „kein
   CSS-Übergang“. Ebenso gleitet der Inhalt einer Seite oder eines hohen Fensters zum angetippten
   Feld nach Bildern (`glideFrom`, je Bild höchstens 80 pt).
9. Schließt ein Fenster mit offener Tastatur (✕, „Abbrechen“), hört die Seite es noch im Tipp; öffnet
   sie dann eine Rückfrage, bleibt das Fenster stehen (TF-04). Ohne Tastatur bleibt der Ablauf aus
   0090 AC-028.
10. D-01 entfällt: 0169 (REQ-013) hat „Mitteilungen“ → Eintrag inzwischen auf `handOverWindow`
    umgebaut (das Eintragsfenster wächst aus „Mitteilungen“); dort bleibt `afterWindowGone`, wie
    0169 es gebaut hat.
11. Agent-Fenster: der Eintrag lässt sein eigenes ✕ weg (`ClosedByWindow`), es schließt das ✕ des
    Fensters (`agent-open-window-close`); sonst stünden zwei ✕ übereinander.
12. D-06 nur, wo die Rückfrage keinen eigenen Zustand braucht und nichts anderes tut: Feedback
    löschen, Chat löschen (Agent-Verlauf), Packliste übernehmen. Abmelden (außerhalb `AuthGate`),
    Kochen „Nicht eintragen“ (eigene Abbrechen-Aktion) und Mitglied entfernen bleiben; Markt löschen,
    Bereiche und Reise-Fenster blieben aus Zeitgründen unverändert (kein Verhalten betroffen).
13. Die Tastatur-Zeiten (`SHEET_OPEN_MS`, `HANDOVER_MS`) stehen in `sheet-timing.ts`; Feld und
    Knöpfe markiert `FIELD_WITH_ACTIONS` (`dataSet.fieldActions`), genutzt am Kommentarfeld.

14. REQ-016 zentral im `Sheet`: hat beim Öffnen weder ein Textfeld noch etwas im Fenster den
    Fokus und meldet sich kein `autoFocus`, fokussiert das Fenster sein Panel (`tabIndex -1`,
    `preventScroll`). Dann findet die Falle den Fokus im Fenster und lässt ihn. Die lokale Lösung im
    Zirkel-Fenster (0170) bleibt, sie ist jetzt doppelt, aber harmlos.
15. REQ-017: Der Titel wird mittig gesetzt (die schmalere Seite wird auf die breitere aufgefüllt),
    also braucht er auf beiden Seiten so viel Platz wie der breitere Knopf (`titleOnOwnLine` mit
    `centred`). Einmal darunter, bleibt er dort bis zu einem neuen Titel (`useTitleFit` mit
    `keepBelow`): höchstens ein Wechsel je Titel statt Hin und Her. BL-16 „Kopf ohne Titel“: „Was
    brauchst du wirklich?“ ist zu lang für die Mitte, steht also gewollt darunter; „schon auf der
    Liste“ trotzdem angehakt ist Logik (0171).

16. REQ-018: Ein neuer Schritt beginnt oben (wie ein neuer Eintrag, 0107 REQ-005), und die beim
    Tippen gemerkte Rollstelle (0091 N-17) gilt nur für den Schritt, in dem getippt wurde: Sie
    ließ die Übersicht vom Platz des Felds „Zusatz“ hergleiten, bis die Tastatur weg war.
17. Zusammenführung mit 0168: Der Inhalt gleitet weiter nach Bildern (Entsch. 8); 0168s Zeiten
    bleiben (Heben 300 ms ab dem zweiten Bild, AC-016; Sinken 100 ms `ease-out`, AC-006). Deren
    Tests prüfen jetzt die Bild-Gleitung statt einer CSS-Animation, ebenso 0117 AC-010 mit der
    gezeichneten Verschiebung.

## Daten

Entfällt: nur Bedienung, keine Daten, kein Schema.

## Umsetzung

- [x] 1. `Sheet`: späte `autoFocus`-Anmeldung, Touch-Regel, Dev-Meldung (AC-001 – AC-003, AC-005)
- [x] 2. Aufrufer: `pantry-check-sheet`, `list-picker`, `add-entry-*`, `new-article-sheet` (AC-004, AC-006)
- [x] 3. „Weiter bearbeiten“ gibt das Feld zurück (AC-007)
- [x] 4. Einfahrt je Bild begrenzt; Inhalt beim Antippen je Bild begrenzt (AC-008, AC-012)
- [x] 5. Fenster folgt der gehenden Tastatur sofort; Rückfrage über gehender Tastatur (AC-009 – AC-011)
- [x] 6. Gruppe Feld + Knöpfe; Cursor verborgen beim Gleiten (AC-013, AC-014)
- [x] 7. Ziehen mit Entwurf, Inhalt beim Gehen, Meldung nach dem Fenster, Eingabezeile (AC-015 – AC-018)
- [x] 8. Agent-Fenster als `Sheet` (AC-019)
- [x] 9. Aufräumen D-01, D-04, D-05, D-06 (teilweise, Entsch. 12), F-08, F-09; Skill und AGENTS.md/README (AC-020)
- [x] 10. iPhone-Simulator hell und dunkel, TF-Abläufe 3× gemessen (Lücken unter „Offen“)
- [x] 11. Fenster aus einem Menü nimmt selbst den Fokus (AC-021)
- [x] 12. Fensterkopf: Titel mittig, darunter bleibt darunter (AC-022)
- [x] 13. Schritt zurück mit Tastatur beginnt oben (AC-023)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot zuerst:** 19 neue/angepasste Tests in `packages/ui` rot (`tmp/ux-review-5/fix-0167/red-ui.txt`:
  19 failed | 81 passed), danach grün. Neu: `sheet-keyboard.test.tsx` (AC-001 – AC-003, AC-005,
  AC-007, AC-009, AC-011, AC-012, AC-015 – AC-017), `keyboard.test.tsx` (AC-012 – AC-014),
  `keyboard-glide.test.tsx` (AC-018), `glide.test.ts` (AC-008, AC-012), `overlay-transitions.test.tsx`
  (AC-008, AC-011). Nachgereicht rot, dann grün (`red-ac021-022.txt`): AC-021 – AC-023 in
  `sheet-keyboard.test.tsx`, `title-fit.test.ts`, `use-title-fit.test.tsx`. AC-020: alle 2447 Tests
  in `packages/ui` grün, Abdeckung ui 96 %.
- **iPhone-Simulator** (Bild für Bild mit einer Messsonde, nur lokal; Aufnahmen in
  `tmp/ux-review-5/fix-0167/`):

  | Ablauf                                   | vorher                                            | nachher (3×)                                               |
  | ---------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------- |
  | TF-01 „Aktivität anlegen“ fährt ein      | 266 pt in einem Bild                              | höchstens 80 pt je Bild, 3/3 hell, 3/3 dunkel              |
  | „Schritt anlegen“ fährt ein              | 247 pt                                            | höchstens 80 pt                                            |
  | TF-05 Feld in „Schritt anlegen“ antippen | 113–310 pt                                        | 73 / 80 / 79 pt                                            |
  | TF-03 Chip bei offener Tastatur          | Fenster 230 ms auf Tastaturhöhe                   | nach 13 ms unten, gleitet                                  |
  | TF-04 „Abbrechen“ mit Entwurf            | Rückfrage in der Mitte, Satz ~190 pt              | unten, Fenster darunter steht                              |
  | TF-17 „Weiter bearbeiten“                | Tastatur weg                                      | Feld und Tastatur zurück, Fenster ±2 pt                    |
  | TF-08 Cursor beim Gleiten                | 3–6 Bilder neben dem Feld                         | verborgen, nach ~350 ms Ruhe zurück                        |
  | TF-02 „Anlegen“ mit Tastatur             | Stand 0,1–0,25 s über leerer Fläche, Satz ~440 pt | keine leere Fläche; ein Schritt ~150 pt nach Safaris Pause |

- **Nachgereicht im Simulator** (`r3`–`r13`): „Einplanen“ (Aktivität hell, Rezept dunkel) mit
  langem Knopf: Titel darunter; Chip „Ohne Tag vormerken“ macht den Knopf kurz, der Titel bleibt
  darunter. „Aktivität bearbeiten“ steht mittig im Kopf. „Zu Sammlung hinzufügen“ aus ⋯ öffnet
  oben, ohne Fokusrahmen. TF-09 (`v/tf09*`, hell 1×, dunkel 2×, Serie danach gelöscht): nach
  „Zurück“ mit Tastatur steht die Übersicht oben und gleitet in ~100 ms herein; vorher blass und
  verschoben 0,4–0,5 s an falscher Rollstelle.
- **Offen:** TF-06 „Sonstiges“: der Tipp direkt über Safaris schwebender Adresszeile erreicht die
  Seite nicht (kein `touchstart`), Safari schließt nur die Tastatur; in der App nicht lösbar. Andere
  Chips („Kultur“) sind beim ersten Tipp gewählt. TF-02: das Hinausfahren läuft auf dem Compositor
  (0116 REQ-002) und holt nach Safaris Pause einen Schritt auf. Die Rückfrage selbst fährt nach der
  Tastatur-Pause in einem Schritt ein (REQ-004 gilt nur für Fenster mit der Tastatur des Tipps).
  Nicht im Simulator geprüft: TF-07 (ein Stern schriebe eine Bewertung in die geteilte DB; AC-013 als
  Test), Agent-Fenster (braucht Antworten des Agents; e2e 0075/0078/0088 angepasst), „Menge“ und
  „Rezept wählen …“ im Vorratscheck.
