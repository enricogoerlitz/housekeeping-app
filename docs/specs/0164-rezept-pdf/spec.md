---
status: freigegeben
datum: 2026-12-20
---

# 0164 — Rezept als PDF herunterladen und teilen

**Quelle:** Wunsch von Enrico vom 20.12.2026: „Rezept-PDF-Export inkl. Foto. Und wenn möglich nicht
nur herunterladen, sondern auch teilen, z. B. direkt an WhatsApp – damit ich einem Freund ein Rezept
als PDF schicken kann, der die App nicht hat. Beides ins ⋯-Menü des Rezepts: ‚als PDF
herunterladen‘ und ‚PDF teilen‘ – nicht irgendwo auf die Seite.“ Freigegeben am selben Tag.
**Kritischer Pfad:** nein (keine Daten, kein Schema, kein Sync; neue Abhängigkeit siehe
Entscheidung 3).

## Ziel

Ein Rezept lässt sich als hübsches PDF mit Foto speichern oder direkt über das Teilen-Menü des
Geräts (z. B. WhatsApp) an jemanden schicken, der die App nicht hat. Das PDF zeigt, was die Seite
gerade zeigt – Portionen und Variante eingeschlossen – und klappt auch offline.

## Nicht-Ziele

- Keine Sammlung als PDF; die Einträge gibt es nur bei der Art „Rezept“.
- Kein Teilen von Restaurants oder Aktivitäten als PDF (als Text seit Spec 0162).
- Keine Druckansicht, keine Auswahl von Varianten oder Abschnitten in einem eigenen Fenster.
- Kein Link in die App im PDF (die Empfänger haben keinen Zugang).

## Anforderungen

### Menü und Datei

**REQ-001 — Zwei Einträge im ⋯ des Rezepts.** Im ⋯ eines Rezepts (nicht einer Sammlung) stehen
„Als PDF herunterladen“ und „Als PDF teilen“, nach „Zu Sammlung hinzufügen“ und vor „Löschen“.
Quelle: Wunsch. Offline: offline vollständig.

- AC-001: Angenommen das Rezept „Lasagne“ · Wenn ich ⋯ öffne · Dann stehen dort „Zur Auswahl
  hinzufügen“, „Rezept importieren“, „Zu Sammlung hinzufügen“, „Als PDF herunterladen“, „Als PDF
  teilen“, „Löschen“ in dieser Reihenfolge
- AC-002: Angenommen die Sammlung „Sommerfest“ · Wenn ich ⋯ öffne · Dann gibt es keinen der beiden
  PDF-Einträge

**REQ-002 — Herunterladen.** „Als PDF herunterladen“ erzeugt das PDF auf dem Gerät und gibt es dem
Browser als Datei `<Rezepttitel>.pdf`. Quelle: Wunsch. Offline: offline vollständig.

- AC-003: Angenommen „Lasagne“ · Wenn ich „Als PDF herunterladen“ wähle · Dann lädt der Browser
  „Lasagne.pdf“ herunter, die Datei beginnt mit „%PDF“ und ist nicht leer
- AC-004: Angenommen ein Titel „Pasta: Rot/Weiß? 🍝“ · Wenn der Dateiname entsteht · Dann heißt die
  Datei „Pasta Rot Weiß.pdf“; ein Titel nur aus Zeichen wie „🍝 / ?“ ergibt „Rezept.pdf“
- AC-005: Angenommen das PDF lässt sich nicht erzeugen (z. B. der Programmteil lädt nicht) · Wenn ich
  einen PDF-Eintrag wähle · Dann steht „Das PDF ließ sich nicht erstellen.“ und die Seite bleibt, wie
  sie war

### Inhalt

**REQ-003 — Was im PDF steht.** Das PDF zeigt das Rezept so, wie die Seite es gerade zeigt: Titel,
das Hauptfoto, Eckdaten (Portionen, Zeit, Küche, Gang, Variante), Beschreibung, Zutaten nach Gruppen
mit Mengen, Hinweisen und Zusatz, Zubereitung nummeriert (mit Vorlauf), Notizen, Links als Text und
klein unten „Aus Housekeeping · <Datum>“. Gewählte Portionen und Variante der Seite gelten; sonst
die Portionen des Rezepts und seine Standard-Variante. Quelle: Wunsch, Entscheidung 2. Offline:
offline vollständig.

