---
status: umgesetzt
datum: 2026-12-11
---

# 0130 — Sport: Katalog mit Sportarten, Übungen, Geräten und Personenfarbe

**Quelle:** Sport-Phase 1 „Katalog“ (`tmp/sport-plan/PLAN.md`, Abschnitt 3 und 2 C Punkte 21, 24, 25,
29; Konzept `docs/product/sport/README.md` Abschnitte 4, 5, 7, 15, 17, 18; Liste
[startkatalog.md](../../product/sport/startkatalog.md)). Enrico, 11.12.2026: Phasen 0–8 freigegeben,
**ganzer Startkatalog** (er streicht später unter Verwalten), Personenfarbe als eigenes Feld. Gesammelt
auf `feat/sport` (Skill `sammelzweig`), geht mit den anderen Sport-Specs nach `develop`.
**Kritischer Pfad:** ja: Migration, RLS, Sync, Löschen.

## Ziel

Sport kennt jetzt, was im Haushalt trainiert wird: die Sportarten, einen Katalog von Übungen und
Geräten zum Nachschlagen und Pflegen, und an „McFit“ steht, dass dort Krafttraining ist. Jede Person
hat in Sport eine eigene Farbe, an der man ihre Trainings auf einen Blick erkennt. Gelöst, wenn Enrico
unter „Übungen“ „bank“ sucht und „Bankdrücken“ findet, eine eigene Übung „Landmine Press“ anlegt, ein
Gerät löscht, ohne dass ein Training leidet, „McFit“ die Sportart „Krafttraining“ gibt und seine
Trainings mit Limette, Nadjas mit Blau markiert sind.

## Nicht-Ziele

- Übungen ins Training eintragen, Sätze erfassen, Trainingsmodus, „Letztes Mal“ (Phase 3); die
  Übungen hier sind nur der Katalog.
- Eigene Sportarten anlegen, Sportarten umbenennen, löschen oder sortieren; eine Seite „Sportarten“.
- Gerätebilder, Foto-Erkennung, Geräte-Galerie mit Kacheln (Phase 8), Fortschreibungs-Schritt je Übung
  (Phase 6).
- Katalog-Einträge ohne Netz anlegen, ändern oder löschen (das bleibt online, Regel 4).
- Später ergänzte Startwerte automatisch in Haushalte bringen, die den Katalog schon geändert haben.
- Kalender oder Trainings an der Aktivität („Trainings hier“, Phase 5); die Regel „ist Sport“ hat in
  dieser Phase noch keinen Bildschirm, der filtert.

## Anforderungen

### Sportarten

**REQ-001 — Sportarten als Tabelle.** Jeder Haushalt hat seine Sportarten als Tabelle, eingespielt
mit den 18 Startwerten und genau den stabilen Schlüsseln der bisherigen festen Liste (Spec 0111,
Entscheidung 6), für bestehende und neue Haushalte. Trainings speichern weiter den Schlüssel; die
App zeigt Name und Symbol aus der Tabelle. Ein Schlüssel, den der Haushalt nicht hat (neuere
App-Version), zeigt weiter „Sonstiges“. Offline: offline lesend (Sportarten ändert in dieser Spec
niemand).

- AC-001: Angenommen ein bestehender Haushalt mit dem Training „Oberkörper“ (`strength`) · Wenn die
  Migration läuft · Dann hat der Haushalt 18 Sportarten Und „Oberkörper“ zeigt weiter „Krafttraining“
  mit Hantel
- AC-002: Angenommen ein neu angelegter Haushalt · Wenn er entsteht · Dann hat er die 18 Sportarten,
  die Übungen und die Geräte des Startkatalogs (pgTAP)
- AC-003: Angenommen ein Mitglied · Wenn es eine Sportart anlegt, ändert oder löscht (direkt über die
  API) · Dann ist das verweigert Und es bleiben 18 (pgTAP)
- AC-004: Angenommen ein Training mit dem Schlüssel `padel` · Wenn ich es ansehe · Dann steht es mit
  Name und Symbol von „Sonstiges“ da (wie Spec 0111, AC-011)

### Startkatalog

