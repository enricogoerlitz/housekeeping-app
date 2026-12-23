---
status: umgesetzt
datum: 2026-12-23
---

# 0207 — „Was fehlt?“ und Einkauf (Review 13)

**Quelle:** Review 13 (`tmp/ux-review-13/{tastatur-regression,android-chrome,desktop,barrierefreiheit,alltag,zwei-personen}.md`):
T13-01, A13-01, D13-02, D13-03/Y13-01, L13-03 (sollte); A13-02, A13-05, L13-04, L13-08, Z13-02,
Z13-04 (nice-to-have). Enrico hat alle Befunde freigegeben. **Kritischer Pfad:** nein. Es ändert
sich, was angezeigt wird, wann die Tastatur-Engine eine vorhergesagte Bewegung startet und wohin
„Zurück“ führt; kein neuer Schreib- oder Leseweg, keine Daten.

## Ziel

„Was fehlt?“ gleitet auf dem iPhone mit der Tastatur, statt kurz unter ihr zu verschwinden, und auf
Android reagieren „+“, Vorschlag und Korb beim ersten Tippen. Dieses Verhalten ist zum dritten Mal
gebrochen; deshalb steht hier die ganze Menge, die gleichzeitig gelten muss, und jede wird am Ende
gemessen. Daneben: Zeilen der Liste brechen zwischen 768 und 900 px nicht mehr um, „Einkaufen“ ist
mit Tastatur und Screenreader eindeutig, ein Hinweis verdeckt keine Rückfrage mehr, und Datum,
Zählung und „Zurück“ stimmen in Vorratscheck und Postenfenster.

## Nicht-Ziele

- Keine neue Daten- oder Sync-Logik, keine Migration, keine e2e-Tests (Auftrag).
- Kein automatischer Silbenumbruch (Spec 0057 verbietet ihn); sehr lange Einzelwörter dürfen in
  „Einkaufen“ bei 360 px weiter in die zweite Zeile (Spec 0197, REQ-002).
- Die allererste Tastatur eines frisch installierten Geräts bleibt ohne Vorhersage (Spec 0179:
  nichts gelernt, die Bewegung startet mit der Meldung).
- Sport bleibt unberührt.

## Schon erledigt

- „Was fehlt?“ behält die Tastatur, Kurz-Fenster nach Seitenhöhe: Spec 0202, REQ-001 (Regel 11 im
  Skill `mobile-sheets-keyboard`).
- 200 % Zoom (640×400): Spec 0194, REQ-015 / AC-028.
- Gleiten mit der Tastatur, vorhergesagt ab dem Tippen: Spec 0179; erste Tastatur nach dem Laden
  eigens gelernt: Spec 0185.
- Android-Tastatur, Tab-Leiste weg: Spec 0197, REQ-012 (Regel 10).

## Anforderungen

### „Was fehlt?“ – die ganze Menge

**REQ-001 — Die Tastatur kommt vor ihrer Vorhersage (T13-01).** Meldet Safari die Tastatur früher,
als die gelernte Verzögerung vorhersagt (Telefon unter Last, alte Werte der ersten Tastatur), startet
die vorhergesagte Bewegung mit der Meldung; was mit ihr gleitet, startet neu, ohne die Seite noch
einmal mit Tastatur zu vermessen. Die Seite übernimmt die Tastatur weiter erst bei ihrer Ankunft.
Offline: offline vollständig.

- AC-001: Angenommen gelernt sind 300 ms · Wenn Safari die Tastatur nach 110 ms meldet · Dann
  startet die Bewegung 20 ms nach der Meldung Und das Gleitende wird benachrichtigt Und
  `--app-height` bleibt bis zur Ankunft leer
- AC-002: Angenommen die Meldung kommt nach dem vorhergesagten Start · Dann bleibt die Vorhersage
  Und niemand wird benachrichtigt
- AC-003: Angenommen „Was fehlt?“ hält sein Gleiten bis zum vorhergesagten Start · Wenn die
  Bewegung vorgezogen wird · Dann startet ein neues Gleiten zum selben, beim Tippen gemessenen Ziel
  mit der Meldung Und die Seite wird nicht noch einmal mit Tastatur vermessen; ohne eigenes
  gehaltenes Gleiten bleibt alles, wie es ist

**REQ-002 — Was gleichzeitig gelten muss.** Jede dieser Eigenschaften wird am Ende gemessen
(Nachweis); keine wird für eine andere aufgegeben. Offline: offline vollständig.

