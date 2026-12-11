---
status: umgesetzt
datum: 2026-12-11
---

# 0155 — Sport: Review-Fixes Starten, Planen, Heute, gemeinsam

**Quelle:** Review 2 von Sport 2.0 (`tmp/__REVEWS/__0004_sport/REVIEW-2.md`, Abschnitt 4), Befunde
R-01, R-02, R-09, R-12, R-13, R-14, R-20, R-21, R-29 (Teil 1), R-31, R-33, R-36, R-39, R-40;
Enrico 11.12.2026: alles beheben, auch NTH, ohne zweite Review-Runde; R-33: „Gemeinsam“ gibt der
Partnerin immer ihre eigenen letzten Werte. Ziel ist der freigegebene Plan
`tmp/__REVEWS/__0004_sport/PLAN.md`. Baut auf 0148, 0150, 0151. Gesammelt auf `feat/sport-2`.
**Kritischer Pfad:** ja: Sync (Realtime-Signal nach dem Abonnieren), Offline-Warteschlange
(gemeinsam anlegen); keine Migration.

## Ziel

Was Enrico gerade getan hat, zeigt die App auch so an: ein heute gestartetes oder nachgetragenes
Training heißt nie „geplant“ oder „Nicht gemacht“, und das Training von heute steht auf „Heute“
ganz oben. Das Start-Blatt wählt vor, was er meistens will, und zeigt am Desktop „Womit“ ohne
Scrollen. Ein gemeinsames Training erscheint in Listen und Kalender als eines, und Nadja bekommt
dabei immer ihre eigenen Werte. Gelöst, wenn Enrico gestern nachträgt, heute startet, mit Nadja
trainiert und auf Heute, Trainings und Kalender nirgends einen Widerspruch sieht.

## Nicht-Ziele

- Die Trainingsseite selbst, die Mitschrift, „Im Studio“ (0154) und Navigation, Katalog, Dialoge
  (0156). Hier nur die Zeile im Kopf („geplant“), der Tages-Chip und „Nächstes Mal planen“ im ⋯.
- Ein neues Feld im Dokument (etwa „angelegt am“): die Unterscheidung Plan/Nachtrag kommt aus dem
  Tag und der letzten Änderung (Entscheidung 1).
- Eine Dauer, die läuft oder gestoppt wird; die abgeleitete Dauer zählt nur für Woche und Duell.

## Anforderungen

### Was ein Training ist

**REQ-001 — Ein Zustand für die Anzeige.** Jede Liste, der Kalender, der Kopf der Trainingsseite und
der Termin in Zuhause lesen denselben Zustand: „gemacht“ (ein Haken), „heute“ (Tag ist heute, ohne
Haken), „geplant“ (Tag nach heute), „nicht gemacht“ (Tag vorbei, kein Haken, seit seinem Tag nicht
mehr geändert) und „eingetragen“ (Tag vorbei, kein Haken, nach seinem Tag angelegt oder geändert).
Die Regel aus 0148 bleibt: Auswertungen zählen nur Trainings mit Haken. Quelle: R-01. Offline:
offline vollständig.

- AC-001: Angenommen „Training starten“ › „Gestern“ › „Eintragen“ · Wenn ich zurück auf Heute gehe ·
  Dann steht es nicht unter „Nicht gemacht“ und im Kopf der Seite nicht „geplant“
- AC-002: Angenommen ein Training heute ohne Haken · Wenn ich seine Seite, Trainings oder den
  Kalender öffne · Dann steht nirgends „geplant“
- AC-003: Angenommen ein Plan für Di, am Mo angelegt, ohne Haken, heute Do · Dann steht er unter
  „Nicht gemacht“; derselbe Plan am Do umbenannt ist „eingetragen“ und nicht mehr dort
- AC-004: Angenommen ein Plan für morgen · Dann heißt er „geplant“; mit einem Haken von gestern
  heißt ein Training „gemacht“
- AC-005: Angenommen ein Training von heute, gestern oder morgen · Wenn ich seine Seite öffne ·
  Dann zeigt der Tages-Chip „heute · Fr 11.12.“ (bzw. „gestern · …“, „morgen · …“), gleich ob
  geplant oder gemacht; andere Tage nur „Mo 7.12.“

