---
status: freigegeben
datum: 2026-11-29
---

# 0071 — Bilder, Leistung und Navigation

**Quelle:** Review 0003, Nachtrag 29.11.2026 (`tmp/__REVEWS/0003/REVIEW.md`, Egress-Analyse dort). **Kritischer Pfad:**
ja: Speicher und Löschen von Fotos, Migration (Vorschaubilder, mehrere Fotos).

## Ziel

Die App lädt Bilder schnell und spart Datenverkehr: Cached Egress in Supabase sinkt deutlich (heute >5 GB an einem Tag).
Fotos lassen sich freier nutzen, und Zurück führt immer dorthin, wo man herkam.

## Nicht-Ziele

- Keine native iOS-App (Spec 0015 bleibt geparkt; PWA).
- Kein Wechsel des Speicheranbieters.

## Befund (29.11.2026)

Supabase-Organisation `housekeeping-prod` (Free-Plan, Zyklus 20.11.–20.12.): Cached Egress 6,49 von 5 GB, davon
~5,4 GB allein am 28.11. (Tag des Releases v2026.11.4 mit dem AI Agent). Gespeichert sind nur 69 MB Dateien – also
wurden alle Dateien rechnerisch ~80-mal an einem Tag geladen. Das ist kein normales Nutzungsmuster, sondern ein
Fehler: Fotos werden ohne Browser-Cache (`no-store`) geladen, das Gerätebudget (50 MB) ist kleiner als der Bestand,
und vermutlich lädt eine Ansicht (Agent-Chat mit Karten, „Endlos-Laden“, Spec 0069 REQ-012) dieselben Fotos immer
wieder. Supabase sperrt ab 29.12.2026 (HTTP 402), wenn der Verbrauch über dem Kontingent bleibt.

**Ursache (lokal nachgestellt, 29.11.):** 600 Rezepte mit Foto (~257 MB, wie Produktion: 609 Rezepte, 680 Dateien,
232 MB). Rezeptliste am Desktop: erstes Durchscrollen 591 Downloads / 253 MB, zurück nach oben 478 / 205 MB, erneut
nach unten 478 / 205 MB, nach Neuladen wieder 253 MB. Der Gerätespeicher (50 MB, ältestes zuerst raus) fasst nur
~120 Fotos: jedes neue verdrängt ein altes, das beim Zurückscrollen neu geladen wird. Jeder Listendurchlauf kostet je
Gerät 200–250 MB. Der Agent ist nicht die Ursache.

## Anforderungen

**REQ-000 — Jedes Foto nur einmal laden.** Ein Foto, das auf dem Gerät liegt, wird nie erneut geladen; gleiche
gleichzeitige Anfragen werden zusammengelegt; Agent-Karten nutzen denselben Gerätespeicher. Zuerst die Ursache vom
28.11. finden (Netzwerk-Mitschnitt Agent-Chat, Rezeptliste, Zufall) und mit einem Test festhalten.

- AC-000: Angenommen ein Chat mit 10 Rezeptkarten · Wenn der Agent antwortet und Enrico den Chat zweimal öffnet ·
  Dann wird jedes Foto höchstens einmal vom Server geladen

**REQ-001 — Vorschaubilder.** Beim Hochladen entsteht neben dem Foto ein Vorschaubild (480 px, ~40–60 KB,
Entscheidung 5); Listen, Kacheln und Karten laden nur das Vorschaubild, die Detailseite das große Foto. Bestehende
Fotos bekommen ihr Vorschaubild von der App selbst (Entscheidung 4): fehlt es, lädt die App einmal das große Foto,
verkleinert es und lädt das Vorschaubild hoch.

- AC-001: Angenommen 600 Rezepte mit Foto · Wenn Enrico die Rezeptliste ganz durchscrollt · Dann werden nur
  Vorschaubilder geladen (Summe < 40 MB, einmal je Gerät; Entscheidung 5)

**REQ-002 — Gerätespeicher für Bilder.** Budget von 50 MB auf 1 GB (Enrico, 29.11.; höchstens die Hälfte dessen, was
der Browser erlaubt; persistenten Speicher anfragen); Vorschaubilder bleiben bevorzugt; Abmelden löscht alles wie heute. Nachladen beim Scrollen gedrosselt und abbrechbar.

