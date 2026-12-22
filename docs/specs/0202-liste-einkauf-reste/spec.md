---
status: umgesetzt
datum: 2026-12-22
---

# 0202 — Liste und Einkauf: Reste aus Review 12

**Quelle:** Review 12 (`tmp/ux-review-12/{android-chrome,tastatur-regression,alltag,zwei-personen,barrierefreiheit,offline-einkauf}.md`):
A12-01/T12-01/L12-01, A12-02/L12-02, Z12-01 (sollte); Z12-02, A12-03, L12-06, L12-07, L12-08,
L12-09, Z12-07, Z12-08, Z12-09, Z12-11, Y12-09, O12-04 (nice-to-have). Enrico hat alle Befunde
freigegeben (22.12.). **Kritischer Pfad:** nein. Es ändert sich nur, was angezeigt wird und wann
die App einen vorhandenen Befehl auslöst. „Rückgängig“ am Doppel-Hinweis löscht den eigenen
Eintrag über den vorhandenen Löschweg des Kalenders (gleiche Rechte, gleiche Warteschlange).

## Ziel

„Was fehlt?“ lässt sich auf iPhone und Android wieder antippen und tippen. Zeilen mit zwei
Gerichten bleiben einzeilig bei Menge und Knöpfen. Wer im Laden steht, sieht nach „Der Einkauf
wurde beendet.“ keine Knöpfe mehr, die einen laufenden Einkauf voraussetzen. Kleinere Reste
(Zahlen, Wörter, Namen, Datum, Doppelungen) passen zusammen.

## Nicht-Ziele

- Keine neue Daten- oder Sync-Logik, keine Migration, keine e2e-Tests (Auftrag).
- Kein Umbau des „Sammel-Fensters“ (`useCheckWindow`), das auch Aufgaben und Packen nutzen.
- Sport bleibt unberührt.

## Anforderungen

### Liste

**REQ-001 — „Was fehlt?“ behält die Tastatur (A12-01, T12-01, L12-01; Rückschritt aus 0194).**
Ob die Liste als „kurzes Fenster“ gilt (Spec 0194, REQ-015), entscheidet die Höhe ohne Tastatur:
die Höhe der Seite (nicht des sichtbaren Ausschnitts), und solange ein Feld den Cursor hat, die
höchste bei gleicher Breite. Offline: offline vollständig.

- AC-001: Angenommen ein Android-Telefon 360×740 · Wenn ich „Was fehlt?“ antippe Und die Tastatur
  das Fenster auf 440 px verkleinert · Dann behält das Feld den Cursor Und steht über der Tastatur
- AC-002: Angenommen iPhone Safari oder installierte App · Wenn ich „Was fehlt?“ antippe · Dann kommt
  die Tastatur Und bleibt, ich kann „2 Käse“ tippen
- AC-003: Angenommen `/liste` am Desktop bei 640×400 (200 % Zoom) · Dann scrollt „Was fehlt?“ mit
  der Liste wie in Spec 0194, AC-028

**REQ-002 — Herkunft verbreitert die Namensspalte nicht (A12-02, L12-02; Rückschritt aus 0197).**
Eine einzeilig gekürzte Zeile unter dem Namen (Herkunft, Beschreibung eines Vorschlags) zählt
nicht zur Mindestbreite der Namensspalte; sie füllt die Spalte und endet mit „…“. Menge und Knöpfe
rutschen nur in eine zweite Zeile, wenn ein Wort des Namens nicht mehr passt. Offline: vollständig.

- AC-004: Angenommen ein Posten „für Lasagne (Di) · Chili sin Carne (Di 29.12.)“ · Wenn ich ihn bei
  360, 390 und 412 px mit normaler Schrift in „Liste“ und „Einkaufen“ ansehe · Dann stehen Menge
  und Knöpfe in der Zeile des Namens Und die Herkunft endet mit „…“
- AC-005: Angenommen „Was kochen wir?“ mit langer Beschreibung bei 390 px · Dann steht „+“ neben dem
  Gericht
- AC-006: Angenommen 200 % Schrift · Dann gilt Spec 0197, AC-006 weiter (Knöpfe dürfen umbrechen,
  der Name bricht nur zwischen Wörtern)

**REQ-003 — Herkunft mit Datum außerhalb der Woche (L12-07).** Liegt der Tag eines eingeplanten
Gerichts nicht in der laufenden Woche (Mo–So), steht das Datum dabei: „Chili sin Carne (Di
29.12.)“. Gilt in Liste, Einkaufen und „Herkunft“ im Postenfenster. Offline: vollständig.

- AC-007: Angenommen Lasagne heute (Di 22.12.) und Chili am Di 29.12. · Dann heißt die Herkunft
  „Lasagne (Di) · Chili sin Carne (Di 29.12.)“

