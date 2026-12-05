---
status: angenommen
datum: 2026-12-05
autor: agent
betrifft:
  [
    0093,
    packages/api/src/auth.ts,
    apps/app/scripts/sw-template.js,
    apps/app/scripts/finish-web-export.mjs,
    apps/app/public/index.html,
  ]
---

# ADR-0023 — Start der Web-App: Sitzung und Service-Worker-Speicher

## Status

`angenommen`

## Kontext

Die App ist offline lesbar (ADR-0008): Der Cache liegt im Gerät, die Sitzung von supabase-js in
`localStorage` (ADR-0003). Bis v2026.12.3 wartete der Start auf `getSession()`, bevor der Cache
geladen wurde. Ist das Zugangstoken abgelaufen (Gültigkeit 1 h, `supabase/config.toml`), erneuert
supabase-js es in `getSession()` – ohne Zeitlimit, bei Netzfehlern bis ~30 s mit Wiederholungen,
bei einer hängenden Verbindung endlos. Gemessen: gültige Sitzung 0,14 s; abgelaufen und offline
25,6 s; abgelaufen und hängende Anfrage: nach 90 s noch Startbild. Alle Supabase-Aufrufe warten
auf dieses Token, auch der Abgleich.

Der Service Worker (Spec 0003) hielt je Version einen eigenen Speicher, holte die Seite zuerst aus
dem Netz (3 s Wartezeit) und lud nach jeder Version alle 87 Dateien (~6 MB, davon 4 MB Schriften
aller Designs) ohne HTTP-Cache neu. Gegeben bleiben: Versionsprüfung und Mindestversion (ADR-0015),
keine Fremd-Skripte, strenge CSP, Abmelden löscht alles im Gerät.

## Entscheidung

Wir öffnen die App mit gespeicherter Sitzung sofort aus dem Cache und prüfen die Sitzung im
Hintergrund, begrenzen jeden Abruf an Supabase Auth auf 10 s, und der Service Worker hält einen
einzigen Speicher über Versionen, aus dem er auch die Seite sofort liefert.

## Betrachtete Optionen

### Sitzung beim Start

#### Option A — Cache sofort, Prüfung im Hintergrund (gewählt)

- **Pro:** Start unabhängig vom Netz (< 1 s gemessen); die Sitzung bleibt bei Netzfehlern, wie es
  ADR-0008 offline schon vorsah; Schreiben wartet ohnehin auf das Token.
- **Contra:** Eine serverseitig widerrufene Sitzung zeigt den Cache, bis die Erneuerung antwortet
  (Sekunden), danach wird das Gerät geleert. Der Cache war auf diesem Gerät ohnehin lesbar.

#### Option B — weiter auf `getSession()` warten, nur mit Zeitlimit

- **Pro:** Kein Daten-Bild vor der Prüfung.
- **Contra:** Jeder Start nach > 1 h ohne App wartet auf das Netz; mit Limit 10 s bleibt am Handy
  im Laden (schwaches Netz) ein spürbares Startbild.

### Service Worker

#### Option A — ein Speicher, Schlüssel je Datei und Revision; Seite aus dem Speicher (gewählt)

- **Pro:** Unveränderte Dateien mit Hash werden nie wieder geladen; die Seite steht ohne
  Netzwartezeit; Schriften nur bei Gebrauch.
- **Contra:** Der erste Start nach einer Version zeigt noch die alte; die neue kommt mit „Neu laden“
  oder beim nächsten Öffnen. Eigener Code statt Workbox-Laufzeit.

#### Option B — Workbox-Laufzeit (`workbox-precaching`)

- **Pro:** Bewährte Logik für Revisionen und Aufräumen.
- **Contra:** Zusätzlicher Laufzeit-Code im Service Worker; die Seite liefert Workbox trotzdem nicht
  „sofort aus dem Speicher und Neues im Hintergrund“ ohne eigene Regeln; Schriften nach Design kann
  es nicht unterscheiden.

#### Option C — Seite weiter zuerst aus dem Netz

- **Pro:** Online immer die neueste Version.
- **Contra:** Bei schwachem Netz bis 3 s Wartezeit vor jedem Start, genau das Problem.

## Begründung

Ausschlaggebend ist, dass die App im Laden mit schlechtem Netz sofort benutzbar ist. Die Sitzung
im Hintergrund zu prüfen kostet keine Sicherheit gegenüber heute (der Cache lag schon im Gerät,
offline galt die gespeicherte Sitzung schon), und eine endgültige Ablehnung leert das Gerät wie
bisher.

## Konsequenzen

**Positiv:** Start in < 1 s auch mit abgelaufener Sitzung; kein endloses Startbild mehr; nach einer
Version nur das Neue laden; ein statisches Startbild in `index.html` überbrückt das Laden des
Bundles.

**Negativ:** Eine widerrufene Sitzung ist für die Dauer der Erneuerung noch sichtbar. Nach einer
Version läuft der erste Start mit der alten App; wer sofort die neue will, tippt „Neu laden“. Der
Service-Worker-Code (Revisionen, Aufräumen) ist unser eigener und braucht seine Tests
(`apps/app/scripts/sw.test.mjs`).

**Folgearbeiten:** keine.

## Wann diese Entscheidung neu bewertet wird

Native Apps (eigener Speicher, andere Sitzung), eine Anforderung, widerrufene Sitzungen sofort zu
sperren, oder wenn Nutzer nach Versionen spürbar lange mit alten Ständen arbeiten.
