---
status: umgesetzt
datum: 2026-12-23
---

# 0212 — Tastatur-Reste (Review 14)

**Quelle:** Review 14 (`tmp/ux-review-14/tastatur-regression.md`): T14-01, T14-02, T14-03 (sollte);
T14-04 bis T14-08 (nice-to-have). Enrico hat alle Befunde freigegeben. **Kritischer Pfad:** ja,
Anmeldung und Löschen (REQ-008, REQ-009: Ausweg „Abmelden und Gerätedaten löschen“ aus einem
hängenden Laden). Sonst ändert sich nur, wann die Tastatur-Engine Bewegungen startet und wie weit
ein Fenster seinen Inhalt zeigt; keine Daten, kein Sync.

## Ziel

„Was fehlt?“ gleitet auf dem iPhone auch dann mit der Tastatur, wenn das Telefon beim Tippen
gerade rechnet; das Feld verschwindet in keinem Bild unter ihr. Zähler in Fenstern lassen die
Tastatur stehen, ein Fenster zeigt seinen Inhalt, während es mit der Tastatur hochfährt, und
bleibt nach einer Rückfrage ganz. Hängt das Laden der Gerätedaten für immer, gibt es einen Ausweg.

## Nicht-Ziele

- Keine e2e-Tests (Auftrag), keine Migration, kein neuer Lese- oder Schreibweg.
- Sport bleibt unberührt.
- T14-04 und T14-07 bleiben, wie sie sind (Grenzen, Entscheidungen 7 und 8).
- Die erste Tastatur einer frisch installierten App bleibt ohne Vorhersage (Spec 0179, D-02; Spec
  0207, Nicht-Ziele), auch die erste „nicht erste“ danach, bis ein Wert gelernt ist.

## Schon erledigt

- Vorhersage ab dem Tippen: Spec 0179; erste Tastatur nach dem Laden eigens gelernt: Spec 0185;
  zu spät vorhergesagte Bewegung startet mit der Meldung: Spec 0207, REQ-001.
- Hohe Fenster fahren mit der vorhergesagten Tastatur hoch: Spec 0184, REQ-001.
- Ausweg bei gescheitertem Laden: Spec 0209, REQ-006.

## Anforderungen

### „Was fehlt?“ (T14-01, T14-07)

**REQ-001 — Die Vorhersage zählt ab dem Ende des Tipps.** Rechnet die App nach dem Tippen lange
(Liste neu zeichnen, Last), startet WebKit das Gleiten erst danach – und iOS die Tastatur auch. Die
Engine verschiebt die vorhergesagte Bewegung um die Dauer dieser Aufgabe und lernt die Verzögerung
ab ihrem Ende, nicht ab dem Fokus. Offline: offline vollständig.

- AC-001: Angenommen gelernt sind 110 ms · Wenn die Aufgabe des Tipps 150 ms dauert · Dann startet
  die Bewegung 150 ms später als vorhergesagt Und gelernt wird 110 ms, nicht 260 ms
- AC-002: Angenommen ein schneller Tipp · Dann bleibt die Vorhersage, wie sie war
- AC-003: Angenommen die Liste · Dann gilt zugleich B1–B11 aus Spec 0207, AC-004, am Ende gemessen

### Zähler in Fenstern (T14-02)

**REQ-003 — Portionen beim Anlegen eines Rezepts sind ein Stepper.** Kalender › Hinzufügen ›
„als Rezept anlegen“: „+“ und „−“ bei Portionen lassen Cursor und Tastatur im Titel (Skill
`mobile-sheets-keyboard`, Regel 8). Offline: wie das Fenster (Anlegen nur online).

- AC-004: Angenommen „Rezept anlegen“ mit offener Tastatur · Wenn ich bei Portionen „+“ tippe ·
  Dann steigt die Zahl Und Cursor und Tastatur bleiben im Titel

### Fenster und Tastatur (T14-03, T14-05, T14-06)

**REQ-004 — Ein hohes Fenster zeigt seinen Inhalt, während es hochfährt.** Fährt ein hohes Fenster
mit der vorhergesagten Tastatur hoch (Spec 0184), reicht sein Inhalt bis zur Ankunft der Tastatur
bis zu seinem Ruheboden; erst dann endet er an der Tastatur. Offline: offline vollständig.

