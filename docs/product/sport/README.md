# Sport – Konzept (Entwurf)

Stand 09.12.2026, Copilot, mit Enricos ersten Antworten. Ein Entwurf zum gemeinsamen Ausarbeiten, noch keine Spec. Offene Entscheidungen stehen am
Ende unter [Offene Fragen](#15-offene-fragen). Die Bilder sind statische Entwürfe aus [mockups.html](mockups.html)
(im Browser öffnen), keine echten App-Bildschirme.

## 1. Kurzfassung

- **Eine App, zwei Erlebnisse:** „Zuhause“ (das heutige Housekeeping) und „Sport“ unter `/sport/**`. Gleiche
  Anmeldung, gleicher Haushalt, gleiche Datenbank, gleiche Bausteine – aber eigene Navigation, eigenes Theme,
  eigener Aufbau, eigenes App-Icon und als zweite App installierbar. Kein präsenter Umschalter: man wechselt über
  einen stillen Link in den Einstellungen oder über Inhalte (Kalendereintrag → Training).
- **Großer Startkatalog** an Übungen und Trainingsgeräten; ein Gerät lässt sich per Foto erkennen und, falls es
  fehlt, gleich anlegen.
- **Screenshots in die Notiz:** mehrere Bilder (z. B. aus Apple Fitness nach dem Lauf) an die Notiz hängen, die KI
  liest Distanz, Zeit, Puls, Splits usw. und füllt das Training aus.
- **Gemeinsam sind nur Kalender und Aktivitäten.** Der Kalender bleibt die Wahrheit für „wann und mit wem“, die
  Trainingseinheit für „was habe ich gemacht“. Aus beiden Erlebnissen springt man per Link in das andere.
- **Erfassen geht vor allem über die Notiz:** Im Training tippt oder diktiert man „bank 2x8 75“, ein Tipp auf
  „Übernehmen“ macht daraus einen bearbeitbaren Vorschlag mit Übungen und Sätzen.
- **Handy = im Training, Desktop = Auswertung.** Beides im selben Stil.
- **Einbau:** Das meiste geht mit dem, was es schon gibt. Nötig ist ein mittlerer Umbau an genau einer Stelle (die
  Tab-Hülle in `(tabs)/_layout.tsx` wird wiederverwendbar), kein großes Refactoring – siehe
  [Abschnitt 12](#12-einbau-in-die-codebasis).

![Desktop – Heute](bilder/desk-heute.png)

## 2. Eine App, zwei Erlebnisse

| Erlebnis    | Adresse      | Inhalt                                                                                      |
| ----------- | ------------ | ------------------------------------------------------------------------------------------- |
| **Zuhause** | `/…`         | wie heute: Übersicht, Erleben, Kalender, Liste, Haushalt, Agent                             |
| **Sport**   | `/sport/…`   | Heute, Trainings (Verlauf, Pläne, Ziele), Trainingsmodus, Fortschritt, Kalender, Übungen    |
| gemeinsam   | beide Seiten | Kalender (eine Komponente, anderer Filter), Aktivitäten, Haushalt und Mitglieder, Anmeldung |

**Wechseln (bewusst unauffällig, Enrico 09.12.):**

- Kein Umschalter in Seitenleiste, Kopf oder Tab-Leiste.
- In den Einstellungen (Avatar unten in der Seitenleiste, auf dem Handy oben rechts) steht ein Link-Knopf
  „Zu Sport“ bzw. „Zu Zuhause“. Mehr nicht.
- Inhaltlich: Kalendereintrag → „Training starten / öffnen“ springt nach Sport; im Training „McFit · 18:00“ springt
  zum Kalendereintrag in Zuhause. Der Zurück-Weg führt jeweils wieder hin.
- Die App merkt sich das zuletzt genutzte Erlebnis je Gerät; die installierte Sport-App startet immer in Sport.

## 3. Adresse, Icon und „zweite App“

### Kann `sport.kuschel-nest.de` auf `/sport` zeigen?

**Entschieden (09.12.):** `house.kuschel-nest.de/sport` reicht; `sport.kuschel-nest.de` ist „nice to have“ über Weg A.
Die Domain liegt bei **wint.global** – ob dort eine HTTPS-Weiterleitung einer Subdomain geht, prüfen wir im
Kundenbereich, wenn es so weit ist. Geht es nicht, bleibt es bei `/sport`.

Technisch geht es als **Weiterleitung** – das Sportmodul bleibt in der einen Web-App. Zwei Wege:

| Weg                                                     | Wie                                                                                                                                                                                                                       | Ergebnis                                                                                                      |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **A – Weiterleitung beim Domain-Anbieter** (Empfehlung) | `sport.kuschel-nest.de` → `https://house.kuschel-nest.de/sport` (301), falls der Anbieter HTTPS-Weiterleitungen kann                                                                                                      | Kurzadresse landet direkt in Sport; in Azure ändert sich nichts                                               |
| B – zweite eigene Domain an der Static Web App          | `sport.kuschel-nest.de` als zweite Domain eintragen (Free erlaubt genau 2 je App). Weil `house.kuschel-nest.de` schon die _Standard-Domain_ ist, leitet Azure alle anderen Domains darauf um – **aber mit gleichem Pfad** | `sport.kuschel-nest.de/sport` → `house…/sport` funktioniert, `sport.kuschel-nest.de` allein landet in Zuhause |

Eine echte eigene Adresse ohne Weiterleitung (die App läuft _unter_ `sport.kuschel-nest.de`) rate ich ab: andere
Adresse = anderer Browser-Speicher, also eigene Anmeldung, eigener Cache und Sprünge zwischen Sport und Zuhause
verlassen die App. Für die Vorschau gilt dasselbe mit `test.sport…`.

### Eigenes Icon und installierbare zweite App (PWA)

- Der Build legt neben `dist/index.html` eine **`dist/sport/index.html`** mit eigenem Kopf ab: Titel „Sport“,
  `manifest-sport.webmanifest`, `apple-touch-icon`, Favicon, Startbilder und `theme-color` von Sport.
  `staticwebapp.config.json` bekommt `"/sport/*" → "/sport/index.html"`. So sehen iOS und Android beim
  „Zum Home-Bildschirm“ sofort das richtige Icon – ohne JavaScript-Tricks.
- Das Sport-Manifest hat eine eigene `id` (`/sport`), `start_url: /sport` und eigenen Namen/Icons. `scope` bleibt
  `/`, damit Sprünge nach Zuhause _in_ der Sport-App bleiben statt im Browser aufzugehen.
- Ergebnis: zwei Icons auf dem Home-Bildschirm, beide sind dieselbe App, die nur woanders startet.
- **Zu prüfen im Prototyp:** iOS gibt jeder Home-Bildschirm-App nach meinem Kenntnisstand einen eigenen Speicher –
  in der Sport-App meldet man sich dann einmal extra an (ein Tipp, Google) und sie hat ihren eigenen Cache. Auf
  Android/Chrome teilen sich beide den Speicher.
- Native Apps (später): eine zweite App aus demselben Code ist ein Build-Variante (`APP_VARIANT` in
  `app.config`), nicht Teil dieses Konzepts.

## 4. Begriffe

**Entschieden (09.12.):** „Sportart“ für die Kategorie, „Trainingseinheit“ für das konkrete Training (statt
„Sporteinheit“, das klang zu ähnlich). Die Begriffe kommen mit der ersten Spec ins Glossar.

| Begriff                              | Bedeutung                                                | Beispiel                              |
| ------------------------------------ | -------------------------------------------------------- | ------------------------------------- |
| **Sportart**                         | Kategorie; legt fest, _wie_ erfasst wird                 | Krafttraining, Kardio, Laufen, Tennis |
| **Trainingseinheit** (kurz Training) | ein konkretes Training einer Person an einem Tag         | „Oberkörper“, Mi 09.12., Enrico       |
| **Übung**                            | Eintrag im Übungskatalog des Haushalts                   | Bankdrücken · Brust                   |
| **Satz**                             | Wiederholungen × Gewicht (oder Zeit/Strecke)             | 8 × 75 kg                             |
| **Trainingsgerät** (kurz Gerät)      | Maschine oder Hilfsmittel, an dem Übungen gemacht werden | Beinpresse 45°, Kabelzug, Langhantel  |
| **Notiz**                            | Freitext im Training, Quelle für die KI-Übernahme        | „bank 2x8 75“                         |
| **Trainingsplan**                    | Vorlage mit Übungen und Zielwerten, optional Wochentage  | „Oberkörper A“, Mo                    |
| **Ziel**                             | messbares Vorhaben einer Person oder gemeinsam           | 3 × pro Woche; Bankdrücken 90 kg      |

Die **Erfassungsart** einer Sportart:

| Erfassungsart | Sportarten (Vorschlag zum Start)          | Was man einträgt                                                                               |
| ------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **Übungen**   | Krafttraining, Kardio (Geräte)            | Übungen mit Sätzen                                                                             |
| **Strecke**   | Laufen, Radfahren, Schwimmen, Spaziergang | Distanz, Zeit → Pace; optional Puls, Schritte/min, Schrittlänge, Abschnitte (G1/G2/Intervalle) |
| **Einfach**   | Tennis, Tischtennis, Yoga, Sonstiges      | Dauer und Notiz, sonst nichts                                                                  |

## 5. Datenmodell (Entwurf)

Alle Tabellen sind wie gewohnt haushaltsbezogen, mit RLS, Grants, pgTAP-Test, Sync-Triggern (Regel 5, Skill
`db-change`).

| Tabelle                                 | Wichtigste Spalten                                                                                                                                                                                                                                                  | Bemerkung                                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `sport_types`                           | `name`, `name_key`, `icon`, `log_mode` (`exercises` · `distance` · `simple`), `sort`                                                                                                                                                                                | wie `activity_kinds` mit Startwerten je Haushalt                                                                                  |
| `activity_sport_types`                  | `activity_id`, `sport_type_id`                                                                                                                                                                                                                                      | **n : m** – McFit → Krafttraining; John Reed → Krafttraining + Kardio                                                             |
| `workouts`                              | `member_id`, `sport_type_id`, `name`, `date`, `started_at`, `duration_s`, `plan_entry_id` _oder_ `series_id`+`occurrence_date`, `activity_id`, `plan_id`, `note`, `draft_note`, Lauf-Werte (`distance_m`, `avg_hr`, `cadence_spm`, `steps`, `stride_cm`), `feeling` | eine Einheit je Person; Pace wird berechnet, nicht gespeichert                                                                    |
| `equipment`                             | `name`, `name_key`, `aliases[]`, `kind` (Maschine · Kabelzug · Langhantel · Kurzhantel · Bank/Rack · Kardio-Gerät · Kleingerät · Körpergewicht), `body_parts[]`, `photo_path`                                                                                       | Gerätekatalog mit Startwerten; eigenes Foto optional                                                                              |
| `exercises`                             | `name`, `name_key`, `aliases[]`, `body_parts[]` (Brust, Rücken, Beine, Schultern, Arme, Bauch, Ganzkörper), `kind`, `equipment_id`                                                                                                                                  | Katalog mit Startwerten; „Suchen oder anlegen“ wie bei Artikeln; Übung ohne Gerät erlaubt (Liegestütz)                            |
| `activity_equipment` (später)           | `activity_id`, `equipment_id`                                                                                                                                                                                                                                       | welches Studio welche Geräte hat – für bessere Vorschläge und die Foto-Erkennung                                                  |
| `workout_exercises`                     | `workout_id`, `exercise_id`, `sort`, `category` (z. B. G1, Sprint), `note`                                                                                                                                                                                          | Übung in der Einheit, auch ohne Sätze („geplant“)                                                                                 |
| `workout_sets`                          | `workout_exercise_id`, `sort`, `reps`, `weight_kg`, `duration_s`, `distance_m`                                                                                                                                                                                      | ein Satz oder Abschnitt                                                                                                           |
| `workout_media`                         | `workout_id`, `path`, `thumb_path`, `sort`, `applied_at`                                                                                                                                                                                                            | Bilder der Notiz; `applied_at` = schon an die KI gegeben. Über das vorhandene Bildmodell (ADR-0016, Vorschaubilder aus Spec 0071) |
| `training_plans`, `training_plan_items` | Name, Sportart, Wochentage; Übung mit Ziel-Sätzen/-Wdh./-Gewicht                                                                                                                                                                                                    | Phase 4                                                                                                                           |
| `sport_profiles`                        | `member_id`, `height_cm`, `birth_year`, `sex`, `resting_hr`, `max_hr`, `experience`, `share_body_data`                                                                                                                                                              | Körperdaten je Person, siehe [Abschnitt 10](#10-körperdaten-und-gewicht)                                                          |
| `body_measurements`                     | `member_id`, `date`, `weight_kg`, optional `body_fat_pct`, `waist_cm`                                                                                                                                                                                               | Gewichtsverlauf                                                                                                                   |
| `sport_goals`                           | `member_id` (leer = gemeinsam), Art (`frequency` · `amount` · `performance`), Zielwert, Zeitraum, Bezug (Übung/Sportart)                                                                                                                                            | Phase 4                                                                                                                           |

Warum zwei Ebenen Übung → Satz statt einer Tabelle: eine Übung kann ohne Sätze im Training stehen (aus dem Plan
oder „kommt noch“), und Notiz/Kategorie gehören zur Übung, nicht zum Satz.

**Serien:** Termine einer Serie gibt es heute nur virtuell (`activity_series` + Datum). Ein Training verweist dann
auf `series_id` + `occurrence_date` – derselbe Weg wie bei den Besuchsbewertungen.

## 6. Erfassen

### Training anlegen – so knapp wie möglich

Ein Blatt mit drei Dingen:

1. **Sportart** als Chips, zuletzt benutzte zuerst (vorgewählt aus dem Kalendereintrag, falls man von dort kommt).
2. **Name**, vorgeschlagen ohne KI: Name der zuletzt benutzten Einheit dieser Sportart am gleichen Wochentag, sonst
   der Plan, sonst „Krafttraining · Mi“. Überschreibbar, optional.
3. **Kalender:** heutige passende Einträge werden angeboten („McFit 18:00“ vorgewählt). Kein Eintrag? Kein Problem.

„Starten“ öffnet sofort den Trainingsmodus.

### Trainingsmodus (Handy, Kern des Moduls)

![Handy-Ansichten](bilder/handy-uebersicht.png)

Oben von links: Heute · Trainingsmodus · KI-Vorschlag · Laufen · Pläne & Ziele. Unten: Gerät erkannt · Kalendereintrag in Zuhause.

- **Oben:** Name, laufende Zeit, „Fertig“ (Hauptaktion im Kopf, oben rechts). Darunter Chips mit Kalendereintrag
  (Sprung nach Zuhause) und Sportart.
- **Mitte:** Übungen als Karten, Sätze als Kacheln „8 × 75“. `+` wiederholt den letzten Satz mit einem Tipp, Antippen
  einer Kachel ändert sie. Unter jeder Übung grau: **„Letztes Mal: 3 × 8 · 72,5 kg“**. Neuer Bestwert bekommt einen
  Rahmen.
- **Unten:** die **Notiz** – immer da, immer gespeichert (erst lokal, dann am Training), mit Diktat und **Bildern**
  (mehrere; siehe unten).
- „**2 Zeilen übernehmen**“ zählt nur die _neuen_ Zeilen. Übernommene Zeilen werden durchgestrichen und nie zweimal
  gelesen. Die Notiz bleibt als Rohtext erhalten.
- Bildschirm bleibt an (wie im Kochmodus, `use-wake-lock`).
- Verlässt man den Modus, zeigt eine schmale Leiste über der Tab-Leiste „Oberkörper · 34:12 ›“ (wie ein
  Mini-Player), damit man zurückfindet.

### Notiz → Vorschlag (KI)

Die Notiz besteht aus **Text und beliebig vielen Bildern** (Enrico 09.12.). Typischer Fall: mit der Apple Watch
laufen, danach in der Fitness-App Screenshots machen (Übersicht, Puls, Splits) und alle auf einmal an die Notiz
hängen – aus dem Fotos-Album, per Teilen-Menü oder Einfügen/Ziehen auf dem Desktop.

1. Eine **eigene Erkennung im Code** (`packages/core`) liest zuerst die üblichen Muster selbst: „2x8 75“, „3×10 à
   60“, „5 km 28:30“. Das geht ohne Netz und kostet nichts.
2. Was sie nicht versteht, geht an die KI – zusammen mit dem Übungskatalog (inkl. Aliase) und den Übungen, die
   schon im Training stehen. Die KI ordnet zu, schlägt nichts doppelt vor und markiert Unsicheres.
3. **Neue Bilder** gehen beim selben „Übernehmen“ mit an die KI (ein Aufruf für Text und Bilder). Sie liest, was sie
   findet: Distanz, Dauer, Pace, Puls Ø/max, Pulszonen, Schritte/min, Höhenmeter, Kalorien, km-Splits; bei
   Krafttraining auch Screenshots aus anderen Apps oder ein Foto vom Whiteboard. Splits werden Abschnitte des Laufs.
   Widersprechen sich Bild und Text, steht beides im Vorschlag und man wählt. Übernommene Bilder bekommen wie
   Textzeilen ein ✓ und gehen nicht noch einmal an die KI.
4. Der **Vorschlag** ist ein Blatt (gleiches Muster wie die bearbeitbaren Agent-Vorschläge aus Spec 0103):
   - je Übung die neuen Sätze mit `−`/`+` direkt änderbar, einzelne Sätze abwählbar;
   - „rudern“ → „Rudern am Kabel“ wird sichtbar gemacht;
   - unbekannte Übung: „Meintest du _Butterfly-Maschine_?“ oder „_Butterfly_ anlegen · Brust“ (Körperteil
     vorgeschlagen);
   - „Übernehmen“ oben rechts übernimmt alles Angehakte.
5. **Fuzzy:** `name_key` wie bei Artikeln, Aliase je Übung (lernen mit: wählt man bei „bank“ einmal Bankdrücken,
   wird „bank“ ein Alias), später zusätzlich die Suche nach Bedeutung (ADR-0022).

### Trainingsgeräte und Startkatalog

- **Zu Beginn ist viel da:** rund 60 gängige Geräte (Beinpresse, Hackenschmidt, Latzug, Kabelzug, Butterfly,
  Rudermaschine, Laufband, Crosstrainer, Ergometer, Smith-Maschine, Bänke, Racks, Lang- und Kurzhanteln …) und
  rund 150 Übungen mit Körperteilen und Aliasen („bank“, „bench“, „BD“). Eingespielt je Haushalt wie die
  Aktivitäts-Arten, danach frei änder- und löschbar. Ohne Fotos (Egress), nur Symbole je Geräteart.
- **Übung ↔ Gerät:** eine Übung kann ein Gerät haben („Beinpresse“ → Gerät Beinpresse 45°). Mehrere Übungen am
  selben Gerät sind normal (Beinpresse, Wadenheben an der Beinpresse).
- **Gerät per Foto:** im Training „Foto“ → Gerät fotografieren → die KI vergleicht mit dem Katalog und schlägt die
  wahrscheinlichsten Geräte vor; dazu die Übungen an diesem Gerät. Nicht dabei? **„Neues Gerät anlegen“** mit
  vorgeschlagenem Namen, Art und Körperteil, das Foto wird gleich Gerätebild (als kleines Vorschaubild, wie bei
  Rezepten seit Spec 0071).
- Gleiches Muster wie überall: Vorschlag, ein Tipp zum Übernehmen, alles änderbar.

![Gerät erkannt](bilder/phone-geraet.png)

### Laufen und andere Strecken

Distanz und Zeit, daraus live **Pace** und km/h, Vergleich mit dem Schnitt der letzten Läufe. Optional einklappbar:
Puls, Schritte/min, Schritte; **Schrittlänge** wird aus Distanz/Schritten berechnet. Kategorie als Chips (G1, G2,
Intervalle, Wettkampf), Abschnitte optional (km-Splits, Intervalle). Am schnellsten: **Screenshots aus der
Fitness-App in die Notiz** und „Übernehmen“ – die KI füllt alle Felder, man prüft nur noch.

![Laufen mit Screenshots in der Notiz](bilder/phone-lauf.png)

### Einfache Sportarten

Tennis, Tischtennis: Dauer, Notiz, fertig. Keine Übungen.

## 7. Verknüpfung mit Kalender und Aktivitäten

![Verknüpfung](bilder/verknuepfung.png)

- **Aktivität bekommt Sportarten** (n : m). Daran erkennt die App, dass „McFit“ Sport ist, und schlägt beim Start
  die Sportart vor. Mehrere Sportarten → Auswahl beim Start (John Reed: Kraft oder Kardio).
- **Kalendereintrag** (in Zuhause _und_ Sport): Abschnitt „Öffnen“ mit „Aktivität“, „Mein Training starten /
  öffnen“ und den Trainings der anderen Teilnehmer („Nadjas Training · läuft“). Bei Serien eine kleine Liste: wer
  war wann.
- **Wann wird die Trainingseinheit angelegt? Entschieden (09.12.): beim Starten**, nicht beim Planen – sonst
  entstehen bei einer Serie leere Trainings auf Vorrat. Zuhause zeigt am Tag selbst („Heute geplant“, Kalender) den
  Knopf „Training starten“ und springt nach Sport in den Trainingsmodus.
- **Training ohne Termin** (spontan laufen): bei „Fertig“ fragt die App „Im Kalender eintragen?“ mit passender
  Aktivität. So bleibt der Kalender vollständig.
- **Aktivität-Seite** (Zuhause): neuer Abschnitt „Trainings hier“ – Anzahl, letzte Einheiten je Person, Sprung.
- **Kalender in Sport:** dieselbe Kalender-Komponente, Filter „nur Sport“ (umschaltbar auf alles). Einträge mit
  Training tragen ein Hantel-Zeichen.

## 8. UI-Konzept

### Navigation

|     | Handy (Tab-Leiste unten)                                            | Desktop/Tablet (Seitenleiste)                                                            |
| --- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1   | **Heute** – Dashboard                                               | Heute                                                                                    |
| 2   | **Trainings** – Verlauf · Pläne · Ziele                             | Trainings                                                                                |
| 3   | **● Start** (mittig, groß) – Training starten / zurück ins laufende | Fortschritt                                                                              |
| 4   | **Fortschritt** – Auswertung                                        | Kalender                                                                                 |
| 5   | **Kalender**                                                        | –                                                                                        |
|     | Übungen, Geräte, Sportarten, „Zu Zuhause“ unter dem Profil          | Verwalten: Übungen, Geräte, Sportarten, Aktivitäten ↗; „Zu Zuhause“ in den Einstellungen |

Der Start-Knopf in der Mitte ist bewusst anders als in Zuhause: In Sport ist „jetzt trainieren“ die eine Aktion,
um die sich alles dreht.

### Nur ich oder alle (überall)

**Entschieden (09.12.):** Man kann jederzeit **nur sich selbst** sehen – auch auf dem Dashboard. Ein Personen-Filter
„Alle · Nur ich · Nadja“ steht oben auf Heute, Trainings, Fortschritt und dem Sport-Kalender (Desktop als Segment,
Handy als kleiner Chip „Alle ▾“ links oben). Er gilt für alle Sport-Seiten gemeinsam und wird je Person gemerkt. Bei
„Nur ich“ wird aus dem Duell „Meine Woche“, aus den Doppel-Diagrammen eine Linie; Bestwerte und Verlauf zeigen nur
die eigenen.

### Seiten

- **Heute:** als Nächstes (aus dem Kalender) mit „Training starten“; **Duell der Woche** Enrico vs. Nadja
  (Trainings, Minuten, km, Tagesraster); Schnellstart-Chips je Sportart; neue Bestwerte; letzte Trainings beider.
- **Trainings:** Verlauf (Liste, filterbar nach Person/Sportart/Ort), Pläne, Ziele. Desktop: Liste links, Training
  rechts (`ListDetail`).
- **Training (Detail):** wie der Trainingsmodus, nur zum Nachlesen und Bearbeiten; Kommentare wie bei Aktivitäten.
- **Fortschritt** (Desktop-Schwerpunkt): Übung wählen → bestes Gewicht/Volumen/geschätztes 1RM über die Zeit,
  beide Personen übereinander; Laufen: km je Woche, Pace-Trend; Muskelgruppen der Woche; Jahreszahlen.

![Desktop – Fortschritt](bilder/desk-fortschritt.png)

### Theme und Grundsätze von Sport

- Eigene Theme-Familie, Vorschlag **„Volt“**: Graphit + Limette, hell und dunkel. Im Training standardmäßig dunkel
  (Studio-Licht, Akku), auf dem Desktop hell. Das Bild zeigt den Desktop hell und das Handy dunkel. Gleiche Bausteine, nur andere Tokens. Nadja und Enrico haben je eine
  feste Farbe in allen Diagrammen.
- **DESIGN.md gilt für Zuhause.** „Ruhe statt Druck / kein Wettbewerb“ bleibt dort. Sport bekommt einen eigenen
  Abschnitt mit eigenen Grundsätzen (von dir so entschieden, 09.12.):
  1. **Messen ist erwünscht:** Duell, Bestwerte, Serien („4 Wochen in Folge“), Vergleich mit dem letzten Mal –
     ohne Punkte und Wochensieger. Alle Trainings sind im Haushalt sichtbar (entschieden 09.12.); wer nur sich sehen
     will, filtert („Nur ich“).
  2. **Ein Tipp im Training:** alles Häufige mit einer Hand und einem Tipp; Notiz statt Formular.
  3. **Zahlen sind die Bühne:** große, tabellarische Ziffern statt Fotos.
  4. Farben weiterhin nur über Tokens.

## 9. Ziele und Trainingspläne

![Pläne und Ziele](bilder/phone-plaene.png)

### Ziele

| Art        | Beispiel                                       | Anzeige                                                  |
| ---------- | ---------------------------------------------- | -------------------------------------------------------- |
| Häufigkeit | 3 × pro Woche                                  | Balken auf Heute, Serie zählt Wochen mit erreichtem Ziel |
| Menge      | 100 km im Monat, 20 Stunden im Quartal         | Balken, Hochrechnung                                     |
| Leistung   | Bankdrücken 90 kg bis 31.03., 5 km unter 25:00 | Ziellinie im Fortschritts-Diagramm, „reicht das Tempo?“  |
| Gemeinsam  | zusammen 400 km in 2027                        | ein Balken, zwei Farben                                  |

Ziele sind persönlich oder gemeinsam; beide sehen alle Ziele im Haushalt.

### Trainingspläne

- **Klein anfangen:** „Als Plan speichern“ an einem fertigen Training (Übungen + gemachte Sätze werden Zielwerte).
  Starten aus dem Plan füllt den Trainingsmodus vor; die Sätze stehen als graue Vorgabe da und werden mit einem
  Tipp bestätigt oder überschrieben.
- **Wochentage:** ein Plan kann Wochentagen zugeordnet sein („Oberkörper A · Mo“). Ist am Montag McFit im Kalender,
  schlägt der Start den Plan vor. Pläne schreiben nichts selbst in den Kalender – das bleibt die Aktivitäts-Serie.
- **Steigerung (einfach):** wurden alle Wiederholungen geschafft, schlägt der nächste Start +2,5 kg vor. Keine
  Automatik ohne Bestätigung.
- **Mehrwöchige Pläne** (z. B. „10 km in 8 Wochen“) und „KI, bau mir einen Plan“ erst später – der Vorschlag würde
  wieder als bearbeitbares Blatt kommen.

## 10. Körperdaten und Gewicht

Enricos Wunsch (09.12.): Personendaten hinterlegen, die für Trainingspläne sinnvoll sind, und das Gewicht verfolgen,
mit einer monatlichen Erinnerung.

- **Profil je Person** (in den Sport-Einstellungen): Größe, Geburtsjahr, Geschlecht; optional Ruhepuls, Maximalpuls
  (sonst aus dem Alter geschätzt) und Trainingserfahrung (Einsteiger · Fortgeschritten · Erfahren). Alles optional.
- **Gewicht** (optional Körperfett, Bauchumfang) als Verlauf mit Datum. Eintragen per Zahl oder Notiz („82,4“);
  Diagramm unter Fortschritt → „Körper“.
- **Erinnerung einmal im Monat:** eine Mitteilung hinter der Glocke (ADR-0017) „Gewicht nachtragen?“ mit dem
  Eingabefeld direkt im Blatt; danach Ruhe bis zum nächsten Monat. Abschaltbar.
- **Wofür die Daten genutzt werden:**
  - **Faires Duell:** Kraft relativ zum Körpergewicht (Bankdrücken 1,0 × KG), damit Enrico und Nadja sich sinnvoll
    vergleichen können.
  - **Pulszonen** für G1/G2 aus Maximal- und Ruhepuls.
  - **Kalorien** grob je Training (Dauer, Sportart, Gewicht) – als Schätzung gekennzeichnet.
  - **Pläne und Ziele:** Startgewichte und Steigerung passend zu Erfahrung und Körpergewicht; die KI bekommt das
    Profil, wenn sie einen Plan vorschlägt.
- **Datenschutz:** Gewicht und Körperdaten sind Gesundheitsdaten. Vorschlag: **standardmäßig nur für einen selbst
  sichtbar**, mit Schalter „Mit dem Haushalt teilen“. Das ist eine neue Art von Zeile (nur die eigene Person darf
  lesen, nicht der ganze Haushalt) – eigene RLS-Regel und pgTAP-Test, kritischer Pfad.

## 11. Weitere Ideen

- **Diktat im Studio:** „Bankdrücken drei mal acht mit fünfundsiebzig“ – das Diktat-Feld gibt es schon.
- **Pausen-Timer** nach einem Satz, mit Vibration (abschaltbar).
- **„Wie letztes Mal“** als Start-Option ohne Plan.
- **Gemeinsam trainieren live:** Nadja und Enrico am selben Termin sehen das Training des anderen mitlaufen (Sync
  gibt es).
- **AI Agent** kennt Sport: „Wie hat sich mein Bankdrücken seit Oktober entwickelt?“, „Trag mir ein: gestern 5 km
  in 27 Minuten“.
- **Jahresrückblick** (Spec 0081) um Sport ergänzen.
- Später: Körpergewicht, Apple Health / Health Connect (nur nativ), Strava-Import.

## 12. Einbau in die Codebasis

Kurz: **Die Architektur trägt das schon.** Pakete, Theme-System, Sync und Router sind so gebaut, dass ein zweites
Erlebnis daneben passt. Es gibt genau eine Stelle, die heute fest auf Zuhause verdrahtet ist und einmal
wiederverwendbar gemacht werden muss.

### Ordnerstruktur

```text
apps/app/src/app/
  (tabs)/                 ← Zuhause, bleibt wie es ist (URLs ändern sich nicht)
  sport/                  ← NEU: Expo-Router-Segment → /sport/**
    _layout.tsx           ← Sport-Tabs (nutzt dieselbe Hülle wie Zuhause, andere Einträge)
    index.tsx             ← Heute
    trainings/…           ← Verlauf, Pläne, Ziele, Training-Detail
    training/[id].tsx     ← Trainingsmodus (Vollbild wie Kochmodus)
    fortschritt.tsx
    kalender.tsx          ← rendert die vorhandene Kalender-Seite mit Filter „Sport“
apps/app/src/features/sport/   ← NEU: alle Sport-Bildschirme und -Teile
packages/core/src/sport/       ← NEU: reine Logik (Notiz-Erkennung, Pace, Bestwerte, 1RM, Namensvorschlag, Fuzzy-Treffer)
packages/api/src/commands-sport*.ts, hooks  ← NEU: Schreibwege und Lese-Hooks
packages/ui/src/themes/volt.ts ← NEU: Sport-Theme(s)
supabase/migrations/…          ← NEU: Tabellen aus Abschnitt 5
```

**Kein eigenes Paket und keine zweite App** für Sport: Ein eigenes Expo-Projekt wäre das große Refactoring
(gemeinsame Anmeldung, Cache, Kalender müssten über Paketgrenzen) und brächte nichts. Die Trennung entsteht über
`features/sport` + Route `sport/` + eine Lint-Regel: `features/sport/**` darf aus Zuhause nur die freigegebenen
Teile importieren (`calendar`, `activities`, `shell`, `comments`), sonst nichts. Umgekehrt importiert Zuhause aus
Sport nur einen kleinen Einstieg (Knopf „Training starten“, Abschnitt „Trainings hier“).

### Was einfach wiederverwendet wird (ohne Änderung)

| Baustein                                                                          | Wo im Sportmodul                                   |
| --------------------------------------------------------------------------------- | -------------------------------------------------- |
| `Sheet` (runterziehbares Blatt), `ConfirmHost`, `Toast`                           | Training anlegen, KI-Vorschlag, Auswahl            |
| `Screen`/`ScreenHeader`, `TabBar`, `Sidebar`, `ListDetail`                        | alle Seiten, Navigation                            |
| `SearchOrCreate`, `SuggestionPanel`                                               | Übung suchen oder anlegen, ohne Dubletten          |
| `Chip`, `ChoiceChips`, `SwipeRow`, `ReorderList`, `TimeField`                     | Sportart, Sätze löschen, Übungen sortieren, Zeiten |
| `DictationField`, Foto-Import mit KI, Mehrfach-Fotos (Spec 0071)                  | Notiz mit Text und Bildern                         |
| `use-wake-lock`, Vollbild-Muster des Kochmodus                                    | Trainingsmodus                                     |
| Agent-Vorschläge bearbeiten (Spec 0103)                                           | Vorschlag aus der Notiz                            |
| Kommentare, Mitglieder, Haushalt, Anmeldung, Sync, Offline-Banner, Update-Hinweis | unverändert                                        |

### Was angepasst werden muss (klein bis mittel)

| #   | Stelle                                           | Heute                                                                                                     | Änderung                                                                                                                                                                                                                                  | Größe                                                      |
| --- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1   | `app/(tabs)/_layout.tsx`                         | Hülle (Banner, Tab-Leiste/Seitenleiste, Übergänge, Vollbild-Seiten) **und** Zuhause-Inhalt in einer Datei | Hülle als `ExperienceTabs` nach `features/shell` ziehen, Inhalt (Einträge, Bereiche, Vollbild-Seiten, Seitenleiste) als Konfiguration übergeben. Zuhause wird ein kurzer Aufruf, Sport ein zweiter                                        | **mittel**, mechanisch, durch bestehende Tests abgesichert |
| 2   | `Origin`/`SECTION_START` in `core/url-params.ts` | feste Liste der Zuhause-Bereiche                                                                          | Sport-Bereiche ergänzen (`sport-heute`, `sport-trainings` …), damit „Zurück“ und Tab-Markierung stimmen                                                                                                                                   | klein                                                      |
| 3   | Root-`Themed` in `app/_layout.tsx`               | ein Theme für alles                                                                                       | Theme nach Erlebnis wählen (Pfad beginnt mit `/sport`). Bewusst **an der Wurzel**, nicht verschachtelt: Bestätigungen, Toasts und Blätter hängen an der Wurzel und sollen in Sport auch Sport-Farben haben; Statusleisten-Farbe zieht mit | klein                                                      |
| 4   | Einstellungen                                    | ein `themeId`                                                                                             | zusätzlich `sportThemeId` (Standard „Volt“)                                                                                                                                                                                               | klein                                                      |
| 5   | `AppSidebar`, Einstellungen                      | fest Zuhause („Verwalten“-Gruppen)                                                                        | Sport bekommt eine eigene, kleine Seitenleiste aus dem vorhandenen `Sidebar`; in beiden Einstellungen ein Link-Knopf „Zu Sport“ / „Zu Zuhause“                                                                                            | klein                                                      |
| 6   | Kalender                                         | zeigt alles, Aktionen nur Zuhause                                                                         | Filter-Eingang „nur Sport“; im Eintrag ein Steckplatz für „Training starten/öffnen“                                                                                                                                                       | klein–mittel                                               |
| 7   | Aktivitäten                                      | Art (`kind_id`)                                                                                           | Feld „Sportarten“ im Formular, Abschnitt „Trainings hier“ auf der Seite                                                                                                                                                                   | klein                                                      |
| 8   | Web-Kopf                                         | eine `index.html`                                                                                         | Build-Schritt erzeugt `dist/sport/index.html` + Sport-Manifest/Icons/Startbilder; Regel in `staticwebapp.config.json`                                                                                                                     | klein                                                      |
| 9   | `Tone` in `ui/themes/types.ts`                   | 5 Bereichsfarben                                                                                          | nur falls Sport auch im Theme „Frisch“ eine Bereichsfarbe braucht – sonst nicht nötig                                                                                                                                                     | optional                                                   |
| 10  | KI                                               | Agent + Rezept-Import                                                                                     | neuer, schmaler KI-Aufruf „Notiz → Sätze“ (gleiches Muster wie der Rezept-Import, eigene Anweisung, strukturierte Antwort)                                                                                                                | mittel                                                     |

Punkt 1 ist der einzige echte Umbau. Er lohnt sich unabhängig von Sport und kann als eigener, verhaltensneutraler
PR vorab laufen („refactor: Tab-Hülle wiederverwendbar“) – mit grünen Tests, ohne Spec.

### Offline im Training (entschieden 09.12.: gleich vollständig)

Regel 4 sagt: Schreiben nur online, Ausnahmen Einkaufsmodus und Packen. Im Studio (Keller!) ist oft kein Netz.
Enrico will den **Trainingsmodus von Anfang an offline**. Das ist der dritte Offline-Fall und braucht einen eigenen
ADR (Nachtrag zu ADR-0008, wie ADR-0013 beim Packen) – vor der ersten Sport-Spec mit Schreibwegen.

Entwurf für den ADR:

- **Offline geht:** Training starten (die App vergibt die ID selbst), Übungen und Sätze hinzufügen, ändern, löschen,
  Notiz schreiben, lokale Erkennung übernehmen („2x8 75“), Training beenden.
- **Bilder offline:** Bilder lassen sich offline an die Notiz hängen; sie bleiben auf dem Gerät und werden
  hochgeladen, sobald Netz da ist (gleiche Warteschlange, erst das Bild, dann der Verweis).
- **Online bleibt:** KI-Übernahme und Foto-Erkennung (die Notiz wartet, „Übernehmen“ zeigt „sobald wieder Netz da
  ist“); neue Geräte/Übungen im Katalog (offline als „vorläufig“ am Training, beim Senden angelegt oder zugeordnet);
  alles außerhalb des Trainingsmodus.
- **Warteschlange:** die vorhandene, geordnete Warteschlange (`packages/core/src/store-queue.ts`) bekommt die
  Trainings-Aktionen. ADR-0013 hat das vorhergesehen: Sie braucht dann einen allgemeinen Namen.
- **Konflikte:** Eine Trainingseinheit gehört genau einer Person und wird praktisch auf einem Gerät erfasst – also
  einfach: je Zeile gewinnt der letzte Stand, Löschen gewinnt gegen Ändern. Sätze haben eigene IDs, damit zwei
  Geräte sich nicht überschreiben.
- **Anzeige:** dezentes „wird gesendet“ am Training, kein Fehler-Rot; die Daten sind sofort im lokalen Cache sichtbar
  (lokale Überlagerung wie ADR-0011).

## 13. Was es kostet (grob)

Supabase: ein paar neue Tabellen, kleine Zeilen – unkritisch. Azure Static Web Apps: unverändert (Free). KI: ein
kurzer Aufruf je „Übernehmen“, die lokale Erkennung spart die meisten; Aufrufe mit Bildern kosten mehr, sind aber
selten (etwa einmal je Lauf). Bilder: Screenshots und Gerätefotos werden vor dem Hochladen verkleinert, Listen
zeigen nur Vorschaubilder, das große Bild lädt erst beim Öffnen – wichtig wegen des Egress-Themas (Spec 0071).

## 14. Vorschlag für die Reihenfolge (je eine Spec)

| Phase | Inhalt                                                                                                                                                                                                                      | Ergebnis                                                        |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 0     | Tab-Hülle wiederverwendbar (Refactor ohne Spec), Route `/sport`, Volt-Theme, Link „Zu Sport/Zuhause“ in den Einstellungen, Sport-Kopf/Icon/Manifest                                                                         | leeres Sport-Erlebnis, installierbar                            |
| 1     | ADR „Training ohne Netz“; Sportarten, Aktivität ↔ Sportart, Übungs- und Gerätekatalog mit Startwerten, Training anlegen, Trainingsmodus ohne KI (Sätze per Tipp, offline), Verknüpfung mit Kalendereintrag, Personen-Filter | man kann trainieren – auch im Keller – und es steht im Kalender |
| 2     | Notiz + lokale Erkennung + KI-Vorschlag, Diktat, „Letztes Mal“, Bestwerte, Gerät per Foto                                                                                                                                   | schnelles Erfassen                                              |
| 3     | Laufen/Strecke, einfache Sportarten, Bilder in der Notiz (Screenshots aus Fitness-Apps)                                                                                                                                     | alle Sportarten                                                 |
| 4     | Heute mit Duell, Fortschritt (Desktop), Ziele, Pläne, Körperdaten und Gewicht mit Monats-Erinnerung                                                                                                                         | Auswertung und Motivation                                       |
| 5     | Agent kennt Sport, Jahresrückblick, ggf. Offline-Sätze (ADR)                                                                                                                                                                | Feinschliff                                                     |

## 15. Offene Fragen

### Entschieden am 09.12.

| Frage                       | Entscheidung                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Begriffe                    | Sportart + Trainingseinheit                                                                                  |
| Domain                      | `/sport` reicht; `sport.kuschel-nest.de` per Weiterleitung bei wint.global, wenn es geht                     |
| Wann entsteht das Training? | beim Start                                                                                                   |
| Offline im Training         | gleich vollständig (ADR vor Phase 1)                                                                         |
| Sichtbarkeit / Wettbewerb   | alles im Haushalt sichtbar; Duell, Bestwerte, Serien, keine Punkte; Filter „Nur ich“ überall, auch auf Heute |
| Umschalter Zuhause/Sport    | kein präsenter Umschalter, nur Link-Knopf in den Einstellungen                                               |
| Startkatalog                | Copilot stellt ~60 Geräte und ~150 Übungen zusammen, Enrico streicht und ergänzt                             |

### Noch offen

| #   | Frage                                                                                                                                    | Empfehlung                                               |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1   | Körperdaten und Gewicht: standardmäßig nur für einen selbst sichtbar (mit „Teilen“-Schalter) oder wie Trainings für den ganzen Haushalt? | nur selbst, teilbar                                      |
| 2   | Startliste der Sportarten und Körperteile – passt die Auswahl in Abschnitt 4/5?                                                          | anpassen, was fehlt                                      |
| 3   | Gerätefoto: ein Bild je Gerät im Haushalt oder je Studio (McFit- und John-Reed-Beinpresse sehen anders aus)?                             | erst je Gerät; je Studio später mit `activity_equipment` |
| 4   | Personen-Filter: Start auf „Alle“ und dann merken – oder immer mit „Nur ich“ starten?                                                    | „Alle“, dann merken                                      |
| 5   | Bilder der Notiz nach der Übernahme behalten (als Beleg am Training) oder nach 30 Tagen löschen (spart Speicher)?                        | behalten, als kleine Fassung                             |
