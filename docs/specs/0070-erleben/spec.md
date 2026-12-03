---
status: freigegeben
datum: 2026-11-28
---

# 0070 — Erleben: Rezepte, Restaurants, Aktivitäten und eine Auswahl an einem Ort

**Quelle:** Review 0003 nach v2026.11.4 (`tmp/__REVEWS/0003/REVIEW.md`), freigegeben von Enrico am 28.11.2026.
**Kritischer Pfad:** ja: neue Tabelle für die Auswahl (RLS, Sync).

## Ziel

Rezepte, Restaurants und Aktivitäten sind das, was Enrico und Nadja immer wieder durchstöbern. Sie stehen künftig
gemeinsam unter „Erleben“, lassen sich gleich durchsuchen, filtern und zufällig mischen, und was gefällt, landet mit
einem Tipp auf einer gemeinsamen Auswahl für die Planung.

## Nicht-Ziele

- Keine Änderung an Kalender, Liste und Haushalt.
- Märkte, Artikel und Reisetaschen bleiben unter Verwalten.
- Keine Kurzlinks (Review: kein Gewinn ohne eigene kurze Domain).

## Anforderungen

**REQ-001 — „Erleben“ statt „Essen“.** Der Tab heißt „Erleben“ mit den Reitern Rezepte · Restaurants · Aktivitäten;
die Auswahl schwebt als Knopf darüber (AC-036). Aktivitäten ziehen aus Verwalten hierher (Verwalten verlinkt nicht mehr doppelt). Offline: lesend.

- AC-001: Angenommen Handy · Wenn Enrico „Erleben“ öffnet · Dann sieht er die drei Reiter (Auswahl: AC-036) und kann zwischen ihnen
  wischen

**REQ-002 — Auswahl.** Im Auswahlmodus hat jede Rezept-, Restaurant- und Aktivitätszeile/-kachel oben rechts neben
Herz (und Lesezeichen) ein drittes Symbol „Auswahl“; ein Tipp setzt oder entfernt. Die Auswahl zeigt alles gemischt,
„Auswahl leeren“ mit Rückgängig – als schwebender Knopf mit Zahl, nicht als Reiter; ⊕/✓ nur im Auswahlmodus
(AC-036–AC-038); jede Zeile dort lässt sich direkt einplanen (Enrico, Review 30.11.). Gemeinsam für den Haushalt. Offline: lesend (Setzen braucht Netz, wie Herz).

- AC-002: Angenommen Enrico wischt durch Rezepte · Wenn er bei „Lasagne“ auf Auswahl tippt · Dann steht Lasagne
  sofort in der Auswahl, auch bei Nadja nach dem Sync
- AC-003: Angenommen 5 Einträge in der Auswahl · Wenn Enrico „Auswahl leeren“ tippt · Dann ist sie leer und
  „Rückgängig“ holt alle 5 zurück
- AC-036: Angenommen der Auswahlmodus ist aus · Wenn Enrico rechts neben den Reitern von „Erleben“ das Klemmbrett
  tippt · Dann ist der Modus an (Klemmbrett hervorgehoben) und erst jetzt tragen Kacheln, Zeilen und Karten aller
  drei Reiter sowie das Foto einer Rezept-, Restaurant- oder Aktivitätsseite oben rechts ⊕/✓; der Modus bleibt an,
  bis er wieder getippt wird (pro Gerät). Werden die Reiter zu schmal, scrollen sie seitlich
- AC-037: Angenommen 3 Einträge in der Auswahl · Wenn Enrico in „Erleben“ oder auf einer Rezept-, Restaurant- oder
  Aktivitätsseite ist (Modus an oder aus) · Dann schwebt unten rechts der Knopf „Auswahl“ mit rundem rotem Kreis „3“
  halb über der Ecke; ein Tipp öffnet die Liste als Fenster über der Seite, Schließen führt an dieselbe Stelle;
  leere Auswahl → kein Knopf. Kein Reiter „Auswahl“, kein Eintrag unter ⋯; alte Links `?ansicht=auswahl` öffnen
  das Fenster
- AC-038: Angenommen die Liste der Auswahl ist offen · Wenn Enrico bei „Lasagne“ ✓ tippt · Dann ist sie sofort
  durchgestrichen, ein zweiter Tipp holt sie zurück, 2 s nach dem letzten Tipp verschwindet sie (wie Abhaken auf
  der Liste); wird die Auswahl so oder mit „Auswahl leeren“ leer, schließt das Fenster
