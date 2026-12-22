---
status: umgesetzt
datum: 2026-12-22
---

# 0198 — Code-Hygiene nach Review 11

**Quelle:** Review 11, `tmp/ux-review-11/code.md` (C11-02, C11-04 bis C11-07) und
`tmp/ux-review-11/sicherheit.md` (S-02); dazu die Einzahl-Regel aus Spec 0196 im Rezept-PDF.
**Kritischer Pfad:** ja: Infrastruktur (das Bündeln der Edge Functions beim Deploy liest jetzt ein
Lockfile). Sonst ein Refactor ohne Verhaltensänderung; einzige sichtbare Änderung ist das PDF.

## Ziel

Im Rezept-PDF steht „1 Zwiebel“ wie auf der Rezeptseite, nicht „1 Zwiebeln“. Alles andere merkt
niemand in der App: Fragen, die der Code an vielen Stellen stellt („installierte App?“, „Leerraum
zusammenfassen“, „Tipp oder Ziehen?“), haben je eine Antwort. Unit-Tests werden nicht mehr rot, nur
weil mehrere Agenten gleichzeitig testen. Die npm-Pakete der Edge Functions sind samt ihren
Abhängigkeiten mit Prüfsummen festgelegt.

## Nicht-Ziele

- C11-03 (`scrollIntoView` in `controls.tsx`, Vorschlagsliste, Agent-Eingabe) und C11-08 (große
  Dateien teilen): Spec 0194 ändert `controls.tsx` und `overlay.tsx` gerade.
- Die Wartezeiten in `controls.test.tsx` (4) und `overlay.test.tsx` (3, je 0 ms) bleiben aus
  demselben Grund. Sie gehören zum nächsten Hygiene-Paket nach 0194.
- Die Kopien in Dateien, die `pnpm gen:edge` in die Edge Functions kopiert (`agent-*.ts`,
  `ai-agent.ts`, …), und Ketten mit weiteren Ersetzungen (`dictation.ts`, `saved-prompts.ts`
  Titel, Sport) bleiben unverändert.
- Dependabot kann keine Deno-Importe aktualisieren. Wir nehmen deshalb keinen weiteren Bot auf.

## Anforderungen

### Rezept-PDF

**REQ-001 — Einzahl im PDF.** `recipePdfContent` nennt den Artikel nach der skalierten Menge
mit `ingredientArticleName` aus Spec 0196, REQ-004. Quelle: Auftrag Review 11. Offline:
offline vollständig (das PDF entsteht auf dem Gerät).

- AC-001: Angenommen „1“ Zwiebeln und „1 Dose“ Gehackte Tomaten für 2 Portionen · Wenn das PDF
  entsteht · Dann „1 Zwiebel“ und „1 Dose Gehackte Tomaten“. Bei 1 Portion steht „½ Zwiebel“, bei
  4 Portionen „2 Zwiebeln“.

### Ein Helfer je Frage

**REQ-002 — Leerraum zusammenfassen.** `collapseSpaces` in `core/text.ts` ist die einzige
Definition. `core`, `api` und die App nutzen sie. Quelle: C11-07. Offline: unverändert.

- AC-002: Angenommen Texte mit Tab, Zeilenumbruch, geschütztem und typografischem Leerzeichen,
  `　` und `﻿` · Wenn `collapseSpaces` sie bereinigt · Dann ist das Ergebnis gleich dem
  beider ersetzten Kopien (`replace(/\s+/g, ' ').trim()` und `trim().replace(/\s+/g, ' ')`).
- AC-003: Angenommen der Quelltext von `apps/app/src` und `packages/api/src` · Wenn der Test ihn
  durchsucht · Dann enthält er kein eigenes `replace(/\s+/g, ' ')`.

**REQ-003 — Installierte App und Tipp-Grenze.** Die App fragt nur `installedWebApp()` aus
`apps/app/src/lib/installed-web-app.ts`. Dieser Helfer prüft `navigator.standalone` oder
`display-mode: standalone`. `packages/ui` stellt mit `installedApp` bewusst nur die iOS-Frage und
sagt das im Kommentar. `chat-keyboard.ts` nutzt `TAP_SLOP` und `isTextField` aus `dom-input.ts`.
Quelle: C11-02, C11-06. Offline: unverändert.

- AC-004: Angenommen der Quelltext von `apps/app/src` · Wenn der Test ihn durchsucht · Dann fragt
  nur `lib/installed-web-app.ts` nach `standalone`. Außerdem erkennt `isAppleTouchDevice` iPhone
  und iPad (als Mac mit Touch), aber keinen Mac mit Maus und kein Android.

