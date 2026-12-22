---
status: umgesetzt
datum: 2026-12-22
---

# 0192 — Abgleich und Offline: ehrlich und sparsam

**Quelle:** UX-Review 11 (`tmp/ux-review-11/`): O11-01 bis O11-08 (`offline-einkauf.md`), P11-01,
P11-02 (`tempo.md`), C11-01 (`code.md`), L11-04, L11-06 (`alltag.md`). Enrico hat alle „sollte“ und
„nice-to-have“ freigegeben (22.12.2026). **Kritischer Pfad:** ja: Sync (Delta-Abfrage,
Offline-Warteschlange, Gerätespeicher).

## Ziel

Die App sagt ehrlich, was gerade geht und was nicht: Ein Speichern, das an einem Netzwackler
scheitert, schließt das Fenster nicht wie ein Erfolg. Ein abgebrochener erster Abgleich behauptet
nicht, man gehöre zu keinem Haushalt. Ohne Netz sieht man, wie alt die Daten sind, was gesperrt ist
und warum, und was noch auf Netz wartet. Gleichzeitig lädt der Abgleich ohne Änderungen nur noch
wenige KB statt bei jedem Pull ~78 % aller Daten.

## Nicht-Ziele

- Keine Änderung an `sync_pull`, am Schema oder an der Cache-Form. Keine neue Cache-Version.
- Kein Warten auf den Server in allen Fenstern: das Halten bei Netzabriss (REQ-005) gilt für
  „Posten bearbeiten“, wo der Befund lag. Andere Fenster behalten das bisherige Verhalten
  (sofort zu, Rücknahme mit Toast) — Entscheidung 6.
- Konflikte, Rückgängig und Fenster, die Änderungen des Partners zeigen: Spec 0191.
- Kein Umbau der allgemeinen Kopfaktion in `packages/ui` (Entscheidung 8).

## Anforderungen

### Abgleich

**REQ-001 — Delta ohne Änderung ist klein (P11-01).** Jede Delta-Abfrage überlappt weiter um das
Sicherheitsfenster, aber gemessen am letzten Pull und nicht am letzten Zeitstempel der Tabelle:
`since = max(Cursor, letzter serverTime) − 2 min`. Eine ruhige Tabelle liefert dann nichts mehr.
Offline: unverändert (ohne Netz kein Pull).

- AC-001: Angenommen eine Tabelle, deren letzte Zeile um 09:00 geschrieben wurde, und ein Pull um
  10:00 · Wenn der nächste Pull angefragt wird · Dann fragt er ab 09:58 (nicht ab 08:58)
- AC-002: Angenommen eine Transaktion, die 90 s vor dem Pull um 10:00 begann und erst danach
  committet (`updated_at` 09:58:30) · Wenn der nächste Pull läuft · Dann kommt die Zeile
  (Sicherheitsfenster)
- AC-003: Angenommen eine Zeile, deren `updated_at` nach dem `serverTime` des Pulls liegt (in
  dessen Transaktion committet) · Wenn der nächste Pull angefragt wird · Dann fragt er ab
  Cursor − 2 min
- AC-004: Angenommen ein Grabstein von 09:59, der Pull um 10:00 · Wenn danach eine ältere Fassung
  der Zeile (09:58) ankommt · Dann bleibt sie gelöscht
- AC-005: Angenommen der lokale Test-Haushalt ohne Änderung · Wenn die App im Leerlauf abgleicht ·
  Dann ist eine `sync_pull`-Antwort kleiner als 10 % der vorher gemessenen (Playwright, Bytes
  vorher/nachher im Nachweis)

**REQ-002 — Start ohne zweiten vollen Pull (P11-02).** Der Nachhol-Pull nach dem Abo (Spec 0155,
REQ-010) bleibt, ist mit REQ-001 aber ein kleines Delta. Offline: unverändert.

- AC-006: Angenommen ein Warmstart ohne Änderungen · Wenn der zweite `sync_pull` nach dem Abo kommt
  · Dann ist er kleiner als 10 % eines Pulls vor der Änderung (Playwright)

**REQ-003 — Letzter Abgleich bleibt nach dem Neustart (O11-03).** `lastSyncedAt` wird mit dem
Cache gespeichert und beim Laden gelesen. Offline: offline lesend.

