---
status: freigegeben
datum: 2026-12-03
---

# 0076 — Feinschliff Dezember: Übersicht, Erleben, Kalender, Märkte

**Quelle:** Enricos Anmerkungen vom 03.12. (`tmp/TMP.md`). **Kritischer Pfad:** nein (kein Schema).

## Ziel

Neues anlegen geht von der Übersicht aus mit einem Griff, Listen geben Rückmeldung und lassen sich neben dem Eintrag
benutzen, und wer etwas sucht, das es noch nicht gibt, ist einen Klick von der Websuche entfernt.

## Nicht-Ziele

- Nichts am AI Agent (Specs 0069, 0075).
- Kein Verbot doppelter Namen: es gibt einen Hinweis, entschieden wird selbst.
- Keine neuen Anlege-Fenster: es öffnen die vorhandenen.

## Anforderungen

### Übersicht

**REQ-001 — „Neu“ auf der Übersicht.** Desktop: Knopf „Neu“ mit Pfeil nach unten im Kopf; Handy: „+“ links neben der
Glocke. Das Menü (Handy: Fenster von unten) hat drei Gruppen: **Erleben** Rezept, Restaurant, Aktivität,
Kalendereintrag; **Liste** Listeneintrag, Rezeptzutaten übernehmen, Aus Kalender, Dauerposten; **Verwalten** Urlaub
oder Reise, Reisetasche, Artikel. Jeder Punkt öffnet das vorhandene Fenster über der Übersicht. Nur online.

- AC-001: Angenommen Übersicht · Wenn Enrico „Neu“ → „Restaurant“ wählt und anlegt · Dann ist es da, und „Öffnen“ im
  Hinweis führt hin; Abbrechen lässt ihn auf der Übersicht
- AC-002: Angenommen Übersicht · Wenn Enrico nacheinander jeden der elf Punkte wählt · Dann öffnet jeweils das Fenster,
  das auch der Bereich selbst zeigt
- AC-003: Angenommen offline · Dann ist „Neu“ selbst ausgegraut, mit dem üblichen Hinweis, und öffnet nichts (geändert:
  Review 03.12., Fund 13; vorher waren die Punkte im Menü gesperrt)

**REQ-002 — Notiz gleich bearbeiten.** Das Notiz-Fenster der Übersicht (Spec 0074 REQ-002) bekommt „Bearbeiten“: Text
ändern, „Speichern“, ohne das Eintragsfenster. Offline lesend.

- AC-004: Angenommen Notiz „doppelte Menge“ · Wenn Enrico sie bearbeitet und speichert · Dann zeigt das Fenster den
  neuen Text und der Eintrag im Kalender auch

**REQ-003 — Rückmeldung beim Darüberfahren.** „Heute geplant“, Listenzeilen von Rezepten, Restaurants und Aktivitäten
und Treffer der Websuche reagieren wie die Kacheln (Hover und Tastaturfokus). Offline vollständig.

- AC-005: Angenommen Desktop · Wenn die Maus über eine solche Zeile fährt · Dann wechselt ihre Fläche wie bei den Kacheln

### Erleben

**REQ-004 — Größere Listenzeilen am Desktop.** Ab der Desktop-Breite sind Zeilen mindestens 104 px hoch mit 80-px-Bild;
am Handy bleibt alles. Offline vollständig.

- AC-006: Angenommen 1440 px, Listenansicht · Wenn Enrico Rezepte, Restaurants und Aktivitäten öffnet · Dann haben alle
  drei dieselbe Zeilenhöhe (≥ 104 px) und Bildgröße (80 px)

**REQ-005 — Kachel rechts öffnen.** In der Kachelansicht am Desktop trägt jede Kachel unten rechts ein Fenster-Symbol:
es öffnet den Eintrag rechts, links bleiben die Kacheln scrollbar. Solange rechts etwas offen ist, öffnet jeder Klick
auf eine Kachel rechts, und das Symbol ist weg. Nach dem Schließen gilt wieder: Klick öffnet die Seite. Offline
vollständig.

- AC-007: Angenommen Kacheln am Desktop · Wenn Enrico das Symbol an „Lasagne“ und dann die Kachel „Pizza“ klickt · Dann
  zeigt die rechte Spalte erst Lasagne, dann Pizza; die Scrollposition links bleibt