- AC-031: Angenommen „Lasagne“ steht in der Auswahl · Wenn Enrico in ihrer Zeile „Einplanen“ tippt und Mi 3.12.
  Abend wählt · Dann steht Lasagne am Mi 3.12. im Kalender und verschwindet aus der Auswahl (Enrico, 30.11.
  nachmittags; vorher blieb sie); was anderswo eingeplant ist, zeigt „eingeplant Mi 3.12.“ bzw. „vorgemerkt“;
  offline ist „Einplanen“ gesperrt
- AC-032: Angenommen Aktivitäten, Sortierung „Zufall“ · Wenn Enrico „Neu mischen“ tippt · Dann stehen dieselben
  Aktivitäten in neuer Reihenfolge; Restaurants und Aktivitäten haben dazu „Neu“ (zuletzt angelegt zuerst) wie Rezepte
- AC-035: Angenommen Rezepte, Suche „Curry“, Sortierung „Zufall“ · Wenn Enrico „Neu mischen“ tippt · Dann stehen
  dieselben Treffer in neuer Reihenfolge (Enrico, 30.11.); mit einer anderen Sortierung ordnet die Suche weiter nach
  Treffer (ersetzt Spec 0036, AC-002, nur für „Zufall“)

**REQ-004 — Filter.** Jede Liste filtert nach „In Auswahl“. Aktivitäten zusätzlich nach Art (inkl. „ohne Art“).
Am Desktop versteht die Suchleiste Filter-Wörter wie Gmail („küche:deutsch“, „art:kultur“) mit Vorschlägen beim
Tippen; am Handy bleiben die Chips.

- AC-033: Angenommen „Lasagne“ und „Bouldern“ stehen in der Auswahl · Wenn Enrico in Rezepten bzw. Aktivitäten den
  Schnellfilter „Auswahl“ tippt · Dann zeigt die Liste nur Lasagne bzw. Bouldern, die Adresse trägt `auswahl=1`; leere
  Auswahl → Hinweis „Nichts in der Auswahl“ mit „Alle zeigen“
- AC-034: Angenommen Aktivitäten mit Art „Kultur“, „Sport“ und eine ohne Art · Wenn Enrico im Menü „Art“ „Ohne Art“
  wählt · Dann steht nur die Aktivität ohne Art in der Liste; „Alle Arten“ zeigt wieder alle

- AC-004: Angenommen Desktop · Wenn Enrico „küche:deu“ tippt · Dann schlägt die Suche „Küche: Deutsch“ vor und setzt
  den Filter als Chip
- AC-039: Angenommen Desktop, Suchfeld · Wenn Enrico „kü“ tippt · Dann erscheint unter dem Feld der Vorschlag
  „küche:“ (wie bei GitHub/Google), ein Klick oder Enter setzt ihn ins Feld und zeigt die Werte („Küche: Deutsch“,
  „Küche: Italienisch“ …); ↑/↓ wählen, Escape schließt. Ein angefangenes Filterwort sucht nicht als Text mit.
  Wörter: alle Reiter `ist:favorit`, `ist:auswahl`, `bewertung:4`/`4,5`; Rezepte zusätzlich `küche:`, `gang:`,
  `schlagwort:`, `zeit:`, `ernährung:`, `art:` (rezept/sammlung); Restaurants `küche:`, `preis:`, `schlagwort:`;
  Aktivitäten `art:` (inkl. „ohne“). Unbekannte Wörter bleiben normaler Suchtext
- AC-006: Angenommen Desktop, Rezepte, Filterbereich ausgeklappt und höher als das Fenster · Wenn Enrico scrollt · Dann
  lässt sich der ganze Filterbereich scrollen, bis „Schlagworte“, „Zeit“ und „Bewertung“ erreichbar sind (heute nicht scrollbar)

**REQ-005 — Wischen zwischen Einträgen mit Vorschau.** Auf einer Rezept-, Restaurant- oder Aktivitätsseite am Handy
zeigt das Wischen nach links/rechts den nächsten Eintrag schon während der Bewegung (wie die Tabs von „Erleben“;
Restaurants und Aktivitäten: Enrico, 30.11.).