- AC-006: Angenommen „Lasagne“ mit 4 Portionen, 60 Min, Küche „Italienisch“, Gang „Hauptgericht“
  und Beschreibung · Wenn das PDF entsteht · Dann steht unter dem Titel „4 Portionen · 60 Min ·
  Italienisch · Hauptgericht“ und darunter die Beschreibung
- AC-007: Angenommen „Mango-Curry“ mit 4 Portionen, auf der Seite 8 Portionen und die Variante „mit
  Hähnchen“ gewählt · Wenn das PDF entsteht · Dann stehen „8 Portionen“ und „Variante: mit Hähnchen“
  in den Eckdaten, „800 ml“ Kokosmilch statt „400 ml“, „Hähnchenbrust“ und ihr Schritt, aber weder
  „Räuchertofu“ noch dessen Schritt
- AC-008: Angenommen Zutaten ohne Gruppe, die Gruppe „Béchamel“ und die Untergruppe
  „Desserts/Waffeln“ · Wenn das PDF entsteht · Dann kommen erst die Zutaten ohne Gruppe, dann
  „Béchamel“ als Überschrift mit ihren Zutaten, dann „Desserts“ und darunter eine Ebene tiefer
  „Waffeln“
- AC-009: Angenommen die Zutat „1 Zwiebeln“ mit Hinweis „fein gehackt“ und Zusatz „rot“ · Wenn das
  PDF entsteht · Dann steht in ihrer Zeile die Menge „1“ und der Text „Zwiebeln · fein gehackt (rot)“;
  eine Zutat ohne Menge hat eine leere Mengenspalte
- AC-010: Angenommen drei Schritte, ein Vorlauf „Über Nacht einweichen“, die Notiz „Schmeckt
  aufgewärmt besser“ und der Link „https://example.org/x“ mit Bezeichnung „Original“ · Wenn das PDF
  entsteht · Dann steht unter „Zubereitung“ zuerst „Vorlauf: Über Nacht einweichen“, dann die Schritte
  1–3, unter „Notizen“ die Notiz und unter „Links“ „Original – https://example.org/x“
- AC-011: Angenommen ein Rezept ohne Beschreibung, Zutaten, Schritte, Notizen und Links · Wenn das PDF
  entsteht · Dann gibt es nur Titel, Eckdaten und die Fußzeile, keine leeren Überschriften
- AC-012: Angenommen heute ist der 20.12.2026 · Wenn das PDF entsteht · Dann steht unten auf jeder
  Seite „Aus Housekeeping · 20.12.2026“
- AC-013: Angenommen ein Rezept mit langem Text (40 Schritte) · Wenn das PDF entsteht · Dann hat es
  mehrere A4-Seiten und kein Text läuft über den unteren Rand oder in die Fußzeile

**REQ-004 — Zeichen.** Umlaute, ß, „ “, – und … erscheinen im PDF richtig; Zeichen, die die
Standardschrift nicht kann (Emoji, ⅓, →), werden ersetzt oder weggelassen, statt das PDF zu
verderben. Quelle: Entscheidung 3. Offline: –.

- AC-014: Angenommen der Text „Käse für Grüße – „gut“ … 🍝 ⅓ Tasse → fertig“ · Wenn er ins PDF
  geht · Dann steht dort „Käse für Grüße – „gut“ … 1/3 Tasse -> fertig“

**REQ-005 — Foto.** Das Hauptfoto steht oben, höchstens 80 mm hoch, im Seitenverhältnis. Es kommt
aus dem Gerätespeicher oder wird geladen; gibt es keins oder lässt es sich nicht laden (offline, nie
gesehen), entsteht das PDF ohne Foto. Quelle: Wunsch. Offline: offline vollständig.

