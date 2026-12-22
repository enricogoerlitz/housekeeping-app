---
status: umgesetzt
datum: 2026-12-22
---

# 0206 — Abwechseln mit Gewicht

**Quelle:** Wunsch von Enrico (22.12.): „… dass jemand zweimal dran ist und dann der nächste einmal
oder dreimal dran ist und der nächste einmal, sodass man sich bei sehr nervigen Aufgaben, dass da
ein Fokus gesetzt ist auf eine Person, aber man sich trotzdem in gewisser Weise so ein bisschen
abwechselt.“ **Kritischer Pfad:** nein (keine Migration, kein neuer Schreibweg; die Buchung nutzt
das bestehende `complete_chore`).

## Ziel

Bei „Abwechselnd“ kann eine Person mehrere Male hintereinander dran sein, bevor die nächste
drankommt, z. B. Enrico zweimal, dann Nadja einmal. So trägt bei einer nervigen Aufgabe eine
Person mehr, und trotzdem wechselt man sich ab. Man sieht an der Aufgabe, wer dran ist und das
wievielte Mal („1 von 2“).

## Nicht-Ziele

- Kein automatischer Ausgleich nach Aufwand und keine Fairness-Rechnung über Aufgaben hinweg.
- Keine Änderung an Statistiken je Person und an Mitteilungen („du bist dran“ bleibt, wie es ist).
- Der KI-Agent stellt keine Durchgänge ein (Entscheidung 8).

## Anforderungen

### Einstellen

**REQ-001 — Durchgänge je Person.** Im Aufgabenfenster unter „Zuständigkeit · Abwechselnd“ stellt
man je Person der Reihenfolge ein, wie oft sie hintereinander dran ist (1–9, Standard 1); darunter
steht die Zusammenfassung „Enrico 2×, dann Nadja 1×“. Quelle: Enrico 22.12. Offline: offline
lesend (Speichern braucht Netz wie jede Änderung einer Aufgabe).

- AC-001: Angenommen „Neue Aufgabe“ mit „Abwechselnd“ · Wenn ich nichts an den Durchgängen ändere ·
  Dann steht bei jeder Person „1×“ Und die Zusammenfassung „Enrico 1×, dann Nadja 1×“
- AC-002: Angenommen „Bad putzen“ ist abwechselnd · Wenn ich bei Enrico zweimal „mehr“ tippe und
  speichere · Dann steht „Enrico 3×, dann Nadja 1×“ Und beim nächsten Öffnen zeigt Enrico „3×“
- AC-003: Angenommen Enrico steht auf „9×“ · Dann ist „mehr“ gesperrt; bei „1×“ ist „weniger“
  gesperrt
- AC-004: Angenommen ein gespeicherter Wert 0, 12, 2.5 oder Text · Wenn die App ihn liest · Dann
  zählt er als 1×, 9×, 2× bzw. 1×
- AC-005: Angenommen drei Mitglieder mit Enrico 3×, Nadja 1×, Ole 2× · Dann lautet die
  Zusammenfassung „Enrico 3×, dann Nadja 1×, dann Ole 2×“

### Wer als Nächstes dran ist

**REQ-002 — Dran bleibt, bis die Durchgänge erledigt sind.** Nach „erledigt“ von Person P zählt die
App die Erledigungen dieser Aufgabe am Ende des Verlaufs, die P hintereinander gemacht hat, die neue
eingeschlossen; ist die Zahl kleiner als Ps Durchgänge, bleibt P dran, sonst kommt die nächste
Person der Reihenfolge. Quelle: Enrico 22.12. Offline: offline lesend.

- AC-006: Angenommen Enrico 2×, Nadja 1×, Enrico dran, Verlauf leer · Wenn Enrico abhakt · Dann ist
  Enrico wieder dran
- AC-007: Angenommen dieselbe Aufgabe, Enrico hat sie einmal erledigt · Wenn Enrico abhakt · Dann
  ist Nadja dran; hakt Nadja ab, ist Enrico dran