- AC-005: Angenommen ein Kalendereintrag · Wenn ich „Zusatz“ antippe · Dann ist der Inhalt unter
  „Gäste“ in keinem Bild leer Und das Fenster steht wie bisher beim Tipp auf der kommenden Tastatur

**REQ-005 — Kein abgelöster Cursor beim Übergeben der Tastatur.** Nimmt das Feld eines Fensters die
Tastatur des Tipps (`openKeyboardNow`) und fährt das Fenster noch, ist sein Cursor verborgen, bis
es steht; danach wird er neu gezeichnet. Offline: offline vollständig.

- AC-006: Angenommen „Haushalt umbenennen“ · Wenn das Fenster mit der Tastatur aufgeht · Dann steht
  kein Cursor über dem Seitenkopf Und sobald das Fenster steht, blinkt er im Feld

**REQ-006 — Ein Fenster hinter einer Rückfrage bleibt ganz.** Ein Fenster, das mit der Tastatur
aufging (Höhe in Ruhe unbekannt), nimmt beim Erscheinen der Rückfrage seine Ruhehöhe aus dem, was
es gerade zeigt und verbirgt. Offline: offline vollständig.

- AC-007: Angenommen „Aufgabe anlegen“ mit Getipptem · Wenn ich „Abbrechen“ tippe und die Rückfrage
  kommt · Dann ist das Fenster dahinter nicht auf Tastaturhöhe beschnitten

### Startbild (T14-08)

**REQ-008 — Ein Laden, das hängt, bietet den Ausweg.** Lädt die App nach 30 s noch immer, sagt das
Startbild „Lädt immer noch … Hilft „Neu laden“ nicht, schließe Safari bzw. die App ganz und öffne
sie neu.“ und zeigt „Abmelden und Gerätedaten löschen“ (mit der Rückfrage aus Spec 0209). „Neu
laden“ lädt die Seite neu. Offline: offline vollständig.

- AC-008: Angenommen das Laden hängt · Dann steht nach 10 s „Lädt noch …“ ohne Ausweg Und nach 30 s
  der Text oben mit Ausweg Und endet das Laden doch, öffnet die App

**REQ-009 — Der Ausweg hängt nicht am Speicher.** Antwortet der Gerätespeicher beim Ausweg nicht,
meldet die App nach 5 s trotzdem ab, sagt, dass nicht alles gelöscht wurde, und löscht beim
nächsten Start erneut; auch dieses erneute Löschen hält den Start höchstens 5 s auf. Ein
gewöhnliches Abmelden wartet weiter, bis gelöscht ist. Offline: offline vollständig.

- AC-009: Angenommen „Lädt immer noch …“ und ein Speicher, der nie antwortet · Wenn ich abmelde ·
  Dann ist nach 5 s die Anmeldung da mit dem Hinweis aus Spec 0093 Und die Markierung zum erneuten
  Löschen ist gesetzt
- AC-010: Angenommen ein gewöhnliches Abmelden und ein Löschen, das 8 s dauert · Dann wartet die App
  Und meldet ohne Hinweis ab
- AC-011: Angenommen die Markierung ist gesetzt und der Speicher antwortet nie · Wenn die App startet
  · Dann geht der Start nach 5 s weiter Und die Markierung bleibt

## Entscheidungen

1. REQ-001: Statt die gleitenden Animationen auf den Tipp zurückzudatieren (Variante a: deckte nie
   zu, lief aber bei wechselnder Last bis 265 pt voraus), verschiebt die Engine die Vorhersage um
   die Dauer der Tipp-Aufgabe (gemessen mit `MessageChannel`) und lässt die Animationen starten,
   wann WebKit sie zeichnet. Von mir entschieden.
2. REQ-004 ersetzt den Abstand unten aus Spec 0184, AC-001 und AC-004 während des Hochfahrens: der
   Inhalt reicht bis zur Ankunft bis zum Ruheboden (Test: 144 px statt 380 px); die Lage des
   Fensters beim Tipp bleibt. Ursache von T14-03 war dieser zu frühe Schnitt, keine Grenze von
   WebKit.
3. REQ-005: Der Cursor wird nach dem Verbergen mit einer Auswahländerung neu gezeichnet: iOS malt
   ihn in der Farbe der letzten Auswahländerung und hätte ihn sonst unsichtbar gelassen (Labor
   23.12., 3/3 ohne, 3/3 mit). Gilt für jedes Verbergen der Engine.
