---
status: umgesetzt
datum: 2026-12-23
---

# 0223 — Gemeinsames Training: Sätze gehen nicht verloren

**Quelle:** SA11-01 und SA11-12 (`tmp/ux-review-11/sport-ablaeufe.md`), von Enrico am 23.12.2026
freigegeben, Details frei. **Kritischer Pfad:** ja: Sync, Offline-Warteschlange, Migration.

## Ziel

Wer zusammen trainiert, trägt auch für den anderen ein. Hat Nadja ohne Netz einen Satz eingetragen
und Enrico inzwischen einen anderen Satz in Nadjas Training geändert, stehen danach beide da, auf
beiden Geräten. Nur wenn beide denselben Satz geändert haben, gilt der spätere, und das Gerät, dessen
Eingabe ersetzt wurde, sagt es. Mit nur einem Gerät ändert sich nichts.

## Nicht-Ziele

- Kein gemeinsames Dokument für zwei Personen: jede Person behält ihr eigenes Training (Spec 0143).
- Kein Zusammenführen innerhalb eines Satzes (10 × 25 gegen 12 × 20 ergibt nie 12 × 25).
- Kein Fenster „Welche Fassung soll gelten?“ und kein Verlauf der ersetzten Werte.
- Vorlagen, Ziele und Kataloge bleiben, wie sie sind; ebenso `delete_workout`.

## Schon erledigt

- SA11-12, offene Satz-Maske: Sie folgt dem gespeicherten Satz und sagt „Nadja hat den Satz gerade
  gespeichert …“ (Spec 0201, REQ-005, `followSetSheet`). Hier bleibt nur „Training bearbeiten“ (REQ-004).

## Anforderungen

**REQ-001 — Unabhängige Änderungen bleiben alle.** Sätze, Übungen, Routen und Felder, die
verschiedene Geräte an demselben Training geändert haben, stehen nach dem Abgleich alle im Training.
Offline: offline vollständig (zusammengeführt wird beim Senden).

- AC-001: Angenommen Nadja hat ohne Netz Bankdrücken Satz 1 auf 11 × 32,5 geändert und Enrico danach
  online ihre Kniebeuge auf 12 × 45 · Wenn Nadja wieder Netz hat · Dann stehen auf beiden Geräten
  11 × 32,5 und 12 × 45 Und kein Hinweis über eine verlorene Änderung erscheint
- AC-002: Angenommen beide hängen je einen Satz an dieselbe Übung · Wenn beide gesendet haben · Dann
  hat die Übung beide Sätze, der zuerst gespeicherte steht vorn
- AC-003: Angenommen Nadja ändert ohne Netz die Notiz und Enrico Name und Dauer · Wenn Nadja sendet
  · Dann gelten alle drei
- AC-004: Angenommen Enrico verschiebt eine Übung und Nadja trägt ohne Netz einen Satz ein · Wenn
  Nadja sendet · Dann gelten Enricos Reihenfolge und Nadjas Satz
- AC-005: Angenommen beliebige Folgen von Änderungen auf zwei oder drei Geräten · Wenn alle gesendet
  und abgeglichen haben · Dann zeigen alle dasselbe Training Und nichts, was nur ein Gerät ergänzt
  oder geändert hat, fehlt

- AC-021: Angenommen Nadja kommt wieder ins Netz und trägt sofort weitere Sätze ein, während die erste
  Änderung noch gesendet oder zusammengeführt wird, auch mit einem Neuladen dazwischen · Wenn alles
  gesendet ist · Dann stehen Enricos und alle ihre Sätze da, ohne Hinweis

**REQ-002 — Derselbe Satz: der spätere gilt, und es wird gesagt.** Offline: offline vollständig.

- AC-006: Angenommen Nadja hat um 10:00 ohne Netz Satz 1 geändert, Enrico denselben um 10:05 · Wenn
  Nadja sendet · Dann gilt Enricos Satz, Nadjas übrige Änderungen sind gespeichert Und ihr Gerät sagt
  „„F0223 Kraft“: Kniebeuge, Satz 1 wurde inzwischen anders geändert – deine Änderung dort gilt nicht,
  alles andere ist gespeichert.“
