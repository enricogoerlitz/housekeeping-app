---
status: umgesetzt
datum: 2026-12-22
---

# 0211 — Aufgaben aus Review 13

**Quelle:** UX-Review 13, Befunde Z13-01 (`zwei-personen.md`), L13-02, L13-09 (`alltag.md`), D13-05
(`desktop.md`). **Kritischer Pfad:** ja: Schreibweg der Buchungen (`complete_chore`), keine
Migration.

## Ziel

Hat Nadja eine Aufgabe erledigt, während Enrico ihr Fenster offen hat, bucht Enricos „Erledigt“
nicht still den nächsten Termin weg: Das Fenster sagt, dass Nadja schneller war, und erst ein
zweiter Tipp bucht bewusst den nächsten Termin. Eine wegen einer Reise verschobene Aufgabe steht
im Kalender an genau einem Tag, demselben wie in Liste und Fenster. Der Grund einer Verschiebung
nennt die Reise, die den Termin zuletzt verschiebt. Eine pausierte Saisonaufgabe nennt keinen
Termin in der Pause.

## Nicht-Ziele

- Keine Änderung an `complete_chore` auf dem Server: Seine Prüfung ist richtig, sie bekommt nur den
  Stand, den die Person gesehen hat, als sie sich entschied (Entscheidung 1).
- Kein Hinweis in der Liste „Zu tun“: Dort zeigt jede Zeile den aktuellen Stand, ein Tipp gilt ihm.
- „Anstehend“ bleibt, wie Spec 0026, REQ-006 es festlegt (Entscheidung 4).

## Anforderungen

### Zwei Personen

**REQ-001 — Inzwischen gebucht: das Fenster sagt es, „Erledigt“ bucht nicht still weiter
(Z13-01).** Bucht jemand anderes die Aufgabe (erledigt oder übersprungen), während ihr Fenster
offen ist, zeigt das Fenster „Gerade erledigt · von Nadja (10:02)“. „Erledigt“, „Überspringen“ und
„Später“ buchen dann nichts, sondern sagen „Nadja war schneller (10:02)“ (bei einem Überspringen
„Gerade übersprungen · von Nadja (10:02)“); das Fenster bleibt offen und zeigt den neuen Stand. Ein
zweiter Tipp gilt dem neuen Stand. Quelle: Z13-01. Offline: nur online (wie jede Buchung).

- AC-001: Angenommen Enrico hat „Blumen“ (heute fällig) offen · Wenn Nadja sie abhakt und Enricos
  Gerät das synchronisiert hat · Dann zeigt das Fenster „Gerade erledigt · von Nadja (hh:mm)“
- AC-002: Angenommen derselbe Stand · Wenn Enrico „Erledigt“ tippt · Dann wird nichts gebucht Und
  er liest „Nadja war schneller (hh:mm)“ Und der nächste Termin bleibt Di 29.12. Und das Fenster
  bleibt offen
- AC-003: Angenommen Enrico hat nach AC-002 den Hinweis gelesen · Wenn er noch einmal „Erledigt“
  tippt · Dann wird für den nächsten Termin gebucht (bewusster zweiter Schritt)
- AC-004: Angenommen Nadja hat „Blumen“ übersprungen, während Enricos Fenster offen war · Wenn
  Enrico „Überspringen“ oder „Später“ tippt · Dann ändert sich nichts Und er liest „Gerade
  übersprungen · von Nadja (hh:mm)“
- AC-005: Angenommen niemand hat gebucht, seit das Fenster offen ist (auch wenn Nadja ihre Buchung
  zurückgenommen hat) · Wenn Enrico „Erledigt“ tippt · Dann wird gebucht wie bisher
- AC-006: Angenommen Enricos Gerät kennt Nadjas Buchung noch nicht · Wenn er „Erledigt“ tippt ·
  Dann lehnt der Server ab und er liest „Nadja war schneller (hh:mm)“ (unverändert, Spec 0011,
  AC-031)

### Reisen

**REQ-002 — Eine verschobene Wochenaufgabe steht im Kalender an einem Tag (L13-02).** Ist eine
Aufgabe mit festen Wochentagen heute fällig und die zuständige Person heute auf Reise, steht sie im
Kalender an dem Tag, den Liste und Fenster nennen (ihr nächster Wochentag nach der Reise, Spec
0196, REQ-007), und nicht zusätzlich am Tag nach der Reise. Quelle: L13-02. Offline: offline lesend.