- AC-002: Angenommen alle Vorschaubilder sind einmal geladen · Wenn Enrico mischt und erneut scrollt · Dann wird kein
  Vorschaubild erneut vom Server geladen

**REQ-003 — Videos nur beim Abspielen.** Galerie und Listen zeigen das Poster; das Video lädt erst bei „Abspielen“.

**REQ-004 — Mehrere Fotos am Rezept.** Ein Titelbild (auch KI) plus eigene weitere Fotos in der Galerie.

**REQ-005 — Input-Fotos als Titelbild.** Im KI-Rezept mit Fotos als Input und ohne Bildgenerierung lässt sich eines der
Input-Fotos als Titelbild wählen.

**REQ-006 — Foto an ungespeichertes Rezept.** Auch ein noch nicht gespeicherter KI-Entwurf nimmt ein eigenes Foto an
(wird mit dem Speichern hochgeladen).

**REQ-007 — Rezepte und Restaurants regelmäßig einplanen.** Wie Aktivitäten: wöchentlich, alle 2 Wochen, … (Serien). Offline: offline
lesend (Anlegen, Absagen, Übernehmen brauchen Netz, wie bei den Aktivitäts-Serien).

- AC-024: Angenommen Enrico plant „Shakshuka“ am Freitag mit Rhythmus „Wöchentlich“ · Wenn er speichert · Dann steht
  „Shakshuka“ an jedem Freitag im Kalender (mit Serien-Symbol), aber nicht auf der Einkaufsliste
- AC-025: Angenommen ein Termin der Serie · Wenn Enrico „Übernehmen“ tippt · Dann ist er ein normaler Eintrag (Fenster
  des Eintrags, Einkaufsliste möglich), und die Serie zeigt an diesem Tag keinen Termin mehr
- AC-026: Angenommen „Shakshuka“ hat eine Serie · Wenn Enrico das Rezept löscht und „Rückgängig“ tippt · Dann ist die
  Serie mit ihren abgesagten Terminen wieder da

**REQ-008 — Übersicht.** „Alle n ›“ heißt „Kalender ›“; Wischen ganz unten auf der Übersicht wechselt die Tage.

**REQ-010 — Übersicht: Nachbartag beim Wischen.** Am Handy folgt die Übersicht beim seitlichen Wischen dem Finger,
und der vorige oder nächste Tag steht schon daneben, wie beim Wischen zwischen „Rezepte“ und „Restaurants“ (Spec 0034,
REQ-007). Quelle: Enrico, 29.11. Offline: offline vollständig (liest nur den Gerätespeicher).

- AC-005: Angenommen die Übersicht zeigt Sonntag · Wenn Enrico nach links wischt und den Finger hält · Dann steht der
  Montag neben dem Sonntag und folgt dem Finger; beim Loslassen über der Schwelle zeigt die Übersicht Montag
- AC-006: Angenommen Enrico wischt nur ein kleines Stück · Wenn er loslässt · Dann federt der Sonntag zurück
- AC-012: Angenommen die Übersicht am Handy · Wenn Enrico seitlich wischt · Dann bleibt die Tagesleiste oben stehen (sie
  markiert nur den neuen Tag), und nur der Inhalt darunter folgt dem Finger (Enrico, 29.11. abends)

**REQ-011 — Notiz am Kalendereintrag.** Beim Planen (Aktivität, Restaurant, Rezept, …) lässt sich eine Notiz zu genau
diesem Eintrag hinzufügen; der Kalender zeigt am Eintrag ein Notiz-Symbol, und die Notiz erscheint beim Darüberfahren als
Tooltip (Desktop). Quelle: Enrico, 29.11. Offline: offline lesend (Notiz schreiben braucht Netz, wie jede Änderung am
Eintrag).

- AC-007: Angenommen Enrico plant „Bouldern“ am Samstag · Wenn er die Notiz „Schuhe leihen“ einträgt und speichert ·
  Dann zeigt der Eintrag im Kalender das Notiz-Symbol
