---
status: angenommen
datum: 2026-12-10
autor: agent
betrifft:
  [
    0008,
    0011,
    0013,
    0111,
    packages/core/src/offline-queue.ts,
    packages/api/src/engine-offline-queue.ts,
    supabase/migrations,
  ]
---

# ADR-0024 — Training ohne Netz

## Status

`angenommen` (11.12.2026, mit Spec 0111) · ergänzt [ADR-0008](0008-offline-lesen-mit-eigenem-delta-sync.md) (dritter
Offline-Fall nach dem Einkaufsmodus und [ADR-0013](0013-packen-ohne-netz.md)). Die fachliche
Entscheidung hat Enrico am 09.12.2026 getroffen und am 10.12.2026 bestätigt
(`docs/product/sport/README.md`, Abschnitt 18). Angenommen mit Spec 0111.

## Kontext

ADR-0008 erlaubt Schreiben ohne Netz nur für die Laden-Aktionen; ADR-0013 hat das Packen
dazugenommen. Jede weitere Offline-Aktion braucht eine Spec und einen Nachtrag
(`.claude/rules/31-sync.md`).

Sport bekommt eine **Trainingseinheit** (kurz Training): wer, wann, welche Sportart, wie lange, eine
Notiz, später Übungen und Sätze. Trainiert wird oft im Studio im Keller, ohne Netz. Enrico hat
entschieden: Trainings erfassen geht **von Anfang an vollständig ohne Netz** – anlegen, ändern,
löschen.

Gegeben und nicht Teil dieser Entscheidung (Enrico, 10.12.2026):

- **Ein Training ist ein Dokument:** eine Tabelle `workouts`; Übungen und Sätze liegen als JSON in
  der Zeile, geprüft mit Zod, mit einer eigenen ID je Übung und je Satz. Sportarten sind vorerst
  eine feste Liste im Code mit stabilen Schlüsseln; das Training speichert den Schlüssel. Spätere
  Kataloge (Übungen, Geräte) sind eigene Tabellen.
- **Je Training gewinnt der letzte Stand.** Kein Zusammenführen einzelner Felder oder Sätze.
  (Geändert am 23.12.2026, Nachtrag in Abschnitt 3.)
- **Eine App, eine Datenbank, ein Code.** Sport läuft unter `/sport/**` als eigener Web-Build
  derselben App unter `sport.kuschel-nest.de` ([ADR-0025](0025-auslieferung-von-sport.md)).

Weitere Kräfte:

- Die **Laden-Warteschlange** (`packages/core/src/store-queue.ts`, `packages/api/src/engine-store-queue.ts`)
  ist geordnet, übersteht Neuladen und App-Updates (gespeicherte Einträge werden mit Zod gelesen),
  fasst Einträge je Ziel zusammen, schickt je Eintrag eine RPC (Pack-Folgen gebündelt), wiederholt
  vorübergehende Fehler und verwirft dauerhafte. Die Überlagerung (ADR-0011) zeigt ihre Einträge
  sofort an. Unterhalb der Mindestversion wird sie angehalten (ADR-0015); Abmelden löscht sie mit
  Warnung (`signOutWarning`).
- ADR-0013 sagt voraus: Kommt eine Offline-Aktion außerhalb des Ladens dazu, braucht die
  Warteschlange einen allgemeinen Namen.
- ADR-0008 nennt „mehr Offline-Bearbeiten“ als Anlass, PowerSync neu zu prüfen.
- Ein Training gehört genau einer Person und wird praktisch auf einem Gerät erfasst. Alle im
  Haushalt dürfen es trotzdem ändern („für den anderen erfassen“), also sind zwei Geräte am selben
  Training möglich, aber selten.
- Sport hat als eigene Adresse einen **eigenen Speicher** auf jedem Gerät (ADR-0025): Ein Training,
  das in Sport ohne Netz erfasst wird, wartet in der Warteschlange von Sport, nicht in der von
  Housekeeping.

## Entscheidung

Wir schreiben ein Training immer als **ganzes Dokument mit einer vom Gerät vergebenen ID** über die
bestehende, in **Offline-Warteschlange** umbenannte Warteschlange – online wie offline auf demselben
Weg –, und der Server entscheidet je Training nach dem **Änderungszeitpunkt auf dem Gerät**, wobei
Löschen gewinnt.

### 1. IDs vom Gerät

- Das Gerät vergibt die ID eines Trainings (`crypto.randomUUID()`, UUID v4) beim Anlegen. Ebenso die
  IDs jeder Übung und jedes Satzes im JSON. Es gibt keine vorläufigen IDs und kein Umschreiben
  (`remapQueue` bleibt den Laden-Einträgen vorbehalten).
