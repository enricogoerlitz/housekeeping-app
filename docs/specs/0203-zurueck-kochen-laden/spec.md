---
status: umgesetzt
datum: 2026-12-22
---

# 0203 — Zurück, Fenster, Kochen, Laden

**Quelle:** Review 12 (`tmp/ux-review-12/{alltag,code,tastatur-regression,android-chrome,barrierefreiheit,desktop,zwei-personen,offline-einkauf}.md`):
L12-03, T12-02, L12-04, C12-02 (sollte); C12-03, C12-04, C12-05, C12-06, C12-07, D12-01, D12-02,
L12-05, Z12-03, Z12-04, Z12-05, O12-02, O12-05, T12-03/A12-05/Y12-07, T12-04, T12-05, T12-06
(nice-to-have). Enrico hat alle Befunde freigegeben (22.12.). **Kritischer Pfad:** ja: Anmeldung
(L12-04, Laden des Caches beim Start), Sync (C12-04, gehaltenes Speichern).

## Ziel

Zurück und Escape tun überall, was ✕ tut: der Kochmodus mit laufendem Timer fragt, ein Rezept
rechts neben der Liste schließt sich, ein Neuladen hinterlässt keinen toten Zurück-Schritt. Neu
laden unter Last meldet niemanden mehr ab. Rückfragen beginnen auf der sicheren Antwort, ohne
Fokusring nach einem Tipp. Wer gleichzeitig mit der Partnerin arbeitet, verliert keinen getippten
Text und sieht ehrlich, was nicht gespeichert wurde.

## Nicht-Ziele

- T12-02 (Zurück nach „Weiter bearbeiten“ verlässt die Seite): in rund 20 Läufen (Chromium,
  WebKit, iPhone-Safari, mit Live-Änderungen der Partnerin) nicht nachvollziehbar; kein Umbau auf
  Verdacht. Die neuen Tests des Zurück-Gerüsts (AC-008, AC-009) halten das erwartete Verhalten fest.
- T12-04 (abgelöster Cursor beim Öffnen von „Haushalt umbenennen“, nur installierte App, 1 Bild
  bei geringer Last): nicht nachgemessen, offen; siehe Entscheidung 10.
- Kein „Abmelden“ auf dem Startbild, das länger lädt (Entscheidung 2).

## Anforderungen

### Kochen

**REQ-001 — Zurück im Kochmodus fragt bei laufendem Timer.** Zurück-Taste, Zurück-Geste und
Browser-Zurück fragen wie „Fertig“ „Timer läuft noch“, solange ein Timer läuft (L12-03). Offline:
offline vollständig.

- AC-001: Angenommen „Lasagne“ im Kochmodus mit laufendem Timer in Schritt 2 · Wenn Zurück · Dann
  fragt „Timer läuft noch“ Und „Weiterkochen“ lässt Schritt 2 und den Timer stehen
- AC-002: Angenommen dieselbe Frage · Wenn „Beenden“ · Dann steht die Rezeptseite da Und das
  nächste Zurück geht zur Seite davor; ohne Timer verlässt Zurück den Kochmodus ohne Frage

**REQ-002 — Beide „Fertig“ im letzten Schritt tun dasselbe.** Das „Fertig“ oben fragt im letzten
Schritt wie das unten „Heute gekocht eintragen?“ (L12-05). Offline: wie unten (fragt online).

- AC-003: Angenommen „Pfannkuchen“, heute nicht gekocht, letzter Schritt · Wenn „Fertig“ oben ·
  Dann fragt „Heute gekocht eintragen?“ wie „Fertig“ unten

### Laden beim Start

**REQ-003 — Langsames oder gescheitertes Laden meldet nicht ab.** Die 10-s-Notbremse beim Laden
des Caches entfällt: Nach 10 s sagt das Startbild „Lädt noch …“, das Laden läuft weiter und öffnet
die App, sobald es fertig ist; scheitert es, bleibt die Sitzung, und „Neu laden“ versucht es neu
(L12-04). Offline: offline vollständig (Cache auf dem Gerät).

- AC-004: Angenommen das Laden des Caches dauert 16 s · Wenn 10 s vergangen sind · Dann steht
  „Lädt noch … Die Daten auf diesem Gerät brauchen gerade länger als sonst.“ mit „Neu laden“ Und
  nach dem Laden öffnet die App Und niemand wird abgemeldet