**REQ-002 — Übungen und Geräte zum Start.** Jeder Haushalt bekommt den ganzen Startkatalog aus
`startkatalog.md`: 72 Geräte (Name, Art, Körperteile) und 133 Übungen (Name, Erfassungsart,
Körperteile, Gerät wo genannt oder eindeutig, Aliase aus der Beispieltabelle). Bestehende Haushalte
bekommen ihn mit der Migration, neue beim Anlegen. Offline: entfällt (macht der Server).

- AC-005: Angenommen ein bestehender Haushalt · Wenn die Migration läuft · Dann hat er 133 Übungen und
  72 Geräte Und „Bankdrücken“ hat die Erfassungsart „Gewicht × Wdh.“, das Gerät „Langhantel“, den
  Körperteil „Brust“ und die Aliase „bank, bd, bench, bench press“ (pgTAP)
- AC-006: Angenommen ein Haushalt hat „Bankdrücken“ schon · Wenn der Katalog noch einmal eingespielt
  wird · Dann gibt es „Bankdrücken“ weiter nur einmal (pgTAP)
- AC-007: Angenommen die Liste der Migration · Wenn der Test sie mit dem Startkatalog im Code
  vergleicht · Dann stimmen Namen, Schlüssel (`normalizeText`), Arten, Erfassungsarten, Körperteile und
  Geräte überein (Unit)

### Verwalten

**REQ-003 — Seite „Übungen“.** In Sport unter „Verwalten“ → „Übungen“ (`/sport/uebungen`): alle
Übungen nach Körperteil gruppiert, alphabetisch; Suche nach Name und Aliasen; Suchen-oder-Anlegen ohne
Dubletten („+ „Landmine Press“ anlegen“, bei ähnlicher Schreibung „Meinst du …?“); ein Tipp öffnet
„Übung bearbeiten“ mit Name, Erfassungsart, Körperteile, Gerät, Aliase und „Übung löschen“ (mit
Rückfrage). Offline: offline lesend; Anlegen, Speichern und Löschen sind aus, mit „Offline – zum
Bearbeiten brauchst du Netz“.

- AC-008: Angenommen der Startkatalog · Wenn ich „Übungen“ öffne · Dann steht „Bankdrücken“ unter
  „Brust“ mit „Gewicht × Wdh. · Langhantel“
- AC-009: Angenommen die Übungen · Wenn ich „bank“ suche · Dann steht „Bankdrücken“ oben Und „auch:
  bank“
- AC-010: Angenommen die Suche „Landmine Press“ ohne Treffer · Wenn ich „+ „Landmine Press“ anlegen“
  tippe, „Gewicht × Wdh.“ und „Schultern“ wähle und speichere · Dann steht „Landmine Press“ unter
  „Schultern“ Und Nadja sieht sie nach dem Abgleich
- AC-011: Angenommen „Bankdrücken“ gibt es · Wenn ich „bankdrücken“ suche · Dann gibt es kein „+ …
  anlegen“ Und eine neue Übung „Bankdrücken “ wird mit „Gibt es schon: Bankdrücken“ abgelehnt
  (Unit) Und der Server lehnt einen zweiten gleichen Schlüssel ab (pgTAP)
- AC-012: Angenommen „Butterfly“ · Wenn ich sie in „Butterfly Maschine“ umbenenne, Gerät „Butterfly /
  Reverse Butterfly“ wähle und speichere · Dann steht sie so in der Liste
- AC-013: Angenommen „Superman“ · Wenn ich „Übung löschen“ bestätige · Dann ist sie weg Und der
  Hinweis „„Superman“ gelöscht“ erscheint
- AC-014: Angenommen offline · Wenn ich „Übungen“ öffne und suche · Dann sehe ich alle Übungen Und
  „Neue Übung“, „Speichern“ und „Übung löschen“ sind aus mit dem Offline-Hinweis
- AC-015: Angenommen der Name ist leer oder länger als 60 Zeichen, oder keine Erfassungsart gewählt ·
  Wenn ich speichern will · Dann ist „Speichern“ aus bzw. der Server lehnt ab (Unit, pgTAP)

