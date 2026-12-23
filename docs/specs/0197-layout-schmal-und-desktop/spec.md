---
status: freigegeben
datum: 2026-12-22
---

# 0197 — Layout schmal und groß, Desktop-Details

**Quelle:** Review 11, Bereich „desktop“ (D11-02, D11-04 bis D11-08, D11-11, D11-12) und
„android-chrome“ (A11-03, A11-04, A11-05, A11-07, A11-10, A11-11). D11-01 gehört zu Spec 0190,
D11-03, D11-09 und D11-10 zu Spec 0194. **Kritischer Pfad:** nein (keine Migration, kein Sync, keine
RLS; nur Darstellung und Bedienung).

## Ziel

Die App bleibt lesbar, wenn das Fenster schmal ist (iPad hochkant, halbes Laptop-Fenster, Android mit
großer Schrift): Wörter brechen nie mitten im Wort, Liste und Detail stehen nur nebeneinander, wenn
beide Platz haben. Am Desktop verhält sie sich wie eine Webseite: Einträge der Seitenleiste öffnen
mit ⌘-Klick einen neuen Tab, ⌘P druckt ein Rezept sauber, Zutaten lassen sich markieren, und
nichts führt in eine Sackgasse. Am Android-Handy stört beim Tippen keine Tab-Leiste, und Ziehen am
Listenanfang lädt die App nicht neu.

## Nicht-Ziele

- Keine automatische Silbentrennung: Spec 0057, REQ-004 bleibt (Entscheidung 2).
- Kein Druck-Stylesheet für andere Seiten als das Rezept; „Als PDF herunterladen“ bleibt.
- Tooltips, Tastatur an Reitern und der Tab-Stopp „Schließen“ (Spec 0194); Zurück-Taste (Spec 0190).
- Die Seitenleiste selbst bleibt ab 700 px; die Seite „Verwalten“ bleibt für Handys der Hub.

## Anforderungen

### Schmale Fenster

**REQ-001 — Liste und Detail nur mit Platz (D11-02).** Liste und Detail stehen erst ab 900 px
Fensterbreite nebeneinander. Darunter zeigt die Seite nur die Liste, und ein Eintrag öffnet sich wie
am Handy (Fenster oder eigene Seite); die Seitenleiste bleibt. Gilt für Artikel, Märkte & Bereiche,
Reisetaschen, Aufgaben, Einstellungen, Mitglieder, Feedback sowie Rezepte, Restaurants und
Aktivitäten (Schnellansicht).
Offline: offline lesend.

- AC-001: Angenommen ein Fenster 820 px breit · Wenn „Märkte & Bereiche“ · Dann nur die Märkte, ohne „Laufreihenfolge“ daneben; ein Markt öffnet seine Seite mit „‹ Märkte“
- AC-002: Angenommen 800 px · Wenn „Artikel“ und ein Artikel · Dann öffnet er als Fenster, kein leerer Bereich „Wähl einen Artikel aus“
- AC-003: Angenommen 900 und 1440 px · Wenn dieselben Seiten · Dann Liste und Detail nebeneinander wie bisher

**REQ-002 — Namen brechen nur zwischen Wörtern (A11-03, D11-02).** In Zeilen mit Knöpfen rechts
(Einkaufen, Zutaten, Posten) ist die Namensspalte mindestens so breit wie ihr längstes Wort (höchstens
die Zeile); reicht der Platz nicht, rutschen Menge und Knöpfe in eine zweite Zeile, rechtsbündig.
Ebenso rutscht ein Knopf neben einer Abschnittsüberschrift („Zutaten“ mit „– 4 + Portionen“) unter sie,
statt aus dem Bild zu ragen.
Offline: offline vollständig.

- AC-004: Angenommen 277 px Fensterbreite (360 px mit 130 % Schrift) · Wenn „Einkaufen“ · Dann kein Name ist mitten im Wort umgebrochen („Zucchini“, „Knoblauch“, „Gehackte Tomaten“)
- AC-005: Angenommen 317 px · Wenn ein Rezept mit „Tomatenmark“ · Dann steht „Tomatenmark“ ganz in einer Zeile
- AC-006: Angenommen 390 px mit normaler Schrift · Wenn dieselben Seiten · Dann bleiben Menge und Knöpfe in der Zeile des Namens

**REQ-003 — Jahresansicht bei 360 px (A11-05).** Unter 400 px Breite zeigt das Jahr zwei Monate je
Zeile statt drei. Offline: offline lesend.

- AC-007: Angenommen 360 px · Wenn Kalender → Jahr · Dann zwei Monate nebeneinander, jede Tageszelle mindestens 18 px breit
- AC-008: Angenommen 412 px oder breiter · Dann drei (Tablet) bzw. vier (Desktop) wie bisher