- AC-005: Angenommen das Laden des Caches scheitert · Dann steht „Die Daten auf diesem Gerät ließen
  sich nicht laden. Du bleibst angemeldet.“ mit „Neu laden“ Und die Sitzung bleibt
- AC-006: Angenommen der Cache lädt noch · Wenn ein Sitzungsereignis desselben Kontos kommt · Dann
  öffnet die App nicht vor dem Ende des Ladens
- AC-007: Angenommen der Cache lädt langsam · Wenn abgemeldet wird oder der Server die Sitzung
  ablehnt · Dann ist die Person abgemeldet Und das späte Ende des Ladens öffnet nichts

### Zurück-Gerüst

**REQ-004 — Das Zurück-Gerüst ist getestete reine Logik.** Die History-Logik aus Spec 0190 steht
in `packages/core/src/history-layers.ts` mit Unit-Tests; `url-state.ts` verdrahtet nur den Browser
(C12-02). Offline: unabhängig vom Netz.

- AC-008: Angenommen eine Ebene (Fenster, Menü) ist offen · Wenn Zurück · Dann fragt die Ebene und
  ihr Eintrag bleibt, bis sie entschieden hat; schließt sie sich selbst, geht es einen Schritt
  zurück, ein inzwischen geöffnetes Ziel wartet darauf; ein ausbleibendes Zurück hält die History
  höchstens `OWN_BACK_MAX_MS` (1 s)
- AC-009: Angenommen ein Fenster mit Änderungen · Wenn Zurück · Dann fragt es wie ✕ Und
  „Verwerfen“ schließt es mit einem Zurück, an der Frage vorbei

**REQ-005 — Kein Hängen, kein toter Schritt.** Ein mit ✕ schließendes Fenster hält die History
höchstens 3 s (C12-03); Zurück oder Vor auf einen nach Neuladen übrig gebliebenen Ebenen-Eintrag
geht gleich weiter (C12-05). Offline: unabhängig vom Netz.

- AC-010: Angenommen ✕ schließt ein Fenster und dessen Zurück kommt nie an · Wenn 3 s vergangen
  sind · Dann sind die gehaltenen Schreibvorgänge geschrieben Und kommt es rechtzeitig, ändert die
  Frist nichts
- AC-011: Angenommen der Kochmodus mit Timer wurde neu geladen · Wenn Zurück · Dann steht mit einem
  Schritt die Rezeptseite da (auch Vor springt über die Kopie); ohne Navigation-API bleibt alles
  wie vor Spec 0190

### Fokus

**REQ-006 — Fokusring nur nach Tastatur-Navigation.** Tippen in ein Feld (Enter, Pfeile,
Rücktaste) zählt nicht als Tastatur-Navigation; ein Fokus per Skript nach einem Tipp zeigt keinen
Ring, auch nicht den des Browsers (T12-03, A12-05). Offline: unabhängig.

- AC-012: Angenommen ein Text im Feld getippt · Wenn danach eine Rückfrage aufgeht · Dann ohne
  Fokusring; Tab und Escape zählen weiter als Tastatur; ein Tipp vor der ersten Abfrage zählt
- AC-013: Angenommen ein Tipp · Wenn ein Skript den Fokus auf einen Knopf setzt · Dann kein Ring,
  auch wo der Browser ihn `:focus-visible` nennt

**REQ-007 — Rückfragen beginnen auf der sicheren Antwort.** Auch wenn ein Feld darunter den Cursor
hatte, landet der Fokus in der Rückfrage auf „Abbrechen“ bzw. „Weiter bearbeiten“, nicht auf dem
Rahmen; „Liste leeren“ ist zerstörerisch und beginnt auf „Abbrechen“ (Y12-07). Offline: unabhängig.

- AC-014: Angenommen „Posten bearbeiten“ mit getipptem Zusatz · Wenn Escape · Dann beginnt
  „Änderungen verwerfen?“ auf „Weiter bearbeiten“ Und „Einkaufsliste leeren?“ beginnt auf „Abbrechen“

**REQ-008 — Ein Eintrag rechts neben der Liste ist eine Ebene.** Auf dem Desktop schließen Zurück
und Escape ein Rezept, Restaurant, eine Aktivität, einen Artikel oder Markt rechts neben der Liste
so wie ✕; der Fokus geht beim Öffnen auf ✕ (sonst die Überschrift) und beim Schließen zurück zum
Auslöser (D12-01, D12-02). Offline: unabhängig.

