---
status: umgesetzt
datum: 2026-12-23
---

# 0219 — Haushalt und Start (Review 15)

**Quelle:** Review 15, Befunde L15-04, L15-06, L15-11 (`tmp/ux-review-15/alltag.md`), O15-01,
O15-02 (`offline-einkauf.md`), A15-05 (`android-chrome.md`), Y15-04 (`barrierefreiheit.md`), C15-03
(`code.md`). Enrico hat alle „sollte“ und „nice-to-have“ freigegeben; Fragen ohne kritischen Pfad
entscheide ich selbst. **Kritischer Pfad:** ja, Sync (worauf Befehle nach einem Aufruf warten,
REQ-001) und Löschen der Gerätedaten (REQ-005). RLS, Migrationen und die Offline-Warteschlange
bleiben unverändert.

## Ziel

„Haushalt anlegen“ und „Endgültig löschen“ sind nach wenigen Sekunden fertig, auch wenn im
gemeinsamen Haushalt gerade viel passiert. Nach dem Löschen ist man sofort in einem anderen Haushalt
und erfährt, in welchem. Hängt das Laden beim Start, nennt der Ausweg kein Safari mehr, ein
Screenreader sagt ihn an, und der Hinweis nach dem Abmelden steht auch offline da. Ein spät
beantwortetes Löschen beim Start nimmt dem nächsten Start nichts mehr weg.

## Nicht-Ziele

- Kalender und Aufgaben (0218), Einkauf und Desktop (0220), Tastatur (0217), KI-Agent (0216).
- L15-11: nicht nachvollziehbar, siehe Entscheidung 6.
- Keine e2e-Tests (Auftrag bis zum Release). Kein Simulator in diesem Paket.

## Anforderungen

### Haushalt anlegen und löschen

**REQ-001 — Warten nur auf einen frischen Abgleich (L15-04).** Nach einem Aufruf an den Server
(Haushalt anlegen, Einladung annehmen, Mitglied entfernen, Haushalt löschen, „Jetzt abgleichen“)
wartet die App auf einen Abgleich, der nach dem Aufruf beginnt, nicht auf das Ende der
Abgleich-Schleife. Ein neu beigetretener Haushalt ist mit diesem Warten vollständig geladen.
Quelle: L15-04. Offline: nur online (Aufrufe an den Server).

- AC-001: Angenommen jeder Abgleich braucht 500 ms und der gemeinsame Haushalt meldet dabei laufend
  Änderungen · Wenn ich „Haushalt anlegen“ tippe · Dann bin ich nach weniger als 5 s im neuen
  Haushalt (vorher: erst, wenn die Meldungen aufhören)

**REQ-002 — Löschen wechselt sofort und sagt wohin (L15-06).** Nach „Endgültig löschen“ ist der
gelöschte Haushalt nie mehr der angezeigte, auch wenn der Abgleich danach scheitert. Die Meldung
lautet „„X“ ist gelöscht – du bist jetzt in „Y““. Quelle: L15-06. Offline: nur online.

- AC-002: Angenommen der gemeinsame Haushalt meldet laufend Änderungen · Wenn ich einen eigenen
  Haushalt endgültig lösche · Dann ist er nach weniger als 5 s vom Gerät weg und „Enrico & Nadja“
  angezeigt
- AC-003: Angenommen der Abgleich nach dem Löschen scheitert (einmal oder immer wieder) · Wenn das
  Löschen fertig ist · Dann ist ein anderer Haushalt angezeigt und die Meldung nennt ihn

### Start

**REQ-003 — Startbild neutral und angesagt (A15-05, O15-02, Y15-04).** „Lädt immer noch …“ sagt
„schließe den Browser bzw. die App ganz“. „Lädt noch …“ und „Lädt immer noch …“ stehen in einer
Live-Region (`role="status"`, `aria-live="polite"`); „Housekeeping“ ist eine Überschrift.
Offline: offline vollständig.

- AC-004: Angenommen der Gerätespeicher antwortet nicht · Wenn 30 s vergangen sind · Dann steht
  „… schließe den Browser bzw. die App ganz und öffne sie neu.“, ohne „Safari“
- AC-005: Angenommen der Gerätespeicher antwortet nicht · Wenn 10 s und 30 s vergangen sind · Dann
  steht der jeweilige Text in einer Live-Region

**REQ-004 — Hinweis nach dem Abmelden auch offline (O15-01).** Die Anmeldeseite zeigt ihren
Hinweis (z. B. „Abgemeldet. Die Daten auf diesem Gerät ließen sich nicht ganz löschen …“) auch
offline, neben „Keine Verbindung – zum Anmelden brauchst du Netz“. Offline: offline vollständig.

