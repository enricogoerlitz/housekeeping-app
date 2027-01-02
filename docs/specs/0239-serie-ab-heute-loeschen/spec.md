---
status: umgesetzt
datum: 2027-01-02
---

# 0239 — Serien: löschen ab heute, Restaurant, Aktivität oder Rezept ab einem Termin ändern

**Quelle:** Enrico, 02.01.2027: „ab jetzt sollte die Serie gelöscht sein und nicht die historischen
Einträge“ (Takumi Nine 3, jeden Samstagmittag). **Kritischer Pfad:** ja: Löschen.

## Ziel

Wer eine laufende Serie löscht, will sie ab jetzt nicht mehr im Kalender haben. Was war, bleibt
stehen: die vergangenen Termine samt Notizen und Trainings. Zieht ein Restaurant um („von Takumi 1
bald auf Takumi 2“), ändert man es an der Serie ab dem gewählten Termin, statt sie neu anzulegen.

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

**REQ-003 — Womit es weitergeht, ab einem Termin.** In „Serie bearbeiten“ lässt sich das Restaurant,
die Aktivität oder das Rezept tauschen, und die Änderungen gelten auf Wunsch erst ab dem geöffneten
Termin. Quelle: Enrico, 02.01.2027. Offline: nur online, wie „Serie bearbeiten“.

- AC-007: Angenommen „Takumi 1“ jeden Samstag und der Termin in drei Wochen ist offen · Wenn ich in
  „Serie bearbeiten“ „Takumi 2“ wähle und speichere · Dann steht ab diesem Termin „Takumi 2“, in den
  Wochen davor und in der Vergangenheit „Takumi 1“, und ein Hinweis nennt den Tag
- AC-008: Angenommen derselbe Termin · Wenn ich „Ab heute“ wähle · Dann gilt die Änderung ab heute,
  Vergangenes bleibt
- AC-009: Angenommen es gibt vor dem geöffneten Termin keinen anderen ab heute · Dann fehlt die Wahl,
  und es gilt ab heute wie bisher
- AC-010: Angenommen eine Serie, die noch nicht begonnen hat · Wenn ich das Restaurant tausche · Dann
  trägt die ganze Serie das neue, samt Ausnahmen und Notizen
- AC-011: Angenommen „Einmalig“ ist gewählt · Wenn ich dazu das Restaurant tausche · Dann trägt der
  Einzeltermin das neue
- AC-012: Angenommen eine Serie mit Restaurant · Dann lassen sich nur Restaurants wählen; ein Wechsel
  der Art wird abgelehnt

## Entscheidungen

1. Ersetzt Spec 0041 („Serie löschen“ nahm auch vergangene Termine weg). Gleiche Grenze wie „Serie
   bearbeiten“ (Spec 0041, AC-009): der Termin von heute zählt als künftig.
2. Technisch endet die Serie (`endsOn`), statt gelöscht zu werden. Nur ein vorgezogener Termin, dessen
   eigener Tag noch kommt, verschiebt das Ende bis dorthin; die übrigen Tage bis dahin sind abgesagt.
3. Eine versehentlich angelegte Serie lässt sich ganz entfernen: nach dem ersten Löschen an einem
   vergangenen Termin noch einmal „Serie löschen“ (AC-004).
4. „Gilt“ steht auf „Ab diesem Termin“, wenn die Wahl erscheint: man hat ihn ja geöffnet. Sie gilt für
   alle Felder im Fenster, nicht nur für das Restaurant (erweitert Spec 0041, AC-009).
5. Die Serie behält in der Datenbank ihr Ziel; ein neues Ziel ist immer eine neue Serie. So braucht es
   keine Migration, und die Historie kann nicht kippen.
6. Nach einer Änderung sind es zwei Serien. „Serie löschen“ trifft die des geöffneten Termins; die
   andere bleibt (vergangen oder ab dem späteren Termin).
7. Ein auf einen vergangenen Tag vorgezogener Termin bleibt auch beim Ändern, wie er war: Die alte Serie
   endet dann erst an seinem eigentlichen Tag, die übrigen Tage bis dahin sind in ihr abgesagt.
8. Neues anlegen geht in der Suche nicht; fehlt das Restaurant, legt man es zuerst an.

## Daten

Geschrieben: `activity_series.ends_on`, `activity_series_exceptions`; gelöscht nur Ausnahmen und
Notizen nach dem Ende. Keine Schema-Änderung, keine neuen Rechte (RLS unverändert).

## Risiken

| Risiko                                              | Gegenmaßnahme                                       | Test                              |
| --------------------------------------------------- | --------------------------------------------------- | --------------------------------- |
| Vergangenes geht doch verloren                      | Plan als reine Funktion, Vergleich vorher/nachher   | `planSeriesEnd` AC-001, AC-002    |
| Es bleiben Termine ab heute stehen                  | derselbe Vergleich ab heute                         | `planSeriesEnd` AC-001, AC-002    |
| Serie endet anderswo, während die Frage offen steht | Bestätigtes „ab heute“ löscht nie Vergangenes       | `commands-activity-series` AC-001 |
| Anderswo gelöschte Serie lebt wieder auf            | Änderung an der alten Zeile geht dem Tausch voraus  | `commands-activity-series` AC-010 |
| Mehr Zeilen als geplant werden gelöscht             | `maxDeletes` genau nach Plan                        | `commands-activity-series` AC-001 |
| Fremder Haushalt, abgemeldet, abgelehntes Ändern    | unverändert: RLS und Rücknahme abgelehnter Schritte | pgTAP und Tests von `store`       |

## Umsetzung

- [x] 1. `planSeriesEnd` in core (AC-001 bis AC-005)
- [x] 2. `deleteActivitySeries` nach dem Plan (AC-001 bis AC-004)
- [x] 3. Frage im Fenster (AC-004 bis AC-006)
- [x] 4. Ziel und Beginn in `planSeriesEdit`, `editActivitySeries`, `singleFromSeries` (AC-007 bis AC-012)
- [x] 5. Feld und „Gilt“ im Fenster (AC-007 bis AC-009)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, selbst durchgeklickt

## Nachweis

- **Sicherheitsprüfung** des Diffs: kein Zugriff über Haushalte hinweg; drei Funde (zwei mittel, einer niedrig) behoben,
  siehe Entscheidung 7 und „Risiken“.
- **Tests:** `activity-series.test.ts`, `commands-activity-series.backend.test.ts`, `commands-0229.backend.test.ts`,
  `visits.integration.test.ts`; neue Tests zuerst rot gezeigt. Browser-Test `rundgang-serie-bearbeiten-0126.spec.ts` auf
  Handy- und Desktop-Breite: Ziel ab einem späteren Termin ändern, Früheres bleibt, Serie ab heute löschen.
- **Beim vollen Browser-Lauf am 02.01.2027 gefunden und behoben** (`switchView`, Regeln aus Spec 0010): In der Woche über
  Neujahr öffnete „Jahr“ das alte Jahr. Jetzt zählt das Jahr von heute, wenn heute in der gezeigten Woche liegt.