**REQ-004 — Seite „Geräte“.** Unter „Verwalten“ → „Geräte“ (`/sport/geraete`): alle Geräte nach Art
gruppiert, Suche nach Name und Aliasen, Suchen-oder-Anlegen ohne Dubletten, „Gerät bearbeiten“ mit
Name, Art, Körperteile, Aliase, den Übungen daran und „Gerät löschen“. Löschen fragt nach, wenn
Übungen daran hängen; sie bleiben und haben danach kein Gerät. Offline: offline lesend wie REQ-003.

- AC-016: Angenommen der Startkatalog · Wenn ich „Geräte“ öffne · Dann steht „Beinpresse 45°“ unter
  „Maschine Beine“
- AC-017: Angenommen „Langhantel“ mit 9 Übungen · Wenn ich „Gerät löschen“ tippe · Dann fragt die App
  „9 Übungen behalten ihren Namen und haben danach kein Gerät.“ Und nach „Löschen“ zeigt
  „Bankdrücken“ kein Gerät mehr, auch auf Nadjas Gerät nach dem Abgleich
- AC-018: Angenommen „Matte“ gibt es · Wenn ich „matte“ als neues Gerät anlegen will · Dann wird es
  mit „Gibt es schon: Matte“ abgelehnt

**REQ-005 — Löschen zerstört kein Training.** Eine Übung im Training trägt ihren Namen als Kopie und
optional den Bezug auf die Katalog-Übung (`exerciseId`). Wird die Katalog-Übung oder ihr Gerät
gelöscht, bleibt das Training unverändert und zeigt den kopierten Namen. Offline: offline vollständig
(Trainings, Spec 0111).

- AC-019: Angenommen ein Training mit der Übung „Bankdrücken“ (Bezug auf die Katalog-Übung) · Wenn
  „Bankdrücken“ im Katalog gelöscht wird · Dann bleibt das Training mit derselben Übung und demselben
  `updated_at` (pgTAP) Und das Schema liest es weiter (Unit)
- AC-020: Angenommen ein Training mit einer Übung ohne Bezug · Wenn es gespeichert wird · Dann nimmt
  das Schema es an (Unit; Trainings aus Spec 0111 bleiben gültig)

### Aktivität und Sportart

**REQ-006 — Sportarten an der Aktivität.** Im Fenster einer Aktivität (Zuhause) gibt es das Feld
„Sportarten“ mit Mehrfachauswahl aus den Sportarten des Haushalts; die Aktivität zeigt sie an. Eine
Aktivität **zählt als Sport, wenn sie mindestens eine Sportart hat** (Konzept, Frage 7). Löschen der
Aktivität mit „Rückgängig“ bringt die Sportarten mit zurück. Offline: offline lesend (Aktivitäten
ändern braucht Netz).

- AC-021: Angenommen die Aktivität „McFit“ · Wenn ich „Krafttraining“ wähle und speichere · Dann zeigt
  „McFit“ „Krafttraining“ Und Nadja sieht es nach dem Abgleich
- AC-022: Angenommen „John Reed“ · Wenn ich „Krafttraining“ und „Kardio (Geräte)“ wähle · Dann hat sie
  beide
- AC-023: Angenommen „McFit“ mit „Krafttraining“ · Wenn ich sie lösche und „Rückgängig“ tippe · Dann
  hat sie wieder „Krafttraining“ (pgTAP)
- AC-024: Angenommen eine Aktivität · Wenn jemand einen unbekannten Schlüssel, einen doppelten oder
  mehr als 18 speichert · Dann lehnt der Server ab (pgTAP)

### Personenfarbe

**REQ-007 — Personenfarbe in Sport.** Jedes Mitglied hat in Sport eine Farbe. Ohne eigene Wahl gilt
die Reihenfolge im Haushalt: die erste Person Limette, die zweite Blau, dann Orange, Pink, Violett,
Türkis; eine von jemandem gewählte Farbe wird dabei übersprungen. In den Sport-Einstellungen wählt
jede Person **ihre eigene** Farbe („Standard“ nimmt die Wahl zurück). Die Farbe steht als Punkt vor
der Person in den Trainingszeilen und an den Personen-Chips im Fenster „Training eintragen“. Offline:
offline lesend (wählen braucht Netz).

- AC-025: Angenommen Enrico und Nadja ohne eigene Farbe, Enrico zuerst beigetreten · Wenn ich Trainings
  ansehe · Dann hat Enrico einen Limette-Punkt Und Nadja einen blauen