- AC-004: Angenommen die Liste · Dann gilt zugleich:
  - B1 iPhone Safari: Antippen von „Was fehlt?“ – das Feld gleitet mit der Tastatur und wird in
    keinem Bild von Zubehörleiste oder Tastatur verdeckt, auch bei zu spät gelernter Verzögerung.
  - B2 Installierte App (iPhone): wie B1, auch nach einem Kaltstart (ab der zweiten Tastatur).
  - B3 iPhone: „+“ und ein Vorschlag fügen hinzu, Cursor und Tastatur bleiben.
  - B4 iPhone: Ziehen an der Liste schließt die Tastatur.
  - B5 Android (Fenster wird niedriger): Cursor bleibt, Feld über der Tastatur, Tab-Leiste weg.
  - B6 Android: „+“, Vorschlag und Korb reagieren beim ersten Tippen; „+“ und Vorschlag lassen
    Cursor, Tab-Leiste und Feld, wo sie sind.
  - B7 Android: Enter fügt hinzu, der Cursor bleibt.
  - B8 Android: Tastatur weg – Tab-Leiste wieder da.
  - B9 Desktop 1280×800: Enter und ein Klick auf „+“ fügen hinzu, das Feld bleibt sichtbar, kein
    Hinweis liegt darüber.
  - B10 Desktop 640×400 (200 % Zoom): wie B9 Und mindestens drei Posten ganz sichtbar (Spec 0194,
    AC-028).
  - B11 Hell und dunkel gleich.

**REQ-004 — entfällt** (in REQ-005 und REQ-006 aufgegangen).

**REQ-005 — Android: Die Tab-Leiste kommt erst mit der Tastatur zurück (A13-01).** Solange die
Seite bei gleicher Breite niedriger ist als zuvor, bleibt die Tastatur als „oben“ gezählt, auch wenn
der Cursor kurz auf einen Knopf wechselt; erst die wieder hohe Seite holt die Tab-Leiste zurück.
Offline: offline vollständig.

- AC-005: Angenommen Android, Tastatur oben · Wenn der Cursor zu einem Knopf wechselt und die Seite
  noch niedrig ist · Dann bleibt die Tab-Leiste weg Und das Feld springt nicht · Wenn die Seite
  wieder hoch ist · Dann ist sie wieder da

**REQ-006 — „+“ und Vorschläge lassen den Cursor im Feld (A13-01).** „+“ und die Vorschläge unter
„Was fehlt?“ nehmen, was im Feld steht; ein Finger darauf lässt den Cursor im Feld
(`keepsField`, Regel 8). Offline: offline vollständig.

- AC-006: Angenommen ein Vorschlags-Chip mit `keepsField` · Dann ist er markiert (`KEEPS_FIELD`);
  „+“ und die Vorschläge von „Was fehlt?“ tragen `keepsField`

### Liste am Desktop

**REQ-003 — Zwei Spalten nur, wenn eine Zeile hineinpasst (D13-02).** Die beiden Spalten der Liste
haben je mindestens 300 px und rücken untereinander, wenn das nicht geht. Offline: offline
vollständig.

- AC-007: Angenommen die Liste am Desktop · Dann umbrechen die Spalten (`flexWrap`) mit
  Mindestbreite `LIST_COLUMN_MIN`
- AC-008: Angenommen 768, 800, 820, 900, 1000 und 1280 px · Dann bricht keine Zeile Stepper oder
  Menge unter den Namen

### Einkaufen

**REQ-009 — Der Namensbereich ist kein Tab-Halt (D13-03).** Die große Fläche um den Namen ist für
Tastatur und Screenreader ausgeblendet und bekommt `tabIndex={-1}`. Offline: offline vollständig.

- AC-009: Angenommen eine Zeile in „Einkaufen“ · Dann steht ihr Name genau einmal unter den
  Tab-Halten Und kein Tab-Halt liegt in einem `aria-hidden`-Bereich

**REQ-010 — Herkunft und „von …“ für Screenreader (Y13-01).** Das Kästchen einer Zeile trägt, was
unter dem Namen steht (Herkunft mit Datum, „von Nadja“), als Beschreibung. Offline: offline
vollständig.

- AC-010: Angenommen ein `Checkbox` mit `hint` · Dann hat es `aria-description` mit diesem Text

**REQ-011 — Ein Hinweis verdeckt keine Rückfrage (L13-03).** Öffnet eine Rückfrage
(`confirmFirst`), geht ein noch stehender Hinweis vorher weg. Offline: offline vollständig.

