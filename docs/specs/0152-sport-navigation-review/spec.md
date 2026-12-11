---
status: freigegeben
datum: 2026-12-11
---

# 0152 — Sport: Navigation und Punkte aus dem Review

**Quelle:** freigegebener Plan `tmp/__REVEWS/__0004_sport/PLAN.md`, Abschnitt 13 (entschieden von
Enrico am 11.12.2026), Befunde S-05, S-06, S-11, S-13, S-14, S-15, S-18, S-19, S-20 aus
`REVIEW-CLAUDE.md`. Baut auf 0148. Gesammelt auf `feat/sport-2` (Skill `sammelzweig`).
**Kritischer Pfad:** nein (keine Migration, kein Sync, keine Rechte; Löschen nur mit zusätzlicher
Rückfrage).

> Teilweise ersetzt durch 0156: „Neues Gerät“ heißt „Gerät anlegen“ (AC-010, AC-023), der Papierkorb
> der Zirkel-Vorlage ist ⋯ › „Löschen“ (AC-026), am Handy markiert die Übungsseite „Fortschritt“
> (OFFEN im Nachweis).

## Ziel

Sport ist auf Handy und Desktop gleich geordnet: fünf Einträge, Inhalte nicht mehr in den
Einstellungen. Gewicht eintragen geht vom Fortschritt in zwei Tipps, eine Übung zeigt beim Antippen
ihren Verlauf, der Wechsel zu Zuhause liegt im Kopf. Gelöst, wenn Enrico am Handy aus „Fortschritt“
mit zwei Tipps im Gewichtsfenster ist, aus „Übungen“ mit einem Tipp den Verlauf von „Bankdrücken“
sieht und mit einem Tipp zu Zuhause und zurück wechselt.

## Nicht-Ziele

- Heute, Trainings, Kalender, Start-Blatt (0150) und die Trainingsseite mit Mitschrift (0148, 0149)
  ändern sich hier nicht; „Training starten“ doppelt auf Heute/Trainings räumt 0150 auf.
- Kein Wechsel in die installierte andere App (PWA); der Wechsler öffnet die andere Adresse wie
  bisher „Zu Zuhause“.
- Kein Filter oder keine Suche nach Sportart in „Trainings“ (S-17, später).
- Keine neuen Daten, keine Migration.

## Anforderungen

**REQ-001 — Fünf Einträge, überall gleich (S-05).** Seitenleiste: Heute · Trainings · Kalender ·
Fortschritt · Übungen, ohne Gruppen „Auswertung“/„Verwalten“. Handy-Leiste: Heute · Trainings · ⊕ ·
Kalender · Fortschritt; ⊕ ruft weiter `useTrainingStart().open`. Die Einstellungen markieren keinen
Eintrag (S-18). Offline: offline vollständig (nur Navigation).

- AC-001: Angenommen der Desktop · Wenn Sport offen ist · Dann zeigt die Seitenleiste genau
  „Heute, Trainings, Kalender, Fortschritt, Übungen“ und keine Überschrift „Auswertung“
- AC-002: Angenommen das Handy · Wenn Sport offen ist · Dann zeigt die Leiste „Heute, Trainings,
  Training starten, Kalender, Fortschritt“ in dieser Reihenfolge
- AC-003: Angenommen ich öffne die Einstellungen · Wenn ich auf die Leiste schaue · Dann ist weder
  „Heute“ noch ein anderer Eintrag markiert (Abschnitt `verwalten` wie in Zuhause)
- AC-004: Angenommen „Übungen“ oder eine Übung ist offen · Wenn ich auf die Seitenleiste schaue ·
  Dann ist „Übungen“ markiert

**REQ-002 — Fortschritt mit Reitern Übungen · Körper · Ziele (S-05, S-13).** `/sport/fortschritt`
hat Reiter (`?reiter=koerper|ziele`, Standard Übungen). „Gewicht eintragen“ steht im Kopf des
Reiters Körper, „Ziel setzen“ im Kopf von Ziele, jeweils nur dort, auch auf dem Handy und nicht noch
einmal im leeren Zustand oder in der Seite. Im Reiter Übungen führt „Alle Übungen“ zur Seite
Übungen. Offline: lesend offline; Gewicht und Ziele schreiben nur online (wie bisher, Knopf grau mit
Hinweis).

