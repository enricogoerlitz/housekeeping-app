---
status: freigegeben
datum: 2026-12-05
---

# 0089 — Übergänge: Wischen

**Quelle:** UX-Review „Übergänge auf dem iPhone“ vom 05.12.2026 (`tmp/ux-review/REVIEW.md`), Befunde
U-04, U-10, U-11, U-12, U-13, U-14, U-36; von Enrico zum Beheben freigegeben: „ein richtig schönes und
angenehmes Verhalten“. Dazu die offene Entscheidung 7 aus Spec 0086 („0,3 s stören etwas. Wenn du es
fixen kannst, sehr gerne!“). Nachträge Enrico 05.12.: zu U-12 „bei den active Balken unten eine
Animation beim Wechseln. Z.B. von rechts nach links wischen, dass schon beim Wischen der Balken so
kleiner wird und in den nächsten rein … dann knallt der Header nicht so.“; zu U-13 (am eigenen Handy
bestätigt): Rezepte gescrollt (Suchzeile weg), zu Restaurants (Zeile kommt mit, gefällt ihm), zurück
zu Rezepte: die Vorschau zeigt die Filterzeile, beim Landen verschwindet sie schlagartig – die
Vorschau muss genau so aussehen wie die Seite nach dem Ankommen. **Kritischer Pfad:** nein (nur
Darstellung).

## Ziel

Nach einem Wisch steht am Handy alles in einem Zug da: Sobald der Finger loslässt und das Ziel
feststeht, wechseln Datum, Markierung, Zeitraum und Reiter-Unterstrich, während der Inhalt noch
gleitet; wenn der Inhalt steht, ist alles fertig. Was beim Wischen hereingleitet, bleibt genau so
stehen; nichts springt, blitzt, fliegt oder zieht nach. Auch ohne Wischen (Tipp auf einen Reiter,
erster Aufbau, „Bewegung reduzieren“) gibt es kein leeres Bild und keinen harten Schnitt.

## Nicht-Ziele

- Wann ein Wisch zählt (Schwelle, Geschwindigkeit, schnelles Wischen nacheinander, Spec 0034) und wie
  der Inhalt dem Finger folgt, bleiben, wie sie sind.
- Seitenübergänge zwischen Bereichen, Blätter, Tastatur, Kopf beim Scrollen: Specs 0088, 0090–0092.
- Desktop und Tablet (dort wird nicht gewischt) ändern sich nicht, außer dass der Unterstrich der
  Reiter beim Tipp zum neuen Reiter gleitet.
- Die untere Tab-Leiste wechselt weiter mit einem ruhigen Schnitt, ohne Gleiten (wie bei iOS).

## Anforderungen

### Das Ziel steht beim Loslassen fest

**REQ-001 — Kopf der Übersicht wechselt beim Loslassen.** Lässt der Finger einen Tageswisch los und
steht das Ziel fest, wechseln Datum im Titel (mit der Unschärfe aus Spec 0086), „Heute“-Knopf,
Zeitraum und Markierung in der Tagesleiste sofort, nicht erst, wenn die Feder des Inhalts ausgelaufen
ist. Ein abgebrochener Wisch, der zurückfedert, ändert nichts. Quelle: U-04 (1), Spec 0086 Entscheidung 7.
Offline: offline vollständig.

- AC-001: Angenommen die Übersicht am Handy zeigt Sa., 5. Dez. · Wenn ich auf dem Inhalt zum nächsten Tag wische und loslasse · Dann beginnt das Datum im Kopf zu wechseln, bevor der Inhalt steht Und 100 ms nach dem Halt des Inhalts steht „So., 6. Dez.“ scharf da
- AC-002: Angenommen die Übersicht zeigt heute · Wenn ich zum nächsten Tag wische und loslasse · Dann ist „Heute“ antippbar und die Markierung der Tagesleiste steht auf morgen, bevor der Inhalt steht
- AC-003: Angenommen die Übersicht · Wenn ich nur ein kleines Stück wische und loslasse, sodass der Inhalt zurückfedert · Dann bleibt das Datum im Kopf unverändert und ohne Unschärfe
- AC-004: Angenommen der nächste Tag gleitet nach dem Loslassen noch herein · Wenn ich ihn mit dem Finger abfange und zurück zum ersten Tag wische · Dann zeigt der Kopf nach dem zweiten Loslassen wieder den ersten Tag

