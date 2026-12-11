---
status: umgesetzt
datum: 2026-12-10
---

# 0110 — Sport: Gerüst, Volt, eigener Web-Build

**Quelle:** Sport-Konzept (`docs/product/sport/README.md`), Enricos Entscheidungen vom 09.12. und
10.12.2026 (Abschnitt 18: Phase 0 = Gerüst, Theme „Volt“, Link in den Einstellungen, einfaches
Trainings-Log; **eine Expo-App, ein Code, eine Datenbank, zwei Web-Builds**), Prüfung
`tmp/sport-plan/PLAN.md` (Punkte 2, 3, 9, 12–14, 20, 27, 30). Entscheidung zur Auslieferung:
[ADR-0025](../../adr/0025-auslieferung-von-sport.md). 0110 und 0111 gehen **zusammen in die nächste
Veröffentlichung** (Enrico, 10.12.2026). **Kritischer Pfad:** ja: Infrastruktur und
Auslieferung (zwei weitere Static Web Apps, Pipeline, CSP), Anmeldung (neue Herkunft in den
Rücksprung-Adressen).

## Ziel

Sport ist ein eigener Teil der App mit eigenem Aussehen („Volt“: Graphit und Limette, hell und
dunkel), eigener Seite „Heute“ und eigener Adresse `sport.kuschel-nest.de`. Wer sie auf den
Home-Bildschirm legt, hat dort „Sport“ mit Sport-Symbol, das direkt in Sport startet; Housekeeping
bleibt, wie es ist. Ein Code, eine Datenbank, ein Haushalt, dieselben Daten. Erkennbar gelöst, wenn
Enrico auf dem iPhone `sport.kuschel-nest.de` auf den Home-Bildschirm legt, sich dort einmal anmeldet,
„Heute“ in Volt sieht und über „Zu Zuhause“ zu Housekeeping kommt.

## Nicht-Ziele

- Trainings erfassen (Spec 0111), Timer (spätere Phase, Konzept Abschnitt 6), Kalender und
  Aktivitäten in Sport, Duell, Personen-Filter, Fortschritt.
- Ein eigenes Expo-Projekt, getrennter Code, eine zweite Datenbank oder ein zweites Supabase-Projekt.
- Gemeinsame Anmeldung über beide Adressen: Sport ist eine andere Herkunft, man meldet sich dort
  einmal extra an (Entscheidung 3).
- Ein Umschalter Zuhause ↔ Sport in Kopf, Tab-Leiste oder Seitenleiste.
- Volt in der Theme-Auswahl von Zuhause oder ein zweites Sport-Theme (`sportThemeId`).
- Native Apps.

## Anforderungen

### Gerüst

**REQ-001 — Route `/sport` mit eigenem Rahmen.** Alle Sport-Seiten liegen unter `/sport/**` in
einem eigenen Layout: am Handy Kopf mit Avatar oben rechts (→ „Einstellungen“ von Sport), solange es
nur „Heute“ gibt ohne Tab-Leiste; am Desktop/Tablet eine Seitenleiste „Kuschel-Nest · Sport“ mit
„Heute“ und unten der Personenkarte mit „Einstellungen“ (Entwurf `desk-heute.png`). Die Hinweise
Offline, Update und Installieren erscheinen wie in Zuhause. Eine unbekannte Adresse unter `/sport`
zeigt „Seite nicht gefunden“ mit Link zu Sport „Heute“. Offline: offline vollständig (nur lesen).

- AC-001: Angenommen ich bin im Sport-Build angemeldet · Wenn ich `/sport` am Handy (390 px) öffne ·
  Dann sehe ich „Heute“ mit meinem Avatar oben rechts Und keine Tab-Leiste von Zuhause
- AC-002: Angenommen ich bin angemeldet · Wenn ich `/sport` am Desktop (1440 px) öffne · Dann zeigt
  die Seitenleiste „Kuschel-Nest“, „Sport“ und den Eintrag „Heute“ markiert Und keinen Eintrag von
  Zuhause
- AC-003: Angenommen ich bin angemeldet · Wenn ich `/sport/gibtsnicht` öffne · Dann sehe ich „Seite
  nicht gefunden“ Und der Link führt zu `/sport`
- AC-004: Angenommen ich bin offline und war schon einmal angemeldet · Wenn ich Sport öffne · Dann
  steht der Hinweis „Offline“ wie in Zuhause Und die Seite „Heute“ ist da