**REQ-002 — Heute zeigt das Training von heute oben.** Ganz oben auf Heute steht „Training heute“
(mehrere: „Trainings heute“) mit allen Trainings der gezeigten Personen von heute; meins hat „Los“,
solange nichts abgehakt ist, sonst „Weiter“, beides öffnet die Seite. Darunter „Nicht gemacht“,
„Als Nächstes“ (ab morgen), „Training starten“, Woche/Duell, „Zuletzt“ (vor heute, ohne nicht
gemachte). Quelle: R-02, PLAN §13. Offline: offline vollständig.

- AC-006: Angenommen ich habe heute „Push“ gestartet und einen Satz abgehakt · Wenn ich Heute öffne ·
  Dann steht „Push“ als erste Karte unter „Training heute“ mit „Weiter“ und nicht unter „Zuletzt“
- AC-007: Angenommen mein Plan für heute ohne Haken · Dann steht er unter „Training heute“ mit
  „Los“; ein Plan für morgen steht unter „Als Nächstes“
- AC-008: Angenommen Nadjas Training von heute und Filter „Alle“ · Dann steht es unter „Training
  heute“ ohne Knopf; mit „Nur ich“ fehlt es

**REQ-003 — Trainings und Kalender nach demselben Zustand.** „Geplant“ in Trainings zeigt nur Tage
nach heute; heute und alles Vergangene stehen in den Monaten, „nicht gemacht“ nur nach REQ-001. Der
Kalender sagt „gemacht“, „heute“, „geplant“, „nicht gemacht“ oder „eingetragen“. Quelle: R-01.
Offline: offline vollständig.

- AC-009: Angenommen ein Training von heute ohne Haken · Wenn ich Trainings öffne · Dann steht es
  im Monat und nicht unter „Geplant“

### Gemeinsam

**REQ-004 — Ein gemeinsames Training ist eine Zeile.** Auf Heute, in Trainings und im Kalender
stehen Trainings einer Gruppe (0143) als eine Zeile: „Push“ mit „Enrico + Nadja“ und je Person
einem Farbpunkt; ist eine Person ausgeblendet (Filter), steht „mit Enrico“. Ein Tipp öffnet mein
Training, sonst das der ersten gezeigten Person. Quelle: R-09 (2, 3). Offline: offline vollständig.

- AC-010: Angenommen Enricos und Nadjas „Push“ in einer Gruppe · Wenn ich Trainings mit „Alle“
  öffne · Dann gibt es eine Zeile „Push“ mit „Enrico + Nadja“
- AC-011: Angenommen dieselbe Gruppe · Wenn Nadja Heute mit „Nur ich“ öffnet · Dann steht bei ihrem
  „Push“ „mit Enrico“
- AC-012: Angenommen dieselbe Gruppe · Wenn ich den Kalender öffne _(Ersetzt durch 0158, AC-007.)_ · Dann steht am Tag eine Zeile
  mit zwei Farbpunkten

**REQ-005 — „Gemeinsam“ gibt jedem seine eigenen Werte.** „Für: Gemeinsam“ im Start-Blatt legt
mein Training an (leer, Kopie oder Vorlage) und nimmt jede andere Person dazu wie „Nadja
dazunehmen“ (0151, REQ-001): dieselben Übungen, je Übung **ihre** Werte vom letzten Mal, ohne
Herkunft (kein „Plan folgt“). Eine Übung, die sie nie gemacht hat, bekommt so viele leere Sätze,
wie der andere **abgehakt** hat (ohne Haken: so viele, wie er hat). Mit einem Plan werden nur die
anderen Personen dazugenommen, nie die des Plans selbst. Quelle: R-33, R-09 (1), R-40. Offline:
offline vollständig.

- AC-013: Angenommen mein letztes Bankdrücken 8 × 60, Nadjas 10 × 30 · Wenn ich „Gemeinsam“ mit
  meinem früheren „Push“ starte · Dann hat Nadja Bankdrücken 10 × 30 offen und kein „copiedFromId“
- AC-014: Angenommen Nadja hat Latzug nie gemacht, ich habe 7 Sätze, 6 abgehakt · Wenn sie
  dazukommt · Dann hat sie Latzug mit 6 leeren Sätzen
