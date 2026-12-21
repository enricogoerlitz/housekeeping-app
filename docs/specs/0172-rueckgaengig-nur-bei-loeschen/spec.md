---
status: umgesetzt
datum: 2026-12-21
---

# 0172 — „Rückgängig“ nur bei Löschen und schnellen Änderungen

**Quelle:** Entscheidung von Enrico vom 21.12.2026 (endgültig): Der Hinweis mit „Rückgängig“ stört
auf dem Handy. Nach Speichern oder Ändern geht er davon aus, dass es stimmt, und der Hinweis liegt
im Weg, wenn er weitertippen will. **Kritischer Pfad:** nein (nur Hinweise in der App; die
Rückgängig-Fähigkeit in `packages/api` und die Prüf-Warteschlange bleiben unverändert).

## Ziel

Nach einem bewussten „Speichern“, „Anlegen“, „Hinzufügen“ oder „Eintragen“ in einem Fenster oder
auf einer Seite schließt sich das Fenster einfach, die Änderung ist zu sehen, und kein Hinweis liegt
im Weg. „Rückgängig“ bleibt dort, wo ein Fehler leicht passiert: nach Löschen und Entfernen und nach
Änderungen mit einem Tipp, einer Geste oder an vielem auf einmal.

## Nicht-Ziele

- Sport (eigene App, Hinweise dort unverändert).
- Keine neuen „Rückgängig“: wo es heute keines gibt (z. B. „Artikel zusammenführen“, „Übernommen“
  im Assistenten), kommt keines dazu.
- Hinweise nach dem Löschen nach einer Rückfrage, Fehler, Offline- und Versionshinweise bleiben, wie
  sie sind.
- Hinweise, die mehr sagen als „erledigt“ (wohin etwas ging, was sich nebenbei verschiebt, ein
  Knopf „Öffnen“, „Ansehen“ oder „Teilen“, das Ergebnis eines Hochladens im Hintergrund), bleiben.
- Keine Änderung an `toast`, `undoAction` oder den Befehlen in `packages/api`.

## Anforderungen

### Regel

**REQ-001 — Bewusstes Speichern ohne Hinweis.** Nach „Speichern“, „Anlegen“, „Hinzufügen“ oder
„Eintragen“ in einem Fenster oder auf einer Seite erscheint kein Hinweis, auch keiner mit
„Rückgängig“; das Fenster schließt sich (oder der nächste Schritt steht), die Änderung ist sichtbar.
Sagt der Hinweis mehr als „gespeichert“ (verschobene Aufgaben einer Reise, „Serie ab heute
geändert“, „Als Einzeltermin gespeichert“, eine Änderung von anderswo), bleibt nur dieser Teil.
Quelle: Entscheidung 21.12. Offline: offline lesend (Speichern braucht Netz, wie bisher).

- AC-001: Angenommen „Haushalt“ · Wenn ich eine neue Aufgabe mit Titel „R0172 Fenster …“ und
  „Bei Bedarf“ anlege · Dann schließt das Fenster Und kein Hinweis erscheint Und die Aufgabe steht
  unter „Alle“
- AC-002: Angenommen die Aufgabe „R0172 Fenster …“ · Wenn ich sie in „Was anderes erledigt?“ wähle
  und „Eintragen“ tippe · Dann schließt das Fenster Und kein Hinweis erscheint
- AC-004: Angenommen eine Reise, deren neue Tage eine Aufgabe verschieben · Wenn ich sie im Fenster
  speichere · Dann steht nur „1 Aufgabe verschiebt sich“, ohne „Reise geändert“
- AC-005: Angenommen „Wie war's?“ mit einem Restaurantbesuch · Wenn ich ihn öffne, Sterne und
  Kommentar setze und „Speichern“ tippe · Dann schließt das Fenster ohne Hinweis Und die Karte ist
  weg

**REQ-002 — „Rückgängig“ bleibt bei Löschen und schnellen Änderungen.** Nach Löschen oder Entfernen
und nach Änderungen mit einem Tipp, einer Geste oder an vielem auf einmal (Ziehen im Kalender, Woche
füllen, „+“ eines Vorschlags, Abhaken durch Wischen, „Erledigt“, „Später“, „Übersprungen“,
„Übernehmen“ einer KI-Änderung, Vorrat prüfen, ganze Tasche einpacken) bleibt der Hinweis mit
„Rückgängig“ wie bisher. Quelle: Entscheidung 21.12. Offline: wie bisher (Einkaufen und Packen
offline vollständig, sonst offline lesend).

- AC-003: Angenommen die Aufgabe „R0172 Fenster …“ · Wenn ich in ihrem Fenster „Erledigt“ tippe ·
  Dann steht „„R0172 Fenster …“ erledigt“ mit „Rückgängig“
- AC-006: Angenommen ein Dauerposten · Wenn ich ihn lösche · Dann steht „… entfernt“ mit
  „Rückgängig“ (unverändert)