- AC-015: Angenommen „Lasagne“ rechts neben der Rezeptliste · Wenn Zurück oder Escape · Dann ist es
  geschlossen und Erleben bleibt Und der Fokus steht wieder auf „Lasagne“ in der Liste

### Fenster und Text

**REQ-009 — Menge im Posten-Fenster sagt, dass sie sofort gilt.** Die Zeile „Menge“ mit Stepper
trägt „Gilt sofort“, weil „+“/„−“ ohne „Speichern“ wirken (T12-06). Offline: wie bisher.

- AC-022: Angenommen „Avocado“ mit Anzahl · Wenn das Posten-Fenster aufgeht · Dann steht unter
  „Menge“ „Gilt sofort“

**REQ-010 — Der KI-Agent behält getippten Text.** ✕ und Wiederöffnen behalten den Entwurf je Chat
für die Dauer der Sitzung (T12-05). Offline: offline vollständig (nur auf dem Gerät).

- AC-019: Angenommen „F0203 Entwurf bleibt“ im KI-Agent getippt · Wenn ✕ und wieder öffnen ·
  Dann steht der Text noch im Feld

**REQ-011 — Gelöschter Kalendereintrag meldet sich auch als Toast.** Löscht die Partnerin den
Eintrag, dessen Fenster offen ist, sagt ein Toast es einmal; das Fenster scrollt nicht (Z12-04).
Offline: wie bisher.

- AC-023: Angenommen das Fenster des Eintrags „F0203 Suppe“ ist offen, weiter unten wird getippt ·
  Wenn die Partnerin den Eintrag löscht · Dann sagt ein Toast „„F0203 Suppe“ wurde gelöscht. Dein
  Text bleibt hier, bis du das Fenster schließt.“

**REQ-012 — Gehaltenes Speichern hält nur sich selbst.** `commitHeld` hält nur den Befehl, den es
gerade ausführt; ein zweites Speichern während des Wartens auf den Server läuft normal (C12-04).
Offline: Schreiben bleibt online.

- AC-020: Angenommen ein gehaltenes Speichern wartet auf den Server · Wenn ein zweites startet ·
  Dann ist das zweite nicht gehalten

**REQ-013 — Tastatur-Prüfungen an einer Stelle.** `use-layout-keyboard` nutzt `isTextField` aus
`dom-input`, `layout-keyboard` die Schwelle `KEYBOARD_MIN` aus `keyboard-state` statt eigener
Kopien (C12-06). Offline: unabhängig.

**REQ-014 — Toast gibt die Maus frei.** Verlässt die Maus über einem Toast das Fenster, läuft er
weiter ab (C12-07). Offline: unabhängig.

- AC-021: Angenommen die Maus steht auf einem Toast · Wenn sie das Fenster verlässt oder das Fenster
  den Fokus verliert · Dann läuft der Toast weiter ab; ein Wechsel auf ein anderes Element allein
  gibt nicht frei

**REQ-015 — Gelöschtes Rezept im Bearbeiten behält den Text.** Löscht die Partnerin ein Rezept, das
hier bearbeitet wird, bleibt die Seite im Bearbeiten mit „„<Titel>“ wurde gelöscht. Dein Text
bleibt hier, bis du die Bearbeitung schließt.“; Speichern ist aus (Z12-05). Offline: wie bisher.

- AC-024: Angenommen „F0203 Kuchen“ im Bearbeiten mit getipptem Text · Wenn die Partnerin es löscht ·
  Dann bleibt der Text sichtbar mit dem Hinweis Und ein Toast sagt es

**REQ-016 — Verschieben eines gelöschten Eintrags ist kein Erfolg.** Verschieben im Kalender
meldet „„<Titel>“ gibt es nicht mehr“ statt „→ Fr 25.12. · Rückgängig“ (Z12-03). Offline: nur
online.

- AC-016: Angenommen ein inzwischen gelöschter Eintrag · Wenn verschoben · Dann wird nichts
  geschrieben und der Befehl meldet `false`