- AC-015: Angenommen „Gemeinsam“ mit einem Plan von Nadja · Wenn ich „Öffnen“ tippe · Dann wird
  Nadja nicht zu sich selbst dazugenommen, nur die anderen

### Starten und Planen

**REQ-006 — Vorauswahl im Start-Blatt.** „Womit“ wählt vor: den Plan des Tages, sonst das letzte
Training dieser Sportart, sonst „Leer“. Die Sportart folgt dem Termin, auch ohne eingetragene
Sportart aus seinem Namen („Bouldern“, „Laufen“, „Lauftreff“ …), sonst die zuletzt genutzte.
Sportarten stehen auf jedem Bildschirm als die ersten sechs und „Mehr …“, damit „Womit“ am
Desktop ohne Scrollen sichtbar ist. Quelle: R-13, R-14, PLAN §3. Offline: offline vollständig.

- AC-016: Angenommen kein Plan heute, mein letztes Kraft-Training „Push“ · Wenn ich das Blatt
  öffne · Dann ist „Push“ unter „Womit“ vorgewählt
- AC-017: Angenommen ein Plan heute · Dann ist er vorgewählt; ohne Plan und ohne früheres Training
  „Leer“
- AC-018: Angenommen der Termin „Bouldern“ ohne Sportart · Wenn ich „Training planen“ tippe · Dann
  ist „Bouldern“ vorgewählt; „Kino“ lässt die zuletzt genutzte
- AC-019: Angenommen der Desktop mit 18 Sportarten · Wenn ich das Blatt öffne · Dann stehen sechs
  und „Mehr …“, und „Womit“ ist ohne Scrollen sichtbar

**REQ-007 — Titel nach der Aktion.** Das Blatt heißt „Training starten“, „Training planen“,
„Training eintragen“ oder „Training öffnen“, wie sein Knopf. Quelle: R-20. Offline: —

- AC-020: Angenommen das Blatt · Wenn ich „Morgen“ wähle · Dann heißt es „Training planen“; bei
  „Gestern“ „Training eintragen“

**REQ-008 — „Nächstes Mal planen“ ohne Doppel.** Das Blatt ist klein (Größe s). Kopiert werden je
Übung nur die abgehakten Sätze; eine Übung ohne Haken kommt mit allen Sätzen. Der Knopf am Ende der
Seite steht, sobald das Training gemacht ist; im ⋯ steht der Eintrag nur, solange es den Knopf
nicht gibt. Quelle: R-21, R-29 (1), R-31. Offline: offline vollständig.

- AC-021: Angenommen Bankdrücken mit 6 abgehakten und einem offenen Satz · Wenn ich „Nächstes Mal
  planen“ wähle · Dann hat der Plan 6 offene Sätze
- AC-022: Angenommen ein gemachtes Training · Dann steht „Nächstes Mal planen“ unten und nicht im
  ⋯; bei einem Plan nur im ⋯

### Woche und Duell

**REQ-009 — Trainingszeit ohne Dauer.** Ohne eingetragene Dauer zählt die Zeit vom ersten bis zum
letzten Haken (zwischen 1 min und 4 h, sonst nichts). Steht dabei 0 min, zeigt das Duell keine
Minuten. Das Diagramm zählt zuerst „Trainings“, dann „Minuten“. Quelle: R-12. Offline: offline
vollständig.

- AC-023: Angenommen Haken um 18:02 und 18:47, ohne Dauer · Dann zählt das Training 45 min
- AC-024: Angenommen ein Training per Mitschrift (alle Haken gleichzeitig) ohne Dauer · Dann steht
  im Duell „1 Training“ ohne „0 min“
- AC-025: Angenommen Heute am Desktop · Dann ist im Diagramm „Trainings“ gewählt

### Aufräumen

**REQ-010 — Realtime holt nach dem Abonnieren nach.** Sobald der Kanal eines Haushalts abonniert
ist (auch nach einer Wiederverbindung), gleicht das Gerät einmal ab, damit eine Änderung zwischen
Laden und Abonnieren nicht bis zum nächsten Intervall fehlt. Quelle: R-39 (wackeliger e2e 0143).
Offline: —

