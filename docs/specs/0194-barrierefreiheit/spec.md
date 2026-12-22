---
status: umgesetzt
datum: 2026-12-22
---

# 0194 — Barrierefreiheit (Review 11)

**Quelle:** Review 11, Befunde Y11-01 bis Y11-18 (`tmp/ux-review-11/barrierefreiheit.md`), D11-03,
D11-09, D11-10 (`desktop.md`), A11-09 (`android-chrome.md`), Z11-10 (`zwei-personen.md`). Enrico
hat alle „sollte“ und „nice-to-have“ freigegeben; Fragen ohne kritischen Pfad entscheide ich
selbst. **Kritischer Pfad:** nein (nur Oberfläche: Rollen, Namen, Fokus, Farben; nichts wird
anders gelesen, geschrieben oder gelöscht).

## Ziel

Wer mit Tastatur, Screenreader (VoiceOver, TalkBack) oder Sprachsteuerung arbeitet, kommt durch
die App wie mit Finger und Maus: „Rückgängig“ bleibt erreichbar, der Fokus fällt nie ins Leere,
Fenster und Fehler werden angesagt, Leertaste und Pfeiltasten wirken wie bei echten Bedienelementen,
und jede Seite hat einen Titel, Überschriften-Ebenen und Landmarken. Die leeren Abhak-Kreise sind
in allen Themes deutlich sichtbar. Die meisten Korrekturen sitzen in den gemeinsamen Bausteinen in
`packages/ui`, nicht an jeder Aufrufstelle.

## Nicht-Ziele

- Y11-19 (Windows-Kontrastmodus) und Y11-20 (Systemschriftgröße): im Review als „irrelevant“
  bewertet, nicht gebaut.
- Kein Test mit echtem VoiceOver oder TalkBack (kein Simulator in diesem Paket); geprüft wird mit
  axe-core, dem Accessibility-Baum und Tastatur-Skripten in Chromium und WebKit.
- Seitenleisten-Einträge als echte Links mit Adresse (D11-11) gehören zu Spec 0197.
- Keine e2e-Tests (Auftrag bis zum Release).

## Anforderungen

### Zeit und Fokus

**REQ-001 — „Rückgängig“ bleibt, solange man es benutzt; der Fokus fällt nie auf die Seite.**
Der Toast hält seine Zeit an, solange er den Fokus oder den Mauszeiger hat, und läuft danach mit
der Restzeit (mindestens 2 s) weiter. Verschwindet eine Zeile oder der Toast mit dem Fokus, geht
der Fokus an einen sinnvollen Nachbarn: nach „⊘ nicht da“ auf die nächste Zeile (sonst die
vorige), nach „Rückgängig“ oder dem Ablauf an die Stelle, an der er vor dem Toast war. Quelle:
Y11-01. Offline: offline vollständig.

- AC-001: Angenommen ein Toast „„F0194 Senf“ unter „Woanders kaufen“ · Rückgängig“ · Wenn der
  Fokus auf „Rückgängig“ steht oder die Maus darüber ruht · Dann bleibt der Toast auch nach 5 s
  Und wenn Fokus und Maus gehen, schließt er nach der Restzeit
- AC-002: Angenommen Einkaufsmodus, Fokus auf „F0194 Senf nicht da“ · Wenn ich Enter drücke ·
  Dann steht der Fokus auf der nächsten Zeile, nicht auf `<body>`
- AC-003: Angenommen der Fokus auf „Rückgängig“ · Wenn ich Enter drücke · Dann steht der Fokus
  wieder dort, wo er vor dem Toast war (oder im Seiteninhalt), nicht auf `<body>`

**REQ-002 — Kein Fokusring nach Touch.** Nach dem Schließen eines Fensters mit Finger oder Maus
bekommt der Auslöser den Fokus ohne sichtbaren Ring; der Ring bleibt der Tastatur vorbehalten.
Quelle: A11-09, Z11-10. Offline: offline vollständig.

- AC-004: Angenommen Liste am Handy, Posten-Fenster mit getipptem Text · Wenn ich es per Zurück
  bzw. ✕ schließe · Dann zeigt der Posten keinen Fokusring