**REQ-002 — Wochenwisch auf der Tagesleiste.** Beim Wisch auf der Tagesleiste wechseln Datum, Zeitraum
und „Heute“ beim Loslassen; der Tagesinhalt tauscht danach mit einer kurzen Überblendung (rund 200 ms)
statt hart. Quelle: U-04 (3). Offline: offline vollständig.

- AC-005: Angenommen die Übersicht am Handy · Wenn ich auf der Tagesleiste zur nächsten Woche wische und loslasse · Dann zeigt der Zeitraum die neue Woche, bevor die Leiste steht
- AC-006: Angenommen die Übersicht am Handy · Wenn ich auf der Tagesleiste zur nächsten Woche wische · Dann blendet der Inhalt des neuen Tages über, ohne ein Bild, in dem der alte und der neue Tag hart wechseln

**REQ-003 — Kopf gleitet mit dem Inhalt.** Wischt man weit unten zum nächsten Tag, gleiten großer
Titel, „Heute ‹ ›“ und Tagesleiste ab dem Loslassen parallel zum Inhalt an ihren Platz; über dem
hereingleitenden Tag bleibt kein leerer Streifen. Quelle: U-04 (2). Offline: offline vollständig.

- AC-007: Angenommen ich bin auf der Übersicht 600 px hinuntergescrollt · Wenn ich zum nächsten Tag wische und loslasse · Dann steht der Kopf mit großem Titel und Tagesleiste spätestens 350 ms nach dem Loslassen an seinem Platz Und der Inhalt steht oben

**REQ-004 — Reiter-Unterstrich wandert mit dem Finger.** In allen Seiten mit Reitern über dem
gewischten Inhalt („Erleben“, „Haushalt“, „Märkte & Bereiche“, Kalender) folgt der Unterstrich dem
Inhalt schon beim Wischen: Er wandert anteilig zum Nachbarn, die vordere Kante voraus, sodass er sich
unterwegs streckt und an jedem Reiter die Breite des Worts hat; ein abgebrochener Wisch federt ihn mit
dem Inhalt zurück. Der hervorgehobene Name wechselt beim Loslassen mit einer kurzen Überblendung. Beim
Tipp gleitet der Unterstrich in rund 250 ms zum neuen Reiter. Bei zwei schnellen Wischern ist jeder
Reiter auf dem Weg markiert. Mit „Bewegung reduzieren“ springt er ohne Gleiten. Quelle: U-12, Nachtrag
Enrico. Offline: offline vollständig.

- AC-008: Angenommen „Erleben“ › Rezepte am Handy · Wenn ich halb zu Restaurants wische und halte · Dann steht der Unterstrich zwischen „Rezepte“ und „Restaurants“ Und nach dem Loslassen hält er mit dem Inhalt Schritt und endet unter „Restaurants“ in dessen Breite
- AC-009: Angenommen „Erleben“ › Rezepte · Wenn ich auf „Restaurants“ tippe · Dann gleitet der Unterstrich über mehrere Bilder von „Rezepte“ zu „Restaurants“ Und hat dort die Breite des Worts
- AC-010: Angenommen „Erleben“ › Rezepte · Wenn ich zweimal schnell nach links wische · Dann ist „Restaurants“ zwischendurch markiert Und am Ende „Aktivitäten“
- AC-011: Angenommen der Kalender in der Woche · Wenn ich im Raster zur nächsten Woche wische und loslasse · Dann zeigt die Zeitraumzeile die neue Woche, bevor das Raster steht

### Was hereingleitet, bleibt stehen

**REQ-005 — Kalender: Zeitraum beginnt an seinem Anfang.** Ein per Wisch erreichter Zeitraum (Woche,
Jahr) beginnt mit seinem ersten Tag bzw. Monat unter den Reitern, und die Vorschau neben dem Raster
zeigt ihn schon so; nach dem Halt kommt kein zweiter Schnitt. Kommt oder geht dabei die Zeile „Abende
frei“, gleitet sie statt zu springen. Quelle: U-10. Offline: offline vollständig.

