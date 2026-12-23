---
status: umgesetzt
datum: 2026-12-22
---

# 0195 — Tempo und Paketgröße

**Quelle:** Review 11, Bereich Tempo (`tmp/ux-review-11/tempo.md`), Befunde P11-03 bis P11-07, und
A11-06 aus `tmp/ux-review-11/android-chrome.md`. P11-01 und P11-02 gehören zu Spec 0192 (Abgleich).
Enrico hat alle „sollte“ und „nice-to-have“ freigegeben; Fragen ohne kritischen Pfad entscheide ich
selbst und halte sie unter „Entscheidungen“ fest. **Kritischer Pfad:** nein. Service Worker und
Build-Prüfung gehören zur Auslieferung, ändern aber weder Anmeldung, RLS noch Abgleich; die CSP
bleibt unverändert.

## Ziel

Die App lädt beim ersten Besuch und nach jedem Update weniger und startet schneller, besonders auf
einem Mittelklasse-Android: nur die Icons, die sie zeigt, kein Sport-Bildschirm, kein Showroom und
keine 64 Sprachpakete von zod im Housekeeping-Paket, keine doppelt geladenen Dateien beim
Erstbesuch und die Schriften früher. Der Kalender wechselt zu Woche und Jahr ohne spürbares Warten,
und im Dunkelmodus ist der Start so dunkel, wie die Plattform es zulässt.

## Nicht-Ziele

- P11-01 und P11-02 (Delta-Abgleich, doppelter Start-Pull): Spec 0192. `packages/api` bleibt hier
  unberührt.
- P11-08 (zod-Schemas des Agenten beim Start): „irrelevant“ bewertet, nicht in diesem Paket.
- Sport: kein Verhalten ändert sich. Der Sport-Build bleibt, wie er ist; nur die Housekeeping-Variante
  lässt die Sport-Routen weg. Sport-Code, den Housekeeping selbst nutzt (Einstellungen, Glocke,
  Kalender), bleibt im Paket.
- Vorab-Cachen erst nach dem ersten Abgleich starten (Ausblick in P11-05): nicht gebaut, der
  doppelte Download ist der eigentliche Befund.
- Keine e2e-Tests (Auftrag), keine Änderung der CSP.

## Anforderungen

### Paketgröße

**REQ-001 — Nur genutzte Icons (P11-03).** Das Housekeeping-Paket enthält nur die Lucide-Icons des
App-Icon-Satzes, nicht alle rund 2 000. Quelle: P11-03. Offline: offline vollständig (Build).

- AC-001: Angenommen `packages/ui/src/icons.ts` · Wenn die App gebaut wird · Dann importiert sie jedes
  Icon einzeln (`lucide-react-native/icons/<name>`) und das Entry-Bundle ist mindestens 2 MB kleiner
- AC-002: Angenommen ein Export, dessen Entry-Bundle über dem Budget liegt · Wenn
  `check-web-export` läuft · Dann schlägt der Build mit einer Meldung fehl, die das Budget nennt

**REQ-002 — Kein Sport, kein Showroom, keine zod-Sprachpakete (P11-04).** Die Variante „home“
bündelt die Routen unter `src/app/sport/` nicht, ein Build ohne Dev-Login den Showroom nicht, und
zod kommt ohne seine Sprachpakete (nur Englisch, wie bisher genutzt). Quelle: P11-04. Offline:
offline vollständig (Build).

- AC-003: Angenommen ein Housekeeping-Export · Wenn `check-web-export` läuft · Dann enthält das
  Bundle keine Route `./sport/…`; enthält es eine, schlägt der Build fehl
- AC-004: Angenommen ein Export ohne `EXPO_PUBLIC_DEV_LOGIN=1` · Wenn `check-web-export` läuft ·
  Dann enthält das Bundle die Route `./showroom.tsx` nicht; enthält es sie, schlägt der Build fehl
- AC-005: Angenommen ein Export · Wenn `check-web-export` läuft · Dann enthält das Bundle keine
  zod-Sprachpakete; enthält es eines, schlägt der Build fehl
- AC-006: Angenommen Housekeeping unter `/sport/…` · Wenn die Adresse geöffnet wird · Dann geht es
  wie bisher zur Sport-Adresse (Spec 0110, AC-021); der Sport-Build
  (`EXPO_PUBLIC_APP_VARIANT=sport`) baut und prüft grün und enthält seine Routen

### Erstbesuch

