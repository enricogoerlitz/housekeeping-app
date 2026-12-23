---
status: umgesetzt
datum: 2026-12-23
---

# 0235 — Sport: Vorlage auf mehrere Tage einplanen

**Quelle:** Sport-Test „Kraft“ vom 23.12.2026 (`tmp/sport-3/test/kraft.md`, Lücke L5); Enrico, 23.12.2026: Ja zu
„mehrere Tage im Kalender antippen, alle werden auf einmal angelegt“. Baut auf 0142, 0150, 0158, 0201, 0229.
**Kritischer Pfad:** ja: Offline-Warteschlange der Trainings und Löschen („Rückgängig“); keine Migration.

## Ziel

Enrico plant einmal im Monat voraus: Vorlage A montags und freitags, B mittwochs, vier Wochen lang. Heute sind das
zwölfmal dasselbe Blatt. Künftig tippt er dort, wo er einen Tag wählt, auf „Mehrere Tage“, tippt Montag und Freitag
an, wählt „4 Wochen“ und plant. Vorher sieht er je Tag, welcher Termin genutzt oder angelegt wird. Ein einzelner Tag
geht so schnell wie bisher.

## Nicht-Ziele

- Ein eigener Bereich für Trainingspläne, wechselnde Folgen (A/B/A) in einem Schritt, eine Serie von Trainings.
- Automatisches Steigern und Pläne, die sich nach dazwischen Geschafftem richten.
- Mehrere Tage nachtragen, und Trainings ohne Termin für mehrere Tage (ohne Netz).

## Anforderungen

### Tage wählen

**REQ-001 — „Mehrere Tage“ im Blatt.** „Training starten/planen“ (auch über „Einplanen“ an einer Vorlage), „Nächstes
Mal planen“ und „Für … kopieren“ haben neben „Datum …“ den Chip „Mehrere Tage“. Er öffnet im selben Blatt einen Monat
mit den Terminen und Trainings der Tage; ein Tipp wählt einen Tag, noch einer nimmt ihn weg. Offline: offline lesend.

- AC-001: Angenommen „Einplanen“ an einer Vorlage · Wenn ich nichts am Tag ändere und „Planen“ tippe · Dann ist es
  derselbe eine Tag mit gleich vielen Tipps wie bisher
- AC-002: Angenommen „Mehrere Tage“ · Wenn ich Mo 4.1. und Fr 8.1. antippe, blättere und Mo 1.2. antippe · Dann sind
  drei Tage gewählt und der Knopf heißt „3 planen“
- AC-003: Angenommen ein nur vorgeschlagener Tag · Wenn ich „Mehrere Tage“ tippe · Dann ist noch kein Tag gewählt;
  hatte ich den Tag selbst gewählt, ist er dabei
- AC-004: Angenommen der Monat · Dann sind Tage vor heute und nach einem Jahr grau, Tage mit einem Termin oder
  Training tragen Punkte, und die Vorlesehilfe nennt sie
- AC-005: Angenommen 40 gewählte Tage · Wenn ich noch einen antippe oder eine Wiederholung darüber hinausginge · Dann
  ändert sich nichts und da steht „Höchstens 40 Tage auf einmal“

**REQ-002 — Wochen wiederholen.** Unter dem Monat steht „Wiederholen: Nein · 2 Wochen · 4 Wochen · 8
Wochen“. Die Tage der ersten Woche sind das Muster. Offline: offline lesend.

- AC-006: Angenommen Mo 4.1. und Fr 8.1. · Wenn ich „4 Wochen“ wähle · Dann sind es 8 Tage, montags und freitags bis
  Fr 29.1.
- AC-007: Angenommen AC-006 · Wenn ich Mo 18.1. antippe · Dann fehlt nur dieser Tag; wenn ich Mi 6.1. antippe, kommen
  vier Mittwoche dazu; wenn ich Sa 23.1. antippe, kommt nur dieser dazu
- AC-008: Angenommen AC-007 · Wenn ich „Nein“ und wieder „4 Wochen“ wähle · Dann ist die Auswahl dieselbe

### Vorher sehen

**REQ-003 — Je Tag steht da, was passiert.** Unter „Termine“ steht je Tag eine Zeile: „nutzt Gym 18:00“, „neuer
Termin Gym 18:00“ oder „steht schon im Plan“. Der Termin folgt den Regeln von 0158/0229. Ein Tipp auf die Zeile
ändert den Termin oder die Uhrzeit oder lässt den Tag weg. Offline: siehe REQ-006.