- AC-008: Angenommen rechts offen · Wenn Enrico schließt und „Pizza“ klickt · Dann öffnet die Seite von „Pizza“

**REQ-006 — Keine Linie am Kopf.** Beim Scrollen erscheint am unteren Rand des Seitenkopfs keine Linie mehr (gilt über
`Screen` für alle Seiten). Offline vollständig.

- AC-009: Angenommen Rezepte, Restaurants, Aktivitäten, Artikel · Wenn Enrico scrollt · Dann ist unter dem Kopf keine
  Linie; der Kopf bleibt deckend, sodass nichts durchscheint

**REQ-007 — Websuche aus der leeren Suche.** Findet die Suche in Rezepten, Restaurants oder Aktivitäten nichts, steht in
der Mitte „Im Web suchen“. Der Knopf öffnet das Anlege-Fenster mit der Eingabe als Name und startet die Websuche
sofort. Nur online.

- AC-010: Angenommen Restaurants, Suche „Beef 64 House“ ohne Treffer · Wenn Enrico „Im Web suchen“ klickt · Dann öffnet
  das Fenster mit diesem Namen und zeigt Treffer, ohne weiteren Klick (ebenso bei Rezepten und Aktivitäten)
- AC-011: Angenommen offline · Wenn die Suche nichts findet · Dann ist der Knopf gesperrt

**REQ-008 — „Gibt es das schon?“** Beim Anlegen oder Übernehmen eines Rezepts, Restaurants oder einer Aktivität prüft
die App den Namen gegen den Bestand (gleich oder sehr ähnlich, ohne Groß/Klein, Umlaute, Satzzeichen), bei
Restaurants und Aktivitäten auch die Website. Bei einem Treffer fragt ein Fenster: welche es gibt, mit „Öffnen“,
„Trotzdem anlegen“, „Abbrechen“. Bei gleicher Website nennt es nur „gleiche Website“ (eine Kette teilt sie). Die Prüfung
läuft auf dem Gerät; für das Anlegen aus dem AI Agent gilt sie auch. Nur online (Schreiben).

- AC-012: Angenommen „Gemüselasagne“ im Bestand · Wenn Enrico „Gemüse-Lasagne“ anlegt · Dann fragt das Fenster nach und
  legt erst nach „Trotzdem anlegen“ an
- AC-013: Angenommen Restaurant „Peter Pane Mitte“ mit peterpane.de · Wenn Enrico „Peter Pane Steglitz“ mit peterpane.de
  anlegt · Dann nennt das Fenster „gleiche Website“ und erlaubt das Anlegen
- AC-014: Angenommen kein ähnlicher Eintrag · Wenn Enrico anlegt · Dann erscheint kein Fenster

**REQ-009 — Ein Foto-Dialog überall.** Jede Stelle, an der man ein Foto für einen Eintrag hinzufügt oder ändert, öffnet
unser Foto-Fenster. Laut Code ist das auf `develop` schon so (Restaurant anlegen: `PhotoChoiceField`, Spec 0074 REQ-011);
Enricos Befund wird in der Vorschau nachgestellt. Anhänge im Chat und Fotos als KI-Eingabe bleiben Dateiauswahl.

- AC-015: Angenommen „Restaurant anlegen“ am iPhone und am Desktop, aus Liste, Kalender, Übersicht und AI Agent · Wenn
  Enrico „Foto hinzufügen“ tippt · Dann öffnet unser Foto-Fenster

### Rezept, Artikel, Liste

**REQ-010 — Neue Artikel direkt im Rezept prüfen.** Hat ein Rezept Zutaten, deren Artikel „Neu aus Rezepten“ ist, steht
im Rezept der gelbe Hinweis wie im Artikel, mit der Zahl und „Prüfen“. Das öffnet die Artikel nacheinander in ihrem
Fenster (Name, Bereich, Ernährung, „Passt so“), ohne das Rezept zu verlassen. Offline lesend.

- AC-016: Angenommen ein Rezept mit zwei neuen Artikeln · Wenn Enrico „Prüfen“ wählt und zweimal „Passt so“ tippt · Dann
  ist der Hinweis weg und beide Artikel sind bestätigt; er steht noch im Rezept

