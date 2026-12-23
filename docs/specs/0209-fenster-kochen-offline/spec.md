---
status: umgesetzt
datum: 2026-12-23
---

# 0209 — Fenster, Kochen, Offline-Reste

**Quelle:** Review 13 (`tmp/ux-review-13/{offline-einkauf,tastatur-regression,barrierefreiheit,alltag,code}.md`):
O13-01, T13-02 (sollte); O13-02, O13-03, T13-03, T13-04, T13-05, T13-06, T13-07, Y13-03, L13-12,
L13-13, C13-01, C13-02, C13-03, C13-04 (nice-to-have). Enrico hat alle Befunde freigegeben
(23.12.). **Kritischer Pfad:** ja: Anmeldung (C13-02, Ausweg aus dem Startbild), Sync (O13-03,
gehaltenes Speichern der Reise), Zurück-Gerüst (C13-01).

## Ziel

Wer bei wackligem Netz einen Artikel umbenennt oder eine Reise ändert, verliert den getippten Text
nicht mehr still: „Erneut versuchen“ wartet auf das Netz, Schließen fragt, und die Meldung steht
dort, wo man hinschaut. Der Kochmodus lässt sich mit der Tastatur betreten, mit Escape verlassen
und fragt bei laufendem Timer mit derselben Farblogik wie jede Rückfrage. Wer seine Gerätedaten
nicht mehr laden kann, kommt mit „Abmelden“ heraus.

## Nicht-Ziele

- Kein „Abmelden“ auf dem Startbild „Lädt noch …“ (Spec 0203, Entscheidung 2 bleibt).
- Kein Umbau des Zurück-Gerüsts über die Fristen hinaus.
- Keine e2e-Tests (Enricos Vorgabe bis zum Release); die Fälle stehen in
  `tmp/ux-review-11/E2E-VOR-RELEASE.md`.

## Anforderungen

### Offline und Netzabriss

**REQ-001 — Ein getippter Artikelname geht nie still verloren.** In „Artikel bearbeiten“ wartet
„Fertig“ bzw. „Erneut versuchen“ offline (ausgegraut mit Hinweis), solange ein geänderter Name nicht
gespeichert ist; Zurück, ✕ und Tipp daneben fragen „Änderungen verwerfen?“, wenn der Name offline,
nach gescheitertem Speichern oder ungültig nicht ankäme (O13-01). Ohne geänderten Namen schließt
„Fertig“ wie bisher, auch offline. Offline: nur online (Schreiben).

- AC-001: Angenommen „F0209 Seife“ in „F0209 Seife Neu“ umbenannt und das Speichern scheiterte ·
  Wenn das Netz weg ist · Dann ist „Erneut versuchen“ ausgegraut Und ein Tipp darauf lässt das
  Fenster mit „F0209 Seife Neu“ offen Und Zurück fragt „Änderungen verwerfen?“

**REQ-002 — Die Meldung steht oben, ein Satz.** „Nicht gespeichert – keine Verbindung.“ steht in
„Artikel bearbeiten“ oben unter dem Kopf und ersetzt dort den Offline-Hinweis (O13-02). Offline:
wie bisher.

- AC-002: Angenommen das Speichern des Namens scheiterte · Dann steht „Nicht gespeichert – keine
  Verbindung.“ im sichtbaren Bereich des Fensters Und offline nicht zusätzlich „Offline – zum
  Bearbeiten brauchst du Netz“

**REQ-003 — Die Reise hält ihr Speichern.** „Speichern“ im Reise-Fenster wartet auf den Server; reißt
die Verbindung ab, bleiben die getippten Felder mit „Nicht gespeichert – keine Verbindung.“ und
„Erneut versuchen“ (O13-03). Offline: nur online.

- AC-003: Angenommen der Titel „F0209 Reise“ in „F0209 Reise Neu“ geändert · Wenn die Verbindung
  beim Speichern abreißt · Dann bleibt „F0209 Reise Neu“ im Feld mit „Nicht gespeichert – keine
  Verbindung.“ und „Erneut versuchen“ Und kein Toast „Hat nicht geklappt“ Und mit Netz speichert
  „Erneut versuchen“

### Kochen

**REQ-004 — Kochmodus mit Tastatur und klarer Rückfrage.** Der Fokus steht beim Betreten auf dem
Rezepttitel (Überschrift der Seite, Ebene 1) und kehrt beim Verlassen auf „Kochen“ zurück; Escape
tut, was ✕/Zurück tut (mit Rückfrage bei laufendem Timer). „Timer läuft noch“ ist eine Rückfrage,
die etwas verliert: „Beenden“ zerstörerisch, „Weiterkochen“ neutral und Startpunkt des Fokus
(Y13-03, T13-07). Offline: offline vollständig.