- AC-011: Angenommen „… unter „Woanders kaufen“ · Rückgängig“ steht · Wenn ich „Einkauf beenden“
  tippe · Dann ist der Hinweis weg Und „Beenden“ trifft die Rückfrage Und beendet den Einkauf

**REQ-012 — „1 von 33“ bricht nicht (A13-05).** Zahl, „von“ und Zahl im Hinweis „… kauft gerade
ein“ stehen mit geschützten Leerzeichen. Offline: offline vollständig.

- AC-012: Angenommen Nadja kauft ein · Dann lautet der Text „Nadja kauft gerade ein · 1 von 3“ mit
  geschützten Leerzeichen um „von“

**REQ-015 — Lange Namen bei 360 px (A13-02).** Menge, ⊘ und … stehen dichter (4 statt 12 px
Abstand; die 44-pt-Flächen bleiben), damit Namen wie „Kirschtomaten“, „Kichererbsen“,
„Kidneybohnen“ bei 360 px neben Menge und Knöpfen passen. Offline: offline vollständig.

- AC-015: Angenommen 360 px, ein Posten „Kirschtomaten“ mit „150 g“ · Dann stehen Menge, ⊘ und …
  neben dem Namen Und die Zeile ist 64 px hoch

### Postenfenster

**REQ-013 — Ein verschwundener Posten schließt sein Fenster wie ✕ (Z13-02).** Entfernt die
Partnerin den offenen Posten, geht der Fenster-Eintrag aus dem Verlauf; das erste „Zurück“ führt
zur vorigen Seite. Offline: offline lesend (das Entfernen kommt über den Sync).

- AC-013: Angenommen ich komme von der Übersicht und öffne einen Posten · Wenn die Partnerin ihn
  entfernt · Dann schließt das Fenster Und ein „Zurück“ führt zur Übersicht

**REQ-014 — Getipptes geht nicht still verloren (Z13-04).** Hatte ich im Fenster einen Zusatz oder
eine Menge getippt, nennt der Hinweis ihn: „Honig steht nicht mehr auf der Liste. Nicht
gespeichert: „fettarm““. Offline: offline lesend.

- AC-014: Angenommen ich tippe „laktosefrei“ in „Zusatz“ · Wenn die Partnerin den Posten entfernt ·
  Dann sagt der Hinweis „… Nicht gespeichert: „laktosefrei““; ohne Getipptes nur „… steht nicht
  mehr auf der Liste“

### Vorratscheck und Gerichte

**REQ-016 — Datum wie in der Liste (L13-04).** Vorratscheck und Rückfrage beim Entfernen eines
Gerichts nennen ein Gericht außerhalb der laufenden Woche mit Datum, „Buddha-Bowl (Mo 28.12.)“, in
der Woche mit Wochentag. Offline: offline lesend.

- AC-016: Angenommen heute ist Di 22.12. · Dann wird „Halloumi-Bowl (Do)“ am 31.12. zu
  „Halloumi-Bowl (Do 31.12.)“, am 24.12. bleibt es; ohne Datum bleibt das Label

**REQ-017 — „Aus diesen Gerichten“ mit Tag, nach Datum (L13-04).** Jede Zeile nennt die Tage des
Gerichts wie die Posten, „Kartoffelsuppe (Sa 2.1.) · 6 Posten“; geordnet nach dem frühesten Datum,
Gerichte ohne Datum danach in der Reihenfolge, in der sie dazukamen. Offline: offline lesend.

- AC-017: Angenommen Curry (ohne Eintrag), Kartoffelsuppe (2.1.), Halloumi-Bowl (24.12.) · Dann
  lautet die Liste „Halloumi-Bowl (Do) · 1 Posten“, „Kartoffelsuppe (Sa 2.1.) · 1 Posten“,
  „Curry · 1 Posten“

**REQ-018 — „Weiter: 4 Gerichte“ sagt, was nicht zu sehen ist (L13-08).** Sind Gerichte auf einer
anderen Seite von Schritt 1 gewählt, steht unter den Knöpfen „Davon 2 Gerichte außerhalb 27. Nov – 3. Dez“. „Vorgemerkt“ steht auf jeder Seite und zählt nicht dazu. Offline: offline lesend.

- AC-018: Angenommen drei Gerichte gewählt, zwei davon auf der ersten Seite · Wenn ich zur nächsten
  Seite blättere · Dann steht „Davon 2 Gerichte außerhalb …“; alles auf der Seite: keine Zeile