4. REQ-008 ersetzt Spec 0209, AC-010 („Lädt noch …“ ohne Abmelden) für die ersten 30 s; danach gibt
   es den Ausweg auch ohne `failed`. Spec 0203, REQ-003 bleibt: langsames Laden meldet nie von
   selbst ab. 30 s, das Dreifache der Geduld aus Spec 0203: wer so lange wartet, dem hilft weiteres
   Warten nicht mehr. Von mir entschieden.
5. REQ-009: Nur das Abmelden aus einem hängenden oder gescheiterten Laden (`stuck`, `failed`) und
   das erneute Löschen beim Start warten höchstens 5 s; gewöhnliches Abmelden bleibt, wie es war.
   Von mir entschieden.
6. REQ-008: „Neu laden“ ist `location.reload()` und lädt wirklich neu (geprüft). Hängt WebKits
   IndexedDB, trifft der neue Start dieselbe Sperre; nur das Schließen von Safari oder der App hilft,
   darum nennt der Text es (im Simulator so nachgestellt, siehe Nachweis).
7. T14-04 (Schließen mit offener Tastatur: Fenster springt) bleibt: WebKit zeichnet nach dem Tipp
   ≈ 50 ms kein Bild; im ersten Bild danach sind Fenster und Tastatur schon unterwegs (Stand vorher
   3/3, nachher 3/3, Sprung 110–256 pt, gemeinsam sinkend). Das Bild „Fenster steht, dann 590 pt
   Sprung“ des Reviews kam in 0/6 Läufen vor. Grenze.
8. T14-07 (erste Tastatur nach einem Kaltstart von Safari, Feld bis ≈ 300 pt voraus) bleibt: Safari
   meldet sie 536 ms nach dem Fokus und zeichnet bis dahin 460 ms kein Bild; nach dem Tippen ist
   keine Korrektur möglich. Sie später vorherzusagen hieße, jede erste Tastatur nach dem Laden zu
   verdecken (Spec 0185). Warm nach dem Laden: ≤ 48 pt (4/4). Grenze.

## Daten

Entfällt: nichts Neues gelesen oder geschrieben. REQ-009 ändert nur, wie lange der Ausweg auf das
vorhandene Löschen wartet.

## Risiken

| Risiko                                                                                                                 | Gegenmaßnahme                                                                                                                                       | Test                                              |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Ausweg erscheint bei bloß langsamem Laden und löscht noch nicht Gesendetes                                             | Erst nach 30 s; Rückfrage nennt den Verlust (Spec 0209); endet das Laden, öffnet die App                                                            | `auth.test.ts` AC-008 (29 s ohne, 30 s mit)       |
| Abmelden nach Zeitablauf lässt Gerätedaten zurück                                                                      | Sitzung geht trotzdem, Markierung gesetzt, nächster Start löscht erneut; Hinweis auf der Anmeldung                                                  | `auth.test.ts` AC-009                             |
| Gewöhnliches Abmelden bricht ein langsames Löschen ab                                                                  | Zeitgrenze nur aus einem stockenden Laden                                                                                                           | `auth.test.ts` AC-010 (8 s Löschen, kein Hinweis) |
| Ein später endendes Laden öffnet nach dem Abmelden die App                                                             | Unverändert: nur das aktuelle Laden zählt (`current()`)                                                                                             | `auth.test.ts` (Spec 0093, 0203)                  |
| Erneutes Löschen beim Start hängt und sperrt Start und Ausweg                                                          | Höchstens 5 s, Markierung bleibt; ein fremder Cache wird beim Laden ohnehin geleert                                                                 | `auth.test.ts` AC-011                             |
| Löschen läuft nach Zeitablauf weiter und trifft den Cache danach (niedrig, Security-Check)                             | Bleibt: nur bei hängendem Speicher, ohne neues Laden der Seite (Google-Anmeldung lädt neu); Folge ist ein neu geladener Cache, kein fremder Zugriff | –                                                 |
| Markierung ohne Konto löscht später den Cache eines anderen Kontos (niedrig, Security-Check, schon vorher bei Fehlern) | Bleibt: kein Datenleck, der Cache lädt neu vom Server; nur noch nicht Gesendetes aus dem Laden ginge verloren                                       | –                                                 |

## Umsetzung

