---
status: umgesetzt
datum: 2026-12-10
---

# 0109 — Kommentare ehemaliger Mitglieder löschbar

**Quelle:** offener Punkt aus dem Security-Check zu Spec 0098 („Kommentare ausgeschiedener Mitglieder
bleiben und sind nicht mehr löschbar“); Entscheidung Enrico vom 10.12.2026: Sie bleiben sichtbar, und
jedes aktuelle Mitglied des Haushalts darf sie löschen. **Kritischer Pfad:** ja: Migration, RLS,
Löschen.

## Ziel

Verlässt jemand den Haushalt, bleiben seine Kommentare an Rezepten, Restaurants und Aktivitäten
stehen, als „Ehemaliges Mitglied“. Bisher konnte sie niemand mehr entfernen. Jetzt kann jedes Mitglied
einen solchen Kommentar löschen; eigene Kommentare bleiben wie bisher allein Sache ihres Autors.

## Nicht-Ziele

- Kommentare ehemaliger Mitglieder bearbeiten (nur Löschen).
- Besuchskommentare (`visit_ratings.comment`): Sie gehen beim Austritt mit den Sternen (Spec 0098,
  `visit_ratings_member_fkey` `on delete cascade`), es gibt dort nichts zu löschen.
- Kommentare aktiver Mitglieder durch andere löschen (Moderation).

## Anforderungen

**REQ-001 — Kommentar eines ehemaligen Mitglieds löschen.** Ein Kommentar am Item ohne Autor
(`author_id` leer, weil die Person den Haushalt verlassen hat) steht weiter mit „Ehemaliges Mitglied“;
jedes aktuelle Mitglied hat an ihm „⋯“ mit nur „Löschen“ (mit Nachfrage). Offline: offline lesend
(Löschen braucht Netz, wie jeder Kommentar).

- AC-001: Angenommen Nadja hat an „Lasagne“ „Lecker wie immer“ geschrieben und den Haushalt verlassen ·
  Wenn ich bei ihrem Kommentar „⋯“, „Löschen“ wähle und bestätige · Dann ist er weg, auch auf dem Server
- AC-002: Angenommen Nadja ist noch Mitglied · Dann kann ich ihren Kommentar weiter nicht löschen Und
  der Server lehnt das Löschen durch mich ab (Spec 0098, AC-011 gilt weiter)
- AC-003: Angenommen ein Kommentar eines ehemaligen Mitglieds · Dann gibt es kein „Bearbeiten“ Und der
  Server lehnt eine Änderung ab
- AC-004: Angenommen ein Mitglied eines anderen Haushalts oder jemand Abgemeldetes · Wenn es den
  Kommentar löschen will · Dann bleibt er

## Entscheidungen

1. Nur die Lösch-Policy `item_comments_delete` ändert sich: `author_id = auth.uid() or author_id is
null`, weiter nur im eigenen Haushalt. Die Update-Policy bleibt beim Autor. Grund: kleinste Änderung,
   die das Ziel erreicht; eine eigene RPC wäre ein zweiter Schreibweg.
2. Wortlaut „Ehemaliges Mitglied“ bleibt (schon in Spec 0098 so angezeigt).
3. Ein Kommentar ohne Autor entsteht nur durch Austritt: Der Trigger `private.set_author_id` setzt beim
   Einfügen durch ein Mitglied immer `auth.uid()`. Ein Mitglied kann also keinen „herrenlosen“
   Kommentar anlegen, den dann alle löschen dürften.

4. Ein Kommentar ohne Autor zeigt kein „bearbeitet“: Der Austritt leert `author_id` und setzt damit
   `updated_at` neu; das ist keine Bearbeitung. Beim Selbsttest gefunden (vorher stand an jedem
   solchen Kommentar „bearbeitet“). Ein vor dem Austritt wirklich bearbeiteter Kommentar verliert den
   Hinweis; bewusst hingenommen.