**REQ-004 — Platzhalter passt (A11-07).** „Was fehlt?“ zeigt „Was fehlt? z. B. 2 Käse“. Offline:
offline vollständig.

- AC-009: Angenommen 360 px · Wenn die Liste · Dann steht der Platzhalter ganz im Feld

### Desktop

**REQ-005 — Eine „Auswahl“ in Erleben (D11-04).** Der Filter heißt „In der Auswahl“ mit ✓; das ⊕
neben den Reitern bleibt der „Auswahlmodus“. Offline: offline lesend.

- AC-010: Angenommen Erleben · Wenn die Filterzeile von Rezepten, Restaurants oder Aktivitäten · Dann heißt der Chip „In der Auswahl“ mit ✓-Symbol, kein zweites „⊕ Auswahl“

**REQ-006 — Kein „‹ Verwalten“ in die Sackgasse (D11-05).** Ab 700 px zeigen Seiten unter
Verwalten kein „‹ Verwalten“, wenn es zur Seite „Verwalten“ führen würde (die Seitenleiste zeigt
dieselben Einträge); ein Zurück zu einem Bereich („‹ Liste“) oder zur eigenen Liste („‹ Märkte“)
bleibt. Am Handy bleibt alles. Offline: offline lesend.

- AC-011: Angenommen 1440 px · Wenn Seitenleiste → Artikel · Dann kein „‹ Verwalten“ im Kopf
- AC-012: Angenommen 1440 px, Liste → ⋯ → Artikel · Dann „‹ Liste“ wie bisher; am Handy „‹ Verwalten“ wie bisher

**REQ-007 — Seitenleiste zeigt, dass sie scrollt (D11-06).** Der Verwalten-Teil blendet am unteren
Rand aus, solange darunter noch Einträge kommen, und am oberen, sobald gescrollt ist. Offline:
offline vollständig.

- AC-013: Angenommen 1440×790 · Wenn die Seitenleiste · Dann ist ihr unterer Rand ausgeblendet; ganz nach unten gescrollt nicht mehr, dafür der obere

**REQ-008 — Blättern an der Lasche (D11-07).** Beim Ziehen eines Eintrags blättert auch das
Halten auf der sichtbaren Lasche ganz am Rand. Ersetzt die Aussparung der äußersten 20 px aus Spec
0016, Planentscheidung 4. Offline: wie das Ziehen selbst.

- AC-014: Angenommen ein Eintrag wird gezogen · Wenn er 1 s auf der rechten Lasche (äußerste 20 px) gehalten wird · Dann blättert die Woche weiter

**REQ-009 — Rezept drucken (D11-08).** ⌘P (Drucken des Browsers) auf einer Rezeptseite oder einem
Rezept daneben druckt nur das Rezept über alle Seiten: Titel, Angaben, Beschreibung, Zutaten,
Zubereitung, Notizen, Links, wie im PDF; ohne Seitenleiste und Knöpfe. Offline: offline vollständig.

- AC-015: Angenommen „Lasagne“ · Wenn gedruckt wird · Dann enthält der Druck alle Schritte, alle Zutaten ganz („Rote Linsen“), keine „Foto ändern“, „Entwicklung“ oder Knöpfe
- AC-016: Angenommen eine Seite ohne Rezept · Wenn gedruckt wird · Dann druckt der Browser wie bisher

**REQ-010 — Seitenleiste mit echten Links (D11-11).** Bereiche und Verwalten-Einträge der
Seitenleiste sind Links: ⌘-Klick, Mittelklick und „Link in neuem Tab öffnen“ öffnen einen neuen
Tab; ein normaler Klick bleibt wie bisher. Offline: offline lesend.

- AC-017: Angenommen 1440 px · Wenn ⌘-Klick auf „Kalender“ · Dann öffnet sich /kalender in einem neuen Tab, der alte Tab bleibt
- AC-018: Angenommen ein Verwalten-Eintrag · Dann trägt er die Adresse seiner Seite (z. B. /artikel)

**REQ-011 — Zutaten markieren (D11-12).** Menge und Name einer Zutat lassen sich mit der Maus
markieren und kopieren, auch in Safari; ein Klick ohne Markierung öffnet die Zutat wie bisher.
Offline: offline vollständig.

- AC-019: Angenommen ein Rezept am Desktop (Chromium und WebKit) · Wenn mit gedrückter Maus über drei Zutaten gezogen wird · Dann sind Mengen und Namen markiert und kein Fenster öffnet sich
- AC-020: Angenommen ein Klick auf eine Zutat · Dann öffnet ihr Fenster wie bisher