- AC-004: Angenommen „Lasagne“ im Kochmodus mit laufendem Timer · Wenn Escape · Dann fragt „Timer
  läuft noch“ Und der Fokus steht auf „Weiterkochen“ Und „Weiterkochen“ ist grau, „Beenden“ nicht
  in Akzentrot
- AC-005: Angenommen „Kochen“ per Enter geöffnet · Dann steht der Fokus auf „Lasagne“ (h1) Und nach
  „Fertig“ wieder auf „Kochen“
- AC-007: Angenommen ein beliebiger Schritt · Wenn Escape · Dann ist das Verlassen gemeint; Pfeile
  blättern wie bisher

**REQ-005 — Beenden landet auf der Rezeptseite (T13-02, L13-13).** Die Folge „Zurück ›
Weiterkochen › Zurück › Beenden“ führt zur Rezeptseite, das nächste Zurück zur Seite davor.
Offline: unabhängig.

- AC-012: Angenommen Kochmodus mit Timer · Wenn Zurück, „Weiterkochen“, Zurück, „Beenden“ (in jeder
  Reihenfolge der Router- und Ebenen-Ereignisse) · Dann steht „/rezept/…“ da Und Zurück führt zu
  „Erleben“

### Anmeldung

**REQ-006 — Ausweg, wenn die Gerätedaten nicht laden.** Scheitert das Laden des Caches
(`stalled: 'failed'`), bietet das Startbild neben „Neu laden“ „Abmelden und Gerätedaten löschen“;
es fragt „Abmelden?“ mit „Die Daten auf diesem Gerät werden gelöscht. Was hier noch nicht gesendet
wurde, geht dabei verloren.“ (zerstörerisch, Start auf „Abbrechen“) und meldet dann wie „Abmelden“
ab (C13-02). Offline: offline vollständig (Abmelden braucht kein Netz).

- AC-009: Angenommen das Laden der Gerätedaten scheiterte · Wenn „Abmelden und Gerätedaten löschen“
  und „Abmelden“ · Dann ist die Person abgemeldet Und die Gerätedaten sind gelöscht Und ein
  späteres Sitzungsereignis öffnet nichts; lässt sich das Gerät nicht leeren, ist sie trotzdem
  abgemeldet mit dem bekannten Hinweis, und der nächste Start leert nach
- AC-010: Angenommen das Startbild „Lädt noch …“ · Dann gibt es dort kein „Abmelden“

### Zurück-Gerüst und Fokus

**REQ-007 — Fristen eines schließenden Fensters passen zueinander.** Die Parameter-Sperre
(`CLOSING_LOCK_MAX_MS`) gilt so lange, wie ein mit ✕ schließendes Fenster die History halten darf
(`CLOSING_WINDOW_MAX_MS`, beide 3 s). Läuft die Frist ab, gilt das Fenster als geschlossen, auch in
der Adresse; ein verspätetes Zurück beendet es nur noch (C13-01). Offline: unabhängig.

- AC-011: Angenommen ✕ eines Fensters, dessen Zurück erst nach 3 s ankommt · Dann ist das Fenster
  nach 3 s zu (auch in der Adresse) Und das späte Zurück fragt nichts und geht keinen weiteren
  Schritt

**REQ-008 — Ein Weg, den Fokus zurückzugeben.** Fenster, Eintrag neben der Liste, Toast und
Kochmodus nutzen einen Fokus-Merker und eine Wiederfindung (`return-focus.ts`: `focusMark`,
`findAgain`, `returnFocusWhenShown`), die nur sichtbare Elemente nimmt (C13-03). Offline:
unabhängig.

- AC-013: Angenommen ein Knopf wurde neu gezeichnet · Dann findet der Merker ihn über seine testID,
  nie einen versteckten
- AC-014: Angenommen der Knopf erscheint erst später wieder · Dann bekommt er den Fokus, sobald er
  sichtbar ist, außer jemand hat den Fokus inzwischen woanders hingesetzt

**REQ-009 — Tests für die neuen Abläufe.** Kochmodus als Zurück-Ebene (AC-012), Artikel-Name bei
Netzabriss (AC-001, reine Logik `articleNameExit`), „Alle zurücknehmen“ der Agent-Karten (`undoAll`
statt Quelltext-Regex) sind unit-getestet (C13-04). Offline: unabhängig.

