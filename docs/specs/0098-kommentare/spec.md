---
status: freigegeben
datum: 2026-12-07
---

# 0098 — Kommentare an Rezepten, Restaurants und Aktivitäten

**Quelle:** Enrico, Notizen vom 07.12.2026 („Kommentare … je Person je Bewertung, optional über einen
extra Knopf … und direkt am Rezept, Restaurant, an der Aktivität … unten zentral … in ‚Wie war’s?‘
aufs Item tippen: Sterne + Kommentar … oben klein anzeigen, dass es Kommentare gibt, Klick scrollt
hin“). Am 07.12. gewählt: Besuchskommentar nur mit Sternen (A); am Item beliebig viele je Person, mit
Datum, eigene bearbeiten und löschen (A). **Kritischer Pfad:** ja: Migration, neue synchronisierte
Tabelle, RLS (nur eigene ändern), Löschen.

## Ziel

Zu einem Besuch kann ich neben den Sternen kurz aufschreiben, wie es war. Am Rezept, Restaurant oder
an der Aktivität stehen unten alle Kommentare des Haushalts zusammen: die zu Besuchen („Besuch am Fr
5.12.“) und die direkt dort geschriebenen. Oben zeigt ein dezenter Hinweis, dass es Kommentare gibt.

## Nicht-Ziele

- Antworten auf Kommentare, Reaktionen, Erwähnungen, Fotos im Kommentar.
- Kommentare an Sammlungen-Rezepten über die Sammlung, an Freitext oder Resten.
- Benachrichtigungen über neue Kommentare.
- Markdown im Kommentar (reiner Text mit Zeilenumbrüchen).

## Anforderungen

### Kommentar zum Besuch

**REQ-001 — Optionaler Kommentar zur Bewertung.** Wo ich einen Besuch mit Sternen bewerte (Fenster des
Kalendereintrags, Serientermin, „Besuche“ am Item, „Wie war’s?“), gibt es nach meinen Sternen den
Knopf „Kommentar“; er öffnet ein Feld (höchstens 1000 Zeichen, mehrere Zeilen). Ohne meine Sterne gibt
es keinen Kommentar; nehme ich meine Sterne zurück, geht mein Kommentar mit. Jede Person hat je
Besuch höchstens einen Kommentar; leer gespeichert entfernt ihn. Offline: offline lesend (Speichern
braucht Netz, wie die Sterne).

- AC-001: Angenommen ich habe „Lasagne“ von gestern mit ★ 4 bewertet · Wenn ich „Kommentar“ wähle,
  „Etwas zu salzig“ schreibe und speichere · Dann steht unter meinen Sternen „Etwas zu salzig“ Und auf
  Nadjas Gerät auch
- AC-002: Angenommen ich habe den Besuch nicht bewertet · Dann gibt es keinen Knopf „Kommentar“
- AC-003: Angenommen mein Kommentar steht · Wenn ich meine Sterne entferne · Dann ist der Kommentar weg
- AC-004: Angenommen Nadja hat kommentiert · Dann kann ich ihren Kommentar lesen, aber nicht ändern
- AC-005: Angenommen ein Kommentar über 1000 Zeichen oder mit Steuerzeichen · Dann lehnt der Server ab
  Und die App sagt „Höchstens 1000 Zeichen“ vorher

**REQ-002 — „Wie war’s?“ öffnet Sterne und Kommentar.** Ein Tipp auf das Item in „Wie war’s?“ (Bild
oder Name) öffnet ein kleines Fenster mit den Sternen und dem Kommentarfeld; „Speichern“ bewertet und
kommentiert in einem Zug. Die Sterne direkt auf der Karte bleiben wie bisher. Offline: nur online.

- AC-006: Angenommen „Lasagne“ steht in „Wie war’s?“ · Wenn ich auf „Lasagne“ tippe, ★ 4,5 und „Super“
  eingebe und speichere · Dann verlässt „Lasagne“ den Stapel Und der Besuch trägt ★ 4,5 und „Super“
- AC-007: Angenommen das Fenster ohne Sterne · Dann ist „Speichern“ grau

### Kommentare am Item

**REQ-003 — Kommentare direkt am Item.** Unten auf der Seite eines Rezepts, Restaurants oder einer
Aktivität steht „Kommentare“ mit dem Feld „Kommentar schreiben“. Jede Person kann beliebig viele
schreiben (höchstens 2000 Zeichen); eigene kann sie bearbeiten und löschen (mit Nachfrage), fremde
nicht. Offline: offline lesend.