- AC-040: Angenommen Handy, Seite „Lasagne“ aus der Rezeptliste geöffnet · Wenn Enrico nach links wischt · Dann
  liegt „Mango-Curry“ (der nächste der Liste) schon während der Bewegung neben der Seite und übernimmt nach dem
  Loslassen ohne Sprung; dasselbe auf Restaurant- und Aktivitätsseiten

**REQ-012 — Kein Bild-Aufblitzen beim Wischen zwischen den Reitern.** Wischt Enrico am Handy zwischen Rezepte,
Restaurants und Aktivitäten, stehen die Bilder des neuen Reiters nach dem Loslassen sofort da, wie in der Vorschau
während der Bewegung; nichts blitzt auf oder lädt sichtbar neu (Enrico, 30.11.). Offline: offline vollständig.

- AC-041: Angenommen Handy, Rezepte mit Fotos · Wenn Enrico zu Restaurants und zurück wischt · Dann zeigt kein Bild
  nach dem Loslassen einen leeren Rahmen oder ein Aufblitzen

**REQ-006 — Karten mit Beschreibung.** Rezeptkarten (Kacheln) zeigen die ersten zwei Zeilen der Beschreibung; Titel
lassen sich am Desktop auf der Detailseite markieren und kopieren.

**REQ-007 — Links zur App öffnen die installierte App (Android).** Verworfen (Enrico, 30.11.). Ein Link auf `house.kuschel-nest.de` (z. B. aus
WhatsApp oder einer geteilten Nachricht) öffnet am Handy die installierte App statt des Browsers. Android: über
`launch_handler`/Link-Handling im Web-App-Manifest. iOS lässt das für Web-Apps nicht zu – dort öffnet weiter Safari (Review Z. 12).

- AC-005: Angenommen Android mit installierter App · Wenn Nadja einen geteilten Rezept-Link antippt · Dann öffnet die
  App direkt auf dem Rezept

**REQ-008 — „Was kochen wir?“ mit Absprung und Beschreibung.** Im Fenster „Was kochen wir?“ (Spec 0063) hat jeder
Vorschlag einen Knopf „Rezept öffnen“: am Handy öffnet das Rezept in der App (über dem Fenster, zurück zum
Fenster), am Desktop in einem neuen Tab. Unter dem Titel steht die Beschreibung in genau einer Zeile mit begrenzter
Breite, zu langer Text endet mit „…“.

- AC-007: Angenommen „Was kochen wir?“ zeigt „Fagioli all'uccelletto“ · Wenn Enrico auf „Rezept öffnen“ tippt · Dann
  öffnet am Handy das Rezept in der App, am Desktop in einem neuen Tab
- AC-008: Angenommen die Beschreibung ist länger als eine Zeile · Wenn der Vorschlag erscheint · Dann steht sie in einer
  Zeile und endet mit „…“
- AC-009: Angenommen ein Rezept mit Beschreibung · Wenn es irgendwo in einer Auswahl oder Liste erscheint – Suche über
  „+“ im Kalender, Vorschläge beim Planen, Sammlungen, Rezeptliste (Liste und Kacheln), Agent-Karten · Dann steht unter
  dem Titel die Beschreibung in einer Zeile mit „…“ (Kacheln: bis zu zwei Zeilen, REQ-006)

## Entscheidungen

1. Name „Erleben“ (Enrico, 28.11.2026).
2. Auswahl ist vorläufig und gemeinsam; sie ersetzt weder Favorit (persönlich) noch Gemerkt (Aktivitäten).
   Einplanen nimmt den Eintrag aus der Auswahl (Enrico, 30.11. nachmittags; ersetzt die Option A vom Mittag).
   Die Symbole ⊕/✓ zeigt nur der Auswahlmodus, damit die Kacheln ruhig bleiben; der Knopf mit Zahl immer.
3. Gmail-Filter nur am Desktop; Handy behält Chips.

## Daten

Neue Tabelle `selection_items` (household_id, kind recipe|restaurant|activity, item_id, created_at, updated_at) mit
RLS, Grants, pgTAP-Isolation, Delete-Trigger und Sync-Registrierung (Skill `db-change`). `added_by` entfällt: die
Auswahl gehört dem Haushalt, kein Name wird gezeigt. Ein gelöschtes Ziel nimmt seinen Eintrag mit (Trigger);
„Rückgängig“ eines gelöschten Rezepts holt die Auswahl nicht zurück.

## Risiken