- AC-007: Angenommen ein Pull mit `serverTime` 13:28 · Wenn die App ohne Netz neu startet · Dann
  meldet der Abgleich `lastSyncedAt` 13:28 („Zuletzt abgeglichen: heute, 13:28“)
- AC-008: Angenommen gespeicherte Daten eines anderen Kontos · Wenn ich starte · Dann ist
  `lastSyncedAt` leer
- AC-024: Angenommen das Schreiben eines Pulls aufs Gerät scheitert · Wenn danach die
  Warteschlange gespeichert wird · Dann steht in `meta` weiter die Zeit des letzten Pulls, der auf
  dem Gerät ankam
- AC-025: Angenommen ein gespeichertes `lastSyncedAt` · Wenn die App startet · Dann gilt das nicht
  als Pull dieser Sitzung, bis einer angewendet ist (`hasPulledThisSession`, Security-Check 0071:
  keine Fotovorschau aus altem Cache)

**REQ-004 — Fehler beim Speichern der Warteschlange (C11-01).** Lehnt der Gerätespeicher das
Schreiben der Offline-Warteschlange ab, entsteht kein unbehandelter Fehler. Der Eintrag bleibt im
Speicher der Seite und das nächste Schreiben enthält ihn. Offline: offline vollständig.

- AC-009: Angenommen der Gerätespeicher lehnt ab · Wenn ich im Laden offline abhake · Dann gibt es
  keine unbehandelte Ablehnung Und das nächste gelingende Schreiben enthält den Haken

**REQ-005 — Speichern bei Netzabriss hält das Fenster (O11-01).** Reißt die Verbindung beim
Speichern von „Posten bearbeiten“ ab, bleibt das Fenster offen, der getippte Text bleibt, ein
Hinweis sagt „Nicht gespeichert – keine Verbindung.“ und „Erneut versuchen“ speichert noch einmal.
Die Änderung wird sofort zurückgenommen, nicht 10 s später. Offline: nur online (Zusatz und eigene
Menge waren schon nur online).

- AC-010: Angenommen ein gehaltenes Speichern (`commitHeld`) · Wenn der Aufruf mit
  Netzfehler endet · Dann lehnt es mit `NotSavedError` ab Und die Änderung ist sofort
  zurückgenommen Und kein allgemeiner Toast
- AC-011: Angenommen das gehaltene Speichern kam trotz Netzfehler an · Wenn der nächste Pull läuft ·
  Dann steht der Zusatz da (aus dem Server)
- AC-012: Angenommen der Server lehnt ab (kein Netzfehler) · Wenn gespeichert wird · Dann lehnt es
  mit dem Hinweis des Befehls ab, wie bisher
- AC-013: Angenommen „Posten bearbeiten“ mit Zusatz „F0192 Zusatz“ · Wenn beim Speichern die
  Verbindung abreißt · Dann bleibt das Fenster offen mit „F0192 Zusatz“ Und „Nicht gespeichert –
  keine Verbindung.“ Und der Knopf heißt „Erneut versuchen“ (Playwright)

**REQ-006 — Abgebrochener erster Abgleich (O11-02).** Hat dieses Gerät noch nie abgeglichen und
der erste Abgleich bricht ab, sagt „Willkommen“ nichts über Mitgliedschaften, sondern „Laden hat
nicht geklappt.“ mit „Erneut versuchen“. Nach einem Pull mit Netzfehler folgt der nächste nach
1, 2, 5, 10, dann alle 30 s, nicht erst nach 60 s. Offline: ohne Netz „Keine Verbindung – deine
Haushalte laden, sobald du Netz hast“, „Erneut versuchen“ ausgegraut.

- AC-014: Angenommen nie abgeglichen und der erste Pull bricht mit Netzfehler ab · Wenn
  „Willkommen“ erscheint · Dann steht „Laden hat nicht geklappt.“ und „Erneut versuchen“ Und nicht
  „Du gehörst noch zu keinem Haushalt“
- AC-015: Angenommen ein Pull mit Netzfehler · Wenn 1 s vergangen ist · Dann läuft der nächste
  Pull Und nach Erfolg ist der Status „idle“