- AC-008: Angenommen „Lasagne“ ohne Kommentare · Wenn ich „Mit mehr Käse noch besser“ schreibe und
  sende · Dann steht er oben in „Kommentare“ mit „Enrico · heute“
- AC-009: Angenommen mein Kommentar · Wenn ich ihn bearbeite · Dann steht der neue Text mit „bearbeitet“
- AC-010: Angenommen mein Kommentar · Wenn ich „Löschen“ bestätige · Dann ist er weg
- AC-011: Angenommen Nadjas Kommentar · Dann gibt es dort weder „Bearbeiten“ noch „Löschen“ Und der
  Server lehnt eine Änderung durch mich ab
- AC-012: Angenommen ein Mitglied eines anderen Haushalts · Dann sieht und ändert es nichts

**REQ-004 — Alles zentral am Item.** „Kommentare“ am Item zeigt die direkten und die Besuchskommentare
zusammen, neueste zuerst; ein Besuchskommentar trägt „Besuch am Fr 5.12.“ und die Sterne der Person.
Wird ein Besuch gelöscht, gehen seine Kommentare mit. Offline: offline vollständig (aus dem Cache).

- AC-013: Angenommen ein direkter Kommentar von heute und ein Besuchskommentar vom 5.12. · Dann steht der
  direkte oben, darunter „Besuch am Sa 5.12. · ★ 4 · Etwas zu salzig“

**REQ-005 — Dezenter Hinweis oben.** Hat das Item Kommentare, steht oben bei Titel und Sternen ein
kleines „💬 3“ (Symbol und Zahl, gedämpft); ein Tipp scrollt sanft zu „Kommentare“. Ohne Kommentare
nichts. Offline: offline vollständig.

- AC-014: Angenommen „Lasagne“ mit drei Kommentaren · Dann steht oben „3“ mit Sprechblase Und ein Tipp
  bringt „Kommentare“ ins Bild

### Nachtrag Vorschau-Feedback 07.12.

- AC-015: Angenommen „Wie war’s?“ · Wenn ich auf eine freie Stelle der Karte tippe (nicht Sterne,
  „Passt so“, „Nicht gemacht“) · Dann geht das Fenster mit Sternen und Kommentar auf
- AC-016: Angenommen Sterne und Kommentar im Fenster · Wenn der Server ablehnt · Dann bleiben weder
  Sterne noch Kommentar (ein Aufruf, eine Transaktion: `rate_visit_with_comment`,
  `rate_occurrence_with_comment`)
- AC-017: Angenommen mehrere Kommentare am Item · Dann stehen sie mit Abstand und einer feinen Linie
  getrennt
- AC-018: Angenommen die Gesamtbewertung oben („★ 4,0 · 2 Bewertungen“) · Wenn ich darauf tippe ·
  Dann kommen „Gekocht“ bzw. „Besuche“ mit den Sternen ins Bild

## Entscheidungen

1. Besuchskommentar als Spalte `comment` an `visit_ratings` (gehört zur Bewertung, geht mit ihr);
   gesetzt über `set_visit_comment(entry, text)` – `set_visit_rating` bleibt für ältere App-Versionen
   unverändert.
2. Direkte Kommentare in einer neuen Tabelle `item_comments` mit `author_id` (vom Server gesetzt),
   genau einem Ziel (`recipe_id`, `restaurant_id` oder `activity_id`) und eigener RLS: lesen alle
   Mitglieder, ändern und löschen nur der Autor.
3. Reiner Text; Zeitangaben relativ („heute“, „gestern“, sonst Datum).

## Daten

Neu: `visit_ratings.comment` (1–1000 Zeichen), `item_comments` (synchronisiert, Tombstones), Funktion
`set_visit_comment`. Personenbezogen: Text und Autor im Haushalt; geht mit dem Item, dem Besuch, dem
Haushalt oder beim Austritt des Mitglieds (Autor wird leer, Text bleibt – wie bei Feedback).

## Risiken