- AC-012: Angenommen der Kalender in der Woche, auf heute (Samstag) gescrollt · Wenn ich zur nächsten Woche wische · Dann steht deren Montag schon in der Vorschau direkt unter der Wochen-Navigation, dort, wo er nach dem Halt steht (±2 px, bis auf die gleitende Zeile „Abende frei“) Und nach dem Halt bewegt sich nichts mehr
- AC-013: Angenommen der Kalender im Jahr, zu Oktober gescrollt · Wenn ich zum nächsten Jahr wische · Dann steht dessen Januar in der Vorschau dort, wo er nach dem Halt steht (±2 px)
- AC-014: Angenommen der Kalender in einer Woche ohne „Abende frei“ · Wenn ich in eine Woche mit dieser Zeile wische · Dann ändert keine Zeile ihre Lage nach dem Halt sprunghaft (höchstens 4 px je Bild)

**REQ-006 — Ein per Wisch erreichter Reiter behält seine Stelle.** Eine Liste, die sich ihre Stelle
merkt („Erleben“: Rezepte, Restaurants, Aktivitäten; „Haushalt“: Alle, Verlauf; Artikel), steht nach
einem Wisch an ihrer gemerkten Stelle wie nach einem Tipp. Schon die Vorschau zeigt sie genau so, wie
sie nach dem Ankommen steht: Liste an der Stelle, Such- und Filterzeile weggeschoben, wenn sie dort
weggescrollt ist, Kopf im passenden Zustand. Beim Landen ändert sich nichts mehr. Die Übersicht und
andere Seiten ohne gemerkte Stelle beginnen nach einem Wisch weiter oben (Spec 0034, REQ-015; 0086;
0092). Quelle: U-13, Entscheidung Enrico 05.12. („Ich will den Scroll nicht verlieren!“). Offline:
offline vollständig.

- AC-015: Angenommen „Erleben“ › Rezepte ist 400 px gescrollt (Suchzeile weggeschoben), dann bin ich zu Restaurants gewischt · Wenn ich zurück zu Rezepte wische · Dann steht die Liste schon in der Vorschau 400 px gescrollt ohne Suchzeile Und nach dem Halt in jedem Bild genauso Und die Reiter bewegen sich nicht
- AC-016: Angenommen „Erleben“ › Rezepte ist 400 px gescrollt · Wenn ich auf „Restaurants“ und dann wieder auf „Rezepte“ tippe · Dann steht die Rezeptliste wieder an der gescrollten Stelle
- AC-022: Angenommen eine Liste merkt sich 300 px · Wenn ihre Seite neu erscheint · Dann steht die Liste ab dem ersten Bild an der Stelle Und Kopf und Werkzeugleiste stehen, wie das Scrollen dorthin sie lässt
- AC-023: Angenommen die Nachbar-Liste merkt sich 400 px · Wenn sie beim Wischen neben dem Inhalt steht · Dann ist ihre Suchzeile weggeschoben Und die Seite, die nach dem Wisch neu erscheint, beginnt an dieser Stelle
- AC-024: Angenommen eine Seite, deren Werkzeugleiste beim Wischen stehen bleibt („Haushalt“) · Wenn ich in eine gescrollte Liste wische und loslasse · Dann gleitet die Werkzeugleiste ab dem Loslassen dorthin, wo sie bei der Liste steht

### Kein leeres Bild, nichts fliegt

**REQ-007 — Neuer Inhalt im selben Bild.** Wechselt man per Tipp den Reiter oder baut sich eine Seite
nach dem Start auf, stehen Kopf, Werkzeugleiste und Inhalt im ersten Bild an ihrem Platz; kein Bild
ist unter den Reitern leer. Quelle: U-14. Offline: offline vollständig.

- AC-017: Angenommen „Erleben“ › Restaurants am Handy · Wenn ich auf „Rezepte“ tippe · Dann zeigt jedes Bild ab dem Tipp entweder Restaurants oder Rezepte mit Suchzeile, nie eine leere Fläche unter den Reitern
- AC-018: Angenommen die Übersicht wird am Handy neu geladen · Wenn sie zum ersten Mal erscheint · Dann steht die Tagesleiste im ersten Bild mit Kopf ganz unter der Kopfleiste