**REQ-002 — Bereich `sport` für Markierung und „Zurück“.** `/sport` und jede Adresse darunter gehören
zum Bereich `sport` (`Origin`, `SECTION_START`, `sectionOfPath`), nie zu „Verwalten“. Offline:
offline vollständig.

- AC-005: Angenommen die Adresse `/sport` · Wenn `sectionOfPath` sie einordnet · Dann ist das
  Ergebnis `sport` Und für `/sport/einstellungen` ebenso
- AC-006: Angenommen die Adresse `/sportverein` · Wenn `sectionOfPath` sie einordnet · Dann ist das
  Ergebnis nicht `sport`

### Aussehen

**REQ-003 — Theme „Volt“.** Der Sport-Build zeigt alles in Volt, auch Anmeldung, Blätter,
Bestätigungen und Hinweise. Volt folgt der Einstellung Hell/Dunkel/System. Limette ist Fläche mit
dunkler Schrift, nie Schrift auf hellem Grund. Der Housekeeping-Build bleibt im gewählten Theme; Volt
steht nicht in dessen Auswahl. Offline: offline vollständig.

- AC-007: Angenommen Darstellung „Dunkel“ · Wenn ich Sport öffne · Dann ist der Hintergrund Volt
  dunkel (Graphit) Und ein geöffnetes Blatt ebenso
- AC-008: Angenommen ich bin abgemeldet im Sport-Build · Wenn die Anmeldung erscheint · Dann ist sie
  in Volt
- AC-009: Angenommen die Tokens von Volt hell und dunkel · Wenn der Kontrast-Test läuft · Dann
  erreichen Text und Akzent-Text auf ihren Flächen mindestens 4,5 : 1
- AC-010: Angenommen ich öffne in Housekeeping „Einstellungen“ → „Darstellung“ · Wenn ich die Themes
  durchsehe · Dann gibt es dort kein „Volt“
- AC-011: Angenommen Darstellung „Dunkel“ · Wenn Sport kalt startet · Dann ist der Hintergrund vor
  dem ersten Bild Volt dunkel, nicht Beige (`theme-boot.js` des Sport-Builds)

### Wechsel und Einstellungen

**REQ-004 — Link „Zu Sport“ / „Zu Zuhause“.** In den Einstellungen von Housekeeping steht ein
Link-Knopf „Zu Sport“, der die Sport-Adresse der Umgebung öffnet (`https://sport.kuschel-nest.de/sport`,
in der Vorschau `https://test.sport.kuschel-nest.de/sport`); in Sport „Zu Zuhause“ zurück zur
Housekeeping-Adresse. Es ist ein Sprung zu einer anderen Adresse: Aus einer installierten Web-App
öffnet er den Browser oder die dort installierte andere Web-App. Sonst gibt es keinen Umschalter.
Offline: nur online beim ersten Mal (die andere Adresse muss einmal geladen sein); danach startet das
Ziel aus seinem eigenen Speicher.

- AC-012: Angenommen ich bin in Housekeeping (Produktion) unter „Einstellungen“ · Wenn ich „Zu Sport“
  tippe · Dann öffnet `https://sport.kuschel-nest.de/sport`
- AC-013: Angenommen die Vorschau · Wenn ich in Sport „Zu Zuhause“ tippe · Dann öffnet
  `https://test.house.kuschel-nest.de/`
- AC-014: Angenommen ich bin in Housekeeping · Wenn ich Tab-Leiste und Seitenleiste durchsehe · Dann
  gibt es dort keinen Eintrag „Sport“

**REQ-005 — Einstellungen in Sport.** `/sport/einstellungen` zeigt dieselben persönlichen
Einstellungen (Profil, Darstellung, KI, Abmelden) im Rahmen von Sport; unter „Darstellung“ nur
Hell/Dunkel/System, keine Theme-Auswahl. Offline: offline lesend (Ändern wie in Zuhause).

- AC-015: Angenommen ich bin in Sport · Wenn ich auf den Avatar tippe · Dann öffnet
  `/sport/einstellungen` mit „Zu Zuhause“ Und „Darstellung“ zeigt nur „Hell“, „Dunkel“, „System“
- AC-016: Angenommen ich bin in Sport angemeldet und in Housekeeping auch · Wenn ich in Sport
  „Abmelden“ bestätige · Dann sehe ich in Sport die Anmeldung Und Housekeeping bleibt angemeldet

### Heute