- AC-008: Angenommen Enrico hat einmal erledigt, danach wurde einmal übersprungen · Wenn Enrico
  abhakt · Dann ist Nadja dran (Übersprungen zählt nicht und unterbricht nicht)
- AC-009: Angenommen Enrico hat einmal erledigt, danach hat Ole (nicht in der Reihenfolge)
  erledigt · Wenn Enrico abhakt · Dann ist Nadja dran (Helfende zählen nicht und unterbrechen
  nicht); Oles Erledigung lässt die Person, die dran ist, stehen
- AC-010: Angenommen Enrico 2× und alle Durchgänge 1× (oder keine Angabe) · Dann wechselt es wie
  bisher nach jeder Erledigung
- AC-011: Angenommen Enrico hat einmal erledigt und ist dran · Wenn ich seine Erledigung zurücknehme
  · Dann ist wieder der Stand davor (Enrico, „1 von 2“), weil der Eintrag weg ist
- AC-012: Angenommen Enrico hat einmal erledigt (Enrico 2×) · Wenn „Erledigt von“ dieses Eintrags
  auf Nadja wechselt · Dann rechnet die App vom Stand davor neu: Nadja hat einmal erledigt → Enrico
  ist dran
- AC-013: Angenommen Enrico 3×, Enrico hat einmal erledigt · Wenn jemand die Durchgänge auf 2×
  stellt und Enrico wieder abhakt · Dann ist Nadja dran (bei 3× wäre es wieder Enrico)

**REQ-003 — Die Vorschau rechnet mit.** Der Haushalt-Streifen im Kalender rechnet für spätere
Termine mit den Durchgängen weiter (Enrico, Enrico, Nadja, …). Quelle: folgt aus REQ-002.
Offline: offline vollständig (nur gerechnet).

- AC-014: Angenommen wöchentlich Mo, Enrico 2×, Nadja 1×, Enrico dran, Verlauf leer · Dann zeigen
  die nächsten drei Montage Enrico, Enrico, Nadja

### Anzeige

**REQ-004 — „1 von 2“ an der Aufgabe.** Wo steht, wer dran ist, steht bei mehr als einem Durchgang
die Stelle dazu: im geöffneten Fenster „abwechselnd, dran: Enrico (1 von 2)“, in den Zeilen der
Aufgaben-Liste (auch „Diese Woche“) und auf Heute „1 von 2“ neben dem Bild, vorgelesen „dran:
Enrico (1 von 2)“. Quelle: Enrico 22.12. Offline: offline vollständig (aus dem Cache).

- AC-015: Angenommen Enrico 2×, Enrico dran, Verlauf leer · Dann steht „dran: Enrico (1 von 2)“;
  nach einer Erledigung von Enrico „dran: Enrico (2 von 2)“
- AC-016: Angenommen Nadja 1× ist dran · Dann steht „dran: Nadja“ ohne Stelle
- AC-017: Angenommen Enrico 2× ist dran, aber auf Reise, Nadja vertritt · Dann steht „dran: Nadja
  (für Enrico, unterwegs)“ ohne Stelle
- AC-018: Angenommen Enrico hat schon zweimal erledigt und ist trotzdem dran (von Hand gewählt) ·
  Dann steht „(2 von 2)“, nie mehr als die Durchgänge

## Entscheidungen

1. Durchgänge je Person der Reihenfolge, Standard 1, 1–9, unter „Wie oft hintereinander“ je Person
   ein Stepper „− Enrico 2× +“ (wie „jede Woche“); darunter „Enrico 2×, dann Nadja 1×, dann wieder
   von vorn.“ statt des alten Hinweises. Gilt für beliebig viele Personen.
2. Gespeichert in `chores.assignment` (Typ `rotating`) als `turns: {"<memberId>": 2}`; fehlt eine
   Person, gilt 1, Einträge mit 1 werden nicht gespeichert. Die Prüfung `chores_assignment_valid`
   erlaubt weitere Schlüssel (≤ 2000 Byte reichen für 20 Personen), der Server liest nur `type`
   und `memberIds`: **keine Migration**.