- Der Server übernimmt die ID. Gehört sie schon einem Training eines anderen Haushalts, wird nichts
  geschrieben (dauerhafter Fehler, siehe 5).

### 2. Warteschlange und Nachreichen

- Zwei neue Eintragsarten in derselben Warteschlange: `saveWorkout` (das ganze Dokument: `id`,
  `householdId`, `memberId`, `sportKey`, `name`, `date`, `durationS`, `note`, `exercises`,
  `editedAt`, optional `restore`) und `deleteWorkout` (`id`, `householdId`, `editedAt`).
- **Ein Weg für alles:** Auch online geht jede Änderung an einem Training durch die Warteschlange;
  mit Netz wird sofort gesendet. Es gibt keinen zweiten Online-Weg über `apply_changes`;
  `workouts` steht nicht in dessen Allowlist.
- **Zusammenfassen je Training:** Ein neuer Eintrag ersetzt einen noch nicht gesendeten Eintrag
  desselben Trainings an dessen Stelle. Speichern nach Speichern → nur der neue Stand; Löschen nach
  Speichern eines **nie gesendeten** Trainings → beide entfallen; Löschen nach Speichern eines
  bekannten → nur Löschen; „Rückgängig“ (Speichern mit `restore`) nach noch nicht gesendetem
  Löschen → nur der Stand vor dem Löschen.
- **Eine RPC je Eintrag:** `save_workout(p_household_id, p_workout, p_restore)` und
  `delete_workout(p_household_id, p_id, p_edited_at)`, beide `security invoker`, RLS prüft. Die
  Einträge eines Trainings bleiben in ihrer Reihenfolge; Trainings und Laden-Einträge hängen
  fachlich nicht voneinander ab.
- **Sichtbar sofort:** Die Überlagerung wendet die Einträge auf `workouts` an (Upsert bzw.
  Entfernen). Ein noch nicht bestätigtes Training trägt dezent „Wird gesendet“, nie Rot.
- **Umbenennung:** „Laden-Warteschlange“ heißt fortan **Offline-Warteschlange**; im Code
  `OfflineQueueEntry` in `packages/core/src/offline-queue.ts`. Das geschieht vorab als eigener PR
  ohne Verhaltensänderung (alle Tests grün). Der Speicherschlüssel `queue` bleibt, damit
  gespeicherte Einträge ein Update überstehen.

### 3. Konfliktregel

**Entschieden** (Enrico, 10.12.2026): Es gewinnt der zuletzt **geänderte** Stand nach der Uhr des
Geräts, gekappt auf die Serverzeit `now()`.

| Stand auf dem Server                               | Eintrag vom Gerät                      | Ergebnis                                             |
| -------------------------------------------------- | -------------------------------------- | ---------------------------------------------------- |
| kein Training mit dieser ID, kein Grabstein        | Speichern                              | **angelegt**                                         |
| Training mit `edited_at` älter als der Eintrag     | Speichern                              | **ganzes Dokument ersetzt**                          |
| Training mit `edited_at` gleich alt oder neuer     | Speichern                              | **unverändert** („veraltet“, kein Fehler)            |
| Grabstein dieser ID (gelöscht)                     | Speichern ohne `restore`               | **bleibt gelöscht** („Löschen gewinnt“, kein Fehler) |
| Grabstein dieser ID                                | Speichern mit `restore` („Rückgängig“) | **wieder angelegt** mit derselben ID                 |
| Training vorhanden, beliebiges `edited_at`         | Löschen                                | **gelöscht** (Grabstein in `deleted_records`)        |
| kein Training (schon gelöscht oder nie angekommen) | Löschen                                | **unverändert**, kein Fehler                         |

- `edited_at` setzt das Gerät beim Ändern. Der Server kappt es auf `now()` (eine vorgehende Uhr
  gewinnt nicht in die Zukunft) und vergleicht mit dem gespeicherten Wert. `updated_at` setzt wie
  immer der Server per Trigger; der Delta-Sync bleibt unverändert.
- Gewonnen hat das ganze Dokument: Ändert Nadja am Desktop die Dauer und Enricos Handy schickt
  danach einen später geänderten Stand mit neuer Notiz, gilt Enricos Stand vollständig.
- Die Antwort nennt das Ergebnis (`saved`, `stale`, `deleted`); der Eintrag ist in allen drei Fällen
  erledigt, der nächste Abgleich bringt den gültigen Stand in den Cache.

#### Nachtrag 23.12.2026 — Zusammenführen statt Ersetzen (Spec 0223)