- [x] 1. UI: Vorhersage ab dem Ende der Tipp-Aufgabe (AC-001, AC-002)
- [x] 2. App: Portionen als `Stepper` (AC-004)
- [x] 3. UI: Fenster zeigt Inhalt bis zum Ruheboden, während es hochfährt (AC-005)
- [x] 4. UI: Cursor beim Übergeben verbergen, danach neu zeichnen (AC-006)
- [x] 5. UI: Ruhehöhe beim Erscheinen der Rückfrage (AC-007)
- [x] 6. API + App: `stuck` nach 30 s mit Ausweg, Zeitgrenze für das Löschen (AC-008 bis AC-011)
- [x] 7. Skill `mobile-sheets-keyboard`: Regel 5 ergänzt
- [x] Nachweis: `pnpm format:check && pnpm check` grün; iPhone-Simulator (Safari und installiert),
      Playwright (Android-Emulation, Desktop), hell und dunkel

## Nachweis

- Rot zuerst: `tmp/ux-review-14/fix-0212/red/` (`ui-task-end`, `app-stepper`, `ui-sheet-ride`,
  `ui-caret`, `ui-caret-redraw`, `ui-under-question`, `api-stuck`, `api-ordinary-signout`, `api-retry-timeout`).
- iPhone-Simulator, Stand vor der Änderung: „Was fehlt?“ unter Last (150 ms) 2/5 verdeckt (117–171
  ms, 110 pt); „Zusatz“ 23 leere Bilder (≈ 255 ms, Fenster beim Tipp auf 348 pt beschnitten);
  „Aufgabe anlegen“ hinter der Rückfrage beschnitten; nach dem Cursor-Fix ohne Neuzeichnen kein
  Cursor im Feld (3/3).
- Grün, AC-003 (B1–B11, Last < 25, Skripte in `tmp/ux-review-14/fix-0212/`):
  - B1 Safari: ohne Last 5/5, mit 150 ms Last 6/6, mit 250 ms 4/4, mit zu spät gelernter
    Verzögerung 4/4, danach ohne Last 4/4 und 4/4 – kein verdecktes Bild (`cover.py`); dunkel 5/5
    und 4/4. Das Feld läuft der gezeichneten Tastatur höchstens ≈ 170 pt voraus.
  - B2 installierte App: 8/8 hell und 4/4 dunkel ohne verdecktes Bild; Kaltstart ab der zweiten
    Tastatur 4/4, nach dem ersten gelernten Wert auch die erste 2/2. Frisch installiert, nichts
    gelernt: die ersten zwei Tastaturen verdeckt (84–235 ms, Nicht-Ziele).
  - B3 „+“ und Vorschlag: Tastatur bleibt, Posten auf der Liste. B4 Ziehen schließt die Tastatur.
  - B5–B8 Android: 21/21 hell, 21/21 dunkel (`android/30-was-fehlt.cjs`).
  - B9–B10 Desktop 1280×800 und 640×400: 5/5 hell, 5/5 dunkel (`desktop/06-was-fehlt-desktop.cjs`).
- AC-004: „Rezept anlegen“ aus dem Kalender: „+“ zweimal, „−“ einmal (2 → 4 → 3), Tastatur und
  Cursor bleiben im Titel.
- AC-005: „Zusatz“ 7/7 hell (Last < 25), 2/2 dunkel ohne leeres Bild (`kz.sh`, `blank.py`); ein Lauf
  unter Last 53 hatte 23 leere Bilder und zählt nicht.
- AC-006: „Haushalt umbenennen“ nach dem Laden 3/3 ohne Cursor über dem Kopf, Cursor danach im Feld
  (ohne Neuzeichnen 3/3 kein Cursor, Entscheidung 3).
- AC-007: „Aufgabe anlegen“ und „Rezept anlegen“ hinter „Änderungen verwerfen?“: Fenster ganz, hell
  und dunkel (vorher auf Tastaturhöhe beschnitten).
- AC-008: Im Simulator nachgestellt (Safari, nachdem die installierte App und andere Tabs dieselbe
  Seite offen hatten): „Lädt noch …“ nach 10 s, „Lädt immer noch …“ mit Ausweg nach 30 s; „Neu laden“
  lädt neu und hängt wieder (2/2); Safari ganz geschlossen und neu geöffnet: die App lädt (1/1).