**REQ-006 — Seite „Heute“ mit leerem Zustand.** `/sport` zeigt „Heute“ mit dem Datum
(„Mittwoch, 9. Dezember“) und einen leeren Zustand „Noch keine Trainings“. Spec 0111 füllt die
Seite. Offline: offline vollständig.

- AC-017: Angenommen heute ist Mittwoch, der 9. Dezember 2026 · Wenn ich `/sport` öffne · Dann steht
  unter „Heute“ „Mittwoch, 9. Dezember“
- AC-018: Angenommen der Haushalt hat noch nichts in Sport · Wenn ich `/sport` öffne · Dann steht
  „Noch keine Trainings“ Und kein Fehler

### Zwei Web-Builds

**REQ-007 — Build-Variante.** `EXPO_PUBLIC_APP_VARIANT` (`home` Standard, `sport`) wählt beim Bauen:
Name, Titel, Manifest (`id` und `start_url` `/sport`, `scope` `/`, Name und Kurzname „Sport“,
Volt-Farben), Symbole, Startbilder, `theme-boot.js`, Service Worker und Ausgabeordner. Im Sport-Build
leitet `/` auf `/sport`; außer `/sport/**` und den gemeinsamen Seiten ohne Bereich (Anmeldung,
Einladung annehmen) führt jede Adresse auf `/sport`. Im Housekeeping-Build führt `/sport/**` zur
Sport-Adresse der Umgebung mit demselben Pfad. Offline: offline vollständig (Weiterleitung im
Router, nicht auf dem Server).

- AC-019: Angenommen `EXPO_PUBLIC_APP_VARIANT=sport pnpm build:web` · Wenn ich die Ausgabe prüfe ·
  Dann hat `index.html` den Titel „Sport“, das Sport-Manifest und `apple-touch-icon` des Sport-Symbols
  Und `check-web-export` ist grün
- AC-020: Angenommen der Build ohne Variante · Wenn ich die Ausgabe prüfe · Dann ist sie gleich der
  heutigen (Titel, Manifest „Housekeeping“, Symbole, Startbilder)
- AC-021: Angenommen der Sport-Build · Wenn ich `/`, `/liste` oder `/kalender` öffne · Dann bin ich auf
  `/sport`
- AC-022: Angenommen der Housekeeping-Build der Vorschau · Wenn ich `/sport/einstellungen` öffne · Dann
  bin ich auf `https://test.sport.kuschel-nest.de/sport/einstellungen`
- AC-023: Angenommen ein unbekannter Wert `EXPO_PUBLIC_APP_VARIANT=sprot` · Wenn gebaut wird · Dann
  bricht der Build mit Fehler ab

**REQ-008 — Auf den Home-Bildschirm.** Von Sport aus „Zum Home-Bildschirm“ legt „Sport“ mit
Sport-Symbol an, das in `/sport` startet; Housekeeping auf dem Home-Bildschirm bleibt unverändert.
Offline: offline vollständig (Start), Anmelden nur online.

- AC-024: Angenommen iPhone mit iOS 26, Safari auf `https://sport.kuschel-nest.de/sport` · Wenn ich
  „Teilen“ → „Zum Home-Bildschirm“ wähle · Dann schlägt Safari „Sport“ mit dem Sport-Symbol vor Und
  der Eintrag öffnet `/sport` (Gerätetest)
- AC-025: Angenommen Android mit Chrome auf der Sport-Adresse · Wenn Chrome „Installieren“ anbietet
  und ich zustimme · Dann gibt es „Sport“ neben „Housekeeping“ Und es startet in `/sport` (Gerätetest)
- AC-026: Angenommen Housekeeping liegt auf dem Home-Bildschirm und das Gerät ist offline · Wenn ich
  es öffne · Dann startet Zuhause wie vor dieser Spec

### Auslieferung

**REQ-009 — Zwei weitere Static Web Apps.** Produktion `sport.kuschel-nest.de` und Vorschau
`test.sport.kuschel-nest.de`, je eine Azure Static Web App im Tarif Free, eingerichtet nach den
Regeln von `docs/architecture/betrieb.md` (Entscheidung 6). Offline: entfällt.

- AC-027: Angenommen die Einrichtung ist abgeschlossen · Wenn ich `https://sport.kuschel-nest.de/` und
  `https://test.sport.kuschel-nest.de/` abrufe · Dann antworten beide mit `200` über HTTPS