| Risiko                                      | Gegenmaßnahme                                           | Test                  |
| ------------------------------------------- | ------------------------------------------------------- | --------------------- |
| Fremder Haushalt liest oder schreibt        | RLS über Mitgliedschaft, `apply_changes`                | pgTAP `item_comments` |
| Mitglied ändert fremden Kommentar           | RLS update/delete nur `author_id = auth.uid()`          | pgTAP                 |
| Kommentar Ausgetretener bleibt unlöschbar   | Spec 0109: jedes Mitglied löscht ihn (`author_id` leer) | pgTAP, Spec 0109      |
| Autor wird gefälscht                        | Trigger setzt `author_id := auth.uid()`, kein Patch     | pgTAP                 |
| Kommentar ohne Bewertung / fremde Bewertung | `set_visit_comment` nur auf eigene vorhandene Sterne    | pgTAP `visit_ratings` |
| Abgemeldet                                  | keine Grants für `anon`                                 | pgTAP                 |
| Steuer-/Richtungszeichen, zu lang           | Check-Constraints wie Notiz                             | pgTAP, Unit-Test      |

## Umsetzung

- [x] 1. Migration, RLS, Grants, `apply_changes`, `sync_pull`, `set_visit_comment`, pgTAP (AC-001–005,
      AC-011, AC-012)
- [x] 2. Typen, Mapping, Sync, Befehle mit Backend-Tests
- [x] 3. Core: Kommentarliste je Item, Zeitangaben (AC-013)
- [x] 4. UI: Kommentar zur Bewertung, „Wie war’s?“-Fenster, Abschnitt „Kommentare“, Hinweis oben
- [x] 5. e2e `rundgang-kommentare-0098`
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`

## Nachweis

- Nachtrag 07.12. (AC-015–018): Backend-Test „eine Transaktion“ erst rot, dann grün; pgTAP
  `item_comments.test.sql` (44) grün; e2e `rundgang-kommentare-0098`, `-reisen-bewerten-0099` einzeln
  grün.

Aufgaben 2–4 (07.12.2026, Branch `feat/0098-0099-ui`):

- Tests zuerst rot gezeigt: `pnpm --filter @housekeeping/core exec vitest run src/comments.test.ts
src/visit-ratings.test.ts` (Modul fehlte, AC-003 rot) und `pnpm --filter @housekeeping/api exec
vitest run src/commands-comments.backend.test.ts` („Cannot find module './commands-comments'“),
  danach grün: Core `comments.test.ts` (AC-004, AC-005, AC-009, AC-011, AC-013, relative Zeiten),
  `visit-ratings.test.ts` (AC-003); API `commands-comments.backend.test.ts` 18 Tests (AC-001–AC-011,
  Autor nicht fälschbar, offline, Ablehnung) über den Fake-Server (emuliert `set_visit_comment`,
  Autor-Trigger, RLS „nur Autor“ bei Patch und Löschen), `db/mapping.test.ts` (Hin- und Rückweg).
- `pnpm format && pnpm format:check && pnpm check`: grün (core 2773, api 1217 + 20 übersprungen,
  ui 2156, edge 561, foundry 23 Tests; Lint, Typecheck, knip). `pnpm build:web`: grün.
- UI angesehen (Playwright gegen den Dev-Server, eigener Testhaushalt, danach gelöscht): Handy
  390×844 und Desktop 1440×900, hell und dunkel; „Wie war’s?“-Fenster, „Kommentar“ nach den eigenen
  Sternen in „Gekocht“/„Besuche“, Abschnitt „Kommentare“ mit ⋯, „💬 2“ oben mit Sprung. Schreiben,
  Kommentar zum Besuch und Neuladen gegen die lokale Datenbank geprüft. iPhone-Simulator nicht
  geprüft.
- e2e `e2e/rundgang-kommentare-0098.spec.ts` (07.12., nach dem Rebase auf `develop`): `cd e2e && E2E_SKIP_RESET=1 pnpm exec playwright test rundgang-kommentare-0098.spec.ts rundgang-reisen-bewerten-0099.spec.ts --reporter=line` grün (Projekt `phone`; `desktop` führt die Datei nicht), auch mit `--repeat-each=3` (6 von 6). Behoben: der Titel im Fenster „Wie war’s?“ hatte dieselbe Test-ID wie die Überschrift des Fensters (App, jetzt `recap-sheet-name`); `rpc` in `e2e/helpers.ts` las die leere Antwort einer `void`-Funktion als JSON; der Rundgang lud die Seite neu, bevor der zweite Aufruf (Kommentar nach den Sternen) beim Server war (Test, wartet jetzt auf den Server).
- Abweichungen: „bearbeitet“ erscheint, sobald der Server `updated_at` gesetzt hat (ein Diff schreibt
  die Spalte nie), also nach dem nächsten Abgleich; der Text selbst sofort. „Kommentare“ steht auch
  auf der Seite einer Sammlung (sie ist ein Rezept, ihre Besuche haben Kommentare). Cache-Version 29.