**REQ-011 — Mehrere Varianten auf die Liste.** „Auf die Liste“ zeigt bei Rezepten mit Varianten je Variante einen Zähler
für Portionen (wie „Einplanen“); vorbelegt ist die gezeigte Variante. Dieselben Zähler stehen unter jedem Rezept mit
Varianten, das man mit „Rezept wählen …“ holt; vorbelegt ist die Standardvariante. Nur online.

- AC-017: Angenommen Lasagne mit „Fleisch“ und „Vegetarisch“ · Wenn Enrico je 2 Portionen übernimmt · Dann stehen
  gemeinsame Zutaten für 4 und die eigenen je für 2 auf der Liste, einmal je Artikel
- AC-023: Angenommen „Rezeptzutaten übernehmen“ oder „Rezept wählen …“ · Wenn Enrico „Lasagne“ wählt · Dann stehen unter
  ihr die Zähler „Fleisch“ 2 und „Vegetarisch“ 0, und mit je 2 kommt dasselbe wie in AC-017 auf die Liste; ein Rezept ohne
  Varianten zeigt wie bisher nur seine Portionen

### Kalender

**REQ-012 — Auswahl im Kalender.** Liegt etwas auf der Auswahl, zeigt der Kalender den Auswahl-Knopf, und
„Hinzufügen“ zeigt über den Vorschlägen „Aus der Auswahl“ (Rezepte, Restaurants, Aktivitäten). Was man
einplant, verschwindet aus der Auswahl (wie Spec 0070, AC-031). Offline lesend.

- AC-018: Angenommen zwei Einträge auf der Auswahl · Wenn Enrico im Kalender am Freitag „Hinzufügen“ öffnet · Dann stehen
  beide zuoberst, Antippen plant sie am Freitag ein und nimmt sie aus der Auswahl
- AC-019: Angenommen leere Auswahl · Wenn der Kalender öffnet · Dann fehlen Knopf und Abschnitt

**REQ-013 — Websuche beim Anlegen im Kalender.** Restaurant, Aktivität und Rezept lassen sich aus „Hinzufügen“ mit
Websuche anlegen und werden danach gleich eingeplant. Nur online.

- AC-020: Angenommen „Hinzufügen“ am Samstag · Wenn Enrico „Beef 64 House“ eingibt, per Websuche übernimmt und anlegt ·
  Dann steht es am Samstag im Kalender und unter Restaurants

### Märkte

**REQ-014 — Ziehen ohne Versatz.** Ursache: `ReorderList` merkt sich die Lage jeder Zeile nur bei Größenänderung; nach
einem Umsortieren sind die Werte alt. Die Lage wird beim Greifen neu bestimmt, samt Abständen des Themes; am Rand
scrollt die Liste mit. Gilt überall, wo `ReorderList` steht. Offline lesend.

- AC-021: Angenommen 12 Bereiche · Wenn Enrico nacheinander den 12., 9. und 7. ganz nach oben zieht · Dann landet jeder
  genau an der gezeigten Lücke unter der Maus
- AC-022: Angenommen eine Liste länger als das Fenster · Wenn Enrico an den oberen Rand zieht · Dann scrollt sie mit

## Entscheidungen

1. „Sehr ähnlich“ bei Namen: nach dem Vereinheitlichen gleich, oder ein Name enthält den anderen als ganzes Wort, oder
   höchstens zwei abweichende Zeichen bei mindestens acht. Mehr als fünf Treffer zeigt das Fenster nicht.
2. Die Sperre gleicher Aktivitätsnamen bleibt (eindeutiger `name_key` in der Datenbank): dort fehlt „Trotzdem anlegen“.
   Als Annahme genannt, Enrico hat nicht widersprochen (03.12.).
3. Reine Linienfrage in REQ-006: auch Werkzeugleisten unter dem Kopf verlieren ihre Linie.