| Risiko                                    | Gegenmaßnahme                                                | Test                               |
| ----------------------------------------- | ------------------------------------------------------------ | ---------------------------------- |
| Fremder Haushalt sieht/ändert die Auswahl | RLS je Haushalt                                              | pgTAP fremder Haushalt, abgemeldet |
| Auswahl zeigt gelöschte Einträge          | Einträge ohne Ziel fallen heraus, beim Löschen mit entfernen | Unit + pgTAP                       |

## Umsetzung

- [x] 1. Tab „Erleben“ mit vier Reitern, Aktivitäten umziehen (AC-001) – Rezepte · Restaurants · Aktivitäten (Auswahl
      mit Aufgabe 2); Aktivitäten sind der dritte Reiter (Adresse `/erleben?ansicht=aktivitaeten`, Detailseite im Stack
      von Erleben), „Verwalten“ verlinkt sie nicht mehr. Symbol „Herz mit Händen“ (Enrico, 30.11.). Ersetzt Spec 0024,
      AC-030 (Aktivitäten unter Verwalten). Kopf aufgeräumt (Enrico, 30.11.): „Arten“ steht als „Aktivitätsarten“ im
      Verwalten-Menü (öffnet das Fenster über den Aktivitäten), das KI-Symbol fällt bei Aktivitäten und Restaurants weg
      (zieht Spec 0069, Aufgabe 4 vor). Nachweis: core `url-params.test.ts` 0070 REQ-001 (zuerst rot);
      Playwright-Bilder Desktop und Handy
- [x] 2. Tabelle `selection_items`, Symbol „Auswahl“, Reiter Auswahl, leeren + Rückgängig (AC-002, AC-003) – ⊕/✓ oben
      rechts an Rezept-, Restaurant- und Aktivitätskacheln und -zeilen, Reiter „Auswahl“ (gemischt, Tipp öffnet), „Auswahl
      leeren“ in einem Aufruf (`clear_selection`) mit „Rückgängig“. Nachweis: pgTAP `selection_items.test.sql` (33,
      zuerst rot), api `selection.backend.test.ts` (zuerst rot); Playwright Desktop und Handy. Einplanen je Zeile
      (AC-031): Kalender-Plus öffnet das gewohnte Einplanen-Fenster, Zeile zeigt „eingeplant Mo 30.11.“; Nachweis:
      core `selection.test.ts` (5, zuerst rot), Playwright Desktop hell und Handy dunkel
- [x] 3. Zufall für Restaurants und Aktivitäten (AC-032, AC-035) – Aktivitäten mit Zufall + „Neu mischen“, Restaurants
      und Aktivitäten mit „Neu“; Zufall mischt auch Suchtreffer (alle drei Reiter). Nachweis: core `activities.test.ts`,
      `restaurant-list.test.ts`, `recipe-list.test.ts` (`orderRecipeResults`), zuerst rot
- [x] 4. Filter „In Auswahl“, Art bei Aktivitäten, Gmail-Filter am Desktop, ausgeklappte Filter scrollbar (AC-004, AC-006)
      – erledigt: „Auswahl“ als Schnellchip und im Filterbereich aller Reiter (`auswahl=1`, AC-033), Art mit „Ohne Art“
      (`aktivitaetsart`, AC-034), schwebender Knopf „Auswahl“ mit rotem Kreis statt Reiter, öffnet die Liste als Fenster über der aktuellen
      Liste, Zurück/✕ führt an dieselbe Stelle (AC-036; ui `shell.test.tsx`, core `url-params.test.ts`, zuerst rot;
      Playwright Desktop und Handy); auch auf Rezept-, Restaurant- und Aktivitätsseiten, dort ⋯ „Zur Auswahl
      hinzufügen“ (AC-037, Simulator); Zurück heißt „‹ Erleben“ statt „‹ Essen“ (core `place.test.ts`, zuerst rot); ausgeklappter Filterbereich scrollt in
      sich bis zum Fensterrand (AC-006, ui `filter-bar.test.tsx`, zuerst rot; Playwright 1100×560); Filterwörter wie GitHub/Google am Desktop
      (`kü` → „küche:“, `küche:deu` → „Küche: Deutsch“, ↑/↓, Enter, Klick, Escape; AC-004, AC-039; core
      `filter-words.test.ts`, ui `suggestion-panel.test.tsx`, zuerst rot; Playwright Rezepte und Aktivitäten)