**REQ-017 — Version zu alt nennt wartende Änderungen.** Der Hinweis „Version zu alt“ sagt, wie
viele offline gemachte Änderungen nach dem Neuladen gesendet werden (O12-05). Offline: zeigt den
Stand des Geräts.

- AC-017: Angenommen 1 bzw. 3 Änderungen warten · Dann „1 Änderung wird nach dem Neu laden
  gesendet“ bzw. „3 Änderungen werden nach dem Neu laden gesendet“; 0 sagt nichts

**REQ-018 — Artikel umbenennen bei Netzabriss hält das Fenster.** „Artikel bearbeiten“ wartet wie
„Posten bearbeiten“ (Spec 0192, REQ-005) auf den Server; reißt das Netz ab, bleibt das Fenster mit
dem getippten Namen und „Erneut versuchen“ (O12-02). Offline: nur online.

- AC-018: Angenommen „Avocado“ in „Avocado F0203“ umbenannt · Wenn die Verbindung beim Speichern
  abreißt · Dann bleibt das Fenster mit „Avocado F0203“ und „Erneut versuchen“ Und der Name wird
  zurückgenommen

## Entscheidungen

1. **Ersetzt Spec 0093, AC-011 und Entscheidung 5** (Notbremse nach 10 s mit „Anmelden hat nicht
   geklappt“). Unter Last (Review 12: Last 14–16) dauerte das Laden aus IndexedDB länger als 10 s,
   jede Wiederholung meldete wieder ab. Jetzt wartet nur die Sitzungs-Warteschlange höchstens 10 s;
   das Laden selbst läuft weiter.
2. Kein „Abmelden“ auf dem Startbild „Lädt noch …“: Abmelden löscht den Cache und die
   Warteschlange; offline Abgehaktes ginge verloren. „Neu laden“ reicht; Abmelden bleibt in der App.
3. Der Kochmodus ist nur eine Zurück-Ebene, solange ein Timer läuft (Skill
   `mobile-sheets-keyboard`, Regel 9); ohne Timer gibt es nichts zu verlieren.
4. Tote Kopien nach Neuladen erkennt das Gerüst an der Adresse, nicht an der Eintrags-Id: der
   Router gibt dem gezeigten Eintrag beim Neuladen eine neue Id.
5. `CLOSING_WINDOW_MAX_MS = 3000`: länger als jedes beobachtete Zurück unter Last, kurz genug, dass
   eine danach geöffnete Seite nicht verloren wirkt.
6. „Liste leeren“ ist zerstörerisch (rot, Start auf „Abbrechen“), wie „Löschen“ überall.
7. T12-06 nur als Hinweis „Gilt sofort“; die Menge weiter sofort zu speichern ist richtig für den
   Einkauf (der Stepper wirkt auch in der Liste sofort).
8. T12-05 als Entwurf statt Rückfrage: der KI-Agent ist kein Fenster mit „Speichern“; der Entwurf
   lebt im Speicher der Sitzung (`useKeptDraft`), nicht im Cache.
9. D12-01: die Ebene gibt es nur auf breiten Bildschirmen mit Eintrag und ✕; auf dem Telefon ist der
   Eintrag eine eigene Seite. Escape schließt nur, wenn kein Feld den Fokus hat und nichts darüber
   steht. Z12-04: Toast statt Scrollen, weil das Feld unter dem Finger sonst wegliefe. Z12-05: die
   Seite bleibt im Bearbeiten, „Speichern“ ist aus; Schließen verwirft wie immer mit Rückfrage.
10. OFFEN: T12-04 tritt nur in der installierten App auf und dauerte bei geringer Last 1 Bild
    (`hideCaret` in `keyboard.web.ts` greift beim Antippen). Ohne Nachmessung in der installierten
    App wird nichts geändert; Kandidat für die nächste Tastatur-Nachmessung.

## Daten

Keine Schema-Änderung. Gelesen und geschrieben wird wie bisher; der KI-Agent-Entwurf liegt nur im
Speicher der Sitzung. Keine personenbezogenen Daten neu.

## Risiken

