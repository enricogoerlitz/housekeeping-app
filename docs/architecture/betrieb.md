# Betrieb: Auslieferung, Sicherung, Notfall

> Entscheidung: [ADR-0015](../adr/0015-auslieferung-und-betrieb.md). Anforderungen und Begründungen:
> [Spec 0014](../specs/0014-betrieb-ci-cd-release/spec.md), Befehle der Ersteinrichtung:
> [Plan 0014](../specs/0014-betrieb-ci-cd-release/plan.md), Abschnitt „Runbook“ (B0 bis B7 für den
> Lead, C1 bis C11 für Enrico). Dieses Dokument beschreibt den Betrieb danach: Alltag, erneute
> Auslieferung, Notfall, Schlüsselwechsel und Ablaufdaten.

Kein Befehl hier gibt ein Secret aus. Geheime Werte gibt Enrico selbst ein:
`gh secret set NAME --env <umgebung>` fragt den Wert verdeckt ab. Platzhalter: `<prod-ref>` und
`<preview-ref>` (Projekt-Refs, nur lokal ablesen), `<Version>` im Format `JJJJ.M.N`.

```sh
R=enricogoerlitz/housekeeping-app
RG=rg-housekeeping-app-weu-prd
ST=sthousekeepingbkpger
```

## Stand der Einrichtung (21.11.2026)