- [x] 10. Auswahlmodus (AC-031, AC-036 – AC-038; Enrico, 30.11. nachmittags) – Klemmbrett rechts neben den Reitern
      schaltet ⊕/✓ an Kacheln, Zeilen, Karten und dem Foto der Detailseiten (pro Gerät, `selectionMode`); schwebender
      Knopf immer bei nicht leerer Auswahl; Liste: ✓ streicht durch, 2 s später raus (`useCheckWindow` wie auf der
      Liste), Einplanen nimmt heraus, leer → Fenster zu; ⋯-Eintrag entfernt. Nachweis: Playwright Handy dunkel (Modus,
      Durchstreichen, Entfernen nach 2,6 s, Fenster schließt) und Desktop (Modus, Ecke auf der Aktivitätsseite)
- [x] 5. Wischen zwischen Rezepten, Restaurants und Aktivitäten mit Vorschau (AC-040) – `browseSwipe` zeichnet die
      Nachbarseite (`PagePreview`) beim Ziehen daneben; Aktivitäten merken jetzt die Listenreihenfolge. Nachweis:
      Playwright mit Touch am Handy (Vorschau rechts daneben, nach dem Loslassen der Nachbar); im iPhone-Simulator
      wirkte der Übergang nach dem Loslassen noch ungleichmäßig. Am 03.12. mit dem aktuellen Stand nicht mehr nachstellbar:
      fünf Videos (Rezepte schnell, langsam und zurück; Aktivitäten; Restaurants), die linke Kante je Bild gemessen: nach
      dem Loslassen 60 Bilder je Sekunde, in einer Richtung, nach etwa 0,3 s still, kein leeres Bild
- [x] 11. Kein Bild-Aufblitzen beim Wischen zwischen den Reitern (AC-041) – Ursache: nach dem Loslassen baut sich die
      Liste neu auf; expo-image blendete jedes Bild erneut ein (120 ms) und hält es im Web bis zum Ladeereignis
      verborgen (ein leeres Bild). Jetzt blendet ein Foto nur beim ersten Mal ein; ein schon gezeigtes steht im Web
      über das Bild von react-native-web im ersten Frame. Nachweis: ui `photo-fade.test.ts` (zuerst rot);
      Simulator-Video Restaurants → Rezepte, Einzelbilder mit 30 fps: vorher ein leeres Bild beim Übergang, jetzt keins
- [x] 6. Beschreibung auf Kacheln, Titel kopierbar – Kacheln bis zwei Zeilen, Zeilen/Karten eine Zeile
      (`RecipeDescription`), Rezepttitel `selectable`; dazu die Küche (Enrico, 30.11.) ohne eigenes Badge in der leisen
      Zeile mit der Zeit („Italienisch · 60 Min“). Nachweis: Playwright-Bilder Desktop und Handy
- [x] 7. ~~Links öffnen die installierte App unter Android (AC-005)~~ – verworfen (Enrico, 30.11.: brauchen wir nicht); REQ-007 verworfen
- [x] 8. „Was kochen wir?“: „Rezept öffnen“ und einzeilige Beschreibung (AC-007 – AC-009) – Symbol „Rezept öffnen“ je
      Vorschlag (Handy in der App, sonst neuer Tab); Beschreibung einzeilig in Vorschlägen, Suche über „+“, Sammlungen,
      Rezeptliste (Liste, Karten) und Agent-Karten
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, pgTAP grün; e2e und Security-Check vor dem Release

## Nachtrag 30.11.2026 abends (Enrico, Preview-Feedback)

- **AC-045 — Aktiver Tab in jedem Theme sichtbar.** Angenommen Handy, Theme „Wolke“ hell · Wenn Enrico „Erleben“ wählt
  · Dann trägt der Tab einen weichen Akzent-Hintergrund und fette Beschriftung (Enrico: Option A; ersetzt Spec 0058,
  AC-009/AC-010 „nur eingefärbt“).
- **AC-046 — Platzhalter-Foto auf der Rezeptseite.** Angenommen ein Rezept ohne Foto und Video · Wenn Enrico es am Handy
  öffnet · Dann steht der Platzhalter-Rahmen wie am Desktop (ersetzt Spec 0056, REQ-005).
- **AC-047 — Kachel-Anordnung.** Auf Rezeptkacheln steht „Italienisch · 60 Min“ über dem Gang-Badge („Hauptgericht“),
  „vegetarisch“/„vegan“ als Badge unten links im Foto.
