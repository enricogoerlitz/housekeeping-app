---
status: freigegeben
datum: 2026-12-31
---

# 0237 — Serientermine wie normale Einträge, Routen, „Anlegen und einplanen“

**Quelle:** Enricos Notizen „Homekeeping“, 31.12.2026; seine Antworten vom selben Tag („Deine Empfehlung“ zum
Übernehmen-Knopf; bei Routen „draufgeklickt und nix passiert“). Baut auf 0029, 0041, 0069, 0071, 0079, 0190.
**Kritischer Pfad:** nein: keine Migration, keine neuen Rechte. Geschrieben wird nur, was „Übernehmen“ und „Auf die
Liste“ heute schon schreiben, jetzt in einem Schritt.

## Ziel

Was im Kalender steht, steht im Kalender: Auch ein Termin einer Serie kommt auf die Einkaufsliste, lässt sich
bewerten und erscheint unter „Gekocht“ und „Besuche“. Niemand muss ihn vorher „übernehmen“. „Route“ öffnet in der
installierten App wieder die Karten-App, auch wenn dort noch eine alte Route offen ist. Wer eine Aktivität anlegt,
kann sie im selben Zug einplanen.

## Nicht-Ziele

- PDFs an Kalendereinträgen (eigene Spec 0238).
- Serientermine beim Anlegen der Serie als einzelne Einträge speichern (ADR/0041: Termine werden berechnet).
- Koch, Portionen oder Personen nur für einen einzelnen Serientermin ändern.
- Eine andere Karten-App als Standard wählen oder merken.

## Anforderungen

### Routen

**REQ-001 — „Route“ öffnet die Karten-App.** In der installierten App auf iPhone und iPad öffnen „Apple Karten“ und
„Google Maps“ den gewöhnlichen Kartenlink über einen angetippten Link; das Schließen des Fensters bricht den Sprung
nicht mehr ab. Offline: nur online (die Karten-App braucht Netz).

- AC-001: Angenommen die installierte App auf dem iPhone · Wenn ich „Route“ und „Apple Karten“ tippe · Dann öffnet
  sich Apple Karten mit dem Ziel, und zurück in der App steht kein leeres Fenster
- AC-002: Angenommen Google Maps ist nicht installiert · Wenn ich „Google Maps“ tippe · Dann öffnet sich die Route auf
  der Website, ohne „Adresse ungültig“
- AC-003: Angenommen in Apple Karten ist noch eine Route offen · Wenn ich „Route“ zu einem anderen Ort tippe · Dann
  ersetzt sie die alte, statt als weiterer Halt angehängt zu werden
- AC-004: Angenommen Browser, Android oder Desktop · Wenn ich eine Karten-App wähle · Dann öffnet sich wie bisher ein
  neuer Tab; ein Text, der einen Kartenlink nur enthält (`javascript:…`), ist weiterhin keiner

### Serientermine

**REQ-002 — Kein „Übernehmen“ mehr.** Das Fenster eines Serientermins hat den Knopf nicht; ein Termin eines Rezepts
hat dafür „Auf die Liste“, einer mit Kartenlink „Route“. Der Termin wird unsichtbar zu einem eigenen Eintrag, sobald
etwas mit ihm geschieht. Offline: offline lesend (Ändern wie bisher nur online).

- AC-005: Angenommen „Lasagne“ jeden Freitag für zwei Personen · Wenn ich den Termin öffne · Dann gibt es kein
  „Übernehmen“, aber „Auf die Liste“
- AC-006: Angenommen AC-005 · Wenn ich „Auf die Liste“ bestätige · Dann stehen die Zutaten für zwei Portionen mit
  „Lasagne“ auf der Liste, der Termin steht einmal im Kalender, die anderen Freitage bleiben in der Serie
- AC-007: Angenommen AC-006 · Wenn ich „Rückgängig“ tippe · Dann sind die Zutaten weg und der Termin gehört wieder zur
  Serie