- AC-026: Angenommen der Kanal meldet „SUBSCRIBED“ · Dann löst das ein Signal aus; andere
  Zustände nicht

**REQ-011 — Ungenutzter Parameter weg.** `alle` des Kalenders entfällt. Quelle: R-36. Offline: —

## Entscheidungen

1. **Plan oder Nachtrag aus dem Dokument:** Ein vergangenes Training ohne Haken ist „nicht
   gemacht“, wenn seine letzte Änderung (`editedAt`, Kalendertag des Geräts) nicht nach seinem Tag
   liegt, sonst „eingetragen“. So braucht es kein neues Feld und keine Migration. Wer einen
   verpassten Plan später ändert (statt verschieben oder löschen), macht ihn zum Nachtrag.
2. **„Heute“ statt „läuft“:** Im Trainingsbuch läuft nichts (PLAN §1); der Abschnitt heißt
   „Training heute“, der Knopf „Los“/„Weiter“ sagt, ob schon etwas abgehakt ist.
3. **„Womit“-Zeile eines Plans von heute** heißt „Heute: Push“ statt „Heute geplant: Push“, an
   einem vergangenen Tag „Am Do 10.12.: Push“; nur ein Tag nach heute sagt „geplant“. „An diesem
   Tag“ zeigt die Hälfte der anderen an einer dort angebotenen Gruppe nicht noch einmal.
4. **„Gemeinsam“ ohne „Plan folgt“:** `planTraining` verliert `alsoFor`; die anderen kommen über
   `addTrainingPartner`. Ersetzt 0150 REQ-003 („Kopie mit ihren eigenen letzten Werten in einer
   Gruppe“ als Kopie) und 0143 REQ-004 („Auch für Nadja“) im Start-Blatt.
5. **Nie gemachte Übung:** Anzahl der abgehakten Sätze des anderen, ohne Haken alle. Ersetzt 0151
   AC-002, AC-013 („so viele wie beim anderen“).
6. **Gruppenzeile:** führt mein Training, sonst das erste gezeigte; Zustand und Untertitel sind die
   des führenden.
7. **Sportart aus dem Namen:** Wortanfänge, nicht Teilwörter („Tischtennis“ ist nicht „Tennis“),
   dazu die Namen der Sportarten des Haushalts. „McFit“, „Gym“, „Fitness“ gelten als Kraft.
8. **Abgeleitete Dauer** nur für Woche, Duell und Diagramm; die Seite zeigt weiter „Dauer –“.
9. **Sechs Sportarten** wie bisher am Handy (0150, AC-004), jetzt überall.
10. Ersetzt 0150: REQ-009/AC-023 (Nicht gemacht nach Entscheidung 1), REQ-010 (Reihenfolge Heute),
    REQ-011 („Geplant“ ab morgen), Entscheidung 1 (Vorauswahl), REQ-001 („höchstens sechs“ nur
    am Handy); 0137 REQ-005 („Minuten“ zuerst).

## Daten

- Keine Schemaänderung. Gemeinsam anlegen: mein Training und je Person ein Dokument über
  `save_workout` (Warteschlange, ADR-0024), wie „Nadja dazunehmen“.
- Kalender-Parameter `alle` entfällt (nur Adresse, keine Daten).

## Risiken

| Risiko                                                                    | Gegenmaßnahme                                                                                        | Test                              |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------- |
| Ein echter Nachtrag wird als „nicht gemacht“ angeboten und gelöscht       | Zustand nach Entscheidung 1; „Löschen“ bleibt mit Dialog                                             | Vitest AC-001, AC-003             |
| „Gemeinsam“ schreibt ein Training für eine Person außerhalb oder für sich | `addTrainingPartner` prüft Mitgliedschaft und Person vor der Warteschlange; Plan-Person übersprungen | api AC-015, bestehend 0151 AC-005 |
| Halb angelegt: meins steht, ihres scheitert                               | erst prüfen (Mitglieder), dann meins, dann ihres; ihres ist ein eigenes Dokument und offline gültig  | api AC-013                        |
| Signal-Schleife oder zu viele Abgleiche durch „SUBSCRIBED“                | ein Signal je Abonnement (entprellt wie jedes Signal), Fehlerzustände lösen nichts aus               | Vitest AC-026                     |
| Fremder Haushalt / abgemeldet                                             | unverändert: `save_workout` und RLS prüfen Mitgliedschaft                                            | pgTAP der Trainings (bestehend)   |