4. Review 03.12. (Verhalten außerhalb des AI-Chats), entschieden ohne Rückfrage (Enrico unterwegs):
   - Fokus: Ein Fenster gibt den Fokus beim Schließen dem Knopf zurück, der es geöffnet hat; ist der weg (Vorlage im
     leeren Zustand), bekommt ihn der Seitentitel (`Sheet`, `return-focus.ts`).
   - Untergruppen der Zutaten (Fund 20): ein „+ Zutat“ unter der Liste, das Fenster fragt die Gruppe (Feld „Gruppe“ mit
     den Gruppen des Rezepts als Vorschlag). Warum: ein Knopf statt einem je Gruppe, und das Fenster konnte das schon;
     „nur im Bearbeiten“ hätte den schnellen Weg ohne Bearbeiten (Spec 0074, REQ-010) genommen.
   - Wörter beim Anlegen (Fund 14): Fenster „X anlegen“ (Kalendereintrag und Reise „eintragen“), Hauptknopf „Anlegen“
     bzw. „Eintragen“ für Neues, „Speichern“ nur beim Ändern, „Übernehmen“ nur für Vorschläge von KI und Websuche;
     Hinweis „X angelegt · Öffnen“, wo das Neue eine Seite hat und man nicht schon dort ist.
   - Reisen (Fund 22): Jede Tatsache an einer Stelle: „Alle sind unterwegs bis …“ in der Reisezeile der Übersicht, „Aufgaben
     warten bis …“ in „Zu tun“, die Zeile der Aufgabe nennt ihren Tag und woher er kommt („Fr 4.12. · verschoben von Do
     3.12. (Reise)“; ist nur eine Person weg: „(Enrico auf Reise)“). Das Fenster der Aufgabe behält den ganzen Satz mit
     „Zur Reise ›“.
   - Filterzeile (Fund 36): Unter Desktop-Breite steht die Ansicht-Umschaltung neben der Suche, die Chips haben die
     ganze Zeile und laufen am Rand aus.
   - „Aktuell“ (Fund 45): Was heute läuft, auch eine Reise von einem Tag, steht in „Urlaub & Reisen“ unter „Aktuell“ vor
     „Kommend“.

## Daten

Nur vorhandene Wege. Entfällt: Schema-Änderung, neue personenbezogene Daten.

## Umsetzung

- [x] 1. `ReorderList` (AC-021, AC-022)
- [x] 2. Hover, Zeilengröße, Linie (AC-005, AC-006, AC-009)
- [x] 3. Kachel rechts öffnen (AC-007, AC-008)
- [x] 4. „Neu“ auf der Übersicht, Notiz bearbeiten (AC-001–AC-004)
- [x] 5. Leere Suche → Websuche, „Gibt es das schon?“, Foto-Fenster prüfen (AC-010–AC-015)
- [x] 6. Neue Artikel im Rezept, Varianten auf die Liste (AC-016, AC-017)
- [x] 7. Kalender: Auswahl, Websuche (AC-018–AC-020)
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; Simulator und Desktop durchgeklickt

## Offene Fragen

- OFFEN (REQ-005): Das Fenster-Symbol gibt es ab Tablet-Breite (700 px), nicht erst am Desktop: dort, wo auch die Liste
  rechts öffnet. Auf dem Tablet steht links eine Kachel je Reihe, am Desktop zwei.
- OFFEN (REQ-004): Die Zeilen sind 120 px hoch statt 104: so passt ein Rezept mit zwei Zeilen Details hinein und alle
  drei Listen sind gleich hoch.
- OFFEN: Der Punkt unter „Verwalten“ heißt „Reise“, bis Spec 0080 gebaut ist, dann „Urlaub oder Reise“ (`today-new.tsx`).
- OFFEN: „Listeneintrag“ hat kein Fenster. Er öffnet die Liste mit dem Cursor in „Was fehlt?“ (kein neues Anlege-Fenster,
  siehe Nicht-Ziele).
- OFFEN: Nach dem Anlegen führen Reisetasche und Artikel direkt auf ihre Seite, wie in ihrem Bereich: eine leere Tasche
  und ein Artikel ohne Bereich sind noch nicht fertig.
- OFFEN: Bei Rezepten fragt „Gibt es das schon?“ beim „Anlegen“, beim „Übernehmen“ aus der Websuche und bei „Prüfen und
  anlegen“ des AI Agent; bei KI-Entwürfen erst beim „Speichern“ (vorher steht kein Titel fest). Sammlungen prüft es nicht.
  Beim Einplanen im Kalender heißt der Knopf „Auswählen“ statt „Öffnen“.
- OFFEN: Dieselbe Website heißt dieselbe Domain; bei Instagram, Facebook, Google und ähnlichen dieselbe Seite.
- OFFEN (REQ-010): „Passt so“ führt zum nächsten Artikel; „Fertig“ und „Abbrechen“ beenden die Prüfung, der Hinweis nennt
  den Rest. Er steht über den Zutaten, auch bei eigenen Zutaten einer Sammlung.
