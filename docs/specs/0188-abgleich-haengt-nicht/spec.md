---
status: umgesetzt
datum: 2026-12-22
---

# 0188 — Abgleich bleibt nicht hängen

**Quelle:** UX-Review 9, Befund S9-09 (`tmp/ux-review-9/seiten-chat.md`), offen aus Spec 0183
(Offene Fragen, Option A). Enrico hat den Bau am 22.12.2026 freigegeben. **Kritischer Pfad:** ja:
Sync (Delta-Abgleich, Gerätespeicher, Zeitlimit der Aufrufe).

## Ziel

Im KI-Agenten zeigte „Verlauf“ in Safari „Noch keine Chats“, obwohl der Chat seit Minuten bestand.
Auch neue Aktivitäten fehlten, bis die Seite neu geladen wurde. Ein Abgleich, der nie fertig wird,
darf die App nicht bis zum Neuladen auf altem Stand lassen. Gelöst ist es, wenn der nächste Abgleich
nach einer festen Frist wieder läuft und die neuen Einträge bringt, ohne Neuladen.

## Nicht-Ziele

- Kein Pull beim Öffnen von „Verlauf“ (Spec 0183, Option B). Das hilft nicht, solange der laufende
  Pull hängt.
- Keine Änderung an Schema, `sync_pull` oder Server. Keine neue Cache-Version.
- Keine Reparatur von IndexedDB in Safari. Hängt der Gerätespeicher, bleibt der Stand nur bis zum
  Neuladen im Speicher der Seite.
- Kein sofortiges Wiederholen nach einem Abbruch. Der nächste Auslöser startet den Pull, spätestens
  das Intervall nach 60 s.

## Ursache

- `requestPull` (`engine-pull.ts`) lässt genau einen Pull laufen. Jeder weitere Auslöser
  (Realtime, Intervall, Vordergrund, eigenes Schreiben) wartet auf dessen Promise. Keine Stufe hatte
  ein eigenes Zeitlimit.
- **Belegt mit Tests:** Antwortet `syncPull` oder `storage.setMany` nie, läuft kein späterer Pull
  mehr. `engine.pull()` kehrt nie zurück, neue Chats kommen nicht an (8 von 10 Tests in
  `engine-pull.test.ts` rot, Nachweis).
- **Wo es in Safari hängt, ist nicht nachgestellt.** Zwei Stellen haben kein hartes Limit:
  - Das Schreiben in IndexedDB (`persistCache`). Indiz: In derselben Simulator-Sitzung griff die
    10-s-Notbremse beim Lesen des Caches („Loading the local data failed“, Spec 0093, AC-011).
    IndexedDB hat dort also mindestens 10 s nicht geantwortet.
  - Der Aufruf an Supabase. supabase-js holt vor dem `fetch` die Sitzung (`getSession`). Der
    Abbruch-Timer des Transports (15 s) erreicht nur den `fetch`. Ein Sitzungs-Lock gibt es in
    auth-js 2.119 nicht mehr. Eine Erneuerung des Tokens kann aber 30 s und mehr dauern.

## Anforderungen

**REQ-001 — Hängende Antwort wird aufgegeben.** Antwortet der Server auf einen Pull nicht
innerhalb von 30 s, gilt der Pull als fehlgeschlagen. Der nächste Auslöser startet einen neuen Pull.
Offline: ohne Netz startet kein Pull (unverändert).

- AC-001: Angenommen ein Pull, dessen Antwort nie kommt, und danach ein neuer Chat „R9 was steht
  heute an“ auf dem Server · Wenn 30 s vergangen sind und der nächste Pull angestoßen wird · Dann
  steht der Chat im Verlauf Und der Status ist danach „idle“ (vorher „offline“, Entscheidung 3)
- AC-002: Angenommen ein Pull, dessen Antwort nach 29 s kommt · Wenn sie kommt · Dann wird sie
  angewendet (Spec 0093, AC-012 bleibt)

**REQ-002 — Späte Antworten ändern nichts.** Ein aufgegebener Pull wendet nichts mehr an, auch
wenn seine Antwort später kommt. Der Cursor rückt nicht vor. Offline: unverändert.