## Umsetzung

- [x] 1. Core: `workoutPhase`, Labels, `missedPlans`, `upcomingWorkouts` ab morgen, `todayWorkouts`,
      `dayPlans`, Tages-Chip (AC-001–AC-009)
- [x] 2. Core: Gruppenzeilen `togetherRows` (AC-010–AC-012), nie gemachte Übung (AC-014),
      `defaultStartChoice`, `sportKeysFromText` (AC-016–AC-018), `nextTimeExercises` (AC-021),
      `trainingSeconds` und Messgrößen (AC-023–AC-025)
- [x] 3. Api: `planTraining` ohne `alsoFor`, `addEveryoneToTraining`; Realtime-Signal nach
      „SUBSCRIBED“ (AC-013, AC-015, AC-026)
- [x] 4. App: Heute, Trainings, Kalender, Zeile, Start-Blatt, Nächstes Mal, Duell, Diagramm,
      Termin (AC-001–AC-025); `alle` entfernt (REQ-011)
- [x] 5. e2e `rundgang-sport-0155.spec.ts`; betroffene e2e angepasst
- [x] 6. Selbsttest Handy (Simulator) und Desktop, hell und dunkel, gemeinsam mit zwei Sitzungen
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot zuerst:** Core 16 rote Tests (phase, start, together, progress, calendar-link,
  workout-labels; `tmp/0155/red-core.txt`), dazu `url-params` (`alle`); Api 5 rote Tests
  (`addEveryoneToTraining` fehlte, kein Status-Callback beim Abonnieren).
- **Grün:** `pnpm check` (Core 3707, Api 1467, UI 2373 Tests; Abdeckung Core 96,9 %, Api 93,5 %),
  Api-Backend-Tests gegen die lokale DB (`commands-start`, `commands-together`,
  `commands-plan-training`, `transport-supabase`: 90 grün), `pnpm build:web` Exit 0.
- **e2e** (eigener Server, ohne DB-Reset): `rundgang-sport-0155` Desktop und Handy grün (zwei
  Sitzungen Enrico + Nadja). Angepasst: `0136` („heute“ statt „geplant“, Filter mit „mit Nadja“),
  `0137` (Diagramm „Trainings“ zuerst, abgeleitete Minuten), `0140` (Training von heute unter
  „Training heute“ und im Monat), `0143` („heute“, „Gemeinsam“ ohne „Plan folgt“), `0150` („Nicht
  gemacht“ nur mit Änderung vor dem Tag, „Los“ unter „Training heute“), `0152` („Leer“ bei
  vorgewähltem Plan). Sport-e2e (ohne 0110/0111, die einen zweiten Server brauchen) Desktop 43 grün, Handy 45 grün; rot nur: Zuhause-Tests auf dem Sport-Server (0136 AC-019, 0141 AC-007), `tab-trainings` am Desktop (0131, schon vorher), 0145 Geräte-Bildgröße (0156), 0132 „Letztes Mal“ durch geteilte Testdaten. Nach dem Rebase auf 0156: 0136, 0150, 0152, 0155 Handy grün, Desktop bis auf 0155 (Lauf auf Anweisung abgebrochen, vorher grün). Danach keine e2e mehr (Regel: e2e nur zum Release).
- **Selbsttest:** iPhone-Simulator (iPhone 18 Pro) hell und dunkel: Heute mit „Trainings heute“,
  Gruppenzeile „Enrico (Test) + Nadja (Test) · heute“ mit zwei Punkten, Trainings, Kalender
  („heute“, zwei Ringe), Start-Blatt (sechs Sportarten und „Mehr …“). Desktop (Playwright) hell und
  dunkel: Heute, Trainings, Kalender, Start-Blatt. Bilder in `tmp/0155/shots/`.
- **Sicherheit:** `/security-check` über den Diff (Api, URL-Parameter): keine Befunde.