- OFFEN (REQ-011): Stehen bei einem gewählten Rezept alle Varianten auf 0, zählt es nicht als Gericht (wie auf der
  Rezeptseite: nichts einzukaufen). Geplante Gerichte behalten ihre Portionen aus dem Kalender, ohne Zähler.
- OFFEN (REQ-012): Antippen unter „Aus der Auswahl“ plant sofort mit den Vorgaben des zweiten Schritts ein und bietet
  „Rückgängig“ (wörtlich AC-018); Uhrzeit oder Gäste ändert man danach am Eintrag. Was man über Suche oder Vorschlag
  einplant, verschwindet ebenso aus der Auswahl. Der Abschnitt steht auch im „Hinzufügen“ der Übersicht.
- OFFEN (REQ-013): Ein Rezept aus der Websuche wird im Kalender ohne die Bearbeiten-Seite ganz gespeichert (Zutaten,
  Schritte, Foto) und eingeplant, in einem Schritt.

## Nachweis

**Aufgaben 1–3 (03.12.):** rot zuerst: `reorder-list.test.tsx` (3), `list-views.test.ts` (1), `display.test.tsx` (2),
`shell.test.tsx` (2), `infinite-list.test.tsx` (1); danach grün. e2e `rundgang-listen-0076.spec.ts` (Desktop, 7 Tests:
AC-005 – AC-009, AC-021, AC-022) lokal grün. Im Dev-Server gezogen: Bereiche, Laufreihenfolge, Reisetasche, Zutaten,
Schritte, Sammlung mit Maus („Frisch“, „Klar“) und mit Touch (390×844), Abweichung höchstens 0,5 px. Desktop hell und
dunkel angesehen, Handy-Viewport hell. Das iPhone ist noch offen.

**Aufgaben 4 und 5 (03.12.):**

- Aufgabe 4: `url-params.test.ts`, `choice.test.tsx` (Menü mit Gruppen) und `title-fit.test.ts`, alle zuerst rot;
  `rundgang-neu-websuche-0076.spec.ts` (AC-001 – AC-003) und `rundgang-uebersicht-eintrag-0074.spec.ts` (AC-004) grün auf
  phone und desktop. Am Handy schrumpft das Datum, statt neben „+“, Glocke, ⊞ und Profil umzubrechen (360, 390, 412 px
  gemessen); am Desktop unter 1280 px steht die Kurzform.
- Aufgabe 5: `similar-entries.test.ts` (Entscheidung 1, rot gezeigt); `rundgang-neu-websuche-0076.spec.ts` (AC-010 –
  AC-015, auch Karte des AI Agent) grün auf phone und desktop. AC-015: das Foto-Fenster öffnet aus Liste
  (`rundgang-foto-dialog-0074`), Kalender und Übersicht; die Karte des Agent legt ohne Formular an. Am iPhone offen.
- Geprüft Desktop 1440, Tablet 820 und Handy 390 (hasTouch), hell und dunkel.

**Aufgaben 6 und 7 (03.12.):**

- Rot zuerst: `recipes.test.ts` (`articlesToReview`, AC-016), `url-params.test.ts` (AC-018), `ai-recipes.backend.test.ts`
  (`createAndPlanRecipePage`, AC-020). `commands-shopping.backend.test.ts` (AC-017) war sofort grün: die Datenschicht
  konnte mehrere Varianten schon.
- `rundgang-planen-0076.spec.ts` (AC-016 – AC-020) grün auf phone und desktop, in einem eigenen Haushalt.
- Geprüft Desktop 1440 und Handy 390 (hasTouch), hell und dunkel. Am iPhone offen.

**Nachtrag zu REQ-011 und REQ-008 (03.12.):**

- AC-023: `rundgang-planen-0076.spec.ts` zuerst rot (keine Zähler), dann grün auf phone und desktop; ohne Varianten:
  `rundgang-liste.spec.ts` AC-053. Das zuletzt gewählte Rezept steht im Blick, auch unter einer vollen Woche. Angesehen
  Desktop 1440 und Handy 390 (hasTouch), hell und dunkel. Am iPhone offen.