**REQ-003 — Gehashte Dateien nicht doppelt laden (P11-05).** Der Service Worker übernimmt Dateien
mit Hash im Namen (ohne Revision) beim Installieren und beim Nachladen der Schriften aus dem
HTTP-Cache, statt sie mit `cache: 'reload'` neu zu holen. Dateien mit Revision (index.html,
theme-boot.js …) holt er weiter frisch. Static Web Apps liefert `/assets/*` (Schriften, Fotos,
Icons, alle mit Hash im Namen) wie `/_expo/static/*` als unveränderlich aus. Quelle: P11-05.
Offline: offline vollständig.

- AC-007: Angenommen eine Datei mit Hash im Namen · Wenn der Service Worker sie beim Installieren
  oder auf „cache-fonts“ speichert · Dann fragt er sie ohne `cache: 'reload'` an
- AC-008: Angenommen eine Datei mit Revision · Wenn der Service Worker sie speichert · Dann fragt er
  sie mit `cache: 'reload'` an
- AC-015: Angenommen `staticwebapp.config.json` · Wenn eine Datei unter `/assets/` ausgeliefert
  wird · Dann mit `Cache-Control: public, max-age=31536000, immutable`; fehlt die Regel, schlägt
  `check-web-export` fehl

**REQ-004 — Schriften früher (P11-06).** index.html lädt die Schriften des Standard-Designs
„Markthalle“ per `<link rel="preload" as="font" crossorigin>` vor, sodass sie nicht erst nach dem
Bundle angefragt werden. Quelle: P11-06. Offline: offline vollständig.

- AC-009: Angenommen ein Export · Wenn `finish-web-export` läuft · Dann stehen in index.html
  Preload-Links für genau die Schriftdateien des Standard-Designs, mit den gehashten Pfaden des
  Exports
- AC-010: Angenommen eine Schrift des Standard-Designs fehlt im Export · Wenn `finish-web-export`
  läuft · Dann schlägt der Build fehl

### Kalender

**REQ-005 — Wechsel zu Woche und Jahr ohne Nachrendern (P11-07).** Ein Wechsel der Ansicht rendert
den Kalender nicht mehr bei jedem Bild der „Was kochen wir?“-Zeile neu und rendert die alte
Ansicht vor dem Verlassen nicht noch einmal. Quelle: P11-07. Offline: offline vollständig.

- AC-011: Angenommen Telefon, Kalender in der Woche · Wenn die Zeile „Was kochen wir?“ auf- oder
  zugleitet · Dann rendert der Kalender je Bild nur die mitwandernden Tageköpfe neu, nicht die Tage
- AC-012: Angenommen Telefon, Kalender im Jahr · Wenn „Woche“ getippt wird · Dann wird das Jahr
  nicht vor dem Wechsel noch einmal gerendert, und die Woche steht wie bisher bei heute
- AC-013: Angenommen Telefon, Fast 4G, CPU 4× · Wenn Monat → Jahr → Woche gewechselt wird · Dann
  sinkt der Median bis sichtbar für Woche und Monat deutlich und für das Jahr nicht schlechter
  (Messung, 3 Läufe)

### Dunkelmodus

**REQ-006 — Startfarbe im Dunkelmodus (A11-06).** Das Manifest nennt zusätzlich die dunklen Farben
(`color_scheme_dark`), die Startseite färbt sich wie bisher per `theme-color` mit `media` und
theme-boot.js. Quelle: A11-06. Offline: offline vollständig.

- AC-014: Angenommen das Housekeeping-Manifest · Wenn es gelesen wird · Dann hat es hell
  `#FAF6EE` und unter `color_scheme_dark` `#1B1613` als Hintergrund- und Themenfarbe

## Entscheidungen

1. Icons per Einzelimport statt Metro-Tree-Shaking (`EXPO_UNSTABLE_TREE_SHAKING`): eine Datei,
   kein experimenteller Schalter im Build.
2. Routen je Variante über `resolver.blockList` in einer neuen `apps/app/metro.config.js`: Metro
   nimmt gesperrte Dateien nicht in die Dateiliste, also findet auch der `require.context` von
   expo-router sie nicht. Showroom gesperrt, wenn `EXPO_PUBLIC_DEV_LOGIN` nicht `1` ist (die Route
   zeigt dort ohnehin „nicht gefunden“). Der Sport-Build bleibt unverändert.