| Risiko                                                                                          | Gegenmaßnahme                                                                           | Test                   |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------- |
| Ohne Notbremse hängt der Start für immer bei kaputtem Browser-Speicher                          | Nach 10 s „Lädt noch …“ mit „Neu laden“; Fehler zeigt „ließen sich nicht laden“         | AC-004, AC-005         |
| Spätes Laden öffnet die App für ein abgemeldetes oder anderes Konto                             | Ergebnis gilt nur, wenn das Konto noch das aktive ist; Abmelden setzt `loaded` zurück   | AC-007                 |
| Vom Server abgelehnte Sitzung bleibt während langsamen Ladens offen                             | Ablehnung läuft weiter durch die Warteschlange, die höchstens 10 s auf das Laden wartet | AC-007                 |
| Sitzungsereignis desselben Kontos öffnet die App mit halbem Cache                               | `enter` kehrt zurück, solange das Laden für dieses Konto läuft                          | AC-006                 |
| Fehler beim Laden wird verschluckt                                                              | Zustand `stalled: 'failed'` sichtbar, Warnung im Log ohne Daten                         | AC-005                 |
| Spätes Laden schreibt nach dem Abmelden Warteschlange und Meta zurück (Security-Check, niedrig) | `load`/`readDeviceState` prüfen `cleared` vor jedem Schreiben                           | `backend.test` AC-007  |
| Gehaltenes Speichern hält fremde Befehle und nimmt sie bei Netzabriss mit zurück                | `holding` nur während des synchronen Laufs                                              | AC-020                 |
| Zurück-Gerüst hält History-Schreibvorgänge ewig (Navigation hängt)                              | Fristen `OWN_BACK_MAX_MS`, `CLOSING_WINDOW_MAX_MS`                                      | AC-008, AC-010         |
| Ungültige Eingabe / fremder Haushalt                                                            | unverändert: RLS und Befehle; diese Spec ändert keinen Schreibweg                       | bestehende pgTAP-Tests |

## Umsetzung

- [x] 1. Kochmodus: Zurück-Ebene bei laufendem Timer, beide „Fertig“ gleich (AC-001–AC-003)
- [x] 2. Auth: Notbremse ersetzt, Startbild „Lädt noch …“/„Neu laden“ (AC-004–AC-007)
- [x] 3. Zurück-Gerüst nach `core/history-layers.ts`, Fristen und tote Kopien (AC-008–AC-011)
- [x] 4. Fokusring und sichere Antwort, „Liste leeren“ zerstörerisch (AC-012–AC-014)
- [x] 5. Liste und Detail als Ebene mit Fokus (AC-015)
- [x] 6. Zwei Personen: Verschieben, Toast, Rezept im Bearbeiten (AC-016, AC-023, AC-024)
- [x] 7. Offline: Version zu alt, Artikel umbenennen, `commitHeld` (AC-017, AC-018, AC-020)
- [x] 8. Kleinkram: „Gilt sofort“, KI-Entwurf, Tastatur-Prüfungen, Toast-Maus (AC-019, AC-021,
      AC-022, REQ-013)
- [x] 9. Skill `mobile-sheets-keyboard` Regel 9 nachgezogen
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, `/security-check` über den
      Diff

## Nachweis

- Rot zuerst: `tmp/ux-review-12/fix-0203/red/` (Kochmodus-Zurück im Browser „asks? false“,
  `auth` 5 rot, Fokusring, Rückfrage-Fokus, History C12-03/C12-05, `kept-draft`).
- Browser (Port 8106, Telefon und Desktop, hell und dunkel; Chromium und WebKit): AC-001/002 in
  beiden Engines und in iPhone-Safari; AC-003 („Pfannkuchen“) oben und unten fragt; AC-004/005 mit
  16 s verzögertem bzw. kaputtem IndexedDB: Text nach 12 s, App nach 20 s, keine Abmeldung; AC-011
  nach Neuladen ein Schritt zur Rezeptseite; AC-012–AC-014 ohne Ring, Start auf der sicheren
  Antwort (auch iPhone-Safari); AC-018 mit abgebrochenen Schreibabrufen; AC-019, AC-022; D12 und
  Z12-04/05 mit Screenshots in `tmp/ux-review-12/fix-0203/c/`.
- `/security-check` (22.12.): 0 kritisch/hoch/mittel; 1 niedrig behoben (siehe Risiken); Hinweise:
  kein „Abmelden“ auf dem Startbild (Entscheidung 2), „Neu laden“ wirkt nur im Web (nur PWA).
- T12-02: rund 20 Läufe (Chromium 10, WebKit 6, iPhone-Safari 4) mit Live-Änderungen, nie
  nachvollziehbar.