**REQ-004 — Ein Wort und Zahlen, die aufgehen (L12-08).** Das Banner sagt „Einkauf läuft · 2 im
Wagen, 41 offen“ (die Zahlen des Einkaufsgangs). Solange es steht, nennt der Kopf der Liste nur die
Gerichte („aus 3 Gerichten“), keine zweite Zahl „offen“. Offline: vollständig.

- AC-008: Angenommen ein Einkaufsgang mit 2 abgehakten und 41 offenen Posten, 1 „ein andermal“ ·
  Dann steht „Einkauf läuft · 2 im Wagen, 41 offen“ Und der Kopf zeigt keine Zahl „offen“

**REQ-005 — Wer erledigt hat, steht nicht durchgestrichen (Z12-07, Z12-08).** „von Nadja“ steht
als eigene graue Zeile unter dem Namen, nicht in Klammern im durchgestrichenen Titel: auf der
Liste unter „Erledigt“, beim Packen unter „Gepackt“ und neu im Einkaufsmodus unter „Im Wagen“.
Offline: vollständig.

- AC-009: Angenommen Nadja hat „Butter“ abgehakt · Wenn Enrico „Erledigt“ oder in „Einkaufen“
  „Im Wagen“ aufklappt · Dann steht unter „Butter“ „von Nadja (Test)“, nicht durchgestrichen
- AC-010: Angenommen Nadja hat „Zahnbürste“ gepackt · Dann gilt dasselbe unter „Gepackt“

**REQ-006 — Vorratscheck mit Küchenmengen (L12-06).** Die Rezeptmenge im Vorratscheck steht wie im
Rezept: „¼ Stück für Buddha-Bowl (Mo)“, „½ Bund …“. Offline: wie bisher.

- AC-011: Angenommen 0,25 Stück Rotkohl und 0,5 Bund Radieschen aus Rezepten · Dann steht „¼ Stück
  für …“ und „½ Bund für …“

**REQ-007 — Ein Satz, wenn Speichern an der Verbindung scheitert (O12-04).** Steht im Postenfenster
„Nicht gespeichert – keine Verbindung.“, zeigen die Felder ihren normalen Hinweis statt
zusätzlich „Offline – zum Bearbeiten brauchst du Netz“. Offline: wie bisher.

- AC-012: Angenommen Speichern scheitert, weil das Netz weg ist · Dann steht unter den Feldern
  nur „Nicht gespeichert – keine Verbindung.“ (neben dem Banner oben)

### Einkaufen

**REQ-008 — Nach „Der Einkauf wurde beendet.“ kein „Einkauf beenden“ (Z12-01).** Solange der
Hinweis steht, fehlt der Knopf zum Beenden; der Ausgang heißt „Zur Liste“ ohne „läuft weiter“ und
beendet nichts. Offline: vollständig.

- AC-013: Angenommen Nadja beendet den Einkauf, Enrico hat „Einkaufen“ offen · Dann zeigt Enricos
  Kopf „Der Einkauf wurde beendet. Neu starten“ Und kein „Beenden“ Und „Zur Liste“ ohne den
  Hinweis „der Einkauf läuft weiter“

**REQ-009 — Abhaken nach dem Ende startet den Einkauf neu (Z12-02).** Hakt man nach „Der Einkauf
wurde beendet.“ einen Posten ab, startet das wie „Neu starten“ einen Einkaufsgang; der Posten steht
„Im Wagen“, der Fortschritt zählt ihn. Offline: vollständig (Laden-Aktion).

- AC-014: Angenommen „Der Einkauf wurde beendet.“ · Wenn Enrico „Käse“ abhakt · Dann verschwindet
  der Hinweis Und „Käse“ steht unter „Im Wagen (1)“ Und der Fortschritt zeigt „1/…“

**REQ-010 — Ganzer Titel „Einkaufen“ (A12-03).** Der Knopf im Kopf heißt „Beenden“ (vorgelesen
„Einkauf beenden“), damit „Einkaufen“ ab 360 px ganz steht. Offline: vollständig.

- AC-015: Angenommen 360 px · Dann ist „Einkaufen“ nicht gekürzt

**REQ-011 — Ein Bedienelement je Zeile für Tastatur und Screenreader (Y12-09).** Der große
Namensknopf einer Zeile bleibt für Finger und Maus, ist aber für Tab-Folge und Screenreader
ausgeblendet; das Kästchen trägt Name und Zusatz. Offline: vollständig.

- AC-016: Angenommen eine Zeile „Bananen (bio)“ · Dann hat sie drei Tab-Stopps: Kästchen „Bananen
  (bio)“, „Bananen nicht da“, „Mehr zu Bananen“