- AC-008: Angenommen der Eintrag hat eine Notiz · Wenn Enrico am Desktop mit der Maus darüberfährt · Dann zeigt ein
  Tooltip „Schuhe leihen“
- AC-009: Angenommen ein Eintrag ohne Notiz · Wenn der Kalender ihn zeigt · Dann steht dort kein Notiz-Symbol

**REQ-012 — Platzhalter fürs Foto auf der Rezeptseite.** Ist das Foto eines Rezepts noch nicht da (beim Öffnen oder
Wischen zum nächsten Rezept), steht an seiner Stelle eine Fläche in der endgültigen Größe mit Ladeanimation; nichts
springt, wenn das Foto erscheint. Heute fehlt das Foto ganz, der Titel steht oben und rutscht beim Einblenden nach
unten. Quelle: Enrico, 29.11. abends. Offline: offline vollständig (Platzhalter ohne Animation, wenn das Foto nicht auf
dem Gerät liegt).

- AC-013: Angenommen ein Rezept mit eigenem Foto, das nicht auf dem Gerät liegt · Wenn Enrico es öffnet oder zu ihm
  wischt · Dann steht sofort eine Fläche in Fotogröße mit Ladeanimation da, und Titel und Inhalt stehen an derselben
  Stelle wie nach dem Laden
- AC-014: Angenommen offline und das Foto liegt nicht auf dem Gerät · Wenn die Seite erscheint · Dann zeigt die Fläche
  das Symbol ohne Animation, in derselben Größe
- AC-015: Angenommen ein Rezept ohne eigenes Foto und ohne Beispielfoto · Wenn die Seite erscheint · Dann steht kein
  Platzhalter (kein leerer Kasten)

**REQ-013 — Scrollstelle beim Reiterwechsel.** Wer in Rezepten weit gescrollt hat, zu „Restaurants“ wechselt
(Tippen oder Wischen) und zurückkommt, steht sofort wieder an derselben Stelle; heute scrollt die Liste sichtbar und
sehr schnell dorthin. Quelle: Enrico, 29.11. abends („wenn nicht möglich, okay“). Offline: offline vollständig.

- AC-016: Angenommen Rezepte bis zum 200. Eintrag gescrollt · Wenn Enrico zu „Restaurants“ und zurück wechselt ·
  Dann zeigt das erste Bild nach dem Wechsel schon den 200. Eintrag, ohne sichtbares Herunterscrollen
- AC-017: Angenommen dieselbe Lage · Wenn Enrico zurückwischt · Dann zeigt auch die Vorschau während des Wischens die
  Rezepte an dieser Stelle

**REQ-014 — Aktuelles Foto als Vorlage für das KI-Bild, überall.** Den Schalter gibt es schon als „Aus diesem Foto“
(Spec 0040, REQ-005), aber nur, wenn das eigene Foto gerade geladen ist, und im Fenster „Weiteres Foto“ fehlt er. Er
heißt künftig „Aktuelles Foto als Vorlage“ und steht in jedem Reiter „KI“ von „Foto ändern“ (Rezept, Sammlung,
Restaurant, Aktivität) und „Weiteres Foto“, sobald der Eintrag ein eigenes Foto hat. Quelle: Enrico, 29.11. abends.
Offline: nur online (KI).

- AC-018: Angenommen ein Rezept mit eigenem Foto · Wenn Enrico „Foto ändern“ → „KI“ öffnet · Dann steht dort
  „Aktuelles Foto als Vorlage“, ausgeschaltet
- AC-019: Angenommen ein Rezept mit Titelbild · Wenn Enrico „Weiteres Foto“ → „KI“ öffnet und den Schalter einschaltet
  · Dann geht das Titelbild als Vorlage an die Bildgenerierung
- AC-020: Angenommen ein Eintrag ohne eigenes Foto · Wenn Enrico den Reiter „KI“ öffnet · Dann gibt es den Schalter nicht
- AC-021: Angenommen ein eigenes Foto, von dem nur das Vorschaubild auf dem Gerät liegt oder das noch lädt · Wenn
  Enrico mit Vorlage erzeugt · Dann geht das Foto selbst (bis 1024 px) an die Bildgenerierung, nicht das Vorschaubild