- AC-004: Angenommen ein aufgegebener Pull und danach ein Pull, der „Neuer Chat“ bringt · Wenn die
  alte Antwort ohne den Chat noch kommt · Dann bleibt „Neuer Chat“ Und `lastSyncedAt` bleibt
- AC-005: Angenommen ein aufgegebener Pull · Wenn der nächste Pull läuft · Dann fragt er mit
  derselben Anfrage (denselben Cursorn) wie der aufgegebene
- AC-007: Angenommen Nadja hat einen Haushalt verlassen, während ein aufgegebener Pull ihn noch
  enthielt · Wenn dessen Antwort kommt · Dann bleibt der Haushalt weg, im Speicher und auf dem Gerät
- AC-008: Angenommen ein hängender Pull oder ein hängendes Schreiben aufs Gerät · Wenn ich mich
  abmelde und die Antwort bzw. das Schreiben danach fertig wird · Dann steht auf dem Gerät nichts
  (kein `meta`, kein Haushalt)
- AC-012: Angenommen Nadjas Schreiben aufs Gerät hängt, das danach einen verlassenen Haushalt
  löschen würde · Wenn sie sich abmeldet und das nächste Konto den Haushalt speichert · Dann bleibt
  dessen Eintrag stehen
- AC-009: Angenommen ein aufgegebener Pull und danach eine ungültige Antwort (`invalid_response`)
  · Wenn der Pull danach läuft · Dann wurde aus der ungültigen nichts angewendet Und der neue Chat
  kommt mit dem Pull danach

**REQ-003 — Hängender Gerätespeicher hält den Abgleich nicht auf.** Was ein Pull bringt, ist
sofort sichtbar. Endet das Schreiben auf dem Gerät nicht innerhalb von 30 s, läuft der nächste Pull
trotzdem. Der nächste Pull schreibt dann alle Haushalte neu. Schreiben bleibt möglich. Offline:
unverändert.

- AC-003: Angenommen IndexedDB beendet kein Schreiben · Wenn ein Pull „Erster Chat“ bringt und
  nach 30 s ein Pull „Zweiter Chat“ · Dann stehen beide im Verlauf Und Schreiben ist nicht gesperrt
- AC-006: Angenommen ein Schreiben auf dem Gerät endete nicht · Wenn der Speicher wieder geht und
  ein Pull ohne Änderung läuft · Dann steht „Gespeicherter Chat“ im gespeicherten Haushalt

**REQ-004 — Aufrufe enden auch ohne Start.** Ein Aufruf an Supabase, dessen Anfrage nie startet
(die Sitzung antwortet nicht), endet nach 15 s mit `timeout`, wie einer ohne Antwort. Die
Warteschlange für Laden-Aktionen läuft während eines hängenden Pulls weiter. Offline: unverändert.

- AC-010: Angenommen ein hängender Pull · Wenn ich einen offenen Posten abhake · Dann ist er sofort
  auf dem Server abgehakt Und nach dem nächsten Pull gibt es nichts Ungesendetes und keine Sync-Markierung
- AC-011: Angenommen ein Aufruf, dessen Anfrage nie startet · Wenn die Zeit des Transports
  vergangen ist · Dann endet er mit `transient`/`timeout`, für den Pull wie für eine Laden-Aktion

## Entscheidungen

1. **Grenze je Stufe, nicht für den ganzen Pull.** Stufen sind die Antwort des Servers (je
   `syncPull`, auch der zweite Aufruf für veraltete Haushalte) und das Schreiben auf dem Gerät.
   Anwenden ist eine reine Funktion und kann nicht hängen. Wer die Frist reißt, bricht den Pull an
   dieser Stelle ab. Niemand wartet mehr auf die Antwort, also wird eine späte Antwort nie
   angewendet. Es laufen nie zwei Pulls zugleich.
2. **30 s** (`PULL_STAGE_LIMIT_MS`). Das ist das Doppelte der 15 s des Transports, weil er einen von
   Postgres zurückgerollten Aufruf einmal wiederholt. Länger ist ein Hänger außerhalb seines
   Timers. Fürs Schreiben gilt dieselbe Zahl. Das Lesen derselben Daten beim Start hat nur 10 s
   (Spec 0093), 30 s sind also großzügig.