**REQ-012 — Fehl-Tipp nach fremder Änderung zurücknehmbar (L12-09).** Hakt man innerhalb von 1,5 s
ab, nachdem ein anderes Gerät Zeilen dazugebracht oder weggenommen hat, kommt „„Nudeln“ abgehakt ·
Rückgängig“. Offline: vollständig.

- AC-017: Angenommen ein anderes Gerät fügt einen Posten hinzu · Wenn ich innerhalb von 1,5 s
  abhake · Dann kommt „„…“ abgehakt“ mit „Rückgängig“ Und „Rückgängig“ macht ihn wieder offen
- AC-018: Angenommen nichts hat sich von außen geändert · Wenn ich abhake · Dann kommt kein Hinweis

### Kalender

**REQ-013 — Doppelt geplant: „Rückgängig“ am Hinweis (Z12-09).** Der Hinweis „„Suppe“ hat Nadja
schon am Mi 23.12., Abend geplant“ bietet „Rückgängig“; das entfernt den eigenen, zweiten Eintrag.
Offline: nur online (Löschen ist eine Schreibaktion); offline fehlt „Rückgängig“.

- AC-019: Angenommen Nadja hat „Suppe“ für Mi Abend geplant, Enrico plant sie dort auch · Dann
  liest Enrico „„Suppe“ hat Nadja (Test) schon am Mi 23.12., Abend geplant · Rückgängig“ Und
  „Rückgängig“ entfernt nur Enricos Eintrag

## Entscheidungen

1. REQ-001: Statt `useWindowDimensions` (liest in react-native-web `visualViewport`, das die
   iPhone-Tastatur verkleinert) zählt `document.documentElement.clientHeight`, und während ein Feld
   den Cursor hat, die höchste Höhe bei gleicher Breite (wie `layoutKeyboard`, Spec 0197, REQ-012).
   Ein Fenster, das am Desktop ohne Fokus niedriger gezogen wird, schaltet weiter um. Spec 0194,
   AC-028 bleibt unverändert. Von mir entschieden.
2. REQ-002: Herkunft bleibt einzeilig mit „…“ wie vor 0197 (Spec 0107, REQ-001: „nach einer Zeile
   gekürzt“), statt zweizeilig umzubrechen: Zeilen im Laden bleiben gleich hoch und ruhig; die
   volle Herkunft steht im Postenfenster. Technik: Breite 0, Mindestbreite 100 % (zählt nicht
   zur Mindestbreite der Spalte, füllt sie aber). Von mir entschieden.
3. REQ-004: Das Banner nimmt die Zahlen des Einkaufsgangs, der Kopf verzichtet solange auf seine
   Zahl, statt zwei verschiedene „offen“ zu zeigen. „kauft gerade ein · 1 von 2“ (Hinweis über
   eine andere Person, Spec 0108, AC-018) bleibt, wie es ist.
4. REQ-006: „¼ Stück für Buddha-Bowl“ statt „¼ Rotkohl für …“: Die Zeile steht unter dem Namen
   „Rotkohl“; ihn zu wiederholen verlängert nur die Zeile.
5. REQ-009: Abhaken startet den Gang neu (statt „Neu starten“ nur deutlicher zu zeigen): Wer
   abhakt, kauft offensichtlich ein; so zählt der Haken, und beim Partner steht wieder „Beenden“.
6. REQ-010: „Beenden“ statt eines Titels auf eigener Zeile: kürzer, kein höherer Kopf; der
   vorgelesene Name bleibt „Einkauf beenden“ (wie das Banner auf der Liste, Spec 0119).
7. REQ-012: Ein „Rückgängig“-Hinweis nur nach fremder Änderung, statt die Zeilen einzufrieren:
   Einfrieren bräuchte einen Umbau des Sammel-Fensters (auch Aufgaben, Packen); ein Hinweis nach
   jedem Haken wäre bei 40 Posten zu laut. 1,5 s deckt Hinsehen und Tippen ab.
8. REQ-013: „Rückgängig“ statt „Ansehen“: Der Hinweis meldet einen doppelten Eintrag; das Nötige ist,
   den eigenen wieder zu entfernen. Der Satz nennt die Person ohne Klammer („hat Nadja … geplant“),
   wie Z12-07 es für „von Nadja (Test)“ verlangt.
9. Z12-11 (beide fügen denselben Artikel gleichzeitig hinzu → „2×“): **Grenze.** Ein Beitrag kennt
   seine Urheberin nicht, die App kann einen gleichzeitigen von einem gewollten zweiten Beitrag
   nicht unterscheiden; relatives Zählen ist gewollt (R11). Ein Hinweis bräuchte eine neue Spalte
   (Datenmodell, Sync) für einen seltenen Fall. Nicht gebaut.

## Daten

Entfällt: nichts Neues gelesen oder geschrieben. REQ-009 nutzt den vorhandenen Befehl
`joinShoppingRun` (Laden-Aktion, offline in der Warteschlange), REQ-013 den vorhandenen
Löschbefehl für Kalendereinträge.