- AC-026: Angenommen Nadja wählt „Limette“ · Wenn Enrico keine eigene Farbe hat · Dann bekommt Enrico
  die nächste freie, Blau (Unit)
- AC-027: Angenommen Enrico ist in den Sport-Einstellungen · Wenn er „Orange“ wählt · Dann zeigen seine
  Trainings einen orangen Punkt Und Nadja sieht das nach dem Abgleich
- AC-028: Angenommen Enrico · Wenn er Nadjas Farbe ändern will (direkt über die API) · Dann ändert sich
  nur seine eigene Zeile, nie ihre (pgTAP); eine unbekannte Farbe lehnt der Server ab
- AC-029: Angenommen offline · Wenn ich die Sport-Einstellungen öffne · Dann ist die Farbwahl aus mit
  dem Offline-Hinweis

### Sicherheit und Navigation

**REQ-008 — Nur der eigene Haushalt, gültige Daten.** Sportarten, Übungen und Geräte sieht und ändert
nur, wer Mitglied des Haushalts ist; Abgemeldete nichts. Eine Übung kann kein Gerät eines anderen
Haushalts bekommen und keine Zeile kann in einen anderen Haushalt wandern. Offline: entfällt (Regel
des Servers).

- AC-030: Angenommen ein Mitglied eines anderen Haushalts · Wenn es Sportarten, Übungen oder Geräte
  liest, anlegt, ändert oder löscht · Dann sieht es nichts Und nichts ändert sich (pgTAP)
- AC-031: Angenommen abgemeldet (`anon`) · Wenn `sport_types`, `exercises`, `equipment` oder
  `set_sport_color` aufgerufen werden · Dann ist das verweigert (pgTAP)
- AC-032: Angenommen eine Übung · Wenn sie das Gerät eines anderen Haushalts bekommen oder in einen
  anderen Haushalt verschoben werden soll · Dann lehnt der Server ab (pgTAP)
- AC-033: Angenommen Übung, Gerät, Sportart · Wenn sie angelegt, geändert und gelöscht werden · Dann
  setzt der Server `updated_at` und legt Grabsteine an, die nur der Haushalt sieht (pgTAP)

> Ersetzt durch 0152 (REQ-001, REQ-003): „Übungen“ mit den Reitern „Übungen · Geräte“ in der Seitenleiste, auf dem Handy aus „Fortschritt“ und „Übung hinzufügen“; nichts mehr in den Einstellungen.

**REQ-009 — Wege zu „Übungen“ und „Geräte“.** Desktop und Tablet: Seitenleiste, Gruppe „Verwalten“ mit
„Übungen“ und „Geräte“. Handy: in den Sport-Einstellungen (über den Avatar) der Abschnitt
„Verwalten“ mit beiden. Offline: offline vollständig (Navigation).

- AC-034: Angenommen Desktop in Sport · Wenn ich in der Seitenleiste „Übungen“ wähle · Dann öffnet
  „Übungen“ Und der Eintrag ist markiert
- AC-035: Angenommen Handy in Sport · Wenn ich Avatar → „Geräte“ tippe · Dann öffnet „Geräte“ Und
  „‹ Einstellungen“ führt zurück

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico schlief; Empfehlungen des Agenten, im Vorschau-Test
prüfen):

1. **Sportarten nur lesend in dieser Phase.** Die Tabelle `sport_types` hat Schlüssel, Name, Symbol,
   Grundform (`log_form`) und Reihenfolge; Mitglieder dürfen nur lesen (Grants nur `select`). Damit
   bleiben die Schlüssel stabil, `workouts.sport_key` behält seinen Check auf die Liste, und Einträge,
   die noch offline in Warteschlangen warten, bleiben gültig (Spec 0111, Entscheidung 6). Eigene
   Sportarten kommen mit eigener Spec; dann prüft der Server gegen die Tabelle.
2. **Aktivität ↔ Sportart als Spalte `activities.sport_keys text[]`** statt der Tabelle
   `activity_sport_types` aus dem Konzept. Grund: dieselben stabilen Schlüssel wie am Training, keine
   zusätzliche Tabelle mit RLS, Grabsteinen und Schnappschuss; „Rückgängig“ beim Löschen der Aktivität
   bringt die Spalte mit dem Schnappschuss zurück. Der Server prüft: nur bekannte Schlüssel, keiner
   doppelt, höchstens 18.