**REQ-015 — „Heute“ in der Übersicht.** Der Knopf „Heute“ springt immer auf den heutigen Tag; heute tut er nichts,
wenn der gezeigte Tag in derselben Woche liegt. Quelle: Enrico, 30.11. Offline: offline vollständig.

- AC-022: Angenommen heute ist Montag und die Übersicht zeigt Donnerstag derselben Woche · Wenn Enrico „Heute“ tippt
  · Dann zeigt die Übersicht Montag, und die Tagesleiste markiert Montag
- AC-023: Angenommen die Übersicht zeigt einen Tag einer anderen Woche · Wenn Enrico „Heute“ tippt · Dann zeigt sie
  heute (wie bisher)

**REQ-009 — Zurück-Navigation.** Zurück (Wischen oder Knopf) landet nie in einer Bearbeiten-Maske oder einem Dialog und
immer auf der Seite, von der man kam; kein Sprung zur Übersicht. Nach langem Aufenthalt reagiert die Seite nach dem
Zurückwischen sofort (kein Einfrieren am Handy).

- AC-003: Angenommen Liste → Rezept → Bearbeiten → Speichern · Wenn Enrico zurückwischt · Dann ist er in der Liste
- AC-004: Angenommen 10 Minuten im Kochmodus · Wenn Enrico zur Übersicht zurückwischt · Dann reagiert sie in < 300 ms

## Entscheidungen

0. Erst REQ-000 (Fehler), dann Vorschaubilder; kein Pro-Plan nötig, wenn der Verbrauch danach unter 1 GB/Woche
   liegt. Sonst Pro-Plan (25 $/Monat) als Rückfall – Enricos Entscheidung.
1. Eigene Vorschaubilder statt Supabase-Bildtransformationen (günstiger, offline nutzbar).
2. Browser-/CDN-Cache bleibt aus (Abmelden muss alles löschen); Cachen nur im eigenen Gerätespeicher.
3. Egress nach dem Umbau eine Woche beobachten (Supabase-Dashboard) und in der Spec festhalten.
4. Vorschaubild liegt neben dem Foto als `<uuid>.thumb.jpg` (gleicher Ordner, gleiche Policies; Migration erweitert
   die Namensprüfung und den nächtlichen Aufräumlauf: ein Vorschaubild gehört zu seinem Foto). Bestand: die App
   erzeugt fehlende Vorschaubilder selbst (Enrico, 29.11., Option A) statt eines Skripts mit Server-Key; das deckt
   auch Fotos alter App-Versionen ab. Gleichzeitige Uploads desselben Vorschaubilds: der zweite scheitert still.
5. Vorschaubild 480 px bei Qualität 0,72 statt ~400 px: am iPhone ist eine Kachel ~540 Pixel breit, 400 px würden
   hochskaliert und weich. Safari kodiert dichter Essensfotos zu ~60 KB (Chrome ~40 KB) – gut 6× weniger als das Foto (~340 KB) und
   dank Gerätespeicher nur einmal je Gerät. AC-001 daher < 40 MB statt < 25 MB (Copilot, 29.11.; Enrico kann es
   kippen).
6. Die 50 MB waren unsere eigene Grenze (`MEDIA_BUDGET_BYTES`), keine des Browsers; Safari und Chrome erlauben einer
   installierten Web-App einen großen Teil des freien Speichers (`navigator.storage.estimate()`).
7. Weitere Fotos als Liste `recipes.photos` an der Rezeptzeile statt eigener Tabelle (Enrico, 29.11., Option A): gleiches
   Muster wie `videos` (RPCs ändern die Liste in einer Anweisung, kein Eintrag in `apply_changes`); höchstens 10 wie
   bei den Videos.
8. REQ-011: eigenes Feld „Notiz“ neben dem Zusatz (Enrico, 30.11., Option B): `meal_plan_entries.notes`, höchstens
   1000 Zeichen, mehrzeilig; der Zusatz (120 Zeichen, hinter dem Namen) bleibt. Die Notiz steht im Eintragsfenster und
   beim Planen; Termine einer Serie (virtuell) haben keine eigene Notiz.
