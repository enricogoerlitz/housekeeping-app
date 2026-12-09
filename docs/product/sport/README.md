# Sport – Konzept (Entwurf)

Stand 09.12.2026, Copilot, mit Enricos Antworten vom selben Tag. Ein Entwurf zum gemeinsamen Ausarbeiten, noch keine
Spec. Entscheidungen und offene Fragen stehen am Ende ([Abschnitt 18](#18-entscheidungen-und-offene-fragen)). Die
Bilder sind statische Entwürfe aus [mockups.html](mockups.html) (im Browser öffnen), keine echten App-Bildschirme.
Der Startkatalog (Sportarten, Körperteile, Geräte, Übungen) steht in [startkatalog.md](startkatalog.md).

## 1. Kurzfassung

- **Eine App, zwei Erlebnisse:** „Zuhause“ (das heutige Housekeeping) und „Sport“ unter `/sport/**`. Gleiche
  Anmeldung, gleicher Haushalt, gleiche Datenbank, gleiche Bausteine – aber eigene Navigation, eigenes Theme, eigener
  Aufbau, eigenes App-Icon, als zweite App installierbar. Kein präsenter Umschalter.
- **Gemeinsam sind Kalender und Aktivitäten.** Der Kalender sagt „wann und mit wem“, die Trainingseinheit „was habe
  ich gemacht“. Aus beiden Erlebnissen springt man per Link ins andere.
- **Erfassen über die Mitschrift:** Im Training tippt, diktiert oder fotografiert man („bank 2x8 75“, Screenshots aus
  Apple Fitness), ein Tipp auf „Übernehmen“ macht daraus einen bearbeitbaren Vorschlag.
- **Planen → abarbeiten → fortschreiben:** Ein Training lässt sich mit Übungen, Sätzen, Gewicht oder Pace planen. Im
  Training darf man beliebig abweichen; danach zeigt die App geplant ↔ gemacht und schlägt die Steigerung fürs
  nächste Mal vor – auf Wunsch gleich im Kalender eingeplant.
- **Mehrere Trainings je Termin:** jeder sein eigenes, das des anderen „für mich übernehmen“ (eigene Gewichte) oder
  „gemeinsam trainieren“ – zwei eigene Trainings, zusammen durchgegangen.
- **Großer Startkatalog** an Geräten und Übungen; Geräte per Foto erkennen, fehlende anlegen, mit KI-Gerätebild zum
  Durchblättern.
- **Pausen-Timer, Diktat, Bestwerte, Duell, Ziele, Körperdaten, Jahresrückblick.**
- **Handy = im Training, Desktop = Auswertung.** Beides im selben Stil.
- **Einbau:** ohne großes Refactoring; ein mittlerer Umbau an genau einer Stelle ([Abschnitt 15](#15-einbau-in-die-codebasis)).

![Desktop – Heute](bilder/desk-heute.png)

## 2. Eine App, zwei Erlebnisse

| Erlebnis    | Adresse      | Inhalt                                                                          |
| ----------- | ------------ | ------------------------------------------------------------------------------- |
| **Zuhause** | `/…`         | wie heute: Übersicht, Erleben, Kalender, Liste, Haushalt, Agent                 |
| **Sport**   | `/sport/…`   | Heute, Trainings (Verlauf, Pläne, Ziele), Trainingsmodus, Fortschritt, Kalender |
| gemeinsam   | beide Seiten | Kalender (eine Komponente, anderer Filter), Aktivitäten, Haushalt, Anmeldung    |

**Wechseln – bewusst unauffällig (entschieden):**

- Kein Umschalter in Seitenleiste, Kopf oder Tab-Leiste.
- In den Einstellungen (Avatar) steht ein Link-Knopf „Zu Sport“ bzw. „Zu Zuhause“. Mehr nicht.
- Über Inhalte: Kalendereintrag → „Training starten / öffnen“ springt nach Sport; im Training „McFit · 18:00“ springt
  zum Kalendereintrag in Zuhause. Zurück führt jeweils wieder hin.
- Die installierte Sport-App startet immer in Sport, die Housekeeping-App in Zuhause.

## 3. Adresse, Icon und „zweite App“

### `sport.kuschel-nest.de`

**Entschieden:** `house.kuschel-nest.de/sport` reicht. `sport.kuschel-nest.de` ist „nice to have“ als
**Weiterleitung beim Domain-Anbieter** (wint.global) auf `https://house.kuschel-nest.de/sport` – ob wint.global
HTTPS-Weiterleitungen für Subdomains kann, prüfen wir im Kundenbereich. Alternative ohne Anbieter: zweite Domain an der
Static Web App (Free erlaubt 2); weil `house…` Standard-Domain ist, leitet Azure um, **aber mit gleichem Pfad**
(`sport.kuschel-nest.de/sport` → `house…/sport`).

Keine echte zweite Adresse ohne Weiterleitung: anderer Browser-Speicher = eigene Anmeldung, eigener Cache, und Sprünge
zwischen Sport und Zuhause würden die App verlassen.

### Eigenes Icon, installierbar als zweite App (PWA)

- Der Build legt neben `dist/index.html` eine **`dist/sport/index.html`** mit eigenem Kopf ab: Titel „Sport“,
  eigenes Manifest, `apple-touch-icon`, Favicon, Startbilder, `theme-color`. `staticwebapp.config.json` bekommt
  `"/sport/*" → "/sport/index.html"`. So sehen iOS und Android beim „Zum Home-Bildschirm“ sofort das richtige Icon.
- Sport-Manifest: eigene `id` (`/sport`), `start_url: /sport`, eigener Name und Icons; `scope` bleibt `/`, damit
  Sprünge nach Zuhause in der Sport-App bleiben.
- **Im Prototyp prüfen:** iOS gibt jeder Home-Bildschirm-App nach meinem Kenntnisstand einen eigenen Speicher – in der
  Sport-App meldet man sich dann einmal extra an (ein Tipp). Android teilt den Speicher.
- Native Apps (später): eine Build-Variante aus demselben Code, nicht Teil dieses Konzepts.

## 4. Begriffe

**Entschieden:** „Sportart“ für die Kategorie, „Trainingseinheit“ für das konkrete Training. Die Begriffe kommen mit
der ersten Spec ins Glossar.

| Begriff                              | Bedeutung                                                                 | Beispiel                             |
| ------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------ |
| **Sportart**                         | Kategorie; legt die Grundform der Erfassung fest                          | Krafttraining, Laufen, Bouldern      |
| **Trainingseinheit** (kurz Training) | ein Training einer Person an einem Tag – geplant, laufend oder fertig     | „Oberkörper“, Mi 09.12., Enrico      |
| **Übung**                            | Eintrag im Übungskatalog des Haushalts, mit eigener Erfassungsart         | Bankdrücken, Sit-ups, Boulder        |
| **Satz**                             | ein Durchgang einer Übung: Soll und Ist                                   | Soll 8 × 75 kg, Ist 6 × 77,5 kg      |
| **Trainingsgerät** (kurz Gerät)      | Maschine oder Hilfsmittel; hängt an **keinem** Studio                     | Beinpresse 45°, Matte, Boulderwand   |
| **Mitschrift** (Vorschlag)           | das Eingabefeld im Training: Text und Bilder, Quelle für die KI-Übernahme | „bank 2x8 75“ + 2 Screenshots        |
| **Notiz**                            | freie Bemerkung zum Training, bleibt so stehen                            | „ab km 6 Seitenstechen“              |
| **Vorlage**                          | wiederverwendbarer Trainingsplan mit Übungen und Zielwerten               | „Oberkörper A“                       |
| **Fortschreibung**                   | Vorschlag fürs nächste Mal aus den heutigen Ergebnissen                   | Bankdrücken +2,5 kg                  |
| **Übernehmen**                       | ein Training eines anderen als eigenes kopieren und anpassen              | Nadja übernimmt Enricos „Oberkörper“ |
| **Gemeinsames Training**             | zwei (oder mehr) eigene Trainings, die zusammen durchgegangen werden      | Enrico und Nadja am selben Plan      |
| **Ziel**                             | messbares Vorhaben einer Person oder gemeinsam                            | 3 × pro Woche; Bankdrücken 90 kg     |

> **Mitschrift statt Notiz** (Enricos Wunsch, anderer Name fürs Eingabefeld): „Mitschrift“ ist mein Vorschlag –
> Alternativen „Logbuch“, „Zettel“. In den Entwürfen steht noch „Notiz“; das wird mit der Spec angepasst. „Notiz“ bleibt
> für die freie Bemerkung am Training.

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

| Tabelle                                       | Wichtigste Spalten                                                                                                                                                                                                          | Bemerkung                                                                                                                            |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `sport_types`                                 | `name`, `name_key`, `icon`, `log_form` (`exercises` · `distance` · `routes` · `simple`), `sort`                                                                                                                             | Startwerte je Haushalt wie `activity_kinds`                                                                                          |
| `activity_sport_types`                        | `activity_id`, `sport_type_id`                                                                                                                                                                                              | **n : m** – McFit → Kraft; John Reed → Kraft + Kardio                                                                                |
| `equipment`                                   | `name`, `name_key`, `aliases[]`, `kind`, `body_parts[]`, `image_path`, `source_photo_path`                                                                                                                                  | Gerätekatalog; KI-Gerätebild + eigenes Ausgangsfoto; **kein Studio-Bezug**                                                           |
| `exercises`                                   | `name`, `name_key`, `aliases[]`, `body_parts[]`, `log_type`, `equipment_id`, `progression_step`                                                                                                                             | Übungskatalog; Gerät optional (Matte, Körpergewicht)                                                                                 |
| `workouts`                                    | `member_id`, `sport_type_id`, `status` (geplant · läuft · fertig), `name`, `date`, `started_at`, `duration_s`, Kalender-Bezug, `template_id`, `copied_from_id`, `group_id`, `note`, Lauf-Werte, `feeling`                   | ein Training gehört genau einer Person; `copied_from_id` = übernommen von, `group_id` = gemeinsam durchgegangen; Pace wird berechnet |
| `workout_exercises`                           | `workout_id`, `exercise_id`, `sort`, `category` (G1, „Blau“ …), `planned`, `skipped`                                                                                                                                        | Übung im Training; `planned` = aus dem Plan, sonst „extra“                                                                           |
| `workout_sets`                                | `workout_exercise_id`, `sort`, Soll (`target_reps`, `target_weight_kg`, `target_duration_s`, `target_distance_m`, `target_pace_s`), Ist (`reps`, `weight_kg`, `duration_s`, `distance_m`, `outcome`, `attempts`), `done_at` | Soll und Ist in einer Zeile – der Unterschied ist die Grundlage für Diff und Fortschreibung                                          |
| `workout_capture`                             | `workout_id`, `text`, `applied_upto`                                                                                                                                                                                        | Mitschrift (Text) mit Stand der Übernahme                                                                                            |
| `workout_media`                               | `workout_id`, `path`, `thumb_path`, `sort`, `applied_at`                                                                                                                                                                    | Bilder der Mitschrift, vorhandenes Bildmodell (ADR-0016, Spec 0071)                                                                  |
| `workout_templates`, `workout_template_items` | Name, Sportart; Übung mit Soll-Sätzen                                                                                                                                                                                       | Vorlagen                                                                                                                             |
| `sport_goals`                                 | `member_id` (leer = gemeinsam), Art, Zielwert, Zeitraum, Bezug                                                                                                                                                              | Ziele                                                                                                                                |
| `sport_profiles`                              | `member_id`, `height_cm`, `birth_year`, `sex`, `resting_hr`, `max_hr`, `experience`                                                                                                                                         | Körperdaten                                                                                                                          |
| `body_measurements`                           | `member_id`, `date`, `weight_kg`, optional `body_fat_pct`, `waist_cm`                                                                                                                                                       | Gewichtsverlauf                                                                                                                      |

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

### Pausen-Timer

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
die Mitschrift, „Übernehmen“, prüfen.

![Laufen mit Screenshots](bilder/phone-lauf.png)

### Matte, Bouldern, einfache Sportarten

- **Matte / Körpergewicht:** Sit-ups, Plank, Liegestütze – Übungen ohne Gerät (oder Gerät „Matte“), erfasst als
  Wiederholungen oder Zeit.
- **Bouldern:** je Route Farbe oder Grad (optional Wand-Foto) und Ergebnis **Top · Flash · nicht geschafft**, dazu
  Versuche. Mitschrift: „blau 3 versuche top, schwarz nicht“. Auswertung: Tops je Farbe, schwerste geschaffte Farbe.
- **Einfach** (Tennis, Tischtennis): Dauer, Notiz, fertig.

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

| Weg                       | Wie                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| **Nächstes Mal** (häufig) | am Ende eines Trainings aus der Fortschreibung (unten)                                     |
| **Vorlage**               | „Oberkörper A“ einplanen; Vorlagen entstehen per „Als Vorlage speichern“ an einem Training |
| **Wie letztes Mal**       | letzte Einheit derselben Sportart/Aktivität kopieren, Ist wird Soll                        |
| **Von Hand**              | Übungen per Suchen oder Galerie, Soll-Werte eintragen                                      |
| **Am Kalendereintrag**    | Termin (auch einer Serie) → „Training planen“                                              |

Jeder plant **sein eigenes** Training (Nadja ihres, Enrico seins) – oder übernimmt eins (unten). Die Entscheidung
„Training entsteht beim Start“ gilt weiter für das _automatische_ Anlegen bei Serien – bewusstes Planen legt natürlich vorher an.

### Mehrere Trainings am selben Termin: eigenes, übernehmen, gemeinsam

Enrico und Nadja gehen zusammen zu McFit, trainieren aber oft Unterschiedliches. Drei Fälle, alle am selben
Kalendereintrag:

| Fall                     | Wie                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Jeder sein eigenes**   | Enrico hängt „Oberkörper“ an, Nadja „Beine“. Beide stehen am Eintrag, jeder trainiert für sich.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Für mich übernehmen**  | Nadja sieht Enricos (geplantes oder fertiges) Training und tippt „Für mich übernehmen“: Sie bekommt eine **eigene Kopie** mit denselben Übungen und Sätzen. Gewichte kommen aus **ihrem** Verlauf je Übung („Letztes Mal Nadja: 35 kg“); hat sie die Übung noch nie gemacht, bleibt das Gewicht leer. Danach ändert sie frei – Enricos Training bleibt unberührt.                                                                                                                                                                    |
| **Gemeinsam trainieren** | Aus einem Training (oder beim Übernehmen) „Gemeinsam trainieren“: Beide haben weiter **ihr eigenes** Training mit eigenen Gewichten, sie werden aber zusammen durchgegangen (`group_id`). Der Trainingsmodus zeigt je Übung eine Zeile pro Person; jeder kann auf seinem Handy erfassen (live über den Sync) oder einer erfasst auf einem Handy für beide (Tipp auf die Zeile der Person). Übungen, die nur einer macht, stehen mit „nur Nadja“ dabei. Der Pausen-Timer läuft je Person („Pause Nadja 0:48 – dann ist Enrico dran“). |

- Bei „Fertig“ bekommt jeder **sein eigenes** geplant ↔ gemacht und seine eigene Fortschreibung; beim Einplanen
  fürs nächste Mal kann man „wieder gemeinsam“ anhaken.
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
  planen“ und **allen** Trainings daran („Nadjas Training · Beine · läuft“) mit „Für mich übernehmen“ und „Gemeinsam trainieren“; bei Serien eine kleine Liste, wer wann war.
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
| 2   | **Trainings** – Verlauf · Pläne · Ziele                             | Trainings                                             |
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
- **Trainings:** Verlauf (filterbar nach Person, Sportart, Ort), Pläne (geplante Trainings und Vorlagen), Ziele.
  Desktop: Liste links, Training rechts.
- **Training (Detail):** wie der Trainingsmodus zum Nachlesen und Bearbeiten, mit geplant ↔ gemacht und Kommentaren.
- **Fortschritt** (Desktop-Schwerpunkt): je Übung bestes Gewicht / Volumen / geschätztes 1RM über die Zeit, beide
  Personen übereinander, Ziellinien; Laufen: km je Woche, Pace-Trend; Bouldern: Tops je Farbe; Muskelgruppen der
  Woche; Körper (Gewicht); Jahr.

| Heute (Handy)                    | Pläne und Ziele                             |
| -------------------------------- | ------------------------------------------- |
| ![Heute](bilder/phone-heute.png) | ![Pläne und Ziele](bilder/phone-plaene.png) |

![Desktop – Fortschritt](bilder/desk-fortschritt.png)

### Theme und Grundsätze von Sport

- Eigene Theme-Familie, Vorschlag **„Volt“**: Graphit + Limette, hell und dunkel; im Training standardmäßig dunkel,
  auf dem Desktop hell. Gleiche Bausteine, andere Tokens. Enrico und Nadja haben je eine feste Farbe.
- **DESIGN.md gilt für Zuhause** („Ruhe statt Druck / kein Wettbewerb“ bleibt dort). Sport bekommt einen eigenen
  Abschnitt (entschieden):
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

Kurz: **Die Architektur trägt das schon.** Pakete, Theme-System, Sync und Router sind so gebaut, dass ein zweites
Erlebnis daneben passt. Eine Stelle ist fest auf Zuhause verdrahtet und wird einmal wiederverwendbar gemacht.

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

**Kein eigenes Paket und keine zweite App:** Ein eigenes Expo-Projekt wäre das große Refactoring (Anmeldung, Cache,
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

| #   | Stelle                                           | Heute                                                                        | Änderung                                                                                                                                                                 | Größe                                           |
| --- | ------------------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| 1   | `app/(tabs)/_layout.tsx`                         | Hülle (Banner, Tab-/Seitenleiste, Übergänge) **und** Zuhause-Inhalt in einem | Hülle als `ExperienceTabs` nach `features/shell`, Inhalt als Konfiguration. Zuhause wird ein kurzer Aufruf, Sport ein zweiter. Eigener PR vorab, ohne Verhaltensänderung | **mittel**, mechanisch, durch Tests abgesichert |
| 2   | `Origin`/`SECTION_START` in `core/url-params.ts` | feste Liste der Zuhause-Bereiche                                             | Sport-Bereiche ergänzen, damit „Zurück“ und Tab-Markierung stimmen                                                                                                       | klein                                           |
| 3   | Root-`Themed` in `app/_layout.tsx`               | ein Theme für alles                                                          | Theme nach Erlebnis (Pfad `/sport`), **an der Wurzel**, damit auch Bestätigungen, Toasts und Blätter Sport-Farben haben                                                  | klein                                           |
| 4   | Einstellungen                                    | ein `themeId`                                                                | zusätzlich `sportThemeId`; Link-Knopf „Zu Sport“ / „Zu Zuhause“                                                                                                          | klein                                           |
| 5   | Seitenleiste                                     | `AppSidebar` fest Zuhause                                                    | Sport bekommt eine eigene kleine Seitenleiste aus dem vorhandenen `Sidebar`                                                                                              | klein                                           |
| 6   | Kalender                                         | zeigt alles, Aktionen nur Zuhause                                            | Filter „nur Sport“; im Eintrag ein Steckplatz für „Training starten / öffnen / planen“                                                                                   | klein–mittel                                    |
| 7   | Aktivitäten                                      | Art (`kind_id`)                                                              | Feld „Sportarten“, Abschnitt „Trainings hier“                                                                                                                            | klein                                           |
| 8   | Web-Kopf                                         | eine `index.html`                                                            | Build-Schritt für `dist/sport/index.html`, Manifest, Icons, Startbilder; Regel in `staticwebapp.config.json`                                                             | klein                                           |
| 9   | KI                                               | Agent, Rezept-Import, KI-Fotos                                               | drei schmale Aufrufe: Mitschrift → Sätze (Text + Bilder), Gerät erkennen, Gerätebild erzeugen (wie Rezept-Import/KI-Foto, eigene Anweisung, strukturierte Antwort)       | mittel                                          |

### Offline im Training (entschieden: gleich vollständig)

Regel 4 erlaubt Schreiben ohne Netz nur im Einkaufsmodus und beim Packen. Im Studio (Keller) ist oft kein Netz, darum
wird der Trainingsmodus der dritte Offline-Fall. Das braucht vor der ersten Spec mit Schreibwegen einen **ADR**
(Nachtrag zu ADR-0008, wie ADR-0013). Entwurf:

- **Offline geht:** Training starten (die App vergibt die ID), geplantes Training abarbeiten, Übungen und Sätze
  hinzufügen/ändern/löschen, Mitschrift schreiben, Bilder anhängen (bleiben auf dem Gerät, Upload bei Netz), lokale
  Erkennung übernehmen, Pausen-Timer, Fertig inkl. Fortschreibung und Einplanen.
- **Online bleibt:** KI-Übernahme, Geräte-Erkennung und KI-Gerätebild (warten sichtbar, „sobald wieder Netz da ist“);
  neue Katalog-Einträge offline als „vorläufig“ am Training, beim Senden angelegt oder zugeordnet.
- **Warteschlange:** die vorhandene geordnete Warteschlange (`packages/core/src/store-queue.ts`) bekommt die
  Trainings-Aktionen; ADR-0013 hat vorhergesehen, dass sie dann einen allgemeinen Namen braucht.
- **Konflikte:** ein Training gehört einer Person und wird praktisch auf einem Gerät erfasst: je Zeile gewinnt der
  letzte Stand, Löschen gewinnt gegen Ändern; Sätze haben eigene IDs.
- **Anzeige:** dezentes „wird gesendet“, kein Fehler-Rot; die Daten stehen sofort im lokalen Cache (ADR-0011).

## 16. Kosten (grob)

Supabase: einige Tabellen, kleine Zeilen – unkritisch. Azure Static Web Apps: unverändert (Free). KI: ein kurzer
Aufruf je „Übernehmen“ (die lokale Erkennung spart die meisten); Bild-Aufrufe und Gerätebilder kosten mehr, sind aber
selten. Bilder werden vor dem Hochladen verkleinert, Listen zeigen Vorschaubilder, das große Bild lädt erst beim Öffnen
(Egress, Spec 0071); übernommene Screenshots bleiben nur in kleiner Fassung (entschieden).

## 17. Reihenfolge (je eine Spec)

| Phase | Inhalt                                                                                                                                                                                                                                                  | Ergebnis                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 0     | Hülle wiederverwendbar (Refactor ohne Spec), Route `/sport`, Volt-Theme, Link in den Einstellungen, Sport-Kopf/Icon/Manifest                                                                                                                            | leeres Sport-Erlebnis, installierbar          |
| 1     | ADR „Training ohne Netz“; Sportarten, Aktivität ↔ Sportart, Katalog mit Startwerten, Training anlegen, Trainingsmodus (Sätze per Tipp, offline), Pausen-Timer, Kalender-Verknüpfung (mehrere Trainings je Termin), einfache Sportarten, Personen-Filter | trainieren – auch im Keller – mit Kalender    |
| 2     | Mitschrift mit lokaler Erkennung und KI (Text + Bilder), Diktat, Laufen/Strecke, „Letztes Mal“, Bestwerte                                                                                                                                               | schnelles Erfassen, Apple-Fitness-Screenshots |
| 3     | Gerät per Foto, KI-Gerätebild, Geräte-Galerie; Matte (Wdh./Zeit), Bouldern                                                                                                                                                                              | Geräte finden, alle Übungsarten               |
| 4     | Planen, Abarbeiten mit Soll/Ist, geplant ↔ gemacht, Fortschreibung, Einplanen, Vorlagen, „Wie letztes Mal“, Übernehmen, gemeinsam trainieren                                                                                                            | Training mit Plan und Steigerung              |
| 5     | Heute mit Duell, Fortschritt (Desktop), Ziele, Körperdaten und Gewicht mit Monats-Erinnerung                                                                                                                                                            | Auswertung und Motivation                     |
| 6     | Jahresrückblick mit Sport, Kurzbefehl-Brücke für Apple Health (Prototyp)                                                                                                                                                                                | Rückblick, Watch-Daten fast automatisch       |

## 18. Entscheidungen und offene Fragen

### Entschieden (09.12.)

| Thema                       | Entscheidung                                                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Begriffe                    | Sportart + Trainingseinheit                                                                                                                      |
| Domain                      | `/sport` reicht; `sport.kuschel-nest.de` als Weiterleitung bei wint.global, wenn möglich                                                         |
| Wechsel Zuhause/Sport       | kein präsenter Umschalter, nur Link-Knopf in den Einstellungen                                                                                   |
| Training entsteht           | beim Start; bewusstes Planen legt vorher an                                                                                                      |
| Offline im Training         | gleich vollständig (ADR vor Phase 1)                                                                                                             |
| Sichtbarkeit                | alle im Haushalt sehen alles, auch Körperdaten; Filter „Nur ich“ überall, startet auf „Alle“                                                     |
| Wettbewerb                  | Duell, Bestwerte, Serien; keine Punkte, keine Wochensieger                                                                                       |
| Geräte                      | großer Startkatalog; Foto-Erkennung, anlegen, KI-Gerätebild; **ein Bild je Gerät, kein Studio**                                                  |
| Mehrere Trainings je Termin | ja: jeder sein eigenes, „Für mich übernehmen“ (eigene Kopie, eigene Gewichte), „Gemeinsam trainieren“ (eigene Trainings, zusammen durchgegangen) |
| Screenshots nach Übernahme  | behalten, nur als kleine Fassung                                                                                                                 |
| Ideen                       | Diktat, Pausen-Timer, „Wie letztes Mal“, Jahresrückblick: ja; AI Agent: nein                                                                     |

### Noch offen

| #   | Frage                                                                                                  | Empfehlung                                  |
| --- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| 1   | Name des Eingabefelds: „Mitschrift“? (Alternativen „Logbuch“, „Zettel“)                                | Mitschrift                                  |
| 2   | Startkatalog ([startkatalog.md](startkatalog.md)): streichen, ergänzen?                                | durchsehen                                  |
| 3   | Fortschreibungs-Regeln (2,5 / 5 / 1 kg, halten, −10 % nach zweimal verfehlt) so als Standard?          | ja, je Übung änderbar                       |
| 4   | Ein Training gleich für beide planen (Enrico plant, Nadja bekommt automatisch eine übernommene Kopie)? | ja, als Option „auch für Nadja“ beim Planen |
| 5   | Kurzbefehl-Brücke: erst Zwischenablage (ohne Schlüssel), dann Edge Function mit Import-Schlüssel?      | ja, in dieser Reihenfolge                   |
| 6   | Stil der KI-Gerätebilder: freigestellt auf neutralem Grund, einheitlich hell/dunkel passend zum Theme? | ja                                          |