| Teil                     | Stand                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zweige                   | `develop` ist der Standard-Zweig; `main` ist immer auslieferbar                                                                                                                                                                                                                                                                                                                                                                                                                          |
| GitHub-Umgebungen        | `preview` (nur Zweig `develop`), `production`, `backup`, `restore-test` (je nur Zweig `main`)                                                                                                                                                                                                                                                                                                                                                                                            |
| Static Web Apps          | `swa-housekeeping-app-prd` (Produktion) und `swa-housekeeping-app-preview` (Vorschau), beide Tarif Free in **East US 2** (West Europe am 21.11.2026 erneut abgelehnt; dort liegen nur App-Dateien), beide ohne Staging-Umgebungen (`Disabled`); für Sport (ADR-0025, Spec 0110) `swa-housekeeping-sport-prd` (`polite-island-0eab9ab0f.8.azurestaticapps.net`) und `swa-housekeeping-sport-preview` (`calm-flower-044426d0f.4.azurestaticapps.net`), ebenso eingerichtet seit 10.12.2026 |
| Web-Adressen             | Produktion `https://house.kuschel-nest.de` (Variable `PRODUCTION_WEB_ORIGIN`), Vorschau `https://test.house.kuschel-nest.de` (Variable `PREVIEW_WEB_ORIGIN`); Sport Produktion `https://sport.kuschel-nest.de` (`PRODUCTION_SPORT_WEB_ORIGIN`), Vorschau `https://test.sport.kuschel-nest.de` (`PREVIEW_SPORT_WEB_ORIGIN`), siehe [Sport](#sport-zweiter-web-build)                                                                                                                      |
| Alte Adressen            | `https://brave-bush-089e7a80f.6.azurestaticapps.net` (Produktion) und die `azurestaticapps.net`-Adresse der Vorschau: leitet um (Variablen `PRODUCTION_OLD_WEB_ORIGIN`, `PREVIEW_OLD_WEB_ORIGIN`), siehe [Eigene Domain als Standard](#eigene-domain-als-standard); Sport: Variablen `PRODUCTION_SPORT_OLD_WEB_ORIGIN`, `PREVIEW_SPORT_OLD_WEB_ORIGIN` noch nicht gesetzt                                                                                                                |
| Storage für Sicherungen  | `sthousekeepingbkpger` in **Germany West Central** (West Europe abgelehnt), Container `backups`, Unveränderlichkeit 30 Tage (**noch nicht gesperrt**, siehe [unten](#unveränderlichkeit-sperren)), Lebenszyklus aus `infra/azure/backup-lifecycle.json`                                                                                                                                                                                                                                  |
| Eigene Rollen            | „Housekeeping SWA Deploy Token Reader“ (je an einer SWA), „Housekeeping Backup Writer“ (am Container); Vorlagen in `infra/azure/`                                                                                                                                                                                                                                                                                                                                                        |
| Identitäten (Azure)      | `id-housekeeping-web-prd`, `id-housekeeping-web-preview`, `id-housekeeping-backup`, `id-housekeeping-restore` in Germany West Central, je mit föderierten Anmeldedaten für genau eine GitHub-Umgebung                                                                                                                                                                                                                                                                                    |
| Budget                   | 10 € im Monat, E-Mail bei 80 % und 100 %                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| GitHub-Variablen gesetzt | `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_CLIENT_ID` (je Umgebung), `SWA_NAME` und `SPORT_SWA_NAME` (je Umgebung), `PRODUCTION_SPORT_WEB_ORIGIN` und `PREVIEW_SPORT_WEB_ORIGIN` (bisher nur in der Umgebung, siehe [Sport](#sport-zweiter-web-build)), `SWA_RESOURCE_GROUP`, `BACKUP_STORAGE_ACCOUNT`, `PRODUCTION_WEB_ORIGIN`, `PREVIEW_WEB_ORIGIN`                                                                                                                            |
| Noch offen               | `SUPABASE_PROJECT_REF` (je Umgebung) und Runbook B5: die Supabase-CLI ist noch nicht angemeldet, beides macht Enrico. Dazu C1 bis C11 (Secrets, Google, Sicherung) und B7 (Rulesets). Spec 0027: eigene Domain als Standard in beiden Static Web Apps und die Variablen `PRODUCTION_OLD_WEB_ORIGIN`, `PREVIEW_OLD_WEB_ORIGIN` (Enrico, [unten](#eigene-domain-als-standard)). Spec 0110: die Variablen aus [Sport](#sport-zweiter-web-build)                                             |

## Zweige und Schutz

```mermaid
flowchart LR
  F["feat/… · fix/… · …"] -->|PR, Squash| D[develop]
  D -->|Vorschau-Lauf| V[Vorschau]
  D -->|Release-PR, Merge-Commit| M[main]
  H["hotfix/…"] -->|PR, Merge-Commit| M
  M -->|Veröffentlichung| P[Produktion]
  M -.->|nach Hotfix: Rückführung| D
```

Die Rulesets liegen als Dateien in `infra/github/` und gelten auch für Enrico. Umgehen darf nur die
GitHub-Actions-App das Tag-Ruleset, damit die Veröffentlichung ihren Tag anlegt (ADR-0015, Nachtrag
2026-11-23):

| Datei                  | Gilt für  | Regeln                                                                                              |
| ---------------------- | --------- | --------------------------------------------------------------------------------------------------- |
| `ruleset-develop.json` | `develop` | nur per PR (Squash oder Merge-Commit), Pflicht-Checks grün, kein Force-Push, kein Löschen           |
| `ruleset-main.json`    | `main`    | nur per PR (nur Merge-Commit), Pflicht-Checks grün, kein Force-Push, kein Löschen                   |
| `ruleset-tags.json`    | Tags `v*` | nicht verschieben, nicht löschen (anlegen darf jeder mit Schreibrecht, Spec 0031, AC-020 verworfen) |

Pflicht-Checks sind die Jobnamen aus `.github/workflows/checks.yml` ohne „Änderungen“:
`Konventionen`, `Geheimnisse`, `Migrationen`, `Prüfungen`, `Datenbank (pgTAP)`,
`Integration (API)` (Spec 0031, REQ-004), jeweils nur von GitHub Actions erfüllbar (`integration_id` 15368). „Up to date“ wird nicht
verlangt; Freigaben (Reviews) auch nicht, weil es nur einen Besitzer gibt. Ein Jobname und die
Rulesets ändern sich immer zusammen; `scripts/ci/workflows.test.mjs` prüft das. Nach jedem Merge
nach `develop` laufen dieselben Checks noch einmal auf dem Merge-Commit, je Commit in einer eigenen
Gruppe, ohne Abbruch (Spec 0031, AC-011). Ein roter Lauf dort heißt: Die Kombination zweier PRs ist
kaputt, der nächste Fix geht per PR.

Die E2E-Suiten (`pnpm e2e` in sechs Shards und `pnpm e2e:dev`) laufen nicht in Pull Requests,
sondern als blockierender Job „e2e“ in `release.yml` und von Hand mit
`gh workflow run e2e.yml --ref develop` (Spec 0031, REQ-002). Ein roter Shard verhindert Sicherung,
Auslieferung und Tag.

```sh
# Anlegen (einmal, Runbook B7)
for f in ruleset-develop ruleset-main ruleset-tags; do gh api -X POST "repos/$R/rulesets" --input "infra/github/$f.json"; done
# Nach einer Änderung der Dateien: ID ablesen, dann ersetzen
gh api "repos/$R/rulesets" --jq '.[] | [.id, .name, .enforcement] | @tsv'
gh api -X PUT "repos/$R/rulesets/<id>" --input infra/github/ruleset-develop.json
```

## Alltag

### Feature oder Fix

```sh
git switch -c feat/NNNN-slug origin/develop
# … arbeiten, committen …
git push -u origin feat/NNNN-slug
gh pr create --base develop --title "feat: …"   # Beschreibung mit „Spec: NNNN“ (Vorlage)
```

Nach grünen Checks mit **„Squash and merge“** zusammenführen. Die Oberfläche schlägt auf `develop`
die zuletzt gewählte Art vor; für Feature-PRs immer Squash wählen. `develop` sammelt die Arbeit; die Vorschau startet
nicht mehr von selbst (seit 22.11.2026). Wer den Stand von `develop` auf
https://test.house.kuschel-nest.de sehen will, startet sie von Hand:

```sh
gh workflow run preview.yml --ref develop
```

Sie baut die Vorschau neu auf (frische Beispieldaten, kein Testkonto). Eigene Checks hat sie seit
10.12.2026 nicht mehr: `develop` bekommt nur PRs mit grünen Checks, und jeder Push auf `develop`
prüft noch einmal; der Lauf beginnt direkt mit dem Web-Build. Zum Ausprobieren reicht oft
der lokale Stand (`pnpm dev`).

### Sammelzweig für größere Themen

Seit 10.12.2026: Ein Thema aus mehreren Specs, das nicht halb fertig auf `develop` landen soll (z. B.
`feat/ki-agent`, `feat/sport`), sammelt sich auf `feat/<thema>`. Die Spec-PRs gehen dorthin, die
Checks laufen auch dort, eine Vorschau gibt es erst nach dem Merge nach `develop` (als Merge-Commit).
Ablauf: Skill `sammelzweig` (`.claude/skills/sammelzweig/SKILL.md`).

**Neustart nach dem Zurücksetzen (seit 27.11.2026).** Der Zeitplaner von `pg_cron` behält die
Job-Liste, die er beim Start geladen hat, auch über `supabase db reset` hinweg. In der Vorschau lief
er seit dem 22.11. noch mit längst gelöschten Jobs (`purge_recipe_deletions`,
`run_notification_tick`, jeder Lauf rot) und mit keinem der aktuellen (z. B.
`add-due-recurring-items`). Deshalb startet der Schritt „Projekt neu starten“ das Vorschau-Projekt
nach Zurücksetzen, Beispieldaten und Einladungen über die Management-API neu
(`scripts/ci/supabase-restart.mjs`), wartet höchstens 10 Minuten auf `ACTIVE_HEALTHY` (sonst rot)
und gibt die Jobs aus `cron.job` aus (rot, wenn keiner da ist). Ob der Zeitplaner danach die
richtigen Jobs ausführt, zeigt erst der nächste Lauf eines Jobs; nachsehen im SQL-Editor der Vorschau:

```sql
select j.jobname, d.status, d.start_time
from cron.job_run_details d left join cron.job j using (jobid)
order by d.start_time desc limit 20;
```

Eine Zeile ohne `jobname` ist ein Lauf eines gelöschten Jobs. Die Produktion wird nie zurückgesetzt
und braucht den Neustart nicht.

### Freigabe (Veröffentlichung)

```sh
gh pr create --base main --head develop --title "chore: Veröffentlichung"
```

Nach grünen Checks mit **„Create a merge commit“** zusammenführen (auf `main` die einzige Art).
`release.yml` läuft dann ohne weiteren Handgriff: Version und Änderungsliste, Web bauen,
Supabase prüfen und e2e, Pakete prüfen, Sicherung, Supabase ausliefern, Web ausliefern, Prüfung von außen,
Tag `v<Version>` und GitHub-Veröffentlichung. Liegen seit dem letzten Tag nur Dokumentation und
Agent-Einstellungen vor, gibt es keine Veröffentlichung; von Hand erzwingen lässt sie sich mit
`gh workflow run release.yml --ref main -f erzwingen=true` (etwa nach einer Wiederherstellung, siehe
[Notfall](#notfall-wiederherstellen), Schritt 6).

Ist ein Lauf rot: die Fehlermeldung im Lauf lesen, beheben (Hotfix oder PR nach `develop` und neue
Freigabe). Scheitert nur ein Schritt nach „Supabase ausliefern“ (z. B. Web ausliefern), reicht
„Re-run failed jobs“: Migrationen sind abwärtsverträglich (expand → migrate → contract).
Ausnahme: die erste produktive Version, siehe [unten](#erste-produktive-version-0028).

### Hotfix

```sh
git fetch origin && git switch -c hotfix/<slug> origin/main
# … Fix, Test …
git push -u origin hotfix/<slug>
gh pr create --base main --title "fix: …"
```

Nach grünen Checks mit „Create a merge commit“ zusammenführen. Nach der Veröffentlichung legt der
Job `rueckfuehrung` den Zweig `chore/rueckfuehrung-v<Version>` an, öffnet die PR
„chore: main nach develop zurückführen“, startet ihre Checks und führt sie bei Grün per
Merge-Commit zusammen.

### Rückführung mit Konflikt

Bleibt die Rückführungs-PR offen und der Job rot (GitHub schickt eine E-Mail), hat der Hotfix
dieselben Zeilen geändert wie etwas, das nur auf `develop` liegt:

```sh
git fetch origin
git switch chore/rueckfuehrung-v<Version>
git merge origin/develop          # Konflikte lösen, Tests laufen lassen
git commit && git push
```

Dann die PR nach grünen Checks mit **„Create a merge commit“** zusammenführen, nie per Squash, sonst
fehlt `develop` die Historie von `main` und die nächste Release-PR hat Konflikte.

## Web erneut ausliefern

Liefert das Web-Paket einer früheren Veröffentlichung erneut aus, ohne Supabase zu ändern (z. B.
nach einem versehentlich überschriebenen Stand). Abgelehnt wird ein Tag unter der Mindestversion
der Produktion, und solange eine Veröffentlichung wartet oder läuft (dann danach erneut starten):
GitHub hält je Gruppe nur einen wartenden Lauf und ersetzt ihn durch einen neueren. Aus demselben
Grund ersetzt ein zweiter Push auf `main` einen noch wartenden ersten; dann nach dem Lauf
`gh workflow run release.yml --ref main` starten, damit nichts liegen bleibt (Spec 0031, P-1).

```sh
since="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
gh workflow run redeploy-web.yml --ref main -f tag=v<Version>
sleep 15
id="$(gh run list --workflow redeploy-web.yml --event workflow_dispatch --limit 20 --json databaseId,createdAt \
  --jq "[.[] | select(.createdAt >= \"$since\")] | sort_by(.createdAt) | last | .databaseId // empty")"
gh run watch "$id" --exit-status
```

Das Paket enthält die Supabase-Adresse von damals; nach einem Wechsel des Supabase-Projekts hilft
das nicht (siehe Notfall, Schritt 6). Seit Spec 0110 hat jede Veröffentlichung zwei Pakete,
`web-<Version>.zip` und `web-sport-<Version>.zip`; beide werden geladen und geprüft, bevor etwas
ausgeliefert wird. Eine Veröffentlichung von vor Sport hat kein Sport-Paket: Dann geht nur
Housekeeping hinaus, Sport bleibt, wie es ist (Warnung im Lauf), und die Prüfung von Sport entfällt.

## Sport: zweiter Web-Build

[ADR-0025](../adr/0025-auslieferung-von-sport.md), [Spec 0110](../specs/0110-sport-geruest/spec.md):
Sport ist ein zweiter Web-Build derselben App (gleicher Code, gleiche Datenbank, gleiches
Supabase-Projekt je Umgebung) mit eigener Static Web App.

| Umgebung   | Housekeeping                         | Sport                                | Static Web App Sport             |
| ---------- | ------------------------------------ | ------------------------------------ | -------------------------------- |
| Produktion | `https://house.kuschel-nest.de`      | `https://sport.kuschel-nest.de`      | `swa-housekeeping-sport-prd`     |
| Vorschau   | `https://test.house.kuschel-nest.de` | `https://test.sport.kuschel-nest.de` | `swa-housekeeping-sport-preview` |
| Lokal      | `http://localhost:8081`              | `http://localhost:8082`              | –                                |

**Pipeline.** `preview.yml` und `release.yml` bauen im Job „Web bauen“ beide Varianten aus demselben
Commit (`pnpm build:web`, dann mit `EXPO_PUBLIC_APP_VARIANT=sport`; Ausgabe `apps/app/dist` und
`apps/app/dist-sport`) und prüfen, dass beide `version.json` dieselbe Version und denselben Commit
nennen. Schlägt einer der Builds fehl, wird nichts zurückgesetzt und nichts ausgeliefert (AC-030).
Der Web-Job holt beide Deployment-Tokens (`SWA_NAME`, `SPORT_SWA_NAME`), bevor er etwas hochlädt,
und liefert dann Housekeeping und Sport je an ihre Static Web App. Die Vorschau prüft vorher, dass
sie weder das Token von `swa-housekeeping-app-prd` noch das von `swa-housekeeping-sport-prd` lesen
kann (AC-032). Die Veröffentlichung durchsucht beide Exporte nach Geheimnissen und hängt beide
Pakete an. `verify.mjs` läuft je Adresse (Version und Commit, CSP mit dem Supabase-Projekt der
Umgebung, alte Adresse, sobald ihre Variable gesetzt ist).

**Anmeldung und Functions.** `supabase/config.toml` nimmt je Remote die Sport-Adresse und ihr
`/**` in `additional_redirect_urls` auf (`env(<UMGEBUNG>_SPORT_WEB_ORIGIN)` und
`…_WILDCARD`, gesetzt vom Job, geprüft von `scripts/ci/supabase-remote.mjs`: nur
`https://<Host>`); `site_url` bleibt Housekeeping. Lokal kommen `http://localhost:8082` und
`http://localhost:8082/**` dazu (nach dem Ändern den lokalen Stack neu starten). `ALLOWED_ORIGINS`
der Edge Functions ist je Umgebung `<Housekeeping-Adresse>,<Sport-Adresse>` (`supabase secrets
set` in „Supabase Vorschau“ bzw. „Supabase ausliefern“), lokal zusätzlich `http://localhost:8082`.

**Variablen.** Der Job „Web bauen“ hat keine Umgebung und liest deshalb nur Repository-Variablen:
`PRODUCTION_SPORT_WEB_ORIGIN` und `PREVIEW_SPORT_WEB_ORIGIN` müssen zusätzlich als
Repository-Variablen gesetzt sein (wie `PRODUCTION_WEB_ORIGIN`), sonst bricht der Build mit „Variable
für EXPO_PUBLIC_SPORT_WEB_ORIGIN fehlt“ ab. Die Kopien in den Umgebungen stören nicht (gleicher
Wert). Die alten Adressen erst setzen, wenn die eigene Domain in der Sport-SWA Standard ist
([unten](#eigene-domain-als-standard)):

```sh
gh variable set PRODUCTION_SPORT_WEB_ORIGIN --body https://sport.kuschel-nest.de -R "$R"
gh variable set PREVIEW_SPORT_WEB_ORIGIN --body https://test.sport.kuschel-nest.de -R "$R"
gh variable set PRODUCTION_SPORT_OLD_WEB_ORIGIN --env production --body https://polite-island-0eab9ab0f.8.azurestaticapps.net -R "$R"
gh variable set PREVIEW_SPORT_OLD_WEB_ORIGIN --env preview --body https://calm-flower-044426d0f.4.azurestaticapps.net -R "$R"
```

In der Google Cloud Console bleibt die Rücksprung-URI der Supabase-Callback; die Sport-Adressen
kommen nur dann zu den „Autorisierten JavaScript-Quellen“, wenn dort heute die Housekeeping-Adressen
stehen (Spec 0110, Entscheidung 7).

## Eigene Domain als Standard

Spec 0027, REQ-011: Die eigene Domain ist in beiden Static Web Apps Standard, sodass die
`azurestaticapps.net`-Adresse dauerhaft (301 oder 308) auf dieselbe Seite der eigenen Domain
umleitet. `az staticwebapp hostname` kennt kein „Standard setzen“; der Schritt geht im Portal und
macht Enrico:

1. Azure-Portal → `swa-housekeeping-app-prd` → „Benutzerdefinierte Domänen“ → `house.kuschel-nest.de`
   → „Als Standard festlegen“.
2. Dasselbe in `swa-housekeeping-app-preview` mit `test.house.kuschel-nest.de`.
   Für Sport genauso: `swa-housekeeping-sport-prd` mit `sport.kuschel-nest.de` und
   `swa-housekeeping-sport-preview` mit `test.sport.kuschel-nest.de` (CNAME beim Domain-Anbieter auf
   die jeweilige `azurestaticapps.net`-Adresse, Domain in der SWA hinzufügen, dann als Standard
   festlegen). Die alten Sport-Adressen kommen danach in `PRODUCTION_SPORT_OLD_WEB_ORIGIN` bzw.
   `PREVIEW_SPORT_OLD_WEB_ORIGIN`.
3. Die alten Adressen als GitHub-Variablen setzen (keine Secrets):
   `gh variable set PRODUCTION_OLD_WEB_ORIGIN --env production --body https://brave-bush-089e7a80f.6.azurestaticapps.net -R "$R"`
   und `gh variable set PREVIEW_OLD_WEB_ORIGIN --env preview --body https://victorious-island-00341950f.3.azurestaticapps.net -R "$R"`.
   Erst nach Schritt 1 und 2 setzen: Ab dann prüft jeder Lauf die Umleitung.
4. Prüfen (gibt nur Statuszeile und Ziel aus, kein Secret):

```sh
curl -sI https://brave-bush-089e7a80f.6.azurestaticapps.net/kalender | grep -i -E '^(HTTP|location)'
curl -sI https://house.kuschel-nest.de/ | grep -i '^HTTP'
```

Erwartet: `HTTP/2 301` oder `308` mit `location: https://house.kuschel-nest.de/kalender`, die eigene
Domain antwortet mit `200`. Jeder Lauf von Veröffentlichung, Vorschau und erneuter
Web-Auslieferung prüft das (`verify.mjs --old-origin`, Prüfung „Alte Adresse“); antwortet die alte
Adresse mit `200`, ist der Lauf rot mit „Alte Adresse leitet nicht um“. Solange die Variable fehlt,
entfällt nur diese Prüfung; der übrige Lauf ist davon nicht betroffen. Supabase lässt als Rücksprung schon nur die eigenen Domains zu
(`supabase/config.toml`).

## Neue Person einladen

Spec 0027, REQ-002: Die Google-Anmeldung steht auf „Testen“ (Enricos Entscheidung zu X-08). Wer
neu dazukommt, braucht deshalb zwei Einträge:

1. In der App einladen: „Verwalten“ → „Haushalt & Mitglieder“ → „Einladen“.
2. Google Cloud Console → „Google Auth Platform“ → „Zielgruppe“ → „Testnutzer“ → Adresse hinzufügen.
   Das kann nur Enrico als Inhaber des Projekts.
3. Danach meldet sich die Person mit Google an und nimmt die Einladung an.

Fehlt der Eintrag bei Google, zeigt Google beim Anmelden seine Seite „Zugriff blockiert“ mit
„Fehler 403: access_denied“; die App erfährt davon nichts. Späteres Eintragen genügt, die Einladung
bleibt offen. Google erlaubt höchstens 100 Testnutzer.

## Erste Anmeldung in einer leeren Produktion

Einmal nach der ersten Veröffentlichung (Runbook C11) und nach einer Neuanlage ohne Daten. Das
Skript fragt die Google-Adresse verdeckt ab, legt den Haushalt „Enrico & Nadja“ mit den
Standard-Tageszeiten und eine Einladung an, falls sie fehlen, und gibt nur aus, wie viel es angelegt
hat (`1` = angelegt, `0` = war schon da):

Die Arbeitskopie bleibt nie mit der Produktion verlinkt, auch wenn das Skript scheitert oder
abgebrochen wird (`trap`):

```sh
(trap 'pnpm exec supabase unlink' EXIT; pnpm exec supabase link --project-ref "<prod-ref>" && node scripts/prod-bootstrap.mjs)
```

Danach auf der Web-Adresse mit Google anmelden, die Einladung annehmen und Nadja in der App
einladen. Ein zweiter Lauf legt nichts an.

Einen weiteren Haushalt mit Startbereichen und Artikelkatalog legt
`node scripts/prod-bootstrap.mjs --household "<Name>"` an, auch für eine Adresse, die schon in einen
anderen Haushalt eingeladen ist. Gesucht wird dann nur nach dem Namen.

## Erste produktive Version (0028)

> **Gewählt am 23.11.2026: Weg D** (Spec 0028, Entscheidung 8). Die Produktion wird nur geleert,
> nicht neu aufgebaut; die neue Basis und die Probe des Neuaufbaus unten entfallen. Ablauf:
> Sicherung (Schritt 2) → e2e auf `develop` grün und Release-PR öffnen (Schritt 3) →
> `node scripts/reset-app-data.mjs --project "<prod-ref>" --data-only` → Release-PR zusammenführen
> → Bootstrap (Schritt 6). Die Schritte unten bleiben für einen späteren Neuaufbau stehen.

Einmalig für die erste produktiv genutzte Version (Spec 0028, Schritte 6 bis 9). Die Produktion
enthält bis dahin nur Testdaten. Sie wird zurückgesetzt und läuft danach auf der neuen
Migrationsbasis, die die Migrationen von v2026.11.1 ersetzt (`supabase/migrations-base.json`,
[ADR-0012, Nachtrag 23.11.2026](../adr/0012-neuaufbau-der-migrationen-vor-der-ersten-auslieferung.md)).
Den Zeitpunkt bestätigt Enrico. Die Schritte laufen genau in dieser Reihenfolge, jeder erst, wenn der
vorige grün ist:

1. **Probe in der Vorschau** (Spec 0028, AC-012; Reihenfolge nach Spec 0031, P-2). Das Skript setzt
   die Vorschau zurück, `preview.yml` spielt die Migrationen (dann die neue Basis) ein und legt die
   Testhaushalte aus `preview-seed.sql` und die Einladungen an. Die Probe läuft so:

   ```sh
   node scripts/reset-app-data.mjs --project "<preview-ref>"
   gh workflow run preview.yml --ref develop
   ```

   Danach melden sich Enrico und Nadja auf der Vorschau an, und der Planer läuft fehlerfrei.

2. **Sicherung von Hand.** Die letzte Sicherung der alten Produktion. Sie bleibt in Azure, bis der
   Wiederherstellungstest auf der neuen Basis grün ist (Spec 0028, Entscheidung 6):

   Erst weiter, wenn **dieser** Lauf grün ist. `gh run list` direkt nach dem Start findet sonst
   leicht den vorigen Lauf, und `gh run watch` ohne `--exit-status` meldet auch Rot als Erfolg:

   ```sh
   since="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
   gh workflow run backup.yml --ref main
   sleep 15
   id="$(gh run list --workflow backup.yml --event workflow_dispatch --limit 20 --json databaseId,createdAt \
     --jq "[.[] | select(.createdAt >= \"$since\")] | sort_by(.createdAt) | last | .databaseId // empty")"
   gh run watch "$id" --exit-status
   ```

3. **Release-PR grün.** Vorher `develop` mit der vollen e2e-Suite prüfen, dann die Release-PR öffnen,
   aber **noch nicht zusammenführen**:

   ```sh
   since="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
   gh workflow run e2e.yml --ref develop
   sleep 15
   id="$(gh run list --workflow e2e.yml --event workflow_dispatch --limit 20 --json databaseId,createdAt \
     --jq "[.[] | select(.createdAt >= \"$since\")] | sort_by(.createdAt) | last | .databaseId // empty")"
   gh run watch "$id" --exit-status
   gh pr create --base main --head develop --title "chore: Veröffentlichung"
   ```

   Schritt 4 erst nach einem grünen e2e-Lauf: Ein roter e2e-Job in `release.yml` hielte die
   Produktion sonst nach dem Zurücksetzen ohne Schema fest.

4. **Produktion zurücksetzen** mit `scripts/reset-app-data.mjs` (Spec 0028, Schritt 6). Es läuft nur
   von Hand in einem Terminal, nie in CI (das Skript bricht dort ab; `conventions.mjs` verbietet es in
   Workflows, Spec 0031, AC-019). Es nimmt die Projektkennung als Pflichtangabe und richtet jeden
   Befehl ausdrücklich an dieses Projekt (`--remote=<ref>`, kein `supabase link` nötig); ist ein
   anderes Projekt verlinkt, bricht es ab. Vor dem Löschen fragt es nach dem Projektnamen (braucht
   `supabase login`). Gelöscht werden die Objekte in `public` und `private`, die pg_cron-Aufträge, die
   Migrationshistorie, die Fotos (`household-media`), die Rezeptvideos (`household-videos`, Spec
   0043, Entscheidung 8) und die PDFs (`household-documents`, Spec 0238); fehlt ein Bucket noch, ist
   dort nichts zu löschen. Konten, Vault, Auth-Einstellungen und Function-Secrets bleiben (auch
   `--data-only` leert alle drei Buckets):

   ```sh
   node scripts/reset-app-data.mjs --project "<prod-ref>"
   ```

5. **Release-PR zusammenführen** („Create a merge commit“). `release.yml` läuft mit e2e, Sicherung,
   Supabase-Wächter (leere Historie), neuer Basis und Web. Die Mindestversion 2026.11.2 sperrt Geräte
   mit v2026.11.1 für das Schreiben, bis sie neu laden.
6. **Bootstrap.** Wie in [Erste Anmeldung in einer leeren Produktion](#erste-anmeldung-in-einer-leeren-produktion):
   `node scripts/prod-bootstrap.mjs` legt den Haushalt „Enrico & Nadja“ und Enricos Einladung an.
7. **Wiederherstellungstest** nach der ersten Nachtsicherung auf der neuen Basis. Erst danach dürfen
   die alten Sicherungen ablaufen:

   ```sh
   gh workflow run restore-test.yml --ref main
   ```

8. **Aufräumen.** In einer PR nach `develop` `supabase/migrations-base.json` löschen. Mit dem neuen
   Tag ist die Ausnahme ohnehin verbraucht.

**Ausnahme vom Alltag:** Für dieses Release gilt „Re-run failed jobs, Migrationen sind
abwärtsverträglich“ (siehe [Freigabe](#freigabe-veröffentlichung)) **nicht**. Die neue Basis ist
nicht mit dem alten Schema verträglich. Scheitert ein Schritt nach „Supabase ausliefern“, erst den
Zustand der Produktion prüfen (`pnpm exec supabase migration list --linked`). Fehlt dort die neue
Basis ganz oder teilweise, das Projekt nach Schritt 4 erneut zurücksetzen und den Lauf neu starten.
Die Historie nie mit `migration repair` flicken.

## Sicherung und Wiederherstellungstest

- **Jede Nacht** (02:17 UTC) startet `schedule.yml` die Sicherung `backup.yml` auf `main`, **am
  Monatsersten** (04:47 UTC) den Wiederherstellungstest `restore-test.yml`. Vor jeder
  Veröffentlichung sichert `release.yml` zusätzlich nach `release/v<Version>/`.
- Ablage im Container `backups`: `daily/<JJJJ-MM-TT>/<Lauf>/`, `monthly/<JJJJ-MM>/<Lauf>/`,
  `release/v<Version>/<Lauf>/`, je mit `backup.tar.gz.age` und `manifest.json`. Tägliche und
  Release-Sicherungen bleiben 31 Tage, monatliche 366 Tage; jede ist 30 Tage unveränderlich.
- Inhalt des Archivs: `roles.sql`, `schema.sql`, `data.sql` (Datenbank) und `media/` (Fotos aus
  `household-media`). **Nicht enthalten** sind die Rezeptvideos aus `household-videos` (Spec
  0048, Entscheidung 1: über ihren TikTok-Link neu speicherbar, und jede Nacht alle Videos kostete
  zu viel Egress), die PDFs an Kalendereinträgen aus `household-documents` (Spec 0238, Enricos
  Entscheidung), die Function-Secrets und die Vault-Einträge (`media_sweep_secret`,
  `media_sweep_url`).
- `manifest.json` nennt Zeilen je Tabelle, die Zahl der Fotos und die Prüfsumme (Format 3).
  Ältere Sicherungen: Format 2 (Spec 0043 bis 0048) enthält zusätzlich `videos/` und zählt sie,
  Format 1 (vor Spec 0043) ist wie Format 3. `compare.mjs` liest alle drei und vergleicht nur
  Zeilen und Fotos. Die Archive mit Videos laufen mit der Aufbewahrung ab (31 bzw. 366 Tage).
- Fehlt der Foto-Bucket (vor der ersten Veröffentlichung), sichert der Lauf mit einer Warnung null
  Fotos. Dass alle Buckets nach jeder Auslieferung da sind, prüft `verify.mjs` („Foto-Bucket“,
  „Video-Bucket“, „PDF-Bucket“; Videos und PDFs braucht die App, auch wenn sie keine Sicherung liest).
- Größe: Fotos haben höchstens 2 MiB; die Zeitgrenzen von 45 Minuten für Sicherung und
  Wiederherstellungstest reichen reichlich.
- Von Hand: `gh workflow run backup.yml --ref main` bzw. `gh workflow run restore-test.yml --ref main`.
- **Image für den Export:** Die Sicherung lädt es in einem eigenen Schritt und versucht es bis zu fünfmal in 7,5 Minuten
  (die Registry lehnte am 13. und 29.12.2026 mit „toomanyrequests“ ab). Bleibt es dabei, heißt der Fehler
  „Postgres-Image nicht geladen“; dann von Hand neu starten: `gh workflow run backup.yml --ref main`.

### Egress der Sicherung

Der Free-Tarif von Supabase hat **5 GB ungecachten Egress im Monat**; darüber warnt Supabase und
schränkt das Projekt danach bis zum nächsten Abrechnungszeitraum ein. Eine Sicherung mit Fotos lädt
**alle Fotos ganz** aus Supabase (der Läufer ist jedes Mal leer), heute etwa 280 MB (Fotos 0,2 bis
0,4 MB, Vorschaubilder `<uuid>.thumb.jpg` 0,04 bis 0,06 MB, Spec 0071). Seit Spec 0072 enthalten nur
die Sicherungen **sonntags, am Monatsersten und vor jeder Veröffentlichung** die Fotos; die übrigen
Nächte sichern nur die Datenbank (leerer Fotoordner, Begleitdatei „0 Fotos“, im Log „Fotos heute nicht
gesichert“). Das sind etwa 5–6 volle Läufe im Monat, rund 1,5 GB.

Das Volumen steht im Log des Schritts „Verschlüsseln und Begleitdatei“ (`Begleitdatei: … 680 Fotos
(280,0 MB)`); den Egress insgesamt zeigt das Supabase-Dashboard (Usage → Egress), dazu kommt das Laden
der Fotos in der App. Wird das zu viel, ist eine eigene Foto-Ablage in Azure der nächste Schritt (Spec
0072, Option C).

**Sonntagslauf gescheitert?** Ob Fotos mitkommen, entscheidet der Wochentag beim Start; ein Neustart am
Montag sichert sie nicht. Dann von Hand mit Präfix starten (jedes Präfix sichert die Fotos):
`gh workflow run backup.yml --ref main -f prefix=daily/$(date -u +%F)`.

### Unveränderlichkeit sperren

Erst nach dem ersten grünen Wiederherstellungstest (Plan, Task 14). Danach lässt sich die Frist nicht
mehr verkürzen und der Container nicht vor Ablauf löschen.

```sh
ETAG=$(az storage container immutability-policy show --account-name "$ST" -g "$RG" -c backups --query etag -o tsv)
az storage container immutability-policy lock --account-name "$ST" -g "$RG" -c backups --if-match "$ETAG"
```

### Zeitpläne wieder einschalten

GitHub schaltet Zeitpläne in öffentlichen Repos nach 60 Tagen ohne Aktivität ab und schickt vorher
eine E-Mail. Der Wiederherstellungstest wird rot, wenn die neueste Sicherung älter als 36 Stunden
ist („Sicherung zu alt“).

```sh
gh workflow enable schedule.yml
gh workflow run backup.yml --ref main
```

## Notfall: Wiederherstellen

Nie automatisch, immer Enricos Entscheidung. Erst lokal einspielen und prüfen, dann in ein **neues**
Supabase-Projekt; das alte bleibt bis zur Prüfung unangetastet. Arbeitsordner ist `tmp/restore/`
(git-ignoriert); er wird am Ende gelöscht, denn er enthält alle Daten unverschlüsselt.

**1. Sicherung wählen und laden** (mit dem eigenen Azure-Login; Enrico darf lesen):

```sh
mkdir -p tmp/restore/download tmp/restore/backup
az storage blob list --account-name "$ST" -c backups --prefix daily/ --auth-mode login -o table
F="daily/<Datum>/<Lauf>"   # oder monthly/… bzw. release/v<Version>/…
for file in backup.tar.gz.age manifest.json; do
  az storage blob download --account-name "$ST" -c backups --auth-mode login -n "$F/$file" -f "tmp/restore/download/$file" -o none
done
node scripts/backup/compare.mjs checksum --manifest tmp/restore/download/manifest.json --archive tmp/restore/download/backup.tar.gz.age
```

**2. Entschlüsseln** mit dem privaten Schlüssel aus dem Passwort-Manager (als Datei nur für diesen
Schritt):

```sh
age -d -i <Schlüsseldatei> tmp/restore/download/backup.tar.gz.age | tar -xz -C tmp/restore/backup
rm <Schlüsseldatei>
```

**3. Lokal einspielen und prüfen** (wie der Wiederherstellungstest; der lokale Stack des Repos
belegt dieselben Ports, deshalb vorher `pnpm exec supabase stop`):

```sh
mkdir -p tmp/restore/db && (cd tmp/restore/db && pnpm exec supabase init > /dev/null && pnpm exec supabase db start)
LOCAL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
(cd tmp/restore/backup && psql "$LOCAL" -X --single-transaction -v ON_ERROR_STOP=1 \
  --file roles.sql --file schema.sql --command 'SET session_replication_role = replica' --file data.sql > /dev/null)
node scripts/backup/compare.mjs query --manifest tmp/restore/download/manifest.json > tmp/restore/count.sql
psql "$LOCAL" -X -At -v ON_ERROR_STOP=1 -f tmp/restore/count.sql > tmp/restore/counts.txt
node scripts/backup/compare.mjs counts --manifest tmp/restore/download/manifest.json \
  --counts tmp/restore/counts.txt --media tmp/restore/backup/media
```

(Eine Sicherung im Format 2, also von Spec 0043 bis 0048, enthält zusätzlich `videos/`;
`compare.mjs` übergeht die Videos.)

Stimmt alles, mit `psql "$LOCAL"` stichprobenartig nachsehen (`supabase db start` startet nur die
Datenbank, kein Studio), dann `(cd tmp/restore/db && pnpm exec supabase stop --no-backup)`.

**4. Neues Supabase-Projekt** (Dashboard, Region Frankfurt, Tarif Free). Free erlaubt zwei aktive
Projekte; sind beide belegt, zuerst das Vorschau-Projekt pausieren. Dann einspielen über den
Session-Pooler des neuen Projekts (Connect → „Session pooler“, Benutzer `postgres`):

```sh
read -rs DB_URL   # Verbindungs-URL mit Passwort einfügen, wird nicht angezeigt
(cd tmp/restore/backup && psql "$DB_URL" -X --single-transaction -v ON_ERROR_STOP=1 \
  --file roles.sql --file schema.sql --command 'SET session_replication_role = replica' --file data.sql > /dev/null)
unset DB_URL
```

Fotos und Videos: Storage → Settings → S3 Connection → neuen Schlüssel anlegen, dann mit dem
Endpunkt des neuen Projekts hochladen (die einzige Stelle, an der in Richtung Bucket synchronisiert
wird). Die Buckets selbst kommen mit `data.sql` zurück; `videos/` gibt es nur in Sicherungen im
Format 2. **Fotos** stehen seit Spec 0072 nur in den Sicherungen von Sonntag, vom Monatsersten und vor
Veröffentlichungen: hat die gewählte Sicherung „0 Fotos“ in `manifest.json`, `media/` aus der neuesten
Sicherung mit Fotos nehmen (Fotos der Tage dazwischen fehlen dann; die App zeigt dort ihren Platzhalter):

```sh
read -rs AWS_ACCESS_KEY_ID; read -rs AWS_SECRET_ACCESS_KEY; export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
S3="https://<neue-ref>.storage.supabase.co/storage/v1/s3"; REGION="<Region aus S3 Connection>"
aws s3 sync tmp/restore/backup/media s3://household-media --endpoint-url "$S3" --region "$REGION"
[ -d tmp/restore/backup/videos ] && aws s3 sync tmp/restore/backup/videos s3://household-videos --endpoint-url "$S3" --region "$REGION"
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
```

**Rezeptvideos** sind seit Spec 0048 nicht gesichert. Nach dem Einspielen nennen Rezepte noch ihr
Video, die Datei fehlt aber: Die App zeigt „Das Video ließ sich gerade nicht laden – bitte noch
einmal versuchen“. Im Rezept „Video entfernen“ wählen und das Video bei Bedarf über den TikTok-Link
neu speichern (das Entfernen klappt auch ohne Datei).

**PDFs an Kalendereinträgen** (Spec 0238) sind nicht gesichert. Nach dem Einspielen stehen ihre Namen
noch am Eintrag, beim Öffnen erscheint „Diese PDF gibt es nicht mehr.“; am Eintrag entfernen und bei
Bedarf neu anhängen.

**5. Was die Sicherung nicht enthält, neu setzen** (Runbook C3 bis C8 im Plan, jeweils für das neue
Projekt):

- **Vault-Einträge `media_sweep_secret` und `media_sweep_url`** neu setzen (siehe `supabase/functions/README.md`), sonst räumt die nächtliche Foto-Bereinigung nicht auf; dazu die Function-Secrets (`supabase secrets set --env-file …`, Runbook C6).
- Session-Pooler-Adresse des neuen Projekts (Benutzer `postgres.<neue-ref>`, Datenbank-Passwort) →
  `SUPABASE_POOLER_URL` in `production`.
- Neues eingeschränktes Zugangstoken → `SUPABASE_ACCESS_TOKEN` in `production`; Variablen
  `SUPABASE_PROJECT_REF` (`production`), `PRODUCTION_SUPABASE_URL`,
  `PRODUCTION_SUPABASE_PUBLISHABLE_KEY`.
- Google: Weiterleitungs-URI `https://<neue-ref>.supabase.co/auth/v1/callback` eintragen.
- Sicherung: Rolle `backup_reader` neu anlegen (Runbook C8), `BACKUP_DB_URL`, S3-Schlüssel,
  `BACKUP_S3_ENDPOINT` und `BACKUP_S3_REGION` in `backup`.
- Vor dem ersten Lauf gegen das neue Projekt `pnpm exec supabase migration list --remote` prüfen:
  Die Spalte „Remote“ muss alle Migrationen bis zum letzten Tag zeigen. Fehlt die Historie, nicht
  weitermachen und mit dem Lead klären; `supabase migration repair` nur mit einem im Plan
  genannten Grund (`.claude/rules/10-security.md`).

**Gelöschte Konten:** Wer sein Konto nach der gewählten Sicherung gelöscht hat (Spec 0222), ist nach
dem Einspielen wieder da. Diese Personen vor der Freigabe erneut löschen (die Person selbst in der App,
oder ihr Konto mit Enricos Freigabe direkt im neuen Projekt). Sicherungen behalten gelöschte Konten bis
zum Ende ihrer Frist.

**6. Web neu bauen.** Das Web-Paket enthält die Supabase-Adresse; nach dem Wechsel braucht es eine
neue Veröffentlichung mit den neuen Variablen. `redeploy-web.yml` genügt dafür nicht. Ohne
Code-Änderung startet Enrico die Veröffentlichung von Hand mit der Eingabe `erzwingen`; sie läuft
wie jede andere (Sicherung, Migrationen, Konfiguration, Functions, Web, Prüfung) und bekommt die
nächste Version:

```sh
since="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
gh workflow run release.yml --ref main -f erzwingen=true
sleep 15
id="$(gh run list --workflow release.yml --event workflow_dispatch --limit 20 --json databaseId,createdAt \
  --jq "[.[] | select(.createdAt >= \"$since\")] | sort_by(.createdAt) | last | .databaseId // empty")"
gh run watch "$id" --exit-status
```

**7. Prüfen und aufräumen:** `verify.mjs` läuft mit der Veröffentlichung; zusätzlich mit beiden
Konten anmelden, Daten, Fotos und ein Rezeptvideo ansehen, „Probe senden“. Dann `rm -rf tmp/restore`. Das alte
Projekt erst löschen, wenn alles stimmt.

## KI-Agent: Foundry-Agenten je Umgebung

Der KI-Agent (Spec 0066, ADR-0018, ADR-0019) spricht Prompt-Agents in Foundry an. Jeder Agent ist eine
Datei `foundry/agents/<name>.yaml` (Instruktion als `<name>.md` daneben) und wird je Umgebung mit
Suffix angelegt: `household-agent-local`, `household-agent-preview`, `household-agent-prod` (seit Spec 0067 der eine Agent des Haushalts, ADR-0020; vorher `places-agent-…`), alle im Projekt
`n8n` der Ressource `msf-n8n-ai` (Abo `sub-enrico-goerlitz`, Tenant „PCG Labs“). Ein Upsert legt
eine neue Version nur bei geänderter Definition an und nennt nur Name und Version.

| Umgebung   | Wer legt an                                              | Version in der Function                            |
| ---------- | -------------------------------------------------------- | -------------------------------------------------- |
| lokal      | `pnpm foundry:agents:local` (dein `az login`)            | leer = neueste, oder die genannte Nummer in `.env` |
| Vorschau   | `preview.yml`, Schritt „Foundry-Agenten“ vor „Functions“ | gepinnt: die Nummer dieses Laufs (Secret)          |
| Produktion | `release.yml`, Schritt „Foundry-Agenten“ vor „Functions“ | gepinnt: die Nummer dieses Laufs (Secret)          |

**Lokal** (gibt nichts Geheimes aus):

```sh
az login                                        # einmal; das Konto mit Zugriff auf sub-enrico-goerlitz
export FOUNDRY_PROJECT_ENDPOINT=https://msf-n8n-ai.services.ai.azure.com/api/projects/n8n
export FOUNDRY_SUBSCRIPTION=sub-enrico-goerlitz # nur nötig, wenn az mehrere Konten hält
pnpm foundry:agents:local                       # → „household-agent-local Version 1 (unverändert)“
```

In der `.env`: `FOUNDRY_PROJECT_ENDPOINT` wie oben, `FOUNDRY_HOUSEHOLD_AGENT=household-agent-local`,
`FOUNDRY_HOUSEHOLD_AGENT_VERSION` leer (neueste) oder die genannte Nummer. Danach den lokalen Stack aus
einer Shell mit geladener `.env` neu starten (`supabase/functions/README.md`).

**Testfälle des Agenten (Spec 0112).** Vor und nach jeder Änderung an Anweisung, Werkzeugen oder
Reasoning-Stufe läuft der Katalog `foundry/evals/cases.ts` (K1–K15) gegen den **lokalen** Agenten, über die
Edge Function `ai-agent` wie in der App. Voraussetzungen: lokaler Stack läuft mit geseedetem Testhaushalt
(`pnpm db:reset` nur, wenn er fehlt), `household-agent-local` ist aktuell (`pnpm foundry:agents:local`), in der
`.env` stehen `FOUNDRY_PROJECT_ENDPOINT` und `FOUNDRY_API_KEY`.

```sh
pnpm foundry:evals                          # alle Fälle, je 3 Läufe, 3 gleichzeitig
pnpm foundry:evals --cases K1,K4 --runs 1   # einzelne Fälle
pnpm foundry:evals --label nachher          # Name der Ergebnisdatei
pnpm foundry:evals --cleanup                # Testdaten und Chats eines abgebrochenen Laufs löschen
```

Der Runner meldet sich als lokale Testperson an, legt die Testdaten der Fälle an (Rezepte, „DB Fahrt“),
schickt die Nachrichten, liest die Werkzeugaufrufe aus der Foundry-Conversation, löscht danach Chats und
Testdaten und schreibt eine Tabelle (bestanden je Fall, Prüfungen, Aufrufe, Sekunden bis zum ersten Text)
sowie alle Mitschriften nach `tmp/agent-evals/` (nicht im Repo). Er spricht nur `127.0.0.1`/`localhost` an,
nie eine Cloud. PDFs der Fälle sind erfundene Beispieldaten aus `foundry/evals/cases.ts`. Mit `*` markierte
Fälle sind zurückgehalten: an ihnen wird die Anweisung nicht getunt. Die Zahlen gehören in den „Nachweis“ der
Agent-Spec. `--functions <url>` zeigt auf eine zweite lokale Edge Runtime, etwa für Functions aus einem
anderen Arbeitsbaum.

**Einrichtung für die Pipeline (einmal; Stand 28.11.2026).** App `enrico-n8n-testing` im Tenant
„PCG Labs“ (`d941a86d-6c69-4fa3-8181-3c23e0cba0fc`), appId `1c054502-acf1-4df4-b308-6bda44643088`,
Rolle „Foundry User“ auf dem Projekt `n8n`, Variablen in `preview` und `production` gesetzt. Namen
außerhalb des Abos folgen dem Muster „enrico n8n testing“ (Enrico). Die Foundry-Ressource liegt in
einem anderen Tenant als die Static Web Apps; die vorhandene Pipeline-Identität (`AZURE_CLIENT_ID`)
reicht nicht hinüber. Deshalb eine eigene App-Registrierung im Foundry-Tenant, ohne Client-Secret
(OIDC). **Achtung:** `az ad …` arbeitet immer im Tenant des Standardkontos von `az` – so landete die
erste App (27.11.) im falschen Tenant. App und Föderation deshalb über Microsoft Graph mit einem Token
anlegen, das zum Abo der Foundry-Ressource gehört:

1. Token für Graph aus dem Abo der Ressource (das Standardkonto ist privat):
   `token=$(az account get-access-token --subscription 82126bbb-75fc-4908-889e-7569202a21b8 --resource-type ms-graph --query accessToken -o tsv)` –
   nie ausgeben.
2. App anlegen: `curl -s -X POST https://graph.microsoft.com/v1.0/applications -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{"displayName":"enrico-n8n-testing","signInAudience":"AzureADMyOrg"}'`
   → `appId` und `id` (Objekt-ID) merken; Service-Principal:
   `curl -s -X POST https://graph.microsoft.com/v1.0/servicePrincipals -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{"appId":"<appId>"}'`.
3. Föderierte Anmeldedaten je GitHub-Umgebung (Issuer `https://token.actions.githubusercontent.com`,
   Audience `api://AzureADTokenExchange`). GitHub stellt OIDC-Tokens mit **unveränderlichen IDs** aus;
   der Subject muss genau so lauten:
   `repo:enricogoerlitz@81803968/housekeeping-app@1465163335:environment:preview` (ebenso
   `…:environment:production`):
   `curl -s -X POST https://graph.microsoft.com/v1.0/applications/<id>/federatedIdentityCredentials -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{"name":"github-housekeeping-preview","issuer":"https://token.actions.githubusercontent.com","subject":"repo:enricogoerlitz@81803968/housekeeping-app@1465163335:environment:preview","audiences":["api://AzureADTokenExchange"]}'`
   und dasselbe mit `github-housekeeping-production` / `environment:production`.
4. Rolle **„Foundry User“** (kleinste Rolle mit Datenaktionen eines Projekts; „Foundry Agent
   Consumer“ darf nur ausführen, nicht anlegen) auf dem **Projekt**, nicht auf der Ressource:
   `az role assignment create --subscription 82126bbb-75fc-4908-889e-7569202a21b8 --assignee-object-id <spObjectId> --assignee-principal-type ServicePrincipal --role "Foundry User" --scope /subscriptions/82126bbb-75fc-4908-889e-7569202a21b8/resourceGroups/rg-n8n-ai/providers/Microsoft.CognitiveServices/accounts/msf-n8n-ai/projects/n8n`
5. GitHub-Variablen (keine Secrets) **je Umgebung** `preview` und `production`:
   `gh variable set FOUNDRY_AZURE_CLIENT_ID --env preview --body 1c054502-acf1-4df4-b308-6bda44643088` (ebenso `production`),
   `gh variable set FOUNDRY_AZURE_TENANT_ID --env preview --body d941a86d-6c69-4fa3-8181-3c23e0cba0fc`
   (ebenso `production`),
   `gh variable set FOUNDRY_PROJECT_ENDPOINT --env preview --body https://msf-n8n-ai.services.ai.azure.com/api/projects/n8n`
   (ebenso `production`).
6. Function-Secrets je Supabase-Projekt, die die Pipeline **nicht** setzt (Schlüssel, Enrico):
   `FOUNDRY_API_KEY` und `SERPER_API_KEY` (Supabase → Edge Functions → Secrets). Name, Version und
   Endpoint des Agents setzt die Pipeline selbst.

Fehlt eine Variable, bricht der Lauf im Schritt „Foundry-Konfiguration vorhanden“ ab; fehlt die
Rolle, in der Vorschau schon im Schritt „Foundry-Chats der Vorschau leeren“ (HTTP 401/403), sonst im Schritt „Foundry-Agenten“ mit „HTTP 401/403 … Rolle „Foundry User“ … prüfen“. Ein
übersprungener Agent wäre schlimmer: Die Function liefe dann mit einer alten Version.

**Modell-Bereitstellung und Schutzfilter (Spec 0069, Entscheidung 6, 01.12.2026).** Der Agent nutzt eine eigene
Bereitstellung `gpt-5.6-luna-hk` (Modell `gpt-5.6-luna`, `DataZoneStandard` EU, Kapazität 300; die
`GlobalStandard`-Quote ist durch n8n voll) mit der Filter-Richtlinie `housekeeping-relaxed` auf `msf-n8n-ai`:
Hass und Sexuelles blockieren erst ab „hoch“ (das Lockerste ohne Antrag bei Microsoft; „aus“ lehnt die API ab),
Gewalt und Selbstverletzung ab „mittel“ wie der Standard, Prompt Shields (Jailbreak, indirekte Angriffe) und
geschütztes Material bleiben an. Beides liegt außerhalb der IaC; angelegt mit `az rest` (PUT
`…/accounts/msf-n8n-ai/raiPolicies/housekeeping-relaxed` bzw. `…/deployments/gpt-5.6-luna-hk`,
`api-version=2024-10-01`). Die übrigen Functions (`FOUNDRY_LLM_DEPLOYMENT`) bleiben auf ihrer Bereitstellung.

**Einbettungen der Agent-Suche (Spec 0078, ADR-0022, 03.12.2026).** Bereitstellung `text-embedding-3-large-hk` auf
`msf-n8n-ai`: Modell `text-embedding-3-large` Version 1, `DataZoneStandard` EU, Kapazität 2000 (volle Quota), gemeinsam
für lokal, Vorschau und Produktion. Außerhalb der IaC, von Hand angelegt:

```bash
az cognitiveservices account deployment create -g <gruppe> -n msf-n8n-ai \
  --deployment-name text-embedding-3-large-hk --model-format OpenAI \
  --model-name text-embedding-3-large --model-version 1 \
  --sku-name DataZoneStandard --sku-capacity 2000
```

- Name und 1.536 Dimensionen stehen als Konstanten in `supabase/functions/_shared/embeddings.ts`; die Functions nehmen
  `FOUNDRY_OPENAI_BASE_URL` und `FOUNDRY_API_KEY` wie bisher. **Es gibt kein neues Geheimnis.**
- Die Vektoren liegen in `private.search_embeddings` (Erweiterung `vector`, Schema `extensions`). Nachgezogen wird durch
  `search-embeddings` (App-Start, Öffnen des Agent, Knopf) und in `ai-agent` vor jeder Suche. Kein Job, kein Trigger.
- Nach einem Release füllt sich die Tabelle beim ersten Öffnen von selbst. Von Hand, auch zum Prüfen (`--status`):
  `node scripts/with-env.mjs pnpm exec tsx scripts/search-embeddings.mts --household "<Name>" --target <project-ref>`.
- **Nach der ersten Vorschau und nach dem ersten Release einmal prüfen** (die Migration legt die Tabelle leer an):
  1. Angemeldet Einstellungen → KI öffnen, „Jetzt aktualisieren“ tippen. Am Ende muss links und rechts dieselbe Zahl
     stehen, in der Produktion zuletzt „808 von 808 aktuell“ (die Zahl der Rezepte, Sammlungen, Restaurants und
     Aktivitäten des Haushalts), und es darf kein „Letzter Fehler“ da sein. Jeder Haushalt zählt für sich.
  2. Den AI Agent öffnen: Unter dem Titel steht keine Zeile mehr.
  3. Im Agent „Haben wir eine Gemüselasagne?“ fragen: Im Schritt „Sucht in euren Daten“ steht „Nach Bedeutung und Wörtern
     gesucht“. „Nur nach Wörtern gesucht“ heißt: Die Einbettung der Frage ist gescheitert, dann ins Log von `ai-agent` sehen
     (`search_by_words_only`).
  4. Ein Rezept umbenennen und im Agent unter dem neuen Namen suchen; danach ist der Stand wieder vollständig.
  5. Bleibt der Stand stehen: Fehlercode in Einstellungen → KI lesen. `foundry_401` oder `foundry_404` heißt, dass Schlüssel
     oder Adresse nicht zu `msf-n8n-ai` gehören oder dort die Bereitstellung fehlt.
- Nachsehen: Einstellungen → KI, oder im Log der Function `search_embeddings_failed` mit dem Code (`foundry_429`,
  `foundry_500`, `timeout`). Nach drei Fehlversuchen mit demselben Text ruht ein Eintrag; „Jetzt aktualisieren“ beginnt neu.
- Anderes Modell: neue Bereitstellung, beide Konstanten ändern (`DEPLOYMENT`, `SEARCH_MODEL`); alle Einträge gelten dann
  als veraltet. Andere Dimensionen brauchen eine Migration. Azure schaltet das Modell am 09.02.2028 ab.
- Die Tabelle ist Ableitung: Leeren schadet nicht, Wiederherstellen aus der Sicherung ist nicht nötig.

**Eine Änderung ausrollen:** YAML oder Instruktion ändern, per PR nach `develop`; die nächste
Vorschau legt `household-agent-preview` in neuer Version an und pinnt sie, die nächste Veröffentlichung
`household-agent-prod`. Zurück geht es mit einem Revert oder, schnell, mit der alten Nummer in
`FOUNDRY_HOUSEHOLD_AGENT_VERSION` des Supabase-Projekts (bis zum nächsten Lauf).

**Aufräumen:** Löschen eines Chats oder Haushalts in der App löscht Conversation und Antworten in
Foundry. Jede Conversation trägt die Metadaten `household_id`, `app: housekeeping` und seit Spec 0067
`env` (`local`, `preview`, `prod`, aus dem Namen des Agents); eine Conversation einer anderen Umgebung
weist die Function ab. Jede gelöschte Zeile von `ai_chats` landet per Trigger im privaten
Löschprotokoll `private.ai_chat_deletions` (Conversation- und Antwort-IDs, ohne Grants); `ai-agent`
löscht beim nächsten Löschen oder `purge` des Haushalts, was dort noch steht (nur Antworten dieser
Conversation, die Conversation nur, wenn sie diesen Haushalt nennt), und streicht die Einträge.
`delete_household` wartet, bis das Protokoll des Haushalts leer ist. Wird ein Haushalt außerhalb der
App gelöscht, bleiben seine Einträge im Protokoll (ohne Fremdschlüssel) und seine Conversations
lassen sich über die Metadaten finden.

**Vorschau leeren:** `preview.yml` löscht vor „Datenbank neu aufsetzen“ alle Conversations mit
`app: housekeeping` und `env: preview` samt ihren Antworten (Schritt „Foundry-Chats der Vorschau
leeren“, `foundry-agents.cjs --purge-conversations preview`, gibt nur Zahlen aus). Die Produktion
leert nie. Lokal: `pnpm --filter @housekeeping/foundry agents --purge-conversations local` (mit
`FOUNDRY_PROJECT_ENDPOINT` und `FOUNDRY_SUBSCRIPTION` wie oben). Conversations von vor Spec 0067
tragen kein `env` und bleiben; sie lassen sich über `household_id` zuordnen.

**Serper ohne Guthaben:** Ist das Konto bei Serper.dev leer, antwortet es mit HTTP 400 „Not enough
credits“. Die Functions loggen dann `web_search_provider_failed` mit `code: serper_no_credits`
(sonst nur den Status). Folgen: Die Websuche des Rezept-Assistenten weicht auf Brave aus; im
KI-Agent kommen Ortskarten ohne Sterne, Foto und Website, und „Zeig echte Bilder“ scheitert (der Agent
sagt das in einem Satz). Abhilfe: Guthaben bei Serper.dev aufladen (Enrico); der Schlüssel
`SERPER_API_KEY` bleibt gleich, nichts ist neu auszuliefern.

## Schlüsselwechsel

Bei Verdacht auf Abfluss sofort, sonst zum Ablaufdatum. Immer: neuen Wert setzen, einen Lauf
abwarten, dann den alten widerrufen.

| Was                                                    | Wo neu setzen                                                                                                                                                                        | Alten widerrufen                                                                                 |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Supabase-Zugangstoken (ein Token für beide Umgebungen) | Account → Access Tokens, Einstellungen wie unter „Supabase-Zugangstoken: Einstellungen“, Ablauf 90 Tage → `gh secret set SUPABASE_ACCESS_TOKEN --env production` und `--env preview` | Access Tokens → altes löschen                                                                    |
| Google-Client-Secret                                   | Google Auth Platform → Client „Housekeeping Web“ → neues Secret → `GOOGLE_CLIENT_SECRET` in `production` und `preview`                                                               | nach der nächsten Veröffentlichung und Vorschau das alte deaktivieren                            |
| Deployment-Token einer SWA                             | `az staticwebapp secrets reset-api-key -n <SWA_NAME> -g "$RG"`; die Pipeline holt es zur Laufzeit                                                                                    | entfällt (das alte ist damit ungültig)                                                           |
| Passwort von `backup_reader`                           | SQL-Editor: `alter role backup_reader with password '<neu>';` → `BACKUP_DB_URL` in `backup`                                                                                          | entfällt                                                                                         |
| S3-Schlüssel Storage                                   | Storage → Settings → S3 Connection → neuer Schlüssel → `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`                                                                      | alten Schlüssel löschen                                                                          |
| Sicherungsschlüssel (`age`)                            | `age-keygen -o …` → `BACKUP_AGE_RECIPIENT` (`backup`), `BACKUP_AGE_IDENTITY` (`restore-test`)                                                                                        | **den alten privaten Schlüssel 12 Monate aufheben**: ältere Sicherungen sind damit verschlüsselt |
| Azure-Identitäten                                      | kein Schlüssel (OIDC); bei Verdacht die föderierte Anmeldung löschen und neu anlegen (Runbook B3, `ident`)                                                                           | `az identity federated-credential delete …`                                                      |

### Supabase-Zugangstoken: Einstellungen

Stand 22.11.2026. Ein Token für beide Umgebungen, Name `github-housekeeping-app-token`. Diese Seite
enthält keine Werte.

- **Ressourcenzugriff:** Organization, beide Organisationen (`housekeeping-prod`, `housekeeping-test`)
- **Ablauf:** 90 Tage
- **Berechtigungen:** Preset „Full access“

**Warum Full access:** Eine eingeschränkte Auswahl scheiterte im ersten Vorschau-Lauf zweimal an
Rechten, die die CLI erst beim Ausführen meldet (`infra_add_ons_read`, dann `project_admin_write`
bei `config push`). Eine vollständige Minimal-Liste lässt sich vorab nicht ermitteln. Das Risiko ist
bewusst akzeptiert und begrenzt: nur die zwei Organisationen, 90 Tage Laufzeit, Secret nur in den
Umgebungen `preview` und `production`.

**Abweichung vom Runbook C3:** Dort waren je Umgebung ein eigenes, eingeschränktes Token vorgesehen.
Die Vorschau läuft auf `develop` und hat damit dieselben Rechte auf die Produktion.
Am 22.11.2026 nach der ersten Veröffentlichung bestätigt: Es bleibt bei einem Token (Entscheidung
Enrico).

### Pooler-Adresse für Datenbank-Befehle

Die GitHub-Runner haben kein IPv6. Alles, was die Pipeline direkt an der Datenbank tut (`db reset`
der Vorschau, `migration list`, `db push`; die Beispieldaten gehen über die Management-API), läuft deshalb über den Session-Pooler
(Plan 0014, Entscheidung beim Bauen 10). Je Umgebung `preview` und `production` gibt es das Secret
`SUPABASE_POOLER_URL`:

1. Im Dashboard des Projekts Connect → Direct → „Session pooler“, Type „URI“, Adresse kopieren.
2. `[YOUR-PASSWORD]` durch das Datenbank-Passwort des Projekts ersetzen. Wer es nicht mehr weiß:
   dort „Reset database password“; das betrifft nur den Benutzer `postgres`, nicht `backup_reader`.
3. Im Terminal (die Adresse in der lokalen `.env` als `SUPABASE_POOLER_URL_<ENV>=…` ablegen):
   `grep '^SUPABASE_POOLER_URL_PREVIEW=' .env | cut -d= -f2- | gh secret set SUPABASE_POOLER_URL --env preview`
   bzw. mit `_PRODUCTION` und `--env production`.

Fehlt das Secret, bricht der Lauf vor dem ersten Datenbank-Befehl mit „Secret SUPABASE_POOLER_URL
fehlt“ ab.

## Ablaufdaten und regelmäßige Aufgaben

| Was                    | Wann                                         | Was tun                                                                      |
| ---------------------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
| Supabase-Zugangstokens | 90 Tage nach Anlage (im Kalender vorgemerkt) | Schlüsselwechsel, siehe oben                                                 |
| Zeitpläne in GitHub    | nach 60 Tagen ohne Aktivität im Repo         | [Zeitpläne wieder einschalten](#zeitpläne-wieder-einschalten)                |
| Vorschau-Projekt       | pausiert nach 7 Tagen ohne Vorschau-Lauf     | Dashboard → „Restore project“; der nächste Vorschau-Lauf meldet es sonst rot |
| Wiederherstellungstest | jeden Monatsersten                           | rot → Meldung lesen; „Sicherung zu alt“ heißt meist: Zeitplan aus            |
| Azure-Budget           | E-Mail bei 8 € und 10 €                      | Kosten im Portal prüfen (Cost Management)                                    |
| Dependabot-PRs         | wöchentlich                                  | Diff der Action lesen, dann Squash nach `develop`                            |