- AC-005 (Rand): Angenommen ich habe das Fenster per Tastatur geöffnet · Wenn ich es mit Escape
  schließe · Dann zeigt der Auslöser den Fokusring

### Fenster

**REQ-003 — Fenster haben einen Namen, Bestätigungen starten sicher, die Abdunklung ist kein
Tab-Stopp.** Jedes Fenster ist über `aria-labelledby` nach seinem Titel benannt. Eine Rückfrage
mit zerstörender Aktion startet mit dem Fokus auf „Abbrechen“. Die Abdunklung schließt per Klick
oder Tipp, ist aber nicht in der Tab-Folge. Quelle: Y11-03, D11-10. Offline: offline vollständig.

- AC-006: Angenommen Übersicht · Wenn ich „Bad putzen“ öffne · Dann heißt der Dialog „Bad putzen“
- AC-007: Angenommen Posten „F0194 Senf“ offen · Wenn ich „Entfernen“ wähle · Dann steht der
  Fokus auf „Abbrechen“ der Rückfrage
- AC-008: Angenommen ein Fenster ist offen · Wenn ich mit Tab durch alle Stopps gehe · Dann
  kommt kein Stopp „Schließen“ für die Abdunklung Und ein Klick neben das Fenster schließt es

### Tastatur

**REQ-004 — Leertaste und Pfeiltasten wie bei echten Bedienelementen.** Die Leertaste schaltet
Kästchen, Optionen, Schalter und Tabs (wie Enter). In Tab-Leisten und Optionsgruppen gehen die
Pfeiltasten zum Nachbarn und wählen ihn, der Fokus bleibt in der Leiste, auch in Erleben, wo die
Leiste neu gezeichnet wird. Optionsgruppen haben einen einzigen Tab-Stopp. Quelle: Y11-04, Y11-05,
D11-09, Y11-13. Offline: offline vollständig.

- AC-009: Angenommen Einkaufsmodus, Fokus auf dem Kreis von „F0194 Senf“ · Wenn ich die
  Leertaste drücke · Dann ist der Posten abgehakt Und die Seite scrollt nicht
- AC-010: Angenommen Kalender, Fokus auf „Woche“ · Wenn ich Pfeil rechts drücke · Dann ist
  „Monat“ gewählt und fokussiert · Wenn ich die Leertaste auf einem Tab drücke · Dann wählt er sich
- AC-011: Angenommen Erleben, Fokus auf „Rezepte“ · Wenn ich Pfeil rechts drücke · Dann zeigt die
  Seite Restaurants Und der Fokus steht auf „Restaurants“
- AC-012: Angenommen Erleben, „Kacheln/Liste“ · Dann ist nur die gewählte Option ein Tab-Stopp Und
  Pfeil rechts wählt „Liste“

**REQ-005 — Jahresansicht mit einem Tab-Stopp.** Die Tage der Jahresansicht sind ein Raster mit
einem Tab-Stopp; Pfeiltasten gehen von Tag zu Tag (links/rechts ein Tag, oben/unten eine Woche),
Enter öffnet den Tag. Termin-Chips der Monatsansicht sind mindestens 24 px hoch. Quelle: Y11-13.
Offline: offline lesend.

- AC-013: Angenommen `/kalender?ansicht=jahr` · Wenn ich vom Kopf aus Tab drücke · Dann ist nach
  einem Stopp für die Tage der nächste Stopp nach dem Raster erreicht
- AC-014: Angenommen Fokus auf „1. Januar“ · Wenn ich Pfeil rechts drücke · Dann steht er auf
  „2. Januar“

### Formulare

**REQ-006 — Fehler sind mit dem Feld verbunden und werden angesagt.** Ein Fehlertext unter einem
Feld ist über `aria-describedby` mit ihm verbunden und wird beim Erscheinen angesagt; ein Hinweis
unter dem Feld ebenso verbunden. Mit Tastatur oder Maus springt der Fokus ins erste fehlerhafte
Feld (wie Spec 0189 auf der Rezeptseite); am Handy bleibt der Fokus, damit keine Tastatur ohne
Tipp aufgeht. Quelle: Y11-06. Offline: offline vollständig.