9. REQ-007 Serien für Rezepte und Restaurants: virtuell wie die Aktivitäts-Serien (Enrico, 29.11., Option A) – Termine
   erscheinen in Kalender und Übersicht; Einkaufsliste, Vorratscheck und Historie sehen sie erst, wenn ein Termin mit
   „Übernehmen“ ein normaler Eintrag wird. Datenmodell: `activity_series` um `recipe_id`/`restaurant_id` erweitern (genau
   eines gesetzt, Option A).

10. REQ-014 nutzt den vorhandenen Weg (Eingabe `image` der Function `ai-image`); die Vorlage ist der Speicherpfad des
    eigenen Fotos (lädt das Foto selbst), nicht mehr das gezeigte Bild. Beispielfotos gibt es nur in Entwicklung und
    Vorschau, sie sind keine Vorlage.
11. REQ-012–014 und AC-012 kommen aus Enricos Test am 29.11. abends; REQ-013 darf entfallen, wenn das Web es nicht
    ohne sichtbares Scrollen kann (dann ein Hinweis hier).

## Risiken

| Risiko                                                                                                                             | Gegenmaßnahme                                                                                                                       | Test                                         |
| ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Vorschaubild eines fremden Haushalts                                                                                               | gleiche Pfade/Policies wie das Foto                                                                                                 | pgTAP Storage                                |
| Gerät voll                                                                                                                         | Budget, älteste zuerst, Fehler ruhig behandeln                                                                                      | Unit                                         |
| Abmelden lässt Fotos zurück                                                                                                        | Löschen wie heute, inkl. Vorschaubilder                                                                                             | api-Test                                     |
| Vorschaubild bleibt nach Löschen                                                                                                   | mit dem Foto löschen; Aufräumlauf als Netz                                                                                          | api, pgTAP                                   |
| Nachträgliches Vorschaubild scheitert                                                                                              | still; das große Foto wird verkleinert gezeigt                                                                                      | api-Test                                     |
| Aufräumlauf lehnt `.thumb.jpg` ab (Security-Check: hoch)                                                                           | Edge Function `media-sweep` nimmt Vorschaubilder an; Abgleich mit der Policy                                                        | edge-Test, `scripts/ci/media-names.test.mjs` |
| Altes Gerät holt entferntes Foto als Vorschaubild zurück (niedrig)                                                                 | nachrüsten nur nach dem ersten Abgleich der Sitzung und wenn eine Zeile das Foto noch nennt                                         | api-Test                                     |
| Gerät mit altem Stand löscht beim „Foto ändern“ ein Titelbild, das inzwischen ein weiteres Foto ist (Security-Check Fotos: mittel) | vor dem Löschen Serverstand holen; nur löschen, wenn kein Rezept die Datei nennt, sonst bleibt sie für den Aufräumlauf              | api-Test                                     |
| Notiz eines fremden Haushalts schreiben oder abgemeldet schreiben (REQ-011, Migration)                                             | `apply_changes` prüft die Mitgliedschaft, Spaltengrants nur für `authenticated`                                                     | pgTAP `meal_plan_entry_notes`                |
| Unsichtbare oder richtungsändernde Zeichen in der Notiz (Tooltip, Bildschirmleser)                                                 | Check `meal_plan_entries_notes_valid`, gleiche Prüfung in der App                                                                   | pgTAP, core `entry-edit`                     |
| Notiz enthält Persönliches (Security-Check Notiz: Hinweis)                                                                         | geht nicht an die KI (feste Spaltenlisten in `context.ts`/Agent-Werkzeugen); käme sie dorthin, braucht das eine eigene Entscheidung | –                                            |
| Serie zeigt auf Rezept/Restaurant eines fremden Haushalts (REQ-007, Migration)                                                     | zusammengesetzter Fremdschlüssel (household_id, recipe_id)                                                                          | pgTAP `plan_series_recipes_restaurants`      |
| Löschen eines Rezepts lässt Serien zurück oder „Rückgängig“ verliert sie                                                           | `on delete cascade`, Serien und Ausnahmen im Snapshot, `restore_*` legt sie wieder an                                               | pgTAP                                        |

