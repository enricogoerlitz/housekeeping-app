---
status: freigegeben
datum: 2027-01-02
---

# 0239 — „Serie löschen“ lässt vergangene Termine stehen

**Quelle:** Enrico, 02.01.2027: „ab jetzt sollte die Serie gelöscht sein und nicht die historischen
Einträge“ (Takumi Nine 3, jeden Samstagmittag). **Kritischer Pfad:** ja: Löschen.

## Ziel

Wer eine laufende Serie löscht, will sie ab jetzt nicht mehr im Kalender haben. Was war, bleibt
stehen: die vergangenen Termine samt Notizen und Trainings.

## Nicht-Ziele

- Keine Auswahl „mit oder ohne Vergangenheit“ im Fenster.
- Löschen eines Restaurants, Rezepts oder einer Aktivität bleibt, wie es ist (Spec 0041,
  Entscheidung 9; Spec 0070): seine Serien gehen mit, „Rückgängig“ bringt sie zurück.

## Anforderungen

**REQ-001 — Ab heute löschen.** „Serie löschen“ nimmt alle Termine ab heute weg und lässt die davor
stehen. Offline: nur online, wie bisher.

- AC-001: Angenommen eine wöchentliche Serie seit vier Wochen · Wenn ich sie lösche · Dann stehen die
  vergangenen Termine mit Notiz weiter im Kalender und ab heute steht keiner mehr, auch nicht auf dem
  zweiten Gerät
- AC-002: Angenommen abgesagte und verschobene Termine · Wenn ich die Serie lösche · Dann bleibt ein
  abgesagter vergangener Termin abgesagt, ein auf einen vergangenen Tag vorgezogener Termin bleibt
  stehen, und ein auf heute oder später verschobener verschwindet
- AC-003: Angenommen eine Serie ohne vergangenen Termin · Wenn ich sie lösche · Dann ist sie ganz weg,
  samt Ausnahmen und Notizen
- AC-004: Angenommen eine Serie ohne Termin ab heute · Wenn ich an einem vergangenen Termin „Serie
  löschen“ wähle · Dann nennt die Frage die vergangenen Termine, und erst nach „Löschen“ sind sie weg
- AC-005: Angenommen geplante Trainings an der Serie · Wenn ich sie lösche · Dann fragt das Fenster nur
  nach denen, deren Termin verschwindet

**REQ-002 — Die Frage sagt, was passiert.** Offline: entfällt.

- AC-006: Angenommen eine laufende Serie mit Vergangenheit · Wenn ich „Serie löschen“ wähle · Dann
  steht dort „Ab heute verschwinden alle Termine aus dem Kalender. Vergangene bleiben.“

## Entscheidungen

1. Ersetzt Spec 0041 („Serie löschen“ nahm auch vergangene Termine weg). Gleiche Grenze wie „Serie
   bearbeiten“ (Spec 0041, AC-009): der Termin von heute zählt als künftig.
2. Technisch endet die Serie (`endsOn`), statt gelöscht zu werden. Nur ein vorgezogener Termin, dessen
   eigener Tag noch kommt, verschiebt das Ende bis dorthin; die übrigen Tage bis dahin sind abgesagt.
3. Eine versehentlich angelegte Serie lässt sich ganz entfernen: nach dem ersten Löschen an einem
   vergangenen Termin noch einmal „Serie löschen“ (AC-004).

## Daten

Geschrieben: `activity_series.ends_on`, `activity_series_exceptions`; gelöscht nur Ausnahmen und
Notizen nach dem Ende. Keine Schema-Änderung, keine neuen Rechte (RLS unverändert).

## Risiken

| Risiko                                           | Gegenmaßnahme                                       | Test                              |
| ------------------------------------------------ | --------------------------------------------------- | --------------------------------- |
| Vergangenes geht doch verloren                   | Plan als reine Funktion, Vergleich vorher/nachher   | `planSeriesEnd` AC-001, AC-002    |
| Es bleiben Termine ab heute stehen               | derselbe Vergleich ab heute                         | `planSeriesEnd` AC-001, AC-002    |
| Mehr Zeilen als geplant werden gelöscht          | `maxDeletes` genau nach Plan                        | `commands-activity-series` AC-001 |
| Fremder Haushalt, abgemeldet, abgelehntes Ändern | unverändert: RLS und Rücknahme abgelehnter Schritte | pgTAP und Tests von `store`       |

## Umsetzung

- [ ] 1. `planSeriesEnd` in core (AC-001 bis AC-005)
- [ ] 2. `deleteActivitySeries` nach dem Plan (AC-001 bis AC-004)
- [ ] 3. Frage im Fenster (AC-004 bis AC-006)
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, selbst durchgeklickt