**REQ-008 — Zeilen fliegen nicht beim Aufbau.** Aufgaben- und Eintragszeilen bewegen sich nur, wenn
sich wirklich etwas ändert (abhaken, Lücke schließen), nicht beim ersten Aufbau eines Tabs oder einer
neuen Woche. Quelle: U-11. Offline: offline vollständig.

- AC-019: Angenommen die App wurde neu geladen · Wenn ich den Kalender (Woche) öffne · Dann gleitet keine Aufgabenzeile an ihren Platz
- AC-020: Angenommen eine Aufgabenzeile ist schon eine Weile zu sehen · Wenn eine Zeile darüber die Liste verlässt · Dann schließt sie die Lücke weiter mit 200 ms Gleiten

**REQ-009 — „Bewegung reduzieren“ blendet über.** Mit „Bewegung reduzieren“ bewegt sich beim Wischen
weiter nichts; nach dem Loslassen blendet der alte Inhalt kurz aus und der neue in rund 200 ms ein,
sichtbar über mehrere Bilder. Quelle: U-36. Offline: offline vollständig.

- AC-021: Angenommen „Bewegung reduzieren“ ist an · Wenn ich auf der Übersicht zum nächsten Tag wische · Dann ist der neue Inhalt über mindestens drei Bilder halb durchsichtig Und er bewegt sich nicht seitlich

### Runde 2 (UX-Review 2 und Enrico, 05.12.2026)

**REQ-010 — Der Kalender öffnet bei heute; nur ein Wisch landet am Anfang.** Öffnen, Tipp auf den Tab
und Wechsel der Ansicht legen heute bzw. den laufenden Monat direkt unter die Reiter (Spec 0021,
REQ-004); nur ein per Wisch erreichter Zeitraum beginnt an seinem Anfang (REQ-005), und zwar sofort,
ohne erst an der alten Stelle zu erscheinen und dann hochzugleiten. Quelle: N-01, N-05, U-10.
Offline: offline vollständig.

- AC-025: Angenommen heute ist Samstag · Wenn ich in der Tab-Leiste „Kalender“ tippe · Dann steht „Sa 5. Dez“ direkt unter der Wochen-Navigation
- AC-030: Angenommen der Kalender im Jahr, zu Oktober gescrollt · Wenn ich zum nächsten Jahr wische · Dann steht dessen Januar ab dem ersten Bild nach dem Halt dort, wo ihn die Vorschau zeigte (±2 px), ohne Hochgleiten

**REQ-011 — Die Übersicht nennt immer den gezeigten Tag.** Nach einem Wisch und Zurücktippen zeigen
Titel, Tagesleiste und Reiter den Tag, der gezeigt wird. Ein Wochenwisch auf der Tagesleiste dimmt den
Tag ab dem Loslassen und bringt den neuen durch dieses Dimmen herein (kein leeres Bild); ein Tageswisch
oder Tipp landet ohne Blinken, auch auf einem Tag, der früher per Wochenwisch erreicht wurde. Mit
„Bewegung reduzieren“ dimmt der alte Tag, der neue kommt gedimmt und wird hell, nie leer. Quelle: N-02,
N-03, U-04 (Rest), U-36 (Rest). Offline: offline vollständig.

- AC-026: Angenommen die Übersicht zeigt Sa., 5. Dez. · Wenn ich zum nächsten Tag wische und dann in der Tagesleiste auf „Sa 5“ tippe · Dann zeigen Titel und Tagesleiste „Sa., 5. Dez.“ Und „Heute“ ist ausgegraut
- AC-027: Angenommen ich bin auf der Tagesleiste zur nächsten Woche und zurück gewischt · Wenn ich per Tageswisch wieder auf heute lande · Dann bleibt der Inhalt in jedem Bild voll deckend
- AC-028: Angenommen die Übersicht · Wenn ich auf der Tagesleiste zur nächsten Woche wische · Dann beginnt der Tag beim Loslassen zu dimmen, bevor der neue gezeichnet ist Und kein Bild zeigt den Inhalt unter 20 % Deckkraft