- AC-005: Angenommen das Handy auf „Fortschritt“ · Wenn ich „Körper“ und dann „Gewicht eintragen“
  tippe · Dann ist das Fenster „Gewicht eintragen“ offen (zwei Tipps)
- AC-006: Angenommen „Körper“ ohne Gewicht · Wenn die Seite steht · Dann gibt es genau einen Knopf
  „Gewicht eintragen“ (im Kopf); bei „Ziele“ ohne Ziel genau einen „Ziel setzen“
- AC-007: Angenommen `/sport/fortschritt?reiter=quatsch` · Wenn die Seite öffnet · Dann zeigt sie
  den Reiter „Übungen“ und entfernt den Wert aus der Adresse
- AC-008: Angenommen ich schaue Körper einer anderen Person · Wenn die Seite steht · Dann gibt es
  keinen Knopf „Gewicht eintragen“

**REQ-003 — Übungen mit Reitern Übungen · Geräte (S-05).** `/sport/uebungen` hat Reiter
(`?reiter=geraete`). Auf dem Handy erreichbar aus „Fortschritt“ (Reiter Übungen, „Alle Übungen“),
aus dem Blatt „Übung hinzufügen“ („Übungen verwalten“) und von der Übungsseite aus. „Zurück“ führt
dorthin, woher man kam. Offline: lesend offline, Anlegen/Ändern nur online (wie bisher).

- AC-009: Angenommen das Blatt „Übung hinzufügen“ · Wenn ich „Übungen verwalten“ tippe · Dann
  schließt das Blatt und „Übungen“ ist offen
- AC-010: Angenommen `/sport/uebungen?reiter=geraete` · Wenn die Seite öffnet · Dann ist der Reiter
  „Geräte“ gewählt und „Neues Gerät“ steht im Kopf

**REQ-004 — Alte Adressen leiten um.** `/sport/koerper` → `/sport/fortschritt?reiter=koerper`,
`/sport/ziele` → `…?reiter=ziele`, `/sport/geraete` → `/sport/uebungen?reiter=geraete`, mit
`replace`. Die Glocke („Gewicht nachtragen?“, Ziele) öffnet direkt die neuen Adressen. Offline: —

- AC-011: Angenommen ein alter Link `/sport/koerper` · Wenn ich ihn öffne · Dann steht
  `/sport/fortschritt?reiter=koerper` in der Adresse und „Zurück“ springt nicht auf die alte Adresse
- AC-012: Angenommen die Mitteilung „Gewicht nachtragen?“ · Wenn ihr Ziel berechnet wird · Dann ist
  es `/sport/fortschritt?reiter=koerper` (Ziele: `…?reiter=ziele`)

**REQ-005 — Übungsseite mit Verlauf (S-11).** Ein Tipp auf eine Übung (Liste, Suche, „Meinst du“)
öffnet `/sport/uebungen/<id>`: Kopf mit Name, Erfassungsart und Gerät, ✎ öffnet „Übung bearbeiten“.
Darauf je gezeigter Person der Bestwert, das Diagramm aus „Fortschritt“ (sobald es Trainings gibt)
und „Letzte Male“: je Training Datum, Person und die Sätze, neueste zuerst, antippbar zum Training.
Der Personenfilter ist der von Sport. In „Fortschritt“ führt „Verlauf öffnen“ an der gewählten Übung
dorthin. Offline: lesend offline; ✎ nur online.

- AC-013: Angenommen „Bankdrücken“ mit zwei Trainings (8·8·6 × 77,5 und 8 × 80) · Wenn ich die
  Übung in „Übungen“ tippe · Dann sehe ich ihre Seite mit Bestwert „80 kg × 8“ und zwei Zeilen unter
  „Letzte Male“, das neueste oben
- AC-014: Angenommen eine Übung ohne Trainings · Wenn ich die Seite öffne · Dann steht „Noch nicht
  trainiert“ und kein Diagramm, ✎ geht trotzdem
- AC-015: Angenommen eine unbekannte oder gelöschte Id · Wenn ich `/sport/uebungen/<id>` öffne ·
  Dann steht „Übung nicht gefunden“ mit „Zu den Übungen“