- AC-008: Angenommen der Server lehnt AC-006 ab · Dann stehen weder Zutaten noch ein neuer Eintrag da, der Termin
  bleibt in der Serie
- AC-009: Angenommen ein Rezept ohne Zutaten, eine Sammlung oder ein Restaurant · Dann fehlt „Auf die Liste“ wie im
  Fenster eines normalen Eintrags

**REQ-003 — In „Was soll auf die Liste?“.** Die Serientermine der gezeigten sieben Tage stehen dort wie normale
Einträge und sind ebenso vorgewählt. Offline: offline lesend.

- AC-010: Angenommen „Lasagne“ als Serie am Freitag und „Curry“ einzeln am Samstag · Wenn ich „Auf die Einkaufsliste“
  öffne · Dann sind beide da und gewählt; nach „Fertig“ ist Freitag „steht schon auf der Liste“
- AC-011: Angenommen ein gewählter Serientermin auf der nächsten Seite · Wenn ich zurückblättere und „Weiter“ tippe ·
  Dann zählt er mit

**REQ-004 — In Verlauf und Bewertung.** Vergangene Termine von Serien zählen wie normale Einträge: „Gekocht“,
„Besuche“ und „Verlauf“ mit Sternen, „Zuletzt …“ und die Anzahl in Listen, Sortierung, Planvorschlägen, „Reste“,
Vorbereitung und beim KI-Agenten. Offline: offline vollständig (Lesen).

- AC-012: Angenommen „Da Enzo“ stand gestern als Serientermin im Kalender · Wenn ich die Seite des Restaurants öffne ·
  Dann steht gestern unter „Besuche“, und ich kann dort Sterne geben
- AC-013: Angenommen AC-012 · Wenn ich 4 Sterne gebe · Dann steht der Besuch einmal da, mit 4 Sternen
- AC-014: Angenommen ein abgesagter und ein verschobener Termin · Dann fehlt der abgesagte, der verschobene steht am
  neuen Tag; morgen und später zählen nicht
- AC-015: Angenommen „Lasagne“ als Serie, zuletzt vor drei Tagen · Dann sagen Rezeptliste und KI-Agent „vor 3 Tagen“
- AC-021: Angenommen ein vergangener Termin mit Notiz · Wenn ich „Nicht gemacht“ tippe oder Sterne gebe · Dann klappt es,
  und die Notiz steht am Eintrag (bisher brach „Nicht gemacht“ ab)
- AC-016: Angenommen „Reste“ einer Lasagne aus einer Serie · Wenn ich sie einplane · Dann entsteht der Eintrag „Reste“
  und der Termin steht weiter genau einmal im Kalender

### Aktivität anlegen

**REQ-005 — „Anlegen und einplanen“.** Unter dem Formular einer neuen Aktivität steht ein zweiter Knopf. Er legt an
und öffnet danach „Einplanen“ für sie. Offline: nur online (Anlegen und Einplanen schreiben).

- AC-017: Angenommen „Neue Aktivität“ unter Aktivitäten oder in der Übersicht mit einem Namen · Wenn ich „Anlegen und
  einplanen“ tippe · Dann ist sie angelegt und „Einplanen“ mit Tag und Tageszeit steht offen
- AC-018: Angenommen AC-017 · Wenn ich „Einplanen“ schließe · Dann bleibt die Aktivität angelegt, ohne Eintrag
- AC-019: Angenommen kein Name oder eine Dublette · Wenn ich den Knopf tippe · Dann geschieht dasselbe wie bei
  „Anlegen“: Hinweis, und „Einplanen“ öffnet sich nicht
- AC-020: Angenommen „Aktivität bearbeiten“ oder „Hinzufügen → Neu“ im Kalender · Dann gibt es den Knopf nicht (dort
  wird schon geplant oder es gibt nichts anzulegen)

## Entscheidungen

1. Ersetzt Spec 0071, Entscheidung 9 (29.11.: „Übernehmen“). Die Umwandlung bleibt technisch dieselbe
   (`adoptOccurrence`), nur ausgelöst durch die Handlung.