3. zod-Sprachpakete: Der Resolver lenkt `zod/v4/locales/index.js` auf ein kleines Modul, das nur
   `en` ausgibt. Die App nutzt keine Sprache außer der eingebauten englischen (keine Stelle
   ruft `z.locales` oder `z.config(<locale>)`).
4. Budget im Build: Entry-Bundle der Variante „home“ höchstens 7,5 MB (vorher 9,16 MB, danach
   gemessen in „Nachweis“). Ein Budget fängt jede Rückkehr eines ganzen Icon-Satzes ab, ohne
   Lucide-Interna zu prüfen.
5. WOFF2: **Grenze.** `@expo-google-fonts` liefert nur TTF, und expo-font lädt die Datei über die
   Asset-URL des Bundles. WOFF2 hieße eine neue Build-Abhängigkeit zum Umwandeln und das Umschreiben
   der Asset-Pfade im Bundle. Azure Static Web Apps komprimiert TTF ohnehin; der Preload bringt den
   größeren Teil des Gewinns (Anfrage vor dem Bundle statt danach).
6. Preload nur für das Standard-Design: theme-boot.js kennt die Datei-Hashes nicht; wer ein anderes
   Design gewählt hat, lädt beim Erstbesuch ohnehin das Standard-Design nicht, und nach dem
   Erstbesuch liefert der Service Worker index.html und die Schriften aus dem Speicher. Kosten für
   andere Designs: einmal fünf Schriften (ca. 190 KB) beim allerersten Besuch.
7. Kalender: `useFillHeight` misst und setzt nur noch, wenn die Füllhöhe an ist (ab 1100 px); die
   Tagesköpfe der Woche lesen die Klebehöhe in einer eigenen kleinen Komponente; ein Wechsel der
   Ansicht stößt kein Scrollen mehr an, weil die neue Ansicht beim Einhängen selbst zu heute
   scrollt (`useScrollTo`, Spec 0021, REQ-004).
8. A11-06 ist eine **Grenze**: Chrome auf Android baut das Startbild der installierten App beim
   Installieren aus `background_color` und kennt (Stand Dezember 2026) keine dunkle Variante;
   `color_scheme_dark` ist ein offener Vorschlag (Chromium-Experiment, WebKit in Arbeit). Hell
   bleibt das Startbild hell, im Dunkelmodus blitzt es weiter kurz hell, bis theme-boot.js färbt.
   Ein mittlerer Grauton würde jeden Start im hellen Modus verschlechtern und ist darum verworfen.
9. Beweis für REQ-005: apps/app hat keine Komponenten-Tests; der Test ist ein Zählskript über den
   React-Commit-Hook (`tmp/ux-review-11/fix-0195/calfibers.cjs`): Commits und gerenderte
   Komponenten je Wechsel sind deterministisch, anders als Zeiten.
10. `/assets/*` unveränderlich (AC-015): Ohne die Regel antwortet der HTTP-Cache bei `no-cache` nur
    nach einer Rückfrage; erst damit lädt der Service Worker Schriften und Fotos des Erstbesuchs gar
    nicht mehr. Expo legt unter `/assets/` nur Dateien mit Inhalts-Hash im Namen ab (geprüft: 70 von
    70 im Export), ein neuer Inhalt bekommt also einen neuen Namen.
11. Das Jahr bleibt **teilweise**: Es hängt 2 158 Elemente für 365 Tageszellen ein; das kostet
    die Zeit, nicht ein Nachrendern. Eine schlankere Tageszelle wäre ein eigener Umbau des Jahres
    und ist nicht Teil dieses Pakets.

## Daten

Entfällt: keine Daten, kein Schema. Gelesen wird nur der Test-Haushalt (Test-Enrico) beim Messen.

## Umsetzung

- [x] 1. Messung vorher (3 Läufe, Fast 4G + CPU 4×, WebKit), Bundle-Zusammensetzung
- [x] 2. Tests rot: `check-web-export` (Budget, Routen, zod, `/assets/*`), `sw.test.mjs`
      (Cache-Modus), `font-preload.test.mjs`, Manifest (AC-001 bis AC-010, AC-014, AC-015)
- [x] 3. Icons einzeln (REQ-001)
- [x] 4. `metro.config.js`: Routen je Variante, zod-Sprachpakete (REQ-002)
- [x] 5. Service Worker und `/assets/*` (REQ-003), Preload (REQ-004), Manifest (REQ-006)
- [x] 6. Kalender (REQ-005), Zählskript rot dann grün
- [x] 7. Messung nachher, Sport-Build grün, Durchklicken hell/dunkel, Telefon/Desktop
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, Sport-Build grün