- **AC-048 — Filterwörter erklärt, auch am Handy.** Im Filterbereich zeigt „ⓘ“ neben „Filterwörter in der Suche“ die
  Wörter mit Beispielen; die Vorschläge gibt es jetzt auch am Handy (Tipp übernimmt), am Desktop übernehmen ↑/↓ und
  Tab oder Enter (ändert AC-004/AC-039: nicht mehr nur Desktop).
- **AC-049 — Notiz ganz sichtbar.** Angenommen ein Eintrag mit 12 Zeilen Notiz · Wenn Enrico ihn öffnet · Dann ist die
  ganze Notiz ohne Scrollen im Feld zu sehen (bis 40 Zeilen).
- **AC-050 — Rhythmus dort, wo man plant.** „Einplanen“ an Rezept, Restaurant und Aktivität bietet „Rhythmus“, sobald
  ein Tag gewählt ist; ein geplanter Eintrag im Kalender lässt sich mit „Rhythmus“ in eine Serie ab seinem Tag
  verwandeln (ein Aufruf: Serie neu, Eintrag weg). Vorgemerkte und Freitext-Einträge haben keinen Rhythmus.
- **AC-051 — Woche flackert nicht beim Ziehen der Fensterbreite.** Ein gekürzter Titel bleibt beim Ziehen gekürzt,
  solange sein längstes Wort nicht passt (Messung mit Canvas statt Probe-Anzeige).
- AC-010 gilt auch für Aktivitäten (Ziehen der Liste schließt die Tastatur).
- Springen beim Tippen auf „Notiz“ in „Reise eintragen“: behoben, siehe Spec 0073, AC-032.
- **AC-052 — Zahlen in den Vorschlägen.** Angenommen 8 Rezepte mit Küche „Italienisch“ · Wenn Enrico „küche:“ tippt · Dann
  steht „Küche: Italienisch (8)“; ebenso Schlagworte und Aktivitätsarten (inkl. „ohne Art“). Die Suche im Bereich
  „Schlagworte“ des Filters entfällt, dort stehen alle Schlagworte als Chips (Enrico: Option A; ändert Spec 0037,
  REQ-006). Nachweis: core `filter-words.test.ts` (zuerst rot).
- Preview 30.11. spät: Die Vorschläge der Filterwörter scrollen in einem Feld begrenzter Höhe (Handy ~5 Zeilen über der
  Tastatur – das Feld endet über der Tastatur samt Leiste, gemessen an der Lage des Suchfelds –, Desktop 360 px); ↑/↓ halten den markierten in Sicht; alle Werte eines Worts (bis 100) stehen drin. Nachweis:
  ui `suggestion-panel.test.tsx` (zuerst rot), Playwright Handy.
- Aufgaben: [x] 16. Tab-Leiste (AC-045). [x] 17. Platzhalter (AC-046). [x] 18. Kachel (AC-047). [x] 19. Filterwörter
  Hilfe, Handy, Tab (AC-048). [x] 20. Notiz wächst (AC-049). [x] 21. Rhythmus beim Einplanen und am Eintrag (AC-050).
  [x] 22. Ziehen der Fensterbreite (AC-051). [x] 23. Aktivitäten: Tastatur beim Ziehen (AC-010). [x] 24. Reise-Notiz
  springt (Spec 0073, AC-032).
  Nachweis: ui `shell.test.tsx` (AC-045), `filter-bar.test.tsx` (AC-048), `list-drag-dismiss.test.tsx` (AC-010),
  `title-fit.test.ts` (AC-051), api `commands-activity-series.backend.test.ts` (AC-050) – jeweils zuerst rot;
  Playwright Handy: Kacheln, Filterwörter per Tipp, Tab-Leiste; Desktop: Tab übernimmt.

## Nachtrag 30.11.2026 nachmittags (Enrico, Simulator)

- **AC-042 — ⋯ schaltet in den Auswahlmodus.** Angenommen der Auswahlmodus ist aus, Enrico ist auf der Seite eines
  Rezepts, Restaurants oder einer Aktivität · Wenn er ⋯ „Zur Auswahl hinzufügen“ wählt · Dann steht es in der Auswahl,
  der Modus ist an (✓ auf dem Foto) und ein Hinweis sagt „Zur Auswahl hinzugefügt · Auswahlmodus an“; schon
  ausgewählt heißt der Eintrag „Auswahlmodus einschalten“; im Modus hat ⋯ keinen Eintrag (ergänzt AC-037).
