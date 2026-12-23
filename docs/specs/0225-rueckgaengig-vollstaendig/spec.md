---
status: umgesetzt
datum: 2026-12-23
---

# 0225 — „Rückgängig“ bringt alles zurück

**Quelle:** Review 16, Befunde L16-01 (= C16-02), L16-02 (= C16-01), C16-04
(`tmp/ux-review-16/alltag.md`, `code.md`). **Kritischer Pfad:** ja: Migration, Löschen, Haushaltstrennung.

## Ziel

Wer aus Versehen etwas löscht und „Rückgängig“ tippt, hat danach wieder genau das, was vorher da
war: auch die Kommentare und Sterne der anderen Person, die Haken der Packliste und die Notizen zu
einzelnen Terminen. Ein getippter Kommentar übersteht den Wechsel des Haushalts.

## Nicht-Ziele

- Die Löschfragen nennen Kommentare und Sterne von Eintrag und Reise weiter nicht (L16-03).
- „Rückgängig“ bleibt an das Gerät und die Person gebunden, die gelöscht hat, und an eine Stunde.
- Die Verknüpfung eines Trainings mit einem gelöschten Eintrag (Sport) kommt weiter nicht zurück
  (erledigt mit 0229).

## Anforderungen

**REQ-001 — Kalendereintrag: Kommentare kommen zurück.** „Rückgängig“ nach dem Entfernen eines
Eintrags bringt unter „Wie war's?“ Sterne und Kommentare aller Personen zurück, jeden bei seiner
Person. Quelle: L16-01, C16-02. Offline: nur online (unverändert, Spec 0218, REQ-002).

- AC-001: Angenommen Enrico und Nadja haben einen vergangenen Eintrag mit Sternen und Kommentar
  bewertet · Wenn Enrico ihn entfernt und „Rückgängig“ tippt · Dann stehen beide Kommentare wieder da
- AC-002: Angenommen nicht die Person, die gelöscht hat, legt den Eintrag mit derselben Id neu an,
  oder es ist mehr als eine Stunde her · Dann kommen weder Sterne noch Kommentare zurück

**REQ-002 — Reise: Haken, Sterne und Kommentare kommen zurück.** Quelle: L16-02, C16-01 (Spec 0218,
REQ-002, AC-006). Offline: nur online (unverändert).

- AC-003: Angenommen „2 von 3 gepackt“ · Wenn ich die Reise lösche und „Rückgängig“ tippe · Dann
  steht wieder „2 von 3 gepackt“, mit Person und Uhrzeit, auch auf dem anderen Gerät
- AC-004: Angenommen eine Reise mit Sternen und Kommentaren beider Personen · Wenn Nadja sie löscht
  und „Rückgängig“ tippt · Dann sind beide Bewertungen wieder da, jede bei ihrer Person
- AC-005: Angenommen jemand aus einem anderen Haushalt, abgemeldet, die andere Person oder dieselbe
  nach mehr als einer Stunde · Wenn sie eine Reise mit dieser Id anlegt · Dann kommt keine
  Bewertung zurück
- AC-006: Angenommen ich schicke mit dem Anlegen eigene Angaben zu Sternen, Kommentar oder Person ·
  Dann lehnt der Server sie ab; zurück kommt nur, was er selbst beim Löschen gemerkt hat

**REQ-003 — Rezept, Restaurant, Aktivität: dieselbe Lücke.** „Rückgängig“ bringt auch die
Kommentare unter „Kommentare“ zurück (mit Autor und Tag) sowie bei Serien die Endzeit und die
Notizen zu einzelnen Terminen. Heute bietet nur der KI-Agent beim Löschen einer Sammlung
ein „Rückgängig“ dafür an; Rezept-, Restaurant- und Aktivitätsseite fragen vorher und bieten keins.
Quelle: beim Prüfen gefunden. Offline: nur online (unverändert).

- AC-007: Angenommen ein Rezept, ein Restaurant oder eine Aktivität mit Kommentaren von Enrico und
  Nadja · Wenn Enrico es löscht und „Rückgängig“ tippt · Dann sind beide Kommentare wieder da, mit
  ihrem Autor und ihrem Tag
- AC-008: Angenommen Enrico legt nach dem Löschen einen eigenen Kommentar mit der Id von Nadjas
  Kommentar an · Wenn er „Rückgängig“ tippt · Dann bleibt seiner seiner: Er trägt nie Nadjas Namen
