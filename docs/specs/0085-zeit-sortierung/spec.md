---
status: freigegeben # entwurf | freigegeben | umgesetzt | verworfen
datum: 2026-12-05
---

# 0085 — Einträge nach Uhrzeit sortieren

**Quelle:** Wunsch Enrico, 05.12.2026 („Wenn bei Planungsitems Zeiten angegeben sind, sollte nach den
Zeiten in der Kategorie (vormittags, mittags, abends) sortiert werden! Im Kalender, sowie in der
Übersicht!“). **Kritischer Pfad:** nein (reine Anzeigereihenfolge, kein Schema, keine Sync-Änderung).

## Ziel

Innerhalb einer Tageszeit (Vormittag, Mittag, Abend …) stehen Einträge mit Uhrzeit nach dieser
Uhrzeit aufsteigend, überall wo Einträge eines Tages gelistet werden: Kalender (Woche, Tagesfenster,
Monat) und Übersicht.

## Nicht-Ziele

- Die Tageszeiten selbst und ihre Reihenfolge bleiben; es wird nie über Tageszeiten hinweg nach Uhrzeit
  sortiert.
- Keine neue Einstellung, kein neues Feld. Die Kachel der Desktop-Monatsansicht (`tileEntry`, „wichtigster
  Eintrag“) und das Vorgemerkt-Fach ohne Tag behalten ihre Regeln.

## Ist-Stand

`compareInSlot` (`packages/core/src/meal-plan.ts`) ordnet innerhalb einer Tageszeit nach Art
(Aktivitäten, Rezepte/Text/Reste, Restaurants), dann `sort`, dann Id. `entriesForDay` (Kalender-Daten,
Übersicht) und `orderSlotEntries` (Tagesfenster) nutzen sie; Uhrzeiten (`startsAt`, nur Restaurant und
Aktivität, auch Termine einer Serie) spielen keine Rolle.

## Anforderungen

**REQ-001 — Uhrzeit ordnet innerhalb der Tageszeit.** Einträge einer Tageszeit mit `startsAt` stehen
aufsteigend nach der Uhrzeit. Eine zentrale Funktion in `packages/core` (`compareInSlot`) gilt für Woche,
Tagesfenster, Monat und Übersicht. Quelle: Enrico. Offline: wie bisher aus dem Cache.

- AC-001: Angenommen zwei Aktivitäten am Abend, 19:30 und 18:00 · Dann steht 18:00 vor 19:30
- AC-002: Angenommen ein Restaurant 17:00 und eine Aktivität 19:00 in derselben Tageszeit · Dann steht
  das Restaurant vor der Aktivität (Uhrzeit schlägt Art)
- AC-003: Angenommen ein Termin einer Serie mit Uhrzeit 18:30 und eine Einzel-Aktivität 18:00 · Dann
  steht die Einzel-Aktivität vor dem Termin
- AC-004: Angenommen eine Uhrzeit liegt außerhalb ihrer Tageszeit (Mittag, 08:00) · Dann bleibt der
  Eintrag in der Tageszeit Mittag und ist dort nach Uhrzeit eingeordnet

**REQ-002 — Ohne Uhrzeit hinten.** Einträge ohne Uhrzeit stehen nach allen mit Uhrzeit derselben
Tageszeit, untereinander in der bisherigen Reihenfolge (Art, `sort`, Id). Gleiche Uhrzeit: bisherige
Reihenfolge (Art, `sort`, Id), damit jedes Gerät dieselbe Reihenfolge zeigt.

- AC-005: Angenommen ein Rezept, eine Aktivität ohne Uhrzeit und ein Restaurant 20:00 am Abend · Dann
  steht das Restaurant zuerst, danach Aktivität, Rezept (bisherige Reihenfolge)
- AC-006: Angenommen ohne jede Uhrzeit · Dann ist die Reihenfolge unverändert wie vor dieser Spec
- AC-007: Angenommen zwei Einträge mit gleicher Uhrzeit · Dann entscheiden Art, `sort`, Id, auf jedem
  Gerät gleich

**REQ-003 — Überall gleich.** Kalender-Woche, Tagesfenster und Übersicht zeigen dieselbe Reihenfolge.

- AC-008: Angenommen zwei Aktivitäten mit Uhrzeit am selben Tag, die spätere zuerst hinzugefügt · Dann
  stehen sie im Kalender (Woche) und in der Übersicht nach Uhrzeit (e2e `rundgang-sortierung-zeit-0085`)

## Entscheidungen

1. **Einträge ohne Uhrzeit nach den datierten** (Empfehlung angenommen): „ohne Zeit“ heißt „irgendwann
   in der Tageszeit“; so stehen feste Termine oben und bisherige Listen bleiben sonst unverändert.
2. **Über Mitternacht / ganztägig:** Es gibt keine Endzeit und keinen Ganztags-Eintrag; ein Eintrag
   gehört dem Tag und der Tageszeit, die er trägt. Reisen und Urlaub sind Streifen, keine Einträge.
3. **Uhrzeit außerhalb der Tageszeit** bleibt in ihrer Tageszeit (kein Umsortieren über Tageszeiten).
4. Vergleich als Text (`HH:MM`, immer zweistellig).

## Umsetzung

- [x] 1. Test zuerst, rot gezeigt (`meal-plan-time.test.ts`, AC-001–AC-007)
- [x] 2. `compareInSlot` um die Uhrzeit erweitern
- [x] 3. e2e `rundgang-sortierung-zeit-0085` (AC-008), eigener Haushalt, räumt auf
- [x] 4. Selbst testen: e2e am Dev-Server, Desktop 1440x900 und Handy 390x844
- [x] Nachweis

## Nachweis

Kern-Test erst rot (3 von 7), dann grün (2719 grün). e2e `rundgang-sortierung-zeit-0085` am Dev-Server (Port 8092) erst rot, dann grün, Desktop und Handy-Viewport. Die Änderung ist reine Reihenfolge ohne eigenes Aussehen; hell/dunkel nicht gesondert fotografiert. Am iPhone noch ansehen: Abend mit Restaurant 18:00 und Aktivität 19:30.