3. **Server zu langsam zählt wie eine Zeitüberschreitung** (`transient`/`timeout`, wie im
   Transport). Status „offline“, Schreiben gesperrt, bis ein Pull wieder gelingt. **Hängt nur der
   Gerätespeicher**, ist das kein Netzproblem. Es zählt wie ein fehlgeschlagenes Speichern bisher:
   Status „Fehler“, Warnung `Sync failed: DeviceWriteStalled`, Schreiben bleibt möglich.
4. **Cursor:** Ein Pull, der bei der Antwort abbricht, ändert nichts. Bricht er beim Schreiben ab,
   ist der Stand im Speicher schon angewendet und vollständig. Nur das Gerät hat ihn vielleicht
   nicht. Beim Neuladen fragt der ältere gespeicherte Cursor erneut. Doppelte Zeilen schaden nicht
   (Upsert).
5. **Gerätespeicher nach unbekanntem Ausgang:** Alle Haushalte gelten als „nicht geschrieben“ und
   werden beim nächsten Pull neu geschrieben. Ein verlorener Haushalt gilt erst als gelöscht, wenn
   Löschen und Fotos-Aufräumen geklappt haben. Sonst blieben nach einem Abbruch Daten eines
   verlassenen Haushalts auf dem Gerät. IndexedDB arbeitet Transaktionen in ihrer Reihenfolge ab.
   Ein spät fertiges altes Schreiben überschreibt also kein neueres, und das Abmelden (`clear`) kommt
   nach ihm. Was danach von ihm noch läuft (Löschen, Fotos aufräumen), entfällt nach dem Abmelden
   (`cleared`).
6. **Transport:** Der 15-s-Timer von `callOnce` beendet den Aufruf jetzt selbst (`Promise.race`),
   nicht nur über den Abbruch des `fetch`. Das Signal ist dann schon abgebrochen. Kommt die Sitzung
   später, lehnt `fetch` sofort ab und sendet nichts. Ein Schreiben kann so nicht nach seinem
   `timeout` doch noch ankommen. Ein schon gesendeter Aufruf bleibt „Ausgang unbekannt“ wie bisher.
7. Ändert Spec 0093, AC-012: „die späte Antwort zählt noch“ gilt bis zur Grenze von 30 s (AC-002).
   Der Transport bricht schon nach 15 s ab, praktisch ändert sich also nichts.

## Daten

Keine Schema-Änderung, kein Server, keine neue Cache-Version. Es werden keine personenbezogenen
Daten zusätzlich gelesen oder geschrieben. Geändert: wann ein Haushalt im Gerätespeicher als
geschrieben gilt (`persisted`).

## Risiken

| Risiko                                                                             | Gegenmaßnahme                                                                                                                                        | Test                                        |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Späte Antwort eines aufgegebenen Pulls überschreibt neueren Stand                  | Niemand wartet mehr auf sie (Abbruch per `Promise.race` in der Stufe), dazu die Epoche bei Abmelden                                                  | AC-004                                      |
| Cursor rückt nach Abbruch vor, Änderungen gehen verloren                           | Cursor nur aus einer angewendeten Antwort; nächste Anfrage gleich der aufgegebenen                                                                   | AC-005                                      |
| Fremder Haushalt: verlassener Haushalt kommt durch späte Antwort zurück            | wie oben; Haushalt erst nach gelungenem Löschen vergessen                                                                                            | AC-007                                      |
| Abgemeldet: späte Antwort schreibt Daten des vorigen Kontos aufs Gerät             | späte Server-Antwort: Epoche (`at !== ctx.epoch`), synchron bis `setMany`; hängendes Schreiben: IndexedDB führt es vor dem `clear` des Abmeldens aus | AC-008 (Speicher mit IndexedDB-Reihenfolge) |
| Abgemeldet: Rest eines hängenden Schreibens löscht im Speicher des nächsten Kontos | `persistCache` hört nach jedem `await` auf, sobald `cleared` gesetzt ist                                                                             | AC-012                                      |
| Hängendes IndexedDB hält auch das Leeren beim Abmelden auf (bestand schon vorher)  | keine in 0188; lesbar sind die Daten nicht, weil auch `load()` wartet                                                                                | –                                           |
| Ungültige Antwort nach einem Abbruch wird angewendet                               | Zod-Prüfung im Transport, `permanent` → nichts angewendet                                                                                            | AC-009                                      |
| Gerätespeicher hängt: Haushalt gilt als gespeichert, ist es aber nicht             | nach Abbruch alles neu schreiben                                                                                                                     | AC-006                                      |
| Schreiben kommt nach seinem `timeout` doch an (doppelt, unbemerkt)                 | Signal ist abgebrochen, bevor die Anfrage startet; sonst „Ausgang unbekannt“ wie bisher                                                              | AC-011                                      |
| Hängender Pull blockiert Laden-Aktionen                                            | Warteschlange unabhängig vom Pull                                                                                                                    | AC-010                                      |
| Falscher Alarm bei langsamer, aber gesunder Verbindung                             | 30 s liegen über dem 15-s-Limit des Transports                                                                                                       | AC-002                                      |