- **AC-043 — Glocke am Handy nur bei Mitteilungen.** Angenommen Handy und nichts steht an · Wenn eine Startseite
  erscheint · Dann steht keine Glocke in der Kopfzeile; mit einer Mitteilung erscheint sie mit Zahl; am Desktop
  bleibt sie immer (ändert Spec 0051, REQ-003, nur Handy).
- **AC-044 — Leeren beendet den Modus.** Angenommen Auswahlmodus an, 3 Einträge · Wenn Enrico „Auswahl leeren“ tippt ·
  Dann ist die Auswahl leer und der Modus aus; „Rückgängig“ holt Einträge und Modus zurück.
- **AC-041 (erweitert) — auch auf der Übersicht.** Wischt Enrico auf der Übersicht zwischen Tagen (z. B. vom 1. zurück
  auf den 30.), blitzen weder Fotos noch Titel mit Zusatz („Eislaufen (Hohenschönhausen)“) auf: ein Titel, der schon
  einmal auf eine Zeile gekürzt war, beginnt beim erneuten Aufbau gekürzt (ui `primitives.test.tsx`, zuerst rot).
- Aufgaben: [x] 15. Übersicht ohne Aufblitzen (AC-041). [x] 12. ⋯ „Zur Auswahl hinzufügen“ außerhalb des Modus (AC-042). [x] 13. Glocke am Handy (AC-043). [x] 14. Leeren beendet den Modus (AC-044).

## Nachtrag 29.11.2026 (Review 0003, freigegeben)

- **REQ-009 — Gleiche Filter und Sortierungen.** Rezepte, Restaurants und Aktivitäten haben dieselben allgemeinen
  Sortierungen (A–Z, Neu, Bewertung, Zufall + Neu mischen, zuletzt) und Filter (Favoriten, Auswahl, …); nur
  Bereichsspezifisches unterscheidet sich. Entscheidung: ein gemeinsamer Baustein für die Listenleiste.
- Aufgaben: [x] 9. Gemeinsame Sortier-/Filterleiste für alle drei Listen (REQ-009) – Aktivitäten nutzen jetzt
  `FilterBar` mit Filterbereich (Schnell, Art, Bewertung), Adresse und gemerkter Sortierung wie Restaurants
  (`activity-list-state.ts`). Nachweis: core `url-params.test.ts` (Hin und zurück), Playwright Desktop hell und Handy
  dunkel: gleiche Sortiermenüs, „Neu mischen“ mit Suche, Favoriten/Auswahl/Bewertung/Neu in jedem Reiter.
- Gemeinsam heißt (Enrico, 30.11.): Sortierungen Zuletzt (gekocht/besucht), Bewertung, Neu, A–Z, Zufall + „Neu
  mischen“ (auch bei Suche); Filter Favoriten, Auswahl, Bewertung (ab 4 / 4,5 ★) in jedem Reiter, gleich bedient
  (Schnellchips, Filterknopf mit Zahl, aktive Werte als Chips mit ✕, Zurücksetzen). Nur Bereichseigenes weicht ab
  (Rezepte: Küche, Zeit, Lange nicht gekocht …; Restaurants: Küche, Preis; Aktivitäten: Art, Merken). Vor dem
  Preview prüft der Agent jeden Reiter darauf.

## Nachtrag 29.11.2026 abends (Enrico, iPhone, freigegeben)

- **REQ-010 — Tastatur schließt beim Scrollen.** Gilt für die Suche in Rezepten, Restaurants und Aktivitäten am
  Handy. Offline: offline vollständig. AC-010: Angenommen iPhone, in Rezepten „Curry“ gesucht, Tastatur offen · Wenn
  Enrico die Trefferliste scrollt · Dann schließt die Tastatur, und die Liste springt dabei nicht (der oberste sichtbare
  Treffer bleibt an seiner Stelle). AC-011: Angenommen Tastatur offen · Wenn Enrico nur in das Suchfeld tippt oder den
  Text ändert · Dann bleibt die Tastatur offen.
- REQ-005 (Wischen zwischen Rezepten): ist das Foto des nächsten Rezepts noch nicht geladen, gilt der Platzhalter aus
  Spec 0071, REQ-012 – auch in der Vorschau während des Wischens.