- AC-016: Angenommen Sätze ohne Haken oder ein Plan · Wenn der Verlauf berechnet wird · Dann zählen
  sie nicht (wie „Fortschritt“)

**REQ-006 — Einstellungen nur mit Persönlichem (S-18).** Sport zeigt Profil (ohne „Ernährung“, im
Profil-Fenster ohne Ernährung), Darstellung (Farbe, Erscheinungsbild), Erinnerung („Monatlich ans
Gewicht erinnern“), Abmelden und „Zu Zuhause“. Kein „KI“, kein „Verwalten“, keine Links zu Körper,
Zielen, Übungen, Geräten. Die Farbe steht nur einmal zur Wahl. Zuhause ändert sich nicht. Offline:
wie bisher (Farbe und Erinnerung nur online).

- AC-017: Angenommen Sport-Einstellungen auf dem Desktop · Wenn die Liste steht · Dann enthält sie
  „Profil, Darstellung, Erinnerung, Abmelden“; auf dem Handy fehlen „Verwalten“, „Auswertung“, „KI“
- AC-018: Angenommen mein Profil in Sport · Wenn es angezeigt wird · Dann steht keine „Ernährung“
- AC-019: Angenommen ich habe keine eigene Farbe gewählt und bekomme „Limette“ · Wenn ich „Meine
  Farbe“ ansehe · Dann gibt es „Limette“ genau einmal, und es ist gewählt; kein „Standard (Limette)“

**REQ-007 — Wechsler Zuhause ⇄ Sport im Kopf (S-14).** Desktop und Tablet: in beiden Apps rechts
neben dem Namen oben in der Seitenleiste ein Knopf mit dem Zeichen der anderen App („Zu Zuhause“ /
„Zu Sport“). Handy Sport: derselbe Knopf im Kopf der Seiten der Leiste, zwischen Glocke und Avatar.
Handy Zuhause: der Kopf hat schon „Neu“, ⊞ und Avatar; „Zu Sport“ steht dort oben auf der Seite
⊞ Verwalten (Entscheidung 4). „Zu Zuhause“ in den Einstellungen bleibt. Offline: Wechsel öffnet die
andere Adresse; ohne Netz lädt sie aus dem Cache der anderen App oder gar nicht (wie bisher).

> Ersetzt durch 0157 (REQ-007: kein Wechsler im Kopf oder in der Seitenleiste; „Zu Sport“/„Zu Zuhause“ nur in den Einstellungen über der Version.)

- AC-020: Angenommen Sport auf dem Handy, Seite „Heute“ · Wenn ich „Zu Zuhause“ im Kopf tippe ·
  Dann öffnet die Adresse von Zuhause
- AC-021: Angenommen Zuhause auf dem Desktop · Wenn ich „Zu Sport“ neben dem Haushaltsnamen tippe ·
  Dann öffnet die Adresse von Sport; der Haushaltsname öffnet weiter „Haushalt wechseln“

**REQ-008 — Geräte als Liste, Fenster beginnt mit dem Namen (S-15).** Geräte stehen als Liste;
„Kacheln/Liste“ gibt es nur, sobald ein Gerät ein Foto hat, und Kacheln nur dann. „Foto“ ist kein
zweiter Anlege-Knopf im Kopf mehr, sondern ein Weg im Fenster „Neues Gerät“ (S-13). Das Fenster
„Gerät bearbeiten“ beginnt mit dem Namen, daneben ein kleines Foto. Offline: wie bisher.

- AC-022: Angenommen kein Gerät hat ein Foto · Wenn ich „Geräte“ öffne · Dann ist es eine Liste und
  es gibt keinen Umschalter; mit einem Foto und gespeicherter Wahl „Kacheln“ sind es Kacheln
- AC-023: Angenommen der Kopf von „Geräte“ · Wenn ich ihn ansehe · Dann gibt es nur „Neues Gerät“;
  im Fenster „Neues Gerät“ gibt es „Per Foto erkennen“
- AC-024: Angenommen „Gerät bearbeiten“ ohne Foto · Wenn das Fenster öffnet · Dann ist das erste
  Feld der Name, das Foto steht klein daneben