### Tests unter Last

**REQ-004 — Kein falsches Rot unter Last.** Die Download-Plätze von `photos-remote` gehören der
Gerätesitzung. Ein Download, der nie zurückkommt, blockiert die nächste Sitzung nicht. `api` und
`ui` geben jedem Test 20 s und jedem Hook 30 s. Tests in `ui` warten nicht mehr auf echte Zeit,
sondern nutzen eine falsche Uhr. Quelle: C11-04, C11-05. Offline: unverändert.

- AC-005: Angenommen sechs Downloads hängen in einer beendeten Sitzung · Wenn die nächste Sitzung
  ein Foto zeigt · Dann lädt es sofort.
- AC-006: Angenommen die vitest-Configs von `api` und `ui` · Wenn der Test sie liest · Dann setzen
  alle Projekte `testTimeout: 20_000` und `hookTimeout: 30_000`.

### Edge Functions

**REQ-005 — Lockfile.** `supabase/functions/deno.lock` (Version 4) legt `zod`,
`@supabase/supabase-js` und alle ihre Abhängigkeiten mit sha512-Prüfsummen fest. Quelle: S-02.
Offline: entfällt (Server).

- AC-007: Angenommen `deno.json` und `deno.lock` · Wenn der CI-Test sie vergleicht · Dann nennt
  das Lock genau die Importe von `deno.json` in derselben Version, und jedes Paket hat eine
  Prüfsumme. Steht ein Paket auch in `pnpm-lock.yaml`, ist die Prüfsumme dort dieselbe.

## Entscheidungen

1. **Lockfile ja, `frozen` nein.** Der Bundler des Deploys (`edge-runtime bundle`, Supabase CLI
   3.2.0, Image v1.79.1, Deno 2.1.4) liest `deno.lock` neben `deno.json`. Das zeigen drei Proben:
   alle 13 Funktionen bündeln mit dem Lock. Eine gefälschte Prüfsumme von `tslib` bricht ab
   („Integrity check failed“). `"lock": { "frozen": true }` beachtet der Bundler dagegen nicht:
   Mit `zod@4.6.6` in `deno.json` bündelte er trotzdem. Deshalb sichert AC-007 in CI, dass Lock und
   `deno.json` übereinstimmen.
2. **Lock-Version 4, erzeugt mit `denoland/deno:2.1.4`.** Ein neueres Deno schreibt Version 5. Die
   Runtime des Deploys kann Version 5 nicht lesen, und der Deploy bräche ab. Der Befehl zum Erneuern
   steht in `supabase/functions/README.md`. Neu erzeugen muss man bei jeder neuen Version in
   `deno.json` und bei jedem Update der Supabase CLI. Der erste Lauf von `preview.yml` danach zeigt
   einen Fehler, bevor ein Release ihn trifft.
3. **Download-Plätze je Sitzung (Epoche).** Kleinste Änderung, die den Modulzustand nach einem
   abgebrochenen Test sauber hält. Sie folgt dem Muster von `loading`, dessen Schlüssel die
   Sitzungs-Epoche enthält. Im Betrieb bricht das Abmelden die Downloads ohnehin ab. Die neue
   Sitzung wartet jetzt nur nicht mehr auf deren Ende.
4. **`HOME_SCREEN_APP` im Layout fragt jetzt beides.** Bisher prüfte es nur `display-mode`. Ein
   iPhone vom Home-Bildschirm erfüllt beide Prüfungen, weil das Manifest `standalone` setzt. Damit
   ändert sich am Gerät nichts.
5. **iOS-Erkennung des Installationshinweises über `isAppleTouchDevice` (core).** Sie prüft den
   User-Agent („Macintosh“) statt `navigator.platform` („MacIntel“). Ein iPad meldet beides. Die
   Prüfung ist also gleichwertig, und `platform` gilt als veraltet.
6. **`chat-keyboard`: `isTextField` statt `instanceof`.** Ein `<input type="checkbox">` im Chat
   zählt nicht mehr als Feld. Im Chat gibt es kein solches Element. Schalter tragen
   `role="checkbox"` und sind über `onControl` ausgenommen. Das Verhalten bleibt also gleich.