**Entschieden** (Enrico, 23.12.2026). Der Anlass aus „Wann diese Entscheidung neu bewertet wird“ ist
eingetreten: Im gemeinsamen Training trägt jeder auch für den anderen ein, und Sätze gingen verloren
(SA11-01). Die Zeilen „ganzes Dokument ersetzt“ und „veraltet“ der Tabelle gelten nur noch für Einträge
**ohne Basis** (ältere App-Versionen, schon wartende Einträge). Löschen und „Rückgängig“ bleiben.

- **Basis:** Der Eintrag merkt sich den Stand, auf dem er aufbaut (`base`), und schickt dessen
  `edited_at` im Dokument mit (`base_edited_at`; `null` = noch kein Training erwartet). `save_workout`
  ersetzt nur genau diesen Stand, sonst antwortet es `stale` und schreibt nichts. Die Uhr des Geräts
  spielt dabei keine Rolle; `edited_at` steigt trotzdem immer. Als Basis zählt nur
  ein vom Server bestätigter Stand; ein `edited_at` meint immer genau einen Stand.
- **Zusammenführen auf dem Gerät:** Nach `stale` holt das Gerät den Stand mit dem normalen Abgleich,
  führt Basis, eigenen und fremden Stand je Übungs- und Satz-ID zusammen (`mergeWorkouts` in
  `packages/core`) und speichert erneut, höchstens fünfmal. Danach, oder wenn das Ergebnis ungültig ist,
  bleibt die eigene Fassung „Nicht gespeichert“ (Abschnitt 5).

| Beide Geräte ändern …                                      | Ergebnis                                             |
| ---------------------------------------------------------- | ---------------------------------------------------- |
| verschiedene Sätze, Übungen, Routen oder Felder            | **beides bleibt**                                    |
| denselben Satz (dieselbe Route, dasselbe Feld) anders      | **der spätere gilt ganz**; das andere Gerät sagt es  |
| denselben Satz gleich                                      | bleibt, ohne Hinweis                                 |
| einer löscht Satz, Route oder Übung, der andere ändert sie | **sie bleibt geändert**; das löschende Gerät sagt es |
| die Reihenfolge und etwas anderes                          | neue Reihenfolge, Ergänztes an seinem Platz          |
| einer löscht das ganze Training                            | **gelöscht**, das andere Gerät sagt es (Spec 0201)   |

- **Tag eines Plans (Spec 0229, 23.12.2026):** Hat eine Seite trainiert, während die andere den Plan
  oder seinen Termin verschoben hat, bleibt der Tag, an dem trainiert wurde, auch wenn das Verschieben
  später war. Ein geplantes Training zieht der Server mit seinem Termin um (Trigger) und erhöht dabei
  `edited_at`, damit ein Gerät mit wartenden Änderungen zusammenführt.
- **Löschen eines Plans (Spec 0229):** Hat jemand ohne Netz an einem Plan trainiert, den ein anderer
  inzwischen gelöscht hat, legt das Gerät das Training mit den Sätzen wieder an. Sonst gewinnt Löschen.
- **Verworfen:** Zusammenführen auf dem Server (dieselbe Logik in SQL und TypeScript, und der Server
  kennt die Basis nicht), ein Zeitstempel je Satz im Dokument (Platz, alle Versionen müssten ihn pflegen)
  und ein vierter RPC-Parameter (zwei Überladungen oder Löschen der laufenden Funktion).

### 4. Löschen

- Löschen geht offline wie Ändern, mit „Rückgängig“ im Hinweis (Muster Spec 0008). Der Grabstein in
  `deleted_records` (Aufbewahrung 30 Tage) ist zugleich die Sperre gegen veraltete Speicher-Einträge
  anderer Geräte.
- „Rückgängig“ ist das einzige Wiederanlegen einer gelöschten ID und nur im Hinweis direkt nach dem
  Löschen erreichbar.
- Wird der Haushalt gelöscht, gehen seine Trainings mit und bekommen Grabsteine wie jede andere
  Löschung.
- **Verlässt jemand den Haushalt, bleiben seine Trainings** (Enrico, 10.12.2026): Der Server leert nur
  `member_id`, die Zeile bekommt ein neues `updated_at` und kommt so auf alle Geräte. Ein Training ohne
  Person ist nur noch löschbar, von jedem Mitglied; `save_workout` lehnt es ab (Spec 0111, REQ-009).

### 5. Fehlerwege