**REQ-009 — Löschen mit Rückfrage: Vorlage und Zirkel-Vorlage (S-06).** „Vorlage löschen“ und der
Papierkorb einer Zirkel-Vorlage fragen mit einem Dialog, jeweils an genau einer Stelle; erst
„Löschen“ löscht (Vorlage dann mit „Rückgängig“ wie bisher). Offline: Vorlage nur online (wie
bisher), Zirkel-Vorlage offline vollständig (auf dem Gerät).

- AC-025: Angenommen die Seite einer Vorlage · Wenn ich „Vorlage löschen“ tippe · Dann fragt ein
  Dialog; „Abbrechen“ lässt sie stehen, „Löschen“ löscht und bietet „Rückgängig“
- AC-026: Angenommen eine Zirkel-Vorlage · Wenn ich ihren Papierkorb tippe · Dann fragt ein Dialog;
  erst „Löschen“ entfernt sie

**REQ-010 — Keine doppelten Knöpfe außerhalb der Trainingsseite (S-13).** Anlegen nur im Kopf
(Körper, Ziele, Geräte; AC-006, AC-023). Die leere Glocke hat nur ✕, kein „Schließen“ und kein graues
„Alle bestätigen“ (gilt für Zuhause und Sport). Offline: —

- AC-027: Angenommen keine Mitteilungen · Wenn ich die Glocke öffne · Dann gibt es weder „Alle
  bestätigen“ noch „Schließen“, nur ✕; mit Mitteilungen sind beide da

**REQ-011 — Timer-Seite nur für den Zirkel (S-19).** `/sport/timer` zeigt ohne laufenden Timer
direkt das Einrichten des Zirkels mit „Starten“ statt „Starte eine Pause oder einen Zirkel auf
Heute“. Läuft ein Timer, zeigt sie ihn wie bisher. Offline: offline vollständig.

- AC-028: Angenommen kein Timer läuft · Wenn ich `/sport/timer` öffne · Dann sehe ich den
  Zirkel-Timer zum Einrichten mit „Starten“ und keinen Hinweis auf „Heute“

**REQ-012 — „Wdh. je Satz“ (S-20).** In „Fortschritt“ heißt die Spalte bei Übungen mit
Wiederholungen „Wdh. je Satz“ und zeigt „8 · 8 · 6“; sonst „Sätze“ mit der Zusammenfassung.
Offline: offline vollständig.

- AC-029: Angenommen Bankdrücken mit 8, 8 und 6 Wdh. · Wenn die Tabelle steht · Dann zeigt die Zeile
  „8 · 8 · 6“ unter „Wdh. je Satz“; ein Satz ohne Wdh. zeigt „–“

## Entscheidungen

1. **Reiter in der Adresse** (`?reiter=`), nicht als eigene Routen: ein Tipp auf „Fortschritt“
   öffnet die Seite wie zuletzt verlassen, die alten Routen werden Umleitungen. Die Abschnitte
   `koerper` und `ziele` entfallen aus `ORIGINS` (Sport ist nicht produktiv).
2. **„Übungen“ ist kein Tab der Handy-Leiste**, aber ein Eintrag der Seitenleiste
   (`SPORT_SECTION_OF_KEY.uebungen = 'katalog'`), damit ein Tipp die Seite wie zuletzt verlassen
   öffnet.
3. **Übungsseite** liegt unter `/sport/uebungen/<id>` im Stapel von „Übungen“; sie gehört zum
   Abschnitt `katalog`. Aus dem Training ist sie hier nicht verlinkt (Trainingsseite gehört 0149;
   OFFEN: Link am Übungskopf, wenn 0149 fertig ist).
4. **Wechsler:** ein Tipp, kein Menü — es gibt nur ein Ziel. Zeichen der anderen App (Haus bzw.
   Hantel). Zuhause am Handy hat im Kopf keinen Platz mehr (Neu, ⊞, Avatar, ggf. Glocke), deshalb dort
   oben auf ⊞ Verwalten; Desktop beider Apps gleich neben dem Namen.
5. **Farbe ohne „Standard“:** gewählt ist die Farbe, die man gerade hat; die automatische Wahl
   bleibt, bis man eine Farbe antippt. Kein Weg zurück zu „automatisch“ (niemand braucht ihn; S-18).
6. **Geräte:** Standard ist die Liste; ohne Foto gilt immer die Liste und der Umschalter fehlt.
   Ersetzt Spec 0145, AC-001 (Kacheln als Standard).