## Entscheidungen

1. O13-01: Die Logik „was tun Fertig und Schließen mit einem getippten Namen“ ist reine Logik in
   core (`articleNameExit`); ein ungültiger Name zählt als „käme nicht an“ und fragt beim
   Schließen. Spec 0183 („Schließen behält die Änderungen wie Fertig“) gilt weiter für den
   Normalfall, weil das Verlassen des Feldes speichert.
2. O13-02: Die Meldung ersetzt oben den Offline-Hinweis, statt unter dem Namensfeld zu stehen: dort
   schaut man nach dem Tipp auf den Kopf hin, und so bleibt es ein Satz.
3. O13-03: Die Reise nutzt `useHeldSave` und `commitHeld` wie „Posten bearbeiten“. `updateTrip`
   setzt Werte; neue Mitreisende bekommen beim Wiederholen eine neue Zeilen-Id. Kam die erste
   Anfrage doch an, lehnt der Server die doppelte Person ab (Hinweis im Fenster), der Delta-Sync
   bringt den echten Stand (siehe Risiken).
4. T13-07/Y13-03: „Timer läuft noch“ ist zerstörerisch (`destructive: true`): Die Timer enden mit
   dem Kochmodus. Damit gilt die Farblogik aller Rückfragen und der Fokus startet auf
   „Weiterkochen“. Ersetzt in Spec 0196, AC-003 nur die Farbe, nicht den Text.
5. C13-02: Der Ausweg steht nur bei `failed`, nicht bei „Lädt noch …“ (dort kann es noch klappen).
   Die Zahl der ungesendeten Änderungen ist nicht lesbar (der Cache lädt ja nicht), darum nennt die
   Frage den Verlust ohne Zahl. Abmelden selbst ist unverändert (`signOut`).
6. C13-01: Beide Fristen 3 s (`CLOSING_WINDOW_MAX_MS = CLOSING_LOCK_MAX_MS`). Nach Ablauf schließt
   das Gerüst das Fenster selbst (`close`), damit es nach dem Ende der Sperre nicht wieder aufgeht.
7. T13-02/L13-13: In 12 Browserläufen (Chromium 6, WebKit 6, Wartezeiten 0,3–1,5 s) und im
   Gerüst-Test mit beiden Ereignisreihenfolgen nicht nachvollziehbar; nicht umgebaut. Wahrscheinliche
   Ursache unter Last ist C13-01 (spätes Zurück nach 3 s), das jetzt behoben ist.
8. C13-03: Ein globaler `focusin`-Merker in `return-focus.ts` statt zwei; die Rückfälle bleiben je
   Ort (Fenster: Seitenüberschrift, Toast: Hauptbereich, Eintrag neben der Liste: keiner), weil sie
   verschiedenes bedeuten.
9. Tastatur im iPhone-Simulator (Safari, iOS 27.2, Last < 11, Videos `tmp/ux-review-13/fix-0209/sim/v/`):
   T13-03 (0/5) und T13-06 (0/5) nicht nachvollziehbar: der Cursor erscheint erst im Feld, in hh1
   fährt er im Feld mit dem Fenster (`hh1-pair.png`). L13-12 (0/2) nicht nachvollziehbar.
   T13-04 nachvollzogen (3/4: unter „Gäste“ 90–180 ms leer, `ke1-cs.png`, `ke234.png`) und T13-05
   (1/3, `kx2-cs.png`: Fenster steht ~80 ms, springt dann) sind Zeichenlücken von WebKit, während
   der Inhalt mit der Tastatur fährt (`rideFrom`, Spec 0184) bzw. die Tastatur geht; beides nicht
   geändert, weil eine Änderung am Tastatur-Motor eine eigene Messrunde braucht (siehe Offene
   Fragen).

## Offene Fragen

1. OFFEN: T13-04 und T13-05 (Grenze WebKit-Zeichnen) gehören in die nächste Tastatur-Messrunde.
   T13-03 in der installierten App (Review: 1/3) ist nicht nachgemessen, nur Safari.

## Daten

Keine Schema-Änderung. Die Reise wird wie bisher mit `updateTrip` geschrieben, nur gehalten.
Testdaten mit Präfix „F0209“ (Artikel, Reise) wurden angelegt und wieder gelöscht.

## Risiken