- **REQ-011 — Adresse `/erleben`.** Der Tab „Erleben“ hat die Adresse `/erleben` statt `/rezepte`; der Reiter steht
  wie heute im Parameter `ansicht` (`/erleben`, `/erleben?ansicht=restaurants`, `…=aktivitaeten`, `…=auswahl`), Sortierung
  und Filter bleiben Parameter (`/erleben?sortierung=neu`). Alte Adressen leiten um, damit Lesezeichen, geteilte Links und
  die installierte App weiter funktionieren. Quelle: Enrico, 29.11. abends. Offline: offline vollständig (nur Adresse).
  AC-012: Angenommen Enrico tippt auf „Erleben“ · Wenn die Seite erscheint · Dann steht in der Adresszeile `/erleben`.
  AC-013: Angenommen ein Lesezeichen auf `/rezepte?sortierung=neu` · Wenn Enrico es öffnet · Dann landet er auf
  `/erleben?sortierung=neu` mit derselben Sortierung; ebenso `/rezepte?ansicht=restaurants` → `/erleben?ansicht=restaurants`
  und `/aktivitaeten` → `/erleben?ansicht=aktivitaeten`.
- Entscheidung (REQ-011, OFFEN): Annahme: die Detailseiten behalten ihre Adressen (`/rezept/<id>`, `/restaurant/<id>`,
  `/aktivitaet/<id>`, `/rezept/<id>/kochen`), weil geteilte Links und der Android-Absprung (REQ-007) darauf zeigen; nur
  die Liste zieht um.
- Aufgaben: [x] 10. Tastatur beim Scrollen schließen, ohne Sprung (AC-010, AC-011) – `InfiniteList` (Rezepte,
  Restaurants, Aktivitäten) nimmt dem Feld den Cursor, sobald ein Finger die Liste mehr als 12 px zieht; Tippen und eine
  Liste, die sich beim Suchen selbst bewegt, lassen die Tastatur stehen. Nachweis: ui `infinite-list.test.tsx` REQ-010
  (zuerst rot); iPhone-Simulator-Video: „A“ gesucht, Liste gezogen → Tastatur geht, die Treffer bleiben stehen
- Aufgaben: [x] 11. Adresse `/erleben` mit Umleitung der alten Adressen (AC-012, AC-013) – `(essen)/erleben`, Umleitungen
  von `/rezepte` und `/aktivitaeten` mit allen Parametern. Nachweis: Playwright: `/rezepte?sortierung=neu` →
  `/erleben?sortierung=neu`, `/aktivitaeten` → `/erleben?ansicht=aktivitaeten`, `/rezepte?ansicht=restaurants` →
  `/erleben?ansicht=restaurants`. e2e-Pfade werden vor dem Release angepasst (Enrico).

## Nachtrag 30.11.2026 morgens (Enrico, freigegeben)

- **REQ-012 — „Was kochen wir?“ lässt Abende mit Restaurant aus.** Steht am Abend ein Restaurant im Kalender, ist der
  Abend nicht frei, und „Was kochen wir?“ schlägt für ihn nichts vor. Offline: offline vollständig (rechnet aus dem
  Gerätespeicher). AC-014: Angenommen am Freitagabend steht „Yoko Sushi“ · Wenn Enrico „Was kochen wir?“ für die Woche
  öffnet · Dann fehlt Freitag in den freien Abenden und bekommt keinen Vorschlag. AC-015: Angenommen dasselbe
  Restaurant steht als Serie (Spec 0071, REQ-007) oder ohne Tageszeit am Freitag · Wenn das Fenster öffnet · Dann gilt
  der Freitagabend ebenso als belegt. Hinweis: `freeEvenings` zählt Restaurants schon als belegt; die Ursache (andere
  Tageszeit, Serie, anderer Weg im Fenster) erst nachstellen.
- Aufgaben: [x] 12. Abende mit Restaurant nicht frei (AC-014, AC-015) – ein Restaurant im Abend zählte schon (Test
  AC-025 aus Spec 0063; in Produktion steht am 1.12. abends „Restaurant 893 Ryōtei“ im Abend-Slot). Neu: Termine aus
  Rezept- und Restaurant-Serien belegen den Abend in „Was kochen wir?“ ebenso (`usePlanEntriesWithSeries`). OFFEN:
  trat es bei Enrico ohne Serie auf, bitte den Abend nennen.