7. **Bewusst echte Zeit:**
   - `test-teardown.test.tsx` beweist, dass ein liegen gebliebener Timer nicht läuft. Das geht nur
     mit echter Zeit. Last kann den Test nur grün machen, nie rot.
   - `wake-lock.test.ts` wartet nur einen Makrotask (0 ms) für Promise-Ketten ab, also nicht auf
     Zeit.
   - `infinite-list.test.tsx` braucht seine 200 ms am Ende nicht mehr: `test/idle.ts` räumt die
     Idle-Callbacks ab (Spec 0187, AC-022).
8. **AC-028 in `overlay-transitions.test.tsx`:** Der Test war einmal unter Last rot. Ursache:
   120 ms echte Zeit enthielten zu wenige Bilder (rAF). Jetzt laufen Bilder und Timer auf einer
   falschen Uhr. Den Scheduler von React (außerhalb von `act`) wartet `vi.waitFor` ab.
9. **`collapseSpaces` liegt in `text.ts`.** Die Datei wird zwar nach `_shared/text.gen.ts`
   kopiert, die Funktion bleibt dort aber ungenutzt und ändert keine Funktion.

## Daten

Entfällt: keine Migration, kein Sync. Es werden keine Daten gelesen oder geschrieben.

## Risiken

| Risiko                                                             | Gegenmaßnahme                                                                                    | Test                                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Deploy der Functions bricht am Lock ab (Format, fehlender Eintrag) | Version 4 mit dem Deno der Runtime erzeugt; alle 13 Funktionen lokal mit Image v1.79.1 gebündelt | AC-007; Bündel-Probe im Nachweis; `preview.yml` vor Release |
| `deno.json` ändert sich, Lock nicht → neue Pakete ungeprüft        | CI vergleicht Lock und `deno.json`                                                               | AC-007                                                      |
| Gefälschtes transitives Paket auf npm                              | sha512 im Lock; Bundler bricht ab                                                                | Probe mit falscher `tslib`-Prüfsumme (Nachweis)             |
| Zusammenfassen ändert Namen anders als vorher → Duplikat-Prüfung   | Gleichheit mit beiden alten Formen für alle Leerraum-Arten                                       | AC-002, bestehende Tests von core/api                       |
| Neue Sitzung lädt doppelt, weil alte Downloads noch laufen         | Alte Downloads prüfen `isCurrent(session)` und verwerfen ihr Ergebnis wie bisher                 | AC-005, REQ-002-Tests von Spec 0071                         |

## Umsetzung

- [x] 1. `recipePdfContent` mit `ingredientArticleName` (AC-001)
- [x] 2. `collapseSpaces` in core; Kopien in core, api und App ersetzt; Wächter-Test (AC-002, AC-003)
- [x] 3. `installedWebApp`, `isAppleTouchDevice`; `chat-keyboard` mit `TAP_SLOP`/`isTextField`;
      Kommentare in `dom-input.ts` und `keyboard.web.ts` (AC-004)
- [x] 4. Download-Plätze je Sitzung; Grenzen 20 s/30 s; falsche Uhren in `avoided-bands`, `crossfade`,
      `overlay-transitions`, `swipe-area`, `infinite-list` (AC-005, AC-006)
- [x] 5. `deno.lock`, Anleitung im README, CI-Test (AC-007)
- [x] Nachweis: `pnpm format:check && pnpm check` zweimal grün; `pnpm exec knip` ohne Befund

## Nachweis

- Rote Läufe vor der Umsetzung: `tmp/ux-review-11/fix-0198/red/` (core, api, App-Wächter, CI-Tests).
- Bündel-Probe (Image `public.ecr.aws/supabase/edge-runtime:v1.79.1`, `DENO_NO_PACKAGE_JSON=1` wie
  die CLI):
  - Alle 13 Funktionen bündeln mit dem Lock.
  - Eine falsche `tslib`-Prüfsumme bricht ab mit „Integrity check failed“.
  - Der dokumentierte Befehl erzeugt ein byte-gleiches Lock.
- Security-Check (Agent `security-auditor`) über den Diff: 0 Befunde. Hinweis: „CI prüft nur das
  Format der Prüfsummen“. Behoben: Die Prüfsummen werden jetzt mit `pnpm-lock.yaml` verglichen.
  Alle 10 stimmen überein, eine verfälschte `tslib`-Prüfsumme macht den Test rot.
- `pnpm check` zweimal grün, der zweite Lauf ohne Turbo-Cache (`TURBO_FORCE=true`). Logs liegen
  in `tmp/ux-review-11/fix-0198/check-{1,2}.log`.