## Umsetzung

- [x] 0. Ursache 28.11. finden, jedes Foto nur einmal laden (AC-000) – vor dem 29.12.2026
- [x] 1. Vorschaubilder + Nachrüsten des Bestands durch die App (AC-001, Entscheidung 4)
- [x] 2. Budget 1 GB, gedrosseltes Nachladen (AC-002) – Nachbesserung (Enrico, Produktion 29.11.): ein Foto, das weggescrollt
      wurde, während sein Download wartete, und gleich wieder erschien, blieb beim Platzhalter; der wartende Download
      fragt jetzt, ob irgendein Bildschirm das Foto zeigt (Test „scrolled away while queued“, zuerst rot). Die
      400-Antworten in der Konsole sind fehlende Vorschaubilder, die das erste Gerät einmal nachrüstet (Entscheidung 4)
- [x] 3. Videos erst beim Abspielen – war schon so (Spec 0046, AC-009/010: Galerie zeigt das Poster, das Video lädt
      erst beim Tippen); Poster in Listen kommen jetzt als Vorschaubild
- [x] 4. Mehrere Fotos, Input-Foto als Titel, Foto an Entwurf – `recipes.photos` (jsonb, ≤ 10, wie die Videos nur
      über `add_recipe_photo`, `remove_recipe_photo`, `set_recipe_cover`; Entscheidung 7); Galerie: Titelbild, weitere
      Fotos, Videos; Kachel mit „Als Titelbild“ und „Entfernen“; „Weiteres Foto“ neben „Foto ändern“. REQ-005: ohne
      erzeugtes oder gefundenes Foto stehen die Input-Fotos als „Deine Fotos als Titelbild“ zur Wahl. REQ-006: im
      ungespeicherten Entwurf merkt sich „Foto ändern“ das Foto, „Speichern“ lädt es hoch. Nachweis: pgTAP
      `recipe_photos.test.sql` (27, zuerst rot), core `recipe-photos.test.ts` (zuerst rot), api
      `recipe-photos.backend.test.ts` (9), e2e `rundgang-fotos-0071` (lokal grün); iPhone-Simulator hell/dunkel
- [x] 5. Serien für Rezepte und Restaurants (AC-024 – AC-026) – Migration `plan_series_recipes_restaurants`
      (`activity_series.recipe_id`/`restaurant_id`, genau ein Ziel, Löschen/Rückgängig nehmen die Serien mit),
      „Rhythmus“ beim Planen von Rezepten und Restaurants, „Übernehmen“ im Termin-Fenster (`adoptOccurrence`, ein
      Aufruf), Agent-Werkzeug „Kalender“ nennt Rezept-/Restaurant-Termine. Nachweis: pgTAP
      `plan_series_recipes_restaurants.test.sql` (18, zuerst rot), core `activity-series` (zuerst rot), api
      `commands-activity-series` 0071 (zuerst rot), e2e `rundgang-serie-0071`
- [x] 6. Übersicht – „Kalender ›“ statt „Alle n ›“; die Wischfläche der Übersicht umfasst jetzt die ganze Seite
      (`Screen swipe`), auch den leeren Bereich unter dem letzten Abschnitt. Nachweis: Test `overview.test.ts`
      (AC-011/REQ-008) und `shell.test.tsx` (REQ-008, zuerst rot); iPhone-Simulator: ganz unten gewischt → nächster
      Tag, Wischen in der Kartenreihe scrollt die Reihe und lässt den Tag stehen
