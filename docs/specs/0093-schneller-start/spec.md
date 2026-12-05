---
status: freigegeben
datum: 2026-12-05
---

# 0093 — Schneller Start

**Quelle:** Analyse „App startet langsam / muss neu starten“ vom 05.12.2026 (v2026.12.3, Messskripte
in `tmp/startup/`); Enrico hat Option A freigegeben. **Kritischer Pfad:** ja: Anmeldung (Start mit
gespeicherter Sitzung, Erneuern der Sitzung, Abmelden bei ungültiger Sitzung) und Infrastruktur
(Service Worker).

## Ziel

Wer die App öffnet, sieht sofort seine Daten aus dem Gerät, auch wenn die Sitzung über Nacht
abgelaufen ist, das Netz schwach ist oder Supabase nicht antwortet. Die App bleibt nie auf dem
Startbild hängen; „App neu starten“ ist nie nötig. Nach einer neuen Version lädt der erste Start
nicht mehr alles neu, und bevor das JavaScript läuft, steht schon „Housekeeping“ mit einem
Ladebalken da statt einer leeren Seite.

## Nicht-Ziele

- Schreiben ohne gültige Sitzung: Schreiben bleibt online und wartet auf die erneuerte Sitzung
  (ADR-0008); es kommt keine Warteschlange dazu.
- Kleinere oder geteilte Bundles, andere Schriftformate (woff2) oder Kompression der Schriften:
  eigenes Thema.
- Native Apps (Spec 0015 ruht) und die Versionsprüfung selbst (ADR-0015 bleibt, wie sie ist).
- Ein Ladebalken in der App: der Balken steht nur auf dem statischen Startbild in `index.html`.

## Anforderungen

### Anmeldung beim Start

**REQ-001 — Sofort aus dem Cache.** Liegt eine Sitzung im Gerät, zeigt die App sofort den Cache des
Kontos dieser Sitzung; Erneuern der Sitzung und Kontoprüfung laufen im Hintergrund. Nur eine
endgültig ungültige Sitzung (Erneuerung abgelehnt, Konto gelöscht) meldet ab und leert das Gerät.
Quelle: Analyse Befund 1. Offline: offline vollständig (ohne Netz bleibt die Sitzung, bis wieder
Netz da ist).

- AC-001: Angenommen eine gespeicherte Sitzung von Enrico, deren Zugangstoken abgelaufen ist, und
  der Token-Abruf antwortet nicht · Wenn ich die App öffne · Dann ist die Übersicht mit „Lasagne“
  nach höchstens 1 s nach dem Laden der Seite zu sehen
- AC-002: Angenommen eine gespeicherte Sitzung von Enrico · Wenn die App startet und die Sitzung
  noch erneuert wird · Dann ist Enrico angemeldet und sein Cache geladen, bevor die Erneuerung
  antwortet
- AC-003: Angenommen eine gespeicherte Sitzung · Wenn der Server die Erneuerung ablehnt (ungültiges
  Erneuerungs-Token) · Dann sind Cache und Sitzung gelöscht und die Anmeldung steht da
- AC-004: Angenommen eine gespeicherte Sitzung eines inzwischen gelöschten Kontos · Wenn die
  Erneuerung mit `user_not_found` antwortet · Dann steht die Anmeldung mit „Dein Konto gibt es nicht
  mehr – bitte melde dich neu an.“ und der Cache ist leer
- AC-005: Angenommen eine gespeicherte Sitzung und kein Netz (oder eine Zeitüberschreitung) · Wenn
  die Erneuerung scheitert · Dann bleibt Enrico angemeldet und sieht seinen Cache
- AC-006: Angenommen im Gerät liegt der Cache von Enrico und die Sitzung von Nadja · Wenn die App
  startet · Dann wird Enricos Cache nie gezeigt (der Cache gehört einem anderen Konto und wird
  verworfen)
- AC-007: Angenommen eine gespeicherte Sitzung von Enrico · Wenn die Erneuerung eine Sitzung von
  Nadja liefert · Dann wird Enricos Cache gelöscht, bevor Nadjas geladen wird