- AC-015: Angenommen „Markt anlegen“ am Desktop · Wenn ich ohne Namen „Anlegen“ wähle · Dann steht
  der Fokus im Feld „Name“ Und das Feld ist mit „Name fehlt“ beschrieben Und der Text wird angesagt

### Rollen, Namen, Bilder

**REQ-007 — Richtige Rollen und Zustände.** Kein `aria-selected` auf Knöpfen oder Links:
Umschalter melden `aria-pressed`, gewählte Zeilen in Liste/Detail `aria-current`. Eine Zeile mit
eigenem Kästchen hat Kästchen und Zeilenknopf nebeneinander, nicht ineinander. Quelle: Y11-07,
Y11-08. Offline: offline vollständig.

- AC-016: Angenommen `/artikel` mit gewähltem Artikel · Dann meldet axe kein `aria-allowed-attr`
  Und die gewählte Zeile hat `aria-current="true"`
- AC-017: Angenommen Übersicht mit „Fenster Wohnzimmer“ · Dann liegt das Kästchen „Fenster
  Wohnzimmer erledigt“ neben dem Zeilenknopf, nicht darin (axe: kein `nested-interactive`)

**REQ-008 — Bilder und Symbole.** Fotos haben einen Alternativtext (den Namen des Rezepts bzw.
Eintrags); Fotos ohne Namen gelten als Schmuck (`alt=""`). Symbole sind für Screenreader
ausgeblendet. Quelle: Y11-09. Offline: offline lesend.

- AC-018: Angenommen Erleben · Dann meldet axe kein `image-alt` Und Symbole stehen nicht als
  namenlose Bilder im Baum

**REQ-009 — Sichtbarer Text ist Teil des Namens.** Der zugängliche Name eines Bedienelements
enthält seinen sichtbaren Text, z. B. heißt der Tag im Wochenstreifen „Mo 21, Mango-Curry …“
statt „Montag, 21. Dezember: Rezept“. Quelle: Y11-10. Offline: offline vollständig.

- AC-019: Angenommen Übersicht · Dann enthält der Name des Tages „Mo 21“ den sichtbaren Text
  Und der Profilknopf heißt „Enrico (Test) Einstellungen“ o. ä. mit dem sichtbaren Text

**REQ-010 — Texte für Screenreader stimmen.** „Voriges Jahr“/„Nächstes Jahr“, und die Zutaten-
Knöpfe sagen den Artikel ohne falsche Einzahl. Quelle: Y11-16. Offline: offline vollständig.

- AC-020: Angenommen Kalender, Jahr · Dann heißen die Pfeile „Voriges Jahr“ und „Nächstes Jahr“

**REQ-011 — Kein Tab-Stopp ohne Rolle.** Die Karte „Wie war's?“ ist kein eigener Tab-Stopp; ihr
Knopf bleibt erreichbar. Quelle: Y11-17. Offline: offline lesend.

- AC-021: Angenommen Übersicht mit „Wie war's?“ · Wenn ich durch die Karte tabbe · Dann kommt
  kein Stopp auf der Karte selbst, nur „Mango-Curry: Sterne und Kommentar“

**REQ-012 — Agent-Antworten werden angesagt.** Eine fertige Antwort des KI-Agents wird einmal
höflich angesagt (Live-Region), nicht Wort für Wort. Quelle: Y11-18. Offline: nur online (Agent).

- AC-022: Angenommen ein Chat · Wenn eine Antwort fertig ist · Dann steht ihr Text einmal in einer
  `aria-live="polite"`-Region

### Seitenstruktur

**REQ-013 — Titel, Überschriften, Landmarken, Sprunglink, Navigation.** Jede Seite hat einen
eigenen Titel („Einkaufsliste – Housekeeping“). Seitentitel sind Ebene 1, Abschnitte Ebene 2,
Fenstertitel Ebene 2. Die Seite hat `main` und eine `nav` „Hauptnavigation“ mit Links und
`aria-current="page"` statt Tab-Liste. Ein „Zum Inhalt“-Link ist der erste Tab-Stopp und springt
in den Inhalt. Am Handy kommt der Seitenkopf in Lese- und Tab-Reihenfolge vor dem Inhalt. Quelle:
Y11-11, Y11-12. Offline: offline vollständig.