- AC-009: Angenommen Mo 4.1. hat „Gym 18:00“, Fr 8.1. nichts · Dann steht „nutzt Gym 18:00“ und „neuer Termin Gym“
- AC-010: Angenommen das letzte „Gym“ an einem Freitag begann um 17:00, das letzte an einem Montag um 18:00 · Dann
  bekommen neue Termine freitags 17:00 und montags 18:00, mittwochs die Zeit des jüngsten
- AC-011: Angenommen zwei passende Termine an einem Tag · Dann steht „Wähl einen Termin“ und „Planen“ ist aus, bis ich
  einen wähle oder den Tag weglasse
- AC-012: Angenommen eine Person hat an einem gewählten Tag schon ein Training gleicher Sportart mit diesem Namen ·
  Dann steht „steht schon im Plan“, es entsteht kein zweites und der Tag zählt nicht mit
- AC-013: Angenommen neue Termine · Wenn ich Aktivität oder Uhrzeit für alle ändere · Dann gilt es für alle neuen
  Termine außer Tagen, deren Zeit ich einzeln geändert habe
- AC-014: Angenommen ein Termin verschwindet, während das Blatt offen ist · Dann zeigt der Tag „neuer Termin“

### Planen

**REQ-004 — Alles auf einmal, mit einem „Rückgängig“.** „8 planen“ legt erst alle neuen Termine in einem Schritt an,
dann je Tag und Person den Plan mit genau den Werten, die ein einzelner bekäme. Das Blatt schließt, die Seite bleibt.
Offline: neue Termine nur online, die Trainings über die Warteschlange.

- AC-015: Angenommen AC-006 mit Vorlage A · Wenn ich plane · Dann gibt es 8 Pläne mit den Sätzen der Vorlage, jeder an
  einem Termin seines Tages Und ein Hinweis „A: 8 Tage geplant“ mit „Rückgängig“
- AC-016: Angenommen „Gemeinsam“ · Dann hat jeder Tag ein Paar mit je eigenen Werten, neue Termine haben beide „dabei“
  Und der Hinweis sagt „auch für Nadja“; habe ich den Plan an einem Tag schon, kommt dort nur Nadja dazu
- AC-017: Angenommen AC-015 · Wenn ich „Rückgängig“ tippe · Dann sind alle Pläne und die neuen Termine weg, genutzte
  Termine bleiben
- AC-018: Angenommen AC-015 und Nadja hat inzwischen einen der Pläne geändert, verschoben oder trainiert · Wenn ich
  „Rückgängig“ tippe · Dann bleibt dieser mit seinem Termin Und ein Hinweis sagt es
- AC-019: Angenommen „Nächstes Mal planen“ an einem gemeinsamen Training oder „Für mich kopieren“ · Wenn ich mehrere
  Tage plane · Dann bekommt jeder Tag dieselben Kopien wie ein einzelner
- AC-020: Angenommen Übungen mit Werten · Dann sagt das Blatt „Alle Tage bekommen die Werte von jetzt. …“, weil spätere
  Pläne nicht mitsteigen

**REQ-005 — Teilweise gescheitert heißt: sagen und wiederholen.** Offline: nur online.

- AC-021: Angenommen der Server lehnt die neuen Termine ab · Dann ist nichts geplant, das Blatt bleibt offen und nennt
  den Grund
- AC-022: Angenommen einzelne Tage gehen nicht (ihr Termin ist weg) · Dann bleiben nur sie gewählt, da steht „6 Tage
  geplant. Es fehlen: Mo 18.1., Fr 22.1.“ Und nochmal „Planen“ legt nur sie an; „Rückgängig“ nimmt danach alles zurück
- AC-023: Angenommen die Verbindung bricht beim Speichern ab, das Angelegte kam aber an · Dann entstehen nach dem
  Abgleich die Pläne an genau diesen Terminen, keiner doppelt
- AC-024: Angenommen ein doppelter Tipp auf „Planen“, oder die App ging nach den Terminen zu · Wenn ich wieder plane ·
  Dann werden die vorhandenen Termine und Pläne genutzt, nichts entsteht doppelt
- AC-025: Angenommen eine unbekannte Person, ein Tag vor heute oder nach einem Jahr, mehr als 40 Tage · Dann wird
  nichts angelegt; wechselt während des Speicherns der Haushalt, entsteht kein Training im anderen