- AC-016: Angenommen ein abgeglichenes Konto ohne Haushalt · Wenn „Willkommen“ erscheint · Dann
  steht „Du gehörst noch zu keinem Haushalt“ wie bisher

### Ohne Netz

**REQ-007 — „Posten bearbeiten“ offline (O11-04).** Ohne Netz steht der Offline-Hinweis einmal da,
„Speichern“ ist ausgegraut, solange Zusatz oder eigene Menge geändert sind. Offline: Menge per
Stepper geht weiter.

- AC-017: Angenommen ein getippter Zusatz und dann kein Netz · Wenn ich „Speichern“ tippe · Dann
  ist es ausgegraut Und der Hinweis „Offline – zum Bearbeiten brauchst du Netz“ steht genau einmal

**REQ-008 — „Was kochen wir?“ offline (O11-05).** Im Fenster steht sichtbar „Offline – Einplanen
geht nur online“. Offline: offline lesend.

- AC-018: Angenommen kein Netz · Wenn ich „Was kochen wir?“ öffne · Dann steht der Satz sichtbar
  im Fenster

**REQ-009 — Reise offline (O11-06).** Ohne Netz sind „Wer?“, „Von“, „Bis“ und „Entwurf“ gleich
ausgegraut wie „Art“, und der Hinweis steht oben im Formular. Packen darunter geht weiter. Offline:
offline lesend, Packen offline vollständig.

- AC-019: Angenommen kein Netz · Wenn ich eine Reise öffne · Dann stehen der Hinweis oben und alle
  Felder ausgegraut Und ein Tipp auf „Nadja“ ändert nichts

**REQ-010 — Was noch wartet (O11-07).** Ohne Netz steht unter dem Offline-Banner „● 3 Änderungen
warten auf Netz“, auf jeder Seite, auch im Einkaufsmodus. Der Punkt ist derselbe wie an den Posten
der Liste. Sind wartende Änderungen nach dem Wiederverbinden gesendet, sagt ein Toast „Alle
Änderungen gesendet“. Offline: offline vollständig.

- AC-020: Angenommen offline zwei Posten abgehakt · Wenn ich auf „Liste“ oder im Einkaufsmodus bin ·
  Dann steht „● 2 Änderungen warten auf Netz“
- AC-021: Angenommen zwei wartende Änderungen · Wenn das Netz zurückkommt und sie gesendet sind ·
  Dann erscheint einmal „Alle Änderungen gesendet“

**REQ-011 — Anmeldeseite offline (O11-08).** Ohne Netz steht auf der Anmeldeseite „Keine
Verbindung – zum Anmelden brauchst du Netz“ und die Knöpfe sind ausgegraut. Offline: nur online.

- AC-022: Angenommen kein Netz · Wenn die Anmeldeseite erscheint · Dann steht der Hinweis Und
  „Als Test-Enrico anmelden“ ist ausgegraut

### Alltag

**REQ-012 — „Wie war's?“ speichert beim Verlassen (L11-06).** Geht die App in den Hintergrund oder
wird geschlossen, werden getippte Sterne sofort gespeichert. Offline: nur online (wie bisher).

- AC-023: Angenommen 4 Sterne getippt · Wenn die Seite 0,5 s später verborgen und geschlossen wird ·
  Dann stehen die 4 Sterne auf dem Server

**REQ-013 — Safari-Stand im Simulator (L11-04) prüfen.** Mit WebKit (Playwright) prüfen, ob
Änderungen eines anderen Geräts per Realtime, Intervall und Vordergrund ankommen und Neu laden
angemeldet bleibt. Ergebnis im Nachweis; gebaut wird nur, was sich nachstellen lässt.

## Entscheidungen

1. **Fenster am letzten Pull (REQ-001).** Unbekannte Zeilen einer Abfrage zur Zeit S sind nur
   solche, die nach dem Snapshot committen. Ihr `updated_at` (Trigger, `now()` = Beginn ihrer
   Transaktion) liegt nach S − 2 min, weil keine Transaktion länger als 2 min dauert (dieselbe
   Annahme wie bisher). `serverTime` ist `now()` der `sync_pull`-Transaktion, jeder Snapshot darin
   ist später. Also reicht `since = S − 2 min`; `max(Cursor, S)` schützt den Fall, dass eine Zeile
   zwischen Transaktionsbeginn und Snapshot committet (AC-003). Beide Werte stammen von derselben
   Postgres-Uhr; die Uhr des Geräts spielt keine Rolle.