## Risiken

Kein kritischer Pfad im engeren Sinn; „Rückgängig“ (REQ-013) löscht aber Daten, daher kurz:

| Risiko                                          | Gegenmaßnahme                                                             | Test                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| „Rückgängig“ entfernt den Eintrag der Partnerin | Der Hinweis trägt nur die Id des eigenen, zweiten Eintrags (`mine.id`)    | Core `plan-duplicates.test.ts`; Playwright `05-dup` (DB: ihrer bleibt) |
| Löschen offline                                 | Offline kein „Rückgängig“; ein Fehler beim Löschen kommt als Hinweis      | Durchsicht                                                             |
| Fremder Haushalt                                | Vorhandener Löschbefehl, RLS wie beim Löschen im Kalender; kein neuer Weg | pgTAP unverändert                                                      |

Sicherheits-Durchsicht des Diffs (Checkliste `security-check`): keine neue Eingabe, kein neuer
Schreib- oder Leseweg, keine Geheimnisse; nur Anzeige und vorhandene Befehle. Keine Befunde.

## Umsetzung

- [x] 1. UI: Fensterhöhe ohne Tastatur, „Was fehlt?“ nutzt sie (AC-001 bis AC-003)
- [x] 2. UI: einzeilige Zeile unter dem Namen ohne Mindestbreite; Herkunft und Vorschläge (AC-004 bis AC-006)
- [x] 3. Core: Herkunft mit Datum außerhalb der Woche (AC-007)
- [x] 4. Core + App: Banner und Kopf (AC-008)
- [x] 5. App: „von …“ als eigene Zeile, auch „Im Wagen“ (AC-009, AC-010)
- [x] 6. Core + API: Küchenmengen im Vorratscheck (AC-011)
- [x] 7. App: ein Offline-Satz im Postenfenster (AC-012)
- [x] 8. Core + App: Kopf von „Einkaufen“ nach dem Ende, Abhaken startet neu, „Beenden“ (AC-013 bis AC-015)
- [x] 9. App: Namensknopf ausgeblendet für Tastatur und Screenreader (AC-016)
- [x] 10. Core + App: „Rückgängig“ nach fremder Änderung (AC-017, AC-018)
- [x] 11. Core + App: Doppel-Hinweis mit „Rückgängig“ (AC-019)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; Playwright (Android 360/412, Desktop) und
      iPhone-Simulator, hell und dunkel

## Nachweis

- Rot zuerst: `tmp/ux-review-12/fix-0202/red/` (Unit: `ui-short-window`, `ui-rowline`,
  `core-origin-dates`, `core-run-banner`, `core-store-head`, `core-kitchen-amount`,
  `core-duplicate-hint`; Playwright mit altem Verhalten: `01-composer-kb-360` 1/3,
  `02-rowwrap` 18 von 18 Zeilen umgebrochen).
- Grün (22.12., Playwright Chromium Pixel 7 / WebKit iPhone 15 / Desktop 1280×800, Skripte in
  `tmp/ux-review-12/fix-0202/`):
  - AC-001: 360×740 und 412×915 mit 200/300/350 px Tastatur: Cursor bleibt, Feld über der Tastatur,
    Tab-Leiste weg (6/6). AC-003: 640×400 scrollt das Feld mit der Liste (2/2).
  - AC-002: iPhone-Simulator Safari, frische Herkunft `127.0.0.1:8105`, „Was fehlt?“ antippen und
    tippen: hell 1/1, dunkel 2/2 (`sim/s05c`, `sim/s07-*`).
  - AC-004: 360/390/412 px, Liste und Einkaufen, hell und dunkel: 0 von 36 Zeilen umgebrochen.
    AC-005: „Was kochen wir?“ 360 und 390 px: Buch-Knopf neben dem Gericht (8/8).
  - AC-007: „F0202 Lasagne (Di) · F0202 Chili sin Carne (Di 29.12.)“ (Desktop-Bild).
  - AC-008: „Einkauf läuft · 0 im Wagen, 7 offen“, Kopf „aus 2 Gerichten ›“.
  - AC-009/AC-013/AC-014/AC-016/AC-017/AC-018 zu zweit (`03-two`, Last > 25, 13/13 OK).
  - AC-011: „¼ Stück für F0202 Lasagne“, „½ Bund für F0202 Lasagne“ (`04-pantry`).
  - AC-012: nur „Nicht gespeichert – keine Verbindung.“ im Fenster (`06-offline-save`).
  - AC-015: „Einkaufen“ ganz bei 360 px und am Desktop.
  - AC-019: Hinweis mit „Rückgängig“, danach nur noch Nadjas Eintrag in der DB (`05-dup`).
- `pnpm format:check && pnpm check` grün.