- AC-023: Angenommen `/liste` · Dann ist der Titel „Einkaufsliste – Housekeeping“
- AC-024: Angenommen Desktop, Seite geladen · Wenn ich einmal Tab drücke · Dann steht der Fokus auf
  „Zum Inhalt“ · Wenn ich Enter drücke · Dann steht der Fokus im Inhalt (`main`)
- AC-025: Angenommen Pixel 7, `/liste` · Wenn ich Tab drücke · Dann kommen Glocke, Verwalten und
  Profil vor den Posten
- AC-026: Angenommen Übersicht · Dann gibt es genau eine Überschrift Ebene 1 Und die Abschnitte
  sind Ebene 2

### Kontrast und Zoom

**REQ-014 — Kontraste.** Die Linie leerer Kästchen (`checkLine`) erreicht ≥ 3:1 auf Karte und
Seite in allen 9 Themes, hell und dunkel; Text ≥ 4,5:1, auch `accent` auf `accentSoft`. Ein
Unit-Test rechnet alle Paare nach. Quelle: Y11-02, Y11-14. Offline: offline vollständig.

- AC-027: Angenommen ein Theme hell oder dunkel · Dann ist `checkLine` zu `surface` und `bg`
  ≥ 3:1 Und `accent` zu `accentSoft` ≥ 4,5:1

**REQ-015 — 200 % Zoom auf der Einkaufsliste.** Bei 640×400 CSS-px bleiben mehrere Posten
sichtbar: Kopf, Hinweise und das feste Eingabefeld nehmen zusammen höchstens die Hälfte der Höhe.
Quelle: Y11-15. Offline: offline vollständig.

- AC-028: Angenommen `/liste` bei 640×400 · Dann sind mindestens drei Posten ganz sichtbar

### Tooltips

**REQ-016 — Symbolknöpfe zeigen am Desktop ihren Namen.** Ein reiner Symbolknopf zeigt beim
Hovern denselben Text wie sein zugänglicher Name. Quelle: D11-03. Offline: offline vollständig.

- AC-029: Angenommen Rezept am Desktop · Wenn die Maus auf dem Stift ruht · Dann erscheint
  „Bearbeiten“

## Entscheidungen

1. **Toast hält an, statt länger zu stehen.** Halten bei Fokus oder Zeiger (WCAG 2.2.1); danach
   die Restzeit, mindestens 2 s. Keine Tastenkombination zum Toast. Von mir entschieden.
2. **Fokus nach „Rückgängig“:** zurück an das Element, das vor dem Toast den Fokus hatte; gibt es
   das nicht mehr, auf den Inhalt (`main`). Von mir entschieden.
3. **Abdunklung ohne `tabindex`.** Sie bleibt ein Druckbereich für Maus und Touch, hat aber weder
   Rolle noch Tab-Stopp; react-native-webs Fokusfalle landet damit am Fensteranfang. Von mir
   entschieden.
4. **Rolle `dialog` bleibt** auch für Rückfragen; react-native-web setzt sie fest. Der sichere
   Startfokus auf „Abbrechen“ deckt das Wichtigste von `alertdialog` ab. Von mir entschieden.
5. **Leertaste zentral.** Ein Tastaturhelfer in `packages/ui` (am App-Start installiert) gibt der
   Leertaste auf Kästchen, Optionen, Schaltern und Tabs die Wirkung von Enter, beim Loslassen wie
   bei echten Kästchen; die Seite scrollt dabei nicht. So gilt es auch für Optionen in Funktionen
   außerhalb von `packages/ui`. Von mir entschieden.
6. **Fehler-Fokus nur mit feinem Zeiger oder Tastatur.** Am Handy würde ein Fokus außerhalb des
   Tipps die Tastatur ohne Tipp öffnen bzw. den Cursor ohne Tastatur setzen (Spec 0117,
   Entscheidung 7); dort sagt die Live-Region den Fehler. Von mir entschieden.