- AC-008: Angenommen keine gespeicherte Sitzung · Wenn die App startet · Dann steht die Anmeldung
  da und kein Cache wird geladen
- AC-009: Angenommen eine gespeicherte Sitzung, deren Erneuerung noch läuft · Wenn ich „Abmelden“
  wähle · Dann sind Gerät und gespeicherte Sitzung sofort geleert, die spätere Antwort der
  Erneuerung meldet nicht wieder an Und eine neue Anmeldung wartet, bis das alte Abmelden fertig ist

### Zeitlimits

**REQ-002 — Nie ewig Startbild.** Jeder Abruf an Supabase Auth bricht nach 10 s ab; das Laden des
Caches hat eine Notbremse von 10 s; das Startbild, das bei leerem Cache auf den ersten Abgleich
wartet (Spec 0092, REQ-001), endet nach 15 s. Quelle: Analyse Befund 1. Offline: offline vollständig.

- AC-010: Angenommen ein Abruf an `/auth/v1/` antwortet nicht · Wenn 10 s vergangen sind · Dann ist
  er abgebrochen (Netzfehler, die Sitzung bleibt) Und Abrufe an andere Pfade haben kein solches Limit
- AC-011: Angenommen das Laden des Caches hängt · Wenn 10 s vergangen sind · Dann steht die
  Anmeldung mit „Anmelden hat nicht geklappt – bitte noch einmal versuchen.“ statt des Startbilds
  Und ein später fertiges Laden startet nichts mehr
- AC-012: Angenommen ein angemeldetes Konto ohne Haushalt im Cache und der erste Abgleich antwortet
  nicht · Wenn 15 s vergangen sind · Dann meldet der Abgleich „fertig geladen“ und die App zeigt
  „Willkommen“ statt des Startbilds
- AC-013: Angenommen eine gespeicherte, abgelaufene Sitzung und Supabase antwortet gar nicht · Wenn
  ich die App öffne · Dann ist das Startbild nach höchstens 15 s weg

### Service Worker

**REQ-003 — Was gleich bleibt, bleibt im Gerät.** Dateien mit Inhalts-Hash im Namen bleiben über
neue Versionen im Speicher des Service Workers und werden nicht neu geladen; die Seite kommt sofort
aus diesem Speicher, die neue Version lädt im Hintergrund, und „Neu laden“ im Hinweis
„Neue Version verfügbar“ holt sie. Schriften werden nicht vorab geladen, sondern beim ersten
Gebrauch gespeichert (so nur die des gewählten Designs). `version.json` bleibt ungespeichert
(ADR-0015). Quelle: Analyse Befund 2 und 3. Offline: offline vollständig.

- AC-014: Angenommen eine installierte Version · Wenn eine neue Version installiert, in der sich
  nur `index.html` und das Bundle geändert haben · Dann lädt sie nur diese beiden neu (Dateien mit
  Hash bleiben, Dateien ohne Hash bleiben bei gleicher Revision)
- AC-015: Angenommen eine installierte Version · Wenn die Seite aufgerufen wird und das Netz nicht
  antwortet · Dann kommt `index.html` sofort aus dem Speicher, ohne auf das Netz zu warten
- AC-016: Angenommen eine neue Version · Wenn ihr Service Worker sich installiert · Dann lädt er
  keine Schrift vorab Und eine Schrift, die die Seite lädt, liegt danach im Speicher
- AC-017: Angenommen die Seite bittet den Service Worker, Adressen zu speichern · Wenn eine davon
  nicht in seiner Liste steht (fremde Seite, `version.json`) · Dann speichert er sie nicht
- AC-018: Angenommen der neue Service Worker hat übernommen · Wenn die Seite neu geladen wird · Dann
  kommt die neue `index.html` und Dateien, die es nicht mehr gibt, sind aus dem Speicher entfernt

### Startbild vor dem JavaScript

**REQ-004 — Statisches Startbild.** `index.html` zeigt „Housekeeping“ mit einem dezenten Ladebalken,
bis die App ihr erstes Bild zeigt; hell und dunkel nach Systemeinstellung, Farben aus DESIGN.md
(Markthalle). Quelle: Analyse Befund 2. Offline: offline vollständig.