- AC-007: Angenommen Enrico hat Satz 1 um 10:00 geändert, Nadja denselben ohne Netz um 10:05 · Wenn
  Nadja sendet · Dann gilt Nadjas Satz Und Enricos Gerät sagt denselben Hinweis beim nächsten Abgleich,
  mit „„F0223 Kraft“ von Nadja: …“, Nadjas Gerät sagt nichts
- AC-008: Angenommen beide haben denselben Satz gleich geändert (auch: beide abgehakt) · Wenn
  gesendet wird · Dann erscheint kein Hinweis
- AC-009: Angenommen Enrico löscht einen Satz, den Nadja ohne Netz geändert hat (oder umgekehrt) ·
  Wenn beide gesendet haben · Dann bleibt der geänderte Satz Und das Gerät, das gelöscht hatte, sagt
  den Hinweis; ebenso bei Übungen und Routen
- AC-010: Angenommen Nadja hat Satz 1 um 10:00 und Satz 2 um 10:10 ohne Netz geändert, Enrico Satz 1
  um 10:05 · Wenn Nadja sendet · Dann gilt Enricos Satz 1 und Nadjas Satz 2 (die Zeit je Satz zählt)

**REQ-003 — Löschen, Rückgängig und ein einzelnes Gerät bleiben wie bisher.** Offline: offline
vollständig.

- AC-011: Angenommen Enrico hat Nadjas Training gelöscht · Wenn Nadja ihre Änderung sendet · Dann
  bleibt es gelöscht mit dem Hinweis aus Spec 0201, AC-001
- AC-012: Angenommen ein Training wird ohne Netz geändert, gelöscht und mit „Rückgängig“
  zurückgeholt, während Enrico einen anderen Satz ändert · Wenn gesendet wird · Dann stehen beide
  Änderungen da
- AC-013: Angenommen die Antwort des Servers ging verloren und die Person entfernt danach einen
  gerade ergänzten Satz · Wenn erneut gesendet wird · Dann ist der Satz weg und kein Hinweis erscheint
- AC-014: Angenommen ein wartender Eintrag und ein Neuladen ohne Netz · Wenn das Netz zurück ist ·
  Dann wird zusammengeführt wie ohne Neuladen
- AC-015: Angenommen die Uhr eines Geräts geht vor oder nach · Wenn beide verschiedene Sätze ändern ·
  Dann bleiben beide

**REQ-004 — „Training bearbeiten“ überschreibt nur, was getippt wurde (gleiche Ursache wie
SA11-12).** Offline: offline vollständig.

- AC-016: Angenommen „Training bearbeiten“ ist bei Enrico offen und Nadja ändert die Notiz · Wenn
  Enrico nur den Namen ändert und speichert · Dann gelten sein Name und ihre Notiz

**REQ-005 — Bestand und Fehlerwege.** Offline: offline vollständig.

- AC-017: Angenommen eine App-Version ohne diese Spec oder ein schon wartender Eintrag ohne Basis ·
  Wenn gesendet wird · Dann gilt die bisherige Regel: der später geänderte Stand als Ganzes, sonst
  der Hinweis aus Spec 0201, AC-002
- AC-018: Angenommen das zusammengeführte Training ist ungültig (z. B. 51 Sätze) oder der Server lehnt
  es ab · Wenn gesendet wird · Dann bleibt die eigene Fassung auf dem Gerät als „Nicht gespeichert“,
  auf dem Server bleibt der Stand der anderen
- AC-019: Angenommen das Training wird bei jedem Versuch wieder geändert · Wenn fünf Versuche nicht
  reichen · Dann bleibt es als „Nicht gespeichert“ auf dem Gerät Und die Warteschlange läuft weiter
- AC-020: Angenommen fremder Haushalt, abgemeldet, ungültiges Dokument, ungültige Basis oder eine
  ausgetretene Person · Wenn `save_workout` mit Basis gerufen wird · Dann lehnt es ab wie ohne Basis

## Entscheidungen