### Android

**REQ-012 — Keine Tab-Leiste über der Android-Tastatur (A11-04).** Hat ein Textfeld den Cursor und
ist das Fenster bei gleicher Breite mindestens 150 px niedriger als das höchste dort gemessene (Android
verkleinert die Seite, Spec 0032, Entscheidung 2), verschwinden Tab-Leiste und ihr Platz wie auf dem
iPhone. Nur bei Fingerbedienung. Offline: offline vollständig.

- AC-021: Angenommen Pixel 7, Liste · Wenn „Was fehlt?“ den Cursor hat und das Fenster 300 px niedriger wird · Dann keine Tab-Leiste; Cursor weg oder Fenster wieder hoch: Tab-Leiste wieder da
- AC-022: Angenommen das Fenster wird niedriger ohne Cursor in einem Feld, oder breiter/schmaler (Drehen) · Dann bleibt die Tab-Leiste

**REQ-013 — Kochmodus: Wischen auf der ganzen Fläche (A11-10).** Am Handy wirkt Wischen auch auf
der Zutatenliste unter dem Schritt. Offline: offline vollständig.

- AC-023: Angenommen Kochmodus am Handy mit aufgeklappten Zutaten · Wenn auf den Zutaten nach links gewischt wird · Dann Schritt 2

**REQ-014 — Ziehen am Listenanfang lädt nicht neu (A11-11).** Seite und Hauptbereich geben das
Überziehen nicht an den Browser weiter (`overscroll-behavior-y: contain`), so löst Chrome im Tab kein
Neuladen aus. Offline: offline vollständig.

- AC-024: Angenommen die App im Chrome-Tab · Dann haben `html` und `body` `overscroll-behavior-y: contain`

## Entscheidungen

1. **REQ-001:** Schwelle 900 px Fensterbreite (`SPLIT_MIN_WIDTH`, `useBreakpoint().split`). Bei 900
   war im Review alles lesbar, bei 820 nicht; 820 ist ein iPad Air hochkant. Die Seitenleiste bleibt
   ab 700 px, unter 900 öffnen Einträge wie am Handy. Gemessen am Fenster, nicht an der Spalte: die
   Seiten entscheiden damit auch, ob ein Eintrag Fenster oder Seite wird.
2. **REQ-002:** Keine automatische Silbentrennung (Spec 0057, REQ-004, Enricos Entscheidung). Stattdessen
   bekommt die Namensspalte `min-width: auto` mit `max-width: 100%` (der Browser begrenzt das Flex-Minimum „längstes Wort“ auf die Zeilenbreite), und die Zeile bricht ihre Knöpfe um.
   Ein Wort, das breiter als die ganze Zeile ist, bricht weiter (sonst ragte es heraus).
3. **REQ-005:** Den Filter umbenennen statt die Bedienelemente zusammenzulegen: Der Modus schaltet
   ⊕ auf Karten, der Filter zeigt Gewähltes – zwei Wirkungen, jetzt mit zwei Namen und Symbolen.
4. **REQ-006:** Weglassen statt umleiten: Die Seitenleiste ist ab 700 px immer da und zeigt den Ort;
   ein „‹ Verwalten“, das nur die Seitenleiste wiederholt, ist überflüssig. Die Seite „Verwalten“
   bleibt erreichbar (Adresse, Übersicht).
5. **REQ-007:** Ausblenden mit einer Maske wie die Chip-Zeilen (Review 0003), statt die Leiste zu
   verdichten; die Einträge behalten ihre 44 px.
6. **REQ-008:** Die äußersten 20 px blättern wieder. Die Aussparung galt der Zurück-Geste; die
   beginnt nur am Rand, ein Ziehen kommt aber aus der Mitte.
7. **REQ-009:** Eine eigene Druckfassung aus denselben Daten wie das PDF (`recipePdfContent`), die
   nur im Druck erscheint, statt die App-Oberfläche per CSS umzubauen: die Seiten stehen in
   absoluten Ebenen und Scrollbereichen, die im Druck nur eine Seite ergeben.
8. **REQ-011:** Die Zeile bleibt für Vorleser ein Knopf (`role="button"`), ist im Web aber kein
   `<button>`-Element mehr: in Safari lässt sich Text in einem `<button>` nicht markieren. Ein Klick,
   der eine Markierung in der Zeile hinterlässt, öffnet nichts.