**REQ-006 — Ohne Netz.** Tage mit einem passenden Termin lassen sich planen. Für die anderen steht „braucht Netz für
einen neuen Termin“ und „Planen“ ist aus, bis man sie weglässt; ein Knopf lässt alle auf einmal weg. Offline: das ist
die Offline-Regel.

- AC-026: Angenommen kein Netz, drei Tage mit „Gym“, fünf ohne · Wenn ich „5 Tage weglassen“ und „3 planen“ tippe ·
  Dann stehen drei Pläne da und werden später gesendet
- AC-028: Angenommen Nadjas Änderung aus AC-018 ist auf meinem Gerät noch nicht angekommen · Wenn ich „Rückgängig“
  tippe · Dann holt es erst den neuesten Stand; geht das nicht, bleibt alles stehen, mit „Nochmal“
- AC-029: Angenommen das Training, das ich kopiere, ist inzwischen gelöscht · Dann entsteht auch kein Termin
- AC-030: Angenommen ich schließe das Blatt, während es plant, und ein Tag geht nicht · Dann nennt der Hinweis die
  fehlenden Tage und hat „Rückgängig“
- AC-027: Angenommen AC-015, dann kein Netz · Wenn ich „Rückgängig“ tippe · Dann bleibt alles und der Hinweis sagt,
  dass es Netz braucht

## Entscheidungen

1. **Im selben Blatt, kein neues Fenster:** Für, Womit, Name und Termin gelten für alle Tage; ein zweites Fenster
   wiederholte sie. Der Chip steht neben „Datum …“, der Weg für einen Tag ist unverändert.
2. **Muster und Ausnahmen statt einer Regel „jeden Montag“:** Man tippt die erste Woche an und sagt, wie lange. Das
   deckt Mo + Fr in einem Schritt. Ein Tipp in der ersten Woche ändert das Muster, ein späterer nur diesen Tag.
3. **Gewohnte Zeit** eines neuen Termins ist die des jüngsten Termins derselben Aktivität am selben Wochentag, sonst
   des jüngsten überhaupt; ohne Vorgänger ohne Uhrzeit, wie bisher. Für einen einzelnen Tag bleibt es wie bisher leer.
4. **Ein Tag, der den Plan schon hat, wird übersprungen** (gleiche Person, Sportart, Name). Das macht das Wiederholen
   sicher. Wer am selben Tag zweimal dasselbe will, plant das zweite einzeln.
5. **Alle neuen Termine in einem Aufruf** (`apply_changes`, eine Transaktion), danach die Trainings: Scheitert er, ist
   nichts angelegt. Ein Training je Aufruf wie immer; ein abgelehntes bleibt als „Nicht gespeichert“ stehen (0111).
6. **Spätere Pläne steigen nicht mit.** Eine Regel dafür gibt es nicht; beim Training zeigt „Zuletzt“, was dazwischen
   geschafft wurde (0231). Das Blatt sagt es.
7. **40 Tage** auf einmal: fünfmal pro Woche für acht Wochen; darüber ist es eher ein Versehen.
8. **Ohne Netz kein „Ohne Termin“ für viele Tage** (anders als 0229, REQ-006, für einen): Acht Pläne ohne Termin hieße
   achtmal nachträglich einen wählen.
9. **Danach bleibt man, wo man ist**, statt einer Trainingsseite: Es gibt nicht die eine, und Vorlage B liegt nebenan.
10. **Eine neu angelegte Aktivität bleibt beim „Rückgängig“**, wie ein neuer Artikel.
11. **Ein gemeinsames Training am genutzten Termin zählt als „steht schon“** (0230, REQ-001): kein zweites Paar. Vor
    dem Anlegen holt „Gemeinsam“ den neuesten Stand, falls Nadja im selben Augenblick plant.
12. **Beim Kopieren mehrerer Tage** entfällt „Gemeinsam trainieren“; das geht nur am Tag des Originals.
13. **Der Hinweis steht 10 statt 5 Sekunden:** Bei so vielen Einträgen will man kurz in den Monat schauen.
14. **Geht ein Tag nur halb, wird er ganz zurückgenommen**, Plan und neuer Termin; „fehlt“ heißt: nichts davon ist da.

## Daten

Geschrieben: `activities` (neu, falls gewählt), `meal_plan_entries` (neu, in einem Aufruf), `workouts` (je Tag und
Person, Warteschlange). Gelöscht nur beim „Rückgängig“: was dieser Schritt anlegte und niemand änderte. Keine
Schema-Änderung, kein `CACHE_VERSION`-Sprung, keine neuen personenbezogenen Daten.