2. **Grabsteine:** Der Horizont zum Aufräumen bleibt am Cursor (`Cursor − 2 min`). Er liegt nie
   nach dem nächsten `since`, hält also höchstens mehr Grabsteine als nötig. Kleinste Änderung.
3. **P11-02:** Das Nachhol-Signal nach dem Abo bleibt (Spec 0155, REQ-010: Änderungen zwischen
   Laden und Abo). Mit REQ-001 kostet es wenige KB. Kein eigener Mechanismus.
4. **`lastSyncedAt` in `meta`** (optionales Feld, alte `meta` ohne es bleiben gültig). Keine neue
   Cache-Version: das Feld ist kein Cache-Inhalt.
5. **Warteschlange speichern:** `persistQueue` fängt ab und warnt wie `rememberActiveHousehold`.
   Jedes spätere Schreiben (Warteschlange oder Pull) enthält die ganze Warteschlange.
6. **Gehaltenes Speichern (REQ-005)** ist ein neuer Befehlsweg `commitHeld`: Er wartet auf die
   Antwort des Servers. Netzfehler (`transient`) nimmt die Änderung sofort zurück wie eine
   Ablehnung (mit allen davon abhängigen Änderungen, `rejectFrom`), aber ohne Toast: Das Fenster
   sagt es selbst. Kam der Aufruf doch an, bringt ihn der nächste Pull (Upsert, AC-011); ein
   „Erneut versuchen“ sendet denselben Wert noch einmal (Zusatz und Menge sind Setzen, also
   harmlos doppelt). Nur „Posten bearbeiten“ nutzt ihn; andere Fenster folgen, wenn ein Befund sie
   nennt.
7. **Erneut versuchen nach Netzfehler (REQ-006)** nutzt die Wartezeiten der Warteschlange
   (1, 2, 5, 10, 30 s). Ohne Netz (Browser offline) startet wie bisher kein Pull.
   „Nie abgeglichen“ heißt: kein `lastSyncedAt` (REQ-003).
8. **Sichtbare Gründe offline (REQ-008, REQ-009):** in den betroffenen Fenstern als Text, nicht als
   neue Regel im `Sheet` von `packages/ui`. Eine allgemeine Anzeige der Kopf-Hinweise würde in
   Fenstern mit eigenem Hinweis (z. B. „Posten bearbeiten“) doppelte Sätze erzeugen (O11-04).
9. **Wartende Änderungen (REQ-010)** zählt `SyncState.unsent` (dieselbe Zahl wie die
   Abmelde-Warnung). Die Zeile steht unter dem Offline-Banner der Shell, also auf allen Seiten.
10. **Anmeldeseite (REQ-011):** `navigator.onLine` mit `online`/`offline`-Ereignissen, nur Web.
11. **Reise offline (REQ-009):** „Notiz“ bleibt ein gesperrtes Feld ohne eigenen Grauton
    (`TextField` hat keinen; ein allgemeiner Grauton träfe alle Felder, Welle B). Der Hinweis oben
    gilt für alle Felder darunter. `SwitchRow` wird gesperrt so blass wie Chips (`packages/ui`).
12. **Einkaufsmodus (REQ-010):** keine Punkte an den Zeilen, die Zeile unter dem Banner reicht;
    auf „Liste“ steht der Punkt am Posten und dieselbe Zeile erklärt ihn.
13. **„Alle Änderungen gesendet“** erscheint nicht, wenn seit dem Warten eine Änderung abgelehnt
    wurde (deren Toast sagt es; Security-Check).
14. **L11-04 nicht nachvollziehbar** in WebKit (3/3: Änderung von Nadja nach 2 s da, Neu laden
    bleibt angemeldet). Einen Simulator gab es für diese Prüfung nicht; auf echtem iPhone prüfen.
    Die Wiederholung nach Netzfehler (REQ-006) verkürzt einen hängenden Stand nach einem Wackler.