**REQ-019 — Schritt 2 beginnt oben (L13-08).** Von Schritt 1 aus öffnet Schritt 2 am Anfang der
Liste; zurück aus „Zutat tauschen“ steht sie, wo sie stand (Spec 0180, REQ-007). Offline: offline
lesend.

- AC-019: Angenommen Schritt 1 ist nach unten gescrollt · Wenn ich „Weiter“ tippe · Dann steht
  Schritt 2 oben

**REQ-007, REQ-008 — entfallen** (Nummern beim Bauen frei geblieben).

## Entscheidungen

1. REQ-001: Statt die Lernwerte zu ändern, zieht die Engine eine zu spät vorhergesagte Bewegung auf
   die Meldung vor. Gelernte Werte bleiben, wie sie sind; jede Last und jeder Ausreißer wird so
   abgefangen. Die Seite (`--app-height`) übernimmt die Tastatur weiter erst bei der ersten
   Ankunft (Spec 0179, REQ-002 bleibt). Von mir entschieden.
2. REQ-001: Das neue Gleiten nimmt das beim Tippen gemessene Ziel. Ein zweites Vermessen bei der
   Meldung ließ Safari die Seite für ein Bild um ≈ 330 pt springen (gemessen: 3 von 7 Läufen,
   nach der Änderung 0 von 18). Von mir entschieden.
3. REQ-005 ersetzt einen Teil von Spec 0197, AC-021: „Cursor weg … Tab-Leiste wieder da“ gilt nur
   noch, wenn auch die Seite wieder hoch ist; „Fenster wieder hoch: Tab-Leiste wieder da“ bleibt.
   Grund: Ein Knopf nimmt auf Android beim Antippen den Fokus, bevor sein Klick kommt; die
   zurückkehrende Tab-Leiste verschob das Feld um 62 px und der Klick ging daneben.
4. REQ-006: „+“ und die Vorschläge bekommen `keepsField` (Regel 8: „ein Knopf, der nur einen Wert
   übernimmt“); der Korb bleibt unmarkiert, er öffnet „Einkaufen“ und die Tastatur geht mit.
5. REQ-003: Mindestbreite je Spalte 300 px (Name, Herkunft und Stepper bei Standardschrift); darunter
   eine Spalte. Von mir entschieden.
6. REQ-011: Jede Rückfrage beendet einen stehenden Hinweis, als wäre er abgelaufen; die Aktion
   dahinter („nicht da“) bleibt, „Rückgängig“ ist danach nicht mehr da. Eine Rückfrage ist eine
   neue Entscheidung; zwei Ebenen übereinander verwirrten im Laden. Von mir entschieden.
7. REQ-014: Statt das Fenster offen zu halten, nennt der Hinweis das Getippte. Ein Fenster zu einem
   Posten, den es nicht mehr gibt, könnte nichts speichern. Von mir entschieden.
8. REQ-015: Kein Kürzen mit „…“ und kein Silbenumbruch am Namen (Spec 0057, Spec 0202
   Entscheidung 2: der volle Name zählt im Laden). Wörter breiter als ≈ 125 px (bei 360 px, z. B.
   „Frühlingszwiebeln“) gehen weiter in die zweite Zeile (Grenze, Spec 0197, REQ-002).
9. REQ-017 ersetzt die Reihenfolge von Spec 0025, AC-017 („in der Reihenfolge, in der sie
   dazukamen“) für Gerichte mit Datum; ohne Datum bleibt sie.
10. REQ-018: Die Zählung bleibt (alle gewählten Gerichte kommen in Schritt 2); eine Zeile sagt, wie
    viele außerhalb der Seite liegen. Die Auswahl beim Blättern zu verwerfen, verlöre Gewähltes.
    Von mir entschieden.

## Daten

Entfällt: nichts Neues gelesen oder geschrieben. REQ-016/REQ-017 lesen die Daten der vorhandenen
Kalendereinträge aus dem Cache.

## Risiken

Kein kritischer Pfad.

## Umsetzung