1. **Basis im Dokument, nicht als Parameter:** `save_workout` liest den Schlüssel
   `base_edited_at` in `p_workout`. Die Signatur bleibt, eine alte Funktion überliest den Schlüssel,
   eine alte App schickt ihn nicht. Ein vierter Parameter hätte zwei Überladungen (mehrdeutig für
   PostgREST) oder ein Löschen der laufenden Funktion verlangt. Schlüssel fehlt = bisherige Regel;
   `null` = „kein Training auf dem Server erwartet“.
2. **Kennzeichen ist `edited_at`, nicht `updated_at`:** Bilder der Mitschrift, ein gelöschter Termin
   oder ein Austritt ändern `updated_at`, aber nicht das Dokument. Passt die Basis, speichert der
   Server unabhängig von der Uhr des Geräts und setzt `edited_at` immer später als bisher.
3. **Der fremde Stand kommt aus dem normalen Abgleich** (`pullFresh`), nicht über einen neuen
   Lesezugriff. Gelingt der Abgleich nicht, wartet der Eintrag wie bei fehlendem Netz.
4. **Kleinste Einheit:** ein Satz, eine Route, je Feld des Trainings (Tag und Termin zusammen), je Feld
   einer Übung (Übung, Name und Art zusammen), je Wert der Strecke. Ob `doneAt` um Sekunden abweicht,
   ist kein Unterschied; abgehakt oder offen schon.
5. **Geändert schlägt gelöscht** bei Satz, Route und Übung, unabhängig von der Zeit, damit nichts
   Eingetragenes verschwindet. Eine so behaltene Übung behält alle ihre Sätze.
6. **„Später“:** Das Gerät merkt sich je Satz und Feld die Zeit der eigenen Änderung (`times`); vom
   Stand auf dem Server ist nur die Zeit des ganzen Dokuments bekannt. Bei gleicher Zeit gilt der Server.
   Im Zweifel gewinnt damit der Server-Stand, denn das zusammenführende Gerät kann es sagen.
7. **Hinweis auf dem anderen Gerät:** Setzt sich beim Zusammenführen die eigene Fassung durch, bekommt
   der Satz (die Route, die Übung) den Vermerk `overrode` = „Person Zeitpunkt“ des ersetzten Stands.
   Sieht ein Gerät dieser Person den Vermerk beim Abgleich neu, zeigt es den Hinweis. Ohne neue Spalte,
   übersteht einen App-Neustart, alte Versionen behalten den Schlüssel. Ein normales Ändern des
   Partners (er sah meinen Wert) löst bewusst keinen Hinweis aus: das passiert beim gemeinsamen
   Eintragen ständig. Grenze: Bei Feldern des Trainings (Name, Notiz, Dauer, Tag, Strecke) und bei der
   Reihenfolge gibt es den Hinweis nur auf dem zusammenführenden Gerät. Bei drei Geräten nennt der Vermerk die
   Person, die zuletzt gespeichert hat; war der ersetzte Satz von jemand anderem, hört der es nicht.
8. **Verlorene Antworten:** Der Eintrag merkt sich, welche Fassungen vielleicht schon angekommen sind
   (`maybeSent`, höchstens die letzten 10). Sie zählen wie die Basis, sonst käme ein selbst entfernter
   Satz nach einer verlorenen Antwort als „fremde Ergänzung“ zurück. Grenze: Haben beide Übungen verschoben,
   einer dazu eine gelöscht, und geht die Antwort verloren, kann die Reihenfolge des anderen gelten; Sätze
   und Werte bleiben, alle Geräte zeigen dasselbe.
9. **Fünf Versuche** direkt nacheinander, danach „Nicht gespeichert“ statt endlos zu warten: Der
   Eintrag steht vorn und würde Einkauf und Packen dahinter aufhalten. Jede neue Änderung sendet erneut.
10. **Ein nicht lesbarer Stand** (Übungen einer neueren App-Version, doppelte IDs) wird nicht
    zusammengeführt, sondern bleibt „Nicht gespeichert“.
11. **Zwei Tabs sind zwei Geräte.** Laden beide denselben wartenden Eintrag, ist das zweite Senden ohne
    Wirkung. Entfernt nur einer einen Satz, den der andere noch als Ergänzung sendet, bleibt der Satz.