**REQ-012 — Monate wischen so ruhig wie Wochen.** Beim Wischen zwischen Monaten (und Wochen) bleiben
Wochentagszeile und Tagesköpfe an ihrem Platz, die Vorschau zeigt den Nachbarmonat genau so, wie er nach
dem Halt steht, und nach dem Halt bewegt sich nichts. Am Desktop blättert › den Monat ohne Sprung.
Quelle: Enrico 05.12. („wenn man zwischen den Monaten wischt, sieht es schrecklich aus!“), N-04.
Offline: offline vollständig.

- AC-029: Angenommen der Kalender im Monat am Handy · Wenn ich zum nächsten Monat wische · Dann steht die Zeile „Mo Di Mi …“ des Monats und der Vorschau in jedem Bild an ihrem Platz (±1 px)
- AC-031: Angenommen der Kalender in der Woche · Wenn ich zur nächsten Woche wische · Dann liegt kein Tageskopf über einem Eintrag Und nach dem Halt springt kein Kopf
- AC-032: Angenommen der Kalender im Monat am Desktop · Wenn ich auf › klicke · Dann bleibt die Wochentagszeile in jedem Bild an ihrem Platz

## Entscheidungen

1. `TabSwipeArea` meldet ein festgelegtes Ziel schon beim Loslassen (`onCommit`), getrennt von
   `onStep`, das wie bisher erst nach dem Gleiten den neuen Reiter zeichnet: Den ganzen Tag schon
   beim Loslassen neu zu zeichnen, würde im Browser das Gleiten stocken lassen. Beim Loslassen
   zeichnen sich nur die kleinen Teile neu, die das Ziel nennen (Kopf, Zeitraum, Leiste, Reiter).
   Löst Spec 0086, Entscheidung 7.
2. Ein per Wisch erreichter Zeitraum im Kalender beginnt an seinem Anfang, und die Vorschau zeigt ihn
   genauso (ersetzt Spec 0034, REQ-013 „bleibt an der Scrollposition“: die Nachbarwoche zeigte nur
   ihr Ende und viel leere Fläche). Listen mit gemerkter Stelle behalten sie dagegen auch beim Wischen
   (Enrico, 05.12.: „Ich will den Scroll nicht verlieren!“, ersetzt den ersten Stand dieser Spec, der
   sie oben beginnen ließ). Damit beim Landen nichts umspringt: Die Liste steht schon vor dem ersten
   Bild an ihrer Stelle und meldet ihrer Seite, wo sie beginnt (`onStart`); die Seite stellt Kopf und
   Werkzeugleiste so, wie das Scrollen dorthin sie lässt. Die Vorschau zeigt die Nachbar-Liste genauso
   und gibt die Stelle an die Seite weiter, die nach dem Wisch neu erscheint („Erleben“), die so schon
   im ersten Bild richtig steht. Bleibt die Seite dieselbe („Haushalt“), gleitet ihre Werkzeugleiste ab
   dem Loslassen dorthin. Der Kopf mit großem Titel der neuen Seite gilt als nicht weggeschoben, solange
   sie ihn nicht vermessen hat; „Erleben“ und „Haushalt“ haben keinen.
3. Die Zeile „Abende frei“ bleibt unter der Wochen-Navigation (Spec 0063, REQ-008); sie zeigt ab dem
   Loslassen die Woche, zu der gewischt wird, und gleitet in rund 200 ms auf oder zu, statt nach dem
   Halt zu springen.
4. Der Unterstrich der Reiter ist ein einzelner Strich, dessen Lage aus dem Wisch des Inhalts kommt
   (dieselben Werte, die den Inhalt schieben, `TabSwipeMotion`); beim Tipp gleitet er 250 ms. Bevor die
   Reiter vermessen sind, steht er wie bisher unter dem gewählten Reiter. Seiten, die für jeden Reiter
   neu gezeichnet werden („Erleben“), übernehmen Maße und Lage der Reiter, die sie ersetzen.
5. Zeilen mit Lückenschluss (`RowTransition`) gleiten erst, wenn sie eine kurze Weile stehen: Beim
   Aufbau ändern sich Lagen mehrmals, das sind keine Änderungen, die man zeigen soll.