| Fall                                                                      | Verhalten                                                                                                                                                                       |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| offline, Zeitüberschreitung, 5xx, Token noch nicht erneuert               | Eintrag bleibt, wird beim nächsten Anlass wiederholt; „Wird gesendet“ bleibt stehen                                                                                             |
| nur der Abgleich vor dem Zusammenführen scheitert, dreimal hintereinander | Training zurückgestellt: Einkauf, Packen und andere Trainings gehen weiter; der nächste gelungene Abgleich sendet es erneut (Spec 0228)                                         |
| Mindestversion unterschritten (ADR-0015)                                  | Warteschlange angehalten wie heute; Erfassen geht weiter, Senden nach dem Update                                                                                                |
| dauerhafter Fehler (4xx: ungültiges Dokument, kein Mitglied, fremde ID)   | Eintrag wird **nicht** still verworfen: Er bleibt als „abgelehnt“ auf dem Gerät, das Training zeigt „Nicht gespeichert“ mit „Verwerfen“; eine neue Änderung daran sendet erneut |
| gespeicherter Eintrag passt nicht mehr ins Schema (nach einem Update)     | wie heute: beim Lesen verworfen und gezählt (`parseStoredQueue`), protokolliert nur den Code                                                                                    |
| Abmelden mit ungesendeten Trainings                                       | Warnung mit Anzahl wie heute (`signOutWarning`); bestätigt, gehen sie verloren                                                                                                  |
| Person des Trainings ist inzwischen ausgetreten                           | Server lehnt das Speichern ab → „Nicht gespeichert“ mit „Verwerfen“; Löschen geht weiter                                                                                        |
| Mitgliedschaft verloren, während Einträge warten                          | Server antwortet `not_member` → abgelehnt; der Haushalt verschwindet ohnehin aus dem Cache, die abgelehnten Einträge dieses Haushalts werden mit ihm entfernt                   |
| Sport vom Home-Bildschirm gelöscht (iPhone) oder Website-Daten gelöscht   | dessen Speicher und ungesendete Trainings sind weg (Grenze des Browsers)                                                                                                        |

**Prüfung des Dokuments:** Das Zod-Schema in `packages/core` ist die Regel; das Gerät prüft vor dem
Einreihen und beim Lesen aus dem Cache (ein unlesbares `exercises` zeigt das Training ohne Übungen
statt abzustürzen). Der Server prüft Form und Grenzen, die Missbrauch und Fehler im Client abfangen:
`exercises` ist ein Array mit höchstens 50 Übungen, die Zeile ist höchstens 64 KB groß, Text- und
Zahlenfelder haben feste Grenzen. Er prüft nicht jedes Feld im JSON nach; ein Mitglied kann die
Zeilen seines Haushalts ohnehin direkt schreiben (Vertrauensmodell aus ADR-0011).

## Betrachtete Optionen

### Option A — Dokument je Training über die gemeinsame, umbenannte Warteschlange (gewählt)

- **Pro:** Eine Warteschlange mit einer bewährten Mechanik (Speichern, Zod-Lesen, Wiederholen,
  Anhalten, Abmelde-Warnung, Überlagerung). Je Training ein Eintrag und eine Regel, kein
  Zusammenführen je Feld. Online und offline derselbe Weg, also nur einer zu testen.
- **Contra:** Die Umbenennung berührt den Einkaufsweg (rein mechanisch, aber im kritischen Pfad).
  Ein großes Dokument wird bei jeder Änderung ganz geschickt (bei höchstens 64 KB unkritisch).
  Zwei Geräte am selben Training: der jüngere Stand gewinnt ganz, die Änderung des anderen geht
  verloren.

### Option B — Eigene Trainings-Warteschlange neben der Laden-Warteschlange

- **Pro:** Der Einkaufsweg bleibt unberührt; keine Umbenennung.
- **Contra:** Zweimal Speichern, Lesen, Wiederholen, Anhalten bei Mindestversion, Abmelde-Warnung
  und Überlagerung – und jede künftige Offline-Aktion fragt wieder, in welche. Genau das Muster, vor
  dem ADR-0013 gewarnt hat.

### Option C — Zeilen-Änderungssätze von `apply_changes` offline speichern

Die Änderungssätze aus ADR-0011 auf dem Gerät aufheben und später senden.

- **Pro:** Kein neuer RPC; jeder Befehl könnte so offline werden.
- **Contra:** Änderungssätze sind Differenzen gegen einen alten Stand; später angewendet überschreiben
  sie je Feld ohne Regel und ohne Löschschutz. Es öffnet die Tür zu „offline für alles“, das ADR-0008
  bewusst ausgeschlossen hat.

### Option D — PowerSync (Neubewertung nach ADR-0008)

