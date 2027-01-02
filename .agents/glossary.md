# Glossar

Fachbegriffe dieses Projekts. Jede Spec und jeder Bezeichner im Code richtet sich danach. Neue
Begriffe kommen mit dem `glossary`-Skill hinzu.

> Die Code-Bezeichner sind **vorläufig**, bis die Spec, die den Begriff zuerst umsetzt, sie
> bestätigt. Danach gilt der Eintrag hier. Einträge mit „(vorläufig)“ stammen aus den Specs 0005
> bis 0013 (UI-Konzept v2) und sind noch nicht gebaut.

### Haushalt

Die Gruppe von Personen, die Rezepte, Pläne und Listen teilt. Mandant des Systems: Alle Fachdaten
gehören genau einem Haushalt.

- **Im Code:** `Household`, `households`, `household_id`
- **Nicht verwenden:** Familie, Team, Workspace, Tenant (außer in technischen Docs)

### Mitglied

Eine angemeldete Person, die zu einem Haushalt gehört. Eine Person kann Mitglied mehrerer
Haushalte sein.

- **Im Code:** `HouseholdMember`, `household_members`
- **Nicht verwenden:** Nutzer (für die Rolle im Haushalt), Bewohner

### Artikel

Alles, was man kaufen kann, Lebensmittel genauso wie Haushaltswaren. Im Kern ein Name, eindeutig
je Haushalt, mit Synonymen, optional Bereich, Vorrat, Ernährungseigenschaft und
Standard-Einkaufsregel. Auf der Liste entsteht er bei der ersten Eingabe eines neuen Namens; im
Rezept wählt man ihn per „Suchen oder anlegen“ und legt einen neuen bewusst an (Spec 0007). Jede
Rezeptzutat verweist auf einen Artikel. Gelöscht wird nur ein unbenutzter Artikel, sonst führt man
ihn mit einem anderen zusammen.

- **Im Code:** `Article`, `articles`; Löschen nur über `delete_article`, Zusammenführen über
  `merge_articles`
- **Nicht verwenden:** Produkt, Item, Ware, Zutat (für den Katalogeintrag)
- **Abgrenzung:** Eine _Zutat_ ist ein Artikel im Kontext eines Rezepts (→ Rezeptzutat). Ein
  _Packstück_ ist kein Artikel (Spec 0012).