6. Der Seitenkopf vermisst Kopfleiste und Werkzeugleiste beim Aufbau, bevor das erste Bild gezeichnet
   wird (im Browser meldet `onLayout` erst danach); so gibt es kein Bild mit verstecktem Inhalt.
7. „Bewegung reduzieren“: Der Inhalt folgt dem Finger weiter nicht (Spec 0029); statt eines
   Ein-Bild-Wechsels blendet er aus und ein. Der Inhalt darf laut Apple dem Finger folgen; das bleibt
   eine spätere Frage an Enrico.
8. Ein Wisch meldet den neuen Reiter (`onStep`), sobald der Inhalt einen Punkt vor seinem Platz steht:
   Die Feder brauchte für die letzten Bruchteile eines Punkts noch rund 150 ms, in denen der neue Tag
   (nach einem Wisch auf der Tagesleiste) schon gezeichnet werden kann.
9. Die Tagesleiste am Handy hält den Platz für einen Reisestrich in jeder Woche frei (4 pt): Wischt man
   in eine Woche mit Reise, rückt darunter nichts mehr nach.
10. Weil Kopf und Reiter jetzt vor dem ersten Bild vermessen sind, legt der Kalender den Tag bzw. Monat
    selbst unter die Reiter (Abstand des Scrollbereichs), statt sich darauf zu verlassen, dass dieser
    Abstand erst nach dem Scrollen dazukam.

11. Runde 2: Der Wisch-Bereich schneidet mit `overflow: clip` statt `hidden`. `hidden` machte ihn zu
    einem eigenen Scrollbereich, an dem die klebenden Köpfe (Wochentage im Monat, Tagesköpfe der Woche,
    Spec 0092) dann klebten: sie sprangen beim Wischen nach unten über die Einträge und nach dem Halt
    zurück (N-04, Enricos Monats-Befund).
12. Runde 2: Der Kalender scrollt über `scrollTop`, nicht über `scrollTo`: react-native-web gibt dem
    Element einer ScrollView ein eigenes `scrollTo({ x, y, animated })`, das `{ top }` als „nach 0,
    animiert“ las. Daher öffnete die Woche nicht mehr bei heute (N-01) und das Jahr glitt hoch (N-05).
13. Runde 2: Ein genanntes Ziel gilt nur, bis ein anderer Tab gezeigt wird (`useArrival(shown)`,
    `Screen`); danach ist es erledigt (N-02). Das Dimmen beim Wochenwisch hängt an diesem Ziel statt an
    einem Merker, der nie zurückgesetzt wurde (N-03).
14. Runde 2: Dimmen statt Ausblenden (35 %), als CSS-Übergang: Eine Animation, die direkt nach dem
    Zeichnen des neuen Tages startete, rechnete die Zeichenzeit als vergangen und endete im ersten Bild
    („neuer Tag kommt hart“, U-36).

## Daten

Keine.

## Umsetzung

- [x] 1. `TabSwipeArea`: `onCommit` beim Loslassen, 0 beim Zurückfedern; reduziert aus- und
      einblenden (AC-001, AC-003, AC-004, AC-021)
- [x] 2. Ankunft-Speicher (`useArrival`/`Arriving`) in `packages/ui`; Übersicht: Kopf, „Heute ‹ ›“,
      Leiste lesen das Ziel; Überblendung nach Wochenwisch (AC-001, AC-002, AC-005, AC-006)
- [x] 3. `Screen`: Kopf gleitet ab dem Loslassen heim; Reiter erfahren das Ziel; Vermessen vor dem
      ersten Bild (AC-007, AC-008, AC-017, AC-018)
- [x] 4. `ViewTabs`: gleitender Unterstrich (AC-008–AC-010)
- [x] 5. Kalender: Zeitraumzeile beim Loslassen, Vorschau und Halt am Anfang des Zeitraums, Zeile
      „Abende frei“ gleitet (AC-011–AC-014)
- [x] 6. `InfiniteList`: per Wisch erreicht und in der Vorschau an der gemerkten Stelle, ab dem ersten
      Bild; `Screen` stellt Kopf und Werkzeugleiste dorthin (AC-015, AC-016, AC-022–AC-024)
