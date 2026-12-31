---
status: umgesetzt
datum: 2026-12-31
---

# 0238 — PDFs an Kalendereinträgen

**Quelle:** Enricos Notizen vom Dezember 2026 (Tickets schnell öffnen und vorzeigen), freigegeben im Chat am 31.12.2026.
**Kritischer Pfad:** ja: Migration, RLS, Sync, Löschen.

## Ziel

Tickets, Reservierungen und Buchungen liegen direkt am Kalendereintrag. Am Einlass öffnet ein Tipp die PDF groß in der App,
ohne Mail-Suche und ohne die App zu verlassen.

## Nicht-Ziele

- PDFs ohne Internet öffnen (Enrico: nur online) · Sicherung im Backup (Enrico: ohne Backup)
- Andere Dateitypen (Bilder, Word, Apple Wallet) · PDFs an Rezepten, Restaurants, Aktivitäten oder Reisen selbst
- Der KI-Agent liest die PDFs nicht · Text in der PDF suchen, markieren oder ausfüllen

## Anforderungen

**REQ-001 — PDFs anhängen.** An jedem Kalendereintrag (Rezept, Restaurant, Aktivität, Text, Reste, vorgemerkt) stehen bis zu
10 PDFs. Offline lesend: die Namen sind sichtbar, anhängen geht nur online (die Datei muss hochgeladen werden).

- AC-001: Angenommen ein Eintrag im Kalender · Wenn ich die Büroklammer neben „Notiz“ tippe und eine oder mehrere Dateien wähle ·
  Dann stehen sie mit Namen oben am Eintrag, auch beim anderen Mitglied
- AC-002: Angenommen am Eintrag hängen 9 PDFs · Wenn ich drei wähle · Dann wird keine angehängt und „Höchstens 10 PDFs je
  Eintrag“ erscheint; der Server lehnt die elfte auch ab, wenn zwei Geräte zugleich anhängen
- AC-003: Angenommen eine Datei über 10 MB oder eine, deren Inhalt keine PDF ist · Wenn ich sie mit anderen wähle · Dann nennt
  die Meldung ihren Namen und den Grund, die übrigen kommen an
- AC-004: Angenommen die Verbindung bricht beim Hochladen ab · Wenn die Meldung erscheint · Dann bietet sie „Erneut versuchen“
  an, und kein Name steht ohne Datei am Eintrag
- AC-005: Angenommen ein Termin einer Serie · Wenn ich eine PDF anhänge · Dann hängt sie nur an diesem Termin (Spec 0237: er wird
  unsichtbar zum eigenen Eintrag)
- AC-006: Angenommen ein Eintrag mit PDF · Wenn ich ihn mit „Wiederholen“ zur Serie mache · Dann bleibt die PDF an diesem Tag

**REQ-002 — PDF ansehen.** Antippen öffnet die PDF im Vollbild in der App. Nur online.

- AC-007: Angenommen eine PDF mit drei Seiten · Wenn ich sie antippe · Dann steht Seite 1 scharf in voller Breite da, die anderen
  darunter, und zwei Finger vergrößern
- AC-008: Angenommen die offene PDF · Wenn ich zurückgehe oder „×“ tippe · Dann sehe ich denselben Eintrag wie vorher
- AC-009: Angenommen kein Internet · Wenn ich eine PDF antippe · Dann steht da „Zum Öffnen brauchst du Internet“
- AC-010: Angenommen eine beschädigte oder passwortgeschützte PDF · Wenn ich sie öffne · Dann sagt eine Meldung, was los ist, und
  „Teilen“ geht trotzdem
- AC-011: Angenommen die offene PDF · Wenn ich „Teilen“ tippe · Dann öffnet sich das Teilen-Menü mit der Datei; am Computer wird
  sie heruntergeladen
- AC-012: Angenommen der Dunkelmodus · Wenn ich eine PDF öffne · Dann bleiben ihre Seiten weiß (QR-Codes müssen lesbar sein)

**REQ-003 — Entfernen.** Offline lesend: Entfernen ist gesperrt.