7. **Zeilen-Name aus sichtbarem Text.** `ListRow` hängt Titel und Untertitel an einen eigenen
   Namen an, wenn sie darin fehlen. Von mir entschieden.
8. **Navigation als Links.** Hauptnavigation (Tab-Leiste am Handy und Seitenleiste) wird
   `role="navigation"` mit Links und `aria-current="page"`; damit entfallen Pfeiltasten dort
   (Links sind je ein Tab-Stopp, wie im Web üblich). Die Adresse an den Links bleibt Spec 0197.
   Von mir entschieden.
9. **`checkLine` wird je Theme nachgedunkelt bzw. aufgehellt**, nur so weit, dass 3:1 erreicht
   ist; der Test in `contrast.test.ts` rechnet alle Themes nach. Von mir entschieden.
10. **Enter auf Links ohne Adresse.** react-native-web zeichnet einen Link ohne `href` als
    `<div role="link">` und überlässt Enter dem Browser, der nur echte `<a>` klickt. `linkEnter`
    in `packages/ui` gibt Enter an Hauptnavigation und „Zum Inhalt“ (bis Spec 0197 Adressen
    setzt). Von mir entschieden.
11. **Zeile mit Kästchen: Kästchen daneben.** `ListRow`/`CheckRow` (`beside`) und `KindLine`
    (`beside`) setzen das Kästchen links neben den Zeilenknopf; der Knopf behält die `testID`. Von
    mir entschieden.
12. **axe `label-content-name-mismatch` bleibt teilweise.** Die Regel ist experimentell und
    verlangt den ganzen sichtbaren Inhalt in Reihenfolge im Namen (auch „Lasagne (Di)“, Menge,
    Initialen). WCAG 2.5.3 verlangt die _Beschriftung_: Jeder Name beginnt mit dem sichtbaren
    Titel („Zucchini, …“, „Mo 21 Mango-Curry, …“), Sprachsteuerung trifft also. Die restlichen
    Treffer (Zusatzzeilen, andere Reihenfolge) bleiben bewusst. Von mir entschieden.
13. **axe `region` für „Zum Inhalt“ bleibt.** Der Sprunglink steht vor allen Landmarken, wie es
    sein soll; axe nimmt ihn nur als Sprunglink, wenn er ein `<a href="#id">` mit Ziel-ID ist, und
    eine feste ID auf `main` wäre bei mehreren gemounteten Seiten doppelt. Von mir entschieden.

## Daten

Entfällt: nur Oberfläche. Testdaten mit Präfix „F0194 “ in der lokalen Datenbank, am Ende gelöscht.

## Umsetzung

- [x] 1. Toast hält an, Fokus nach Rückgängig und nach „nicht da“ (AC-001 bis AC-003)
- [x] 2. Fokusring nur nach Tastatur beim Zurückgeben (AC-004, AC-005)
- [x] 3. Fenster: Name, Startfokus Rückfrage, Abdunklung (AC-006 bis AC-008)
- [x] 4. Leertaste, Pfeiltasten, Erleben-Fokus, Optionsgruppen (AC-009 bis AC-012)
- [x] 5. Jahresansicht und Monats-Chips (AC-013, AC-014)
- [x] 6. Formularfehler (AC-015)
- [x] 7. Rollen, Verschachtelung (AC-016, AC-017)
- [x] 8. Bilder, Symbole, Namen, Texte, Karte, Agent (AC-018 bis AC-022)
- [x] 9. Titel, Überschriften, Landmarken, Sprunglink, Navigation, Handy-Reihenfolge (AC-023 bis
      AC-026)
- [x] 10. Kontraste und Zoom (AC-027, AC-028)
- [x] 11. Tooltips (AC-029)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, axe vorher/nachher je Seite

## Nachweis