- AC-028: Angenommen die Variablen der alten Adressen sind gesetzt · Wenn ich die
  `azurestaticapps.net`-Adresse einer Sport-SWA abrufe · Dann leitet sie mit `301` oder `308` auf die
  eigene Domain

**REQ-010 — Pipeline baut und liefert beide.** `preview.yml`, `release.yml` und `redeploy-web.yml`
bauen beide Varianten aus demselben Commit und liefern jede an ihre Static Web App; `verify.mjs`
prüft je Adresse `version.json` (gleicher Commit, gleiche Version), CSP mit dem richtigen
Supabase-Projekt und die Umleitung der alten Adresse; `e2e` hat einen Rauchtest für Sport. Offline:
entfällt.

- AC-029: Angenommen ein Lauf von `preview.yml` · Wenn er grün ist · Dann nennen
  `https://test.house.kuschel-nest.de/version.json` und `https://test.sport.kuschel-nest.de/version.json`
  denselben Commit
- AC-030: Angenommen der Sport-Build schlägt fehl · Wenn die Veröffentlichung läuft · Dann wird keine
  der beiden Adressen ausgeliefert
- AC-031: Angenommen der Rauchtest · Wenn er den Sport-Build mit Testkonto „Enrico (Test)“ öffnet ·
  Dann sieht er „Heute“ in Volt Und „Zu Zuhause“ zeigt auf die Housekeeping-Adresse
- AC-032: Angenommen der Deploy-Schritt der Vorschau · Wenn er das Token der Sport-SWA der
  Produktion lesen will · Dann scheitert das (Selbstprüfung wie heute)

**REQ-011 — Anmeldung auf der neuen Adresse.** Die Sport-Adressen stehen in den erlaubten
Rücksprung-Adressen von Supabase Auth und in `ALLOWED_ORIGINS` der Edge Functions; nach der
Google-Anmeldung landet man wieder auf der Sport-Seite, von der man kam. Weil Sport eine andere
Herkunft ist, meldet man sich dort **einmal extra** an, auf jedem Gerät. Offline: nur online.

- AC-033: Angenommen ich bin auf `https://sport.kuschel-nest.de/sport` abgemeldet · Wenn ich mich mit
  Google anmelde · Dann bin ich wieder auf `/sport` der Sport-Adresse
- AC-034: Angenommen eine Rücksprung-Adresse `https://fremd.example/sport` · Wenn Supabase Auth sie
  prüft · Dann lehnt es ab (`additional_redirect_urls` nur mit den eigenen Adressen)
- AC-035: Angenommen eine gespeicherte Rückkehr-Adresse `//fremd.example/sport` · Wenn die Anmeldung
  zurückkehrt · Dann lande ich auf `/sport` (`safeReturnPath` lehnt ab)
- AC-036: Angenommen eine Anfrage an eine Edge Function mit `Origin: https://sport.kuschel-nest.de` ·
  Wenn die CORS-Prüfung läuft · Dann ist sie erlaubt Und `Origin: https://fremd.example` nicht
- AC-037: Angenommen lokal mit `EXPO_PUBLIC_DEV_LOGIN=1` · Wenn ich den Sport-Build auf
  `http://localhost:8082` starte · Dann kann ich mich mit „Enrico (Test)“ anmelden

**REQ-012 — CSP und Server-Regeln je Variante.** Jeder Build bekommt seine CSP (gleicher Inhalt:
nur das eigene Supabase-Projekt) und seine `staticwebapp.config.json` (gleiche Kopfzeilen,
`navigationFallback` auf die eigene `index.html`). Offline: entfällt.

- AC-038: Angenommen beide Builds · Wenn `check-web-export` läuft · Dann haben beide genau eine CSP
  mit dem Supabase-Projekt der Umgebung Und keine Inline-Skripte außerhalb der Liste
- AC-039: Angenommen die Sport-SWA · Wenn ich `/sport/trainings` direkt abrufe · Dann liefert sie
  `index.html` mit `200` Und `/manifest.webmanifest` als `application/manifest+json`

## Entscheidungen

1. **Eine Expo-App, ein Code, eine Datenbank, zwei Web-Builds** (Enrico, 10.12.2026;
   [ADR-0025](../../adr/0025-auslieferung-von-sport.md)). Sport ist ein
   zweiter Build derselben App unter eigener Adresse.