- AC-007: Angenommen „Bad putzen“ ist wöchentlich freitags für Enrico, heute Fr 4.12. fällig, und
  Enrico ist Fr 4.12. auf Reise · Dann steht sie im Kalender nur am Fr 11.12. Und das Fenster sagt
  „Nächstes Mal Fr 11.12.“
- AC-008: Angenommen sie ist seit Fr 27.11. überfällig und Enrico ist heute (Fr 4.12.) auf Reise ·
  Dann steht sie im Kalender am Sa 5.12., wie im Fenster (unverändert)
- AC-009: Angenommen eine Aufgabe ohne feste Wochentage („monatlich am 4.“) ist heute fällig und die
  Person heute auf Reise · Dann steht sie morgen im Kalender, wie im Fenster (unverändert)

**REQ-003 — Der Grund nennt die Reise, die zuletzt verschiebt (L13-09).** Überspringt eine Aufgabe
mit festen Wochentagen mehrere Wochentage wegen verschiedener Reisen, nennt der Grund die Reise, die
den letzten übersprungenen Wochentag belegt, und „Zur Reise ›“ öffnet sie. Quelle: L13-09.
Offline: offline lesend.

- AC-010: Angenommen „Bad putzen“ (Fr) ist am Fr 11.12. fällig, Enrico ist 7.–13.12. und 17.–19.12.
  auf Reise · Dann steht sie am Fr 25.12. mit „Verschoben von Fr 11.12.: Enrico ist auf Reise bis
  Sa 19.12.“ Und „Zur Reise ›“ öffnet die zweite Reise
- AC-011: Angenommen nur die erste Reise · Dann bleibt der Grund „… auf Reise bis So 13.12.“
  (unverändert)
- AC-012: Angenommen zwischen den Reisen liegt eine Reise, die keinen Freitag belegt (Di 15.12.) ·
  Dann nennt der Grund sie nicht

### Saison

**REQ-004 — Eine pausierte Saisonaufgabe nennt keinen Termin (D13-05).** Außerhalb ihrer Saison
sagt das Fenster „Pausiert – wieder ab April“ statt „Nächstes Mal …“; „Später“, „Überspringen“ und
„In meinen Kalender“ fehlen, „Erledigt“ bleibt als Nebenknopf. Quelle: D13-05. Offline: offline
lesend.

- AC-013: Angenommen „Balkon gießen“ (etwa alle 3 Tage, April–September) im Dezember · Dann sagt das
  Fenster „Pausiert – wieder ab April“ Und es gibt kein „Später“ und kein „Überspringen“
- AC-014: Angenommen eine Aufgabe Oktober–März im Juni · Dann „Pausiert – wieder ab Oktober“
- AC-015: Angenommen „Balkon gießen“ im Mai · Dann „Nächstes Mal etwa …“ wie bisher

## Entscheidungen

1. Z13-01, Ursache: Die Buchung schickt als „gesehenen Stand“ den Stand des Geräts beim Tippen.
   Nach dem Sync kennt das Gerät Nadjas Buchung, also passt der Stand, und der Server bucht zu
   Recht ein „zweites Mal“. Richtige Schicht: Der Befehl (`completeChore`, `skipChore`,
   `postponeChore`) bekommt die Buchungen, die das Fenster beim Öffnen kannte
   (`seenEntryIds`), und lehnt ab, wenn seitdem eine neue dazukam, bevor etwas gesendet wird. Der
   Server bleibt, wie er ist, und fängt weiter den Fall vor dem Sync (AC-006).
2. „Neu dazugekommen“ heißt: Die zuletzt gebuchte Buchung der Aufgabe war beim Öffnen nicht
   bekannt. Nimmt Nadja ihre Buchung zurück, zählt das nicht (AC-005).
3. Nach der Ablehnung bleibt das Fenster offen und kennt den neuen Stand; ein zweiter Tipp bucht
   bewusst den nächsten Termin (Erwartung im Befund: „bewusster zweiter Schritt“).
4. L13-02, „fehlt unter Anstehend“: Di 29.12. liegt in der nächsten Woche und steht nach Spec 0026,
   REQ-006 nur unter „Alle“. Mit einem Termin überall ist das stimmig; nichts zu bauen.
5. L13-09: Der Grund nennt die letzte Reise, nicht beide (kürzer; die erste ist vorbei, wenn die
   zweite zählt).
6. D13-05: „Erledigt“ bleibt (gießen an einem warmen Wintertag ist erlaubt), als Nebenknopf.

## Daten

Keine Schemaänderung. Gelesen: `chores`, `chore_events`, `trips` aus dem Cache. Geschrieben wie
bisher über `apply_changes` (`complete_chore`) bzw. die Zeile `chores` („Später“).