- [x] 7. `RowTransition`: Gleiten erst nach dem Aufbau (AC-019, AC-020)
- [x] 8. e2e `rundgang-uebergaenge-wischen-0089` (Bilder per `requestAnimationFrame`), iPhone-Simulator
      hell/dunkel/reduziert mit Aufnahmen vorher/nachher unter `tmp/0089/`
- [x] 9. Runde 2: Kalender öffnet bei heute, Wisch landet sofort am Anfang; Arrival/Screen vergessen
      erledigte Ziele; Wochenwisch und „Bewegung reduzieren“ dimmen statt auszublenden; Wisch-Bereich
      mit `clip` (AC-025–AC-032)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; betroffene e2e-Dateien einzeln

## Nachweis

- Unit rot gezeigt (`tmp/0089/unit-red.log`: 11 neue Fälle rot), dann grün:
  `pnpm --filter @housekeeping/ui exec vitest run` 2043 grün (neu: `tab-arrival`, `tab-line`,
  `swap-fade`, `glide-height`; Fälle in `tab-swipe-area`, `choice`, `check`, `shell`, `infinite-list`).
- e2e `rundgang-uebergaenge-wischen-0089` gegen den Stand von `develop` rot (11 von 13,
  `tmp/0089/e2e-red.log`), mit der Umsetzung 13/13 grün (Dev-Server, Handy-Viewport, Bilder per
  `requestAnimationFrame`). Port 8790 war von einem anderen Agenten belegt; darum liefen die e2e-Dateien
  einzeln gegen den eigenen Dev-Server (`E2E_SKIP_RESET=1`).
- `pnpm format && pnpm check` grün; `node scripts/with-env.mjs pnpm build:web` grün.
- iPhone-Simulator (Safari, hell, dunkel, „Bewegung reduzieren“), Aufnahmen vorher/nachher unter
  `tmp/0089/before/` und `tmp/0089/after/` (lokal): Datum verschwimmt ab dem Loslassen und ist mit dem
  Halt scharf; von weit unten gleitet der Kopf parallel; Wochenwisch auf der Tagesleiste blendet den Tag
  über; Unterstrich in „Erleben“ wandert mit dem Finger und gleitet beim Tipp; Zurückwischen in die
  gescrollte Rezeptliste zeigt in Vorschau und danach den Listenanfang (später ersetzt, siehe unten); Tipp Restaurants → Rezepte ohne
  leeres Bild; Kalender öffnet ohne fliegende Zeilen, Nachbarwoche und -jahr stehen in der Vorschau am
  Anfang, „Abende frei“ gleitet; reduziert blendet der Tag aus und ein.
- Nachtrag „Scroll behalten“ (Enricos Entscheidung zu U-13): Unit rot gezeigt (`tmp/0089/scroll-unit-red.log`,
  5 Fälle), dann grün (`pnpm --filter @housekeeping/ui exec vitest run`); e2e AC-015 rot gegen `develop`
  (`tmp/0089/scroll-e2e-red.log`: Vorschau bei 0 statt 480 px), danach grün. Simulator: `tmp/0089/scroll/`
  (vorher: zurück an den Listenanfang; nachher: Rezepte und „Haushalt“ › Alle stehen in Vorschau und nach
  dem Halt an der gemerkten Stelle, Suchzeile weg, nichts springt).
- Runde 2: Unit rot gezeigt (`tmp/0089/r2-unit-red.log`: N-02 in `tab-arrival`/`tab-swipe-area`; dazu der
  neue `clip`-Fall), e2e rot (`tmp/0089/r2-e2e-red.log`: AC-021, AC-027, AC-028; AC-025 rot vor dem
  `scrollTop`-Fix; Monat AC-029 mit `hidden` rot, 92 px Sprung, `tmp/0089/r2-month-red.log`), danach
  `rundgang-uebergaenge-wischen-0089` 19/19 grün. Simulator vorher/nachher unter `tmp/0089/r2/`: Kalender
  öffnet bei Sa 5., Jahr landet ohne Hochgleiten, Monat und Woche ohne springende Köpfe, Wochenwisch und
  „Bewegung reduzieren“ ohne leeres Bild, Titel nach Zurücktippen richtig.