- AC-006: Angenommen kein Netz und der Speicher hängt · Wenn ich „Abmelden und Gerätedaten löschen“
  bestätige · Dann steht nach 5 s die Anmeldung mit dem Offline-Hinweis und dem Hinweis zum Löschen

**REQ-005 — Spätes Löschen beim Start (C15-03).** Antwortet das Löschen der Gerätedaten erst nach
den 5 s Geduld (beim Start oder beim Ausweg), läuft es weiter und nimmt danach die Markierung
„Löschen ausstehend“ weg, außer ein neueres Löschen hat inzwischen begonnen. Quelle: C15-03.
Offline: offline vollständig.

- AC-007: Angenommen die Markierung ist gesetzt und das Löschen antwortet erst nach 8 s · Wenn die
  App startet · Dann öffnet sie nach 5 s, und nach 8 s ist die Markierung weg, sodass der nächste
  Start behält, was dieser geschrieben hat
- AC-007 (negativ): Ein spätes Löschen nimmt die Markierung eines neueren, noch offenen Löschens
  nicht weg; ein Löschen, das spät scheitert, lässt sie stehen

## Entscheidungen

1. **Ursache L15-04 und L15-06 gemessen.** `householdCall` wartete auf `engine.pull()`, also auf das
   Ende der Abgleich-Schleife. Jede Realtime-Meldung während eines Abgleichs hängt eine weitere
   Runde an. Neun Prüfer im gemeinsamen Haushalt hielten die Schleife minutenlang am Laufen. Belegt
   mit Signalen alle ~0,6 s an „Enrico & Nadja“ (`realtime.send`, keine Zeilen geändert) und
   Abgleichen, die 1,5 s brauchen: „Wird angelegt …“ stand 251 s, bis die Signale aufhörten
   (`tmp/ux-review-15/fix-0219/red/l04-before-storm-slow.log`). Nachher 2,3–2,9 s, 3/3 Läufe;
   Löschen 1,4–1,9 s. Ohne Signale war es schon vorher unter 1 s.
2. **`pull()` und `syncNow()` warten auf eine frische Runde.** Sie lösen auf, sobald eine Runde
   endet, die nach dem Aufruf begann. Ist darin ein Haushalt neu beigetreten, gilt erst die nächste
   Runde mit seinem vollständigen Laden. Die Schleife läuft im Hintergrund weiter. Die Prüfung vor
   dem Löschen eines Fotos (`pullQuietly`, Spec 0071) sieht damit weiter einen Stand, der nach dem
   Aufruf geholt wurde.
3. **L15-06 hat dieselbe Wurzel.** Dazu kommt: Endete die Schleife mit einer gescheiterten Runde,
   blieb der gelöschte Haushalt stehen. Jetzt wird nachgeholt wie bei einem neuen Haushalt (1, 2,
   4 s). Hilft das nicht, zeigt die App sofort einen anderen Haushalt, nach Namen der erste. Die
   Liste verliert den gelöschten mit dem nächsten Abgleich.
4. **„den Browser“ statt „Safari“.** Neutral, statt den Browser zu erkennen. Ersetzt den Wortlaut von
   Spec 0212, REQ-008 (AC-008 prüft weiter, dass der Ausweg erscheint).
5. **O15-01: Hinweise auch offline.** Spec 0192, REQ-011 verlangt nur den Offline-Hinweis und graue
   Knöpfe. Das Ausblenden des Hinweises offline war nicht gefordert. Beide Hinweise sind wahr und
   stehen untereinander.
6. **L15-11 nicht nachvollziehbar.** In 9/9 Läufen führte „‹ Verwalten“ nach dem Anlegen bzw.
   Wechseln zurück zu `/verwalten`: Chromium (Pixel 7) 3× Anlegen, WebKit (iPhone 15) 3× Anlegen und
   3× „Wechseln“ wie in b41 (`tmp/ux-review-15/fix-0219/l11.cjs`). Der Bericht nennt selbst 1/3. Die
   100 s Warten von L15-04 sind jetzt weg.
7. **C15-03, erster Teil nicht nachvollziehbar.** IndexedDB führt die Anfragen einer Verbindung in
   Reihenfolge aus (`idb-keyval` hängt alle an dasselbe `open`). Ein spätes `clear()` leert den
   Speicher also vor allem, was dieser Start liest und schreibt. Beleg: `indexedDB.open` antwortet
   8 s spät, nach dem späten Leeren stehen alle 7 Schlüssel dieses Starts im Speicher
   (`red/c03-before.log`). Der echte Rest war die Markierung. Sie blieb gesetzt, und der nächste
   Start löschte, was dieser geschrieben hatte (Prüfschlüssel weg), darunter ungesendete
   Offline-Einträge. REQ-005 behebt das.