**Rot zuerst** (Logs unter `tmp/ux-review-11/fix-0194/red/`): `toast-contrast.log` (checkLine,
accent/accentSoft), `overlay.log` (Dialogname, Abdunklung, Startfokus), `toast-hover.log`,
`confirm-stacked.log` (Rückfrage über einem Fenster), `space-key.log`, `tabs-remount.log`,
`lists.log`, `kindline-beside.log`, `avatar-decorative.log`, `icon.log`, `field-error.log`,
`shell.log`, `skip-link.log`, `link-enter.log`, `tooltip.log`, `menu-tooltip.log`,
`input-modality.log`, `a11y-0194.log` (App-Hilfen: Jahr-Pfeile, Namen, Seitentitel).

**Unit-Tests:** `packages/ui` 161 Dateien grün; App `node --test` grün; `pnpm format:check`,
`pnpm check` und `pnpm build:web` grün (siehe PR).

**Wie ein Nutzer** (Playwright gegen den Dev-Server, Skripte `behave.cjs`, `extra.cjs`):

| Prüfung                                                                                           | Desktop hell | Desktop dunkel | Pixel 7 dunkel | iPhone 15 hell |
| ------------------------------------------------------------------------------------------------- | ------------ | -------------- | -------------- | -------------- |
| AC-001 Toast hält bei Maus (8 s) und Fokus (7 s)                                                  | ✓            | ✓              | Fokus ✓        | Fokus ✓        |
| AC-002/003 Fokus nach ⊘ und Rückgängig nicht auf `body`                                           | ✓            | ✓              | ✓              | ✓              |
| AC-006 Dialog nach Titel benannt                                                                  | ✓            | ✓              | ✓              | ✓              |
| AC-007 Rückfrage startet auf „Abbrechen“ (über dem Posten-Fenster)                                | ✓            | ✓              | ✓              | ✓              |
| AC-008 Abdunklung ohne Tab-Stopp                                                                  | ✓            | ✓              | ✓              | ✓              |
| AC-009 Leertaste hakt ab                                                                          | ✓            | ✓              | ✓              | ✓              |
| AC-011 Erleben: Pfeil rechts → Restaurants, Fokus bleibt auf dem Tab                              | ✓            | ✓              | ✓              | ✓              |
| AC-013 Jahresansicht ein Tab-Stopp                                                                | ✓            | ✓              | ✓              | ✓              |
| AC-014 Pfeil rechts → nächster Tag                                                                | ✓            | –              | –              | –              |
| AC-015 „Markt anlegen“ leer: Fokus im Feld, „Name fehlt“ verbunden und angesagt                   | ✓            | –              | –              | –              |
| AC-004 kein Ring nach Schließen per Zeiger / AC-005 Ring nach Tastatur + Escape                   | ✓ / ✓        | ✓ / –          | ✓ / –          | ✓ / –          |
| AC-023 Titel „Einkaufsliste – Housekeeping“                                                       | ✓            | ✓              | ✓              | ✓              |
| AC-024 erster Tab „Zum Inhalt“, Enter → `main`                                                    | ✓            | ✓              | –              | –              |
| AC-025 Handy: Glocke, Verwalten, Profil vor den Posten                                            | –            | –              | ✓              | ✓              |
| AC-026 Übersicht: eine Ebene 1, Abschnitte Ebene 2                                                | ✓            | –              | –              | –              |
| AC-028 200 % (640×400): Eingabe scrollt mit, Kopf + Leiste ≈ 37 % der Höhe, 2–3 Posten (vorher 1) | teilweise    | teilweise      | –              | –              |
| AC-029 Tooltip „Mehr zur Einkaufsliste“ = Name                                                    | ✓            | ✓              | –              | –              |

Screenshots: `tmp/ux-review-11/fix-0194/shots/`. Testdaten „F0194 Testposten“ danach gelöscht.

**axe-core vorher → nachher** (WCAG 2.0–2.2 A/AA + best-practice, `axe-pages.cjs`; vorher =
`develop` 016a15c9 auf demselben Dev-Server):