- [x] 1. UI: Engine zieht die Bewegung auf die Meldung vor, Gleiten startet neu (AC-001 bis AC-003)
- [x] 2. UI: Android-Tastatur zählt bis zur hohen Seite (AC-005)
- [x] 3. UI + App: `keepsField` an Chip, „+“ und Vorschlägen (AC-006)
- [x] 4. App: Spalten der Liste mit Mindestbreite (AC-007, AC-008)
- [x] 5. UI + App: Namensbereich kein Tab-Halt, Beschreibung am Kästchen (AC-009, AC-010)
- [x] 6. App: Rückfrage beendet Hinweis (AC-011)
- [x] 7. Core: geschützte Leerzeichen (AC-012)
- [x] 8. App: Fenster-Eintrag geht wie bei ✕, Hinweis nennt Getipptes (AC-013, AC-014)
- [x] 9. App: dichtere Knöpfe in „Einkaufen“ (AC-015)
- [x] 10. Core + App: Datum in Vorratscheck, Rückfrage und „Aus diesen Gerichten“ (AC-016, AC-017)
- [x] 11. Core + UI + App: Zeile „Davon … außerhalb …“, Schritt 2 oben (AC-018, AC-019)
- [x] 12. Skill `mobile-sheets-keyboard`: Regeln 5, 8 und 10 ergänzt
- [x] Nachweis: `pnpm format:check && pnpm check` grün; iPhone-Simulator (Safari und installiert),
      Playwright (Android-Emulation, Desktop), hell und dunkel

## Nachweis

- Rot zuerst: `tmp/ux-review-13/fix-0207/red/` (Unit: `ui-keyboard-retime`, `ui-glide-retime`,
  `ui-glide-retime-nomeasure`, `ui-layout-keyboard`, `ui-chip-checkbox`, `ui-scroll-top`,
  `core-shopper-nbsp`, `core-item-gone`, `core-l13-04-08`; App: `app-einkauf-0207*`; Browser mit
  dem Stand vor der Änderung: `android-30-was-fehlt-base` 9/21, `desktop-01-wrap-base` 12/4/2/1
  umgebrochene Zeilen bei 768/800/820/880 px, `desktop-02-store-base`, `desktop-03-gone-base` 4/6,
  `desktop-04-store-360-base` 3 von 4 langen Namen umgebrochen, `desktop-05-l13-base-390` 1/6).
- iPhone-Simulator, Stand vor der Änderung: „Was fehlt?“ verdeckt 153–267 ms, bis 125 pt tief
  (5 von 8 Läufen mit zu spät gelernter Verzögerung oder unter Last).
- Grün, AC-004 (Last < 25, Skripte in `tmp/ux-review-13/fix-0207/`):
  - B1 Safari, hell und dunkel, mit zu spät gelernter Verzögerung (`seeded.sh`) und ohne: 18/18
    Läufe ohne verdecktes Bild (`cover.py`); das Feld läuft der gezeichneten Tastatur höchstens
    ≈ 85 pt voraus (WebKit zeichnet sie spät, wie vorher).
  - B2 installierte App, hell und dunkel: 7/7 ohne verdecktes Bild, Kaltstart 1/2 (der erste
    Kaltstart der frischen Installation, nichts gelernt: 87 ms, 44 pt – Grenze, siehe Nicht-Ziele).
  - B3 „+“ und Vorschlag: Tastatur bleibt, Posten auf der Liste (`fin-plus-*`, `fin-chip-*`).
    B4 Ziehen schließt die Tastatur (`pwdrag`).
  - B5–B8 Android 360×740 (300/200 px Tastatur) und 412×839 (320 px): 21/21 hell, 21/21 dunkel
    (`android/30-was-fehlt.cjs`; vorher 9/21).
  - B9–B10 Desktop 1280×800 und 640×400: 6/6 hell, 6/6 dunkel (`desktop/06-was-fehlt-desktop.cjs`,
    4 Posten ganz sichtbar).
- AC-008: 768–1280 px, 0 von 20 Zeilen umgebrochen (`desktop/01-wrap-probe.cjs`).
- AC-009, AC-011: eigener Haushalt „F0207 Laden“, 1280 px und 390 px dunkel: 5/5 und 5/5
  (`desktop/02-store.cjs`; vorher Name doppelt als Tab-Halt, Hinweis über der Rückfrage).
- AC-013, AC-014: 1280 px und 390 px dunkel 6/6 (`desktop/03-gone.cjs`).
- AC-015: 360/375/412 px, 12 von 13 (nur „Frühlingszwiebeln“ bei 360 px zweizeilig, Entscheidung 8).
- AC-016 bis AC-019: 390 px 6/6, 1280 px 6/6 (`desktop/05-l13.cjs`, nur lesend in
  „Enrico & Nadja“, alle Fenster ohne Speichern geschlossen).
- `pnpm format:check && pnpm check` grün.