3. **„Zählt als Sport“ = mindestens eine Sportart** (Konzept, Frage 7). Die Aktivitätsart „Sport“ bleibt
   die Einordnung im Kalender; es gibt keinen Vorschlag zwischen beiden.
4. **Ganzer Startkatalog** (Enrico, 11.12.): 72 Geräte, 133 Übungen. Gerät nur, wo `startkatalog.md` es
   nennt oder der Name es eindeutig sagt (z. B. „Brustpresse“ → „Brustpresse“, „Laufband“ →
   „Laufband“); sonst ohne. Aliase nur die zehn aus der Beispieltabelle, jeweils an der passenden
   Übung des Katalogs: „Latzug“ → „Latzug breit“, „Schulterdrücken“ → „Schulterdrücken stehend“,
   „Trizepsdrücken …“ → „Trizepsdrücken am Kabel mit Seil“.
5. **Körperteile** sind die Hauptgruppen des Startkatalogs mit festen Schlüsseln (`chest` Brust,
   `back` Rücken, `shoulders` Schultern, `arms` Arme, `core` Bauch/Rumpf, `legs` Beine, `full_body`
   Ganzkörper, `cardio` Kardio). Eine Übung bekommt die Gruppe ihrer Überschrift; Mobility und
   Bouldern/Klettern verteilen sich auf diese Gruppen (z. B. „Taube“ → Beine, „Hangboard“ → Arme). Die
   feineren Teile (Bizeps …) kommen erst, wenn eine Auswertung sie braucht.
6. **Gerätearten** sind die Zeilen der Geräte-Tabelle (`machine_legs` Maschine Beine, `machine_back`,
   `machine_chest`, `machine_upper` Maschine Schultern/Arme, `machine_core`, `cable` Kabel,
   `free_weights` Freie Gewichte, `cardio` Kardio, `small` Kleingeräte/Matte, `climbing`
   Kletterhalle); ein selbst angelegtes Gerät darf ohne Art sein („Ohne Art“).
7. **Erfassungsarten** mit Schlüsseln `weight_reps` (Gewicht × Wdh.), `reps` (Wiederholungen), `time`
   (Zeit), `distance_time` (Strecke/Zeit), `attempts` (Versuch). Pflicht an jeder Übung.
8. **Doppelt = gleicher Schlüssel** (`normalizeText` des Namens, eindeutig je Haushalt und Tabelle).
   Ein Alias einer anderen Übung verhindert das Anlegen nicht (wie Artikel, Spec 0036); der Name darf
   60 Zeichen haben, ein Alias 40, höchstens 20 Aliase und 8 Körperteile.
9. **Löschen mit Rückfrage, ohne „Rückgängig“**: ein Gerät nimmt beim Löschen den Bezug seiner Übungen
   mit (die Datenbank leert `equipment_id`); ein „Rückgängig“ müsste die Bezüge wieder setzen. Eine
   Rückfrage nennt die Folgen, wie bei den Aktivitätsarten – auch ohne Übungen am Gerät („Keine
   Übung nutzt dieses Gerät.“), weil es ohne „Rückgängig“ sonst kein Zurück gibt.
10. **Spätere Ergänzungen des Startkatalogs** (PLAN Punkt 25) kommen nur als eigene Migration mit
    **neuen** Namen und `on conflict do nothing`; gestrichene Einträge kommen so nicht wieder, weil die
    Migration nur Namen enthält, die es im Katalog dieser Spec nicht gab.
11. **Personenfarbe an der Mitgliedschaft** (`household_members.sport_color`), nicht am Profil: die
    Reihenfolge ist je Haushalt, und das Profil hat schon die Zuhause-Farbe des Avatars. Leer heißt
    „Standard nach Reihenfolge“ (`created_at` der Mitgliedschaft, wie der Besitzer, Spec 0042). Palette
    `lime`, `blue`, `orange`, `pink`, `violet`, `cyan`; Werte für hell und dunkel in `packages/ui`.
    Ohne eigene Wahl bekommt die n-te Person die n-te Farbe, ist die vergeben, die nächste freie danach.
    So verschiebt die Wahl einer Person die anderen nicht (wählt Enrico „Orange“, bleibt Nadja Blau).