- AC-015: Angenommen „Lasagne“ mit Foto · Wenn ich herunterlade · Dann zeigt die erste Seite das Foto
  über dem Titel
- AC-016: Angenommen ein Rezept, dessen Foto nicht geladen werden kann · Wenn ich herunterlade ·
  Dann entsteht das PDF ohne Foto und ohne Fehlermeldung

### Teilen

**REQ-006 — Als PDF teilen.** „Als PDF teilen“ gibt die Datei an das Teilen-Menü des Geräts
(Web Share mit Datei). Kann das Gerät keine Dateien teilen (die meisten Desktop-Browser), wird
heruntergeladen und es steht „Teilen geht hier nicht – PDF heruntergeladen“. Abbrechen des Menüs
zeigt nichts. Quelle: Wunsch, Entscheidung 1. Offline: offline vollständig (das Weiterschicken
selbst braucht je nach App Netz).

- AC-017: Angenommen ein Gerät, das Dateien teilen kann · Wenn ich „Als PDF teilen“ wähle · Dann
  bekommt das Teilen-Menü eine Datei „Lasagne.pdf“ vom Typ „application/pdf“ mit dem Titel „Lasagne“
- AC-018: Angenommen ein Gerät ohne Teilen von Dateien · Wenn ich „Als PDF teilen“ wähle · Dann wird
  „Lasagne.pdf“ heruntergeladen und es steht „Teilen geht hier nicht – PDF heruntergeladen“
- AC-019: Angenommen das Teilen-Menü ist offen · Wenn ich es abbreche · Dann erscheint keine Meldung
- AC-020: Angenommen der Browser lehnt das Teilen ab, weil das Erzeugen zu lange dauerte · Wenn das
  passiert · Dann steht „PDF ist fertig“ mit „Teilen“, und ein Tipp darauf öffnet das Teilen-Menü

## Entscheidungen

1. Teilen über die Web Share API mit Datei (`navigator.canShare({ files })`, dann
   `navigator.share({ files, title })`); ohne Unterstützung bleibt der Eintrag und lädt herunter,
   mit Hinweis. Der Eintrag wird nicht versteckt, damit das Menü auf allen Geräten gleich aussieht.
2. Inhalt = Zustand der Seite: Portionen und Variante aus der Adresse (`?portionen`, `?variante`,
   Spec 0019, REQ-013), sonst Rezept-Portionen und Standard-Variante. Nur das Hauptfoto (eigenes
   Foto, sonst das Beispielfoto der Demo), keine weiteren Fotos oder Videos. Der Zusatz für die
   Einkaufsliste steht wie auf der Seite in Klammern.
3. Abhängigkeit `jspdf` (4.2.1): erzeugt das PDF rein in JavaScript mit Zeilenumbruch
   (`splitTextToSize`), JPEG-Einbettung ohne Umkodieren und den Standardschriften (WinAnsi, Umlaute
   inklusive) – kleiner und gepflegter als `pdf-lib` (letzte Version 2021, Umbruch selbst zu bauen).
   Sie wird erst beim Tipp per `import()` geladen (eigener Teil des Web-Bundles, vom Service Worker
   vorgeladen, daher offline da). Ihr ES-Build enthält kein `eval`/`new Function`; die CSP bleibt
   unverändert. Optionale Pakete von jspdf (html2canvas, dompurify, canvg) nutzt die App nicht; das
   Installationsskript von `core-js` (nur ein Spendenhinweis) bleibt aus (`allowBuilds`). Metro
   legt sie trotzdem als eigene, nie geladene Teile ab; der Service Worker hält sie mit vor
   (zusammen rund 420 KB). Ein eigener Metro-Resolver, nur um sie wegzulassen, lohnt sich nicht.
4. Gestaltung nah an DESIGN.md (Thema Markthalle hell): Titel in Times fett (Serifenschrift wie
   Fraunces), Text in Helvetica, Abschnittsüberschriften im Akzent, A4 hoch, Ränder 18 mm,
   Seitenumbrüche, Fußzeile klein in gedämpfter Farbe. Eingebettete Schriften wären mehrere hundert
   KB groß und brächten für ein Rezept nichts.