8. „Housekeeping“ auf dem Startbild wird Überschrift (Nebenbefund in Y15-04).

## Daten

Kein Schema, keine Migration. Gelesen wie bisher. Gelöscht: die Gerätedaten wie bisher (REQ-005
ändert nur, wann die Markierung fällt).

## Risiken

| Risiko                                                                          | Gegenmaßnahme                                                                        | Test                                                                       |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Ein Befehl meldet „fertig“, bevor der neue Haushalt geladen ist                 | Warten zählt erst eine Runde ohne ausstehendes Laden eines beigetretenen Haushalts   | `commands-household-busy.backend.test.ts` AC-001                           |
| Warten endet nie (Engine gestoppt, kein Netz)                                   | Ende der Schleife löst alle Wartenden; eine Runde ohne Netz beendet sie              | bestehende Tests `commands-household*`, `sync-honest`                      |
| Gescheiterter Abgleich nach dem Löschen lässt den gelöschten Haushalt angezeigt | Nachholen, dann lokal wechseln                                                       | AC-003 (einmal / immer scheitern)                                          |
| Markierung fällt, obwohl noch fremde Daten auf dem Gerät liegen                 | Fällt erst, wenn das Löschen wirklich geantwortet hat, und nur beim neuesten Löschen | `auth.test.ts` AC-007 (neueres offenes Löschen, spät scheiterndes Löschen) |
| Daten eines anderen Benutzers bleiben nach spätem Löschen                       | Unverändert: Laden eines anderen Benutzers löscht vorher (`enter`)                   | bestehende Tests `auth.test.ts` AC-003                                     |
| Abgemeldeter Nutzer sieht offline Daten                                         | Unverändert: Sitzung geht sofort, Startbild ohne Daten                               | bestehende Tests 0212 AC-009                                               |

## Umsetzung

- [x] 1. `pullFresh` in `engine-pull.ts`, `pull()` und `syncNow()` nutzen es (AC-001, AC-002)
- [x] 2. `deleteHousehold` holt nach, wechselt sonst lokal, gibt den Namen zurück; Meldung im Fenster
      (AC-002, AC-003)
- [x] 3. Startbild: Text, Live-Region, Überschrift (AC-004, AC-005)
- [x] 4. Anmeldeseite: Hinweis auch offline (AC-006)
- [x] 5. `clearPatiently` in `auth.ts` für Start und Ausweg (AC-007)
- [x] 6. `/security-check` auf den Diff
- [x] Nachweis: `pnpm format:check && pnpm check` grün

## Nachweis

- Rot zuerst: `tmp/ux-review-15/fix-0219/red/` (`req001-unit.log`, `req002-unit.log`,
  `req005-unit.log`, `l04-before-storm-slow.log` 251 s, `start-before.log`, `c03-before.log`).
- Unit: `commands-household-busy.backend.test.ts` (4), `auth.test.ts` (4 neue), alle
  `packages/api`-Tests grün.
- Im Browser (Port 8122): Anlegen/Löschen unter Signalen und langsamen Abgleichen 3/3 in 2,3–2,9 s
  (`l04-after-storm.log`). Löschen mit 1 bzw. 6 gescheiterten Abgleichen: Meldung „… du bist jetzt in
  …“. Pixel dunkel und Desktop hell: Meldung, Liste ohne den gelöschten Haushalt. Startbild Pixel
  hell und Desktop dunkel: Live-Region mit beiden Texten, „den Browser“, offline nach dem Abmelden
  beide Hinweise (`start-after-*.log`, Bilder `start-after-*`). Spätes Löschen: Markierung weg, der
  nächste Start behält den Prüfschlüssel (`c03-after.log`).
- `/security-check` auf den Diff: keine Befunde (kritisch/hoch/mittel/niedrig). Hinweis: Scheitert
  jeder Abgleich nach dem Löschen, steht der gelöschte Haushalt bis zum nächsten Abgleich noch in
  der Liste. Wechselt man zurück, lehnt der Server jedes Schreiben ab (RLS: kein Mitglied mehr). Es
  sind nur eigene Daten auf dem eigenen Gerät. Die Anmeldeseite zeigt nur feste Texte
  (`readRedirectError` bildet URL-Fehler auf zwei Konstanten ab), also kein Text aus der Adresse.
  Die Markierung fällt nur, wenn `resetData` (Engine-Speicher und `cacheStorage.clear()`) wirklich
  aufgelöst hat und kein neueres Löschen begonnen hat.