## Daten

Keine Schema-Änderung, kein Server, keine neue Cache-Version. Neu auf dem Gerät: `lastSyncedAt` in
`meta` (Serverzeit, keine personenbezogenen Daten). Die Delta-Abfrage fragt kleinere Zeiträume ab.

## Risiken

| Risiko                                                                                                                            | Gegenmaßnahme                                                                                               | Test                   |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------- |
| Gespeichertes `lastSyncedAt` gilt als Pull dieser Sitzung, Fotovorschau aus altem Cache wird hochgeladen (Security-Check, mittel) | `SyncState.pulled` aus einem in dieser Sitzung angewendeten Pull                                            | AC-025                 |
| `meta` meldet einen Abgleich, dessen Daten nie aufs Gerät kamen (Security-Check, niedrig)                                         | `persistedSyncedAt` erst nach gelungenem `persistCache`                                                     | AC-024                 |
| Warteschlange lässt sich dauerhaft nicht speichern (voller Speicher, privates Safari): nach dem Schließen weg                     | bleibt bewusst so (selten); Warnung im Log, jedes spätere Schreiben enthält sie, Abmelde-Warnung zählt sie  | AC-009                 |
| Lange Server-Schreiber (Cron, Edge Function) über 2 min würden verpasst                                                           | dieselbe Annahme wie bisher, jetzt tragend: in `sync.md` festgehalten                                       | –                      |
| Späte Transaktion wird nie geladen (Fenster zu schmal)                                                                            | `since` ≤ Snapshot − 2 min, Begründung Entscheidung 1; dieselbe Annahme wie bisher                          | AC-002, AC-003         |
| Gelöschte Zeile kommt mit älterer Fassung zurück                                                                                  | Horizont der Grabsteine unverändert am Cursor                                                               | AC-004                 |
| Aufgegebener Pull (Spec 0188) rückt `pulledAt` vor                                                                                | `pulledAt` und `lastSyncedAt` nur aus angewendeten Antworten; 0188-Tests laufen weiter                      | `engine-pull.test.ts`  |
| Fremdes Konto: `lastSyncedAt` des vorigen Kontos wird gezeigt                                                                     | `meta` mit anderer `userId` leert den Speicher wie bisher                                                   | AC-008                 |
| Abgemeldet: Warteschlange wird nach dem Abmelden noch geschrieben                                                                 | `persistQueue` prüft `cleared` wie bisher, der Fang ändert daran nichts                                     | AC-009                 |
| Gehaltenes Speichern kam doch an, Zurücknahme zeigt Falsches                                                                      | nächster Pull bringt den Serverstand; Wiederholen setzt denselben Wert                                      | AC-011                 |
| Zurücknahme wirft spätere Änderungen anderer Fenster mit weg                                                                      | `rejectFrom` nimmt nur davon abhängige Änderungen; sie melden ihren Fehler wie bei einer Ablehnung          | AC-010                 |
| Ungültige Eingabe/Server lehnt ab                                                                                                 | unverändert: Hinweis des Befehls                                                                            | AC-012                 |
| Abgemeldet/ohne Netz: Wiederholungen laufen weiter oder hämmern                                                                   | Wiederholung nur bei `running`, mit Wartezeiten bis 30 s; Browser offline startet keinen Pull; `stop` räumt | AC-015, `backend.test` |

## Umsetzung

Plan vor dem Umbau (kritischer Pfad):

- `packages/core/src/sync-delta.ts`: `pullRequestFor` nimmt `later(cursor, pulledAt)` als Basis
  für `since`. `applyPull` bleibt.
- `packages/api/src/engine-persistence.ts`: `meta.lastSyncedAt` schreiben und lesen;
  `persistQueue` fängt ab.
- `packages/api/src/engine-pull.ts`: nach Netzfehler Wiederholung mit den Wartezeiten planen;
  `stop`/Reset räumen den Timer.
- `packages/api/src/engine-queue.ts` + `store.ts`: `commitHeld`; Netzfehler eines gehaltenen
  Eintrags nimmt zurück und meldet `NotSavedError`.