- AC-009: Angenommen Nadja hat den Haushalt inzwischen verlassen · Dann kommt ihr Kommentar ohne
  Namen zurück (wie Spec 0109)
- AC-010: Angenommen eine Serie mit Endzeit, einem verschobenen Termin mit Endzeit und einer Notiz
  zu einem Termin · Wenn ich das Rezept, Restaurant oder die Aktivität lösche und „Rückgängig“
  tippe · Dann ist alles davon wieder da

**REQ-004 — Haushaltswechsel verwirft keinen Kommentar-Entwurf.** Steht am Desktop rechts neben der
Liste ein Rezept, Restaurant oder eine Aktivität mit angefangenem Kommentar und ich wechsle den
Haushalt, kommt kein „„X“ wurde gelöscht“, und der Entwurf steht nach der Rückkehr noch da. Quelle:
C16-04 (Rückschritt aus Spec 0220, REQ-008). Offline: offline vollständig.

- AC-011: Angenommen ein Entwurf unter „Torte“ in der rechten Spalte · Wenn ich den Haushalt wechsle
  · Dann kommt kein Hinweis Und zurück im Haushalt steht der Entwurf unter „Torte“
- AC-012: Angenommen Nadja löscht „Torte“, während ich tippe · Dann kommt der Hinweis mit dem
  Getippten (unverändert, Spec 0220, AC-012)

## Entscheidungen

1. Sterne und Kommentare einer Reise merkt der Server beim Löschen selbst (Trigger an `trips`,
   `private.deletions`, Art `trip`), wie bei Besuchen (Spec 0079). Das Gerät schickt sie nie: So
   kann niemand eine fremde Bewertung erfinden, und die heute ausgelieferte App profitiert mit.
2. Die Haken kommen wie bei einer einzelnen Reisetasche über `restore_packing_items` (Spec 0012).
   Dort gilt weiter: „Gepackt von“ kommt vom Gerät und muss Mitglied des Haushalts sein.
3. Bei Rezept, Restaurant und Aktivität ergänzt ein Trigger an `private.deletions` den Schnappschuss;
   so bleiben die drei Lösch-Funktionen, wie sie sind. Zurück bringt es `private.restore_item_extras`.
4. Ein zurückgeholter Kommentar behält seinen Tag, zeigt aber „bearbeitet“: Der Abgleich braucht
   eine neue Änderungszeit, und daran erkennt die App „bearbeitet“. Lieber der richtige Tag.
5. Restaurant und Aktivität erreicht im Moment kein Knopf. Ihre Server-Funktionen sind trotzdem
   mitgezogen: gleiche Lücke, gleiche Zeile, und sonst fehlt es beim nächsten „Rückgängig“ dort.
6. Grenze (unverändert): Eine Reise mit zusammen mehr als 200 Personen, Taschen und Packstücken kann
   „Rückgängig“ nicht zurückholen; der Server nimmt höchstens 200 Änderungen je Aufruf.
7. Ersetzt die Abweichung in Spec 0099 (Bewertungen kommen nach „Reise löschen“ nicht zurück).

## Daten

Migration `20261223062000_undo_brings_everything_back.sql`, nur ergänzend: `private.deletions` kennt
die Art `trip`, zwei Trigger an `trips`, einer an `private.deletions`, `private.restore_item_extras`,
fünf Funktionen neu gefasst (Besuche merken und zurückbringen; Rezept, Restaurant, Aktivität
zurückbringen). Keine Signatur, keine Tabelle, keine Policy ändert sich, die ausgelieferte App läuft
unverändert weiter. Der Schnappschuss enthält jetzt auch Kommentartexte; er ist für niemanden lesbar
und wird stündlich gelöscht, sobald er älter als eine Stunde ist, liegt also höchstens knapp zwei
Stunden.

## Risiken