## Nachweis

- Tests zuerst rot (`tmp/ux-review-11/fix-0195/red/`): `bundleProblems` fehlte, `font-preload.mjs`
  fehlte, Service Worker holte gehashte Dateien mit `reload`, Manifest ohne `color_scheme_dark`,
  `/assets/*` mit `no-cache`; `check-before-dist.log`: der alte Export verletzt Budget, Sport-Routen,
  Showroom und zod-Sprachpakete. Danach grün: `check-web-export` 45, `sw` 10, `font-preload` 3,
  `theme-boot` 22 Tests; `pnpm format:check && pnpm check` grün.
- `pnpm build:web` grün für Housekeeping (mit und ohne Dev-Login) und für Sport
  (`EXPO_PUBLIC_APP_VARIANT=sport`, alle 13 Sport-Routen im Bundle; Start, Anmeldung und
  Trainingsseite laufen). `/sport` in Housekeeping leitet weiter zur Sport-Adresse.
- Messung wie im Review (`tmp/ux-review-11/fix-0195/`, Skripte aus `tempo/`): Build über einen
  statischen Server mit Brotli und den Cache-Regeln von `staticwebapp.config.json`, Playwright
  Chromium 412 × 915, Fast 4G + CPU 4×, und WebKit (iPhone 14, ohne Drosselung). Median aus 3 Läufen,
  vorher und nachher direkt nacheinander bei ruhiger Maschine (`before2/`, `after2/`; ein erster
  Lauf `before/` unter Last lag 30 % höher und zählt nicht).

| Messung                                          | vorher                        | nachher                       |
| ------------------------------------------------ | ----------------------------- | ----------------------------- |
| Entry-Bundle minifiziert / gzip / br             | 9,16 MB / 2 053 KB / 1 703 KB | 6,16 MB / 1 706 KB / 1 421 KB |
| davon Lucide / zod / `features/sport`            | 2 550 / 541 / 343 KB          | 135 / 245 / 54 KB             |
| Module im Entry-Bundle                           | 4 363                         | 2 348                         |
| Erstbesuch bis Reload: Anfragen / Bytes (br)     | 88 / 6,13 MB                  | 80 / 3,77 MB                  |
| Erstbesuch: doppelt geladen                      | Entry, 5 Schriften, 2 Fotos   | nichts                        |
| Schriften angefragt ab Seitenstart               | 3,19 s                        | 0,37 s                        |
| Anmeldeknopf bedienbar                           | 3 635 ms                      | 3 196 ms                      |
| First Contentful Paint                           | 3 204 ms                      | 2 788 ms                      |
| Total Blocking Time bis Login                    | 691 ms                        | 437 ms                        |
| Warmstart bis Übersicht mit Daten / TBT          | 826 / 462 ms                  | 690 / 379 ms                  |
| WebKit: Anmeldeknopf / FCP / Warmstart           | 380 / 261 / 357 ms            | 309 / 196 / 299 ms            |
| Kalender → Monat (sichtbar)                      | 140 ms                        | 91 ms                         |
| Kalender → Jahr (sichtbar)                       | 260 ms                        | 238 ms                        |
| Kalender → Woche (sichtbar / Eingabe-Antwort)    | 239 / 80 ms                   | 178 / 16 ms                   |
| Renders je Wechsel Woche / Monat / Jahr (Zähler) | 12 194 / 7 326 / 6 443        | 2 330 / 2 323 / 6 009         |

- Profil vor dem Fix (`prof/`): Nach Woche und Monat renderte der Kalender 11–13 Bilder lang je
  Bild 589–717 Komponenten neu (Füllhöhe gemessen, Klebehöhe in der Wochenliste), beim Verlassen
  des Jahres einmal das ganze Jahr (Scroll-Anfrage). Danach je Bild nur noch Screen (56–68).
- Durchgeklickt (`ui/`): Telefon und Desktop, hell und dunkel: Übersicht, Woche (steht bei heute,
  Tageskopf klebt unter der Zeile „Was kochen wir?“), Monat, Jahr; Icons und Markthalle-Schriften
  geladen, keine Preload-Warnung, kein Seitenfehler. Einziger Konsolenfehler: 403 von der lokalen
  Function `search-embeddings`, unabhängig von dieser Spec.
- e2e nicht gelaufen (Auftrag).