- **Siehe auch:** [Artikel-Katalog](#artikel-katalog), [Neu aus Rezepten](#neu-aus-rezepten)

### Artikel-Katalog

Alles, was „Suchen oder anlegen“ bei einer Zutat durchsucht: die Artikel des Haushalts und der
Starter-Katalog. Wählt man einen Eintrag des Starter-Katalogs, entsteht dabei der Haushalts-Artikel
mit dessen Angaben (Spec 0007). Gepflegt wird er auf der Seite „Artikel“ unter „Verwalten“.

- **Im Code:** kein eigener Typ; die Suche ist `searchArticleCatalog` (`packages/core`) über
  `articles` und `starterCatalogEntries`
- **Nicht verwenden:** Produktkatalog, Stammdaten (meint mehr, siehe dort)
- **Abgrenzung:** Der _Starter-Katalog_ ist nur der mitgelieferte Teil.

### Neu aus Rezepten

Markierung an einem Artikel, der für eine Zutat ohne Wahl eines Menschen neu entstanden ist, weil
kein Artikel des Haushalts und kein Eintrag des Starter-Katalogs zum Namen passte: bei Vorschlägen
des Assistenten, in den Beispieldaten und für Zutaten eines KI-Entwurfs, denen die KI Bereich und
Ernährung vorschlägt (Spec 0007, E1; Spec 0055, REQ-009; es gibt keine Migration). Starter-Rezepte
gibt es nicht mehr (Spec 0023, REQ-011). Die Seite „Artikel“ zeigt diese zum Prüfen und
Zusammenführen. Die Markierung fällt weg, sobald jemand den Artikel speichert, bestätigt („Passt
so“), zusammenführt oder löscht (Spec 0007, Offene Frage 1).

- **Im Code:** `Article.needsReview` (`articles.needs_review`); die Zuordnungsregel ist
  `resolveIngredientArticle` in `packages/core`
- **Abgrenzung:** Ein Artikel, den man im Rezept bewusst neu anlegt, ist nicht „Neu aus Rezepten“.

### Stammdaten

Sammelwort in Dokumenten für die Artikel, Märkte und Bereiche eines Haushalts (Spec 0007). In der
App stehen die Seiten unter „Verwalten“ → „Einkaufen“; das Wort selbst erscheint dort nicht.

- **Im Code:** kein Bezeichner
- **Abgrenzung:** Nicht der _Starter-Katalog_; für ihn ist „Stammdaten“ verboten.

### Rezept

Eine Anleitung zum Kochen mit Titel, Portionen, Zutaten und Schritten. Jedes Rezept hat eine
**Art**: „Rezept“ oder „Sammlung“ (Spec 0009); bestehende Rezepte sind von der Art „Rezept“, und
die Art ändert sich nach dem Anlegen nicht.

„Zuletzt gekocht“ und wie oft gekocht rechnet das Gerät aus dem Kalender: Jeder Eintrag mit Tag
bis einschließlich heute ohne „nicht gekocht“ zählt für sein Rezept, bei einer Sammlung auch für
jedes Rezept, das sie enthält; die gespeicherten Werte sind die Vorgeschichte (Spec 0009, E10).

- **Im Code:** `Recipe`, `recipes`; Art `RecipeKind` (`Recipe.kind: 'recipe' | 'collection'`,
  `recipes.kind`); gekocht `lastCookedOn`, `cookedCount`, aus dem Kalender `cookingHistory`,
  `withCookingHistory`
- **Siehe auch:** [Sammlung](#sammlung), [Küche](#küche), [Schlagwort](#schlagwort)

### Rezept-PDF

Ein Rezept als PDF-Datei zum Weitergeben an Menschen ohne die App (Spec 0164): im ⋯ des Rezepts
„Als PDF herunterladen“ und „Als PDF teilen“. Es zeigt, was die Seite gerade zeigt (Portionen,
Variante), mit Hauptfoto und ohne Link in die App; es entsteht auf dem Gerät, auch offline.

- **Im Code:** `recipePdfContent`, `RecipePdfContent`, `recipePdfFileName`, `pdfSafeText`
  (`packages/core`); Zeichnen `renderRecipePdf` (`apps/app/src/features/recipes/recipe-pdf.ts`)
- **Nicht verwenden:** Export, Ausdruck, Rezeptkarte

### Rezeptvideo

Ein Video aus einem TikTok-Link eines Rezepts, im Speicher des Haushalts gesichert (Spec 0043).
Ein Rezept hat bis zu zehn, eines je Link, in der Reihenfolge des Speicherns (Spec 0046). Es
steht in der **Galerie** am Foto des Rezepts mit seinem **Vorschaubild** (TikToks Titelbild, wie
ein Foto gespeichert) und spielt nur im Vollbild.

- **Im Code:** `RecipeVideo`, `Recipe.videos`, `recipes.videos`; Vorschaubild `poster`; Galerie
  `MediaGallery`, `galleryItems`
- **Nicht verwenden:** Clip, Film (für das gespeicherte Video), Thumbnail, Karussell

### Titelbild

Das eigene Foto eines Rezepts, das Listen, Kacheln und der Kopf der Rezeptseite zeigen. Daneben hat ein
Rezept bis zu zehn **weitere Fotos**, die in der **Galerie** nach dem Titelbild und vor den Videos stehen;
„Als Titelbild“ tauscht ein weiteres Foto mit dem Titelbild (Spec 0071, REQ-004).

- **Im Code:** `Recipe.photoPath`, `recipes.photo_path`; weitere Fotos `Recipe.photos`, `recipes.photos`,
  `addRecipePhoto`, `makeRecipeCover`, `removeRecipeExtraPhoto`
- **Nicht verwenden:** Cover, Hauptbild

### Unfertiges Rezept

Ein Rezept (Art „Rezept“) ohne Zutaten und ohne Schritte, meist schnell nur mit dem Namen
angelegt; Foto, Links oder Beschreibung machen es nicht fertig, eine Sammlung ist nie unfertig.
**Ausarbeiten** heißt: die Seite im Bearbeitungsmodus öffnen, „Mit KI ausfüllen“ sucht den Titel
im Web, man übernimmt, prüft und speichert; „Weiter zum nächsten“ führt zum nächsten unfertigen
Rezept (Spec 0061). Berechnet, nicht gespeichert.

- **Im Code:** `isUnfinishedRecipe`, `nextUnfinished`, Filterwert `RecipeListFilter.unfinished`,
  Adresse `unfertig=1`; Ausarbeiten `useWorkOut`, `EditIntent` `{ kind: 'ai' }`
- **Nicht verwenden:** Entwurf (das ist der Vorschlag der KI), unbearbeitet, leeres Rezept

### Küche

Die Länderküche oder Stilrichtung eines Rezepts oder Restaurants, z. B. „Italienisch“. Höchstens
eine je Rezept, Freitext, gewählt per „Suchen oder anlegen“ über die Werte des Haushalts. Der
Filter fasst Schreibweisen zusammen, die sich nur in Groß/Klein oder Leerzeichen am Rand
unterscheiden (Spec 0008). Gezeigt wird die häufigste Schreibweise, bei Gleichstand die erste
nach A–Z.

- **Im Code:** `cuisine` (an `Recipe` und `Restaurant`); Schlüssel zum Zusammenfassen
  `cuisineKey` (nur `trim` und Kleinschreibung, nicht `normalizeText`), Filterwerte mit Anzahl
  `cuisineFacets`
- **Nicht verwenden:** Kategorie, Stil
- **Abgrenzung:** Die _Gerichtart_ (Hauptgericht, Beilage …) ist ein eigenes Feld. Sammlungen
  haben keine Küche.

### Schlagwort

Ein frei vergebenes Stichwort an einem Rezept oder Restaurant, z. B. „Ofen“ oder „Familie“;
beliebig viele. Vorgeschlagen werden die Werte aus dem Haushalt (Spec 0008).

- **Im Code:** `tags`
- **Nicht verwenden:** Tag (in der Oberfläche), Label, Kategorie
- **Abgrenzung:** _Küche_ und _Gerichtart_ sind eigene Felder.

### Rezeptzutat

Ein Artikel in einem Rezept, mit Rezeptangabe, Einkaufsregel, optionalem Zusatz für die Liste und
optionalem Hinweis fürs Kochen. Verweist immer auf einen Artikel des eigenen Haushalts (Spec 0007);
angezeigt wird der Artikelname. In der Oberfläche heißt sie einfach „Zutat“.

- **Im Code:** `RecipeIngredient`, gespeichert als Liste in `recipes.ingredients` (Spec 0003,
  Entscheidung 8); `articleId` ist Pflicht, einen eigenen Namen hat die Zutat nicht (Spec 0007,
  E2). Der Trigger `recipes_check_ingredients` lehnt Zutaten ohne Artikel des eigenen Haushalts ab
- **Nicht verwenden:** Ingredient (allein), Zutatenzeile
- **Siehe auch:** [Hinweis](#hinweis), [Zusatz](#zusatz), [Untergruppe](#untergruppe)

### Untergruppe

Eine Gruppe von Zutaten innerhalb einer anderen, z. B. „Waffeln“ in „Desserts“. Der ganze Name ist ein
Pfad: „/“ trennt höchstens drei Ebenen („Desserts/Joghurt/Frozen“), zusammen höchstens 60 Zeichen
(Spec 0077). Eine Gruppe gibt es nur, solange eine Zutat darin steht. Packstücke einer Reisetasche
und einer Packliste haben Gruppen nach denselben Regeln (Spec 0163).

- **Im Code:** `RecipeIngredient.group` hält den Pfad; `groupPath`, `groupIngredients` und
  `IngredientGroup.subgroups` in `packages/core/src/ingredient-groups.ts`; Anzeige `FoldGroup`
- **Nicht verwenden:** Kategorie, Abschnitt, Teilrezept
- **Abgrenzung:** Eine [Variante](#variante) ist eine andere Fassung des Gerichts, eine
  [Sammlung](#sammlung) verweist auf eigene Rezepte; Schritte haben keine Gruppen.

### Hinweis

Freitext an einer Rezeptzutat nur fürs Kochen, z. B. „fein gehackt“ oder „zimmerwarm“. Steht im
Rezept hinter der Zutat („2 Zwiebeln · fein gehackt“) und geht nie auf die Einkaufsliste (Spec
0007).

- **Im Code:** `RecipeIngredient.prepNote` (höchstens 200 Zeichen)
- **Nicht verwenden:** Notiz (die gehört zu Rezept, Restaurant oder Reise), Kommentar,
  Anmerkung
- **Abgrenzung:** Der _Zusatz_ geht auf die Liste („Frischkäse (Philadelphia)“), der Hinweis nicht.

### Rezeptangabe

Die Menge, die zum Kochen gebraucht wird, z. B. „200 ml“ oder „1 Prise“. Freitext. Ist sie als
Zahl + Einheit erkennbar, wird sie beim Umrechnen der Portionen mitskaliert.

- **Im Code:** `recipeAmount`
- **Abgrenzung:** Nicht die Menge auf der Einkaufsliste (→ Einkaufsregel).

### Einkaufsregel

Legt fest, wie eine Rezeptzutat auf die Einkaufsliste kommt: **Anzahl** (Standard 1×),
**Rezeptmenge** oder **nicht übernehmen**.

Bei „Rezeptmenge“ wird die Menge auf die geplanten Portionen umgerechnet und für Liste und
Vorratscheck auf eine kaufbare Menge **aufgerundet** (Spec 0009, REQ-005): zählbare Einheiten
(Glas, Dose, Becher, Packung, Stück, Bund, Sack, Kasten, …) und Mengen ohne Einheit auf ganze
Stück, g und ml auf ganze Zahlen, kg und l auf eine Nachkommastelle („0,75 Glas“ → „1 Glas“,
„56,25 g“ → „57 g“). EL und TL behalten zwei Nachkommastellen, Prise, Msp. und Handvoll bleiben,
wie sie sind. Das Rezept selbst zeigt die genaue umgerechnete Menge.

- **Im Code:** `ShoppingRule` mit `count` · `recipeAmount` · `skip`; Aufrunden `buyableQty`
- **Siehe auch:** [Standard-Einkaufsregel](#standard-einkaufsregel)

### Standard-Einkaufsregel

Die Einkaufsregel, die ein Artikel für eine neue Rezeptzutat vorschlägt. Sie steht am Artikel, ist
in „Artikel bearbeiten“ änderbar, und jede Wahl in einem Rezept setzt sie neu (Spec 0007, Offene
Frage 2; Vision: „zuletzt gewählte Regel wird vorgeschlagen“).

- **Im Code:** `Article.defaultShoppingRule` (`articles.default_shopping_rule`); nicht gesetzt
  (`null`) gilt: Vorrat → Anzahl, Rezeptangabe mit Einheit → Rezeptmenge, sonst Anzahl
- **Abgrenzung:** Sie gilt nur für neue Zutaten; bestehende Zutaten behalten ihre Einkaufsregel.

### Wochenplan

Die Zuordnung von Rezepten oder Freitext zu Tagen und Mahlzeiten.

- **Im Code:** `MealPlan`, Einträge `MealPlanEntry`, `meal_plan_entries`
- **Nicht verwenden:** Speiseplan, Menüplan
- **Abgrenzung:** Der _Kalender_ ist der Tab, der den Wochenplan in Woche, Monat und Jahr zeigt;
  „Wochenplan“ bleibt das Wort für das, was in einer Woche geplant ist (Spec 0010).

### Vorgemerkt

Ein Eintrag im Wochenplan ohne Tag: geplant, aber noch nicht wann. Er steht im Kalender unter
„Vorgemerkt“ und bekommt seinen Tag durch Ziehen, „Anderes Datum …“, einen Vorschlag oder einen Tipp
unter „Vorgemerkt“ in „Hinzufügen“ (Spec 0016, 0063, 0076); er wird dabei verschoben, nie kopiert.

- **Im Code:** `MealPlanEntry.date === null`, Ziel `{ kind: 'parked' }`, `parkedEntries`,
  `plannedLaterEntryId`
- **Nicht verwenden:** Merkliste, Später, Entwurf

### Erleben

Der zweite Tab, bis 30.11.2026 „Essen“: Rezepte, Restaurants und Aktivitäten (vorher unter
„Verwalten“) an einem Ort, mit gemeinsamer Auswahl (Spec 0070). Die Reiter stehen in der Adresse
(`/erleben?ansicht=restaurants|aktivitaeten|auswahl`); alte Adressen (`/rezepte`, `/aktivitaeten`)
leiten um.

- **Im Code:** Adresse `/erleben`, Route `(essen)/erleben`, Seiten-Schlüssel `rezepte`, Abschnitt
  `essen`, Test-ID `tab-rezepte` und der Ordner `features/recipes` bleiben
- **Nicht verwenden:** Essen (für den Tab), Entdecken, Freizeit
- **Siehe auch:** [Rezept](#rezept), [Restaurant](#restaurant), [Aktivitätsart](#aktivitätsart)

### Kalender

Der Tab, der bis Spec 0010 „Plan“ hieß. Zeigt Planeinträge, Reisen und Aufgaben in den
Ansichten Woche, Monat und Jahr (D16).

- **Im Code:** Adresse `/kalender`, alte Adressen unter `/plan` leiten dorthin (Spec 0010); kein
  eigener Datentyp, die Einträge bleiben `MealPlanEntry`
- **Nicht verwenden:** Plan (für den Tab, ab Spec 0010), Planer
- **Siehe auch:** [Haushalt-Zeile](#haushalt-zeile), [Reise-Streifen](#reise-streifen)

### Übersicht

Der erste Tab und die Startseite der App, bis 21.11.2026 „Heute“. Zeigt einen Tag mit allem, was
geplant und zu tun ist; ohne Auswahl ist es der heutige Tag. Die [Tagesleiste](#tagesleiste) oben
wählt den Tag, darunter stehen die [Vorbereitungszeilen](#vorbereitungszeile) und „Geplant“ (Spec
0011, Spec 0020). Umbenannt, weil die Seite nicht mehr nur heute zeigt (Spec 0005, AC-061).

- **Im Code:** Adresse `/`, Route `index`, Test-IDs `tab-index` und `today-*` und der Ordner
  `features/today` bleiben (kein Umbenennen im Code nötig)
- **Nicht verwenden:** Heute (für den Tab oder die Seite), Start, Dashboard, Home
- **Abgrenzung:** „Heute“ bleibt das Wort für den heutigen Tag: der Knopf „Heute“ führt in der
  Übersicht und im Kalender zum heutigen Tag zurück; „Heute geplant“ ist ein Abschnitt. Das
  _Layout „Übersicht“_ (Spec 0005) ist das Desktop-Layout dieser Seite, kein zweiter Begriff.
- **Siehe auch:** [Kalender](#kalender), [Mitteilung](#mitteilung)

### Tagesleiste

Die Leiste oben auf der „Übersicht“ mit sieben Tagen ab gestern (gestern bis heute + 5); ‹ › verschieben
sie und den gewählten Tag um sieben Tage (Spec 0020, REQ-001).

- **Im Code:** `DayStrip`; Test-IDs bleiben vorerst
- **Nicht verwenden:** Wochenleiste (alter Name, Mo–So), Tagesliste (so heißt die Liste am Handy im
  Monat, Spec 0021)
- **Abgrenzung:** Sie zeigt nicht die Kalenderwoche; der _Abschnitt_ ist ihr Zeitraum.

### Abschnitt (Tagesleiste)

Der Zeitraum, den die [Tagesleiste](#tagesleiste) gerade zeigt: sieben aufeinanderfolgende Tage, am
Anfang gestern bis heute + 5 („heutiger Abschnitt“). Die Leiste springt um ganze Abschnitte (Spec
0020).

- **Im Code:** kein eigener Typ
- **Nicht verwenden:** Woche (für diesen Zeitraum), Seite
- **Abgrenzung:** Nicht der _Bearbeitungsmodus_ der Rezeptseite und nicht die Gruppen der Seiten „Heute
  geplant“, „Noch offen“ usw.

### Kopfleiste

Die Leiste fester Höhe oben auf jeder Seite am Handy: links Zurück (oder in der Übersicht der
Haushalt), rechts die Knöpfe. Großer Titel und Unterzeile darunter gleiten beim Scrollen unter sie;
dann verschwimmt der kleine Titel in die Kopfleiste (Spec 0086).

- **Im Code:** `ScreenHeader` (Handy: `PhoneHeader`), Test-ID `…-bar`; kleiner Titel `…-compact`
- **Nicht verwenden:** schmale Leiste, Navigationsleiste
- **Abgrenzung:** Nicht die Tab-Leiste unten und nicht die Werkzeugleiste (`toolbar`, Suche, Filter,
  Tagesleiste) darunter.

### Kochbeginn

Die feste Uhrzeit, ab der eine Tageszeit „losgeht“: Vormittag 8, Mittag 11, Abend 17 Uhr, sonst 8 Uhr.
Dient dazu, den spätesten Start einer Vorbereitung auszurechnen, und ist zugleich der
Erinnerungsvorschlag aus Spec 0017. Wird nicht gespeichert und nicht eingestellt (Spec 0020, E8).

- **Im Code:** `slotStartTime` (`packages/core`, aus `reminder.ts`), in SQL gespiegelt als
  `private.slot_start_time`
- **Nicht verwenden:** Essenszeit, Startzeit der Tageszeit
- **Abgrenzung:** Die _Uhrzeit (Eintrag)_ gehört einem einzelnen Eintrag und wird eingegeben.

### Vorbereitungszeile

Eine Zeile unter der [Tagesleiste](#tagesleiste), die an dem Tag steht, an dem man spätestens mit
einer Vorbereitung anfangen muss: Tag des Eintrags + [Kochbeginn](#kochbeginn) − [Vorlauf](#vorlauf).
Beispiel: „Heute bis ca. 23 Uhr: Kichererbsen einweichen · Hummus (morgen Mittag)“. Für den ganzen
Haushalt; ersetzt „Für morgen“ (Spec 0020, REQ-006).

- **Im Code:** `prepLines` (`packages/core`)
- **Nicht verwenden:** Vorbereitung für morgen, Vortagszeile

### Wie war's?

Der Abschnitt der Übersicht, der am heutigen Tag die unbewerteten Rezepte, Sammlungen,
Restaurants und Aktivitäten der letzten drei Tage abfragt, in halben Sternen, mit „Nicht gemacht“
je Zeile (Spec 0011, REQ-003). Gefragt wird nur, wer unter „Wer isst mit?“ stand.

- **Im Code:** `TodayRecap` (App), Auswahl `recapItems` (`packages/core`); Test-IDs `today-recap`,
  `recap-<entryId>-stars`, `recap-<entryId>-not-done`
- **Nicht verwenden:** Rückblick, Feedback (bezeichnet die Rückmeldung an die Entwickler)

### Tageszeit

Ein Platz im Tag des Wochenplans: Vormittag, Mittag oder Abend. Nimmt beliebig viele Einträge
auf, in der Reihenfolge Aktivitäten → Rezepte (auch Sammlungen, Freitext und Reste) → Restaurants
(Spec 0004, Spec 0009).

- **Im Code:** `MealSlot`, `meal_slots` (Name aus der Zeit, als nur Essen geplant wurde)
- **Nicht verwenden:** Mahlzeit (für den Platz im Plan), Slot (in der Oberfläche)

### Reste

Ein Planeintrag, der ein früher geplantes Gericht noch einmal auf den Tisch bringt, z. B. „Reste von
Linsen-Dal“. Angeboten werden die Rezepte und Freitexte der sieben Tage vor dem Zieltag, über
Wochen- und Jahresgrenzen hinweg; die jüngsten zuerst (Spec 0010, REQ-011, geändert am 21.11.2026,
vorher nur die gezeigte Woche). Gilt in Symbol und Farbe als Rezept, wird nicht bewertet.

- **Im Code:** `MealPlanEntry` mit `kind: 'leftovers'` und `leftoversOfEntryId` (Verweis auf das
  Gericht)
- **Nicht verwenden:** Restessen, Leftovers (in der Oberfläche), Aufgewärmtes
- **Abgrenzung:** Der _Zieltag_ ist der Tag, für den man hinzufügt; Gerichte desselben Tags und
  danach zählen nicht. Reste von Resten, Restaurants, Aktivitäten und Sammlungen gibt es nicht.

### Haushalt-Zeile

Die dünne, graue Zeile im Kalender über den Tageszeiten mit den Aufgaben eines Tages: an
vergangenen Tagen die Erledigungen, heute das Fällige zum Abhaken, an künftigen Tagen die
berechneten Termine (bei flexiblem Rhythmus gestrichelt mit „· ungefähr“). Standard: Woche an, Monat aus,
Jahr nie; die Wahl liegt auf dem Gerät (Spec 0010, D18).

- **Im Code (vorläufig):** `HouseholdRow` (Baustein); künftige Termine berechnet `packages/core`
  aus `Recurrence`, gespeichert wird nichts
- **Nicht verwenden:** Aufgabenzeile, Haushaltsleiste
- **Abgrenzung:** Aufgaben stehen nie in einer Tageszeit.

### Restaurant

Ein Lokal, in das der Haushalt essen geht: Name, optional Adresse, Koordinaten, Karten-Link,
[Webseite](#webseite), Foto, Küche, Preisniveau, Schlagworte und eine Notiz für den Haushalt. Bewertung und Favorit gelten je
Mitglied. Wird meist aus einem geteilten Link von Google Maps oder Apple Karten angelegt und kann
statt eines Rezepts im Wochenplan stehen.

- **Im Code:** `Restaurant`, `restaurants` (Foto `photoPath`/`photo_path`, Spec 0024); im Wochenplan
  `MealPlanEntry` mit `kind: 'restaurant'` und `restaurantId`
- **Nicht verwenden:** Lokal, Location, Gaststätte, Ort (für das Restaurant selbst)

### Besuch

Ein Restaurant oder eine Aktivität, die an einem Tag bis heute im Wochenplan stand (bei Rezepten
heißt die Liste „Gekocht“). Besuche werden nicht eigens gespeichert, sondern aus den Einträgen des
Wochenplans abgeleitet („Zuletzt: vor 12 Tagen · 3 Besuche“); gespeichert wird nur die
[Besuchsbewertung](#besuchsbewertung).

- **Im Code:** abgeleitet mit `visitsOf`, `restaurantVisits` und `visitHistory` aus `MealPlanEntry`
- **Nicht verwenden:** Termin, Check-in
- **Abgrenzung:** Eine _Reservierung_ ist die Uhrzeit an einem Restaurant-Eintrag (Spec 0021), kein
  Besuch und kein Ersatz dafür.

### PDF am Eintrag

Eine PDF-Datei an genau einem Kalendereintrag, etwa ein Ticket oder eine Buchung (Spec 0238): bis zu
zehn je Eintrag, je höchstens 10 MB. Der Name ist offline sichtbar, geöffnet wird nur online. Eine
Büroklammer am Eintrag zeigt, dass er PDFs hat.

- **Im Code:** `EntryFile`, `MealPlanEntry.files`, `meal_plan_entry_files`, Bucket
  `household-documents`, `attachEntryFiles`, `removeEntryFile`
- **Nicht verwenden:** Dokument, Anhang (das ist die Datei an einer Nachricht an den KI-Agenten)

### Geplant

Der Abschnitt über den [Besuchen](#besuch) eines Rezepts, Restaurants oder einer Aktivität mit den
kommenden Malen im Kalender (Spec 0122): jeder einzelne Eintrag ab morgen und je
[Serie](#serie) nur ihr nächster Termin ab heute, mit „Serie, <Rhythmus>“. Ein Tipp öffnet den
Eintrag bzw. Termin im Kalender. Abgeleitet wie die Besuche, nichts wird gespeichert.

- **Im Code:** `plannedVisits` (`PlannedVisit`) in `packages/core`
- **Nicht verwenden:** Zukünftige Besuche, Termine (für die Liste), Vorschau
- **Abgrenzung:** _Vorgemerkt_ (Eintrag ohne Tag) gehört nicht dazu.

### Besuchsbewertung

Die Sterne (0,5 bis 5) einer Person für genau ein Mal: einen Kalendereintrag mit Rezept, Restaurant
oder Aktivität (Spec 0079). Daneben steht die _Bewertung am Eintrag_, also am Rezept, Restaurant oder
an der Aktivität selbst; die erste Besuchsbewertung einer Person wird dort übernommen und zählt im
Durchschnitt des Haushalts einmal.

- **Im Code:** `MealPlanEntry.ratings`, Tabelle `visit_ratings`, `rateVisit`, `set_visit_rating`;
  übernommen `ratedFrom` / `from_entry_id`; Durchschnitt `averageRatings`
- **Nicht verwenden:** Rezension, Review, Terminbewertung
- **Abgrenzung:** „Nicht gemacht“ ist keine Bewertung; die Sterne dieses Males zählen dann nicht.

### Kommentar

Kurzer Text einer Person, wie es war (Spec 0098): neben ihren Sternen eines Besuchs (höchstens einer
je Person und Besuch, geht mit den Sternen) oder direkt an einem Rezept, Restaurant oder einer
Aktivität (beliebig viele, nur die Person selbst ändert oder löscht sie). Unten auf der Seite stehen
alle zusammen unter „Kommentare“, neueste zuerst. Seit Spec 0099 auch neben den Sternen einer Reise.

- **Im Code:** `MealPlanEntry.comments` (`visit_ratings.comment`, `setVisitComment`),
  `ItemComment` (Tabelle `item_comments`, `addItemComment`), `Trip.comments` (`trip_ratings`,
  `rateTrip`); zusammen `itemCommentLines`
- **Nicht verwenden:** Notiz, Rezension, Review, Anmerkung
- **Abgrenzung:** Die _Notiz_ gilt für den ganzen Haushalt und gehört zum Eintrag selbst; ein
  Kommentar hat eine Person als Autor und ein Datum.

### Reservierung

Die Uhrzeit, für die an einem Restaurant-Eintrag reserviert ist; in der Oberfläche steht dafür das
Feld „Uhrzeit (optional)“ mit dem Hinweis „Die Uhrzeit, für die ihr reserviert habt.“. Reserviert
wird weiter in den Karten-Apps; die App hält nur die [Uhrzeit (Eintrag)](#uhrzeit-eintrag) fest. Eine
eigene Reservierungs-Erinnerung gibt es seit Spec 0021 nicht mehr: Wer die Uhrzeit setzt, bekommt die
[Erinnerung](#erinnerung) an dem Eintrag.

- **Im Code:** kein eigener Bezeichner mehr; `meal_plan_entries.reserved_at` heißt seit Spec 0021
  `starts_at` (siehe Uhrzeit (Eintrag)); `remind_minutes_before`, `REMIND_CHOICES` und
  `reservation_reminders_enabled` entfallen
- **Nicht verwenden:** Buchung, Termin
- **Abgrenzung:** Ein _Besuch_ wird aus dem Wochenplan abgeleitet und hat keine Uhrzeit.

### Uhrzeit (Eintrag)

Die optionale Uhrzeit eines Restaurant- oder Aktivitäts-Eintrags im Kalender, in 5-Minuten-Schritten,
Ortszeit des Haushalts: bei Restaurants die Reservierung, bei Aktivitäten „Wann es losgeht.“.
Angezeigt als „Eislaufen (Hohenschönhausen) · 10:30“; Verschieben und Tageszeit-Wechsel lassen sie
stehen. Andere Arten haben keine Uhrzeit (Spec 0021, REQ-013).

- **Im Code:** `MealPlanEntry.startsAt` (`meal_plan_entries.starts_at`, `TimeOfDay`; nur bei
  `kind` `restaurant` oder `activity`); vorher `reserved_at`
- **Nicht verwenden:** Termin, Reservierungszeit (als Feldname)
- **Abgrenzung:** Die _Uhrzeit (Aufgabe)_ gehört einer Aufgabe. Die _Tageszeit_ ist der Platz im Tag
  (Vormittag, Mittag, Abend), keine Uhrzeit.

### Aktivitätsart

Die Art einer Aktivität, z. B. Geburtstag, Sport, Ausflug, Kultur, Essen gehen, Treffen, Reise oder
Sonstiges, jeweils mit einem Symbol aus einer festen Auswahl. Gilt für den ganzen Haushalt; jeder
Haushalt beginnt mit diesen acht, weitere legt man beim Anlegen einer Aktivität an („„Wellness“ neu
anlegen“), umbenannt und gelöscht wird unter „Verwalten“ → „Aktivitäten“ → „Arten“. Eine Aktivität
hat höchstens eine Art; wird die Art gelöscht, bleibt die Aktivität ohne Art (Spec 0041).

- **Im Code:** `ActivityKind`, `activity_kinds`, `Activity.kindId`/`activities.kind_id`; Symbol
  `ActivityIcon` aus `ACTIVITY_ICONS`; in der Oberfläche heißt sie „Art“
- **Nicht verwenden:** Kategorie, Typ, Gruppe
- **Abgrenzung:** Die _Art_ eines Rezepts („Rezept“ oder „Sammlung“, `RecipeKind`) ist etwas anderes.
  Das eigene Symbol einer Aktivität (`Activity.icon`) geht dem Symbol ihrer Art vor.

### Serie

Eine Aktivität, die mit einem [Rhythmus](#rhythmus) eingeplant ist: wöchentlich an Wochentagen,
alle N Wochen, monatlich an einem Tag oder jährlich am Datum des Starts, ab einem Start bis zu
einem Datum oder dauerhaft, mit Tageszeit, Uhrzeit, Zusatz und wer dabei ist. Ihre **Termine**
werden für den sichtbaren Zeitraum berechnet, nicht als Einträge gespeichert. Einen einzelnen
Termin kann man absagen oder verschieben (eine Ausnahme); „Serie bearbeiten“ ändert nur die Termine
ab heute oder ab dem geöffneten Termin, auch das Restaurant, die Aktivität oder das Rezept; „Serie
löschen“ nimmt nur die Termine ab heute weg (Spec 0041, 0239). Jeder Termin hat seine eigene, optionale
[Notiz](#notiz), gespeichert zu Serie und dem eigenen Tag des Termins; ein verschobener Termin
behält sie (Spec 0162). Die Serie selbst hat keine Notiz. Ein Termin zählt überall wie ein
Eintrag: Er kommt auf die Einkaufsliste, lässt sich bewerten und steht unter „Gekocht“ und
„Besuche“. Sobald etwas mit ihm geschieht (Sterne, „Nicht gemacht“, Einkaufsliste, Reste), wird er
unsichtbar zu einem eigenen Eintrag und ändert sich nicht mehr mit der Serie (Spec 0237).

- **Im Code:** `ActivitySeries`, `activity_series`; Termin `SeriesOccurrence` bzw. ein berechneter
  `MealPlanEntry` mit `series`; Ausnahme `ActivitySeriesException`, `activity_series_exceptions`;
  Notiz eines Termins `SeriesNote`, `activity_series_notes`
- **Nicht verwenden:** Wiederholung, Serientermin (für die Serie), Abo, einen Termin „übernehmen“
- **Abgrenzung:** Ein Eintrag im Wochenplan (`meal_plan_entries`) steht an genau einem Tag; eine
  Serie hat keinen eigenen Eintrag. Der Rhythmus einer _Aufgabe_ ist keine Serie.

### Einkaufsliste

Die Liste der Einkaufsposten des Haushalts. **Genau eine je Haushalt** (Spec 0006, D25): Sie ist
die Menge der Einkaufsposten des Haushalts und hat keinen eigenen Namen und keine eigene Zeile
(ADR-0012). Auf der Seite „Liste“ wird sie bearbeitet, in „Einkaufen“ abgehakt.

- **Im Code:** keine eigene Tabelle; `shopping_items.household_id` (`ShoppingItem` ohne Listen-Kennung)
- **Nicht verwenden:** Standardliste (historisch, bis Spec 0006: die Liste, in die der Wochenplan
  schrieb), Einkaufszettel
- **Siehe auch:** [Einkaufsposten](#einkaufsposten), [Standardmarkt](#standardmarkt)

### Einkaufsposten

Ein Artikel auf der Einkaufsliste, eine Zeile je Artikel. Setzt sich aus **Beiträgen** zusammen
(je Rezept bzw. Eintrag im Kalender und von Hand), die beim Anzeigen zusammengerechnet werden.

- **Im Code:** `ShoppingItem`, `shopping_items`; Beiträge `ShoppingContribution`
- **Nicht verwenden:** Eintrag, Position
- **Siehe auch:** [Herkunft](#herkunft)

### Herkunft

Woher ein Beitrag eines Einkaufspostens kommt, wie es beim Antippen steht: „Lasagne (Fr): 1× · von
Hand: 1×“. Ein Beitrag aus dem Kalender trägt den Wochentag in Klammern, einer direkt von der
Rezeptseite oder über „Rezept wählen …“ steht ohne Tag („Mango-Curry“); aus einer Sammlung
„Grillabend“ bzw. „Grillabend · Kartoffelsalat“ (Spec 0006, Spec 0009); ein Beitrag eines
[Dauerpostens](#dauerposten) heißt „regelmäßig“ (Spec 0060). Ohne Antippen steht sie in
„Einkaufen“ und unter jedem offenen Posten der „Liste“ als eine gedämpfte Zeile ohne „von Hand“:
„Lasagne (Mo) · Pancakes (Di)“ (Spec 0107, Spec 0147).

- **Im Code:** `ShoppingContribution.source` (`ContributionSource`: `manual` · `recipe` mit
  `label` · `recurring` mit `recurringItemId` und dem Tag `on`, Spec 0060)
- **Nicht verwenden:** Quelle (in der Oberfläche), Ursprung

### Zusatz

Freitext zu einem Beitrag eines Einkaufspostens oder zu einem Planeintrag, z. B. „laktosefrei“ oder
„Gouda oder Emmentaler“. In der Liste steht er in Klammern hinter dem Artikel; bringen mehrere
Beiträge verschiedene Zusätze mit, stehen sie nebeneinander. Seit Spec 0021 hat **jede Art** von
Planeintrag einen Zusatz (höchstens 120 Zeichen) und zeigt ihn überall, wo der Name steht: „Lasagne
(doppelte Menge)“, „Eislaufen (Hohenschönhausen)“. In der Herkunft der Liste steht er nicht.

- **Im Code:** `note` (am `ShoppingContribution` und am `MealPlanEntry`); an der Rezeptzutat
  `shoppingNote`
- **Nicht verwenden:** Notiz (die gehört zu Rezept, Restaurant, Reise oder als eigenes Feld zum
  Planeintrag), Kommentar
- **Abgrenzung:** Der _Hinweis_ an einer Zutat ist nur fürs Kochen und geht nicht auf die Liste. Die
  _Notiz_ eines Planeintrags steht nicht hinter dem Namen, sondern als Symbol mit Tooltip.

### Notiz

Freitext des Haushalts an einem Rezept („Notizen“), einem Restaurant („Notiz“, z. B.
„Trüffelpasta!“), einem Planeintrag (mehrzeilig, z. B. „Schuhe leihen“; im Kalender ein
Notiz-Symbol, mit der Maus ein Tooltip, Spec 0071) oder einer Reise. An der Reise ist sie die Beschriftung des Streifens und der Titel des Fensters,
z. B. „Urlaub Mallorca“ (Spec 0010, D22). An einer [Trainingseinheit](#trainingseinheit) ist sie die freie
Bemerkung zum Training, z. B. „Aufschlag üben“ (Spec 0111). Optional; gilt für alle Mitglieder, anders als Bewertung
und Favorit.

- **Im Code:** `notes` an `Recipe`, `Restaurant` und `MealPlanEntry`, `note` an `Trip` und `Workout`;
  am Termin einer [Serie](#serie) `SeriesNote` (`activity_series_notes`, Spec 0162)
- **Nicht verwenden:** Kommentar, Anmerkung, Beschreibung
- **Abgrenzung:** Der _Zusatz_ steht an einem Beitrag der Einkaufsliste oder einem Planeintrag, der
  _Hinweis_ an einer Rezeptzutat fürs Kochen; beide heißen nie „Notiz“. Die Beschreibung eines
  Rezepts oder einer Aktivität (`description`) ist ein eigenes Feld.
- **Siehe auch:** [Zusatz](#zusatz), [Hinweis](#hinweis), [Reise](#reise)

### Markt

Ein Supermarkt oder Laden, in dem der Haushalt einkauft.

- **Im Code:** `Store`, `stores`
- **Nicht verwenden:** Geschäft, Filiale, Shop

### Standardmarkt

Der Markt, den „Einkaufen“ vorauswählt, wenn auf dem Gerät noch nie ein Markt gewählt wurde oder
der gewählte gelöscht ist. Gehört dem Haushalt und liegt in der Datenbank; der zuletzt gewählte
Markt liegt nur auf dem Gerät (Spec 0006, D26).

- **Im Code:** `Household.defaultStoreId`, `households.default_store_id`
- **Nicht verwenden:** Hauptmarkt, Lieblingsmarkt
- **Abgrenzung:** Ohne Standardmarkt und ohne Wahl gilt „Ohne Markt – nach Bereichen“.

### Bereich

Eine Abteilung im Laden, z. B. „Obst & Gemüse“ oder „Kühlung“. Gehört dem Haushalt, nicht dem
Markt. Der Name ist je Haushalt eindeutig, ohne Groß/Klein (Spec 0007). Bereiche lassen sich
zusammenlegen; beim Löschen verlieren ihre Artikel den Bereich („Ohne Bereich“).

- **Im Code:** `Area`, `areas` (eindeutig über `lower(name)` je Haushalt); Zusammenlegen
  `merge_areas`
- **Nicht verwenden:** Kategorie, Abteilung, Gang, Regal

### Laufreihenfolge

Die Reihenfolge der Bereiche in einem bestimmten Markt. Jeder Markt hat seine eigene und kann
Bereiche ausblenden; ein wieder eingeblendeter Bereich steht an seiner früheren Stelle. Ohne Markt
gilt die Reihenfolge der Bereiche selbst („Reihenfolge ohne Markt“). Die Laufreihenfolge eines
Markts ist ein Feld: Ordnen zwei Personen gleichzeitig, gilt die letzte Änderung (Spec 0007,
AC-050).

- **Im Code:** `Store.areaOrder` und `Store.hiddenAreaIds` (`stores.area_order`,
  `stores.hidden_area_ids`); ohne Markt `Area.sort`
- **Nicht verwenden:** Laufweg (steht im UI-Konzept 3.9, gemeint ist dasselbe)

### Einkaufsmodus

Die Ansicht der Einkaufsliste im Laden: sortiert nach der Laufreihenfolge des gewählten Markts,
optimiert zum Abhaken mit einer Hand. In der Oberfläche „Einkaufen“, auf dem Handy als Vollbild
mit „Fertig“ (Spec 0005, D5), das nur schließt (Spec 0119); geöffnet auf dem Handy über den runden
Knopf mit dem Einkaufssymbol.

- **Im Code:** `ShoppingMode`
- **Siehe auch:** [Einkaufsgang](#einkaufsgang)

### Einkaufsgang

Der Einkauf eines Haushalts im Laden, gemeinsam für alle Mitglieder: Wer „Einkaufen“ öffnet,
tritt dem laufenden bei oder startet einen. Verlassen, Neuladen, Gerätewechsel und „Fertig“ beenden
ihn nicht; er endet mit „Einkauf beenden“, für alle, oder mit „Fertig“, wenn nichts mehr offen ist
(Spec 0108, 0119). Höchstens einer je Haushalt. Fortschritt („3/15“)
und „Im Wagen“ zählen nur, was offen ist oder seit seinem Beginn abgehakt wurde; Erledigtes vom
letzten Mal zählt nicht (Spec 0025, REQ-013). Was „ein andermal“ ist, bleibt für ihn aus den
Bereichen und auf der Einkaufsliste und endet mit ihm (Spec 0102, 0108).

- **Im Code:** `ShoppingRun` (Tabelle `shopping_runs`, Beginn `created_at`); „ein andermal“ ist
  `ShoppingItem.laterRunId` (`shopping_items.later_run_id`). Nicht `ShoppingTrip`: `trip` heißt nur
  die Reise
- **Nicht verwenden:** Trip, Tour, Einkaufstour, Einkaufsreise
- **Abgrenzung:** Eine _Reise_ ist ein Zeitraum, in dem Personen unterwegs sind.

### Sync

Der automatische Abgleich zwischen der lokalen Datenbank eines Geräts und dem Server.

- **In der Oberfläche:** „wird synchronisiert“, „alles gespeichert“
- **Siehe:** `docs/architecture/sync.md`

### Synonym

Ein weiterer Name für denselben Artikel, z. B. „Karotten“ für „Möhren“. Name und Synonyme sind je
Haushalt eindeutig: Kein Synonym darf Name oder Synonym eines anderen Artikels sein. Höchstens 30
je Artikel. Suche und Autovervollständigung treffen beide; beim Zusammenführen werden Name und
Synonyme der Quelle Synonyme des Ziels.

- **Im Code:** `Article.synonyms` (`articles.synonyms`, verglichen über `synonym_keys`; die
  Datenbank prüft die Eindeutigkeit im Trigger `articles_keys_unique`)
- **Nicht verwenden:** Alias (außer im Code-Kommentar), Schreibweise

### Vorrat

Ausdrückliche Markierung an einem Artikel, der meist im Haus ist (Gewürze, Öl, Mehl). Im
Vorratscheck sind Vorrat-Posten abgewählt. Die App setzt die Markierung nie von selbst.

- **Im Code:** `isPantry`
- **Abgrenzung:** kein Bestand mit Mengen. Die Einkaufsregel „nicht übernehmen“ ist etwas anderes:
  Sie blendet eine Zutat ganz aus.

### Vorratscheck

Der Schritt vor dem Übernehmen auf die Einkaufsliste („Was brauchst du wirklich?“): Alle Posten
werden gezeigt; Ausgewähltes ist normaler Text mit Haken, Abgewähltes („haben wir“) blass und
durchgestrichen; Vorrat-Posten sind ausgeklappt, aber abgewählt (Spec 0025, E11; früher eingeklappt). Was abgewählt ist, kommt nicht auf
die Liste. Von der Seite eines Rezepts oder einer Sammlung startet er direkt, sonst nach dem
Schritt „Was soll auf die Liste?“ (Spec 0006, Spec 0009). Eine Zeile lässt sich **tauschen**
(⇄): ein anderer Artikel ersetzt die Zutat nur für dieses Übernehmen, mit Menge und Herkunft; das
Rezept bleibt (Spec 0025, REQ-016).

- **Im Code:** `PantryCheck`; Tauschen `withPantrySwap`, `swapPlannedArticle`
- **Nicht verwenden:** „ersetzen“ für das Tauschen (klingt nach Rezept ändern)

### Starter-Katalog

Rund 450 gängige Artikel mit Bereich, Ernährungseigenschaft, Vorrat und Synonymen, die fest in der
App liegen. Ein neuer Haushalt bekommt sie beim Anlegen als eigene Artikel. „Suchen oder anlegen“
zeigt einen Eintrag des Starter-Katalogs nur, solange kein Artikel des Haushalts einen seiner
Namen trägt; wählt man ihn, entsteht der Haushalts-Artikel mit seinen Angaben (Spec 0007, E10).

- **Im Code:** `starterCatalog` (`packages/api/src/starter`); für die Suche
  `starterCatalogEntries`
- **Nicht verwenden:** Stammdaten (meint die eigenen Artikel, Märkte und Bereiche, siehe dort),
  Standardartikel
- **Siehe auch:** [Artikel-Katalog](#artikel-katalog)

### Ernährungsform

Wie sich eine Person ernährt (vegan, vegetarisch, flexibel) bzw. was ein Rezept oder eine Variante
enthält (vegan, vegetarisch, mit Fisch, mit Fleisch, unbekannt).
Artikel können zusätzlich „kein Lebensmittel“ sein (Grillanzünder, Kaffeefilter); sie zählen beim
Ableiten nicht mit (Spec 0023, REQ-008). Bei Rezepten wird sie aus den
Ernährungseigenschaften der Artikel abgeleitet, bei Sammlungen aus allem, was sie enthalten (Spec
0009).

- **Im Code:** `Diet` (mit `non_food` = „kein Lebensmittel“); am Artikel `diet` (Ernährungseigenschaft), am Mitglied `dietPreference`
- **Nicht verwenden:** Kostform, Diät

### Variante

Eine Ausprägung eines Rezepts, die Zutaten ergänzt, z. B. „mit Tofu“ oder „mit Hähnchen“. Zutaten
ohne Variante bilden die Basis. Ein Wochenplan-Eintrag kann mehrere Varianten mit eigenen
Portionen haben. Genau eine Variante ist „Standard“ und auf der Rezeptseite vorausgewählt; wird
eine Variante entfernt, gehen ihre Zutaten und Schritte mit, und Planeinträge geben ihre Portionen
an die Standardvariante ab (Spec 0008).

- **Im Code:** `RecipeVariant`, gespeichert als Liste in `recipes.variants` (`Recipe.variants`,
  keine eigene Tabelle); Standard `isDefault`, `defaultVariantId`; im Planeintrag `variants`
  (`{ variantId, portions }`)
- **Nicht verwenden:** Version, Abwandlung, Option

### Bearbeitungsmodus

Der Zustand der Rezept- oder Sammlungsseite, in dem alle Blöcke (Kopf, Einordnung, Zutaten,
Zubereitung, Notizen, Links, bei Sammlungen „Enthält“) zugleich bearbeitet werden. Der Stift oben
rechts öffnet ihn, „Speichern“ sichert alle geänderten Blöcke in einem Schritt, „Abbrechen“ fragt
„Änderungen verwerfen?“. Im Lesemodus hat die Seite keine Stifte in den Blöcken (Spec 0037,
REQ-001; ersetzt den „Abschnitt der Rezeptseite“ aus Spec 0008, REQ-007).

- **Im Code:** `PageDraft`, `pageEditorReducer` (`packages/core`, `page-editor.ts`), Block-Entwurf
  `RecipeSectionDraft` mit `RecipeSection`, Speichern `saveRecipePage` / `save_recipe_page`, in
  der App `usePageEditor`
- **Nicht verwenden:** Abschnitt der Rezeptseite, Formular, Editiermodus
- **Abgrenzung:** Die Abschnitte der _Packliste_ (`packingSections`) und „Heute geplant“ auf der
  _Übersicht_ sind Gruppen zum Lesen. Ein Fenster („Neue Zutat“) im Bearbeitungsmodus speichert
  nichts selbst.

### Gerichtart

Die Einordnung eines Rezepts: Frühstück, Hauptgericht, Beilage, Dessert, Snack, Getränk.

- **Im Code:** `course`
- **Nicht verwenden:** Gang (bedeutet im Supermarkt etwas anderes), Kategorie

### Vorlauf

Eine Vorbereitung, die vor dem Kochtag nötig ist, z. B. „Kichererbsen einweichen, 12 Stunden
vorher“. Erscheint seit Spec 0020 als [Vorbereitungszeile](#vorbereitungszeile) auf der „Übersicht“ an
dem Tag, an dem man spätestens anfangen muss (nicht mehr nur am Vortag).

- **Im Code:** `leadTime`

### Dauerposten

Ein Artikel mit Menge, Zusatz und Rhythmus (wöchentlich an Wochentagen, alle N Wochen, oder
monatlich am Tag X), der am fälligen Tag von selbst auf die Einkaufsliste kommt, z. B. „Cola 2×,
wöchentlich Sa“ — als Beitrag mit der Herkunft „regelmäßig“, höchstens einmal je Tag und nicht,
solange er noch offen draufsteht. Pausiert kommt er nicht. Höchstens einer je Artikel; gehört zum
Haushalt (Spec 0060, ändert Spec 0025).

- **Im Code:** `RecurringItem`, `recurring_items`; der Zeitplaner `private.add_due_recurring_items`
- **Nicht verwenden:** Abo, Standardposten

### Sammlung

Ein besonderes Rezept der Art „Sammlung“, das eigene Zutaten und andere Rezepte bündelt, z. B.
„Grillabend“ = Grillkohle, Bier, Würstchen + Kartoffelsalat + Grillgemüse. Wird wie ein Rezept
eingeplant, bewertet und favorisiert; „Auf die Liste“ bringt die eigenen Zutaten und die Zutaten
der enthaltenen Rezepte, skaliert, durch den Vorratscheck. Hat keine Zubereitung, keine Varianten,
keine Küche und enthält keine Sammlungen (Spec 0009, D14, D15).

- **Im Code:** `Recipe` mit `kind: 'collection'`; enthaltene Rezepte siehe
  [Enthaltenes Rezept](#enthaltenes-rezept). Einen eigenen Typ `Collection` bzw. eine Tabelle
  `collections` gibt es nicht.
- **Nicht verwenden:** Vorlage (ist für Wochen reserviert), Paket, Menü
- **Abgrenzung:** Bis Spec 0009 hieß „Sammlung“ hier „ein benanntes Set von Artikeln mit
  Zusätzen“; das wurde nie gebaut und ist ersetzt. Spec 0004 nennt die Seite der Aktivitäten
  „Sammlung ‚Aktivitäten‘“; gemeint ist die Seite „Aktivitäten“, keine Sammlung in diesem Sinn.
  Eine _Reisetasche_ ist ebenfalls keine Sammlung.

### Enthaltenes Rezept

Ein Rezept in einer Sammlung, mit eigenen Portionen (leer = wie die Sammlung), gewählter Variante
(leer = Standardvariante) und Reihenfolge. Wird das Rezept gelöscht, verschwindet es aus allen
Sammlungen; das Rezept selbst bleibt unberührt, wenn man es aus einer Sammlung entfernt (Spec
0009).

- **Im Code:** `CollectionRecipe`, `collection_recipes`
- **Nicht verwenden:** Unterrezept, Bestandteil

### Aufgabe

Etwas, das im Haushalt zu tun ist, einmalig oder wiederkehrend, z. B. „Bad putzen“. Kann eine
optionale Uhrzeit haben, zu der am Fälligkeitstag erinnert wird (Spec 0013, D42).

- **Im Code:** `Chore`, `chores`; Uhrzeit siehe [Uhrzeit (Aufgabe)](#uhrzeit-aufgabe)
- **Nicht verwenden:** To-do, Task (bezeichnet im Plan einer Spec etwas anderes), Pflicht

### Rhythmus

Die Regel, wann eine Aufgabe oder ein Dauerposten wiederkehrt: fest (z. B. wöchentlich freitags),
flexibel (z. B. etwa alle zwei Wochen nach der letzten Erledigung) oder **bei Bedarf**: nie fällig,
steht nur unter „Alle“ und wird in „Was anderes erledigt?“ gefunden (Spec 0011, D27).

- **Im Code:** `Recurrence`; „bei Bedarf“ `type: 'asNeeded'` (eigener Topf `asNeeded` in
  `choreBucket`). Der Rhythmus einer [Serie](#serie) ist `SeriesRule`: die wöchentliche und
  monatliche Form von `Recurrence` und zusätzlich „jährlich“ (`type: 'yearly'`, Spec 0041)
- **Nicht verwenden:** Intervall, Turnus, Wiederholung; für „bei Bedarf“ auch: spontan, ohne
  Termin

### Zuständigkeit

Wer eine Aufgabe erledigt: fest eine Person, abwechselnd, egal wer, oder zu zweit.

- **Im Code:** `Assignment` mit `fixed` · `rotating` · `anyone` · `together`
- **Siehe auch:** [Vertretung](#vertretung), [Termin nach Reisen](#termin-nach-reisen)

### Termin nach Reisen

Der Termin, ab dem eine Aufgabe tatsächlich fällig ist: statt des gespeicherten Termins der erste
[freie Tag](#freier-tag) ab ihm, auch über überlappende Reisen. Gespeichert wird nichts, er wird
berechnet; Ändern und Löschen einer Reise wirken sofort. Angezeigt als „nach der Reise am Fr 11.12.“,
am Tag selbst „heute, nach der Reise“. Fälligkeitstexte: „heute“, „fällig seit gestern“, „fällig
seit n Tagen“ (ab 2); der Haushalt-Abschnitt dafür heißt „Noch offen“ (früher „Fällig seit“, Wort
„überfällig“ entfällt) (Spec 0026, REQ-009, REQ-011).

- **Im Code:** `choreDueOn` (`packages/core/src/chore-schedule.ts`); `chores.next_due_on` bleibt
  unverändert. Die SQL-Kopie gibt es seit Spec 0051 nicht mehr.
- **Nicht verwenden:** verschobener Termin (das ist „Später“), überfällig, Nachholtermin
- **Abgrenzung:** „Später“ verschiebt von Hand; der Termin nach Reisen rechnet die App.
- **Siehe auch:** [Grund des Verschiebens](#grund-des-verschiebens)

### Grund des Verschiebens

Was an einer Aufgabe steht, die nicht an ihrem eigenen Tag fällig ist (Spec 0080, REQ-003). Durch eine
[Reise](#reise), berechnet wie der Termin selbst: „Verschoben von Fr 11.12.: Enrico ist auf Reise bis
So 13.12.“, bei einer [Vertretung](#vertretung) „Nadja vertritt Enrico: auf Reise bis So 13.12.“. Von
Hand, in der Datenbank gemerkt: „Verschoben von Fr 11.12. von Nadja am Mi 9.12.“ (erster Tag, letzte
Person). Erledigen, Überspringen, ein neuer Rhythmus und der alte Tag nehmen ihn weg.

- **Im Code:** `choreReasons` (`packages/core/src/chore-reasons.ts`); von Hand `Chore.postponed`, Spalten
  `chores.postponed_from`, `postponed_by`, `postponed_at`, gesetzt nur vom Trigger `chores_mark_postponed`
- **Nicht verwenden:** Änderungsverlauf (es ist nur das letzte Verschieben)

### Freier Tag

Ein Tag, an dem jemand Zuständiges zu Hause ist: bei fester Zuständigkeit die Person, bei „Egal“ ein
beliebiges Mitglied, bei „Zu zweit“ beide. An nicht freien Tagen ist die Aufgabe nirgends fällig
(Spec 0026, REQ-011).

- **Im Code:** `canDoChoreOn`, `firstFreeDay` (`packages/core`); liest `trips`/`trip_members`
- **Nicht verwenden:** Ruhetag, Anwesenheitstag
- **Abgrenzung:** Der _Termin nach Reisen_ ist der erste freie Tag ab dem gespeicherten Termin.

### Durchgänge

Bei „Abwechselnd“, wie oft eine Person hintereinander dran ist, bevor die nächste der Reihenfolge
drankommt (1–9, Standard 1), angezeigt als „Enrico 2×, dann Nadja 1×“ und an der Aufgabe als
„dran: Enrico (1 von 2)“. Gezählt wird aus dem Verlauf; Übersprungen und Helfende außerhalb der
Reihenfolge zählen nicht (Spec 0206).

- **Im Code:** `turns` in `Assignment` (`rotating`), `rotationTurns`, `choreDoneRun`,
  `choreTurnPosition` (`packages/core/src/chores.ts`)
- **Nicht verwenden:** Gewichtung, Turnus, Runde
- **Abgrenzung:** Nicht der [Satz](#satz) im Sport.

### Vertretung

Bei „Abwechselnd“ die nächste Person der Reihenfolge, die zu Hause ist, wenn die reguläre Person auf
einer Reise ist. Gespeichert bleibt die reguläre Person; die Reihenfolge ändert sich nie, nichts wird
nachgeholt (Spec 0026, REQ-012).

- **Im Code:** `choreTurn` (`actingId`) in `packages/core`, in SQL `private.chore_acting_assignee`;
  `nextAssignee` bleibt unverändert
- **Nicht verwenden:** Ersatz, Stellvertreter
- **Abgrenzung:** Wer erledigt, bleibt die Person, die abhakt; die Vertretung ist nur, wer „dran“
  ist.

### Erledigung

Ein Eintrag im Verlauf des Haushaltsplans: wer hat wann was erledigt oder übersprungen. Eine Art
„spontan“ gibt es nicht (Spec 0011, Offene Frage 6): Was ohne passende Aufgabe erledigt wurde, legt
eine Aufgabe „bei Bedarf“ an und ist eine normale Erledigung. „Erledigt von“ lässt sich im Verlauf
ändern. Die _jüngste_ Erledigung einer Aufgabe ist die zuletzt gebuchte, nicht die mit dem
jüngsten Tag. Nur bei ihr verschiebt „Erledigt von“ die Zuständigkeit, und nur wenn sie entfernt
wird, gelten nächster Termin und Zuständigkeit wieder wie davor (Spec 0011, Offene Fragen 3 und 9).

- **Im Code:** `ChoreEvent`, `chore_events` mit `kind: 'done' | 'skipped'`; der Stand davor
  (Termin, letzte Erledigung, Person) als `ChoreEvent.previous` (Spalten `prev_*`, nur vom Server
  gesetzt); eingetragen um `ChoreEvent.createdAt` (Uhrzeit des Servers beim Eintragen,
  `clock_timestamp()`); jüngste Erledigung `latestBookedEvent`
- **Nicht verwenden:** Buchung, Abhakung

### Verlauf

Die Liste aller Erledigungen eines Haushalts im Haushaltsplan, neueste zuerst, gegliedert nach Monat
und Woche, mit einer Trennzeile beim Jahreswechsel (Spec 0011, REQ-010). Ein Tipp auf einen Eintrag
ändert „Erledigt von“ oder entfernt ihn.

- **Im Code:** Ansicht `history` im Haushalt, `ChoreHistory` (App), Gliederung `historyGroups`
  (`packages/core`); Test-IDs `history-*`
- **Nicht verwenden:** Historie, Log, Protokoll
- **Abgrenzung:** An Restaurants und Aktivitäten heißt der Abschnitt mit den Tagen, an denen sie im
  Plan standen, „Besuche“, am Rezept „Gekocht“ (Spec 0079). Der _Verlauf_ des Haushaltsplans listet
  Erledigungen von Aufgaben, nicht Planeinträge.

### Reise

Ein Zeitraum, in dem eine oder mehrere Personen unterwegs sind (Ferienreise, Dienstreise, Besuch), eine
der beiden Arten von „Urlaub & Reisen“ (die andere ist [Urlaub](#urlaub), Spec 0080). Eine
Reise hat Von, Bis, eine optionale Notiz (Titel, ohne Notiz „unterwegs“) und mindestens eine Person;
stehen alle Mitglieder darauf, heißt sie „Ganzer Haushalt“ (nur abgeleitet, nicht gespeichert).
Wirkt nur auf Aufgaben ([Termin nach Reisen](#termin-nach-reisen), [Vertretung](#vertretung)) und
schaltet Benachrichtigungen still, nicht auf Essen, Esser oder Einkauf (Spec 0030, REQ-008). Von und Bis sind frei wählbar, auch über Monats- und Jahresgrenzen und in
der Vergangenheit. Kann eine Packliste haben (Spec 0022). Hieß bis Spec 0022 „Abwesenheit“.

- **Im Code:** `Trip`, `trips` (eine Zeile je Reise) und `trip_members` (Person je Reise); vorher
  `Absence`/`absences` (Spec 0022 benennt um, bis dahin gilt der alte Code)
- **In der Oberfläche:** der Bereich „Urlaub & Reisen“, der Eintrag „Reise“, als Titel ohne Notiz
  „unterwegs“ (Spec 0016, REQ-008)
- **Adressen:** die Seite „Urlaub & Reisen“ unter `/reisen`; die Reise selbst ist ein Fenster über der
  aktuellen Seite, in der Adresse als `reise=<ID>` (Spec 0019, Spec 0022); `/kalender/reise/<id>`
  entfällt
- **Nicht verwenden:** Abwesenheit (alter Name), Urlaub (die andere Art), Pause
- **Siehe auch:** [Urlaub](#urlaub), [Reise-Streifen](#reise-streifen), [Reise-Fenster](#reise-fenster),
  [Packliste](#packliste), [Reise-Entwurf](#reise-entwurf)

### Urlaub

Ein Eintrag von „Urlaub & Reisen“ für freie Tage zu Hause (Spec 0080). Er steht im Kalender, wirkt aber
auf nichts: Aufgaben, Vertretung, „Woche füllen“ und Mitteilungen bleiben, wie sie sind. Er zeigt keine
Packliste; eine, die er als Reise hatte, bleibt gespeichert und kommt mit der Art „Reise“ wieder.

- **Im Code:** `Trip.kind === 'holiday'`, Spalte `trips.kind` (`trip` | `holiday`, Vorgabe `trip`); wer weg
  ist, entscheidet nur `tripsAway`/`isOnTrip`
- **In der Oberfläche:** „Urlaub“, „frei, aber zu Hause“
- **Nicht verwenden:** Urlaubskonto, Resturlaub, freier Tag (der ist bei Aufgaben vergeben)
- **Abgrenzung:** Wer im Urlaub wegfährt, trägt eine _Reise_ ein; liegt sie im Urlaub, zählt sie.

### Reise-Entwurf

Eine [Reise](#reise), die noch geplant wird (Urlaubsplanung). Sie steht schraffiert und mit
„Entwurf“ überall, wo Reisen stehen, wirkt aber noch nicht: Aufgaben warten nicht, Nachrichten
kommen weiter, keine Pack-Karte auf der Übersicht. Ausschalten von „Entwurf“ bestätigt die Reise
(Spec 0030, REQ-004).

- **Im Code:** `Trip.draft`, Spalte `trips.draft`
- **In der Oberfläche:** „Entwurf“, „Entwurf gespeichert“, „Reise bestätigt“
- **Nicht verwenden:** vorläufige Reise, geplante Reise

### Tages-Fenster

Das Fenster, das in den Ansichten „Monat“ und „Jahr“ nach einem Tipp auf einen Tag alles von diesem
Tag zeigt: Reisen, Aufgaben und alle Tageszeiten mit ihren Einträgen, zum Ansehen und
Bearbeiten, ohne die Ansicht zu wechseln. Auf dem Handy kommt es von unten und lässt das Raster
bedienbar, ab 700 px steht es rechts neben dem Raster (Spec 0016, REQ-006, Entwurf).

- **Im Code:** noch nicht gebaut
- **Nicht verwenden:** Tagesansicht (es gibt keine vierte Ansicht), Dropup, Tagesliste (die
  ersetzt es)
- **Siehe auch:** [Kalender](#kalender), [Tageszeit](#tageszeit)

### Erinnerung

Was jemand an einem einzelnen Planeintrag einschaltet, mit Tag und Uhrzeit; ohne Einschalten gibt
es keine (Spec 0017). Sie geht mit, wenn der Eintrag verschoben wird. Zu ihrem Zeitpunkt wird sie
eine [Mitteilung](#mitteilung) an der Glocke (Spec 0051).

- **Im Code:** Spalten `reminder_day_offset`, `reminder_at`, `reminder_text` an `meal_plan_entries`;
  core `reminder.ts`; als Mitteilung Art `entryReminder`
- **An Serien (Spec 0059):** „Erinnern“ in „Serie bearbeiten“ gilt für jeden Termin der Serie (am
  Tag, 1, 3 oder 7 Tage vorher); dieselben Spalten an `activity_series`, `ActivitySeries.reminder`
- **Abgrenzung:** Eine eigene _Reservierungs-Erinnerung_ („Erinnern 2 h vorher“, Spec 0013) gibt es
  seit Spec 0021 nicht mehr; sie geht in diese Erinnerung auf (Uhrzeit am Eintrag setzen schaltet sie
  ein, 2 Stunden vorher).
- **Nicht verwenden:** Alarm, Wecker, Termin

### Reise-Streifen

Die Darstellung eines Eintrags von „Urlaub & Reisen“ im Kalender und auf der „Übersicht“: ein Streifen mit
Art und Notiz („Reise · Mallorca“, „Urlaub“), Ende („bis Mo 4.1.“) und Avataren. Reisen mit gleichem Von, Bis und
gleicher Notiz bilden einen Streifen. Eine Person: zart in ihrer Farbe; mehrere oder der ganze
Haushalt: neutral (Spec 0010). Ein Tipp öffnet das [Reise-Fenster](#reise-fenster); mit Packliste
trägt er ein Taschen-Symbol. Hieß „Abwesenheits-Streifen“.

- **Im Code:** `TripStripe` (vorher `AbsenceStripe`), abgeleitet aus `Trip`, nicht gespeichert
- **Nicht verwenden:** Abwesenheits-Streifen (alter Name), Urlaubsstreifen, Balken
- **Abgrenzung:** Das _Reise-Fenster_ ist das Fenster mit allen Angaben der Reise.

### Reisetasche

Eine wiederverwendbare Vorlage für Packlisten, z. B. „Strand“ oder „Kulturbeutel“: Name (eindeutig
je Haushalt), optional „für“ ein Mitglied, Packstücke mit Anzahl. Liegt unter „Verwalten“ →
„Reisetaschen“. Eine Änderung wirkt nie auf bestehende Packlisten (Spec 0012, D35).

- **Im Code:** `PackingBag`, `packing_bags`; Regeln in `packages/core/src/packing.ts`
- **Nicht verwenden:** Packvorlage, Koffer, Sammlung
- **Abgrenzung:** Die _Packliste_ ist die Kopie für eine Reise.

### Packliste

Die Liste zum Abhaken einer Reise: eine Kopie der angehängten Reisetaschen, gruppiert nach
Tasche, im [Reise-Fenster](#reise-fenster). Packen geht auch ohne Netz (Offline-Warteschlange, „Abhaken gewinnt“);
„Für die Rückreise zurücksetzen“ nimmt alle Haken weg. Wird mit ihrer Reise gelöscht; das Bearbeiten einer Reise ersetzt sie nicht mehr (Spec 0012,
AC-039; Spec 0022).

- **Im Code:** kein eigener Datensatz; alle [Taschen der Packliste](#tasche-der-packliste)
  (`packing_list_bags`) einer Reise mit ihren `packing_items`; Abschnitte `packingSections`
- **Nicht verwenden:** Checkliste, Kofferliste

### Kommende Packliste

Eine Zeile oben auf der Seite „Reisetaschen“ je kommender Reise mit Packliste (früheste zuerst):
Titel, Zeitraum, Packstand („12/30 gepackt“ oder „alles gepackt ✓“), Avatare. Vergangene Reisen
erscheinen nicht; ein Tipp öffnet das [Reise-Fenster](#reise-fenster) (Spec 0022, REQ-013).

- **Im Code:** noch nicht gebaut (Spec 0022)
- **Nicht verwenden:** Packübersicht, Packliste (für die Zeile; die Liste selbst ist die _Packliste_)

### Tasche der Packliste

Eine an eine Reise angehängte Reisetasche: Abschnitt der Packliste mit Name und Mitglied als
Kopie, Reihenfolge und Verweis auf die Herkunftstasche, der leer wird, wenn die Reisetasche gelöscht
wird. „Aus der Packliste entfernen“ löscht sie samt ihren Packstücken (Spec 0012, Entscheidung 2).

- **Im Code:** `PackingListBag`, `packing_list_bags`
- **Nicht verwenden:** Listentasche, Abschnitt (für den Datensatz)
- **Abgrenzung:** Die _Reisetasche_ ist die Vorlage; ihre Änderung wirkt nie auf die Tasche der
  Packliste (D35).

### Reise-Fenster

Das Fenster einer Reise mit Kopf (Titel = Notiz, „beginnt in 12 Tagen“, ⋯), den direkt änderbaren
Feldern Wer?, Von, Bis und Notiz, Fortschritt und [Packliste](#packliste). Öffnet sich über der
aktuellen Seite: aus dem [Reise-Streifen](#reise-streifen), dem Tages-Fenster, der Liste „Reisen“,
der Karte „Reisetasche“ der „Übersicht“ und den [kommenden Packlisten](#kommende-packliste). Am Handy
von unten in voller Höhe, ab 700 px in der Mitte (Spec 0022, REQ-001, REQ-002). Hieß „Urlaubsseite“
und war eine eigene Seite.

- **Im Code:** `TripWindow` (vorher Adresse `/kalender/urlaub/[id]`, `TripScreen`); Kopf `tripHeader`
- **Nicht verwenden:** Urlaubsseite, Reiseseite, Abwesenheitsdetail
- **Abgrenzung:** Das _Tages-Fenster_ zeigt einen Tag, nicht eine Reise.

### Packstück

Eine Zeile einer Reisetasche oder Packliste: Name als Freitext und optionale Anzahl, fest („2×“)
oder je Tag („1 je Tag“, gerechnet mit der Dauer der Reise, erster und letzter Tag
eingeschlossen). In der Packliste zusätzlich „gepackt“ (Spec 0012, D32). Optional steht es in einer
Gruppe mit Untergruppen wie eine Zutat („Kleidung/Warm“, Spec 0163).

- **Im Code:** in der Reisetasche `PackingBagItem`, `packing_bag_items`; in der Packliste
  `PackingItem`, `packing_items` (Anzahl je Tag in `perDay`, ausgerechnet in `quantity`; Verweis auf
  das Packstück der Tasche `bagItemId`, Herkunft `fromBag`, Spec 0022); Gruppe `group`, Spalte
  `item_group` (Spec 0163)
- **Nicht verwenden:** Artikel, Posten, Gegenstand
- **Abgrenzung:** Packstücke sind keine Artikel und kommen nie auf die Einkaufsliste.

### Vorschlag

Eine Änderung, die der Assistent anbietet und die erst nach dem Annehmen ausgeführt wird. Ein
Vorschlag kann aus mehreren Teilen bestehen, die sich einzeln abwählen lassen.

- **Im Code:** `Proposal`, `ai_proposals`
- **Nicht verwenden:** Empfehlung, Aktion

### Vorschlagszeile

Ein Vorschlag, der als gestrichelte Zeile direkt in einer Liste oder im Wochenplan erscheint. Im
Konzept auch „Geisterzeile“ genannt.

- **Im Code:** `GhostRow`

### Planvorschlag

Ein Rezept, das die App beim Planen für einen Abend oder eine Woche anbietet, mit Grund und
Fakten (Spec 0063). Auf dem Gerät berechnet, nie gespeichert, ohne KI; erst ein Tipp plant es ein.
In der Oberfläche „Vorschläge für Donnerstagabend“.

- **Im Code:** `PlanSuggestion`, `slotSuggestions` (plan-suggestions.ts)
- **Nicht verwenden:** Empfehlung, Tipp
- **Abgrenzung:** Ein Vorschlag (`Proposal`) kommt vom Assistenten und ändert etwas Bestehendes.

### Wochenkarte

Das Fenster „Was kochen wir?“ (Spec 0063): eine kurze Auswahl an Gerichten für die freien Abende
einer Woche; die App verteilt, was man antippt.

- **Im Code:** `weekMenu`, `distributeWeek`, `WeekMenuSheet`

### Haushaltsgedächtnis

Was der Assistent über den Haushalt weiß, z. B. „unter der Woche höchstens 30 Minuten“. Sichtbar,
änderbar und löschbar.

- **Im Code:** `HouseholdMemory`, `household_memory`

### Einladung

Die Freigabe einer Google-Adresse für einen Haushalt. Nur eingeladene Adressen können ein Konto
anlegen; Mitglied wird die Person erst, wenn sie die Einladung annimmt (auch bei der ersten
Anmeldung). Eine Einladung lebt nur, solange sie **offen** ist: Annehmen löscht sie, Zurückziehen
auch; einen Zustand „angenommen“ gibt es nicht (Spec 0027, E1). Die Gesamtheit der offenen
Einladungen ist die **Einladungsliste** (ADR-0003: „Allowlist“).

- **Im Code:** `Invitation`, `household_invitations` (ohne `accepted_at`, Spec 0027)
- **Nicht verwenden:** Whitelist, Freischaltung, angenommene Einladung

### Konto

Der Zugang einer Person mit ihrer Google-Adresse, samt Profil. „Konto löschen“ (Spec 0222) entfernt
ihn mit allen persönlichen Daten; Haushalte ohne andere Mitglieder gehen mit.

- **Im Code:** `auth.users`, `profiles`, `delete_account`, `AccountDeletionPlan`
- **Nicht verwenden:** Account, Benutzerkonto
- **Abgrenzung:** „Haushalt verlassen“ behält das Konto.

### Testkonto

Ein Konto mit E-Mail und Passwort, das es nur in der lokalen Entwicklungsumgebung gibt, damit
automatische Tests ohne Google anmelden können. In Produktion abgeschaltet.

- **Im Code:** `devLogin`, `TEST_ACCOUNTS`

### Lokaler Speicher

Die Kopie aller Daten der eigenen Haushalte auf dem Gerät. Die Oberfläche liest nur daraus; der
[Sync](#sync) hält ihn aktuell. Wegwerfbar: Bei einer neuen Speicher-Version wird er neu geladen.

- **Im Code:** `SyncCache` (`packages/core/src/sync-delta.ts`), `cache`
- **Nicht verwenden:** Offline-Datenbank, Store (für den Gerätespeicher)

### Laden-Warteschlange

Alter Name der [Offline-Warteschlange](#offline-warteschlange) (bis Spec 0111, ADR-0024).

- **Nicht verwenden:** Laden-Warteschlange, Abhak-Warteschlange (alte Namen)

### Überlagerung

Was die App anzeigt, solange Änderungen noch nicht vom Server bestätigt sind: die Serverzeilen
plus Offline-Warteschlange plus ausstehende Änderungssätze (ADR-0011). Lehnt der Server ab, fällt
die Änderung aus der Überlagerung und die Anzeige springt zurück.

- **Im Code:** `Changeset` (`packages/core/src/sync-overlay.ts`), `visibleTables`
- **Nicht verwenden:** Optimistic Update (außer in technischen Docs)

### Aktivität

Eine Unternehmung, die der Haushalt plant und nachhält, z. B. Eislaufen oder Bouldern. Hat Name,
Beschreibung, Foto, [Webseite](#webseite) und optional einen Ort; steht im Wochenplan in einer
Tageszeit, mit Zusatz in Klammern, z. B. „Eislaufen (Hohenschönhausen)“, und optional mit
[Uhrzeit](#uhrzeit-eintrag). Alle Aktivitäten stehen auf der Seite „Aktivitäten“ unter „Verwalten“
(Adresse `/aktivitaeten`, kein Berg-Symbol im Kalender mehr; Spec 0024, REQ-009).

- **Im Code:** `Activity`, `activities`; Planeintrag `kind: 'activity'`
- **Nicht verwenden:** Event, Termin, Freizeit (als Begriff für den Eintrag); „Sammlung
  ‚Aktivitäten‘“ (so heißt die Seite in Spec 0004)
- **Abgrenzung:** Die Adressen `/kalender/aktivitaeten` und `/kalender/aktivitaet/<id>` (Spec 0010)
  entfallen.

### Webseite

Die optionale Internetadresse eines Restaurants oder einer Aktivität (http oder https), in der
Oberfläche „Webseite“. Geprüft nach einer gemeinsamen Regel, nie abgerufen (Spec 0024, REQ-003; Spec
0023, REQ-009).

- **Im Code:** `websiteUrl`, Spalte `website_url` an `restaurants` und `activities`; Prüfung
  `private.is_web_url`
- **Nicht verwenden:** Homepage, Link (die „Links“ am Rezept sind ein eigenes Feld, `recipes.links`),
  Karten-Link (der führt zur Karten-App)

### Verwalten

Die Gruppe der Seiten, die den Haushalt verwalten, in drei Blöcken: Planen (Aktivitäten,
Reisetaschen, Reisen), Einkaufen (Artikel, Märkte & Bereiche), Haushalt (Haushalt &
Mitglieder, Feedback). Am Desktop immer sichtbar in der Seitenleiste, auf dem Handy hinter ⊞ im Kopf
jeder Tab-Startseite (Spec 0005, D2, D30).

- **Im Code (vorläufig):** Adresse `/verwalten` (Handy-Seite)
- **Nicht verwenden:** Mehr, Admin, Stammdaten (für die Gruppe)
- **Abgrenzung:** Persönliches steht in den _Einstellungen_.

### Einstellungen

Die persönlichen Einstellungen hinter dem Avatar: Profil, Darstellung, KI, Abmelden (die Seite
„Benachrichtigungen“ von Spec 0013 ist mit Spec 0051 entfallen). Alles, was den Haushalt betrifft, steht unter „Verwalten“ (Spec
0005, D28).

- **Im Code:** Adresse `/einstellungen`
- **Nicht verwenden:** Profil (für die ganze Seite), Optionen
- **Abgrenzung:** Haushalte, Mitglieder, Einladungen, Märkte, Feedback und Reisen gehören zu
  _Verwalten_.

### Sammel-Fenster

Die 2 Sekunden nach dem letzten Tipp beim Abhaken (D3): Ein Haken streicht durch und lässt die Zeile
stehen, nochmal tippen nimmt ihn ohne Hinweis zurück; erst wenn das Fenster abläuft, gleiten alle
abgehakten Zeilen gemeinsam weg. Wann gespeichert wird, legt der Bildschirm fest: Einkaufsposten
und Packstücke sofort beim Tipp (Spec 0006; Spec 0012, Offene Frage 3), Aufgaben erst beim Ablauf
(Spec 0011); Spec 0005, REQ-005.

- **Im Code:** `useCheckWindow` mit `RowTransition` in `packages/ui`; die 2 Sekunden stehen an
  genau einer Stelle, `CHECK_WINDOW_MS`
- **Nicht verwenden:** Verzögerung, Debounce (außer im Code), Rückgängig-Fenster
- **Abgrenzung:** Im Vorratscheck ist der Haken eine Auswahl, kein Abhaken.

### Mitteilung

Was für die angemeldete Person gerade ansteht, an der Glocke oben gezählt (roter Kreis mit Zahl,
ab 10 „9+“) und im Fenster „Mitteilungen“ gelistet (Spec 0051): fällige Erinnerungen an Einträgen,
Aufgaben mit Uhrzeit ab der Uhrzeit für wer dran ist, heutiger Vorlauf, „Du kochst“ heute,
Aktivitäten ab 19 Uhr am Vortag, die [Vorwarnung](#vorwarnung) an Aufgaben und am Vorabend einer
Reise ab 18 Uhr „Morgen geht's los · 12 von 30 gepackt“ (Spec 0059). Sport hat eine eigene Glocke
(Spec 0141) mit den Sport-Mitteilungen: einmal im Monat „Gewicht nachtragen?“ (Spec 0133), ein
eigenes oder gemeinsames [Ziel](#ziel-sport) „Erreicht am 12.2.“ (7 Tage lang) und „Läuft bald ab“ (die
letzten 7 Tage eines Ziels ab 28 Tagen Dauer); jeder Bereich zeigt nur seine. Entsteht auf dem Gerät
aus dem lokalen Speicher; während einer eigenen Reise gibt es keine. Ein Tipp öffnet den Eintrag, die
Aufgabe, die Reise, das Fenster „Gewicht eintragen“ oder die Seite „Ziele“.

- **Im Code:** `Notice`, `dueNotices` (Zuhause, core `notices.ts`), `sportNotices` (Sport, core
  `sport/notices.ts`), Arten `NoticeKind` (`goalReached`, `goalEnding` in Sport); Glocke
  `NoticeBell` und `SportNoticeBell` (`features/notices`), Zähler `WithBadge`
- **Nicht verwenden:** Benachrichtigung, Push, Notification (in der Oberfläche)

### Vorwarnung

Wie viele Tage vor dem Termin einer Aufgabe sie schon in der Glocke steht („Keine“, „3 Tage“,
„1 Woche“, „2 Wochen“, „1 Monat“), z. B. „Handyvertrag kündigen · fällig in 18 Tagen“; nur bei
festem Termin (nicht „Flexibel“, nicht „Bei Bedarf“), bis einschließlich des Termins (Spec 0059).

- **Im Code:** `chores.notice_days_before`, `Chore.noticeDaysBefore`; Mitteilungsart `deadline`
- **Abgrenzung:** Nicht der [Vorlauf](#vorlauf) eines Rezepts und nicht die
  [Erinnerung](#erinnerung) an einem Planeintrag.
- **Nicht verwenden:** Frist (als Feldname), Deadline (in der Oberfläche)

### In meinen Kalender

Ein Termin der App (Planeintrag mit Tag, Termin einer Serie, Reise, Aufgabe mit Termin) als Kopie
im eigenen Kalender: „Als Datei (.ics)“ für iPhone, Mac und Outlook oder „In Google Kalender“ als
Link (Spec 0059). Änderungen in der App kommen nicht mit; ein Abo gibt es nicht.

- **Im Code:** core `calendar-export.ts` (`toICalendar`, `googleCalendarUrl`), App `AddToCalendar`
- **Nicht verwenden:** Export, Sync, Abo, Kalender-Feed

### Bestätigen (Mitteilung)

Eine Mitteilung als gesehen markieren („✓“) oder alle auf einmal („Alle bestätigen“); sie
verschwindet dann auf allen Geräten der Person. Online (Spec 0051). Gespeichert wird nur der
Schlüssel `<art>:<id>[:<zusatz>]:<tag>`; Bestätigungen von Tagen vor mehr als 14 Tagen fallen weg.

- **Im Code:** `acknowledgeNotices`, RPC `acknowledge_notices`, Spalte
  `notification_settings.acknowledged_notices` (`NotificationSettings.acknowledgedNotices`)
- **Nicht verwenden:** Gelesen, Erledigt (das ist Abhaken einer Aufgabe), Wegklicken

### Entfallen mit Spec 0051

_Tagesüberblick_, _Benachrichtigungs-Einstellungen_, _Push-Abo_, _Zustell-Protokoll_,
_Zeitplaner_, _Takt_ und _Probe_ gehörten zu Web Push (Spec 0013, ADR-0014) und sind mit ADR-0017
entfernt. Die Tabelle `notification_settings` bleibt als Zeile der [Bestätigungen](#bestätigen-mitteilung).

### Uhrzeit (Aufgabe)

Die optionale Uhrzeit einer Aufgabe, ab der am Fälligkeitstag eine Mitteilung erinnert, wer dran
ist („Müll rausbringen · 19:00“, Spec 0051). In 5-Minuten-Schritten, Ortszeit des Haushalts; ✕ entfernt sie (Spec 0013,
D42). Rezepte und Sammlungen haben keine Uhrzeit; Restaurants und Aktivitäten haben die _Uhrzeit
(Eintrag)_. Mit dem Schalter „Erinnern“ je Aufgabe (Spec 0027, REQ-009) lässt sich die Erinnerung
ausschalten; die Uhrzeit wird dann nur angezeigt.

- **Im Code:** `Chore.dueTime` (`TimeOfDay`, „HH:MM“), `chores.due_time`; Schalter
  „Erinnern“ `chores.remind_at_due_time` (Spec 0027); anzeigen mit `withTime`/`formatTime`, wählen mit
  `TimeField` (Auswahl „Stunde“/„Minute“, Spec 0027, REQ-007)
- **Nicht verwenden:** Termin, Deadline, Fälligkeitszeit

### Produktion

Die Umgebung, in der die Haushalte die App mit echten Daten nutzen: die Static Web App
„Produktion“ und das bestehende Supabase-Projekt (Frankfurt). Ändert sich nur über die
Veröffentlichung aus `main`; nie Seed, nie Reset, keine Testkonten (Spec 0014, ADR-0015).

- **Im Code:** GitHub-Umgebung `production`, Variablen `PRODUCTION_*`, Static Web App
  `swa-housekeeping-app-prd`, Abschnitt `[remotes.production]` in `supabase/config.toml`
- **Nicht verwenden:** Live, Prod, Live-System
- **Abgrenzung:** _Lokal_ ist die Entwicklungsumgebung in Docker mit Seed und Testkonten; die
  _Vorschau_ hat nur Beispieldaten.
- **Siehe auch:** [Vorschau](#vorschau), [Veröffentlichung](#veröffentlichung)

### Vorschau

Die eine Umgebung, die immer den neuesten Stand von `develop` zeigt, zum Ausprobieren auf dem Handy
vor der Freigabe: eigene Static Web App und eigenes Supabase-Projekt, bei jedem Vorschau-Lauf neu
aufgesetzt mit Beispieldaten ohne Testkonten, Anmeldung nur mit Google und Einladung
(Spec 0014). Feature-Zweige und PRs haben keine eigene Vorschau.

- **Im Code:** GitHub-Umgebung `preview`, Variablen `PREVIEW_*`, Workflow `preview.yml`, Static
  Web App `swa-housekeeping-app-preview`, `supabase/preview-seed.sql`, App-Version `vorschau`
- **Nicht verwenden:** Staging, Testumgebung, Preview (in deutschen Texten), PR-Vorschau
- **Abgrenzung:** Die _Vorschau_ ist keine Veröffentlichung; ihre Daten sind wegwerfbar.

### Veröffentlichung

Ein Stand von `main`, der mit Versionsnummer ausgeliefert ist: Checks, Sicherung, Supabase
ausliefern, Web ausliefern, Prüfung von außen, dann Git-Tag `v<Version>` und GitHub-Veröffentlichung
mit Änderungsliste. Entsteht nach jeder Release-PR und jedem Hotfix, außer wenn sich seit dem
letzten Tag nur Doku geändert hat (Spec 0014, REQ-005).

- **Im Code:** Workflow `release.yml`, Tag `v<Version>`, `scripts/release/` (vorläufig)
- **Nicht verwenden:** Release (in deutschen Texten, außer „Release-PR“), Deployment (für das
  Ganze), Rollout
- **Abgrenzung:** _Ausliefern_ ist ein einzelner Schritt darin („Web ausliefern“, „Supabase
  ausliefern“) und kommt auch in der Vorschau vor; eine _Veröffentlichung_ gibt es nur in Produktion.

### Release-PR

Die PR von `develop` nach `main`, Titel „chore: Veröffentlichung“, zusammengeführt per
Merge-Commit. Sie ist die einzige Freigabe für Produktion; ihr Zusammenführen startet die
Veröffentlichung (Spec 0014, AC-066). Sie selbst steht nicht in der Änderungsliste.

- **Im Code:** kein eigener Bezeichner; PR mit Kopf `develop` und Basis `main`
- **Nicht verwenden:** Freigabe-PR, Deploy-PR, Merge-Request

### Hotfix

Eine dringende Korrektur, die an `develop` vorbei nach `main` geht: Zweig `hotfix/<slug>` von
`main`, PR nach `main` mit Titel `fix: …`, Merge-Commit. Danach folgen Veröffentlichung und
Rückführung (Spec 0014, AC-067, AC-072).

- **Im Code:** Zweigpräfix `hotfix/`
- **Nicht verwenden:** Bugfix-Release, Patch, Notfall-Release
- **Abgrenzung:** Ein Zweig `fix/…` ist eine normale Korrektur und geht nach `develop`.
- **Siehe auch:** [Rückführung](#rückführung)

### Rückführung

Das Zurückbringen von `main` nach `develop` nach einem Hotfix: Die Pipeline legt den Zweig
`chore/rueckfuehrung-v<Version>` vom Stand von `main` an, öffnet die PR „chore: main nach develop
zurückführen“ und führt sie bei grünen Checks per Merge-Commit zusammen; bei Konflikt bleibt sie
offen (Spec 0014, AC-067, AC-068).

- **Im Code:** Job `rueckfuehrung` in `release.yml`, Zweig `chore/rueckfuehrung-v<Version>`
  (vorläufig)
- **Nicht verwenden:** Back-Merge, Rück-Merge, Sync (meint den Delta-Abgleich, siehe [Sync](#sync))

### App-Version

Die Versionsnummer einer Veröffentlichung im Format `JJJJ.M.N`: Jahr, Monat ohne führende Null
(Berliner Zeit), laufende Nummer im Monat ab 1, z. B. `2026.12.4`. Die App zeigt sie ganz unten in
den Einstellungen; das Web nennt die ausgelieferte in `/version.json`. Lokal heißt sie `dev`, in der
Vorschau `vorschau` (Spec 0014, ADR-0015).

- **Im Code (vorläufig):** `EXPO_PUBLIC_APP_VERSION`, `/version.json`; `parseAppVersion`,
  `compareAppVersions`, `nextAppVersion`, `appVersionState` in `packages/core/src/app-version.ts`
- **Nicht verwenden:** Build-Nummer, Release-Nummer, Versionscode (der ist nur für Android)
- **Abgrenzung:** Die _Speicher-Version_ (`CACHE_VERSION`) gehört zum lokalen Speicher, nicht zur
  App; sie ändert sich nur, wenn sich dessen Form ändert.
- **Siehe auch:** [Mindestversion](#mindestversion)

### Mindestversion

Die älteste App-Version, die noch mit dem Server arbeiten darf. Sie steigt nur mit einer
Rückbau-Migration (contract) und nie über die zuletzt veröffentlichte Version. Liegt die App
darunter, steht „Diese Version wird nicht mehr unterstützt“; Lesen und Abhaken gehen weiter,
Bearbeiten ist gesperrt, die Offline-Warteschlange wartet. Die App liest sie nur online (Spec 0014,
AC-025, ADR-0015).

- **Im Code:** SQL-Funktion `public.min_app_version()`; Migrationskopf
  `-- contract: <Begründung>; min_app_version: <Version>`; Zustand `nicht-unterstuetzt` von
  `appVersionState` (vorläufig)
- **Nicht verwenden:** Pflicht-Update, Force-Update, Mindest-Build

### Sicherung

Die nächtliche, mit `age` verschlüsselte Kopie von Datenbank (Rollen, Schema, Daten) und allen
Fotos im Azure-Storage-Konto (ohne Rezeptvideos, Spec 0048), mit einer Begleitdatei ohne Daten (Zeilen je Tabelle, Fotoanzahl,
Prüfsumme). Zusätzlich vor jeder Veröffentlichung. 30 Tage unveränderlich; tägliche bleiben 30
Tage, die vom Monatsersten 12 Monate (Spec 0014, REQ-009).

- **Im Code:** Workflow `backup.yml`, GitHub-Umgebung `backup`, Container `backups` mit den Pfaden
  `daily/`, `monthly/`, `release/`, Begleitdatei `manifest.json` (vorläufig)
- **Nicht verwenden:** Backup (in deutschen Texten), Snapshot, Dump (meint nur den Datenbank-Teil)
- **Siehe auch:** [Wiederherstellungstest](#wiederherstellungstest)

### Wiederherstellungstest

Die monatliche Probe, ob sich die neueste Sicherung einspielen lässt: entschlüsseln, in eine
Wegwerf-Datenbank im Runner einspielen, mit der Begleitdatei vergleichen. Rot bei der ersten
Abweichung oder wenn die neueste Sicherung älter als 36 Stunden ist (Spec 0014, AC-056).

- **Im Code:** Workflow `restore-test.yml`, GitHub-Umgebung `restore-test`,
  `scripts/backup/compare.mjs` (vorläufig)
- **Nicht verwenden:** Restore-Probe, Backup-Test
- **Abgrenzung:** _Wiederherstellen im Notfall_ ist ein Handschritt und immer Enricos Entscheidung;
  der Test berührt Produktion nie.

### Native App

Die App aus derselben Codebasis als installierte iPhone- bzw. Android-App, im Unterschied zur
Web-App im Browser und zur PWA auf dem Home-Bildschirm. Anmeldung mit dem Google-Dialog des
Systems, Sitzung im sicheren Speicher, lokaler Speicher dauerhaft auf dem Gerät (Spec 0015,
Entwurf).

- **Im Code:** `Platform.OS !== 'web'` (vorläufig)
- **Nicht verwenden:** Mobile App (meint auch die PWA), Handy-App, Native (allein)
- **Abgrenzung:** Die _PWA_ ist die Web-App vom Home-Bildschirm; sie ist keine native App, auch
  wenn ihr Gerätename „App“ enthält.

### Development Build

Eine native App mit Entwicklungswerkzeugen, gebaut für den Emulator, Simulator oder ein eigenes
Gerät, gegen die lokale Supabase. Anders als Expo Go enthält sie alle nativen Module der App, also
auch die Google-Anmeldung (Spec 0015).

- **Im Code:** EAS-Profil `development` (vorläufig)
- **Nicht verwenden:** Debug-App, Dev-Client (allein), Testversion
- **Abgrenzung:** _Expo Go_ ist die allgemeine Expo-App ohne die eigenen nativen Module; dort gibt
  es keine Google-Anmeldung.

### Nativer Fingerabdruck

Eine Prüfsumme über alles Native einer App-Version (native Module, Konfiguration). Gleicher
Fingerabdruck heißt: Ein Over-the-Air-Update passt; geänderter heißt: Die Veröffentlichung baut
eine neue App (Spec 0015, AC-047, AC-048).

- **Im Code:** `runtimeVersion` mit der Regel `fingerprint` von `expo-updates` (vorläufig)
- **Nicht verwenden:** Build-Hash, native Version, Laufzeit (allein)
- **Abgrenzung:** Die _App-Version_ (`JJJJ.M.N`) zählt jede Veröffentlichung; der Fingerabdruck
  ändert sich nur mit nativen Änderungen.

### Over-the-Air-Update

Neuer JavaScript-Stand einer Veröffentlichung, den eine installierte native App mit passendem
nativem Fingerabdruck selbst lädt, ohne neue App zu installieren. Kanal `production`; nur die
Veröffentlichung aus `main` liefert es aus (Spec 0015, REQ-009).

- **Im Code:** `expo-updates`, EAS Update, Kanal `production` (vorläufig)
- **Nicht verwenden:** OTA (in deutschen Texten), Hot-Update, Live-Update, Patch
- **Abgrenzung:** Eine _neue App_ (APK) braucht es nur bei geändertem nativem Fingerabdruck.

### Interne Verteilung

Der Weg, auf dem die Android-App ohne Store auf die Handys kommt: EAS baut eine signierte APK und
gibt einen Installations-Link, den die GitHub-Veröffentlichung nennt (Spec 0015, REQ-010,
Annahme).

- **Im Code:** EAS-Profil `production` mit `distribution: internal` (vorläufig)
- **Nicht verwenden:** Sideload (in deutschen Texten), Beta, Testkanal (meint die Play Console)
- **Abgrenzung:** Der _interne Testkanal der Play Console_ ist ein anderer Weg (Spec 0015, Offene
  Frage 4 B).

### Gibt es das schon?

Die Frage vor dem Anlegen eines Rezepts, Restaurants oder einer Aktivität, deren Name oder Website einem vorhandenen
Eintrag gleicht (Spec 0076, REQ-008): „Öffnen“, „Trotzdem anlegen“ oder „Abbrechen“. Nur ein Hinweis, kein Verbot.

- **Im Code:** `similarEntries`, `createUnlessKnown`
- **Nicht verwenden:** Duplikatprüfung, Dublette

### Websuche

Das Suchen eines Rezepts, Restaurants oder einer Aktivität im Web aus „Mit KI ausfüllen“ bzw. „Im
Web suchen“ (Spec 0049): 3 bis 5 Treffer als Karten, eine Vorschau, „Übernehmen“. Nichts wird
gespeichert, bevor die Person „Speichern“ tippt.

- **Im Code:** `webSearchAsync`, `web-search` (Edge Function), `WebResult`
- **Nicht verwenden:** Google-Suche, Internetsuche, KI-Suche (das ist die Suche in den eigenen
  Rezepten, Spec 0003)

### Einbettung

Der Vektor, der die Bedeutung eines Rezepts, Restaurants oder einer Aktivität für die Suche des KI-Agenten festhält (Spec 0078,
ADR-0022). Reine Ableitung aus dem Text des Eintrags; veraltet, sobald sich der Text ändert, dann wird sie „nachgezogen“.
In der App heißt das „in der Suche“ oder „wird vorbereitet“.

- **Im Code:** `private.search_embeddings`, `search-embeddings` (Edge Function), `catchUpEmbeddings`, `SearchIndexReply`
- **Nicht verwenden:** Index, Embedding (in der Oberfläche)

### KI-Agent

Die eigene Seite „Agent“ (Spec 0066; seit Spec 0067 der Housekeeping-Agent): Nachricht, Badges,
Anhänge, Ort, Antwort mit Schrittzeilen, Text und Vorschlagskarten. Geöffnet in „Normal“ über
⊞ Verwalten → „Agent“ oder ✨ im Kopf von „Restaurants“ und „Aktivitäten“ (mit dem Badge
„Ausgehen“), in den Ansichten „KI Mitte“ und „KI rechts“ als Tab. Dahinter steht ein Foundry-Agent mit Websuche und
den Lese-Werkzeugen der Haushaltsdaten (`household-agent` in `foundry/agents/`, je Umgebung
`household-agent-local`, `-preview`, `-prod`; ADR-0019, ADR-0020).

- **Im Code:** `AgentScreen`, `ai-agent` (Edge Function), `household-agent` (Foundry),
  `agent-tools.ts` (Werkzeuge), `features.aiAgent`
- **Nicht verwenden:** KI-Chat (Name des PoC), Assistent (das ist Spec 0003), Chatbot

### Slash-Suche

Suche im Web aus dem KI-Agenten ohne Modelllauf (Spec 0069, REQ-005): `/rezept-suche`, `/restaurant-suche`,
`/aktivität-suche`. Der Agent erfährt davon nur durch eine Notiz im Kontext der nächsten Nachricht.

- **Im Code:** `AGENT_SEARCHES`, `AgentSearchNote`, `useChatSearches`
- **Nicht verwenden:** Agent-Suche, Badge (für die Suche)

### Badge (Agent)

Ein Hinweis an den Agenten in der Eingabe: „Rezepte“, „Ausgehen“, „Planen“, „Einkaufen“,
„Haushalt“. Gesetzt über die drei Vorschläge der Startseite oder das Slash-Menü („/re“), als Chip
„/Rezepte“ mit ✕ im Feld, kein Freitext; die Rücktaste direkt dahinter löscht ihn ganz. Er bleibt für
den Chat gewählt, bis man ihn entfernt (Spec 0075, REQ-008). Mehrere je Nachricht. Keine
Sperre: Passt die Frage nicht dazu, folgt der Agent der Frage (Spec 0067).

- **Im Code:** `AgentBadgeSlug`, `AGENT_BADGES`, `badges` im Sendeauftrag
- **Nicht verwenden:** Agent (für den Badge), Modus, Tag, Schlagwort

### Sammelkarte (Agent)

Die Karte eines Vorschlags des Agenten (Spec 0067, REQ-009): je Eintrag eine Zeile aus den Daten des
Haushalts mit Häkchen, darunter „n übernehmen“ und danach „Rückgängig“. Jeder Eintrag läuft über
einen Befehl der App; Löschen hat einen eigenen Knopf mit Rückfrage. Der Agent selbst schreibt nie.
Seit Spec 0069 (REQ-006) ändert ein Eintrag beliebige Felder oder legt mit Feldern neu an; eine lange Karte zeigt
die ersten zwölf Zeilen und „Alle n zeigen“. Seit Spec 0128 öffnet die Änderung eines vorhandenen Eintrags den
echten Bearbeiten-Dialog seiner Art mit dem Titel „Vorschlag prüfen“ und oben „Der Agent ändert“ (eine Zeile:
„Prüfen und ändern“, mehrere: „Ändern“ je Zeile); gespeichert wird mit „Speichern“ des Dialogs, ein Rezept auf
seiner Seite im Bearbeiten-Modus. Herz und eigene Sterne bleiben Zeilen der Karte.

- **Im Code:** `propose_actions`, `propose_changes`, `CHANGE_FIELDS`, `resolveChange`, `AgentProposal`, `AgentAction`, `resolveAction`,
  `runAgentCommand`, `AgentProposalCard`, `changeSeed`, `AgentChangeDialog`, `ChangeProposal`
- **Nicht verwenden:** Auftrag, Befehl (für den Vorschlag), Batch

### Entwurfskarte (Agent)

Die Karte eines Kalender-Entwurfs des Agenten (Spec 0123): je Entwurf eine Zeile mit Ziel, Tag, Zeiten und
Status („verknüpft“, „neu“, offene Probleme). Eine Zeile öffnet mit „Prüfen und einplanen“ (neues Ziel: „Prüfen
und anlegen“) den echten Dialog „Hinzufügen“ mit dem Titel „Vorschlag prüfen“; mehrere fehlerfreie Zeilen gehen
mit „n übernehmen“, jede Zeile hat „Ändern“. Ein Entwurf ist kein Schreibweg: gespeichert wird nur über den
Dialog bzw. dieselben Befehle. Eine neue Aktivität oder ein neues Restaurant hängt per Verweis (`ref`) am
Kalender-Entwurf.

- **Im Code:** `propose_drafts`, `CalendarEntryDraftSchema`, `checkCalendarDraft`, `resolveDrafts`,
  `calendarDraftSeed`, `AgentDraftCard`, Fähigkeit `drafts`
- **Nicht verwenden:** Plan-Zeile (das ist die alte Sammelkarte), Vorlage, Formularvorschlag

### Ansicht (Standard / KI Mitte / KI rechts)

Die Wahl je Person unter Einstellungen → Darstellung (Spec 0067, 0069): „Standard“ mit „Haushalt“
in der Tab-Leiste; „KI Mitte“ mit dem Agent in der Mitte, „KI rechts“ mit ihm am rechten Ende.
Der Zusatz nennt den Bereich, der in der Leiste bleibt („KI Mitte · Liste“: „Haushalt“ steht im
⊞-Menü; „· Haushalt“: „Liste“ steht dort). Spec 0187 ersetzt die Wörter „AI First 1/2“ und
„AI Second 1/2“.

- **Im Code:** `AppView` (`'normal' | 'ai_first' | 'ai_first_2' | 'ai_second_1' | 'ai_second_2'`),
  `notification_settings.app_view`, `set_app_view`, `useAppView`
- **Nicht verwenden:** Modus, Layout, Theme (das ist das Erscheinungsbild), AI First, AI Second,
  KI zuerst

### Recherche-Chat

Ein Gespräch mit dem KI-Agent: Titel (Titel der ersten Karten oder Anfang der ersten Nachricht),
Ort, wer ihn gestartet hat. Gehört dem Haushalt, alle Mitglieder sehen und setzen ihn fort. Der
Inhalt liegt nur in Foundry; bei uns steht nur der Verweis. Im „Verlauf“ der Seite.

- **Im Code:** `AiChat`, `ai_chats`, `useAiChats`, `sendAgentMessage`, `loadAgentChat`,
  `deleteAgentChat`
- **Nicht verwenden:** Konversation (außer für die Foundry-Conversation), Recherche (allein), Thread

### Übergabe (Agent)

Was ein langer Recherche-Chat dem neuen Chat mitgibt, in dem er weitergeht („im neuen Chat
weitermachen“): Aufgabe und Stand, die festen Anweisungen der Person in ihrem Wortlaut, was angelegt
ist (aus der App) und was offen ist. Steht als einklappbare Karte oben im neuen Chat und lässt sich bis
zur ersten Nachricht ändern (Spec 0075, REQ-018).

- **Im Code:** `AgentHandover`, `continueInNewChat`, `HandoverCard`, `action: 'handover'`
- **Nicht verwenden:** Zusammenfassung (das ist nur „Aufgabe und Stand“), Kontext, Verdichten

### App-Hinweis (Agent)

Eine Nachricht der App an den KI-Agent, nicht der Person: die Übergabe, „geht im neuen Chat weiter“,
die Bitte um eine fehlende Karte, eine vom Schutzfilter zurückgehaltene Seite. Steht in
`[APP-HINWEIS] … [/APP-HINWEIS]`; nur ihr folgt der Agent. Der `[KONTEXT]`-Block informiert nur. Beide
Marken werden aus Seiten und Werkzeug-Ergebnissen entfernt (Security-Check Gruppe 3).

- **Im Code:** `APP_NOTE`, `isAppText`, `dataOnly`, `dataOnlyOutput`
- **Nicht verwenden:** Kontext (das ist der `[KONTEXT]`-Block), Systemnachricht

### Vorschlagskarte

Ein Ort, den der KI-Agent vorschlägt, als Karte im Karussell unter der Antwort: Foto, Name, Sterne,
Preis, Art, Öffnungsstatus, warum er passt, Google Maps, Webseite und „Speichern“; gespeichert mit
Herz und ⋯ eines eigenen Eintrags, auch als Zeile einer Liste (Spec 0069). Sterne, Foto und
Maps-Link kommen aus der Google-Suche (Serper), nie vom Agent. „Speichern“ legt ein Restaurant oder
eine Aktivität an.

- **Im Code:** `AgentCard`, `PlaceCard`, `show_suggestions` (Funktion des Agents),
  `enrichmentFromHits`
- **Nicht verwenden:** Treffer (das ist die Websuche), Ergebniskarte

### Umfrage (Agent)

Rückfragen des Agents zum Antippen: höchstens 5 Fragen mit einer oder mehreren Antworten und eigener Angabe. „Absenden“
schickt die Antworten als Nachricht; danach zeigt die Karte sie nur noch (Spec 0069, REQ-027).

- **Im Code:** `AgentSurvey`, `show_survey`, `AgentSurveyCard`
- **Nicht verwenden:** Formular, Fragebogen, Quiz

### Rezeptentwurf (Agent)

Ein neues Rezept, das der Agent als Karte vorschlägt; „Prüfen und anlegen“ öffnet es im
Bearbeitungsmodus der Rezeptseite, erst „Speichern“ legt es an (Spec 0067). Seit Spec 0124 entsteht er
aus dem Gericht, seinen **Bestandteilen** (Basis, Belag, Beilage …), Varianten, den im Chat
vereinbarten **Vorgaben** und Rezepten des Haushalts, die er genau übernimmt. Was der Entwurf annimmt
oder nicht prüfen konnte, sagt der Agent danach im Text, nicht in den Notizen des Rezepts.

- **Im Code:** `draft_recipe`, `DraftArgs` (`dish`, `components`, `variants`, `constraints`,
  `use_recipes`), `AgentRecipeDraftSchema` (`assumptions`, `unverified`), `AgentRecipeDraftCard`
- **Nicht verwenden:** Auftrag (für die Karte), Sammlung (für ein Gericht aus mehreren Rezepten)

### Bezugspunkt (KI-Agent)

Wo der KI-Agent sucht: der aktuelle Standort des Geräts (Standard), ein gewählter Ort (Adresse oder
Google-Maps-Link), eine Reise (ihre Notiz) oder ein Ort von „Zuletzt“, mit dem Umkreis „Zu Fuß“,
„Öffis“, „Auto“ oder „Ganze Stadt“. Geht nur mit der Nachricht an den Agent; gespeichert wird nur
die Bezeichnung am Chat.

- **Im Code:** `AgentPlace`, `AGENT_RADII`, `contextBlock` (`[KONTEXT]`-Block), `placeChipLabel`
- **Nicht verwenden:** Pin, Standort (allein, für einen gewählten Ort)

### Prompt (Reiter)

Der Reiter von „Mit KI ausfüllen“ neben „Websuche“ (früher „Eigene Angaben“, Spec 0055): ein Wunsch
in eigenen Worten, Links und Fotos; beim Bearbeiten geht das Rezept mit, auf Wunsch mit einer
Websuche als Hintergrund. Unter der Änderungsansicht bessert „Was soll noch anders sein?“ den
Vorschlag nach.

- **Im Code:** `AiFillTab` `'prompt'`, `AiFillFields`, `RecipeDraftRequest.current`, `webQuery`
- **Nicht verwenden:** Eigene Angaben, Chat

### Gespeicherter Prompt

Ein Text für den KI-Agenten, unter einem Titel gespeichert, für den ganzen Haushalt (Spec 0101). Über
„+“ im Eingabefeld → „Prompts“; ein Tipp setzt den Text ins Eingabefeld, gesendet wird nichts. Alle im
Haushalt dürfen jeden anlegen, bearbeiten und löschen; der Autor bleibt. „Als Prompt speichern“ an
einer eigenen Nachricht legt einen aus ihrem Text an.

- **Im Code:** `SavedPrompt`, `saved_prompts`, `useSavedPrompts`, `createSavedPrompt`,
  `insertSavedPrompt`, `SavedPromptsSheet`
- **Nicht verwenden:** Vorlage, Textbaustein, Favorit
- **Abgrenzung:** Der Reiter _Prompt_ von „Mit KI ausfüllen“ ist ein einmaliger Wunsch, nichts
  Gespeichertes.

### Angepinnter Prompt

Ein gespeicherter Prompt, den ein Mitglied über ⋯ „Anpinnen“ für sich oben in der Prompt-Liste hält
(Spec 0146): in jedem Filter vor den anderen, der zuletzt angepinnte zuerst, mit Pin-Zeichen. Nur für
die Person, die ihn angepinnt hat; „Nicht mehr anpinnen“ nimmt ihn zurück.

- **Im Code:** `SavedPrompt.pins`, `saved_prompt_pins`, `set_saved_prompt_pin`, `toggleSavedPromptPin`,
  `isSavedPromptPinned`
- **Nicht verwenden:** Favorit, Lesezeichen, oben halten

### Änderungsansicht

Was ein Vorschlag (Websuche oder KI-Entwurf) an einem vorhandenen Eintrag ändern würde: neue,
geänderte und entfernte Felder und Zeilen, jede mit ihrem Wort und einzeln zurückzunehmen
(Spec 0049).

- **Im Code:** `ChangeProposal`, `ProposalSheet`, `recipeProposal`, `placeProposal`
- **Nicht verwenden:** Diff, Vergleich, Änderungsprotokoll

### Mit KI ändern

✨ auf der lesenden Rezeptseite (Spec 0062): ein Wunsch („Prompt“, mit „Web“ und „Bild“) oder ein
Rezept aus der Websuche führt in die Änderungsansicht; dort speichert „Übernehmen“ sofort, mit
„Rückgängig“. „Mit KI ausfüllen“ heißt der Weg im Bearbeitungsmodus, dessen „Übernehmen“ erst den
Bearbeitungsmodus füllt.

- **Im Code:** `AiChangeButton`, `AiFillSheet` mit `entry: 'page'`, `PageEditor.apply`,
  `revertPageDraft`
- **Nicht verwenden:** KI-Bearbeiten, Assistent (das ist „Anpassen“, Spec 0003)

### Sport

Der Teil der App für Training: Seiten unter `/sport/**`, eigene Navigation, Theme [Volt](#volt).
Ausgeliefert als eigener [Web-Build](#web-build) derselben App unter `sport.kuschel-nest.de`
(Vorschau `test.sport.kuschel-nest.de`); dieselbe Datenbank, derselbe Haushalt, dieselben Daten,
aber als andere Adresse mit eigener Anmeldung und eigenem lokalen Speicher je Gerät. Erreichbar über
„Zu Sport“ in den Einstellungen (Spec 0110, ADR-0025).

- **Im Code:** Route `app/sport/`, Feature `features/sport`, Bereich `sport` (`Origin`),
  `EXPO_PUBLIC_APP_VARIANT=sport`
- **Nicht verwenden:** zweite App, Sport-App, Modus
- **Abgrenzung:** Alles andere heißt [Zuhause](#zuhause).

### Web-Build

Eine der zwei Web-Fassungen, die aus derselben App gebaut werden: Housekeeping (`home`, Standard) und
Sport (`sport`). Der Build legt Name, Symbol, Manifest, Startbilder, Service Worker und Startseite
fest; der Code ist derselbe. Jede Fassung hat ihre eigene Static Web App je Umgebung (ADR-0025).

- **Im Code:** `EXPO_PUBLIC_APP_VARIANT` (`home` · `sport`)
- **Nicht verwenden:** zweite App, Mandant, Flavor

### Zuhause

Alles außer [Sport](#sport): Übersicht, Erleben, Kalender, Liste, Haushalt, Agent, ausgeliefert als
Web-Build `home` unter `house.kuschel-nest.de`. Nur als Gegenstück zu Sport gebraucht, etwa im Link
„Zu Zuhause“.

- **Im Code:** Route `app/(tabs)/`
- **Nicht verwenden:** Housekeeping-Modus, Haupt-App

### Volt

Das Theme von Sport: Graphit und Limette, hell und dunkel, folgt der Einstellung Hell/Dunkel/System.
Steht nicht in der Theme-Auswahl von Zuhause; Limette ist Fläche mit dunkler Schrift (Spec 0110).

- **Im Code:** `volt` (`packages/ui/src/themes/volt.ts`)
- **Nicht verwenden:** Sport-Theme (als Name)

### Sportart

Die Kategorie eines Trainings, z. B. Krafttraining, Laufen, Tennis, mit Symbol und
[Erfassungsform](#erfassungsart). Seit Spec 0130 eine Tabelle je Haushalt, gefüllt mit den 18
Sportarten der festen Liste und deren stabilen Schlüsseln; Trainings speichern den Schlüssel. Vorerst
nur lesbar; eigene kommen mit einer späteren Phase. Eine [Aktivität](#aktivität) kann Sportarten
haben und **zählt dann als Sport** (Spec 0130).

- **Im Code:** Tabelle `sport_types` (`key`, `name`, `icon`, `log_form`, `sort`), `SportType`,
  `sportTypeOf`; feste Liste `SPORT_TYPES` (`packages/core`); `Workout.sportKey`/`workouts.sport_key`;
  `Activity.sportKeys`/`activities.sport_keys`, z. B. `strength`, `running`, `tennis`
- **Nicht verwenden:** Kategorie, Disziplin, Typ
- **Abgrenzung:** Die [Aktivitätsart](#aktivitätsart) „Sport“ ordnet eine Aktivität im Kalender ein;
  die Sportart ein Training oder macht eine Aktivität zu Sport.

### Übung (Katalog)

Eine Übung im Übungskatalog des Haushalts, z. B. „Bankdrücken“: Name, andere Namen (Aliase, für die
Suche), [Erfassungsart](#erfassungsart), [Körperteile](#körperteil) und optional ein
[Trainingsgerät](#trainingsgerät). Der Name ist je Haushalt eindeutig. Gepflegt unter Sport →
„Verwalten“ → „Übungen“; Löschen ändert kein Training, das trägt den Namen als Kopie (Spec 0130).

- **Im Code:** Tabelle `exercises`, `Exercise` (`packages/core`), `createExercise`
- **Nicht verwenden:** Workout-Übung, Bewegung, Drill
- **Abgrenzung:** Die [Übung im Training](#übung-im-training) ist ein Eintrag eines Trainings mit
  Sätzen; sie verweist optional über `exerciseId` auf die Katalog-Übung.

### Trainingsgerät

Ein Gerät oder Hilfsmittel des Übungskatalogs, z. B. „Langhantel“, „Beinpresse 45°“: Name, andere
Namen, Art (z. B. „Maschine Beine“, „Freie Gewichte“, eigene auch ohne) und Körperteile. Kurz „Gerät“.
Wird es gelöscht, bleiben seine Übungen, nur ohne Gerät (Spec 0130).

- **Im Code:** Tabelle `equipment`, `Equipment`, `EQUIPMENT_KINDS` (`packages/core`)
- **Nicht verwenden:** Maschine (als Oberbegriff), Equipment (in der Oberfläche), Ausrüstung
- **Abgrenzung:** Nicht das Gerät, auf dem die App läuft (Handy, Rechner).

### Gerätebild

Das Bild eines [Trainingsgeräts](#trainingsgerät), das die KI aus dem eigenen Foto macht:
freigestellt auf hellgrauem Grund, einheitlicher Stil, ohne Menschen und Schrift. Eines je Gerät;
„Neu erzeugen“ macht es aus dem [Ausgangsfoto](#ausgangsfoto) neu, „Bild entfernen“ löscht beide
(Spec 0134).

- **Im Code:** `equipment.image_path`, `Equipment.imagePath`, `ai-image` mit `context.kind =
'equipment'`, `setEquipmentPhoto`, `regenerateEquipmentImage`
- **Nicht verwenden:** Geräte-Foto (das ist das Ausgangsfoto), Icon, Avatar
- **Abgrenzung:** Das Symbol der Kachel ohne Bild ist kein Gerätebild.

### Ausgangsfoto

Das eigene Foto eines Trainingsgeräts, aus dem das [Gerätebild](#gerätebild) entstand. Bleibt
gespeichert, damit „Neu erzeugen“ ohne neues Foto geht (Spec 0134).

- **Im Code:** `equipment.source_photo_path`, `Equipment.sourcePhotoPath`
- **Nicht verwenden:** Originalfoto, Rohfoto, Vorlage (in der Oberfläche)

### Geräte-Galerie

Die Seite „Geräte“ unter Sport → „Verwalten“: die Trainingsgeräte unter ihrer Art, mit
Vorschaubild des Gerätebilds oder dem Symbol, darüber Suche, Körperteil-Filter und „Foto“ für
„Gerät erkannt“ (Spec 0134). Wie in Zuhause wählt man „Kacheln“ oder „Liste“ (Zeilen mit kleinem
Bild); die Wahl gilt auf dem Gerät (Spec 0145).

- **Im Code:** `EquipmentScreen`, `EquipmentRecognitionSheet` (`apps/app/src/features/sport`)
- **Nicht verwenden:** Gerätekatalog (für die Seite), Geräteliste

### Erfassungsart

Wie eine Übung im Training erfasst wird: „Gewicht × Wdh.“, „Wiederholungen“, „Zeit“, „Strecke/Zeit“
oder „Versuch“. Die Sportart hat dazu eine Erfassungsform (Übungen, Strecke, Routen, einfach), die
sagt, wie ihr Training aufgebaut ist (Spec 0130).

- **Im Code:** `exercises.log_type` (`weight_reps`, `reps`, `time`, `distance_time`, `attempts`),
  `EXERCISE_LOG_TYPES`; `sport_types.log_form`
- **Nicht verwenden:** Logtyp, Messart

### Körperteil

Die Muskelgruppe, die eine Übung oder ein Gerät trainiert: Brust, Rücken, Schultern, Arme,
Bauch/Rumpf, Beine, Ganzkörper, Kardio. Der erste Körperteil einer Übung ist ihre Gruppe in der Liste
(Spec 0130).

- **Im Code:** `body_parts` (`chest`, `back`, `shoulders`, `arms`, `core`, `legs`, `full_body`,
  `cardio`), `BODY_PARTS`
- **Nicht verwenden:** Muskel, Zielmuskel

### Startkatalog (Sport)

Die 133 Übungen und 72 Geräte, die jeder Haushalt beim Anlegen bekommt; bestehende bekamen sie mit
der Migration von Spec 0130. Danach gehören sie dem Haushalt: ändern und löschen wie eigene.

- **Im Code:** `private.seed_sport_catalog`, `starterSportCatalogRows` (`packages/api`)
- **Nicht verwenden:** Standardkatalog, Vorlage
- **Abgrenzung:** Der [Starter-Katalog](#starter-katalog) der Artikel ist ein anderer.

### Personenfarbe

Die Farbe einer Person in Sport, als Punkt vor ihrem Namen in Trainings und an den Personen-Chips.
Ohne eigene Wahl gilt die Reihenfolge im Haushalt (Limette, Blau, Orange, Pink, Violett, Türkis),
eine gewählte wird übersprungen. Jede Person wählt nur ihre eigene, in den Sport-Einstellungen
(Spec 0130).

- **Im Code:** `household_members.sport_color`, `set_sport_color`, `sportColorsOf`, `PersonDot`
- **Nicht verwenden:** Avatarfarbe (die gehört zum Profil in Zuhause), Benutzerfarbe

### Körperprofil

Die Körperdaten einer Person in Sport: Größe, Geburtsjahr, Geschlecht, optional Ruhepuls,
Maximalpuls und Erfahrung; alles optional. Der Haushalt sieht es, ändern kann es nur die Person
selbst. Verlässt sie den Haushalt, bleibt es mit „Ehemaliges Mitglied“ stehen und lässt sich nur
noch löschen (Spec 0133).

- **Im Code:** `BodyProfile`, `body_profiles`, `saveBodyProfile`; Schalter „Monatlich ans Gewicht
  erinnern“ `weightReminder`
- **Nicht verwenden:** Profil allein (das ist das Profil in Zuhause), Steckbrief, Körperwerte

### Gewichtseintrag

Ein gemessenes Gewicht einer Person an einem Tag, optional mit Körperfett in % und Bauchumfang in cm.
Mehrere am selben Tag sind erlaubt. Auf der Seite „Körper“ als Liste und Verlaufslinie; eintragen,
ändern und löschen (mit „Rückgängig“) nur die Person selbst und nur mit Netz (Spec 0133).

- **Im Code:** `WeightEntry`, `weight_entries`, `addWeightEntry`, `weightHistory`, Linie `TrendLine`
- **Nicht verwenden:** Wiegen, Messung, Gewichtslog; Gewicht im Satz (das ist das Trainingsgewicht)

### Geschätzter Maximalpuls

Der Maximalpuls aus dem Alter, wenn die Person keinen eigenen eingetragen hat: 208 − 0,7 × Alter
(Tanaka), Alter = laufendes Jahr − Geburtsjahr. Angezeigt als „Maximalpuls ≈ 182 (geschätzt)“,
im leeren Feld als „geschätzt 182“ (Spec 0133).

- **Im Code:** `estimatedMaxPulse`, `maxPulseText`
- **Nicht verwenden:** Pulsgrenze, HFmax (in der Oberfläche)

### Körper (Seite)

Die Seite in Sport mit [Gewichtseinträgen](#gewichtseintrag) und [Körperprofil](#körperprofil) einer
Person, wählbar über Personen-Chips. Am Desktop in der Seitenleiste unter „Auswertung“, am Telefon
über die Sport-Einstellungen („Körper und Gewicht“) (Spec 0133).

- **Im Code:** `BodyScreen`, Route `/sport/koerper`, Herkunft `koerper`
- **Nicht verwenden:** Körperdaten (als Seitenname), Fitness, Statistik

### Trainingseinheit

Ein Training einer Person an einem Tag: Sportart, optional Name („Oberkörper“), Datum, Dauer,
[Notiz](#notiz), [Mitschrift](#mitschrift), Übungen und Sätze. Kurz „Training“. Ein Training ist
**ein Dokument**: Übungen und Sätze liegen als JSON in der Zeile. Ändern zwei Geräte dasselbe
Training, wird je Satz und Feld zusammengeführt; derselbe Satz: der spätere gilt, Löschen des Trainings
gewinnt (ADR-0024, Spec 0223). Geht ohne Netz anlegen, ändern und löschen (Spec 0111).
Es ist „geplant“ oder „gemacht“; der Zustand folgt dem Inhalt: gemacht, sobald ein Satz abgehakt
ist, eine Route einen Versuch hat oder – ohne Übungen – Dauer oder Strecke eingetragen ist
(Spec 0148). Nichts läuft, nichts muss beendet werden. Seine Seite ist die
[Trainingsseite](#trainingsseite).

- **Im Code:** `Workout`, `workouts`, Schema `WorkoutSchema` (`packages/core`); Zustand `status`
  (`planned` · `done`), `settleStatus`, `isWorkoutDone`, `capture`, `updatedBy` (vom Server gesetzt)
- **Nicht verwenden:** Session, Workout (in der Oberfläche), Einheit (allein), Log; laufendes
  Training (gibt es seit Spec 0148 nicht mehr)
- **Abgrenzung:** Die Seite mit allen Trainings heißt „Trainings“, nicht „Verlauf“ (der gehört zum
  Haushaltsplan). Verlässt jemand den Haushalt, bleiben seine Trainings mit „Ehemaliges Mitglied“.

### Trainingsseite

Die eine Seite eines Trainings, ob heute, geplant oder vorbei: `/sport/trainings/<id>`. Oben
antippbare Chips (Name, Tag, Sportart, Dauer, Notiz), ⛶ [Im Studio](#im-studio) und ⋯ („Als Vorlage
speichern“, „Für Nadja kopieren“, „Zirkel-Timer“, „Training löschen“ mit Dialog). Je Übung eine
Satz-Tabelle: Satz · Zuletzt · Werte · ✓, „+ Satz“, ⋯ an Satz und Übung. Ohne Übungen Dauer,
Strecke und Notiz; Bouldern und Klettern ihre Routenliste (Spec 0148). Wie ein Buch, in das man
aufschreibt, was man gemacht hat.

- **Im Code:** `WorkoutScreen`, `TrainingBook`, `SetTable`, `WorkoutExercises`
  (`apps/app/src/features/sport/`); `workoutHref`
- **Nicht verwenden:** Trainingsmodus, Fertig-Seite, Live-Modus, Session (alle seit Spec 0148 weg)
- **Abgrenzung:** `/sport/training?id=` leitet nur noch hierher.

### Im Studio

Dieselbe [Trainingsseite](#trainingsseite) dunkel als Vollbild ohne Navigation, mit größeren Zeilen;
der Bildschirm bleibt an, „Schließen“ führt zurück. Es läuft keine Uhr (Spec 0148).

- **Im Code:** `StudioScreen`, Adresse `/sport/studio?id=<id>`, `studioHref`, `useWakeLock`
- **Nicht verwenden:** Trainingsmodus, Fokus-Modus, Vollbild (allein)

### Übung (im Training)

Eine Übung innerhalb einer Trainingseinheit, mit eigener ID und ihren Sätzen; trägt ihren Namen und
ihre [Erfassungsart](#erfassungsart) als Kopie, optional den Bezug auf die [Übung im
Katalog](#übung-katalog), eine Notiz und bei „Wdh.“ das Zusatzgewicht (Spalte kg). Ohne Netz neu
angelegt steht sie nur im Training, nicht im Katalog (Spec 0132). „Dieselbe Übung“ wie früher heißt:
gleicher Katalog-Bezug, sonst gleicher Name.

- **Im Code:** Element von `Workout.exercises` (`{id, name, exerciseId?, logType?, addedWeight?,
note?, sets}`, `WorkoutExercise`)
- **Nicht verwenden:** Station (das wird ein Abschnitt im Zirkel-Timer)

### Satz

Ein Durchgang einer Übung im Training, mit eigener ID: Wiederholungen, Gewicht (nur kg), Zeit,
Strecke oder Versuche, je nach Erfassungsart, optional eine Notiz. Ein Satz ist **offen** (noch nicht
gemacht) oder **abgehakt** (mit Abhak-Zeit). In der Satz-Tabelle der
[Trainingsseite](#trainingsseite) hakt ✓ ab oder zurück; ein eingetippter Wert hakt ihn sofort ab
(„Eintippen = gemacht“), in einem Training nach heute nicht. Werte aus Plan, Kopie, Vorlage oder
„+ Satz“ bleiben offen (Spec 0148).

- **Im Code:** Element von `exercises[].sets` (`{id, reps?, weightKg?, durationS?, distanceM?,
attempts?, doneAt?, note?}`, `WorkoutSet`); `ticksOnEntry`, `enterSetValue`, `toggleSet`
- **Nicht verwenden:** Set (in der Oberfläche), Runde (die gehört zum Zirkel-Timer), erledigt (das
  gehört zum Haushaltsplan); Soll (gibt es seit Spec 0148 nicht mehr)

### Pausen-Timer

Der Countdown für die Pause zwischen zwei Sätzen in Sport: „1:00“, „1:30“, „2:00“ oder „3:00“ mit einem
Tipp auf „Heute“, im Vollbild mit „−15 s“, „+15 s“ und „Überspringen“, am Ende „Pause vorbei“
(Spec 0131). Er startet nur von Hand; Abhaken startet keine Pause (Spec 0148).

- **Im Code:** `TimerRun` mit `mode: 'rest'`, `REST_PRESETS_S` (`packages/core/src/sport/interval-timer.ts`)
- **Nicht verwenden:** Wecker, Alarm, Stoppuhr; Timer im Kochmodus (das ist der Schritt-Timer)

### Für mich kopieren

Aus dem Training einer anderen Person ein eigenes machen: gleiche Sportart, gleicher Name, gleiche
Übungen und Sätze als offene Sätze, die Gewichte aus dem eigenen Verlauf (nie gemacht: leer); Routen
ohne Versuche, am gewählten Tag. Das Original bleibt unberührt; die Kopie merkt sich ihre Herkunft
(Spec 0143). „Für Nadja kopieren“ im ⋯ der [Trainingsseite](#trainingsseite) legt die Kopie
genauso für die andere Person an (Spec 0148).

- **Im Code:** `copyWorkoutFor` (`packages/core`), `copyTraining` (`packages/api`),
  `Workout.copiedFromId` / `workouts.copied_from_id`
- **Nicht verwenden:** Für mich übernehmen, Training übernehmen, klonen
- **Abgrenzung:** „Eintragen“ überträgt die Mitschrift in Sätze; „Auch für Nadja“ legt beim Planen
  gleich die Kopie für die andere Person an, die dem Original folgt, solange beide geplant sind.

### Gemeinsam trainieren

Zwei oder mehr Personen gehen ihre **eigenen** Trainings zusammen durch: jedes bleibt ein eigenes
Training mit eigenen Gewichten, verbunden über die **Gruppe**. Die
[Trainingsseite](#trainingsseite) zeigt in der Ansicht „Alle“ je Übung eine Satz-Tabelle pro Person
mit Farbpunkt und Namen, der Filter „Alle · Enrico · Nadja“ eine Person allein. Jeder hat eigene
Übungen; „Übung hinzufügen“ gilt für mich, die anderen tippen **Mitmachen** und bekommen die Übung mit
ihren Werten vom letzten Mal (Spec 0151). Wer dazukommt („Nadja dazunehmen“), bekommt dieselben
Übungen mit seinen Werten. Die Gruppe eines Trainings ist seine `groupId`, sonst seine eigene ID: wer
dazukommt, übernimmt sie in sein eigenes Training (Spec 0143).

- **Im Code:** `groupPartners`, `workoutGroupKey`, `trainTogether`, `addTrainingPartner`,
  `togetherWorkoutFor`, `joinExercise`, `GroupExercises`; `Workout.groupId` / `workouts.group_id`
- **Nicht verwenden:** Partnertraining, Session, Team

### Geplantes Training

Ein Training, in dem noch kein Satz abgehakt ist, z. B. im Blatt [„Training starten“](#training-starten-blatt)
für einen anderen Tag angelegt oder mit [„Nächstes Mal planen“](#nächstes-mal-planen): an einem Tag
bis ein Jahr im Voraus, optional an einem Termin. Seine Sätze sind offene Sätze mit Werten. Es steht
unter „Als Nächstes“ auf „Heute“ und unter „Geplant“ in „Trainings“ und zählt nicht in Duell, Serien
und Fortschritt (Spec 0140). Wird gemacht, sobald ein Satz abgehakt ist (Spec 0148). Seit Spec 0155
heißt es nur „geplant“, solange sein Tag nach heute liegt: am Tag selbst steht es oben auf „Heute“
unter „Training heute“ und heißt „heute“; ist sein Tag vorbei, ist es
[nicht gemacht](#nicht-gemacht), oder „eingetragen“, wenn es nach seinem Tag angelegt oder geändert
wurde (ein Nachtrag, dessen Sätze noch keinen Haken haben).

- **Im Code:** `Workout` mit `status: 'planned'`; `startableWorkouts`, `upcomingWorkouts`
  (`packages/core/src/sport/plan.ts`); `dayPlans` (`start.ts`); `planTraining`; Anzeige-Zustand
  `workoutPhase` (`done · today · planned · missed · entered`, `phase.ts`)
- **Nicht verwenden:** Trainingsplan (kommt als Vorlage), Entwurf, Vorlage (eine Vorlage ist kein
  Training mit Tag)

### Steigern um

**Entfallen mit Spec 0157.** War der Schritt einer Übung im Katalog, mit dem der Knopf „+2,5 kg“
im Kopf einer Übung alle offenen Sätze erhöhte (Spec 0140, Spec 0148). Knopf, Feld und Spalten
gibt es nicht mehr; ein höherer Plan wird in der Tabelle mit „Plan ändern“ eingetragen.

- **Im Code:** — (vorher `progressionSettings`, `raiseOpenSets`, `exercises.progression_step`)
- **Nicht verwenden:** Progression, Steigerungsautomatik, Fortschreibung

### Vorlage (Training)

Ein gespeicherter Ablauf eines Trainings ohne Tag, z. B. „Oberkörper A“: Name, Sportart und Übungen
mit Sätzen und ihren Werten. Entsteht mit „Als Vorlage speichern“ aus einem fertigen oder geplanten
Training oder mit „Vorlage anlegen“, gehört dem Haushalt, merkt, wer sie gespeichert hat, und steht
in „Trainings“ unter „Vorlagen“ (Spec 0150). Aus ihr wird „Eingeplant“ (ein
[geplantes Training](#geplantes-training)) oder „Jetzt starten“ (ein Training von heute mit offenen
Sätzen, Spec 0148); im Blatt „Training starten“ steht sie unter [„Womit“](#womit). „Zuletzt
benutzt“ ist das neueste Training gleicher Sportart und gleichen Namens. Nur online änderbar
(Spec 0142).

- **Im Code:** `WorkoutTemplate`, `workout_templates`, `templateFromWorkout`, `planExercises`,
  `templateLastUsed`, `templatePlanDay`, `saveWorkoutAsTemplate`, `createWorkoutTemplate`,
  `changeWorkoutTemplate`
- **Nicht verwenden:** Trainingsplan, Preset, Routine; „Vorlage“ allein nur in Sport (sonst ist das
  Wort für Wochen reserviert); nicht verwechseln mit der [Timer-Vorlage](#timer-vorlage)

### Training starten (Blatt)

Das eine Blatt, aus dem in Sport jedes Training entsteht (⊕, „Training starten“, Tag im Kalender,
Termin, Vorlage): Für (Ich · Nadja · Gemeinsam), Tag (Heute · Morgen · Gestern · Datum), Sportart und
[„Womit“](#womit). Der Knopf im Kopf heißt „Starten“ (heute), „Planen“ (später), „Eintragen“
(vergangen) oder „Öffnen“ (Plan eines anderen Tages) und öffnet immer die Trainingsseite
(Spec 0150).

- **Im Code:** `useTrainingStart().open(sportKey?, atEntry?, { date, template })`,
  `TrainingStartProvider` (`training-start.tsx`); `startActionLabel` (`packages/core/src/sport/start.ts`)
- **Nicht verwenden:** Training planen (eigenes Blatt), Nachträglich eintragen, Für später planen

### Womit

Die Auswahl im Blatt [„Training starten“](#training-starten-blatt), womit das neue Training beginnt:
der Plan des Tages (vorgewählt), ein früheres Training (je Name das neueste, „Alle früheren …“), eine
[Vorlage](#vorlage-training) oder „Leer“. Übernommen werden Übungen und Werte als offene Sätze, ohne
Steigerung (Spec 0150).

- **Im Code:** `StartSource`, `useStartSources`, `StartSourceList` (`template-choice.tsx`);
  `dayPlans`, `earlierTrainings` (`start.ts`)
- **Nicht verwenden:** Wie letztes Mal (entfiel mit Spec 0150), Quelle, Basis

### Nächstes Mal planen

Im ⋯ und am Ende einer Trainingsseite: legt eine Kopie des Trainings an einem gewählten Tag als
[geplantes Training](#geplantes-training) an (offene Sätze, gleiche Werte, keine Steigerung);
vorgeschlagen ist der nächste Termin der Serie, sonst eine Woche später (Spec 0150).

- **Im Code:** `nextTimeDay` (`start.ts`), `useNextTime`, `NextTimeSheet` (`next-time.tsx`)
- **Nicht verwenden:** Wiederholen, Kopieren (das ist „Für mich kopieren“)

### Nicht gemacht

Ein [geplantes Training](#geplantes-training), dessen Tag vorbei ist, ohne abgehakten Satz und
seit seinem Tag nicht mehr geändert (Spec 0155). Es steht auf „Heute“ unter „Nicht gemacht“ mit
„Auf heute verschieben“ und „Löschen“, in der Liste mit „nicht gemacht“ (Spec 0150).

- **Im Code:** `missedPlans`, `missedLabel` (`start.ts`); `isMissedPlan` (`phase.ts`);
  `moveTrainingToToday`
- **Nicht verwenden:** Überfällig, verpasst (in der Oberfläche)

### Mitschrift

Freier Text im Blatt „Mit KI ausfüllen“ der [Trainingsseite](#trainingsseite) (✨ im Kopf, seit
Spec 0157; vorher eine Eingabe unten auf der Seite), z. B. „rudern 3x12 50“, dazu angehängte Bilder
(Screenshots, etwa aus Apple Fitness); bis zum „Ausfüllen“ als Entwurf beim Training gespeichert,
eine Sekunde nach dem letzten Tippen und beim Schließen, höchstens 4 000 Zeichen.
„[Eintragen](#eintragen-mitschrift)“ schreibt daraus Übungen und Sätze ins Training (Spec 0149,
vorher 0135); gelesene Bilder bleiben nur als kleine Fassung mit ✓ unten auf der Seite.

- **Im Code:** `capture` (Spalte `workouts.capture`, `Workout.capture`), Bilder
  `Workout.capturePhotos` (`workouts.capture_photos`), `CaptureButton`, `CaptureSheet`
- **Nicht verwenden:** Notiz (die ist die Bemerkung in „Fertig“), Protokoll, Log, Zettel, Logbuch
- **Abgrenzung:** Die _Notiz_ eines Trainings ist die kurze Bemerkung zum Ganzen („Schulter ok“).

### Eintragen (Mitschrift)

Den Text und die Bilder der [Mitschrift](#mitschrift) direkt ins Training schreiben, ohne Vorschau:
Die App liest übliche Zeilen selbst („bank 3x8 75“), den Rest und die Bilder liest die KI; der
Knopf „Ausfüllen“ geht nur online (Spec 0157). Offene geplante Sätze derselben Übung werden der Reihe nach gefüllt und
abgehakt, der Rest wird abgehakt angehängt, neue Übungen kommen dazu. Unsicher gelesene Werte
(„8x25g“) stehen gelb und werden durch Antippen bestätigt. Ein Toast „10 Sätze eingetragen ·
Rückgängig“ nimmt alles zurück, auch den Text (Spec 0149).

- **Im Code:** `parseCaptureLine`, `readCaptureLocally`, `mergeAiReading`, `applyCaptureReading`,
  `undoCapture` (`packages/core/src/sport/capture.ts`), `enterCapture`, `undoEnteredCapture`
  (`packages/api/src/capture.ts`), Edge Function `ai-workout-capture`, Satzfeld `unsure`
- **Nicht verwenden:** Übernehmen (das heißt „Für mich kopieren“ beim Training eines anderen),
  Importieren, Parsen (in der Oberfläche)

### Letztes Mal

Was dieselbe Person bei derselben Übung im letzten früheren Training gemacht hat, z. B. „Letztes Mal
3 × 8 × 75 kg“; steht als Spalte „Zuletzt“ Zeile für Zeile in der Satz-Tabelle (Spec 0148). „+ Satz“ ohne
eigenen Satz übernimmt den ersten Satz von dort (Spec 0132).

- **Im Code:** `lastTimeOf`, `lastTimeLabel` (`packages/core/src/sport/training.ts`)
- **Nicht verwenden:** Verlauf (der gehört zum Haushaltsplan), Historie

### Bestwert

Der beste abgehakte Satz einer Übung in einem Training, wenn er besser ist als alles, was dieselbe
Person bei dieser Übung früher geschafft hat (je Erfassungsart: Gewicht, dann Wiederholungen; Zeit;
Strecke). Trägt in der Satz-Tabelle einen Stern (Spec 0148). Ohne frühere Trainings
gibt es keinen Bestwert (Spec 0132).

- **Im Code:** `bestSetId` (`packages/core/src/sport/training.ts`)
- **Nicht verwenden:** Rekord, PR, persönliche Bestleistung

Auf „Heute“ stehen unter „Neue Bestwerte“ die drei neuesten Bestwerte der letzten 28 Tage
(Spec 0137).

### Duell der Woche

Die Karte oben auf „Heute“ in Sport: für die laufende Woche (Montag bis Sonntag) je Person in ihrer
[Personenfarbe](#personenfarbe) die Zahl der fertigen Trainings, Minuten, [Volumen](#volumen), ein
Tagesraster, die [Wochenserie](#wochenserie) und der Vergleich mit derselben Spanne der Vorwoche.
Messen ist erwünscht, aber ohne Punkte, Wochensieger oder Vorsprung. Mit nur einer gezeigten
Person heißt sie „Meine Woche“ bzw. „Nadjas Woche“ (Spec 0137).

- **Im Code:** `DuelCard`, `duelRows`, `duelTitle`, `weekNumbers`, `weekChangeText`
  (`packages/core/src/sport/progress.ts`)
- **Nicht verwenden:** Wettkampf, Rangliste, Wochensieger, Punkte

### Wochenserie

Wie viele Wochen in Folge eine Person mindestens ein fertiges Training hatte, z. B. „4 Wochen in
Folge“ mit Flammen-Symbol; ab 2 Wochen angezeigt. Die laufende Woche zählt mit, sobald sie ein
Training hat, und bricht die Serie nicht, solange sie läuft (Spec 0137).

- **Im Code:** `weekStreak`, `streakText`
- **Nicht verwenden:** Serie (allein; das ist der wiederkehrende Termin im Kalender), Streak, Strähne

### Volumen

Wiederholungen × Gewicht aller abgehakten Sätze, ab 1 000 kg in t („1,3 t“); je Training in „Fertig“
(Spec 0132), je Woche im [Duell](#duell-der-woche) und unter [Fortschritt](#fortschritt-seite)
(Spec 0137).

- **Im Code:** `workoutTotals().volumeKg`, `formatVolume`, `weeklyExerciseVolume`
- **Nicht verwenden:** Tonnage, Last

### Geschätztes 1RM

Das Gewicht, das eine Person bei einer Übung vermutlich genau einmal schafft, geschätzt nach Epley
aus einem abgehakten Satz mit 1–12 Wiederholungen (Gewicht × (1 + Wiederholungen / 30)), auf
0,5 kg gerundet und immer als Schätzung beschriftet („≈ 93,5 kg“, „geschätzt nach Epley“). Geteilt
durch das Körpergewicht ergibt es „× Körpergewicht“ (Spec 0137).

- **Im Code:** `estimatedOneRepMax`, `relativeStrength`, Wert `oneRm` / `relative`
- **Nicht verwenden:** Maximalkraft (als Messwert), 1RM ohne „geschätzt“

### Fortschritt (Seite)

Die Seite in Sport mit der Auswertung: je Übung das beste Gewicht, das geschätzte 1RM, „×
Körpergewicht“ (Linien je Person) und das Volumen je Woche, die Trainings mit der Übung, Trainings
und Minuten je Woche je Person und der Weg zu [Körper](#körper-seite); Zeitraum 4 Wochen bis 1 Jahr.
Am Desktop in der Seitenleiste unter „Auswertung“, am Telefon ein Tab (Spec 0137).

- **Im Code:** `ProgressScreen`, Route `/sport/fortschritt`, Herkunft `fortschritt`
- **Nicht verwenden:** Statistik, Auswertung (das ist die Gruppe der Seitenleiste), Analyse

### Personen-Filter (Sport)

„Alle · Nur ich · Nadja“ oben auf den Sport-Seiten (Heute, Trainings, Fortschritt, Kalender,
Aktivität, Ziele): wessen Trainings und Zahlen dort stehen. Startet auf „Alle“ und bleibt je angemeldeter
Person auf dem Gerät gemerkt; mit nur einer Person im Haushalt gibt es ihn nicht (Spec 0137). Im
Kalender zeigt eine gewählte Person die Einträge, bei denen sie dabei ist oder an denen ein Training
von ihr hängt (Spec 0136). Unter „Ziele“ stehen gemeinsame Ziele immer (Spec 0138).

- **Im Code:** `useSportPeople`, `SportPersonFilterControl`, `sportPersonFilter`, `peopleShown`,
  `filterWorkoutsByPerson`, `entryShownFor`, `useShownWorkouts`, lokale Einstellung
  `sportPersonFilters`
- **Nicht verwenden:** Personenauswahl, Benutzerfilter, Mein-Modus

### Ziel (Sport)

Was sich eine Person – oder der Haushalt „Gemeinsam“ – in Sport vornimmt, als
[Häufigkeitsziel](#häufigkeitsziel), [Mengenziel](#mengenziel), [Leistungsziel](#leistungsziel) oder
[Strecke in Zeit](#strecke-in-zeit); Häufigkeit und Menge für alle Sportarten oder eine (Spec 0234).
Alle im Haushalt sehen alle Ziele; ändern darf ein eigenes Ziel nur die Person selbst, ein
[gemeinsames Ziel](#gemeinsames-ziel) jedes Mitglied. Ein Ziel ist aktiv, bevorstehend, erreicht,
abgelaufen oder archiviert; erreichte stehen noch 7 Tage auf „Heute“ (Spec 0138).

- **Im Code:** `SportGoal`, Tabelle `sport_goals`, `goalProgress`, `goalState`, `goalTitle`
  (`packages/core/src/sport/goals.ts`)
- **Nicht verwenden:** Vorsatz, Challenge, Aufgabe (die gehört zu Zuhause)

### Häufigkeitsziel

Ein [Ziel](#ziel-sport) für die Zahl fertiger Trainings je Kalenderwoche oder -monat, z. B. „3 × pro
Woche“; zeigt einen Balken mit den Trainings im Zeitraum und ab 2 erfüllten Zeiträumen in Folge die Serie („4 Wochen in
Folge“, Spec 0138).

- **Im Code:** `kind = 'frequency'`, `goalStreakText`
- **Nicht verwenden:** Trainingsziel, Wochenziel (allein)

### Mengenziel

Ein [Ziel](#ziel-sport) für eine Summe je Woche, Monat, Quartal oder Jahr: Kilometer aus der
[Strecke](#strecke) der Trainings und abgehakten Sätzen mit Strecke oder Stunden aus der Dauer der
Trainings, z. B. „100 km im Monat“, mit
[Hochrechnung](#hochrechnung) (Spec 0138).

- **Im Code:** `kind = 'amount'`, Wert `km` / `hours`, `trainingDistanceM` (Spec 0139)
- **Nicht verwenden:** Volumenziel ([Volumen](#volumen) ist Gewicht × Wiederholungen)

### Strecke in Zeit

Ein eigenes [Ziel](#ziel-sport), eine Strecke unter einer Zeit zu schaffen, z. B. „5 km unter 25:00 bis 31.3.“, für
Laufen oder eine andere Sportart mit Strecke. Zeigt die bisher beste Zeit, was fehlt und den Verlauf. Es zählen
ganze Trainings ab dieser Strecke und volle Kilometer am Stück, keine Intervalle (Spec 0234).

- **Im Code:** `kind = 'distance'`, `distanceM`, `timeFor`, `goalCourseText`
- **Nicht verwenden:** Zeitziel, Rennziel, Pace-Ziel

### Leistungsziel

Ein [Ziel](#ziel-sport) für den besten Wert einer Übung bis zu einem Tag, z. B. „Bankdrücken 90 kg
bis 31.3.“: Gewicht, Wiederholungen oder Zeit, je nach [Erfassungsart](#erfassungsart). Zeigt den
besten Wert der letzten 12 Wochen und den [Trend](#trend-ziel); unter „Fortschritt“ steht es als
gestrichelte Ziellinie im Diagramm der Übung (Spec 0138).

- **Im Code:** `kind = 'performance'`, Wert `weight` / `reps` / `time`, `chartGoals`, `GoalLine`
- **Nicht verwenden:** Rekordziel, PR-Ziel, Bestwertziel

### Gemeinsames Ziel

Ein [Häufigkeits-](#häufigkeitsziel) oder [Mengenziel](#mengenziel) des ganzen Haushalts („Für:
Gemeinsam“): ein Balken mit einem Abschnitt je Person in ihrer [Personenfarbe](#personenfarbe),
ohne Rangfolge; jedes Mitglied darf es ändern (Spec 0138).

- **Im Code:** `shared = true`, `member_id` leer, `GoalBar`
- **Nicht verwenden:** Teamziel, Haushaltsziel

### Hochrechnung

Wohin die Summe eines [Mengenziels](#mengenziel) bis zum Ende des Zeitraums kommt, wenn es so
weitergeht: Summe ÷ vergangene Tage × Tage des Zeitraums, ab dem zweiten Tag („Hochrechnung ≈ 131
km“, Spec 0138).

- **Im Code:** `projection`, `projectionText`
- **Nicht verwenden:** Prognose, Vorhersage

### Trend (Ziel)

Die Schätzung bei einem [Leistungsziel](#leistungsziel), ob es reicht: eine Gerade durch die besten
Werte je Training der letzten 12 Wochen (mindestens 3 Trainings über mindestens 7 Tage),
fortgeschrieben bis „Bis“ – „Trend reicht: ≈ 100 kg am 31.3. (geschätzt)“, immer als Schätzung
beschriftet (Spec 0138).

- **Im Code:** `linearTrend`, `trendText`
- **Nicht verwenden:** Prognose, Vorhersage, KI-Schätzung

### Ziele (Seite)

Die Seite in Sport mit allen Zielen des Haushalts: „Aktiv“ (laufende und bevorstehende) und
„Abgeschlossen“ (erreichte, abgelaufene, archivierte und die ehemaliger Mitglieder), mit dem
[Personen-Filter](#personen-filter-sport) und „Ziel setzen“. Am Desktop in der Seitenleiste unter
„Auswertung“, am Telefon über „Alle Ziele“ auf „Heute“ und in den Sport-Einstellungen (Spec 0138).

- **Im Code:** `GoalsScreen`, Route `/sport/ziele`, Herkunft `ziele`
- **Nicht verwenden:** Zielübersicht, Challenges

### Zirkel-Timer

Der Timer für ein Zirkeltraining nach Zeit: **Vorlauf** (Countdown vor dem Start, Standard 10 s), dann
je **Runde** die **Stationen** im Wechsel aus **Arbeit** und **Pause**, nach der letzten Station einer
Runde die **Rundenpause**; am Ende „Geschafft“ mit Gesamtzeit. Stationen haben optional Namen
(„Plank“). Sein Stand wird aus Startzeit, Pausen und Uhr berechnet und liegt nur auf dem Gerät
(Spec 0131).

- **Im Code:** `TimerRun` mit `mode: 'circuit'`, `CircuitConfig` (`rounds`, `stations`, `workS`,
  `restS`, `roundRestS`, `countdownS`, `stationNames`), `circuitPhases`, `timerState`
- **Nicht verwenden:** Intervall-Timer (in der Oberfläche), HIIT-Timer, Satz (für eine Station),
  Übung (für eine Station; die gehört zum Training)

### Timer-Vorlage

Gespeicherte Einstellungen eines Zirkel-Timers, z. B. „Tabata“ (8 × 20/10). Mit Namen gehört sie dem
Haushalt und ist auf allen Geräten; jeder Name kommt einmal vor. Ansehen und starten geht ohne Netz, speichern,
ändern und löschen nur online. Auf dem Gerät bleiben die Beispiele, ohne Namen gestartete Zirkel und was
noch nicht im Haushalt ist („nur auf diesem Gerät“, Spec 0131, 0234).

- **Im Code:** `CircuitTemplate`, Tabelle `circuit_templates`, `createCircuitTemplate`, `takeOverCircuits`; auf dem
  Gerät `TimerTemplate`, `LocalSettings.timerTemplates`; `circuitChoices`
- **Nicht verwenden:** Vorlage allein außerhalb des Zirkel-Timers (das Wort ist für Wochen reserviert), Preset

### Offline-Warteschlange

Die auf dem Gerät gespeicherte, geordnete Reihe von Aktionen, die auch ohne Netz gehen: abhaken,
„nicht da“, Posten hinzufügen, Bereich zuordnen (ADR-0008, Nachtrag), der Einkaufsgang (Spec 0108),
Packstücke packen und zurücknehmen (ADR-0013) und Trainings speichern und löschen (ADR-0024, Spec
0111; auch online über sie). Wird mit Netz der Reihe nach nachgereicht; eine zusammenhängende Folge
von Pack-Einträgen eines Haushalts geht als ein Aufruf. Ein abgelehntes Training bleibt als „Nicht
gespeichert“ mit „Verwerfen“ stehen.

- **Im Code:** `OfflineQueueEntry` (`packages/core/src/offline-queue.ts`) mit den Arten `check`,
  `notAvailable`, `add`, `assignArea`, `startRun`, `endRun`, `later`, `pack` (Folge: `packBatch`),
  `saveWorkout` und `deleteWorkout`; Senden in `packages/api/src/engine-offline-queue.ts`; auf dem
  Gerät unter dem Schlüssel `queue`
- **Nicht verwenden:** Outbox, Sync-Queue

### Sport-Kalender

Der Kalender in Sport (`/sport/kalender`), eine eigene Seite mit „Woche“ und „Monat“: Trainings
(gemacht voller Punkt, geplant Ring, in der Personenfarbe) und Sporttermine aus Zuhause (Aktivität
mit [Sportart](#sportart) oder Hantel-Symbol). Ein Tag öffnet das Blatt „Training starten“ mit
diesem Tag, ein Training seine Seite, ein Termin ein eigenes Blatt; geändert wird der Termin in
Zuhause („In Zuhause bearbeiten ↗“, Spec 0136, Spec 0150).

- **Im Code:** `SportCalendarScreen` (`sport-calendar.tsx`), `sportCalendarDays`,
  `isSportCalendarEntry` (`start.ts`), `SportEntrySheet`
- **Nicht verwenden:** Trainingskalender, Sportplan

### Training am Termin

Ein Training, das auf einen Kalendereintrag oder einen Termin einer Serie verweist („Mein Training
starten“ am Termin, „Im Kalender eintragen?“ nach „Fertig“). An einem Termin hängen beliebig viele
Trainings, jedes gehört einer Person. Löschen von Eintrag, Serie oder Aktivität lässt das Training
stehen und leert nur den Verweis (Spec 0136).

- **Im Code:** `workouts.plan_entry_id` bzw. `series_id` + `occurrence_date`;
  `Workout.planEntryId`/`seriesId`/`occurrenceDate`, `WorkoutLinkFields`, `entryLinkFields`,
  `workoutsAtEntry`, `linkedEntry`, `linkTraining`, `planTrainingEntry`
- **Nicht verwenden:** Kalender-Training, verknüpftes Workout

### Strecke

Die Werte eines Trainings einer Sportart mit Strecke (Laufen, Radfahren, Schwimmen, Wandern,
Spaziergang): Distanz, Zeit (die Dauer des Trainings), daraus [Pace](#pace) oder Tempo, optional
[Belastung](#belastung), Puls Ø und max, Höhenmeter, Kalorien, Schritte/min und
[Teilstrecken](#teilstrecke). Zählt in Kilometer je Woche und in km-Ziele (Spec 0139).

- **Im Code:** `workouts.track` (jsonb), `Workout.track`, `WorkoutTrackSchema`, `TrackView`,
  `TrackFields`, `trainingDistanceM`, `trackSummary`
- **Nicht verwenden:** Route, Lauf-Daten, Track (in deutschen Texten)

### Teilstrecke

Ein Stück einer [Strecke](#strecke) mit eigener Distanz und Zeit, z. B. „1 · 1 km · 5:52“; kommt aus
einem Screenshot der Fitness-App, aus mehreren Mitschrift-Zeilen oder von Hand (Spec 0139).

- **Im Code:** `TrackSplit`, `track.splits`, `kmSplitLabel`
- **Nicht verwenden:** Split, Runde; Abschnitt nur für Intervalle ([Abschnitt](#abschnitt-lauf))

Auf der Trainingsseite heißen sie **Kilometerzeiten** („1. km 6:20“): je Kilometer eine Zeit, der
letzte darf ein Rest sein („4. km · 0,55 km“). Daraus berechnet: die **Zwischenzeiten** bei 3, 5, 7,
10, 15, 20 und 21,1 km (Spec 0161, `intermediateTimes`).

### Abschnitt (Lauf)

Ein Stück eines Intervall-Laufs mit eigener Strecke und Zeit, soweit bekannt: Einlaufen, ein
gezähltes Intervall („1“, „2“), Pause oder Auslaufen. Steht statt der Kilometerzeiten, wenn die
[Belastung](#belastung) „Intervalle“ ist oder ein Text Intervalle nennt; Strecke und Zeit des Laufs folgen
der Summe, solange niemand etwas anderes einträgt (Spec 0232).

- **Im Code:** `track.laps` (ein Text, z. B. `w2000/750 l400/105 r200/80`), `Lap`, `readLaps`,
  `withLaps`, `TrackLaps`
- **Nicht verwenden:** Runde, Lap, Split (in der Oberfläche)
- **Abgrenzung:** Die [Teilstrecke](#teilstrecke) ist ein fortlaufender Kilometer; der _Abschnitt der
  Tagesleiste_ ist ein Zeitraum.

### Distanzbereich

Aus der Distanz eines Laufs abgeleitete Gruppe zum Vergleichen: „unter 3 km“, „3–7 km“, „7–12 km“,
„über 12 km“ (7 und 12 km zählen zu „7–12 km“); nie gespeichert. Filtert „Läufe“ unter Fortschritt
(Spec 0161).

- **Im Code:** `distanceRange`, `DISTANCE_RANGES`, `runComparison`
- **Nicht verwenden:** Filter-Range, Kategorie

### Belastung

Wie hart eine [Strecke](#strecke) gelaufen oder gefahren wurde: „G1“, „G2“, „Intervalle“ oder
„Wettkampf“ (Spec 0139).

- **Im Code:** `track.intensity` (`g1`, `g2`, `intervals`, `race`), `TRACK_INTENSITIES`,
  `intensityLabel`
- **Nicht verwenden:** Intensität (in der UI), Zone

### Pace

Minuten je Kilometer einer [Strecke](#strecke), z. B. „5:29 /km“, beim Schwimmen je 100 m; beim
Radfahren steht stattdessen das Tempo in km/h. Immer aus Distanz und Zeit berechnet (Spec 0139).

- **Im Code:** `trackRate`, `rateKind` (`pace`, `pace100`, `speed`), `TrackRate`, `formRate`
- **Nicht verwenden:** Geschwindigkeit (für min/km), Schnitt

### Route

Ein Boulder oder eine Kletterroute in einem Training einer Sportart mit der Erfassungsform „Routen“
(Bouldern, Klettern): optional [Grad](#grad), Griff-Farbe und Name, dazu [Versuche](#versuch-einer-route)
und ein [Ergebnis](#ergebnis-einer-route). Heißt nach Grad und Farbe („6B+ · Schwarz“), ohne beides
„Route 3“. Auf der Trainingsseite legt ein Tipp auf einen Grad- oder Farb-Chip unter „Nächste Route“ eine
offene Route an (Spec 0144). Für Laufen und Radfahren heißt es weiter [Strecke](#strecke).

- **Im Code:** `workouts.routes` (jsonb), `Workout.routes`, `WorkoutRouteSchema`, `WorkoutRoute`,
  `WorkoutRoutes`, `RouteEditor`, `addRoute`, `routeTitle`, `routeSummaryText`, `gradeRows`
- **Nicht verwenden:** Problem, Linie, Boulder (als Oberbegriff für beide)

### Offenes Projekt

Eine [Route](#route) mit Namen oder dem Ergebnis „Projekt“, die eine Person versucht und noch nicht getoppt hat. Die
Versuche zählen über alle Trainings, bis ein Top sie schließt. Steht unter „Fortschritt“ und als Chip „Noch offen“ bei
„Nächste Route“ (Spec 0233).

- **Im Code:** `OpenProject`, `openProjects`, `projectChoices` (`packages/core/src/sport/projects.ts`); wird berechnet,
  nicht gespeichert
- **Nicht verwenden:** Dauerprojekt, offene Route

### Grad

Die Schwierigkeit einer [Route](#route): beim Bouldern Fontainebleau („6A+“), beim Klettern UIAA
(„7-“) oder französisch („6b+“). Nur der Grad zählt für „schwerster“ und die Bestwerte; Farben sind
je Halle anders schwer (Spec 0144).

- **Im Code:** `route.grade`, `GRADE_PATTERN`, `normalizeGrade`, `gradeValue`, `gradeChoices`,
  `hardestGrade`
- **Nicht verwenden:** Schwierigkeit (als Feldname), Level, Stufe

### Versuch einer Route

Ein Anlauf an einer [Route](#route); „Versuch“ zählt einen, „Top“ zählt den erfolgreichen mit
(Spec 0144). Nicht zu verwechseln mit der Erfassungsart „Versuch“ einer Übung (Sätze mit Versuchen).

- **Im Code:** `route.attempts`, `routeAttempt`, `withRouteAttempts`
- **Nicht verwenden:** Go, Anlauf (in der Oberfläche)

### Ergebnis einer Route

Wie eine [Route](#route) ausging: **Top** (oben angekommen), **Flash** (Top beim ersten Versuch),
**Projekt** (noch dran) oder **Nicht geschafft**; ohne Ergebnis ist sie **offen**. Tops zählen Top
und Flash zusammen (Spec 0144).

- **Im Code:** `route.result` (`top`, `flash`, `project`, `fail`), `ROUTE_RESULTS`, `routeTop`,
  `withRouteResult`, `isTopped`
- **Nicht verwenden:** Send, Durchstieg, erledigt

### Satz-Countdown

Der Ablauf eines offenen [Satzes](#satz) „Zeit“ in der Satz-Tabelle: ▶ startet 5 s Vorlauf
(„Gleich: Plank“), dann läuft die Zeit des Satzes herunter; am Ende ist der Satz abgehakt, eine
Pause startet nicht (Spec 0148). Ein Zirkel-Lauf des Timers mit einer Station und Bezug auf den Satz (Spec 0144).

- **Im Code:** `startSetCountdown`, `setCountdownView`, `setCountdownLabel`, `SET_COUNTDOWN_LEAD_S`,
  `TimerRun.set`
- **Nicht verwenden:** Stoppuhr, Plank-Timer