## Daten

Nur die Policy; keine neue Spalte, Cache-Form unverändert (kein neuer `CACHE_VERSION`). Gelöscht wird
die Zeile wie bisher mit Grabstein in `deleted_records`.

## Risiken

| Risiko                                            | Gegenmaßnahme                                                      | Test                                |
| ------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------- |
| Mitglied löscht Kommentar eines aktiven Mitglieds | Policy erlaubt nur eigenen oder autorlosen Kommentar               | pgTAP `item_comments` (AC-002), API |
| Fremder Haushalt löscht autorlosen Kommentar      | Policy prüft weiter `my_household_ids()`                           | pgTAP (AC-004)                      |
| Abgemeldet löscht                                 | kein Grant für `anon`                                              | pgTAP (AC-004)                      |
| Autorlosen Kommentar bearbeiten                   | Update-Policy unverändert nur Autor                                | pgTAP, Core (AC-003)                |
| Mitglied legt bewusst autorlosen Kommentar an     | `set_author_id` überschreibt `author_id` mit `auth.uid()`          | pgTAP (Spec 0098, Autor gefälscht)  |
| Löschen schlägt fehl (offline, Server lehnt ab)   | Diff-Schreibweg mit Rückgängig der lokalen Überlagerung (ADR-0011) | API-Test „not yours“, bestehend     |

## Umsetzung

- [x] 1. pgTAP `item_comments.test.sql` rot (AC-001–004), Migration `item_comments_delete_orphaned`
- [x] 2. Core `canDeleteComment`, API `deleteItemComment`, Fake-Server (AC-001–003)
- [x] 3. UI: „⋯“ mit „Löschen“ an Kommentaren ehemaliger Mitglieder (AC-001, AC-003)
- [x] 4. e2e `rundgang-kommentare-ehemalige-0109`
- [x] Nachweis: `pnpm format:check && pnpm check`, `pnpm exec supabase test db`

## Nachweis

- Rot zuerst: Core `comments.test.ts` (`canDeleteComment is not a function`, 3 rot; „bearbeitet“
  nach Austritt 1 rot), API `commands-comments.backend.test.ts` („Nur wer ihn geschrieben hat …“,
  1 rot), pgTAP `item_comments.test.sql` (Tests 50 und 53 rot: Nadja löscht Leas Kommentar). Danach
  grün: Core 14/14, API 20/20, pgTAP `item_comments` 53/53, ganze Suite 74 Dateien, 3223 Tests.
- e2e `rundgang-kommentare-ehemalige-0109` und `rundgang-kommentare-0098` (`E2E_SKIP_RESET=1`,
  Projekt `phone`): 2 bestanden. Der e2e-Test lief erst nach der Umsetzung (nicht rot gezeigt).
- `pnpm format && pnpm check` grün (20/20 Aufgaben).
- Selbsttest gegen den Dev-Server (eigener Testhaushalt, danach gelöscht): Desktop 1440×900 und Handy
  390×844 (Playwright), hell und dunkel: „⋯“ am Kommentar von „Ehemaliges Mitglied“ zeigt nur
  „Löschen“, am eigenen „Bearbeiten“ und „Löschen“. iPhone-Simulator (iPhone Air, Safari), hell und
  dunkel: „⋯“, Nachfrage „Kommentar löschen?“, danach ist der Kommentar weg. Befund: „bearbeitet“ an
  Kommentaren Ausgetretener → behoben (Entscheidung 4).
- Security-Check (Diff): keine Befunde. Geprüft: Policy nur im eigenen Haushalt, nur eigener oder
  autorloser Kommentar; kein Weg, einen autorlosen Kommentar anzulegen (`set_author_id`) oder den
  Autor nachträglich zu leeren (Update-Grant nur `text`); `anon` ohne Grant. Hinweis: Tritt jemand
  wieder ein, bleiben seine alten Kommentare autorlos und für alle löschbar.