12. **Nur die Person selbst ändert ihre Farbe** (die strengere der beiden Möglichkeiten). Mitglieder
    haben auf `household_members` kein Update-Recht – sonst könnten sie `created_at` und damit die
    Besitzer-Reihenfolge verschieben. Darum gibt es kein Update-Grant, sondern `set_sport_color`
    (`security definer`), das nur die eigene Zeile und nur diese Spalte schreibt. „Der Haushalt ändert
    für dich“ hätte eine Policy auf fremde Zeilen gebraucht.
13. **Sportarten in der Oberfläche aus der Tabelle**, mit der festen Liste als Rückfall, solange der
    Haushalt sie noch nicht geladen hat; die Reihenfolge ist `sort`.
14. **Eigener Bereich `katalog`** für `/sport/uebungen` und `/sport/geraete`, damit die Seitenleiste
    den Eintrag markiert und „Heute“ nicht.
15. **Bezug im Training**: `WorkoutExerciseSchema` bekommt `exerciseId` (optional, nullable). Die
    Datenbank prüft das Innere von `exercises` weiter nicht (Spec 0111); ein gelöschter Katalog-Eintrag
    lässt den Bezug ins Leere zeigen, der Name bleibt.
16. **Bearbeiten im Fenster**, auch am Desktop: Liste und Suche füllen die Seite, „Übung bearbeiten“
    und „Gerät bearbeiten“ öffnen als Fenster (wie „Arten“ der Aktivitäten). Die Zeile eines Geräts
    zeigt Körperteile und die Zahl der Übungen („Beine · 1 Übung“), nicht die Art – die ist schon die
    Überschrift der Gruppe. Das Gerät einer Übung wählt man aus einem Menü, gruppiert nach Art.
17. **Farbwahl unter „Darstellung“** der Sport-Einstellungen („Meine Farbe“, mit „Standard (Limette)“,
    das die Farbe nach Reihenfolge nennt); am Handy dort zusätzlich der Abschnitt „Verwalten“ mit
    „Übungen“ und „Geräte“. Die Farbpunkte haben gegen Seite und Karte von Volt mindestens 3:1
    (Limette ist hell darum ein dunkleres Oliv).

## Daten

- **Neu `sport_types`**: `id`, `household_id`, `key` (Check `private.is_sport_key`, eindeutig je
  Haushalt), `name` (1–40), `icon` (Check gegen die Sport-Symbole), `log_form` (`exercises` ·
  `distance` · `routes` · `simple`), `sort`, `created_at`, `updated_at`. Grants: nur `select`.
- **Neu `equipment`** (Trainingsgerät): `id`, `household_id`, `name` (1–60), `name_key` (eindeutig je
  Haushalt), `aliases text[]`, `kind` (null oder Geräteart), `body_parts text[]`, Zeitstempel. Grants:
  `select`, `delete`, `insert`/`update` der Inhaltsspalten.
- **Neu `exercises`** (Übung): wie `equipment`, dazu `log_type` (Pflicht) und `equipment_id`
  (Fremdschlüssel `(household_id, equipment_id)` → `equipment`, `on delete set null (equipment_id)`).
- Je Tabelle: RLS mit vier Policies (`attach_household_policies`), `updated_at`- und Lösch-Trigger
  (`attach_sync_triggers`), Index `(household_id, updated_at)`, `sync_pull` und `apply_changes`
  (Übungen und Geräte; Sportarten nicht). Cache-Version + 1.
- **Neu `activities.sport_keys text[] not null default '{}'`**, Grants für insert und update,
  `apply_changes`, `restore_activity` nimmt sie aus dem Schnappschuss.
- **Neu `household_members.sport_color text`** (null oder Palette), geschrieben nur über
  `set_sport_color(p_household_id, p_color)`.
- **Startwerte:** `private.seed_sport_catalog(household_id)` (idempotent), Trigger auf `households`,
  einmal für alle bestehenden Haushalte. Die Liste steht in der Migration und in
  `packages/api/src/starter/sport-catalog.ts` (Fake-Server, Test AC-007).