| Risiko                                                                                                       | Gegenmaßnahme                                                                                                         | Test                                    |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Jemand erfindet eine fremde Bewertung oder einen fremden Kommentar                                           | Inhalt und Person kommen nur aus dem Schnappschuss; Autor nur bei gerade Zurückgeholtem                               | pgTAP AC-006, AC-008                    |
| Fremder Haushalt oder abgemeldet holt etwas zurück                                                           | Haushalt, `deleted_by = auth.uid()` und Mitgliedschaft geprüft                                                        | pgTAP AC-002, AC-005                    |
| Alter Schnappschuss bringt Zurückgenommenes wieder                                                           | Löschen einer Reise verwirft den alten; eine Stunde Frist                                                             | pgTAP AC-005                            |
| Person hat den Haushalt verlassen                                                                            | Bewertung entfällt, Kommentar ohne Namen                                                                              | pgTAP AC-009                            |
| Haushalt wird gelöscht, Trigger schreibt ins Leere                                                           | Trigger merkt nichts, wenn der Haushalt schon weg ist                                                                 | pgTAP „household goes“                  |
| Wer den Haushalt verlässt, hinterlässt einen Schnappschuss                                                   | Gemerkt wird nur, wenn die löschende Person noch Mitglied ist                                                         | pgTAP „member who leaves“               |
| Kommentar wird im selben Moment zurückgezogen                                                                | Trigger warten mit `for update` auf die laufende Änderung (Besuche und Objekte)                                       | zwei Sitzungen (`race.sh`), nur Besuche |
| Partnerin hat Haken gesetzt oder Packstücke ergänzt, die auf dem löschenden Gerät noch nicht angekommen sind | Akzeptiert: Der Packstand kommt aus dem Cache dieses Geräts, Neueres von ihr fehlt nach „Rückgängig“                  | –                                       |
| „Konto löschen“ (0222): eigener Text liegt noch im Schnappschuss, den jemand anderes ausgelöst hat           | Akzeptiert: für niemanden lesbar, höchstens knapp zwei Stunden; zurück kommt er nur ohne Namen, Bewertungen gar nicht | pgTAP AC-009                            |
| Migration läuft, alte App noch offen                                                                         | Nur Ergänzungen, gleiche Signaturen; alter Schnappschuss ohne die neuen Felder geht weiter                            | pgTAP „snapshot from before“            |

Security-Check über den Diff (`security-auditor`, 23.12.): 0 kritisch, hoch, mittel; 3 niedrig (zwei
behoben, einer akzeptiert, siehe Tabelle), 1 Hinweis (Entscheidung 6).

## Umsetzung

- [x] 1. Migration und pgTAP (AC-001, AC-002, AC-004 bis AC-010)
- [x] 2. Api: `removeTrip`, Test-Server wie die Datenbank (AC-001, AC-003, AC-004, AC-007, AC-010)
- [x] 3. App: Entwurf und Haushaltswechsel (AC-011, AC-012)
- [x] Nachweis: `pnpm format:check && pnpm check`, pgTAP, `/security-check`, Browser

## Nachweis

Rot vorher, Logs in `tmp/ux-review-16/fix-0225/red/`: `pgtap.log` (12 von 36), `pgtap-leave.log`,
`api.log` (6 von 9), `app.log`, `draft-browser.log` (falsches „„F0225 Torte“ wurde gelöscht“, Entwurf leer).

Grün danach: pgTAP `undo_brings_everything_back.test.sql` (37), api `review-0225.backend.test.ts`,
`apps/app/scripts/fix-0225.test.mjs`. Browser gegen den eigenen Dev-Server (Port 8128) und die lokale
Datenbank, Skripte in `tmp/ux-review-16/fix-0225/`:

| Anforderung | Prüfung                                                                                        | Läufe |
| ----------- | ---------------------------------------------------------------------------------------------- | ----- |
| REQ-001     | Entfernen, „Rückgängig“; Sterne und Kommentare beider in der Datenbank wie vorher              | 2/2   |
| REQ-002     | Reise löschen, „Rückgängig“; „2 von 3 gepackt“, Person, Uhrzeit, Sterne, Kommentare wie vorher | 2/2   |
| REQ-004     | Haushalt wechseln und zurück mit Entwurf: Rezept, Restaurant, Aktivität                        | 4/4   |
| REQ-004     | Von anderswo gelöscht: Hinweis mit dem Getippten (AC-012)                                      | 3/3   |

REQ-001 und REQ-002: Desktop hell als Enrico, Pixel 7 dunkel als Nadja. REQ-003 nur mit pgTAP und
Test-Server geprüft, nicht über die Karte des KI-Agenten. Testdaten mit Präfix F0225 danach gelöscht.