7. **Timer-Seite:** der Pausen-Timer von Hand (0148, Entscheidung 11) bleibt im Timer-Kontext, die
   Seite bietet ohne Lauf aber nur den Zirkel an (S-19). Ersetzt Spec 0131, AC zur leeren Timer-Seite.
8. **Erinnerung** ist ein eigener Abschnitt der Einstellungen (`?abschnitt=erinnerung`), statt
   `koerper`.
9. Ersetzt: Spec 0130 REQ-009 (Verwalten, Übungen/Geräte in den Einstellungen), 0133 REQ-005
   (Körper unter Auswertung bzw. in den Einstellungen), 0137 REQ-011 (Fortschritt unter
   Auswertung), 0138 REQ-012 (Ziele unter Auswertung), 0110 REQ-004 nur ergänzt (Wechsler im Kopf).

## Daten

Keine Schemaänderung. Gelesen wird wie bisher aus dem Cache (Trainings, Übungen, Geräte, Gewicht,
Ziele). Gespeichert auf dem Gerät: die Ansicht der Geräte (`listViews.equipment`, wie bisher).

## Umsetzung

- [x] 1. Core: Abschnitte und Seiten-Parameter (`reiter`, `uebung`, `erinnerung`), Ziele der Glocke,
      Geräte-Ansicht, Übungs-Verlauf, „8 · 8 · 6“ (AC-003, AC-007, AC-012, AC-013, AC-016, AC-022,
      AC-029)
- [x] 2. Navigation, Reiter, Umleitungen, Einstellungen (AC-001–AC-011, AC-017–AC-019)
- [x] 3. Übungsseite (AC-013–AC-015)
- [x] 4. Wechsler (AC-020, AC-021)
- [x] 5. Geräte (AC-022–AC-024), Löschen mit Dialog (AC-025, AC-026), Glocke (AC-027), Timer
      (AC-028)
- [x] 6. e2e `rundgang-sport-0152.spec.ts`; alte e2e angepasst
- [x] 7. Selbsttest Handy (Simulator) und Desktop, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot → grün (Core):** 13 Tests rot vor der Umsetzung (u. a. `exerciseHistory is not a function`,
  Abschnitte `koerper`/`ziele`, Glocken-Ziele, Geräte-Ansicht), danach grün; Core 179 Dateien,
  3643 Tests. UI: `0152 AC-021` (Zubehör neben dem Namen der Seitenleiste) erst rot, dann grün.
- **e2e:** `rundgang-sport-0152.spec.ts` (2 Tests) grün auf Handy und Desktop, hell und dunkel. Er
  entstand nach der Umsetzung und war deshalb nie rot; abgedeckt ist er durch die roten Core-Tests.
  Angepasste Rundgänge grün (Handy): 0132, 0133, 0137, 0138, 0131, 0142, 0145; Desktop: 0133, 0137,
  0138, 0131, 0145. 0140 lief auf dem Handy grün, auf dem Desktop rot nur wegen eines fremden
  geplanten „Krafttraining“ in der gemeinsamen lokalen DB (zwei „Starten“). 0141 AC-007 und 0110
  brauchen den Zuhause-Server und liefen lokal nicht.
- **Selbsttest Simulator (iPhone 18 Pro, Safari):** Gewicht aus „Fortschritt“ mit 2 Tipps (Reiter
  „Körper“, ＋); „Alle Übungen“ → Bankdrücken → Übungsseite mit „‹ Übungen“ und Stift; Einstellungen
  dunkel ohne „Ernährung“, eine „Limette“, kein Tab markiert, „Zu Zuhause“ unten; der Wechsler im Kopf
  öffnet `localhost:8081` (Zuhause lief lokal nicht, deshalb ohne Rückweg geprüft). Gefunden und
  behoben: der Filter „Alle“ stand am Handy über dem Titel und ließ ihn beim Reiterwechsel springen;
  jetzt steht er unter den Reitern.
- `pnpm format && pnpm check` grün, `pnpm build:web` Exit 0.
- OFFEN: Auf der Übungsseite ist am Handy kein Tab markiert (Abschnitt `katalog` hat keinen Tab); in
  der Liste „Übungen“ bleibt „Fortschritt“ markiert.