5. Was ins PDF kommt (Abschnitte, Zeilen, Mengen als Text, Dateiname, Zeichenersatz) ist reine Logik
   in `packages/core` (`recipe-pdf.ts`), das Zeichnen mit jsPDF in
   `apps/app/src/features/recipes/recipe-pdf.ts`.
6. Lehnt der Browser `share()` ab, weil die Nutzergeste beim Erzeugen abgelaufen ist (iOS Safari ist
   streng), zeigt ein Hinweis „PDF ist fertig“ mit „Teilen“: der zweite Tipp ist eine neue Geste.
7. Das Beispielfoto der Demo (gebündelte Datei) wird im Web über seine Adresse im eigenen Ursprung
   gelesen (`expo-asset`, schon Teil von Expo, jetzt direkt eingetragen); eigene Fotos kommen über
   `loadPhoto` aus dem Gerätespeicher, nie über eine fremde Adresse.
8. OFFEN: In der installierten iOS-App (PWA) öffnet „Herunterladen“ das PDF je nach iOS-Version als
   Vorschau statt es zu speichern; Annahme: dort ist „Als PDF teilen“ (mit „In Dateien sichern“) der
   Weg, kein Sonderfall.

## Daten

Liest nur den Gerätespeicher (Rezept, Artikel, Foto). Schreibt nichts, kein Schema, kein Sync. Das
PDF enthält, was die Person bewusst weitergibt (Rezepttext, Foto); keine Namen von Mitgliedern,
keine Bewertungen, keine Kommentare, kein Link in die App.

## Umsetzung

- [x] 1. Core `recipePdfContent`, `pdfSafeText`, `recipePdfFileName` mit Vitest rot → grün
      (AC-004, AC-006–AC-012, AC-014)
- [x] 2. jsPDF als Abhängigkeit, Zeichnen in `recipe-pdf.ts` mit Seitenumbruch und Foto (AC-013,
      AC-015, AC-016)
- [x] 3. ⋯-Einträge, Herunterladen, Teilen mit Rückfall und Hinweisen (AC-001, AC-002, AC-003, AC-005,
      AC-017–AC-020)
- [x] 4. e2e `rundgang-rezept-pdf-0164.spec.ts`, 0054 angepasst (AC-001–AC-003, AC-017–AC-019)
- [x] 5. PDF selbst angesehen (Lasagne mit Foto und Gruppen, langes Rezept)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- Rot zuerst: `recipe-pdf.test.ts` (15 Tests) scheiterte ohne Modul („Cannot find module
  './recipe-pdf'“), danach grün.
- `pnpm format:check && pnpm check && pnpm build:web` grün. Web-Bundle: Haupt-Bundle +15 KB
  (9,052 → 9,067 MB; `expo-asset` war über `expo-font` schon darin), neue nachgeladene Teile jsPDF
  455 KB, html2canvas 202 KB, canvg 184 KB, DOMPurify 33 KB; Vorab-Cache 87 → 91 Dateien
  (13,0 → 13,8 MB). Der jsPDF-Teil enthält kein `eval`/`new Function`.
- e2e gegen den Produktions-Export mit CSP (lokale Datenbank mit Demo, `E2E_SKIP_RESET=1`, Handy):
  `rundgang-rezept-pdf-0164` (5 Tests) und `rundgang-bedienmuster-0054` grün; das Nachladen von
  jsPDF verletzt die CSP nicht. Die e2e-Tests entstanden zusammen mit dem Code, nicht vorher rot.
- Selbst angesehen (Node-Skript, Ghostscript nach PNG in `tmp/0164/`): Lasagne mit Foto, Gruppen,
  6 Portionen, Vorlauf, Notiz mit Emoji und ⅓, Link (2 Seiten); Mango-Curry „mit Hähnchen“; ein
  Rezept mit 40 Schritten (3 Seiten, Umbruch sauber, Fußzeile frei).
- Nicht geprüft: echtes Teilen auf iPhone und Android (WhatsApp) – das macht Enrico in der Vorschau
  (Entscheidungen 6 und 8).