- `backend.ts`: `SyncState.unsent`.
- App: `no-household-screen`, `item-sheet`, `week-menu`, Reise-Fenster, Shell-Notizen,
  `login-screen`, `today-recap`.

- [x] 1. Tests zuerst, rot (AC-001 bis AC-004 core; AC-007 bis AC-012, AC-014 bis AC-016 api)
- [x] 2. Delta-Fenster am letzten Pull (AC-001 bis AC-004)
- [x] 3. `lastSyncedAt` in `meta`, `persistQueue` fängt ab (AC-007 bis AC-009)
- [x] 4. Gehaltenes Speichern, „Posten bearbeiten“ (AC-010 bis AC-013, AC-017)
- [x] 5. Wiederholung nach Netzfehler, „Willkommen“ (AC-014 bis AC-016)
- [x] 6. Offline-Texte: „Was kochen wir?“, Reise, wartende Änderungen, Anmeldeseite (AC-018 bis
      AC-022)
- [x] 7. „Wie war's?“ beim Verlassen (AC-023)
- [x] 8. L11-04 in WebKit prüfen (REQ-013); Messung Bytes vorher/nachher (AC-005, AC-006)
- [x] 9. `docs/architecture/sync.md`: Nachtrag
- [x] Nachweis: `pnpm format:check && pnpm check` grün, `/security-check` über den Diff

## Nachweis

- **Rot zuerst** (Logs in `tmp/ux-review-11/fix-0192/red/`): `sync-delta.test.ts` AC-001 rot
  (08:58 statt 09:58); `sync-honest.backend.test.ts` 8 von 10 rot (u. a. AC-007, AC-009, AC-010
  bis AC-012, AC-015), danach AC-020 (`unsent`), AC-014 (`syncNow` nach Netzfehler), AC-024 und
  AC-025 je einzeln rot; `controls.test.tsx` `SwitchRow` gesperrt rot. AC-002 bis AC-004, AC-008
  und „kein Wiederholen nach stop“ waren schon grün und sichern ab.
- **Bytes** (Chromium, Pixel 7, lokaler Haushalt, Warmstart und 130 s Leerlauf): vorher 4 Pulls
  je **399 644 B** (zwei direkt beim Start); nachher **14 678 B** und **14 343 B** beim Start, im
  Leerlauf 11 808–14 343 B (3–4 %; Rest: kleine Tabellen, Grabsteine und Zeilen, die andere Prüfer
  in den letzten 2 min schrieben). `bytes-before.json`, `bytes-after.json`.
- **Playwright** (eigener Dev-Server, Port 8103): Speichern bei Netzabriss 4/4 (Chromium hell,
  dunkel, Desktop, WebKit): Fenster bleibt offen, Text bleibt, „Nicht gespeichert – keine
  Verbindung.“, „Erneut versuchen“ speichert, nach 12 s noch da, kein Toast. Offline im Fenster:
  ein Hinweis, „Speichern“ gesperrt 4/4. Wartende Änderungen 3/3 (Einkaufsmodus und Liste, „Alle
  Änderungen gesendet“). „Was kochen wir?“ und Reise 3/3. Anmeldeseite offline 3/3, abgebrochener
  erster Abgleich 3/3 („Laden hat nicht geklappt.“, nach „Erneut versuchen“ in 2 s die
  Übersicht). „Zuletzt abgeglichen“ nach Neustart ohne Pull 2/2. Sterne beim Verbergen bzw.
  `pagehide` in < 1 s gesendet 3/3, ohne Verbergen nicht (Kontrolle); der Aufruf wurde abgefangen,
  geteilte Daten blieben unverändert. L11-04: WebKit 3/3 in Ordnung (Entscheidung 14).
- **Security-Check** (`security-auditor`): kritisch 0, hoch 0, mittel 1, niedrig 2, Hinweis 3.
  Behoben: mittel (AC-025), beide niedrig (AC-024, Entscheidung 13), Hinweis `commitHeld` nur für
  setzende Befehle (JSDoc). Unter „Risiken“: Speicherfehler der Warteschlange, 2-min-Annahme.
- Kein e2e, kein `test:integration` (Auftrag).