## Risiken

| Risiko                                                            | Gegenmaßnahme                                                    | Test                                                    |
| ----------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------- |
| Zweite Buchung lässt einen Termin still wegfallen (Z13-01)        | Befehl prüft die beim Öffnen bekannten Buchungen, sendet nichts  | api `AC-002`, `AC-004`                                  |
| Prüfung sperrt eine gültige Buchung (zurückgenommene Buchung)     | Nur eine neue, beim Öffnen unbekannte letzte Buchung zählt       | core `AC-005`, api `AC-005`                             |
| Buchung vor dem Sync wird nicht mehr abgefangen                   | Server-Prüfung `complete_chore` unverändert                      | api `AC-031` (Spec 0011), `AC-006`                      |
| Fremder Haushalt, abgemeldet, ungültige Eingabe                   | Unverändert RLS und `complete_chore`; kein neuer Schreibweg      | pgTAP `complete_chore` (bestehend), api `unknown chore` |
| Fehlerweg: Ablehnung wirft im Fenster und schließt es mit Absturz | Fenster fängt nur `ChoreBookedMeanwhileError`, zeigt den Hinweis | Playwright-Lauf zwei Personen (Nachweis)                |

## Umsetzung

- [x] 1. core: `bookedMeanwhile`, `bookedMeanwhileNotice`, `bookedMeanwhileText` (AC-001, AC-002,
      AC-004, AC-005)
- [x] 2. api: `seenEntryIds` an `completeChore`, `skipChore`, `postponeChore`,
      `ChoreBookedMeanwhileError` (AC-002 bis AC-006)
- [x] 3. app: Aufgabenfenster merkt sich die Buchungen beim Öffnen, zeigt den Hinweis, fängt die
      Ablehnung (AC-001 bis AC-004)
- [x] 4. core: Kalender nimmt für einen heute nicht machbaren Termin den Tag aus
      `scheduledDayAfterTrips` (AC-007 bis AC-009)
- [x] 5. core: `tripReason` vom letzten übersprungenen Wochentag (AC-010 bis AC-012)
- [x] 6. core + app: pausierte Saisonaufgabe (AC-013 bis AC-015)
- [x] Nachweis: `pnpm format:check && pnpm check` grün, `/security-check` über den Diff, Playwright
      zwei Personen, Telefon und Desktop, hell und dunkel

### Nachweis

- Rot zuerst: `tmp/ux-review-13/fix-0211/red/core.log` (7 rot: AC-001/002/004/005, AC-007, AC-010,
  AC-013–015), `red/api.log` (AC-002, AC-004 rot). AC-008, AC-009, AC-011, AC-012 waren schon grün
  und sichern das alte Verhalten.
- `pnpm format:check && pnpm check` grün (20/20 Tasks), Spec 0206 unverändert grün.
- Playwright, Haushalt „Test“ mit `F0211 …`-Daten (danach gelöscht):

| Befund | Stand   | Läufe | Beleg                                                                                                                          |
| ------ | ------- | ----- | ------------------------------------------------------------------------------------------------------------------------------ |
| Z13-01 | behoben | 3/3   | `z01-*` (Desktop hell, iPhone WebKit dunkel, Pixel): Hinweis, „war schneller“, DB 1 Eintrag, 29.12. bleibt; zweiter Tipp bucht |
| L13-02 | behoben | 3/3   | `l02-*-kalender*`: „F0211 Staub“ nicht am Mi 23.12., nur Di 5.1.; Fenster „Nächstes Mal Di 5.1.2027“                           |
| L13-09 | behoben | 3/3   | Fenster: „Verschoben von Di 22.12.: … auf Reise bis Mi 30.12.“ (zweite Reise)                                                  |
| D13-05 | behoben | 3/3   | `l02-*-balkon`: „Pausiert – wieder ab April“, nur „Erledigt“                                                                   |

- `/security-check` über den Diff: keine Befunde. Hinweis: Die neue Prüfung läuft auf dem Gerät und
  ist Bedienkomfort, keine Berechtigung; die maßgebliche Prüfung bleibt `complete_chore` auf dem
  Server (RLS, `seen`-Vergleich, unverändert). Kein neuer Schreibweg, keine neue Eingabe über eine
  Vertrauensgrenze; Namen anderer Mitglieder werden nur als Text gezeigt.
- e2e: keine Anpassung nötig (geprüft: `rundgang-haushalt*`, `rundgang-urlaub-reise-0080`).