- REQ-008, Fehler der App: Nach „Trotzdem anlegen“ bei einem Rezept führte „Zurück“ zur Übersicht statt in die Liste (die
  Rezeptseite kam in den Verlauf, bevor das Fenster ihn verlassen hatte). Gefunden mit `rundgang-essen.spec.ts` AC-021,
  behoben mit `afterWindowClosed`. Der Test selbst suchte danach noch Kacheln mit der Rolle „Knopf“; seit Spec 0074,
  REQ-005 sind sie Links.

**iPhone-Durchklick (03.12., Simulator iPhone 17e, iOS 27.2):**

- REQ-001: „Rezeptzutaten übernehmen“ bringt die Tastatur mit dem Tipp; „Rezept wählen“ hat dort nur ✕, sonst „Zurück“ im
  Fensterkopf. REQ-002: Der Cursor steht beim Bearbeiten der Notiz am Ende.
- REQ-009: Auch ein neues Rezept oder eine neue Sammlung aus „Hinzufügen“ hat „Foto (optional)“.
- REQ-010: Beim Prüfen bleibt ein Fenster stehen und wechselt nur den Inhalt.
- „Restaurant anlegen/bearbeiten“, „Aktivität anlegen/bearbeiten“ und „Schritt“ fragen vor dem Verwerfen.
- `rundgang-iphone-funde.spec.ts` (eigener Haushalt, iPhone-Kennung): auf develop rot, dann grün; `keyboard-proxy.test.tsx`,
  `overlay-handy.test.tsx`, `overlay.test.tsx`, `trips.test.ts` je zuerst rot.

**Nachtrag zum Durchklicken (03.12.):**

- REQ-014: Die Lücke folgte der gezogenen Zeile bis zu eine Zeilenhöhe zu spät. Jetzt macht eine Zeile Platz, sobald die
  gezogene sie halb verdeckt (`reorder-list.test.tsx`, zuerst rot). Gehalten und abgelegt: höchstens 5 px Unterschied.
- REQ-001: „Listeneintrag“ verlor am Desktop den Cursor, wenn das Menü schon ganz eingeblendet war. REQ-004: Aktivitäten
  stehen bei 1100 px in zwei Spalten. REQ-005: Auf dem Tablet steht neben den Kacheln nur ✨, so bleiben Stift und ⋯ sichtbar.
- Zweite Runde (03.12.): Am Handy stehen in sortierbaren Listen keine zwei Pfeile mehr (DESIGN.md, „Ordnen am Handy“). In
  der Woche am Desktop hat ein Name bis zu vier Zeilen, unter 100 px Spaltenbreite in kleinerer Schrift; ein einzelnes zu
  langes Wort bleibt mit „…“ gekürzt (Spec 0057, REQ-004). „Entfernen“ im Kalender nennt die Sterne, die mitgehen.

**Review Verhalten außerhalb des AI-Chats (03.12., Entscheidung 4):**