## Entscheidungen

1. **Abgrenzung.** Weg fällt ein Hinweis, wenn alle drei gelten: (a) ein bewusster Knopf im Fenster
   oder auf der Seite löste ihn aus, (b) er bestätigt nur, (c) die Änderung ist dort zu sehen, wo man
   danach steht. Bleibt etwas an anderer Stelle (Sammlung vom Rezept aus, Kalender vom Kochmodus aus,
   Ort aus dem Chat), bleibt der Hinweis.
2. **Ersetzte Kriterien:** Spec 0011, AC-041 (Hinweis „„Fenster Küche“ eingetragen“ mit
   „Rückgängig“); Spec 0022, AC-011 („Reise geändert“); Spec 0024, AC-001 („Restaurant
   gespeichert“); Spec 0030, AC-012 und Entscheidung 12 („Entwurf gespeichert“, „Reise bestätigt“,
   „Reise eingetragen“/„Reise geändert“); Spec 0056, AC-001 und AC-007 („Gespeichert“); Spec 0080,
   Hinweis „Reise geändert · 1 Aufgabe verschiebt sich“ (nur noch der zweite Teil); Spec 0097,
   AC-009 („… angelegt – jetzt einplanen“); Spec 0120, AC-008 („★ 3 für …“ nach dem Fenster);
   Spec 0062, AC-017 („angelegt“). Nachgetragen mit der vollen e2e-Suite: Spec 0071, REQ-007,
   Spec 0074, AC-001, Spec 0097, AC-001 und AC-009, Spec 0119, AC-007 (je der Hinweis „„…“
   wöchentlich/monatlich … eingeplant“ nach dem Einplanen einer Serie); Spec 0075, AC-004 (der
   Hinweis „Gespeichert“, durch den der Finger den Chat scrollt).
3. **Hinweise mit „Rückgängig“ (Haushalts-App) — Entscheidung je Stelle:**

   | Stelle (`apps/app/src/features/…`)                       | Auslöser                                | Entscheidung       |
   | -------------------------------------------------------- | --------------------------------------- | ------------------ |
   | `chores/done-sheet.tsx`                                  | „Eintragen“ in „Was anderes erledigt?“  | **weg** (REQ-001)  |
   | `chores/done-entry-sheet.tsx`                            | Erledigung entfernen / zurücknehmen     | bleibt (Löschen)   |
   | `chores/chore-sheet.tsx` `withUndo`                      | „Erledigt“, „Später“, „Übersprungen“    | bleibt (ein Tipp)  |
   | `shopping/item-sheet.tsx` `checkOnList`                  | Wischen / „Als erledigt markieren“      | bleibt (Geste)     |
   | `shopping/item-sheet.tsx` Menge auf 0                    | Posten fällt weg                        | bleibt (Entfernen) |
   | `shopping/shopping-mode-screen.tsx`                      | „Ein andermal“, ⊘ „Woanders kaufen“     | bleibt (ein Tipp)  |
   | `shopping/list-screen.tsx`                               | „Liste leeren“                          | bleibt (Löschen)   |
   | `shopping/pantry-check-sheet.tsx`                        | viele Artikel auf einmal auf die Liste  | bleibt (vieles)    |
   | `calendar/move-entry.ts`                                 | Ziehen, „Anderes Datum …“, Vorgemerktes | bleibt (Geste)     |
   | `calendar/week-menu.tsx`                                 | „Woche füllen“                          | bleibt (vieles)    |
   | `today/today-recap.tsx` `notDone`                        | „Nicht gemacht“                         | bleibt (ein Tipp)  |
   | `recipes/sections/use-page-editor.ts` `apply`            | „Übernehmen“ / „Mit KI ändern“          | bleibt (KI)        |
   | `recipes/sections/ingredients-section.tsx` `markEmpty`   | „Leer“ setzt auf die Liste              | bleibt (ein Tipp)  |
   | `recipes/sections/ingredients-section.tsx` `removeGroup` | Gruppe löschen                          | bleibt (Löschen)   |
   | `selection/selection-sheet.tsx`                          | „Auswahl leeren“                        | bleibt (Löschen)   |
   | `activities/remember.ts`                                 | „Merken“ in einem Tipp                  | bleibt (ein Tipp)  |
   | `recurring/recurring-form.tsx` `remove`                  | Dauerposten löschen                     | bleibt (Löschen)   |
   | `meal-plan/add-entry-sheet.tsx` `planSuggestion`         | „+“ eines Vorschlags                    | bleibt (ein Tipp)  |
   | `meal-plan/add-entry-sheet.tsx` `planPick`               | Einplanen ohne zweiten Schritt          | bleibt (ein Tipp)  |
   | `packing/bag-trips.tsx`                                  | Taschenänderung in eine Packliste       | bleibt (vieles)    |
   | `packing/trip-section.tsx`                               | „Alles eingepackt“                      | bleibt (vieles)    |
   | `ai-agent/*-card.tsx` (Knopf in der Karte, kein Hinweis) | „Übernehmen“ im KI-Agent                | bleibt (KI)        |