12. **Kein Zusammenführen in der Anzeige:** Bis zum Senden zeigt das Gerät seine eigene Fassung wie bisher.
13. Ersetzt Spec 0111, AC-018 und AC-019 (Entscheidung „Je Training gewinnt der letzte Stand“) und
    Spec 0201, AC-002 für Einträge mit Basis; für Einträge ohne Basis gelten sie weiter.

14. Der Hinweis nennt die Person, wenn es nicht das eigene Training ist („… von Nadja“): Im gemeinsamen
    Training haben beide dieselben Übungen.
15. „Training bearbeiten“ vergleicht mit dem Stand beim Öffnen; unberührte Felder behalten den
    aktuellen Wert, auch die Sekunden einer Dauer, die das Feld nur in Minuten zeigt.
16. **Als Basis zählt nur ein vom Server bestätigter Stand** (Audit zu PR 558). Eine Änderung während des
    Sendens baut auf einem Stand auf, den der Server vielleicht nie so bekommt, weil er zusammengeführt
    wird. Sie ist als `baseUnconfirmed` markiert: erst nach „genau so gespeichert“ gilt ihre Basis, sonst
    wird vor dem Senden abgeglichen und zusammengeführt. Nur die Zeit zu verschieben reicht bei
    nachgehender Uhr nicht (auch die nächste eigene Änderung liegt dann 1 ms später). Zusätzlich ist ein
    zusammengeführter Stand immer später als beide, damit eine Zeit genau einen Stand meint. Kappt der
    Server eine vorgehende Uhr, passt die Basis nicht, und es wird einmal mehr zusammengeführt.
17. Ein nach dem Neuladen doppelt gespeicherter Eintrag (einer unterwegs, einer wartend) wird beim Lesen
    zu einem. Ein vielleicht schon angekommenes neues Training wird beim Löschen auch auf dem Server
    gelöscht.
18. Ein Dokument ohne Gruppe oder Herkunft sagt darüber nichts (wie im Server); kein Hinweis, wenn der
    geltende Wert der eigenen wartenden Eingabe gleicht. „Keine Strecke“ aus „Training bearbeiten“ gilt nur
    mit einer geänderten Sportart.

## Daten

Migration `20261223061000`: `save_workout` ersetzt (gleiche Signatur, `security invoker`, gleiche
Rechte), keine Spalte, keine Policy. Der wartende Eintrag auf dem Gerät trägt zusätzlich `base`,
`maybeSent` und `times`; `base_edited_at` wird nicht gespeichert. Neuer optionaler Schlüssel `overrode`
(Mitglieds-ID und Zeitpunkt) an Satz, Route oder Übung. Cache-Form unverändert. Löscht jemand sein Konto
(Spec 0222), bleibt in `overrode` am Training der anderen Person nur die ID ohne zugehöriges Profil stehen.

## Risiken

| Risiko                                                 | Gegenmaßnahme                                                       | Test                                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Zusammenführen verliert oder verdoppelt etwas          | reine Funktion in core, Zufallsfolgen mit 2–3 Geräten               | `merge-workout.test.ts` AC-005                                     |
| Zwischen Lesen und Schreiben ändert jemand             | Vergleich mit der Basis im `update` selbst, erneutes Zusammenführen | pgTAP „Basis passt nicht“, `commands-workouts-0223` AC-019         |
| Fremder Haushalt nutzt die Basis zum Lesen/Schreiben   | Mitgliedschaft vor allem anderen, `security invoker`, RLS           | pgTAP AC-020 (fremd, abgemeldet)                                   |
| Ungültige Basis oder ungültiges Dokument               | `invalid_workout`, Prüfung mit Zod vor dem Senden                   | pgTAP AC-020, `commands-workouts-0223` AC-018                      |
| Ausgetretene Person                                    | `workout_member_left` vor dem Vergleich                             | pgTAP AC-020, `commands-workouts-0223` AC-020                      |
| Alte App oder alter Eintrag ohne Basis                 | Schlüssel fehlt = bisherige Regel                                   | pgTAP AC-017, `commands-workouts-0223` AC-017                      |
| Eingabe während des Sendens ersetzt Fremdes            | Basis nur, wenn der Server sie bestätigt hat (16)                   | `commands-workouts-0223` AC-021, Zufallsfolgen während des Sendens |
| Endlosschleife hält die Warteschlange auf              | fünf Versuche, dann abgelehnt                                       | `commands-workouts-0223` AC-019                                    |
| Gelöschtes Training kommt zurück                       | Grabstein-Regel unverändert                                         | pgTAP AC-011, `commands-workouts-0223` AC-011                      |
| Kaputte gespeicherte Basis verwirft den ganzen Eintrag | `base`, `maybeSent`, `times` werden nachsichtig gelesen             | `offline-queue.test.ts`                                            |