9. **REQ-012:** Eigene Erkennung neben `keyboard.web.ts` (Fokus im Textfeld und Fenster um 150 px
   niedriger als das höchste bei gleicher Breite, nur `pointer: coarse`; das Höchste wächst nur, so
   zählt die Tastatur auch, wenn sie zwischen zwei Feldern kurz stehen bleibt) und ein eigenes Attribut
   `data-layout-keyboard`; es blendet nur Tab-Leiste und ihren Platz aus. `keyboard.open` bleibt auf
   Android falsch, damit Fenster und Felder nicht anders gleiten als heute (Spec 0032, Entscheidung 2).
10. **REQ-014:** `contain` statt `none`: das Federn bleibt, nur das Weitergeben an den Browser endet.

## Daten

Entfällt: nur Darstellung. Testdaten mit Präfix „F0197 “, am Ende gelöscht.

## Umsetzung

- [x] 1. `split` in `useBreakpoint`, `ListDetail` und die Seiten (AC-001 bis AC-003)
- [x] 2. Namensspalte mit Mindestbreite, Knöpfe umbrechen: `ListRow`, Einkaufen (AC-004 bis AC-006)
- [x] 3. Jahr mit zwei Spalten unter 400 px (AC-007, AC-008), Platzhalter (AC-009)
- [x] 4. „In der Auswahl“ (AC-010)
- [x] 5. „‹ Verwalten“ ab 700 px weglassen (AC-011, AC-012)
- [x] 6. Seitenleiste: Maske (AC-013), Links (AC-017, AC-018)
- [x] 7. Lasche blättert (AC-014)
- [x] 8. Rezept drucken (AC-015, AC-016)
- [x] 9. Zutaten markieren (AC-019, AC-020)
- [x] 10. Android: Tab-Leiste über der Tastatur (AC-021, AC-022), Skill `mobile-sheets-keyboard`
- [x] 11. Kochmodus wischen (AC-023), Überziehen (AC-024)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; Playwright Desktop 800,
      820, 1024, 1440, 1920, Pixel 7, 360×740, 277 px, ein WebKit-Lauf, hell und dunkel

## Nachweis

- Rot zuerst: `tmp/ux-review-11/fix-0197/red/` (ui 12, core 5, Node-Skript 3 rot; dazu
  `red-name-width.log`, `red-section-wrap.log` aus der Browserprüfung, siehe unten).
- `pnpm format:check && pnpm check` grün (inkl. Abdeckung, knip), `pnpm build:web` grün.
- Browserprüfung erst nach dem Grün: `min(min-content, 100%)` ist kein gültiges CSS, der Browser
  verwarf es (bei 277 px noch „Zucchi|ni“). Jetzt `min-width: auto` + `max-width: 100%` mit eigenem
  Test; dabei fiel „Portionen“ neben „Zutaten“ bei 277 px aus dem Bild → Abschnittskopf bricht um.
- Playwright (Skripte `tmp/ux-review-11/fix-0197/s01`–`s08`), Chromium, falls nicht anders genannt:
  - AC-001–003: 800/820 px Märkte, Artikel, Erleben, Haushalt, Einstellungen, Mitglieder, Feedback,
    Reisetaschen, Dauerposten, Liste, Kalender einspaltig ohne Wortbruch und ohne Querscrollen;
    1024 (WebKit), 1440, 1920 (dunkel) nebeneinander wie bisher.
  - AC-004–006: 277 px (2 Läufe), 317 px (WebKit), 360, 390 (dunkel): kein Name im Wort gebrochen
    in Liste, Einkaufen und Rezept (nur an Bindestrichen); bei 390 px Knöpfe in der Namenszeile.
  - AC-007: 360 px zwei Monate, Tageszelle ≥ 20 px; 277 px 14,5 px, lesbar.
  - AC-009: Platzhalter passt bei 360 und 390 px; bei 277 px (≙ 130 % Schrift) abgeschnitten.
  - AC-010–013, AC-015–018: 1440 px hell: „In der Auswahl“, kein „‹ Verwalten“ aus der Seitenleiste,
    „‹ Liste“ bei `von=liste`; Maske oben/unten; alle Einträge `<a>`, ⌘-Klick öffnet neuen Tab;
    PDF des Drucks: ganzes Rezept, keine App-Oberfläche.
  - AC-014: Halten bei x = 1405, 1425, 1432 blättert (3/3).
  - AC-019–020: Chromium und WebKit: Zutaten markierbar, Markieren öffnet nichts, Klick und Enter
    öffnen (je 1/1).
  - AC-021–022 (Tastatur nachgestellt: Fokus + Fenster 320 px niedriger): Tab-Leiste weg, nach dem
    Schließen und beim Drehen wieder da (Pixel 7 und 360 dunkel, je 2/2).
  - AC-023–024: Wischen auf den Zutaten blättert vor und zurück, senkrechtes Ziehen scrollt
    (2/2); `overscroll-behavior-y: contain` auf html und body.