4. **Hinweise ohne „Rückgängig“ nach bewusstem Speichern — weg:** `chores/chore-sheet.tsx`
   („Gespeichert“), `chores/new-chore-sheet.tsx` („„…“ angelegt“), `stores/stores-screen.tsx`
   (Markt angelegt), `stores/store-dialogs.tsx` („ist wieder sichtbar“, Bereich angelegt),
   `restaurants/add-restaurant-sheet.tsx` („Restaurant angelegt/gespeichert“),
   `activities/activity-form.tsx`, `activities/activity-kind-field.tsx`,
   `activities/activity-kinds-sheet.tsx`, `recurring/recurring-form.tsx` (angelegt),
   `activities/series-occurrence-sheet.tsx` (nur „Serie geändert“),
   `recipes/sections/use-page-editor.ts` („Gespeichert“, beide Stellen),
   `meal-plan/entry-sheet.tsx` (Serie eingeplant), `meal-plan/add-entry-sheet.tsx` (Einplanen
   im zweiten Schritt, Serie eingeplant), `meal-plan/add-entry-create.tsx` („… angelegt – jetzt
   einplanen“), `trips/trip-sheet.tsx` und `trips/trip-window.tsx` (nur der Teil „eingetragen /
   geändert / bestätigt / Entwurf gespeichert“), `ai-agent/saved-prompts-sheet.tsx`,
   `packing/trip-add-bag-sheet.tsx` („hinzugefügt“), `feedback/feedback-screen.tsx` („Danke!
   Gespeichert.“), `today/today-recap.tsx` (Bewertung im Fenster).
5. **Bleiben, obwohl ohne „Rückgängig“:** „… angelegt · Öffnen“ über „Neu“ der Übersicht
   (`today/today-new.tsx`) und „Eingeplant: … · Ansehen“ (`meal-plan/plan-sheet.tsx`), weil die
   Änderung nicht zu sehen ist und der Hinweis den Weg dorthin anbietet; „Zu „…“ hinzugefügt“
   (Sammlung), „Heute gekocht eingetragen“ (Kochmodus), „„…“ ist vorgemerkt“, „Einkaufsliste
   angepasst: …“, „Termin auf … verschoben“, „Du bist jetzt in …“, „… ist eingeladen …“, Hinweise
   des KI-Agents im Chat, „Foto gespeichert“ nach dem Hochladen im Hintergrund, Sterne mit einem
   Tipp in „Wie war's?“ und am Termin einer Serie (das Fenster schließt, der Hinweis sagt warum),
   „ist jetzt der Standardmarkt“, „Aufgabe angelegt“ der Vorlagen im leeren Zustand (ein Tipp),
   „„…“ angelegt“ beim Duplizieren einer Tasche (ein Tipp, öffnet die Kopie).
6. `onExpire`-Folgen hängen an keinem entfernten Hinweis (das Foto eines gelöschten Rezepts bleibt
   an seinem Lösch-Hinweis); `undoAction` und die Befehle mit Rückgängig bleiben, alle haben weiter
   Aufrufer.

## Daten

Keine. Kein Schema, kein Sync, keine Befehle ändern sich; nur Hinweise in `apps/app` fallen weg.

## Umsetzung

- [x] 1. e2e `rundgang-hinweise-0172.spec.ts` zuerst, rot gegen den Stand vorher (AC-001–AC-003)
- [x] 2. Hinweise nach bewusstem Speichern entfernt (Entscheidungen 3, 4; AC-001, AC-002, AC-004,
      AC-005)
- [x] 3. Betroffene e2e-Prüfungen angepasst (Entscheidung 2; AC-004, AC-005, AC-006 über
      `rundgang-dauerposten`)
- [x] 4. DESIGN.md: Regel beim Hinweis, Komponenten-Tabelle, Do und Don't
- [x] Nachweis: `pnpm format:check && pnpm check` grün

## Nachweis

- Rot vorher (eigener Dev-Server 8105, nur diese Datei, ohne Datenbank-Reset):
  `AC-001 … Expected: 0 Received: 1` (Hinweis „„R0172 Fenster …“ angelegt“ stand).
- Grün danach: `rundgang-hinweise-0172.spec.ts` 3 passed.
- Die übrigen angepassten e2e-Dateien setzen die lokale Datenbank zurück (`freshSeed`,
  `global-setup`); sie sind nur typgeprüft und gelintet und laufen mit der vollen Suite vor dem
  Release.
- iPhone-Simulator (Safari, Dev-Server 8105): Aufgabe anlegen → kein Hinweis; Dauerposten löschen →
  Hinweis mit „Rückgängig“ (`tmp/0172/`).