- Rot zuerst: `return-focus.test.tsx`, `overlay.test.tsx` (Fokus, Löschen ohne Akzent, „Abbrechen“ ab Tablet),
  `choice.test.tsx` (Menü ausgegraut, Tabs laufen aus, Tippfläche), `controls.test.tsx` (Herz, Tippflächen),
  `filter-bar.test.tsx`, `chore-reasons.test.ts`, `chore-schedule.test.ts`, `trip-list.test.ts`, `packing.test.ts`,
  `commands-visits.backend.test.ts` („Rückgängig“ nach „Wie war's?“); im Browser `rundgang-planen-0076.spec.ts`
  (AC-023 und Fund 18) zuerst rot. Danach `pnpm check` grün.
- e2e gegen den Dev-Server (eigene Haushalte): `rundgang-neu-websuche-0076`, `rundgang-planen-0076`,
  `rundgang-urlaub-reise-0080`, `rundgang-besuche-0079`, `rundgang-iphone-funde` (Handy) grün; Dateien mit frischem Seed
  (`rundgang-rezept-0074`, `rundgang-haushalt`, `rundgang-reisetaschen`, `rundgang-restaurants-aktivitaeten-0024`,
  `rundgang-anlegen-0062`) sind angepasst und laufen in der CI.
- Angesehen Desktop 1440, Tablet 820, Handy 390 und 360 (hasTouch), hell; Bilder unter
  `tmp/release-dez/review-verhalten/fixed/`. Am iPhone offen.

**Durchklick 04.12.2026 (Feinschliff):**

- „Verwalten“ nennt wie seine Unterseiten, wohin „Zurück“ führt („‹ Erleben“, ohne Herkunft „‹ Übersicht“), statt nur
  „←“ (`rundgang-durchklick-1204.spec.ts`, zuerst rot).
- Nicht geändert, weil so festgelegt: „Kalendereintrag“ steht im „Neu“-Menü unter „Erleben“ (REQ-001). Rezepte ohne Foto
  zeigen in Übersicht und Kalender die Kochmütze, Restaurants das Besteck (Spec 0020, REQ-004, AC-018; Spec 0010, D19);
  DESIGN.md nennt für Rezepte das Besteck. **OFFEN:** Entscheidung, ob Rezepte überall die Kochmütze bekommen.

## Nachtrag (04.12.2026): Vorgemerktes beim Hinzufügen

**Quelle:** Enrico, 04.12.: „Ich hätte gerne darunter, bzw. wenn es keine Auswahl gibt, dann oben, die vorgemerkten Sachen
aus dem Kalender zum schnellen Hinzufügen.“

**REQ-015 — „Vorgemerkt“ in „Hinzufügen“.** Unter „Alle“ steht unter „Aus der Auswahl“ (ohne Auswahl zuoberst) der
Abschnitt „Vorgemerkt“ mit den Einträgen ohne Tag, in der Reihenfolge des Kalenders und im Aussehen von „Aus der Auswahl“.
Ein Tipp legt den Eintrag auf den Tag des Fensters, wie Ziehen aus „Vorgemerkt“ (Spec 0016, REQ-003): mit dessen Hinweis
„Tierpark → Fr 11.12., Abend“ und „Rückgängig“. Gilt in Kalender und Übersicht. Lesen offline, Verschieben nur online.

- AC-054: Angenommen „Tierpark“ ist vorgemerkt und „Luigi“ liegt auf der Auswahl · Wenn Enrico am Freitag „Hinzufügen“
  öffnet · Dann steht „Vorgemerkt“ unter „Aus der Auswahl“, und ein Tipp legt „Tierpark“ auf Freitag; er ist nicht mehr
  vorgemerkt, es gibt keinen zweiten Eintrag
- AC-055: Angenommen nichts ist vorgemerkt, oder Enrico sucht, ist in einem anderen Reiter oder trägt selbst „Vormerken“
  ein · Dann fehlt der Abschnitt
- AC-056: Angenommen offline · Dann sind die Zeilen ausgegraut

**Entscheidungen (04.12.):**

- Verschieben, nicht kopieren: Vorgemerktes ist ein Eintrag ohne Tag, und jeder Weg im Kalender gibt ihm einen Tag
  (Ziehen, „Anderes Datum …“, Spec 0063 AC-021 beim Vorschlag). Hinweis, „Rückgängig“ und die Reste-Regel kommen von
  `useMoveEntry`; lehnt die Regel ab, bleibt das Fenster mit ihrem Grund offen.
- Fenster für eine Tageszeit (Desktop-Raster): Tag und diese Tageszeit. Fenster für den ganzen Tag (Handy): der Eintrag
  behält seine Tageszeit, wie beim Ziehen auf einen Tag im Monat.
- Nur unter „Alle“, wie gewünscht; „Aus der Auswahl“ filtert dagegen nach Reitern.
- Solange „Vorgemerkt“ darüber steht, lassen die Vorschläge darunter vorgemerkte Gerichte weg (sonst stünde dasselbe
  zweimal mit „+“); unter „Rezepte“ bleiben sie wie in Spec 0063.

**Umsetzung:**

- [x] Core `parkedEntries`, `parkedMoveTarget`, `slotSuggestions(…, { withoutParked })` (zuerst rot)
- [x] `AddEntryParked` in „Hinzufügen“
- [x] e2e `rundgang-vorgemerkt-hinzufuegen-0076.spec.ts` (Handy und Desktop)

**Nachweis (04.12.):** `add-entry.test.ts` (AC-054, AC-055), `plan-suggestions.test.ts` (AC-054) und
`rundgang-vorgemerkt-hinzufuegen-0076.spec.ts` zuerst rot (Abschnitt fehlte), dann grün auf phone und desktop;
`rundgang-planen-0076.spec.ts` (Auswahl, Vorschläge) weiter grün. `pnpm check` grün. Angesehen Desktop 1440 und Handy
390 (hasTouch), hell und dunkel. Am iPhone offen.