2. **Was der Sport-Build zeigt:** nur `/sport/**` und die Seiten ohne Bereich (Anmeldung, Einladung
   annehmen). Kalender und Aktivitäten sind laut Konzept gemeinsam; sie kommen in späteren Phasen als
   Sport-Seiten (`/sport/kalender`, …) mit denselben Bausteinen aus `features/calendar` und
   `features/activities`. Sprünge auf reine Zuhause-Seiten öffnen die Housekeeping-Adresse.
3. **Andere Herkunft heißt eigener Speicher, überall:** einmal extra mit Google anmelden (auch
   Android und Desktop), eigener lokaler Speicher mit eigenem vollem Laden, eigene Einstellungen,
   eigene Offline-Warteschlange (ADR-0024); Abmelden in Sport meldet Housekeeping nicht ab und
   umgekehrt. Auf dem iPhone hätte das auch ein zweiter Home-Bildschirm-Eintrag derselben Adresse
   bedeutet ([web.dev: Detection](https://web.dev/learn/pwa/detection),
   [WebKit-Bug 181849](https://bugs.webkit.org/show_bug.cgi?id=181849),
   [firt.dev](https://firt.dev/notes/pwa-ios/)). Dafür entfallen die Schwächen eines Pfads in derselben
   Adresse: Safari nimmt die `start_url` des Manifests, das beim Laden des Dokuments galt
   ([GitLab #427560](https://gitlab.com/gitlab-org/gitlab/-/issues/427560),
   [WebKit-Bug 229059](https://bugs.webkit.org/show_bug.cgi?id=229059)); Chrome bietet eine zweite
   Web-App mit überlappendem `scope` nicht von selbst an
   ([web.dev: Multiple PWAs](https://web.dev/articles/building-multiple-pwas-on-the-same-domain)).
   Hier hat jede Adresse ihr eigenes Manifest, ihren Service Worker und ihr Installationsangebot.
4. **Bundle-Größe:** Expo Router bündelt alle Routen in eine Datei (`asyncRoutes: false`), beide
   Builds enthalten also den ganzen Code; der Sport-Build ist etwa so groß wie Housekeeping, und ein
   Gerät mit beiden lädt und speichert ihn zweimal. Angenommen, weil es nur einmal je Version anfällt
   (der Service Worker lädt danach nur Geändertes, ADR-0023). Erst wenn der Start von Sport
   spürbar leidet: eigenes Routenverzeichnis je Variante (Option `root` des Expo-Router-Plugins,
   vorher prüfen) oder `asyncRoutes`.
5. **Weiterleitungen im Router, nicht auf dem Server:** Sie wirken so auch offline aus dem
   Service-Worker-Speicher. Die Adressen der anderen Variante kommen beim Bauen aus
   `EXPO_PUBLIC_HOME_WEB_ORIGIN` bzw. `EXPO_PUBLIC_SPORT_WEB_ORIGIN` (je Umgebung aus den
   GitHub-Variablen; lokal `http://localhost:8081` und `http://localhost:8082`).
6. **Einrichtung nach `betrieb.md`:** Static Web Apps `swa-housekeeping-sport-prd` und
   `swa-housekeeping-sport-preview` in `rg-housekeeping-app-weu-prd`, Region East US 2 und Free wie
   die bestehenden, Staging aus. Die Rolle „Housekeeping SWA Deploy Token Reader“ je an der neuen SWA
   für `id-housekeeping-web-prd` bzw. `id-housekeeping-web-preview` (keine neuen Identitäten). Domains
   `sport.kuschel-nest.de` und `test.sport.kuschel-nest.de` per CNAME beim Domain-Anbieter (Enrico),
   danach als Standard setzen. GitHub-Variablen je Umgebung: `SPORT_SWA_NAME`,
   `PRODUCTION_SPORT_WEB_ORIGIN` / `PREVIEW_SPORT_WEB_ORIGIN`, später
   `PRODUCTION_SPORT_OLD_WEB_ORIGIN` / `PREVIEW_SPORT_OLD_WEB_ORIGIN`. Damit gibt es 4 von 10 Free-SWAs
   im Abonnement; Kosten unverändert.
7. **Supabase und Google:** `supabase/config.toml` nimmt je Remote die Sport-Adresse und ihr `/**`
   in `additional_redirect_urls` auf (über Umgebungsvariablen wie heute), lokal
   `http://localhost:8082` und den e2e-Server des Sport-Builds; `site_url` bleibt Housekeeping.
   `ALLOWED_ORIGINS` der Edge Functions enthält beide Adressen der Umgebung. In der Google Cloud
   Console bleibt die Rücksprung-URI der Supabase-Callback; die Sport-Adressen kommen zu den
   „Autorisierten JavaScript-Quellen“, falls dort heute die Housekeeping-Adressen stehen (Enrico
   prüft).
8. **Volt fest, ohne Auswahl.** Sport folgt Hell/Dunkel/System; „im Training immer dunkel“ kommt mit
   dem Trainingsmodus. Personenfarben (Enrico Limette, Nadja Blau) kommen mit dem Duell.
9. **Rahmen:** ein kleines `app/sport/_layout.tsx` mit `TabBar`/`Sidebar` aus `packages/ui` und dem
   gemeinsamen Hinweis-Block. Der Umbau der Hülle (Task 0) läuft vorher als eigener PR ohne
   Verhaltensänderung.
10. **Sport-Symbol** (Annahme aus dem Entwurf übernommen, 11.12.2026, Enrico schlief; im Vorschau-Test
    prüfen): Hantel (Lucide `dumbbell`, 45° gedreht) in Limette auf Graphit wie oben links in
    `desk-heute.png`, als SVG in `public-sport/icons/icon.svg`; die PNGs (180, 192, 512) sind daraus mit
    Playwright gerendert, die Startbilder per `startup-images.mjs sport`.
11. **e2e-Rauchtest:** `global-setup.ts` baut beide Builds mit den e2e-Adressen
    (`http://127.0.0.1:8790` Housekeeping, `:8791` Sport) und startet je einen Server; die Sport-Adresse
    steht nur lokal in `additional_redirect_urls`. Kosten: jeder e2e-Shard baut einen Build mehr.
12. **KI-Abschnitt in den Sport-Einstellungen** bleibt wie in REQ-005 („Profil, Darstellung, KI,
    Abmelden“), obwohl die Suche des AI Agent nur Zuhause betrifft; ausblenden wäre eine eigene
    Entscheidung für die nächste Phase.
13. DESIGN.md bekommt den Abschnitt „Sport“ (Grundsätze aus Konzept Abschnitt 10, Volt-Tokens, „Kein
    Wettbewerb“ gilt nur für Zuhause), damit spätere Reviews Serien und Duell nicht anmahnen.
14. Die Weiterleitung `sport.kuschel-nest.de` beim Domain-Anbieter aus dem Konzept vom 09.12. entfällt:
    Die Domain zeigt direkt auf die eigene Static Web App.

## Daten

Keine neue Tabelle, kein Sync-Wechsel, keine neuen personenbezogenen Daten. Sport liest und schreibt
dieselbe Datenbank über dieselbe Supabase-API. Auf dem Gerät hat Sport wegen der eigenen Herkunft
eigene Einstellungen (`housekeeping.settings.v1`), Sitzung, lokalen Speicher und Warteschlange.
Konfiguration: neue GitHub-Variablen (Entscheidung 6), Rücksprung-Adressen in Supabase,
`ALLOWED_ORIGINS`.

## Risiken

| Risiko                                                                               | Gegenmaßnahme                                                                                                                  | Test                                                         |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Fremde Adresse als Rücksprung nach der Anmeldung (offene Weiterleitung)              | `additional_redirect_urls` nur mit eigenen Adressen; `safeReturnPath` unverändert                                              | `verify.mjs` (`supabase config diff`), Unit (AC-034, AC-035) |
| Edge Functions nehmen Anfragen fremder Herkunft an                                   | `ALLOWED_ORIGINS` genau die zwei Adressen der Umgebung                                                                         | `http.test.ts` (AC-036)                                      |
| Vorschau-Lauf liest Token der Sport-Produktion                                       | Rolle je SWA nur an der Identität ihrer Umgebung; Selbstprüfung im Deploy-Schritt                                              | Lauf von `preview.yml` (AC-032)                              |
| Sport-Build zeigt auf das falsche Supabase-Projekt                                   | Supabase-Adresse je Umgebung wie heute; CSP nennt nur sie                                                                      | `verify.mjs` je Adresse (AC-038)                             |
| Nur eine Variante ausgeliefert, Versionen laufen auseinander                         | beide aus demselben Commit, Deploy erst wenn beide gebaut sind; `version.json` je Adresse                                      | AC-029, AC-030                                               |
| Ausgabe ohne Variante ändert sich ungewollt                                          | Standard `home`, unbekannter Wert bricht ab                                                                                    | `check-web-export.test.mjs` (AC-020, AC-023)                 |
| Weiterleitung `/sport/**` im Housekeeping-Build trifft andere Pfade                  | genaue Prüfung `pathname === '/sport' \|\| startsWith('/sport/')`                                                              | Unit (AC-006, AC-022)                                        |
| Abgemeldet sieht im Sport-Build Daten                                                | Sport hängt hinter derselben Anmelde-Sperre                                                                                    | Unit: abgemeldet → Anmeldung (AC-008)                        |
| Zweite Anmeldung überrascht Enrico und Nadja                                         | im Ziel und in der Vorschau-Checkliste offen gesagt; Hinweis bei der Anmeldung in Sport                                        | Gerätetest                                                   |
| Housekeeping startet nach der Änderung offline nicht mehr                            | Housekeeping-Build unverändert, Service Worker je Build                                                                        | `sw.test.mjs`, Gerätetest (AC-026)                           |
| Alte `azurestaticapps.net`-Adresse der Sport-SWA bleibt erreichbar ohne Umleitung    | eigene Domain als Standard, Prüfung „Alte Adresse“                                                                             | `verify.mjs --old-origin` (AC-028)                           |
| Cloud-Build zeigt mit `http://localhost…` auf das Gerät selbst (Security-Check)      | `webOriginProblems` erlaubt `http` nur, wenn auch Supabase lokal ist                                                           | `app-variant.test.mjs`                                       |
| Sport-Build enthält alle Housekeeping-Seiten (Security-Check, Hinweis)               | kein neuer Weg: dieselben Seiten, dieselbe RLS; Seiten, die beim Laden aus URL-Parametern schreiben, gelten für beide Adressen | —                                                            |
| Lokaler e2e-Server Sport (8791) nicht in `ALLOWED_ORIGINS` (Security-Check, Hinweis) | schlägt sicher fehl; Sport ruft noch keine Edge Function auf; bei Bedarf ergänzen                                              | —                                                            |

## Umsetzung

- [x] 0. Vorab-PR ohne Verhaltensänderung (erst nach Enricos Freigabe von Phase 0): Hülle aus
      `app/(tabs)/_layout.tsx` (Hinweis-Block, Tab-/Seitenleiste, Übergänge) als wiederverwendbare
      `ExperienceTabs` nach `features/shell`, Zuhause als Konfiguration; alle Tests grün, Screenshots
      von Zuhause vorher/nachher gleich
- [x] 1. `packages/core`: Bereich `sport` in `Origin`/`SECTION_START`/`sectionOfPath` (AC-005, AC-006)
- [x] 2. `packages/ui`: Theme `volt` hell/dunkel, nicht in der Auswahl; Kontrast-Test (AC-009, AC-010)
- [x] 3. Build-Variante: `EXPO_PUBLIC_APP_VARIANT`, Prüfung des Werts, Kopf, Manifest, Symbole,
      Startbilder, `theme-boot.js`, Service Worker und Ausgabeordner je Variante; `finish-web-export`
      und `check-web-export` je Variante (AC-011, AC-019, AC-020, AC-023, AC-038, AC-039)
- [x] 4. Weiterleitungen im Router je Variante (AC-021, AC-022)
- [x] 5. `app/sport/_layout.tsx`, `app/sport/index.tsx` „Heute“ leer, Seite nicht gefunden, Volt an
      der Wurzel im Sport-Build (AC-001 bis AC-004, AC-007, AC-008, AC-017, AC-018)
- [x] 6. Einstellungen: „Zu Sport“/„Zu Zuhause“ zur Adresse der Umgebung, `/sport/einstellungen`
      (AC-012 bis AC-016)
- [x] 7. Anmeldung: `supabase/config.toml` (lokal und Remotes), `ALLOWED_ORIGINS`, Rückkehr unter
      `/sport`; lokal `pnpm web:sport` auf Port 8082 mit Testkonten (AC-033 bis AC-037)
- [x] 8. Einrichtung (Enrico bzw. Lead nach `betrieb.md`, Befehle dort als neuer Abschnitt): zwei
      SWAs, Rollen, CNAME beim Domain-Anbieter, Domains als Standard, GitHub-Variablen, Google-Quellen
      prüfen (AC-027, AC-028)
- [x] 9. Pipeline: `preview.yml`, `release.yml`, `redeploy-web.yml` bauen und liefern beide;
      `verify.mjs` je Adresse; e2e-Rauchtest Sport (AC-029 bis AC-032)
- [x] 10. Dokumente: `betrieb.md` (Stand der Einrichtung, Variablen), ADR-0025 auf `angenommen`,
      DESIGN.md Abschnitt „Sport“, Glossar prüfen
- [x] 11. `/security-check` über den Diff; Funde beheben oder unter „Risiken“
- [x] 12. Selbsttest Desktop (Playwright) und iPhone-Simulator, hell und dunkel; Gerätetest iPhone und
      Android in der Vorschau (AC-024 bis AC-026)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` (beide Varianten) grün

## Nachweis

- Vorab-PR #401 (Hülle als `ExperienceTabs`): Screenshots von Zuhause vorher und nachher (Handy und
  Desktop, Übersicht, Liste, Einstellungen) bis auf die Abgleich-Uhrzeit gleich. Umbenennung
  Offline-Warteschlange #400 (für 0111). Pipeline, `config.toml`, `ALLOWED_ORIGINS`: #403
  (`workflows.test.mjs`, `supabase-config.test.mjs`, `http.test.ts` AC-036; Security-Check ohne
  Befund).
- Rot zuerst, dann grün: `url-params.test.ts` (AC-005, AC-006: `undefined` statt `/sport`),
  `app-variant.test.ts` (Modul fehlte), `picker.test.ts`/`contrast.test.ts` Volt (AC-007, AC-009,
  AC-010), `shell.test.tsx` Marke ohne Knopf (AC-002), `app-variant.test.mjs` (AC-019, AC-020,
  AC-023, Startbilder, Origins; `public-sport` fehlte), `startup-images.test.mjs` (24 fehlende
  Startbilder), `supabase-config.test.mjs` (Port 8791 fehlte), https-Pflicht aus dem Security-Check
  (lokale `http`-Adresse im Cloud-Build ging durch). Grün ohne Rot, weil sie bestehendes Verhalten
  festhalten: AC-033/AC-035 (`safeReturnPath`), AC-011 (`theme-boot.js` vor dem Test geschrieben).
- e2e (`E2E_SKIP_RESET=1`, Projekt `phone`, ohne Reset der geteilten Datenbank):
  `rundgang-sport-0110` 2/2 (AC-031 Volt-„Heute“ und „Zu Zuhause“ öffnet `http://127.0.0.1:8790/`;
  AC-016 Abmelden in Sport lässt Housekeeping angemeldet). Erst nach der Umsetzung geschrieben, nicht
  rot gezeigt.
- Selbsttest Playwright gegen die Dev-Server (Zuhause 8096, Sport 8097): Handy hell/dunkel (AC-001,
  AC-015, AC-017, AC-018, AC-021), Desktop hell/dunkel (AC-002: „Kuschel-Nest“ mit „Sport“, „Heute“
  aktiv, Profil unten), AC-003, AC-008, AC-012, AC-014, AC-022; ein Lauf kalt einmal zu früh (URL
  noch `/`), im zweiten grün. AC-004 gegen den statischen Sport-Build mit Service Worker: nach einem
  Besuch offline neu geladen, „Heute“ und „Noch keine Trainings“ stehen da.
- iPhone-Simulator (iPhone 17, Safari, statischer Sport-Build): Anmeldung mit Sport-Text, „Heute“
  hell und dunkel in Volt, Einstellungen dunkel (nur System/Hell/Dunkel, „Zu Zuhause“ unten).
  Befund lokal: „Suche des AI Agent“ meldet „Dienst nicht erreichbar“, weil Port 8791 nicht in den
  lokalen `ALLOWED_ORIGINS` steht (Entscheidung 14, Risiken).
- `pnpm format:check && pnpm check && pnpm build:web` grün (Tasks 20/20; `build:web` 4/4 je
  Variante; `check-web-export: home …` und `check-web-export: sport …`, je 87 Dateien im
  Precache). Erster Lauf rot an `knip` (`finish-web-export.mjs` und `public-sport/theme-boot.js`
  sind nur noch über `build-web.mjs` bzw. `index.html` erreichbar) → als Einstiegspunkte eingetragen.
- Security-Check (`security-auditor`, Diff gegen `feat/sport`): 0 kritisch/hoch/mittel, 1 niedrig
  (https-Pflicht, behoben), 2 Hinweise (unter „Risiken“).
- Offen bis zur Vorschau bzw. Veröffentlichung (nur auf `develop` möglich): AC-013, AC-024 bis AC-030,
  AC-032, AC-033, AC-038/039 gegen die echten Adressen; Gerätetest iPhone und Android.