**Sicherheits-Check (`/security-check`, 23.12.2026):** eigener Diff gegen Grundregeln und
Zugriffsschutz geprüft, keine Befunde. Geprüft: Mitgliedschaft vor allem anderen, `security invoker` und
RLS unverändert, Rechte der Funktion unverändert (nur `authenticated`), `stale` verrät nur Mitgliedern
etwas, Basis als Zeitstempel geprüft, Protokoll nur mit Fehlercodes, `overrode` nur Vergleich und nie
als HTML, neue Felder der Warteschlange gehen mit dem Abmelden. Hinweis: Ein Mitglied kann den Vermerk
`overrode` selbst setzen und so einen falschen Hinweis auslösen; es kann die Werte ohnehin ändern
(Vertrauensmodell ADR-0011).

## Umsetzung

- [x] 1. Zusammenführen in core mit Zufallstests (AC-001 bis AC-010)
- [x] 2. Warteschlange: `base`, `maybeSent`, `times` (AC-010, AC-012 bis AC-014)
- [x] 3. Migration und pgTAP (AC-011, AC-017, AC-020)
- [x] 4. Engine, Fake-Server, Hinweise (AC-006, AC-007, AC-011 bis AC-020)
- [x] 5. „Training bearbeiten“ (AC-016)
- [x] 6. ADR-0024 Nachtrag, `sync.md`, `31-sync.md`, Glossar
- [x] Nachweis: `pnpm format:check && pnpm check`, `pnpm exec supabase test db`, zwei Browser vorher
      und nachher

## Nachweis

- Rot zuerst: core 1 Datei/6 Tests, Engine 20 von 25, pgTAP 14 von 30 rot; danach alle grün.
- Zufallsfolgen: einmal von Hand 20 000 Paare, 5000 Wiederholungen, 5000 Folgen mit drei Geräten ohne
  Verlust; im Repo laufen 300, 100 und 100 (sonst Zeitlimit auf ausgelasteten Rechnern).
- Zwei Browser (Nadja ohne Netz, Enrico online), SA11-01: vorher 0/2 am Desktop und 0/2 am Telefon,
  nachher 2/2 und 2/2. Sieben Konfliktfälle: 7/7 am Desktop, 7/7 am Telefon; hell und dunkel angesehen.
  „Training bearbeiten“ (AC-016): Desktop 1/1, Telefon 1/1.
- pgTAP: alle `workouts*`-Dateien grün. Die Migration wurde lokal einzeln eingespielt (geteilte
  Datenbank); von null an beweist sie CI.
- Audit zu PR 558 (Eingabe während des Zusammenführens verlor fremde Sätze): rot 7 Engine- und 3
  core-Tests, danach grün. Zufallsfolgen mit Eingaben während des Sendens, drei Geräten, verlorenen
  Antworten und falschen Uhren: vorher Verlust in 15 von 1500, nachher in 0; Vorlage des Audits 3000 von
  3000 grün. Einmal blieb ein Training „Nicht gespeichert“ (fünf Versuche, drei Geräte im selben
  Augenblick, Entscheidung 9), ohne Verlust.
- Zwei Browser nach dem Audit: alle acht Fälle und dreimal „trägt beim Zurückkommen weiter ein“ mit 1,2 s
  Verzögerung je Anfrage: Desktop hell 11/11, Telefon dunkel 11/11; der letzte Fall vorher 0/3.
- Nicht im Browser geprüft: alte App-Version gegen neue Datenbank (AC-017, nur Tests).