- AC-019: Angenommen das JavaScript der App lädt noch · Wenn die Seite erscheint · Dann steht
  „Housekeeping“ mit einem Ladebalken da
- AC-020: Angenommen das Startbild aus `index.html` · Wenn die App ihr erstes Bild zeigt · Dann ist
  es weg Und es fängt nie einen Tipp ab
- AC-021: Angenommen das System ist dunkel · Wenn die Seite erscheint · Dann ist die Schrift des
  Startbilds hell (`#B5A691`) und der Balken `#EC8A66`

## Entscheidungen

1. Start aus der gespeicherten Sitzung und Service-Worker-Speicher: ADR-0023.
2. Die gespeicherte Sitzung gilt für den schnellen Start nur, wenn sie Zugangs- und
   Erneuerungs-Token und Ablaufzeit hat (wie supabase-js sie prüft); sonst der bisherige Weg.
3. Mit `code` in der Adresse (Rückkehr von Google) bleibt der bisherige Weg: erst der Tausch, dann
   der Cache.
4. Ersetzt Spec 0003, Test „a session the server rejected → signed out“: der Cache ist kurz zu
   sehen und wird dann gelöscht (AC-003).
5. Notbremse beim Laden des Caches: die Anmeldung mit der bisherigen Fehlermeldung, die Sitzung
   bleibt; ein neuer Start versucht es wieder. Ein eigener Fehlerbildschirm wäre mehr Bedienung für
   einen Fall, der nur bei kaputtem Browser-Speicher auftritt.
6. „Neu laden“ wartet bis zu 30 s (statt 10 s) auf den neuen Service Worker, weil die Seite jetzt
   aus seinem Speicher kommt; bis dahin ist der Knopf gesperrt.
7. Schriften „beim ersten Gebrauch“: Beim allerersten Besuch steuert der Service Worker die Seite
   noch nicht; `register-sw.js` meldet ihm deshalb die bis dahin geladenen Schriften.

## Daten

Keine Schema-Änderung. Gelesen wird die von supabase-js gespeicherte Sitzung
(`localStorage["housekeeping.auth"]`, nur Konto-ID und E-Mail). Der Service Worker hält einen
Speicher `housekeeping-files` statt je Version eines; Daten der Nutzer liegen dort nie (nur
gleiche Herkunft, nur Dateien aus seiner Liste). Entfällt: die Speicher `housekeeping-precache-*`.

## Risiken

| Risiko                                             | Gegenmaßnahme                                                                                                                                                                                                                    | Test                     |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Cache eines anderen Kontos erscheint               | Cache trägt seine Konto-ID, `load` verwirft fremde; Sitzungswechsel löscht vor dem Laden                                                                                                                                         | AC-006, AC-007           |
| Abgemeldetes / gelöschtes Konto sieht weiter Daten | Ablehnung der Erneuerung und `user_not_found` melden ab und leeren das Gerät (`clearDevice`)                                                                                                                                     | AC-003, AC-004           |
| Netzfehler meldet fälschlich ab                    | Nur endgültige Antworten gelten; Netzfehler und Zeitüberschreitung lassen die Sitzung                                                                                                                                            | AC-005, AC-010           |
| Abmelden wartet auf hängende Erneuerung            | Prüfung läuft außerhalb der Reihe; ihr Ergebnis gilt nur, solange dasselbe Konto aktiv ist                                                                                                                                       | AC-009                   |
| Abmelden mit hängender Erneuerung, App geschlossen | Security-Check (mittel): supabase-js `signOut` wartet bis ~30 s auf die Erneuerung. Wir löschen die gespeicherte Sitzung sofort selbst, verwerfen Sitzungsereignisse bis `signOut` fertig ist; eine neue Anmeldung wartet darauf | AC-009                   |
| Navigation legt falsche Datei als Seite ab         | Security-Check (niedrig): der Service Worker holt immer die gelistete Adresse (`index.html`), nie die besuchte                                                                                                                   | AC-017                   |
| Ohne Anmeldung Daten sichtbar                      | Ohne gespeicherte Sitzung kein Cache                                                                                                                                                                                             | AC-008                   |
| Schreiben mit abgelaufener Sitzung                 | Schreiben wartet in supabase-js auf das Token; RLS prüft serverseitig                                                                                                                                                            | bestehende AC-005 (0003) |
| Service Worker speichert fremde Inhalte            | Nur Dateien aus seiner Liste, gleiche Herkunft, nie Supabase-Pfade                                                                                                                                                               | AC-017                   |
| Alte Version bleibt hängen                         | Hinweis „Neue Version verfügbar“ mit „Neu laden“ (ADR-0015), Mindestversion unverändert                                                                                                                                          | AC-018                   |
| Startbild blockiert die App                        | `pointer-events: none`, entfernt beim ersten Bild der App                                                                                                                                                                        | AC-020                   |