- [x] 7. Zurück-Navigation und Freeze (AC-003, AC-004) – geparkt am 30.11. (nicht nachstellbar), am 03.12. mit schnellen
      Tipps in der App vom Home-Bildschirm (Simulator) zwei Ursachen gefunden und behoben: Ein zweiter Tipp, bevor ein
      Fenster zu ist, ging zweimal zurück und verließ die Seite (`url-state.ts`, mit Spec 0075). Ein zweiter Tipp auf
      „Speichern“ traf ✎, das an dieselbe Stelle rückt, und öffnete die Bearbeitung wieder; ✎ nimmt jetzt eine halbe
      Sekunde nach dem Schließen nichts an (e2e `rundgang-speichern-doppelt-0071`, zuerst rot). AC-004: 10,5 Minuten im
      Kochmodus, „Fertig“, „‹ Erleben“, scrollen: im Video ohne Aussetzer, kein Freeze. Ob das Enricos Fälle waren, ist
      nicht bewiesen; nicht geprüft ist das Zurückwischen vom Rand (der Simulator löst die Geste nicht aus)
- [x] 8. Übersicht: Nachbartag beim Wischen (AC-005, AC-006) – die Übersicht nutzt das Tab-Wischen mit Vorschau (`tabSwipe`
      über gestern/heute/morgen, `PagePreview` mit dem Nachbartag); die Wischfläche aus Aufgabe 6 (`Screen swipe`) ist
      damit überflüssig und entfernt. Nachweis: core `overview.test.ts` REQ-010 (zuerst rot); iPhone-Simulator: im
      langsamen Wischen steht „Geplant am Montag“ schon neben dem Sonntag, Loslassen zeigt Montag, zurück und ganz unten
      ebenso; Wischen auf der Kartenreihe scrollt nur die Reihe. Nachbesserung (Enrico, 29.11.): nach dem Einrasten federte
      der Inhalt nach ~1 s von links zurück, weil der gezeigte Tag immer der mittlere von drei ist (Index unverändert);
      `TabSwipe.key` erkennt den neuen Tag (Test `tab-swipe-area.test.tsx` REQ-010, zuerst rot; Simulator-Video ohne
      Bewegung nach dem Einrasten)
- [x] 9. Notiz am Kalendereintrag: Symbol und Tooltip (AC-007 – AC-009) – Migration `meal_plan_entry_notes`
      (Spalte, Spaltengrants, `apply_changes`-Allowlist), Feld „Notiz“ im Eintragsfenster und beim Planen, Kalenderzeile
      mit Notiz-Symbol und Tooltip (auch ohne abgeschnittenen Titel). Nachweis: pgTAP `meal_plan_entry_notes.test.sql`
      (11, zuerst rot), core `entry-edit`/`entry-changes`/`add-entry` (zuerst rot), api `commands-plan` 0071 AC-007
      (zuerst rot), ui `tooltip.test.tsx` AC-008/AC-009 (zuerst rot), e2e `rundgang-notiz-0071` Handy und Desktop
- [x] 10. Übersicht: Tagesleiste bleibt beim Wischen stehen (AC-012) – am Handy stehen „Heute“, Zeitraum und Tagesleiste
      in der Werkzeugleiste des Screens (gleiten beim Herunterscrollen weg, kommen beim Hochscrollen wieder); nur der Tag
      darunter wischt. Nachweis: iPhone-Simulator hell/dunkel, Bild mitten im Wischen: Leiste steht, Inhalt mit Dienstag
      daneben; e2e `rundgang-uebersicht`, `rundgang-bedienung`, `rundgang-shell`, `rundgang-ui-0031` grün
- [x] 11. Platzhalter fürs Foto auf der Rezeptseite (AC-013 – AC-015) – solange das eigene Foto lädt oder offline fehlt,
      bleibt sein Rahmen (am Handy fiel er bisher weg); beim Laden atmet die Fläche (`Photo loadingLabel`). Nachweis: ui
      `display.test.tsx` (AC-013, zuerst rot), e2e `rundgang-fotos-0071` REQ-012 (zuerst rot: Rahmen fehlte; jetzt
      Titel an derselben Stelle vor und nach dem Laden)
- [x] 12. Scrollstelle beim Reiterwechsel (AC-016, AC-017) – die Liste merkt sich, wie viele Zeilen sie gezeichnet hatte,
      und zeichnet beim Zurückkommen gleich so viele: ein Sprung statt sichtbarem Herunterlaufen. Nachweis: ui
      `infinite-list.test.tsx` (AC-016, zuerst rot); Simulator-Video mit 330 Rezepten: Rezepte → Restaurants → Rezepte
      steht im nächsten Bild bei „Scroll-Test 156“, die Vorschau beim Zurückwischen ebenso