- **Personenbezogen:** nur die Farbe, für den Haushalt sichtbar wie Name und Avatar.

## Risiken

| Risiko                                                                                                                         | Gegenmaßnahme                                                                                                         | Test                   |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Fremder Haushalt liest oder ändert Katalog, Sportarten                                                                         | RLS je Operation über `my_household_ids`, Grants nur für `authenticated`                                              | pgTAP (AC-030)         |
| Abgemeldet erreicht Tabellen oder `set_sport_color`                                                                            | keine Grants für `anon`, `revoke` auf der Funktion                                                                    | pgTAP (AC-031)         |
| Übung bekommt Gerät eines anderen Haushalts                                                                                    | zusammengesetzter Fremdschlüssel `(household_id, equipment_id)`                                                       | pgTAP (AC-032)         |
| Mitglied färbt andere um oder verschiebt die Besitzer-Folge                                                                    | kein Update-Grant; Definer-RPC schreibt nur `profile_id = auth.uid()` und Spalte                                      | pgTAP (AC-028)         |
| Sportart-Schlüssel ändern sich, wartende Trainings ungültig                                                                    | Sportarten nur lesbar, `key` mit Check, dieselben 18 Schlüssel                                                        | pgTAP (AC-001, AC-003) |
| Gerät löschen ändert Trainings oder lässt Übungen hängen                                                                       | Trainings ohne Fremdschlüssel (Namenskopie); `set null` mit neuem `updated_at`                                        | pgTAP (AC-017, AC-019) |
| Rückgängig der Aktivität verliert die Sportarten                                                                               | `restore_activity` liest `sport_keys` aus dem Schnappschuss                                                           | pgTAP (AC-023)         |
| Startkatalog doppelt eingespielt oder für neue Haushalte fehlt                                                                 | `on conflict do nothing`, Trigger auf `households`                                                                    | pgTAP (AC-002, AC-006) |
| Liste in Migration und Code laufen auseinander                                                                                 | Unit-Test vergleicht beide                                                                                            | Unit (AC-007)          |
| Ungültige Eingaben (Länge, Steuerzeichen, Schlüssel)                                                                           | Checks in der Tabelle, Prüfung im Client vor dem Senden                                                               | pgTAP, Unit (AC-015)   |
| `name_key` kommt vom Client; ein Mitglied könnte per API im eigenen Haushalt eine zweite „Matte“ mit anderem Schlüssel anlegen | akzeptiert (Security-Check 11.12., Hinweis): kein Rechtegewinn, nur eigener Haushalt; wie Artikel und Aktivitätsarten | –                      |

## Umsetzung

- [x] 1. Startkatalog als Daten in `packages/api/src/starter/sport-catalog.ts`, Test gegen die
      Migration (AC-007)
- [x] 2. pgTAP `sport_catalog.test.sql` rot, dann Migration `sport_catalog` mit Tabellen, Seeds,
      Spalten, `set_sport_color`, `apply_changes`, `restore_activity`, `sync_pull` (AC-001 bis AC-006,
      AC-011, AC-015, AC-017, AC-019, AC-023, AC-024, AC-028, AC-030 bis AC-033)
- [x] 3. core: Katalog-Typen, Suche und Dubletten, Personenfarbe, Sportart aus der Tabelle,
      `exerciseId` (AC-004, AC-011, AC-015, AC-019, AC-020, AC-025, AC-026)
- [x] 4. api: Tabellen-Register, Mapping, Hooks, Befehle, Fake-Server, Typen, Cache-Version (AC-010,
      AC-012, AC-013, AC-017, AC-018, AC-021, AC-027)
- [x] 5. Oberfläche: Seiten „Übungen“ und „Geräte“, Navigation, Feld „Sportarten“ an der Aktivität,
      Farbwahl und Punkte (AC-008 bis AC-018, AC-021, AC-022, AC-025, AC-027, AC-029, AC-034, AC-035)
- [x] 6. Glossar: Übung, Trainingsgerät, Erfassungsart, Körperteil, Startkatalog, Personenfarbe;
      Sportart angepasst