## Umsetzung

- [x] 1. Tests zuerst, rot: `engine-pull.test.ts` (AC-001 bis AC-010, AC-012), `transport-supabase.test.ts`
      (AC-011)
- [x] 2. `withinStageLimit` für `syncPull` und `persistCache` in `engine-pull.ts` (AC-001 bis AC-009)
- [x] 3. `persisted` nach unbekanntem Ausgang neu schreiben, Löschen erst nach Erfolg vergessen
      (AC-006, AC-007, AC-012)
- [x] 4. Harte Grenze in `callOnce` (`transport-supabase.ts`, AC-011)
- [x] 5. `docs/architecture/sync.md`: Nachtrag
- [x] Nachweis: `pnpm format:check && pnpm check` grün, `/security-check` über den Diff

## Nachweis

- **Rot zuerst** (vor der Änderung):
  - `engine-pull.test.ts`: 8 von 10 rot. Bei AC-001 und AC-003 kam der nächste Pull nicht
    („syncing“ bleibt, „Zweiter Chat“ fehlt). Bei AC-004 bis AC-007, AC-009 und AC-010 kehrte
    `engine.pull()` nie zurück (Timeout 5 s).
  - AC-002 und AC-008 waren schon grün. Sie sichern ab, dass sich nichts verschlechtert.
  - AC-012 kam aus dem Security-Check und war vor der Prüfung auf `cleared` rot: Der Eintrag des
    nächsten Kontos war gelöscht.
  - `transport-supabase.test.ts` AC-011: rot (Timeout 5 s).
- **Grün:** `pnpm --filter @housekeeping/api test`: 1519 Tests, Coverage 93,7 % der Zeilen.
  Danach `pnpm format:check && pnpm check`.
- **Security-Check** über den Diff (`security-auditor`): kritisch 0, hoch 0, mittel 0, niedrig 0,
  4 Hinweise. Behoben: Rest eines Schreibens nach dem Abmelden (AC-012) und der fehlende Test für
  ein hängendes Schreiben beim Abmelden (AC-008). Den Risiko-Text dazu habe ich korrigiert.
  Bleiben als Hinweis: Ein später Rest kann einen in der Zwischenzeit wieder betretenen Haushalt aus
  dem Gerätespeicher löschen. Der nächste Pull schreibt ihn neu, nach dem Neuladen wird er voll
  geladen. Außerdem hängt das Leeren beim Abmelden hinter einem hängenden IndexedDB (Risiken).
- Nur Unit-Tests. Integrationstests (`pnpm test:integration`) und e2e liefen nicht, weil sie die
  gemeinsame lokale Datenbank zurücksetzen bzw. hier nicht gefordert sind.
- Nicht im Simulator nachgestellt: Ein Hänger von IndexedDB in Safari lässt sich nicht gezielt
  auslösen. Den Mechanismus belegen die Tests mit dem Fake-Transport und gehaltenem Speicher.