- [x] 13. Schalter „Aktuelles Foto als Vorlage“ überall (AC-018 – AC-021) – Vorlage ist der Speicherpfad des eigenen
      Fotos (`loadPhoto`, das Foto selbst), auch in „Weiteres Foto“. Nachweis: e2e `rundgang-fotos-0071` REQ-014 (zuerst
      rot), `rundgang-aktivitaeten` „Aus diesem Foto“ (Spec 0040 AC-015) grün
- [x] 14. „Heute“ in derselben Woche (AC-022, AC-023) – aktiv an jedem Tag außer heute (ersetzt Spec 0020, Entscheidung
      1). Nachweis: core `overview.test.ts` 0071 AC-022 (zuerst rot); e2e `rundgang-uebersicht`, `rundgang-haushalt`
      angepasst und grün; Simulator: Dienstag → „Heute“ → Montag
- [ ] Nachweis: check/build grün, pgTAP; Egress vorher/nachher

## Nachweis (Aufgaben 0–3, 29.11.2026)

- **Mitschnitt lokal** (`tmp/0071/capture.mjs`, Chromium, Desktop, Rezeptliste mit Playwright durchgescrollt):

  | Schritt                         | vorher (600 Fotos, 50 MB) | nachher (900 Fotos, ohne Vorschaubilder)           | zweites Gerät             |
  | ------------------------------- | ------------------------- | -------------------------------------------------- | ------------------------- |
  | ganz nach unten                 | 591 Downloads, 253 MB     | 758 Fotos + 758 Vorschaubilder hochgeladen, 325 MB | 894 Vorschaubilder, 48 MB |
  | zurück nach oben                | 478, 205 MB               | 136, 58 MB (beim schnellen Scrollen übersprungene) | 0                         |
  | erneut nach unten               | 478, 205 MB               | 0                                                  | –                         |
  | App neu geladen, durchgescrollt | 253 MB                    | 0                                                  | –                         |

  Das erste Gerät rüstet den Bestand einmal nach (einmalig ~Bestandsgröße), danach lädt kein Gerät mehr ein Foto
  doppelt; jedes weitere Gerät lädt nur Vorschaubilder.

- **iPhone-Simulator** (Safari, hell/dunkel): Kacheln aus Vorschaubildern scharf, Detailseite mit großem Foto; Safari
  hat 15 fehlende Vorschaubilder selbst erzeugt und hochgeladen (Ø 59 KB). Desktop (Playwright): Liste und Detailseite
  wie vorher.
- **Tests:** `photos-remote.backend.test.ts` (AC-000, REQ-001, Entscheidung 4, REQ-002, Risiken; zuerst rot: 12 Fehler,
  AC-000 mit 320 statt 160 Downloads), pgTAP `media_thumbs.test.sql` (16; zuerst rot: 4), `pnpm test`, `pnpm lint`,
  `pnpm typecheck`, `pnpm exec supabase test db` (2840) grün.
- **Security-Check** (Diff dieser PR): 1 hoch (Aufräumlauf, behoben), 1 niedrig (Nachrüsten mit altem Cache, behoben),
  3 Hinweise: Sitzungsprüfung vor dem Upload (behoben); Mitglieder können per API ein beliebiges JPEG als Vorschaubild
  ablegen (gleiche Vertrauensstufe wie Fotos, angenommen); bis 1 GB Fotos auf dem Gerät bis zum Abmelden (Entscheidung
  6, angenommen).
- **Offen:** eine Woche Egress im Supabase-Dashboard beobachten (Entscheidung 3). Nebenbefund: die Nachtsicherung
  lädt jede Nacht alle Fotos (heute 232 MB, mit Vorschaubildern ~280 MB → ~8 GB **ungecachter** Egress im Monat;
  Schwelle 100 MB in `docs/architecture/betrieb.md` überschritten) – inkrementelle Sicherung als eigene Spec. Ein Video, das zweimal abgespielt
  wird, lädt zweimal (bewusst nicht auf dem Gerät gespeichert, Spec 0046).