| Seite                           | Desktop hell  | Desktop dunkel | Pixel 7 dunkel | iPhone 15 hell |
| ------------------------------- | ------------- | -------------- | -------------- | -------------- |
| `/`                             | 49 → 14       | 48 → 14        | 40 → 13        | 39 → 11        |
| `/erleben`                      | 56 → 4        | 55 → 4         | 52 → 5         | 51 → 3         |
| `/erleben?ansicht=restaurants`  | 24 → 5        | 23 → 5         | 21 → 5         | 21 → 4         |
| `/erleben?ansicht=aktivitaeten` | 21 → 3        | 20 → 3         | 18 → 3         | 19 → 3         |
| `/kalender`                     | 35 → 16       | 34 → 16        | 35 → 9         | 34 → 7         |
| `/liste`                        | 38 → 11       | 37 → 11        | 32 → 8         | 30 → 5         |
| `/einkaufen`                    | 49 → 8        | 48 → 8         | 45 → 8         | 44 → 6         |
| `/haushalt`                     | 33 → 8        | 32 → 8         | 29 → 7         | 27 → 4         |
| `/ki-agent`                     | 12 → 1        | 11 → 1         | 8 → 1          | 9 → 1          |
| `/reisetaschen`                 | 34 → 6        | 33 → 6         | 13 → 6         | 14 → 6         |
| `/reisen`                       | 12 → 3        | 10 → 3         | 8 → 3          | 10 → 3         |
| `/artikel`                      | 63 → 10       | 62 → 10        | 64 → 10        | 46 → 6         |
| `/maerkte`                      | 53 → 3        | 50 → 3         | 7 → 3          | 9 → 3          |
| `/dauerposten`                  | 7 → 1         | 6 → 1          | 4 → 1          | 5 → 1          |
| `/mitglieder`                   | 26 → 5        | 24 → 5         | 19 → 3         | 19 → 1         |
| `/feedback`                     | 25 → 1        | 24 → 1         | 21 → 1         | 22 → 1         |
| `/einstellungen`                | 13 → 1        | 13 → 1         | 20 → 1         | 21 → 1         |
| `/verwalten`                    | 20 → 1        | 20 → 1         | 18 → 1         | 19 → 1         |
| `/aufgabe-verlauf`              | 7 → 1         | 7 → 1          | 4 → 1          | 5 → 1          |
| **Summe**                       | **577 → 102** | **557 → 102**  | **458 → 89**   | **444 → 68**   |

Vorher (Desktop hell): `region` 288, `aria-allowed-attr` 128, `label-content-name-mismatch` 103,
`image-alt` 23, `color-contrast` 20, `nested-interactive` 15. Nachher: nur noch
`label-content-name-mismatch` (Entscheidung 12) und `region` 1 je Seite für „Zum Inhalt“
(Entscheidung 13).

**Offen / Grenzen:**

- Kein echter Screenreader (VoiceOver/TalkBack) geprüft; AC-022 (Live-Region des Agents) nur per
  Unit-Test, der Agent braucht Netz und Kosten.
- e2e-Specs prüfen noch die alten Attribute (nicht angepasst, Auftrag): `aria-selected` an
  Navigation (`tab-*`/`nav-*` in `rundgang-uebersicht-0057`, `rundgang-agent-rahmen-0069`,
  `rundgang-runde-5-navigation-0114`, `rundgang-sport-fortschritt-0137`), an Chips jetzt
  `aria-pressed` (`rundgang-plan` eater/cook, `rundgang-haushalt` wd-, `rundgang-artikel`
  Filter, `rundgang-agent-verhalten-1203`), Listen-Einträge jetzt `aria-current`
  (`rundgang-restaurants-aktivitaeten-0024`), Tage `aria-pressed` (`rundgang-uebersicht:78`
  today-week, `rundgang-kalender-tag` month-day/day-panel-day). Vor dem Release anpassen.
- AC-028 teilweise: Bei 640×400 bleiben Seitenkopf (≈ 85 px) und Tab-Leiste (≈ 62 px) fest; ganz
  sichtbar sind 2 Posten und ein angeschnittener dritter. Kopf und Leiste weiter schrumpfen wäre
  eine eigene Layout-Änderung für alle Seiten.
- Am Handy heißt der Profilknopf weiter „Profil und Einstellungen“ (e2e nutzt den Namen); er zeigt
  keinen Text, also kein Widerspruch zu REQ-009.
