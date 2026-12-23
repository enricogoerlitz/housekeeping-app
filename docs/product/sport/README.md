# Sport – Konzept (Entwurf)

Stand 10.12.2026: Entwurf vom 09.12. (Copilot) mit Enricos Antworten vom 09.12. und seinen Entscheidungen vom 10.12.
(Phase 0, Offline, Datenmodell, Auslieferung). Phase 0 steht in den Specs
[0110](../../specs/0110-sport-geruest/spec.md) und [0111](../../specs/0111-sport-trainingslog/spec.md), der Offline-Weg in
[ADR-0024](../../adr/0024-training-ohne-netz.md), die Auslieferung in [ADR-0025](../../adr/0025-auslieferung-von-sport.md). Entscheidungen und offene Fragen stehen am Ende ([Abschnitt 18](#18-entscheidungen-und-offene-fragen)). Die
Bilder sind statische Entwürfe aus [mockups.html](mockups.html) (im Browser öffnen), keine echten App-Bildschirme.
Der Startkatalog (Sportarten, Körperteile, Geräte, Übungen) steht in [startkatalog.md](startkatalog.md).

## 1. Kurzfassung

- **Eine App, zwei Web-Builds:** „Zuhause“ (das heutige Housekeeping) und „Sport“ unter `/sport/**`. Ein Code, eine
  Datenbank, gleicher Haushalt, gleiche Bausteine – aber eigene Navigation, eigenes Theme, eigenes Symbol und eigene
  Adresse `sport.kuschel-nest.de` (zweiter Web-Build derselben App, ADR-0025). Kein präsenter Umschalter.
- **Gemeinsam sind Kalender und Aktivitäten.** Der Kalender sagt „wann und mit wem“, die Trainingseinheit „was habe
  ich gemacht“. Aus beiden Teilen springt man per Link in den anderen.
- **Erfassen über die Mitschrift:** Im Training tippt, diktiert oder fotografiert man („bank 2x8 75“, Screenshots aus
  Apple Fitness), ein Tipp auf „Übernehmen“ macht daraus einen bearbeitbaren Vorschlag.
- **Planen → abarbeiten → fortschreiben:** Ein Training lässt sich mit Übungen, Sätzen, Gewicht oder Pace planen. Im
  Training darf man beliebig abweichen; danach zeigt die App geplant ↔ gemacht und schlägt die Steigerung fürs
  nächste Mal vor – auf Wunsch gleich im Kalender eingeplant.
- **Mehrere Trainings je Termin:** jeder sein eigenes, das des anderen „für mich übernehmen“ (eigene Gewichte) oder
  „gemeinsam trainieren“ – zwei eigene Trainings, zusammen durchgegangen.
- **Großer Startkatalog** an Geräten und Übungen; Geräte per Foto erkennen, fehlende anlegen, mit KI-Gerätebild zum
  Durchblättern.
- **Pausen-Timer und Zirkeltraining nach Zeit, Diktat, Bestwerte, Duell, Ziele, Körperdaten, Jahresrückblick.**
- **Handy = im Training, Desktop = Auswertung.** Beides im selben Stil.
- **Einbau:** ohne großes Refactoring; ein mittlerer Umbau an genau einer Stelle ([Abschnitt 15](#15-einbau-in-die-codebasis)).
- **Erste Version (Phase 0):** Gerüst mit Volt, Link in den Einstellungen, eigener Web-Build und ein einfaches
  Trainings-Log (Sportart, Dauer, Datum, Person, Notiz), das von Anfang an ohne Netz geht. Timer kommen danach.

![Desktop – Heute](bilder/desk-heute.png)

## 2. Eine App, zwei Web-Builds

| Teil        | Adresse                         | Inhalt                                                                        |
| ----------- | ------------------------------- | ----------------------------------------------------------------------------- |
| **Zuhause** | `house.kuschel-nest.de/…`       | wie heute: Übersicht, Erleben, Kalender, Liste, Haushalt, Agent               |
| **Sport**   | `sport.kuschel-nest.de/sport/…` | Heute, Trainings (Liste, Pläne, Ziele), Trainingsmodus, Fortschritt, Kalender |
| gemeinsam   | beide Builds, derselbe Code     | Kalender (eine Komponente, anderer Filter), Aktivitäten, Haushalt, Anmeldung  |

**Wechseln – bewusst unauffällig (entschieden):**

- Kein Umschalter in Seitenleiste, Kopf oder Tab-Leiste.
- In den Einstellungen (Avatar) steht ein Link-Knopf „Zu Sport“ bzw. „Zu Zuhause“. Mehr nicht.
- Über Inhalte: Kalendereintrag → „Training starten / öffnen“ springt nach Sport; im Training „McFit · 18:00“ springt
  zum Kalendereintrag in Zuhause. Weil Sport eine eigene Adresse hat, ist jeder dieser Sprünge ein Wechsel der Adresse
  (aus einer installierten Web-App öffnet er den Browser oder die andere installierte Web-App).
- „Sport“ auf dem Home-Bildschirm startet immer in Sport, „Housekeeping“ in Zuhause.

## 3. Adresse, Symbol und Auslieferung

**Entschieden (10.12., ADR-0025):** Sport ist ein **zweiter Web-Build derselben App**. Ein Code,
eine Expo-App, eine Datenbank; beim Bauen wählt `EXPO_PUBLIC_APP_VARIANT=home|sport` Name, Symbol, Manifest,
Startbilder, Service Worker und Startseite (`/sport`).

| Umgebung   | Zuhause                      | Sport                        |
| ---------- | ---------------------------- | ---------------------------- |
| Produktion | `house.kuschel-nest.de`      | `sport.kuschel-nest.de`      |
| Vorschau   | `test.house.kuschel-nest.de` | `test.sport.kuschel-nest.de` |

- Je Build eine Azure Static Web App im Tarif Free (dann 4 von 10 im Abonnement, Kosten unverändert); die Pipeline
  baut und liefert beide aus demselben Commit.
- **Ehrlich:** Sport ist eine andere Herkunft. Man meldet sich dort **einmal extra** mit Google an, auf jedem Gerät,
  und Sport hat seinen eigenen lokalen Speicher (erstes Laden wie bei einer Neuinstallation). Abmelden wirkt nur auf
  die eine Adresse. Auf dem iPhone wäre das auch mit einem zweiten Home-Bildschirm-Eintrag unter derselben Adresse so
  gewesen: iOS gibt jedem Eintrag einen eigenen Speicher (Belege in Spec 0110, Entscheidung 3).
- Dafür ist „Sport“ auf iPhone und Android ganz normal installierbar, mit eigenem Namen, Symbol und Startbild, ohne
  Sonderfall im Service Worker von Housekeeping.
- Der Sport-Build zeigt nur `/sport/**` (plus Anmeldung); Kalender und Aktivitäten kommen später als Sport-Seiten mit
  denselben Bausteinen. Beide Builds enthalten heute den ganzen Code (ein Bundle).
- Die Weiterleitung beim Domain-Anbieter aus dem Stand vom 09.12. entfällt.
- Native Apps (später): eine Build-Variante aus demselben Code, nicht Teil dieses Konzepts.

## 4. Begriffe

**Entschieden:** „Sportart“ für die Kategorie, „Trainingseinheit“ für das konkrete Training. Die Begriffe kommen mit
der ersten Spec ins Glossar.

| Begriff                              | Bedeutung                                                               | Beispiel                             |
| ------------------------------------ | ----------------------------------------------------------------------- | ------------------------------------ |
| **Sportart**                         | Kategorie; legt die Grundform der Erfassung fest                        | Krafttraining, Laufen, Bouldern      |
| **Trainingseinheit** (kurz Training) | ein Training einer Person an einem Tag – geplant, laufend oder fertig   | „Oberkörper“, Mi 09.12., Enrico      |
| **Übung**                            | Eintrag im Übungskatalog des Haushalts, mit eigener Erfassungsart       | Bankdrücken, Sit-ups, Boulder        |
| **Satz**                             | ein Durchgang einer Übung: Soll und Ist                                 | Soll 8 × 75 kg, Ist 6 × 77,5 kg      |
| **Trainingsgerät** (kurz Gerät)      | Maschine oder Hilfsmittel; hängt an **keinem** Studio                   | Beinpresse 45°, Matte, Boulderwand   |
| **Mitschrift** (Vorschlag)           | das Eingabefeld im Training: Text und Bilder, Quelle für die KI-Eingabe | „bank 2x8 75“ + 2 Screenshots        |
| **Notiz**                            | freie Bemerkung zum Training (dieselbe Notiz wie an Rezept oder Reise)  | „ab km 6 Seitenstechen“              |
| **Vorlage**                          | wiederverwendbarer Trainingsplan mit Übungen und Zielwerten             | „Oberkörper A“                       |
| **Fortschreibung**                   | Vorschlag fürs nächste Mal aus den heutigen Ergebnissen                 | Bankdrücken +2,5 kg                  |
| **Übernehmen**                       | ein Training eines anderen als eigenes kopieren und anpassen            | Nadja übernimmt Enricos „Oberkörper“ |
| **Gemeinsames Training**             | zwei (oder mehr) eigene Trainings, die zusammen durchgegangen werden    | Enrico und Nadja am selben Plan      |
| **Ziel**                             | messbares Vorhaben einer Person oder gemeinsam                          | 3 × pro Woche; Bankdrücken 90 kg     |

> **Mitschrift statt Notiz** (Enricos Wunsch, anderer Name fürs Eingabefeld): „Mitschrift“ ist mein Vorschlag –
> Alternativen „Logbuch“, „Zettel“. In den Entwürfen steht noch „Notiz“; das wird mit der Spec angepasst. „Notiz“ bleibt
> für die freie Bemerkung am Training.
>
> **Belegte Wörter** (Glossar): „Verlauf“ gehört zum Haushaltsplan – die Sport-Seite heißt „Trainings“. „Vorschlag“
> ist schon die KI-Vorschlagszeile, „Erinnerung“ der Kalender. „Übernehmen“ hat hier zwei Bedeutungen (Mitschrift
> eintragen und Training kopieren); siehe offene Frage 6.

**Grundform je Sportart** und **Erfassungsart je Übung:**

| Grundform der Sportart | Sportarten (Auswahl)                     | Erfassung                                                     |
| ---------------------- | ---------------------------------------- | ------------------------------------------------------------- |
| **Übungen**            | Krafttraining, Kardio, Functional, Matte | Übungen mit Sätzen, je Übung eine Erfassungsart (siehe unten) |
| **Strecke**            | Laufen, Radfahren, Schwimmen, Wandern    | Distanz, Zeit → Pace; Puls, Schritte, Abschnitte (G1, Splits) |
| **Routen**             | Bouldern, Klettern                       | Route (Farbe/Grad) mit Ergebnis: Top, Flash, nicht geschafft  |
| **Einfach**            | Tennis, Tischtennis, Yoga, Kurs          | Dauer und Notiz                                               |

| Erfassungsart der Übung | Beispiel             | Satz                             |
| ----------------------- | -------------------- | -------------------------------- |
| Gewicht × Wiederholung  | Bankdrücken          | 8 × 75 kg                        |
| Wiederholungen          | Sit-ups, Klimmzüge   | 20 Wdh. (optional Zusatzgewicht) |
| Zeit                    | Plank, Seilspringen  | 60 s                             |
| Strecke / Zeit          | Rudergerät, Laufband | 2 000 m · 8:10                   |
| Versuch                 | Boulder „Blau“       | Top nach 3 Versuchen             |

## 5. Datenmodell (Entwurf)

Alle Tabellen sind haushaltsbezogen mit RLS, Grants, pgTAP-Test, Sync-Triggern (Regel 5, Skill `db-change`). **Alle
im Haushalt sehen alles** (entschieden) – es gibt keine privaten Zeilen, also auch keine neue RLS-Art.

**Entschieden (10.12.): Ein Training ist ein Dokument.** Eine Tabelle `workouts`; Übungen und Sätze liegen als
geprüftes JSON (`exercises`, Zod-Schema in `packages/core`) in der Zeile, mit eigener ID je Übung und je Satz. Je
Training werden Änderungen mehrerer Geräte je Satz und Feld zusammengeführt, Löschen gewinnt (ADR-0024, Spec 0223). Kataloge (Sportarten, Übungen, Geräte,
Vorlagen) bleiben Tabellen. Die Zeilen `workout_exercises` und `workout_sets` unten sind damit **keine Tabellen
mehr**, sondern beschreiben die Felder im JSON. Jede Übung im Training trägt ihren Namen als Kopie, damit ein
gelöschter Katalogeintrag nichts zerstört.

| Tabelle                                      | Wichtigste Spalten                                                                                                                                                                                                          | Bemerkung                                                                                                                            |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `sport_types` (Phase 0: feste Liste im Code) | `key`, `name`, `name_key`, `icon`, `log_form` (`exercises` · `distance` · `routes` · `simple`), `sort`                                                                                                                      | Startwerte je Haushalt wie `activity_kinds`                                                                                          |
| `activity_sport_types`                       | `activity_id`, `sport_type_id`                                                                                                                                                                                              | **n : m** – McFit → Kraft; John Reed → Kraft + Kardio                                                                                |
| `equipment`                                  | `name`, `name_key`, `aliases[]`, `kind`, `body_parts[]`, `image_path`, `source_photo_path`                                                                                                                                  | Gerätekatalog; KI-Gerätebild + eigenes Ausgangsfoto; **kein Studio-Bezug**                                                           |
| `exercises`                                  | `name`, `name_key`, `aliases[]`, `body_parts[]`, `log_type`, `equipment_id`, `progression_step`, `progression_rule`                                                                                                         | Übungskatalog; Gerät optional (Matte, Körpergewicht)                                                                                 |
| `workouts`                                   | `member_id`, `sport_type_id`, `status` (geplant · läuft · fertig), `name`, `date`, `started_at`, `duration_s`, Kalender-Bezug, `template_id`, `copied_from_id`, `group_id`, `note`, Lauf-Werte, `feeling`                   | ein Training gehört genau einer Person; `copied_from_id` = übernommen von, `group_id` = gemeinsam durchgegangen; Pace wird berechnet |
| `workout_exercises` (JSON in `workouts`)     | `workout_id`, `exercise_id`, `sort`, `category` (G1, „Blau“ …), `planned`, `skipped`                                                                                                                                        | Übung im Training; `planned` = aus dem Plan, sonst „extra“                                                                           |
| `workout_sets` (JSON in `workouts`)          | `workout_exercise_id`, `sort`, Soll (`target_reps`, `target_weight_kg`, `target_duration_s`, `target_distance_m`, `target_pace_s`), Ist (`reps`, `weight_kg`, `duration_s`, `distance_m`, `outcome`, `attempts`), `done_at` | Soll und Ist in einer Zeile – der Unterschied ist die Grundlage für Diff und Fortschreibung                                          |
| `workout_capture`                            | `workout_id`, `text`, `applied_upto`                                                                                                                                                                                        | Mitschrift (Text) mit Stand der Übernahme                                                                                            |
| `workout_media`                              | `workout_id`, `path`, `thumb_path`, `sort`, `applied_at`                                                                                                                                                                    | Bilder der Mitschrift, vorhandenes Bildmodell (ADR-0016, Spec 0071)                                                                  |
| `workout_templates`                          | `created_by`, `name`, `sport_key`, `exercises` (JSON wie im Training, nur Soll)                                                                                                                                             | Vorlagen des Haushalts (gebaut in Spec 0142); kein `template_id` am Training: „zuletzt benutzt“ über Sportart und Name               |
| `sport_goals`                                | `member_id` (leer = gemeinsam), Art, Zielwert, Zeitraum, Bezug                                                                                                                                                              | Ziele                                                                                                                                |
| `sport_profiles`                             | `member_id`, `height_cm`, `birth_year`, `sex`, `resting_hr`, `max_hr`, `experience`                                                                                                                                         | Körperdaten                                                                                                                          |
| `body_measurements`                          | `member_id`, `date`, `weight_kg`, optional `body_fat_pct`, `waist_cm`                                                                                                                                                       | Gewichtsverlauf                                                                                                                      |

**Kalender-Bezug:** entweder `plan_entry_id` (einzelner Eintrag) oder `series_id` + `occurrence_date` (Termin einer
Serie, die es nur virtuell gibt) – derselbe Weg wie bei den Besuchsbewertungen.

**Mehrere Trainings an einem Termin:** An einem Kalendereintrag können beliebig viele Trainings hängen – das von Enrico, das von Nadja, auch zwei einer Person (erst Kraft, dann Kardio). Eine eigene Tabelle für „gemeinsam“ braucht es nicht: `group_id` verbindet die Trainings, die zusammen durchgegangen werden.

## 6. Erfassen im Training

### Training anlegen – so knapp wie möglich

Ein Blatt mit drei Dingen, „Starten“ öffnet sofort den Trainingsmodus:

1. **Sportart** als Chips, zuletzt benutzte zuerst (vorgewählt aus dem Kalendereintrag).
2. **Name**, vorgeschlagen ohne KI: Name der letzten Einheit dieser Sportart am gleichen Wochentag, sonst die
   Vorlage, sonst „Krafttraining · Mi“. Optional.
3. **Kalender:** heutige passende Einträge werden angeboten („McFit 18:00“ vorgewählt). Kein Eintrag: kein Problem.

Gibt es für heute schon ein **geplantes** Training, öffnet „Starten“ dieses (siehe [Abschnitt 8](#8-training-planen-abarbeiten-fortschreiben)).

### Trainingsmodus (Handy)

![Trainingsmodus](bilder/phone-training.png)

- **Oben:** Name, laufende Zeit, „Fertig“ (Hauptaktion oben rechts); darunter Kalendereintrag (Sprung nach Zuhause)
  und der **Pausen-Timer**.
- **Mitte:** Übungen als Karten, Sätze als Kacheln. Gemachte Sätze voll, **geplante gestrichelt** („12 × 57,5 Soll“).
  Tipp auf eine Soll-Kachel = genau so gemacht; halten = ändern. `+` wiederholt den letzten Satz. Grau darunter:
  „Letztes Mal: 3 × 8 · 72,5 kg“. Neuer Bestwert bekommt einen Rahmen.
- **Unten:** die **Mitschrift** – immer da, immer gespeichert (erst auf dem Gerät, dann am Training), mit Diktat und
  Bildern.
- Bildschirm bleibt an (wie im Kochmodus). Verlässt man den Modus, zeigt eine schmale Leiste „Oberkörper · 34:12 ›“
  über der Tab-Leiste den Weg zurück.

### Pausen-Timer und Zirkeltraining (eigene Phase)

Timer kommen nach Phase 0 als eigene Phase und zuerst **eigenständig** (ohne Training), später an das Abhaken von
Sätzen gekoppelt.

**Zirkeltraining nach Zeit** (Enricos Wunsch vom 10.12.): mehrere Zyklen aus Arbeit und Pause, in Runden.

- Einstellen: Arbeit (s), Pause (s), Anzahl Zyklen bzw. Stationen je Runde, Anzahl Runden, Pause zwischen den Runden,
  Vorlauf (Vorschlag 10 s), optional Stationsnamen („Kniebeuge“, „Plank“ …).
- Ablauf: Vorlauf → Arbeit → Pause → … → Rundenpause → nächste Runde → Fertig mit Gesamtzeit. Ansage 3-2-1, eigene
  Töne für Arbeit und Pause, Phase in großer Farbe, Pausieren, Überspringen, eine Station zurück.
- Vorlagen („Tabata 8 × 20/10“, „Bauch 6 × 45/15“), zuletzt benutzte zuerst.
- Gleiche Grenzen wie beim Pausen-Timer (unten): Bildschirm bleibt an, gerechnet wird mit Uhrzeiten; bei gesperrtem
  Bildschirm oder stummem iPhone kann der Ton ausbleiben – auf dem Gerät prüfen (`navigator.audioSession`), nichts
  versprechen.
- Später speicherbar im Training (Satzart „Zeit“ mit Runden).

**Pausen-Timer:**

- Startet von selbst, wenn ein Satz abgehakt wird; Dauer je Übung (Standard 90 s, schwere Grundübungen 2–3 min),
  am Timer `−15 s` / `+15 s` / „Überspringen“. Die zuletzt gewählte Dauer merkt sich die Übung.
- Großer Countdown beim Antippen, sonst als Chip im Kopf und in der Mini-Leiste.
- Am Ende: Ton und ein kurzes Aufleuchten; auf Android zusätzlich Vibration.
- **Grenzen der Web-App auf dem iPhone:** Safari kann nicht vibrieren, und im Hintergrund gibt es keinen Alarm (Web
  Push ist seit ADR-0017 entfernt). Darum bleibt der Bildschirm im Trainingsmodus an, und der Timer rechnet mit
  Uhrzeiten statt zu zählen – nach dem Zurückkommen stimmt er immer. In einer nativen App später: lokale
  Benachrichtigung.

### Mitschrift → Vorschlag (KI)

Die Mitschrift besteht aus **Text und beliebig vielen Bildern**: Screenshots aus Apple Fitness (Übersicht, Puls,
Splits), ein Foto vom Whiteboard, Fotos vom Laufband-Display – aus dem Album, per Teilen-Menü oder Einfügen/Ziehen
auf dem Desktop.

![KI-Vorschlag](bilder/phone-vorschlag.png)

1. Eine **eigene Erkennung im Code** (`packages/core`) liest die üblichen Muster selbst: „2x8 75“, „3×10 à 60“,
   „5 km 28:30“, „blau top 3“. Ohne Netz und ohne Kosten.
2. Der Rest geht an die KI – mit Übungskatalog (inkl. Aliase), den Übungen im Training und dem **Soll**, falls
   geplant („bank wie geplant, letzter nur 6“ wird verstanden).
3. **Neue Bilder** gehen im selben Aufruf mit: Distanz, Dauer, Pace, Puls Ø/max, Pulszonen, Schritte/min,
   Höhenmeter, Kalorien, km-Splits (werden Abschnitte). Widersprechen sich Bild und Text, steht beides im Vorschlag.
4. Der **Vorschlag** ist ein Blatt (Muster der bearbeitbaren Agent-Vorschläge, Spec 0103): Sätze mit `−`/`+`
   änderbar und abwählbar, Zuordnung sichtbar („rudern“ → „Rudern am Kabel“), unbekannte Übung → „Meintest du …?“
   oder „anlegen“. „Übernehmen“ oben rechts.
5. Übernommene Zeilen werden durchgestrichen, übernommene Bilder bekommen ein ✓ – nichts geht zweimal an die KI.
6. **Fuzzy:** `name_key` wie bei Artikeln, Aliase je Übung, die die App mitlernt (wählt man bei „bank“ einmal
   Bankdrücken, wird „bank“ ein Alias), später die Suche nach Bedeutung (ADR-0022).

### Laufen und andere Strecken

Distanz und Zeit → live **Pace** und km/h, Vergleich mit den letzten Läufen; optional Puls, Schritte/min, Schritte,
daraus **Schrittlänge**. Kategorie G1, G2, Intervalle, Wettkampf; Abschnitte optional. Am schnellsten: Screenshots in
die Mitschrift, „Übernehmen“, prüfen. Gebaut in [Spec 0139](../../specs/0139-sport-strecke/spec.md): die Werte heißen
dort „Strecke“, die Abschnitte „Teilstrecken“, die Kategorie „Belastung“.

![Laufen mit Screenshots](bilder/phone-lauf.png)

### Matte, Bouldern, einfache Sportarten

- **Matte / Körpergewicht:** Sit-ups, Plank, Liegestütze – Übungen ohne Gerät (oder Gerät „Matte“), erfasst als
  Wiederholungen oder Zeit.
- **Bouldern:** je Route Farbe oder Grad (optional Wand-Foto) und Ergebnis **Top · Flash · nicht geschafft**, dazu
  Versuche. Mitschrift: „blau 3 versuche top, schwarz nicht“. Auswertung: Tops je Farbe, schwerste geschaffte Farbe.
- **Einfach** (Tennis, Tischtennis): Dauer, Notiz, fertig.

Gebaut in [Spec 0144](../../specs/0144-sport-bouldern-matte/spec.md): Routen mit Grad (Fontainebleau, UIAA,
französisch), Farbe, Name, Versuchen und Ergebnis (Top, Flash, Projekt, Nicht geschafft), Bestwerte und Auswertung nur
über den Grad (Farben sind je Halle anders schwer); kein Wand-Foto. Matte: „Wiederholungen“ ohne Gewichtsfeld (mit
„Zusatzgewicht“), „Zeit“ mit Satz-Countdown.

## 7. Geräte und Übungen

- **Startkatalog:** rund 70 Geräte und 135 Übungen mit Körperteilen und Aliasen, je Haushalt eingespielt, frei änder-
  und löschbar – Liste in [startkatalog.md](startkatalog.md).
- **Übung ↔ Gerät:** optional; mehrere Übungen am selben Gerät sind normal (Beinpresse, Wadenheben an der Beinpresse).
- **Kein Studio-Bezug (entschieden):** Geräte hängen nicht an McFit oder John Reed. Nichts zu pflegen.
- **Gerät per Foto erkennen:** im Training „Foto“ → Gerät fotografieren → die KI schlägt die wahrscheinlichsten Geräte
  aus dem Katalog vor, dazu die Übungen daran. Nicht dabei → **„Neues Gerät anlegen“** mit vorgeschlagenem Namen, Art
  und Körperteil.
- **KI-Gerätebild:** Aus dem eigenen Foto (Vorlage) erzeugt die KI ein **sauberes Gerätebild** (freigestellt,
  neutraler Hintergrund, einheitlicher Stil) und hängt es ans Gerät – derselbe Weg wie die KI-Fotos mit Vorlage bei
  Rezepten (`photo-window-ai`). Das Ausgangsfoto bleibt als Quelle erhalten. Ein Bild je Gerät (entschieden).
- **Geräte-Galerie:** Geräte als Bild-Kacheln, filterbar nach Körperteil, mit Suche – zum Finden, wenn man den Namen
  nicht kennt („das Ding für die Beine mit der Schräge“). Antippen → Übungen daran → ins Training.
- Startgeräte haben anfangs nur Symbole (Egress); Bilder entstehen, sobald jemand das Gerät fotografiert.

| Gerät erkannt                             | Geräte-Galerie                              |
| ----------------------------------------- | ------------------------------------------- |
| ![Gerät erkannt](bilder/phone-geraet.png) | ![Geräte-Galerie](bilder/phone-geraete.png) |

## 8. Training planen, abarbeiten, fortschreiben

Das war bisher nur angedeutet (Vorlagen, +2,5 kg) und ist jetzt ein eigener Teil.

### Soll und Ist

Jeder Satz hat ein **Soll** (geplant) und ein **Ist** (gemacht). Ein geplantes Training ist eine Trainingseinheit im
Zustand „geplant“ – mit Übungen und Soll-Sätzen (Gewicht × Wdh., Wdh., Zeit, Strecke, Pace, Route). Beim Starten wird
sie „laufend“, bei „Fertig“ „fertig“.

### Woher ein Plan kommt

| Weg                       | Wie                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Nächstes Mal** (häufig) | am Ende eines Trainings aus der Fortschreibung (unten)                                                              |
| **Vorlage**               | „Oberkörper A“ einplanen oder starten; Vorlagen entstehen per „Als Vorlage speichern“ an einem Training (Spec 0142) |
| **Wie letztes Mal**       | letzte Einheit derselben Sportart/Aktivität kopieren, Ist wird Soll; die Fortschreibung gewinnt (Spec 0142)         |
| **Von Hand**              | Übungen per Suchen oder Galerie, Soll-Werte eintragen                                                               |
| **Am Kalendereintrag**    | Termin (auch einer Serie) → „Training planen“                                                                       |

Jeder plant **sein eigenes** Training (Nadja ihres, Enrico seins) – oder übernimmt eins (unten). Die Entscheidung
„Training entsteht beim Start“ gilt weiter für das _automatische_ Anlegen bei Serien – bewusstes Planen legt natürlich vorher an.

### Mehrere Trainings am selben Termin: eigenes, übernehmen, gemeinsam

Enrico und Nadja gehen zusammen zu McFit, trainieren aber oft Unterschiedliches. Drei Fälle, alle am selben
Kalendereintrag:

| Fall                     | Wie                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Jeder sein eigenes**   | Enrico hängt „Oberkörper“ an, Nadja „Beine“. Beide stehen am Eintrag, jeder trainiert für sich.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Für mich kopieren**    | Nadja sieht Enricos (geplantes oder fertiges) Training und tippt „Für mich kopieren“: Sie bekommt eine **eigene Kopie** mit denselben Übungen und Sätzen. Gewichte kommen aus **ihrem** Verlauf je Übung („Letztes Mal Nadja: 35 kg“); hat sie die Übung noch nie gemacht, bleibt das Gewicht leer. Danach ändert sie frei – Enricos Training bleibt unberührt.                                                                                                                                                                      |
| **Gemeinsam trainieren** | Aus einem Training (oder beim Übernehmen) „Gemeinsam trainieren“: Beide haben weiter **ihr eigenes** Training mit eigenen Gewichten, sie werden aber zusammen durchgegangen (`group_id`). Der Trainingsmodus zeigt je Übung eine Zeile pro Person; jeder kann auf seinem Handy erfassen (live über den Sync) oder einer erfasst auf einem Handy für beide (Tipp auf die Zeile der Person). Übungen, die nur einer macht, stehen mit „nur Nadja“ dabei. Der Pausen-Timer läuft je Person („Pause Nadja 0:48 – dann ist Enrico dran“). |

- Bei „Fertig“ bekommt jeder **sein eigenes** geplant ↔ gemacht und seine eigene Fortschreibung; beim Einplanen
  fürs nächste Mal kann man „wieder gemeinsam“ anhaken.
- Gebaut in [Spec 0143](../../specs/0143-sport-gemeinsam/spec.md): „Für mich kopieren“, „Auch für Nadja“ beim
  Planen (der mitgeplante Plan folgt), „Gemeinsam trainieren“ mit Pause je Person und „Nadjas Training auch beenden“;
  „wieder gemeinsam“ beim Einplanen ist dort ein Nicht-Ziel.
- Jeder kann alles sehen und – weil alle im Haushalt alles dürfen – auch für den anderen erfassen; die App merkt
  sich, wer zuletzt geändert hat.

![Gemeinsam trainieren](bilder/phone-gemeinsam.png)

### Abarbeiten – Abweichen ist normal

- Soll-Sätze stehen gestrichelt da. **Ein Tipp = wie geplant**, halten oder Mitschrift = anders gemacht.
- Übungen überspringen, Reihenfolge ändern, zusätzliche Übungen und Sätze – alles jederzeit, ohne Nachfrage.
- Lauf: Soll-Pace und -Distanz stehen über den Feldern; Ist kommt aus Eingabe oder Screenshots.

### Geplant ↔ gemacht und Fortschreibung

![Fertig mit Diff und nächstem Mal](bilder/phone-fertig.png)

Bei „Fertig“ zeigt die App:

1. **Zusammenfassung:** Dauer, Sätze (17 / 18), Volumen bzw. km und Pace.
2. **Geplant ↔ gemacht:** je Übung ✓ wie geplant · ↑ mehr · ↓ weniger · ✕ ausgelassen · ＋ extra – mit den Zahlen
   („Soll 3 × 12 · 57,5 → 12·10·9“).
3. **Nächstes Mal:** ein Vorschlag je Übung, direkt mit `−`/`+` änderbar. Regeln (fest im Code, keine KI):

| Erfassungsart          | Regel                                                                                                                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gewicht × Wiederholung | alle Soll-Wdh. in allen Sätzen geschafft → **+ Schritt** (Standard 2,5 kg; Beine/Kreuzheben 5 kg; Kurzhantel 1 kg; je Übung einstellbar) · nicht geschafft → **halten** · zweimal in Folge nicht geschafft → **−10 %** |
| Wiederholungen         | geschafft → +1 bis +2 Wdh.                                                                                                                                                                                             |
| Zeit                   | geschafft → +5 bis +10 s                                                                                                                                                                                               |
| Laufen G1              | Pace halten, Distanz +10 %                                                                                                                                                                                             |
| Laufen Intervalle      | Soll-Pace erreicht → 3 s/km schneller                                                                                                                                                                                  |
| Bouldern               | 3 Tops in einer Farbe → nächste Farbe als Projekt vorschlagen                                                                                                                                                          |

4. **Einplanen:** der nächste Termin derselben Serie/Aktivität ist vorgewählt („Fr 11.12. · McFit 18:00“), anderes
   Datum wählbar, oder nur „fürs nächste Mal merken“ (wird beim nächsten Start dieser Sportart angeboten). Kein
   Kalendereintrag an dem Tag → die App bietet an, ihn mit der Aktivität anzulegen.

Später möglich: mehrwöchige Pläne („10 km in 8 Wochen“) und „KI, bau mir einen Plan“ (wieder als bearbeitbares Blatt).

## 9. Verknüpfung mit Kalender und Aktivitäten

![Verknüpfung](bilder/verknuepfung.png)

- **Aktivität bekommt Sportarten** (n : m). Daran erkennt die App, dass „McFit“ Sport ist, und schlägt beim Start die
  Sportart vor; mehrere → Auswahl (John Reed: Kraft oder Kardio).
- **Kalendereintrag** (Zuhause _und_ Sport): Abschnitt „Öffnen“ mit „Aktivität“, „Mein Training starten / öffnen /
  planen“ und **allen** Trainings daran („Nadjas Training · Beine · läuft“) mit „Für mich kopieren“ und „Gemeinsam trainieren“; bei Serien eine kleine Liste, wer wann war.
  Geplante Trainings sieht man am Eintrag.
- **Training entsteht beim Start** (entschieden), automatisch nichts auf Vorrat; Zuhause zeigt am Tag „Training
  starten“ („Heute geplant“, Kalender) und springt nach Sport.
- **Training ohne Termin:** bei „Fertig“ fragt die App „Im Kalender eintragen?“ mit passender Aktivität.
- **Aktivität-Seite** (Zuhause): Abschnitt „Trainings hier“ mit Sprung nach Sport.
- **Kalender in Sport:** dieselbe Komponente, Filter „nur Sport“ (umschaltbar), Hantel-Zeichen bei Einträgen mit
  Training.

![Kalendereintrag in Zuhause](bilder/phone-kalender.png)

## 10. UI-Konzept

### Navigation

|     | Handy (Tab-Leiste unten)                                            | Desktop/Tablet (Seitenleiste)                         |
| --- | ------------------------------------------------------------------- | ----------------------------------------------------- |
| 1   | **Heute** – Dashboard                                               | Heute                                                 |
| 2   | **Trainings** – Liste · Pläne · Ziele                               | Trainings                                             |
| 3   | **● Start** (mittig, groß) – Training starten / zurück ins laufende | Fortschritt                                           |
| 4   | **Fortschritt** – Auswertung                                        | Kalender                                              |
| 5   | **Kalender**                                                        | Verwalten: Übungen, Geräte, Sportarten, Aktivitäten ↗ |
|     | Übungen, Geräte, Sportarten, Einstellungen über den Avatar          | Einstellungen über den Avatar (dort „Zu Zuhause“)     |

### Nur ich oder alle – überall

**Entschieden:** Man kann jederzeit **nur sich selbst** sehen, auch auf Heute. Filter „Alle · Nur ich · Nadja“ oben
auf Heute, Trainings, Fortschritt und Sport-Kalender (Desktop als Segment, Handy als Chip „Alle ▾“); er gilt für alle
Sport-Seiten, startet auf „Alle“ und wird je Person gemerkt. Bei „Nur ich“ wird aus dem Duell „Meine Woche“.

### Seiten

- **Heute:** als Nächstes (Kalender oder geplantes Training) mit „Training starten“; **Duell der Woche**
  (Trainings, Minuten, km, Tagesraster, Serie); Schnellstart je Sportart; neue Bestwerte; letzte Trainings; Ziele.
- **Trainings:** Liste aller Trainings (filterbar nach Person, Sportart, Ort), Pläne (geplante Trainings und Vorlagen), Ziele.
  Desktop: Liste links, Training rechts.
- **Training (Detail):** wie der Trainingsmodus zum Nachlesen und Bearbeiten, mit geplant ↔ gemacht und Kommentaren.
- **Fortschritt** (gebaut in Spec 0233): „Überblick“ mit Woche, Monat, Jahr je Sportart und dem Jahr in Monaten; je
  Sportart ihre Frage: Laufen Pace-Trend, Bestzeiten und alle Läufe, Bouldern Tops je Grad und offene Projekte, Kraft
  Körperteile (zuletzt, Sätze der Woche) und je Übung Gewicht / Volumen / geschätztes 1RM mit Ziellinien. Kilometer
  nur innerhalb einer Sportart. Reiter Körper und Ziele.

| Heute (Handy)                    | Pläne und Ziele                             |
| -------------------------------- | ------------------------------------------- |
| ![Heute](bilder/phone-heute.png) | ![Pläne und Ziele](bilder/phone-plaene.png) |

![Desktop – Fortschritt](bilder/desk-fortschritt.png)

### Theme und Grundsätze von Sport

- Eigene Theme-Familie **„Volt“** (entschieden): Graphit + Limette, hell und dunkel. Sport folgt der Einstellung
  Hell/Dunkel/System; nur Trainingsmodus und Timer sind immer dunkel. Limette ist Fläche mit dunkler Schrift, nie
  Schrift auf hellem Grund (Kontrast). Volt steht nicht in der Theme-Auswahl von Zuhause. Gleiche Bausteine, andere
  Tokens. Enrico und Nadja haben je eine feste Farbe (Speicherort kommt mit dem Duell).
- **DESIGN.md gilt für Zuhause** („Ruhe statt Druck / kein Wettbewerb“ bleibt dort). Sport bekommt einen eigenen
  Abschnitt (entschieden, kommt mit Spec 0110, damit Reviews Serien und Duell nicht anmahnen):
  1. **Messen ist erwünscht:** Duell, Bestwerte, Serien, Vergleich mit dem letzten Mal – ohne Punkte und
     Wochensieger. Alle sehen alles; wer nur sich sehen will, filtert.
  2. **Ein Tipp im Training:** alles Häufige einhändig mit einem Tipp; Mitschrift statt Formular.
  3. **Zahlen sind die Bühne**, große tabellarische Ziffern; Bilder nur bei Geräten.
  4. Farben weiterhin nur über Tokens.

## 11. Ziele

| Art        | Beispiel                                       | Anzeige                                                  |
| ---------- | ---------------------------------------------- | -------------------------------------------------------- |
| Häufigkeit | 3 × pro Woche                                  | Balken auf Heute, Serie zählt Wochen mit erreichtem Ziel |
| Menge      | 100 km im Monat, 20 Stunden im Quartal         | Balken, Hochrechnung                                     |
| Leistung   | Bankdrücken 90 kg bis 31.03., 5 km unter 25:00 | Ziellinie im Diagramm, „reicht die Fortschreibung?“      |
| Gemeinsam  | zusammen 400 km in 2027                        | ein Balken, zwei Farben                                  |

## 12. Körperdaten und Gewicht

- **Profil je Person:** Größe, Geburtsjahr, Geschlecht; optional Ruhepuls, Maximalpuls (sonst geschätzt) und
  Erfahrung. Alles optional, **für den Haushalt sichtbar** (entschieden: „wir sind Partner, kein Geheimnis“).
- **Gewicht** (optional Körperfett, Bauchumfang) als Verlauf; Diagramm unter Fortschritt → Körper.
- **Erinnerung einmal im Monat:** Mitteilung hinter der Glocke (ADR-0017) „Gewicht nachtragen?“ mit Eingabefeld im
  Blatt; danach Ruhe bis zum nächsten Monat. Abschaltbar.
- **Wofür:** faires Duell (Kraft relativ zum Körpergewicht), Pulszonen für G1/G2, grobe Kalorien je Training (als
  Schätzung markiert), passende Startgewichte und Schritte für Pläne.

## 13. Apple Fitness / Health

Enricos Wunsch: Daten der Apple Watch direkt holen. **Eine Web-App (PWA) kann HealthKit nicht lesen** – dafür gibt
es keine Schnittstelle im Browser, nur in nativen Apps. Was trotzdem geht:

| Weg                              | Wie                                                                                                                                                                                                                                                                                                                                                                                  | Bewertung                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1 – Screenshots + KI**         | Screenshots aus Apple Fitness in die Mitschrift (Abschnitt 6)                                                                                                                                                                                                                                                                                                                        | geht sofort, ein paar Tipps je Lauf                                                                                                                                              |
| **2 – Kurzbefehl-Brücke**        | Ein Apple-Kurzbefehl liest mit „Health-Samples suchen“ das letzte Training (Distanz, Dauer, Puls …) und schickt es an die App: (a) an eine Edge Function mit persönlichem Import-Schlüssel → erscheint als Vorschlag „neues Training von der Watch“, oder (b) als Text in die Zwischenablage → in der App „Einfügen“. Auslöser von Hand oder als Automation „Watch-Training beendet“ | fast automatisch; **im Prototyp prüfen**, welche Werte der Kurzbefehl wirklich liefert und ob die Automation ohne Rückfrage läuft. (a) braucht einen Schlüssel → kritischer Pfad |
| **3 – Export der Health-App**    | `Export.zip` einmalig hochladen, die App liest die Trainings                                                                                                                                                                                                                                                                                                                         | gut für die Historie, nicht für den Alltag                                                                                                                                       |
| **4 – Native App mit HealthKit** | sobald es native Builds gibt (ADR-0001), Trainings direkt lesen                                                                                                                                                                                                                                                                                                                      | die echte Lösung, später                                                                                                                                                         |

Empfehlung: 1 ab dem Start, 2 als Prototyp (erst Zwischenablage, dann Schlüssel), 4 mit den nativen Apps.

## 14. Weitere Ideen (entschieden 09.12.)

| Idee                                                         | Entscheidung                                |
| ------------------------------------------------------------ | ------------------------------------------- |
| Diktat im Training                                           | ja                                          |
| Pausen-Timer                                                 | ja, gebraucht → Abschnitt 6                 |
| „Wie letztes Mal“                                            | ja → Abschnitt 8                            |
| AI Agent kennt Sport                                         | nein                                        |
| Jahresrückblick (Spec 0081) um Sport ergänzen                | ja                                          |
| Gemeinsam trainieren live (anderes Training mitlaufen sehen) | offen, ergibt sich aus Sync fast von selbst |
| Apple Fitness                                                | ja, so weit möglich → Abschnitt 13          |

## 15. Einbau in die Codebasis

Kurz: **Die Architektur trägt das schon.** Pakete, Theme-System, Sync und Router sind so gebaut, dass ein zweiter
Teil daneben passt. Eine Stelle ist fest auf Zuhause verdrahtet und wird einmal wiederverwendbar gemacht.

### Ordnerstruktur

```text
apps/app/src/app/
  (tabs)/                 ← Zuhause, bleibt wie es ist (URLs ändern sich nicht)
  sport/                  ← NEU: Expo-Router-Segment → /sport/**
    _layout.tsx           ← Sport-Tabs (dieselbe Hülle wie Zuhause, andere Einträge)
    index.tsx             ← Heute
    trainings/…           ← Verlauf, Pläne, Ziele, Training-Detail
    training/[id].tsx     ← Trainingsmodus (Vollbild wie Kochmodus)
    fortschritt.tsx
    kalender.tsx          ← vorhandene Kalender-Seite mit Filter „Sport“
apps/app/src/features/sport/   ← NEU: alle Sport-Bildschirme und -Teile
packages/core/src/sport/       ← NEU: reine Logik (Mitschrift-Erkennung, Pace, Bestwerte, 1RM, Diff, Fortschreibung, Timer, Fuzzy-Treffer)
packages/api/src/commands-sport*.ts, hooks  ← NEU: Schreibwege und Lese-Hooks
packages/ui/src/themes/volt.ts ← NEU: Sport-Theme
supabase/migrations/…          ← NEU: Tabellen aus Abschnitt 5, Startkatalog
```

**Kein eigenes Paket und kein eigenes Expo-Projekt:** Sport ist ein zweiter Web-Build derselben App (ADR-0025). Ein
eigenes Expo-Projekt wäre das große Refactoring (Anmeldung, Cache,
Kalender über Paketgrenzen) ohne Nutzen. Die Trennung entsteht über `features/sport` + Route `sport/` + eine
Lint-Regel: `features/sport/**` importiert aus Zuhause nur `calendar`, `activities`, `shell`, `comments`; Zuhause
importiert aus Sport nur einen kleinen Einstieg (Knopf „Training starten“, Abschnitt „Trainings hier“).

### Wird wiederverwendet (ohne Änderung)

| Baustein                                                                          | Wo im Sportmodul                                   |
| --------------------------------------------------------------------------------- | -------------------------------------------------- |
| `Sheet` (runterziehbares Blatt), `ConfirmHost`, `Toast`                           | Training anlegen, KI-Vorschlag, Fertig, Auswahl    |
| `Screen`/`ScreenHeader`, `TabBar`, `Sidebar`, `ListDetail`                        | alle Seiten, Navigation                            |
| `SearchOrCreate`, `SuggestionPanel`                                               | Übung/Gerät suchen oder anlegen, ohne Dubletten    |
| `Chip`, `ChoiceChips`, `SwipeRow`, `ReorderList`, `TimeField`                     | Sportart, Sätze löschen, Übungen sortieren, Zeiten |
| `DictationField`, Foto-Import mit KI, Mehrfach-Fotos (Spec 0071)                  | Mitschrift mit Text und Bildern                    |
| `photo-window-ai` (KI-Foto mit Vorlage)                                           | KI-Gerätebild aus eigenem Foto                     |
| `use-wake-lock`, Vollbild-Muster des Kochmodus                                    | Trainingsmodus, Pausen-Timer                       |
| Agent-Vorschläge bearbeiten (Spec 0103)                                           | Vorschlag aus der Mitschrift                       |
| Mitteilungen hinter der Glocke (ADR-0017)                                         | monatliche Gewichts-Erinnerung                     |
| Kommentare, Mitglieder, Haushalt, Anmeldung, Sync, Offline-Banner, Update-Hinweis | unverändert                                        |

### Wird angepasst (klein bis mittel)

| #   | Stelle                                           | Heute                                                                        | Änderung                                                                                                                                                                                     | Größe                                           |
| --- | ------------------------------------------------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 1   | `app/(tabs)/_layout.tsx`                         | Hülle (Banner, Tab-/Seitenleiste, Übergänge) **und** Zuhause-Inhalt in einem | Hülle als `ExperienceTabs` nach `features/shell`, Inhalt als Konfiguration. Zuhause wird ein kurzer Aufruf, Sport ein zweiter. Eigener PR vorab, ohne Verhaltensänderung (Spec 0110, Task 0) | **mittel**, mechanisch, durch Tests abgesichert |
| 2   | `Origin`/`SECTION_START` in `core/url-params.ts` | feste Liste der Zuhause-Bereiche                                             | Bereich `sport` ergänzen (Phase 0), sonst fällt `/sport` auf „Verwalten“                                                                                                                     | klein                                           |
| 3   | Root-`Themed` in `app/_layout.tsx`               | ein Theme für alles                                                          | Theme nach Web-Build, **an der Wurzel**, damit auch Anmeldung, Bestätigungen, Toasts und Blätter Volt haben                                                                                  | klein                                           |
| 4   | Einstellungen                                    | ein `themeId`                                                                | Link-Knopf „Zu Sport“ / „Zu Zuhause“; `sportThemeId` erst mit einem zweiten Sport-Theme                                                                                                      | klein                                           |
| 5   | Seitenleiste                                     | `AppSidebar` fest Zuhause                                                    | Sport bekommt eine eigene kleine Seitenleiste aus dem vorhandenen `Sidebar`                                                                                                                  | klein                                           |
| 6   | Kalender                                         | zeigt alles, Aktionen nur Zuhause                                            | Filter „nur Sport“, Steckplatz „Training starten / öffnen / planen“; Achtung: feste Zuhause-Pfade im Kalender                                                                                | klein–mittel                                    |
| 7   | Aktivitäten                                      | Art (`kind_id`)                                                              | Feld „Sportarten“, Abschnitt „Trainings hier“                                                                                                                                                | klein                                           |
| 8   | Web-Build                                        | ein Build, eine Static Web App                                               | Variante `EXPO_PUBLIC_APP_VARIANT`, je Build Kopf, Manifest, Symbole, Service Worker; 2 SWAs, Pipeline (ADR-0025)                                                                            | mittel                                          |
| 9   | KI                                               | Agent, Rezept-Import, KI-Fotos                                               | drei schmale Aufrufe: Mitschrift → Sätze (Text + Bilder), Gerät erkennen, Gerätebild erzeugen (wie Rezept-Import/KI-Foto, eigene Anweisung, strukturierte Antwort)                           | mittel                                          |

### Offline im Training (entschieden: gleich vollständig)

Regel 4 erlaubt Schreiben ohne Netz nur im Einkaufsmodus und beim Packen. Im Studio (Keller) ist oft kein Netz, darum
werden Trainings der dritte Offline-Fall – schon ab dem ersten Trainings-Log (Enrico, 10.12. bestätigt). Der Weg steht in
[ADR-0024](../../adr/0024-training-ohne-netz.md) (vorgeschlagen): ganzes Dokument je Training mit Geräte-ID über die
gemeinsame, in „Offline-Warteschlange“ umbenannte Warteschlange, zuletzt geändert gewinnt, Löschen gewinnt. Was davon
in welcher Phase greift:

- **Offline geht:** Training starten (die App vergibt die ID), geplantes Training abarbeiten, Übungen und Sätze
  hinzufügen/ändern/löschen, Mitschrift schreiben, Bilder anhängen (bleiben auf dem Gerät, Upload bei Netz), lokale
  Erkennung übernehmen, Pausen-Timer, Fertig inkl. Fortschreibung und Einplanen.
- **Online bleibt:** KI-Übernahme, Geräte-Erkennung und KI-Gerätebild (warten sichtbar, „sobald wieder Netz da ist“);
  neue Katalog-Einträge offline als „vorläufig“ am Training, beim Senden angelegt oder zugeordnet.
- **Warteschlange:** die vorhandene geordnete Warteschlange (`packages/core/src/store-queue.ts`) bekommt die
  Trainings-Einträge und heißt danach „Offline-Warteschlange“ (eigener PR ohne Verhaltensänderung).
- **Konflikte:** ein Training gehört einer Person und wird praktisch auf einem Gerät erfasst: je **Training** gewinnt
  der zuletzt geänderte Stand ganz (seit 23.12.2026 zusammengeführt je Satz, Spec 0223), Löschen gewinnt (außer „Rückgängig“); Übungen und Sätze haben eigene IDs.
- **Fertig mit Fortschreibung** ist damit ein Speichern des Dokuments, keine Mehrschritt-Aktion; das Einplanen fürs
  nächste Mal legt ein zweites Training an.
- **Anzeige:** dezentes „wird gesendet“, kein Fehler-Rot; die Daten stehen sofort im lokalen Cache (ADR-0011).

## 16. Kosten (grob)

Supabase: einige Tabellen, kleine Zeilen – unkritisch. Azure Static Web Apps: unverändert (Free). KI: ein kurzer
Aufruf je „Übernehmen“ (die lokale Erkennung spart die meisten); Bild-Aufrufe und Gerätebilder kosten mehr, sind aber
selten. Bilder werden vor dem Hochladen verkleinert, Listen zeigen Vorschaubilder, das große Bild lädt erst beim Öffnen
(Egress, Spec 0071); übernommene Screenshots bleiben nur in kleiner Fassung (entschieden).

## 17. Reihenfolge (je eine Spec)

Neu geschnitten am 10.12.: kleinere Phasen, jede einzeln in der Vorschau prüfbar. Spec-Nummern vergibt der Skill `spec`
der Reihe nach; nur Phase 0 hat schon welche.

| Phase | Inhalt                                                                                                                                                                                                                                  | Ergebnis                                             |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 0     | ADR-0024, ADR-0025; [0110](../../specs/0110-sport-geruest/spec.md) Gerüst, Volt, Link, eigener Web-Build; [0111](../../specs/0111-sport-trainingslog/spec.md) Trainings-Log ohne Netz – beide zusammen in der nächsten Veröffentlichung | Sport anfassen, Trainings eintragen – auch im Keller |
| 1     | Timer: Pausen-Timer und **Zirkeltraining nach Zeit** (Runden, Arbeit/Pause, Rundenpause, Vorlauf, Vorlagen), eigenständig                                                                                                               | im Studio und zu Hause sofort nutzbar                |
| 2     | Katalog: Sportarten als Tabelle (dieselben Schlüssel), Aktivität ↔ Sportart, Übungen und Geräte mit Startwerten, Verwalten-Seiten                                                                                                       | Grundlage für Übungen                                |
| 3     | Trainingsmodus: Übungen und Sätze per Tipp im Dokument, „Letztes Mal“, Bestwert-Rahmen, Pausen-Timer beim Abhaken                                                                                                                       | Krafttraining erfassen                               |
| 4     | Mitschrift mit lokaler Erkennung und KI (Text + Bilder), Diktat; Laufen/Strecke                                                                                                                                                         | schnelles Erfassen, Apple-Fitness-Bilder             |
| 5     | Kalender und Aktivitäten in Sport (mehrere Trainings je Termin), Personen-Filter                                                                                                                                                        | trainieren mit Kalender                              |
| 6     | Planen mit Soll/Ist, Fortschreibung, Einplanen, Vorlagen, „Wie letztes Mal“                                                                                                                                                             | Training mit Plan und Steigerung                     |
| 7     | Übernehmen und gemeinsam trainieren                                                                                                                                                                                                     | zu zweit                                             |
| 8     | Gerät per Foto, KI-Gerätebild, Galerie; Matte, Bouldern                                                                                                                                                                                 | Geräte finden, alle Übungsarten                      |
| 9     | Heute mit Duell, Fortschritt (Desktop), Ziele, Körperdaten mit Monats-Erinnerung                                                                                                                                                        | Auswertung und Motivation                            |
| 10    | Jahresrückblick mit Sport, Kurzbefehl-Brücke für Apple Health (Prototyp)                                                                                                                                                                | Rückblick, Watch-Daten fast automatisch              |

## 18. Entscheidungen und offene Fragen

### Entschieden (09.12.)

| Thema                       | Entscheidung                                                                                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Begriffe                    | Sportart + Trainingseinheit                                                                                                                    |
| Domain                      | `/sport` reicht; `sport.kuschel-nest.de` als Weiterleitung bei wint.global, wenn möglich                                                       |
| Wechsel Zuhause/Sport       | kein präsenter Umschalter, nur Link-Knopf in den Einstellungen                                                                                 |
| Training entsteht           | beim Start; bewusstes Planen legt vorher an                                                                                                    |
| Offline im Training         | gleich vollständig (ADR vor Phase 1)                                                                                                           |
| Sichtbarkeit                | alle im Haushalt sehen alles, auch Körperdaten; Filter „Nur ich“ überall, startet auf „Alle“                                                   |
| Wettbewerb                  | Duell, Bestwerte, Serien; keine Punkte, keine Wochensieger                                                                                     |
| Geräte                      | großer Startkatalog; Foto-Erkennung, anlegen, KI-Gerätebild; **ein Bild je Gerät, kein Studio**                                                |
| Mehrere Trainings je Termin | ja: jeder sein eigenes, „Für mich kopieren“ (eigene Kopie, eigene Gewichte), „Gemeinsam trainieren“ (eigene Trainings, zusammen durchgegangen) |
| Für beide planen            | ja: Option „auch für Nadja“ beim Planen – Nadja bekommt automatisch eine übernommene Kopie mit ihren Gewichten                                 |
| Screenshots nach Übernahme  | behalten, nur als kleine Fassung                                                                                                               |
| Ideen                       | Diktat, Pausen-Timer, „Wie letztes Mal“, Jahresrückblick: ja; AI Agent: nein                                                                   |

### Entschieden (10.12.)

| Thema            | Entscheidung                                                                                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 0          | Gerüst `/sport`, Theme Volt nah an den Entwürfen, Link in den Einstellungen, **einfaches Trainings-Log** (Sportart, Dauer, Notiz, Datum, Person); **noch kein Timer**      |
| Timer            | eigene spätere Phase: Pausen-Timer und Zirkeltraining nach Zeit (mehrere Zyklen Arbeit/Pause, Runden, Rundenpause)                                                         |
| Offline          | Trainings erfassen geht von Anfang an vollständig ohne Netz (Entscheidung vom 09.12. bestätigt); ADR-0024 vor der Log-Spec                                                 |
| Datenmodell      | ein Training = ein Dokument: Tabelle `workouts`, Übungen und Sätze als Zod-geprüftes JSON mit IDs je Satz; Kataloge bleiben Tabellen; je Training gewinnt der letzte Stand |
| Auslieferung     | eine Expo-App, ein Code, eine Datenbank, **zwei Web-Builds**; Sport unter `sport.kuschel-nest.de` (Vorschau `test.sport.…`) auf eigenen Static Web Apps (ADR-0025)         |
| Anmeldung        | Sport ist eine andere Adresse: einmal extra anmelden je Gerät, eigener lokaler Speicher                                                                                    |
| Wechsel          | Link „Zu Sport“ in den Einstellungen öffnet die Sport-Adresse, „Zu Zuhause“ zurück                                                                                         |
| Sportarten       | in Phase 0 **feste Liste im Code** (18 Werte, stabile Schlüssel, das Training speichert den Schlüssel); kein „+ Neue Sportart“; Tabelle erst mit dem Katalog               |
| Austritt         | Verlässt jemand den Haushalt, **bleiben seine Trainings** als „Ehemaliges Mitglied“; jedes Mitglied darf sie löschen, ändern nicht mehr (wie Kommentare, Spec 0109)        |
| Konflikte        | je Training gewinnt der zuletzt **geänderte** Stand nach Geräte-Uhr, gekappt auf die Serverzeit (ADR-0024)                                                                 |
| Veröffentlichung | 0110 und 0111 gehen **zusammen** in die nächste Veröffentlichung                                                                                                           |

Die Zeile „Domain“ vom 09.12. (Weiterleitung beim Anbieter) ist damit überholt.

### Noch offen

| #   | Frage                                                                                                  | Empfehlung                                                                         |
| --- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| 1   | Name des Eingabefelds: „Mitschrift“? (Alternativen „Logbuch“, „Zettel“)                                | Mitschrift                                                                         |
| 2   | Startkatalog ([startkatalog.md](startkatalog.md)): streichen, ergänzen?                                | durchsehen                                                                         |
| 3   | Fortschreibungs-Regeln (2,5 / 5 / 1 kg, halten, −10 % nach zweimal verfehlt) so als Standard?          | entschieden 11.12. (Spec 0140): ja, je Übung „Steigern um“ und „Halten“ im Katalog |
| 4   | Kurzbefehl-Brücke: erst Zwischenablage (ohne Schlüssel), dann Edge Function mit Import-Schlüssel?      | ja, in dieser Reihenfolge                                                          |
| 5   | Stil der KI-Gerätebilder: freigestellt auf neutralem Grund, einheitlich hell/dunkel passend zum Theme? | ja                                                                                 |
| 6   | „Übernehmen“ doppelt belegt: Training kopieren heißt „Für mich kopieren“, Mitschrift „Eintragen“?      | entschieden 11.12. (Spec 0143): ja                                                 |
| 7   | Wann zählt eine Aktivität als Sport: hat Sportart **oder** Aktivitätsart „Sport“?                      | hat Sportart                                                                       |
| 8   | Körperdaten (Phase 9) beim Austritt: bleiben wie die Trainings oder gehen mit?                         | wie Trainings: bleiben                                                             |
| 9   | Vergessenes laufendes Training (ab Trainingsmodus): nach 6 h „fertig“ vorschlagen, je Person eins?     | ja                                                                                 |