- [x] 7. `/security-check` und `spec-auditor`; Funde beheben oder unter „Risiken“
- [x] 8. Selbsttest: Desktop (Playwright) und iPhone-Simulator, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` und `pnpm exec supabase test db`
      grün

## Nachweis

Stand 11.12.2026, Branch `feat/0130-sport-katalog`:

- **Rot zuerst:** pgTAP `sport_catalog.test.sql` scheiterte an der fehlenden Tabelle
  `public.exercises`; Vitest in core (Module fehlten, `exerciseId` wurde verworfen), api (Startkatalog,
  `./commands-sport-catalog` fehlte), ui (`./person-color` fehlte), `url-params` (Bereich `katalog`),
  `workout-labels` (Name aus der Tabelle) und die stabile Farbfolge (Nadja sprang auf Limette) – je
  erst rot, dann grün.
- **Grün:** `pnpm exec supabase test db` – 78 Dateien, 3497 Tests, PASS (davon 106 in
  `sport_catalog.test.sql`); `pnpm format:check` grün; `pnpm check` 20/20 Tasks grün; `pnpm build:web`
  grün.
- **Nachspeisung bestehender Haushalte (AC-001, AC-005):** die drei lokalen Haushalte stammen von vor
  der Migration und haben nach `supabase migration up --local` je 18 Sportarten, 133 Übungen und 72
  Geräte (Abfrage auf der lokalen Datenbank). Ein pgTAP-Test kann die einmalige Nachspeisung nicht
  wiederholen; `seed.sql` legt seine Haushalte erst danach an (über den Trigger).
- **Selbsttest Desktop (Playwright, 1280 × 860, hell und dunkel, Sport-Build auf 8811):** Seitenleiste
  „Verwalten“ → „Übungen“ (133, „Bankdrücken“ unter „Brust“ mit „Gewicht × Wdh. · Langhantel“), Suche
  „bank“ mit „auch: bank“, „bankdrücken“ ohne „anlegen“, neue Übung über „„…“ anlegen“ unter
  „Schultern“, bearbeiten, löschen mit Hinweis; „Geräte“ („Beinpresse 45°“ unter „Maschine Beine“,
  „matte“ ohne „anlegen“, Rückfrage an „Langhantel“ mit „9 Übungen behalten ihren Namen und haben
  danach kein Gerät.“), eigenes Gerät anlegen und löschen; „Meine Farbe“ Orange und zurück auf
  Standard; Punkt in der Trainingszeile und an den Personen-Chips. Zuhause-Build (8810): Aktivität mit
  „Krafttraining“ und „Kardio (Geräte)“, Anzeige auf der Seite. Telefon-Ansicht (390 × 844):
  Einstellungen → „Verwalten“ → „Übungen“ → „‹ Einstellungen“.
- **iPhone-Simulator (iPhone 17, Safari, hell und dunkel):** Einstellungen mit „Meine Farbe“ und
  „Verwalten“, „Übungen“, „Übung bearbeiten“ als Blatt, Gerätemenü, „Geräte“ hell. Gefunden und
  behoben: die Gerätezeile wiederholte die Art der Überschrift (jetzt „Beine · 1 Übung“).
- **Prüfungen:** `/security-check` (security-auditor): 0 Befunde, 2 Hinweise (einer unter „Risiken“
  akzeptiert, einer gewollt). `spec-auditor`: 33 von 35 Kriterien belegt; offen AC-001/AC-005
  (Nachspeisung, siehe oben); behoben: `/sport/geraeteplan` fiel unter „katalog“, Farbfolge stabil
  (Entscheidung 11); Entscheidung 9 an den Code angeglichen.
- **CI:** „Integration (API)“ verglich die gezogenen Demo-Haushalte mit den Demo-Daten und scheiterte
  am Startkatalog aus dem Trigger. `seed.integration.test.ts` prüft jetzt 18/133/72 und vergleicht den
  Rest ohne Katalog.
- Testdaten mit „Sport0130“ sind wieder gelöscht.

**Offen / im Vorschau-Test prüfen:** Das Gerätemenü einer Übung ist mit 72 Einträgen lang (gruppiert
nach Art, ohne Suche); bei Bedarf bekommt es eine Suche. Eigene Sportarten anlegen kommt mit einer
späteren Phase.