2. Ersetzt Spec 0029, AC-015 bis AC-017, und Spec 0069, AC-072: keine App-Schemata (`maps:`, `comgooglemaps:`) mehr.
   Ursache des Fehlers: Seit 0190 geht das Schließen eines Fensters einen Schritt in der Browser-Historie zurück; das
   bricht den gerade begonnenen Sprung ab (nachgestellt am 31.12. in einer installierten Test-App, iOS 27.2).
3. Apple Karten bekommt „Aktueller Standort“ als Start. Ohne Start hängt es das Ziel an eine offene Route an.
4. Ein umgewandelter Termin ändert sich mit „Serie bearbeiten“ und „Serie löschen“ nicht mehr, wie heute ein
   bewerteter. Er steht ja schon auf der Liste.
5. Aktivitäten zählen ebenso: Ein Serientermin „Bouldern“ steht unter „Verlauf“, auch ohne Sterne.
6. OFFEN: Google Maps als installierte App ließ sich im Simulator nicht prüfen; Enrico prüft es in der Vorschau.

## Daten

Gelesen: Serien, Ausnahmen, Notizen der Termine aus dem lokalen Bestand. Geschrieben: wie „Übernehmen“ (Eintrag,
Ausnahme) und „Auf die Liste“ in einem Aufruf. Keine Schema-Änderung, keine neuen personenbezogenen Daten.
Entfällt: `mapsOpening`, `routeOpening`, `openMaps` und die Wartezeit auf Google Maps.

## Umsetzung

- [x] 1. Routen: Links mit Start, nur noch angetippter Link (AC-001 bis AC-004)
- [x] 2. Liste: Vorratsprüfung und „Auf die Liste“ nehmen Serientermine, in einem Aufruf (AC-006 bis AC-011)
- [x] 3. Fenster des Serientermins: ohne „Übernehmen“, mit „Auf die Liste“ und „Route“ (AC-005, AC-009)
- [x] 4. Verlauf, Zuletzt, Vorschläge, Reste, Vorbereitung, KI-Agent (AC-012 bis AC-016)
- [x] 5. „Anlegen und einplanen“ (AC-017 bis AC-020)
- [x] 6. Desktop im Browser, iPhone im Simulator, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Ursache Route:** `maps://` und das Schließen des Fensters (`history.go(-1)`) kamen sich in der installierten App in die
  Quere, der Sprung wurde abgebrochen. Jetzt öffnet ein echter, angetippter https-Link die Karten.
- **iPhone-Simulator (iOS 27.2, installierte App):** Route öffnet Apple Karten mit „Mein Standort“ → Ziel, zurück ohne
  leeres Fenster; Google Maps öffnet ohne installierte App die Webseite. „Anlegen und einplanen“ klappt mit einem Tipp bei
  offener Tastatur. Termin-Fenster hell und dunkel.
- **Desktop (1440×900) und Handy-Breite (390×844), hell und dunkel:** Serie von „Enzo“ mit fünf Besuchen unter „Besuche“,
  Termin „Shakshuka“ → „Auf die Liste“ → normaler Eintrag, „Rückgängig“ stellt den Termin wieder her. Keine Konsolenfehler.
- **Tests:** `series-like-entries.test.ts`, `commands-series-list.backend.test.ts`, `agent-tools.test.ts`,
  `serien-0237.test.mjs`; vorher rot gesehen. `rundgang-serie-0071.spec.ts` angepasst, läuft mit der e2e-Suite vor dem
  Release.
- **Gefunden und behoben:** „Nicht gemacht“ an einem Termin mit Notiz brach ab (AC-021).
- **Aus der unabhängigen Prüfung behoben:** Ein auf einen früheren Tag verschobener Termin ließ sich nicht einkaufen,
  bewerten oder zum Einzeltermin machen; stand er vor dem Serienbeginn, fehlte er im Verlauf. Eine getippte Notiz geht bei
  „Auf die Liste“ jetzt mit an den Eintrag.