## Umsetzung

- [x] 1. Steuerung: schneller Start aus der gespeicherten Sitzung, Prüfung im Hintergrund (AC-001–009)
- [x] 2. Zeitlimit für Supabase Auth, Notbremse Cache, Ende des Wartens auf den ersten Abgleich (AC-010–013)
- [x] 3. Service Worker: ein Speicher über Versionen, Seite aus dem Speicher, Schriften bei Gebrauch (AC-014–018)
- [x] 4. Startbild in `index.html`, entfernt beim ersten Bild (AC-019–021)
- [x] 5. e2e `rundgang-schneller-start-0093`, Messung vorher/nachher (`tmp/startup/after/`)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; e2e einzeln mit
      `E2E_SKIP_RESET=1`; Security-Check über den Diff

## Nachweis (05.12.2026)

- Rot zuerst: `auth.test.ts` 10 rot, `auth-start.test.ts` 4 rot, `backend.test.ts -t 0093` 2 rot,
  `sw.test.mjs` 7 rot, e2e `rundgang-schneller-start-0093` 4 rot (AC-001, AC-013, AC-019/021,
  AC-005/015); nach dem Security-Check AC-009 (signOut wartet) und AC-017 (Navigation) je 1 rot.
- Grün: `pnpm check` (alle Pakete, Coverage), `pnpm --filter @housekeeping/app test` 106/106,
  e2e einzeln: `rundgang-schneller-start-0093` 7/7, `rundgang-backend-anmeldung` 16/16,
  `rundgang-shell` 14/14, `rundgang-handy` 13/13, `rundgang-version` AC-021–023 (AC-025 nicht
  gestartet: setzt einen frischen Seed voraus und hakt im Demo-Haushalt ab).
- Messung (`tmp/startup/`, lokale Supabase, Chromium; vorher = develop 07099d95):

  | Fall                                         | vorher        | nachher                                       |
  | -------------------------------------------- | ------------- | --------------------------------------------- |
  | Sitzung gültig                               | 0,14 s        | 0,13 s                                        |
  | Sitzung abgelaufen, Auth antwortet nach 20 s | 20,2 s        | 0,13 s                                        |
  | Sitzung abgelaufen, Auth antwortet nie       | > 90 s        | 0,12 s                                        |
  | Sitzung abgelaufen, offline                  | 25,6 s        | 0,09 s                                        |
  | Supabase antwortet gar nicht                 | > 60 s        | 0,12 s                                        |
  | Erstes Bild (Text) vor dem Bundle, Fast 3G   | erst mit JS   | 1,2 s                                         |
  | Erster Start nach Version (Fast 3G): Inhalt  | 47 s          | 0,2 s                                         |
  | Erster Start nach Version: geladene Dateien  | 107 (22,6 MB) | 4 (8,3 MB, davon 8,2 MB Bundle unkomprimiert) |
  | Erster Besuch: Dateien                       | 113 (23 MB)   | 82 (19,2 MB, nur Schriften des Designs)       |

- Security-Check (security-auditor): mittel — Abmelden während hängender Erneuerung ließ die
  Sitzung bis ~30 s gespeichert; behoben (Sitzung sofort weg, Ereignisse verworfen, neue Anmeldung
  wartet). Niedrig — Navigation konnte eine beliebige Datei als Seite speichern; behoben. Beide
  unter „Risiken“.
- Startbild hell/dunkel, Handy und Desktop angesehen (`tmp/startup/after/splash-*.png`).