- AC-013: Angenommen ein Eintrag mit PDF · Wenn ich sie entferne · Dann ist sie weg, und „Rückgängig“ bringt sie zurück
- AC-014: Angenommen ein Eintrag mit PDFs · Wenn ich ihn (oder sein Rezept, Restaurant, seine Aktivität) lösche und „Rückgängig“
  tippe · Dann hängen die PDFs wieder daran
- AC-015: Angenommen ein Eintrag wurde gelöscht · Wenn das nächtliche Aufräumen nach einem Tag läuft · Dann sind seine Dateien
  weg, benutzte und noch rückholbare bleiben
- AC-016: Angenommen ein Haushalt mit PDFs · Wenn sein letztes Mitglied ihn löscht · Dann sind auch alle PDFs gelöscht

**REQ-004 — Erkennen.** Offline vollständig.

- AC-017: Angenommen ein Eintrag mit PDF · Wenn ich ihn im Kalender oder in der Übersicht sehe · Dann trägt er eine Büroklammer;
  ohne PDF nicht

## Entscheidungen

1. Neue Tabelle `meal_plan_entry_files` (Haushalt, Eintrag, Name, Größe), synchronisiert, für die App nur lesbar. Geschrieben
   wird über `attach_entry_file` und `remove_entry_file`: nur so sind Obergrenze (Sperre auf dem Eintrag) und „keine Zeile ohne
   Datei“ sicher, und „Rückgängig“ am Eintrag bringt die Zeilen am Server zurück, ohne dass die App sie doppelt schickt.
2. Der Speicherpfad steht nicht in der Zeile, er folgt aus ihr: `<Haushalt>/entries/<Eintrag>/<Datei>.pdf`. So kann keine Zeile
   auf die Datei eines anderen Haushalts zeigen. Die Größe liest der Server aus dem Speicher.
3. Eigener privater Bucket `household-documents` (nur `application/pdf`, 10 MiB): Fotos werden gesichert, PDFs nicht.
4. Anzeige mit pdf.js (`pdfjs-dist`, Apache-2.0) in eigener Zeichenfläche, erst beim ersten Öffnen geladen. Safari zeigt in einer
   installierten App eingebettete PDFs nur mit der ersten Seite, und ein neues Fenster verlässt die App.
5. Reihenfolge wie bei Fotos: erst Datei, dann Zeile; abgelehnte Zeile → Datei weg. Entfernen nimmt nur die Zeile, die Datei holt
   das nächtliche Aufräumen (sonst ginge „Rückgängig“ nicht).
6. Kein Speicherlimit je Haushalt (Enricos Regel). Der ganze Speicher des Projekts ist beim Anbieter begrenzt.
7. „Wiederholen“ an einem Eintrag mit PDFs lässt ihn als eigenen Eintrag stehen und nimmt seinen Tag aus der Serie
   (ergänzt Spec 0070, AC-050): sonst gingen die Tickets verloren.
8. PDFs am Eintrag stehen nach Namen sortiert; angezeigt wird der Name ohne „.pdf“.
9. In der Übersicht öffnet die Büroklammer eine einzelne PDF sofort (Ticket am Einlass); bei mehreren öffnet sie den Eintrag.
10. Ein Termin einer Serie wird beim Anhängen im offenen Fenster zum Eintrag; eine getippte Notiz wird vorher gespeichert.
11. Anhängen ist selten: im Fenster nur eine kleine Büroklammer rechts neben „Notiz“, kein Knopf mit Text (Enrico, Preview
    31.12.2026: „viel zu groß“). Die angehängten PDFs stehen oben, wo man ein Ticket ohne Scrollen findet; Meldungen und
    „Erneut versuchen“ stehen bei der Büroklammer.

## Daten

Neu: `meal_plan_entry_files`, Bucket `household-documents`, Sicherungsart `entry_files` in `private.deletions`. Additiv. PDFs können
persönliche Daten enthalten (Namen, Buchungsnummern); nur Mitglieder des Haushalts lesen sie, sie liegen nie im Gerätespeicher.

## Risiken