## Risiken

| Risiko                                                       | Gegenmaßnahme                                                                 | Test                        |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------- | --------------------------- |
| Termine ohne Trainings (abgebrochen)                         | Trainings lokal gleich danach; Wiederholen nutzt die Termine                  | `commands-plan-days` AC-024 |
| Doppelte Termine oder Pläne nach Netzfehler                  | Antwort des Abgleichs abwarten; vorhandene Pläne überspringen, auch im Befehl | `commands-plan-days` AC-023 |
| „Rückgängig“ löscht fremde Arbeit                            | `changedSince`, `delete_planned_workout`; Termin nur, wenn nichts dranhängt   | `commands-plan-days` AC-018 |
| Fremde Person, fremder Haushalt, Haushaltswechsel dazwischen | Prüfung vor dem ersten Schreiben und nach dem Warten; RLS unverändert         | `commands-plan-days` AC-025 |
| Versehentlich sehr viele Einträge im gemeinsamen Kalender    | Grenze 40 in Blatt und Befehl, Vorschau, ein „Rückgängig“                     | `plan-days`, `commands-…`   |
| Ohne Netz oder abgemeldet                                    | `OfflineError` vor jeder Änderung, wenn ein neuer Termin nötig ist            | `commands-plan-days` AC-026 |

**Security-Check** (`security-auditor` über den Diff, 23.12.2026): 0 kritisch, 0 hoch, 2 mittel, 2 niedrig, 1 Hinweis,
alle behoben: „Rückgängig“ entschied nach dem Stand des Geräts (AC-028), gelöschte Quellen hinterließen leere Termine
(AC-029, Entscheidung 14), Schließen während des Planens (AC-030), Reihenfolge beim Lösen mehrerer Partner,
Personenwechsel beim Warten. Bleibt: Ohne Netz geplante Tage nimmt „Rückgängig“ ohne Netz nach dem Stand des Geräts
zurück; der Server behält dabei, was schon trainiert ist (0229, Entscheidung 15).

## Umsetzung

- [x] 1. Core: Tage wählen und wiederholen, Zeile je Tag, gewohnte Zeit, Texte (AC-002, AC-005 bis AC-012, AC-014)
- [x] 2. Api: alles anlegen, teilweise scheitern, „Rückgängig“ (AC-015 bis AC-019, AC-021 bis AC-027)
- [x] 3. Ui: `MonthCalendar` mit mehreren Tagen und Punkten (AC-002, AC-004)
- [x] 4. App: Chip, Monat, Zeilen in den drei Blättern (AC-001, AC-003, AC-013, AC-020)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, `/security-check`, drei Geräte hell und dunkel

## Nachweis

- Rot zuerst (Logs in `tmp/sport-3/fix-0235/red/`): Api 19 von 20 gegen einen leeren Befehl, nach dem Security-Check 12
  von 24, Kalender 1 von 13; im Core nur, weil das Modul fehlte. Danach grün: Core 17, Api 24, Kalender 13.
- Browser gegen die lokale Datenbank (`s2.cjs`: Vorlagen, Gemeinsam, „Rückgängig“; `s3.cjs`: ein Tag, Fehler, Zeiten,
  Wahl, nächstes Mal, Kopieren, ohne Netz):

| Gerät                    | Vorlagen | Übriges        |
| ------------------------ | -------- | -------------- |
| iPhone 15 (WebKit), hell | 15/15    | 18/18          |
| Pixel 7                  | 15/15    | 18/18 (dunkel) |
| Desktop 1280             | –        | 18/18          |

- Bilder angesehen: iPhone 15, Pixel 7, 360 px und Desktop, hell und dunkel.
- **Tipps** für A (Mo, Fr) und B (Mi), vier Wochen, ab der jeweiligen Vorlage: 7 + 6 = 13, darin je einer zum
  Weiterblättern. Ein einzelner Tag: 2 wie bisher.
- Nur mit Tests geprüft: AC-018, AC-022 bis AC-025, AC-028, AC-029; AC-030 nur gelesen.
- Sicherheitsprüfung vor dem Release (23.12.): „Rückgängig“ ließ ab 21 neuen Terminen alle Termine stehen, weil der
  Server je Aufruf höchstens 20 löscht. Jetzt in Blöcken, und eine Ablehnung führt zu „Nochmal“ (AC-017, mit 20, 21 und
  40 Tagen geprüft).