- **Pro:** Offline-Schreiben für beliebige Tabellen, ausgereift.
- **Contra:** Ein zusätzlicher Dienst mit Konto und eigener Berechtigungsregel neben RLS, für eine
  einzige Tabelle. Die Gründe aus ADR-0008 gelten unverändert.

### Konfliktregel: Ankunft statt Änderungszeitpunkt

Erwogen wurde auch, einfach den zuletzt **ankommenden** Stand gewinnen zu lassen (ohne
`edited_at`). **Pro:** keine Uhr des Geräts im Spiel. **Contra:** Ein Handy, das zwei Stunden ohne
Netz im Keller lag, überschreibt beim Hochkommen Nadjas neuere Korrektur vom Desktop. Mit dem
Änderungszeitpunkt (gekappt auf `now()`) gewinnt, was zuletzt **geändert** wurde – das meint
„letzter Stand“. Geräteuhren gehen heute auf Sekunden genau; der Fehler einer falschen Uhr ist auf ein
Training begrenzt.

## Begründung

Den Ausschlag gibt, dass das Ein-Dokument-Modell den Offline-Teil auf **eine Regel je Training**
reduziert und die vorhandene Warteschlange schon alles kann, was ein Offline-Eintrag braucht. Ein
eigener Dienst (D) oder ein allgemeiner Offline-Weg (C) wären mehr als gebraucht, eine zweite
Warteschlange (B) verdoppelt den heikelsten Code.

## Konsequenzen

**Positiv:**

- Trainings anlegen, ändern und löschen gehen im Keller wie oben; nach dem Abgleich stehen sie auf
  allen Geräten.
- Spätere Sport-Phasen (Übungen, Sätze, Trainingsmodus) brauchen keinen neuen Offline-Weg: Sie
  ändern nur das Dokument.
- Kein neuer Dienst; RLS bleibt die einzige Berechtigungsregel.

**Negativ:**

- _(Überholt durch den Nachtrag vom 23.12.2026.)_ Zwei Personen am selben Training: Die ältere
  Änderung geht ganz verloren, ohne Hinweis. Bewusst in Kauf genommen (Enrico, Entscheidung 3 vom
  10.12.2026); „Gemeinsam trainieren“ (später) hat
  deshalb **zwei** Trainings, je Person eines.
- Auswertungen in SQL über Sätze sind umständlicher (JSON). Gerechnet wird ohnehin in
  `packages/core` aus dem Cache.
- Verweise im JSON (später auf Übungen im Katalog) haben keinen Fremdschlüssel; jede Übung trägt
  ihren Namen als Kopie, damit ein gelöschter Katalogeintrag nichts zerstört.
- Nach Ablauf der Grabstein-Aufbewahrung (30 Tage) könnte ein uralter Speicher-Eintrag ein
  gelöschtes Training wieder anlegen. Es ist sichtbar und wieder löschbar.
- Ein offline erfasstes Training wartet im Speicher von Sport; Housekeeping auf demselben Gerät
  sieht es erst nach dem Senden und dem Abgleich.
- Wartende Einträge tragen den **Sportart-Schlüssel**, keine ID. Ziehen die Sportarten später in eine
  Tabelle, müssen solche Einträge gültig bleiben. Das bleibt klein, weil Schlüssel nie umbenannt oder
  neu vergeben werden: Die Tabelle übernimmt dieselben Schlüssel, und der Server löst den Schlüssel
  beim Speichern auf (Spec 0111, Entscheidung 6). Ohne stabile Schlüssel müsste die Warteschlange
  Einträge umschreiben (wie `remapQueue`).

**Folgearbeiten** (Spec 0111, Umsetzung): Umbenennung als eigener PR; Eintragsarten und
Zusammenfassen in `packages/core`; RPCs mit pgTAP für jede Zeile der Konflikttabelle und jeden
Fehlerweg; Nachtrag in `docs/architecture/sync.md`; `AGENTS.md` Regel 4, `.claude/rules/31-sync.md`
und das Glossar („Offline-Warteschlange“) nennen den dritten Offline-Fall.

## Wann diese Entscheidung neu bewertet wird

- ~~Zwei Personen erfassen regelmäßig am **selben** Training und verlieren dabei Änderungen – dann
  Zusammenführen je Satz über die Satz-IDs.~~ Eingetreten: Nachtrag vom 23.12.2026 in Abschnitt 3.
- Ein Training-Dokument kommt in die Nähe der 64-KB-Grenze oder das Senden ganzer Dokumente wird
  spürbar langsam.
- Eine vierte Offline-Aktion soll dazukommen, die mehr als ein Dokument je Eintrag ändert – dann
  PowerSync erneut prüfen (ADR-0008).