| Risiko                                          | Gegenmaßnahme                                                                                      | Test                                     |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Fremder Haushalt oder Abgemeldete lesen Tickets | RLS an Tabelle und Bucket, keine öffentlichen Links, Pfad aus der Zeile                            | pgTAP: fremd, abgemeldet, falscher Pfad  |
| Schadhafte PDF führt Code aus                   | pdf.js ohne Skripte und `eval`, CSP unverändert, Inhalt nie als Seite geöffnet                     | Prüfung der Einstellungen, Klicktest     |
| Aufräumen löscht benutzte Datei                 | nur ohne Zeile und ohne Rückgängig-Sicherung, älter als ein Tag                                    | pgTAP                                    |
| Alte App-Version kennt die Tabelle nicht        | unbekannte Tabellen überspringt der Sync; sie schreibt sie nie                                     | Sync-Test                                |
| Aufräumen nimmt eine gerade entfernte PDF       | Datei bleibt einen Tag nach dem Entfernen, auch wenn sie alt ist                                   | pgTAP                                    |
| Volle Listen sprengen die Aufräumfunktion       | sie nimmt dreimal 500 Namen (256 KiB) an                                                           | Handler-Test                             |
| Aufräumfunktion noch alt, Datenbank schon neu   | `documents` wird nur mitgeschickt, wenn es welche gibt                                             | pgTAP                                    |
| Präparierte PDF legt die App lahm               | höchstens 2000 Seiten, Bilder bis 50 Mio. Pixel, eigener Worker, der beim Schließen sofort endet   | Quelltest, Klicktest mit solchen Dateien |
| Worker ohne CSP der Seite                       | `/pdfjs/*` hat eine eigene, strenge CSP                                                            | Quelltest, Klicktest mit dem Header      |
| Bedienen während des Hochladens                 | Termin-Fenster gesperrt, „Fertig“ mit „Wiederholen“ wartet, derselbe Eintrag beim erneuten Versuch | Vitest, Klicktest                        |

## Umsetzung

- [x] Migration, RLS, Obergrenze, Sync, Löschen/Rückgängig, Aufräumen, pgTAP (AC-002, AC-004, AC-014 bis AC-016)
- [x] Lokaler Speicher und Befehle: anhängen, entfernen, Rückgängig, Serie (AC-001 bis AC-006, AC-013)
- [x] PDF-Ansicht mit pdf.js, Bundle- und CSP-Prüfung (AC-007 bis AC-012)
- [x] Kalendereintrag: Liste, Hinzufügen, Büroklammer (AC-001, AC-003, AC-017)
- [x] Sicherheitsprüfung, Spec-Prüfung, Klicktest Desktop und iPhone (Preview nach dem Merge)

## Nachweis

- **Tests:** `pnpm check` und `pnpm format:check` grün; `entry-files.backend.test.ts` 19, pgTAP `entry_files` 74, davon
  fremder Haushalt, abgemeldet und falscher Pfad; `pdf-0238.test.mjs` und `pdf-am-eintrag-0238.test.mjs`. Neue Tests zuerst
  rot gezeigt.
- **Prüfungen:** Sicherheit (Datenbank und Speicher, danach die Ansicht) und Spec-Treue; Funde behoben, siehe „Risiken“.
  Hingenommen: Eine alte App-Version kann einen Haushalt mit PDFs nicht löschen (kein Datenverlust, Neuladen genügt).
- **Klicktest Desktop** (Chromium hell und dunkel, WebKit hell, auch 390 px breit): anhängen, ablehnen, Abbruch und „Erneut
  versuchen“, entfernen und „Rückgängig“, Obergrenze, offline, Serie, Termin, präparierte und beschädigte Dateien.
- **iPhone-Simulator, installierte App** (hell und dunkel): zwei PDFs aus „Dateien“ anhängen, mit einem Tipp von der Übersicht
  öffnen, mit zwei Fingern zoomen, teilen, mit der Rand-Geste zurück.
- **Rückmeldung Preview 31.12.:** Büroklammer neben „Notiz“ statt Knopf mit Text (Entscheidung 11). Tests zuerst rot,
  Klicktest 390 px hell und Desktop dunkel, iPhone-Simulator hell. Dabei gefunden: Hinweise an Symbolen lagen in jedem
  Fenster dahinter, behoben (`tooltip.test.tsx`).
- **Nicht geprüft:** echtes iPhone und Android-Gerät; die Header auf Azure (kommt mit der Preview). Die e2e-Datei
  `rundgang-pdf-0238.spec.ts` läuft erst mit der vollen Suite vor dem Release.