3. Keine neue Spalte für den Stand: wer dran ist, folgt aus dem Verlauf (`chore_events`, auf dem
   Gerät). Gezählt wird in Buchungsreihenfolge wie `latestBookedEvent`.
4. „Übersprungen“ und Erledigungen von Personen außerhalb der Reihenfolge zählen nicht und
   unterbrechen die Serie nicht (AC-008, AC-009); so verliert niemand einen Durchgang, weil
   jemand ausgeholfen hat. Helfende lassen die Person, die dran ist, stehen (wie bisher).
5. Wer außer der Reihe erledigt (z. B. Enrico, obwohl Nadja dran ist), wird gezählt wie sonst:
   unter seinen Durchgängen bleibt er dran. Das folgt der bisherigen Regel „dran ist, wer nach der
   Person kommt, die zuletzt erledigt hat“.
6. Durchgänge ändern gilt ab dann (AC-013); Zurücknehmen und „Erledigt von“ rechnen vom Verlauf aus
   neu, ohne gespeicherten Zähler.
7. Anzeige „(1 von 2)“ nur bei mehr als einem Durchgang und nur, wenn die Person selbst dran ist
   (nicht bei einer Vertretung); die Stelle ist nie größer als die Durchgänge (AC-018). Mitteilungen
   bleiben unverändert.
8. Der KI-Agent kennt die Durchgänge nicht: setzt er „abwechselnd“ neu, gelten wieder 1× je
   Person. Folgt nur, wenn Enrico es möchte.

## Daten

Gelesen: `chores`, `chore_events` (Cache). Geschrieben: `chores.assignment` mit optionalem
`turns` über den bestehenden Weg (`apply_changes` insert/patch), `next_assignee_id` über
`complete_chore` wie bisher. Keine Schema-Änderung, keine neuen personenbezogenen Daten.

## Umsetzung

- [x] 1. core: `Assignment.turns`, `rotationTurns`, `turnsSummary`, `choreDoneRun`,
      `nextAssignee` mit Serie, `completionOutcome`/`reassignOutcome` mit Verlauf (AC-004 bis AC-013)
- [x] 2. core: Vorschau in `householdRow` (AC-014), `choreTurnPosition`, `choreTurnText` und
      `choreTurnLabel` mit Stelle, `choreTurnPlace` für die Zeilen (AC-015 bis AC-018)
- [x] 3. core: Formular `ChoreDraft.turns`, `choreFieldsOf` (AC-001, AC-002, AC-005)
- [x] 4. api: `bookLocally` gibt den Verlauf mit; `reassignChoreEvent` hatte ihn schon
- [x] 5. app: Stepper je Person in „Abwechselnd“ (AC-001 bis AC-003), „1 von 2“ in Zeilen und
      Fenster (AC-015, AC-016)
- [x] 6. Selbst geprüft: Handy (iPhone 15 WebKit, Pixel 7) und Desktop, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check` grün

### Nachweis

- Rot zuerst: `tmp/feature-0206/red/core-chore-turns.log` (14 von 23 rot),
  `core-turn-place.log`, `api-commands-chores.log` (Buchung ohne Verlauf: Enrico statt Nadja).
- Grün: `packages/core/src/chore-turns.test.ts` (24 Tests, AC-001 bis AC-018),
  `packages/api/src/commands-chores.backend.test.ts` („spec 0206“), `pnpm format:check && pnpm check`.
- Selbst geklickt (Dev-Server, Playwright, 22.12.): Desktop 1440 hell/dunkel, iPhone 15 (WebKit)
  und Pixel 7 hell/dunkel. Aufgabe „F0206 Bad putzen“ angelegt, Nadja 3×: Zeile „1 von 3“, Fenster
  „dran: Nadja (1 von 3)“; nach „Erledigt“ von Nadja „2 von 3“ (Liste „Alle“, Fenster,
  Vorlesetext); Eintrag entfernt → Übersicht „Zu tun“ wieder „1 von 3“ (AC-011); bei Vertretung
  keine Stelle (AC-017). Testaufgabe danach gelöscht.