| Risiko                                                                                   | Gegenmaßnahme                                                                                   | Test                                  |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------- |
| Ausweg „Abmelden“ löscht offline Abgehaktes, das sonst noch ankäme                       | Nur bei `failed` (Cache unlesbar, Warteschlange ohnehin nicht sendbar); Rückfrage nennt Verlust | AC-009, AC-010                        |
| Abmelden aus dem Startbild scheitert am kaputten Speicher und lässt die Sitzung offen    | `signOutHere` meldet in jedem Fall ab, merkt das Leeren für den nächsten Start                  | `auth.test` AC-009 (zweiter Fall)     |
| Späte Sitzungsereignisse öffnen nach dem Abmelden die App                                | `active` ist leer; Ereignisse des alten Kontos öffnen nichts                                    | `auth.test` AC-009                    |
| Gehaltenes Reise-Speichern doppelt: erste Anfrage kam doch an, Wiederholung mit neuer Id | Server lehnt doppelte Person ab (Eindeutigkeit Reise/Person), Hinweis im Fenster, Delta-Sync    | bestehende pgTAP-Tests `trip_members` |
| Fristablauf schließt ein Fenster, dessen Zurück doch noch kommt: zweiter Schritt zurück  | `closedLate`: das späte Zurück auf die eigene Seite wird nur beendet                            | AC-011                                |
| Fokus springt auf ein verstecktes oder fremdes Element                                   | `findAgain` nimmt nur Sichtbares; Rückgabe nur, solange der Fokus verloren ist                  | AC-013, AC-014                        |
| Fremder Haushalt, ungültige Eingabe                                                      | unverändert: RLS und Befehle; diese Spec ändert keinen Schreibweg                               | bestehende pgTAP-Tests                |

## Umsetzung

- [x] 1. Artikel: `articleNameExit`, „Erneut versuchen“ offline gesperrt, Schließen fragt, Meldung
      oben (AC-001, AC-002)
- [x] 2. Reise: gehaltenes Speichern (AC-003)
- [x] 3. Kochmodus: Escape, Fokus, zerstörerische Rückfrage (AC-004, AC-005, AC-007)
- [x] 4. Zurück-Gerüst: Fristen, spätes Zurück, Kochmodus-Test (AC-011, AC-012)
- [x] 5. Startbild: Ausweg bei `failed` (AC-009, AC-010)
- [x] 6. Fokus-Merker zusammengeführt (AC-013, AC-014)
- [x] 7. Agent-Karten: `undoAll` statt Regex (REQ-009)
- [x] 8. iPhone-Simulator: T13-03, T13-04, T13-05, T13-06, L13-12 nachgemessen (Entscheidung 9)
- [x] Nachweis: `pnpm format:check && pnpm check` grün, `/security-check` über den Diff

## Nachweis

- Rot zuerst: `tmp/ux-review-13/fix-0209/red/` (core: `articleNameExit`, `cookingKey`,
  `leaveCookingPrompt` destructive, `undoAll`; ui: Fokus-Merker; Gerüst: Fristen C13-01; Browser:
  Artikel „Erneut versuchen“ offline aktiv und schließt, Meldung bei y 864 von 839).
- Grün: core, ui (`return-focus`, `overlay`, `list-detail`), `auth.test` (59), `agent-0204.test.mjs`
  (5), `history-layers` (14); `pnpm format:check && pnpm check` grün.
- Browser (Playwright, eigene Skripte unter `tmp/ux-review-13/fix-0209/`): O13-01/O13-02 auf Pixel
  hell und iPhone hell/dunkel (Meldung oben, „Erneut versuchen“ offline gesperrt, Zurück fragt,
  Kopf einzeilig); O13-03 (Wert bleibt, „Erneut versuchen“ speichert); C13-02 (zweiter Knopf,
  Rückfrage startet auf „Abbrechen“, Abmelden klappt auch mit kaputtem Speicher); Y13-03/T13-07 am
  Desktop (H1 „Lasagne“ fokussiert, Escape zurück mit Fokus auf „Kochen“, Rückfrage startet auf
  „Weiterkochen“, „Beenden“ zerstörerisch); T13-02 Chromium 6/6, WebKit 6/6 ohne Fehler.
- iPhone-Simulator: siehe Entscheidung 9.
- `/security-check` über den Diff: 0 Befunde, 1 Hinweis (Zahl ungesendeter Änderungen auf dem
  Startbild nur im seltenen Fall lesbar; Text nennt den Verlust, bewusst ohne Zahl, Risiken Zeile 1).
