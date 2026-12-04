---
status: freigegeben
datum: 2026-12-01
---

# 0074 — Feinschliff nach v2026.11.7

**Quelle:** Enricos Anmerkungen vom 30.11./01.12. nach dem Release v2026.11.7 (`tmp/TMP.md`, Bildschirmfoto
22.19.54). **Kritischer Pfad:** ja: Migration (neue Rhythmus-Art in `private.is_series_rule`).

## Ziel

Kleine Lücken, die beim Benutzen auffallen, schließen: ein Rhythmus „erster Freitag im Monat“, Listen in „Erleben“, die
sich wie Webseiten bedienen lassen, Favorit an Rezeptkacheln, Felder, die man größer ziehen kann, Rezepte ohne
Bearbeiten-Modus erweitern, überall derselbe Foto-Dialog, aus der Übersicht in den Kalendereintrag, und Notizen mit
Einrückungen speichern.

## Nicht-Ziele

- Nichts am AI Agent (Spec 0069).
- Kein neuer Rhythmus außer „n-ter Wochentag im Monat“ (z. B. kein „jeden 2. Dienstag alle 3 Monate“).
- Keine native App in dieser Spec (siehe Spec 0015, Nachtrag 01.12.).

## Anforderungen

### Kalender und Planen

**REQ-001 — Rhythmus „n-ter Wochentag im Monat“.** Neben „monatlich am Tag X“ gibt es „monatlich am 1./2./3./4./letzten
Wochentag“ (z. B. „jeden ersten Freitag“), überall wo es „Rhythmus“ gibt (Einplanen, Kalendereintrag, „+“, Serie
bearbeiten). Einzelne Termine lassen sich wie heute verschieben oder absagen. Offline: offline lesend (Schreiben
braucht Netz).

- AC-001: Angenommen „Einplanen“ für „Pizza“ am Fr 4.12. (erster Freitag) · Wenn Enrico „Monatlich“ → „am ersten
  Freitag“ wählt · Dann stehen Termine am 4.12., 1.1., 5.2. … im Kalender
- AC-002: Angenommen die Serie „erster Freitag“ · Wenn Enrico den Termin im Januar auf Sa 2.1. verschiebt bzw. absagt ·
  Dann steht nur dieser Termin anders bzw. fehlt; Februar bleibt am 5.2.
- AC-003: Angenommen der Startag ist der 29.12. (letzter Dienstag) · Wenn Enrico „monatlich“ wählt · Dann bietet die
  Auswahl „am 29.“ und „am letzten Dienstag“, nicht „am 5. Dienstag“

**REQ-002 — Aus der Übersicht in den Kalendereintrag.** Jeder geplante Eintrag auf der Übersicht (Rezept, Restaurant,
Aktivität) hat neben dem Absprung zum Rezept/Ort einen Weg in den Kalendereintrag (Fenster mit Gästen, Notiz,
Rhythmus …); hat er eine Notiz, öffnet ein Notiz-Symbol sie in einem Fenster (Handy und Desktop). Gestaltung ruhig, nach DESIGN.md. Offline: offline lesend.

- AC-004: Angenommen „Lasagne“ heute Abend mit Notiz „doppelte Menge“ · Wenn Enrico auf der Übersicht das Notiz-Symbol
  berührt · Dann öffnet sich ein Fenster „Notiz“ mit der ganzen Notiz und „Eintrag öffnen“ (Nachtrag 01.12.: auf Handy
  und Desktop als Fenster statt Blase); der Eintrags-Knopf öffnet das Eintragsfenster, das Bild/der Titel weiter das Rezept

Nachtrag (04.12.2026, Enrico nach der Vorschau): Die Reihe unter „Heute geplant“/„Geplant am …“ beginnt an jedem Tag
vorne, ohne zurückzuscrollen. Der Eintrags-Knopf trägt „Eintrag“ neben dem Kalendersymbol nur, wo die Karte Platz hat –
gemessen an der Breite der Karte, nicht am Gerät: ab 200 pt und solange Notiz-Symbol und „Route“ daneben frei bleiben,
für alle Karten des Tages gleich; sonst nur das Symbol (Name „Eintrag öffnen“, 44 pt zum Tippen).

- AC-015: Angenommen heute und morgen je vier Einträge, Enrico hat die Reihe am Handy bis zum Ende gescrollt · Wenn er
  zum nächsten Tag wischt · Dann steht die Reihe sofort am Anfang, ohne Animation zurück
- AC-016: Angenommen am Handy vier Einträge am Tag · Dann zeigen die Karten nur das Kalendersymbol; bei zwei Einträgen
  ebenso · Und bei einem Eintrag (ganze Breite) und am Desktop mit 1440 px steht „Eintrag“ daneben

**REQ-003 — Notizen mit Einrückungen.** Eingefügter Text mit Tabulatoren, Windows-Zeilenenden oder iOS-Zeilentrennern
(z. B. aus Apple Notizen) wird gespeichert statt mit „Ohne Steuerzeichen“ abgelehnt: Tab wird zu vier Leerzeichen,
`\r\n`/`\r`/U+2028/U+2029 zu Zeilenumbrüchen. Gilt für alle mehrzeiligen Freitexte (Notiz am Eintrag, Rezept-Notizen,
Ort-Notizen). Offline: wie das jeweilige Feld.

- AC-005: Angenommen Enrico fügt die Speisekarte aus dem Bildschirmfoto (eingerückte Unterpunkte) in „Notiz“ ein · Wenn
  er „Fertig“ tippt · Dann ist die Notiz gespeichert und die Einrückungen stehen da

### Listen in „Erleben“

**REQ-004 — Scrollen im Freiraum.** Am Desktop scrollt das Mausrad die Liste auch über dem freien Rand links und rechts
der Spalte. Offline: offline vollständig.

- AC-006: Angenommen Desktop 1600 px, Rezepte · Wenn Enrico mit der Maus rechts neben den Kacheln scrollt · Dann
  scrollt die Liste

**REQ-005 — In neuem Tab öffnen.** Kacheln und Zeilen von Rezepten, Restaurants und Aktivitäten sind im Web echte Links:
Cmd-/Strg-Klick und Mittelklick öffnen den Eintrag in einem neuen Tab, Rechtsklick bietet „In neuem Tab öffnen“; ein
normaler Klick bleibt wie heute. Offline: offline vollständig.

- AC-007: Angenommen Desktop · Wenn Enrico mit Cmd auf „Lasagne“ klickt · Dann öffnet ein neuer Tab mit
  `/rezept/<id>` und die Liste bleibt, wo sie war

**REQ-006 — Favorit an Rezepten.** Wie bei Restaurants und Aktivitäten trägt jede Rezeptkachel und -zeile oben rechts
das Herz zum Favorisieren, ohne das Rezept zu öffnen. Offline: offline lesend.

- AC-008: Angenommen Rezepte als Kacheln · Wenn Enrico das Herz an „Lasagne“ tippt · Dann ist sie Favorit (Herz
  gefüllt) und die Seite öffnet sich nicht

### Felder

**REQ-007 — Mehrzeilige Felder größer ziehen.** Jedes mehrzeilige Feld (Notizen, Beschreibung, KI-Prompt, Schritte …)
lässt sich am Desktop an der Ecke beliebig höher ziehen; am Handy wächst es mit dem Text. Ausnahme: das Eingabefeld
des AI-Agent-Chats (Spec 0069 gibt es vor). Offline: offline vollständig.

- AC-009: Angenommen das Feld „KI-Prompt“ im Foto-Dialog · Wenn Enrico die Ecke nach unten zieht · Dann wird es höher,
  ohne Obergrenze

### Rezept

**REQ-008 — Gruppe umbenennen.** Im Bearbeiten-Modus lässt sich der Name einer Zutatengruppe ändern. Offline: offline
lesend.

- AC-010: Angenommen Gruppe „Soße“ · Wenn Enrico sie im Bearbeiten-Modus in „Tomatensoße“ umbenennt und speichert ·
  Dann heißt sie überall so (Rezeptseite, Kochmodus)

**REQ-009 — Importieren ohne Bearbeiten-Modus.** Auf der Rezeptseite gibt es „Rezept importieren“ (Link oder Text) auch
ohne vorher „Bearbeiten“ zu tippen; es öffnet denselben Ablauf wie im Bearbeiten-Modus und landet im Entwurf zum
Prüfen. Offline: nur online (KI).

- AC-011: Angenommen ein leeres Rezept „Shakshuka“ · Wenn Enrico auf der Rezeptseite „Rezept importieren“ wählt und einen
  Link einfügt · Dann füllt der Entwurf Zutaten und Schritte, gespeichert wird erst mit „Speichern“

**REQ-010 — „+ Zutat“ ohne Bearbeiten-Modus.** Unter jeder Zutatengruppe (und unter der Liste ohne Gruppen) steht auch
auf der Rezeptseite „+ Zutat“; es fügt die Zutat direkt hinzu (wie im Bearbeiten-Modus, mit Rückgängig). Offline:
offline lesend.

- AC-012: Angenommen „Lasagne“ mit Gruppe „Soße“ · Wenn Enrico unter der Liste „+ Zutat“ → „Oregano“ wählt und im
  Fenster die Gruppe „Soße“ · Dann steht Oregano in „Soße“, ohne dass der Bearbeiten-Modus geöffnet war (geändert: Review
  03.12., Fund 20: ein „+ Zutat“ statt einem je Gruppe)

### Fotos

**REQ-011 — Überall derselbe Foto-Dialog.** Jede Stelle, an der man ein Foto hinzufügt (außer im AI-Agent-Chat),
öffnet den Foto-Dialog mit Hinzufügen/Drag & Drop, Bildadresse und Reiter „KI“. Bekannte Lücken: „Aktivität anlegen“,
„Restaurant anlegen“, „Rezept anlegen“ (heute nur Dateiauswahl); weitere beim Bau suchen und hier nachtragen.
Offline: Hinzufügen offline lesend, KI nur online.

- AC-013: Angenommen „Aktivität anlegen“ · Wenn Enrico „Foto hinzufügen“ tippt · Dann öffnet der Foto-Dialog mit den
  Reitern wie auf der Aktivitätsseite

**REQ-012 — Vorlage im Reiter „KI“.** Im Reiter „KI“ des Foto-Dialogs lässt sich zusätzlich ein eigenes Bild als
Vorlage hochladen (Datei, Drag & Drop, Einfügen), das mit dem Prompt an die Bild-KI geht (wie „Aktuelles Foto als
Vorlage“). Offline: nur online.

- AC-014: Angenommen der Reiter „KI“ · Wenn Enrico ein Foto seines Tellers als Vorlage hochlädt und „wie ein Food-Foto“
  schreibt · Dann erzeugt die KI ein Bild nach dieser Vorlage

## Entscheidungen

1. REQ-001 als neue Form der Regel `{ type: 'monthlyWeekday', ordinal: 1–4 | -1, weekday: 1–7 }` (Serien und, wo es
   passt, Dauerposten bleiben bei ihren Formen). Die Datenbank prüft die Regel (`private.is_series_rule`) und braucht
   eine Migration; die freigegebene App 2026.11.7 kennt die Form nicht: sie zeigt solche Serien nicht, darum
   `min_app_version` auf die neue Version (Enrico bestätigt, 01.12.). Beim Bau (01.12.): ADR-0015 erlaubt keine
   Mindestversion über der zuletzt veröffentlichten, darum hebt sie eine Rückbau-Migration im Release **danach**
   (Aufgabe 10). Bis dahin überspringt 2026.11.7 solche Serien ohne Fehler (`toActivitySeries`, `safeParse`).
   Dauerposten bekommen die Form nicht (`recurring_items_rule_valid`).
2. REQ-003 normalisiert in der App vor dem Prüfen; die Datenbank-Prüfung bleibt unverändert (keine Migration).
3. REQ-009 als Annahme: der Einstieg steht im ⋯ der Rezeptseite und im leeren Zustand „Noch keine Zutaten“ (Enrico
   bestätigt, 01.12.).
4. Nach dem nächsten Release: Test einer iOS-App über Xcode (siehe Spec 0015, Nachtrag 01.12.).

## Daten

REQ-001: `activity_series.rule` bekommt eine weitere zulässige Form (Migration: `private.is_series_rule`). REQ-008/010:
vorhandene Rezeptfelder über die vorhandenen Schreibwege. REQ-012: die Vorlage geht wie heute „Aktuelles Foto als
Vorlage“ an die Bild-Funktion, wird nicht gespeichert. Entfällt: neue Tabellen.

## Risiken

| Risiko                                                                  | Gegenmaßnahme                                                                                                           | Test                                   |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Ungültige Regel gelangt in die Datenbank                                | `is_series_rule` prüft ordinal/weekday streng                                                                           | pgTAP: ordinal 5, weekday 8 → 23514    |
| Alte App kennt die neue Regel nicht                                     | `min_app_version`, Parser ignoriert unbekannte Formen                                                                   | core: unbekannte Form ohne Absturz     |
| Fremder Haushalt legt Serie an                                          | unverändert RLS/`apply_changes`                                                                                         | pgTAP vorhanden                        |
| Aufgabe 10: Mindestversion über der veröffentlichten sperrt alle Geräte | erst nach v2026.12.1, genau 2026.12.1; CI prüft Kopf und Wert, die Pipeline bricht über der letzten Veröffentlichung ab | `app_version.test.sql`                 |
| Aufgabe 10: Geräte mit 2026.11.7 können nicht mehr schreiben            | gewollt (Entscheidung 1); Lesen und Sync laufen weiter, die PWA lädt beim nächsten Start 2026.12.x                      | `rundgang-version.spec.ts` (vorhanden) |

Security-Check (01.12., Diff von Aufgabe 9): keine Befunde. Zwei Hinweise umgesetzt: die Migration verschärft zuerst
`recurring_items_rule_valid`, dann die Regel; pgTAP prüft zusätzlich ordinal 1.0, -0 und 1e400.

## Umsetzung

- [x] 1. Notiz mit Tab/Zeilentrennern (AC-005) – zuerst, Bug
- [x] 2. Favorit an Rezeptkacheln und -zeilen (AC-008)
- [x] 3. Links in Listen, Cmd-/Rechtsklick (AC-007)
- [x] 4. Scrollen im Freiraum (AC-006)
- [x] 5. Mehrzeilige Felder ziehbar (AC-009)
- [x] 6. Übersicht: Eintrag öffnen, Notiz-Symbol (AC-004)
- [x] 7. Rezept: Gruppe umbenennen, „+ Zutat“ ohne Bearbeiten, Importieren ohne Bearbeiten (AC-010 – AC-012)
- [x] 8. Foto-Dialog überall, Lücken suchen (AC-013); KI-Vorlage hochladen (AC-014)
- [x] 9. Rhythmus „n-ter Wochentag“ mit Migration, pgTAP, `min_app_version` (AC-001 – AC-003)
- [x] 11. Nachtrag 01.12. (Enrico): Notiz-Symbol öffnet auf Handy und Desktop ein Fenster statt der Blase (AC-004)
- [x] 12. Nachtrag 04.12. (Enrico): Reihe beginnt je Tag vorne, „Eintrag“ nur mit Platz (AC-015, AC-016)
- [x] 10. Nach dem Release mit Aufgabe 9: Rückbau-Migration `min_app_version` auf diese Version (Entscheidung 1)
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`; Playwright Desktop
      und Handy, iPhone-Simulator; e2e und Security-Check vor dem Release

### Nachweis

- Aufgaben 1–5 (01.12.): `entry-edit.test.ts` (AC-005: Tab → 4 Leerzeichen, `\r\n`/U+2028/U+2029 → `\n`),
  `link-press.test.tsx` (AC-007, rot ohne Link-Rolle: `BUTTON` statt `A`), `margin-wheel.test.ts` (AC-006),
  `controls.test.tsx` (AC-009: `resize: vertical`, ohne Obergrenze, wächst mit dem Text; Agent-Eingabe ausgenommen).
  `pnpm check` grün. Playwright Desktop 1600 px: Herz an Rezeptkachel und -zeile schaltet Favorit ohne Navigation;
  Cmd-Klick auf Rezept, Restaurant, Aktivität öffnet neuen Tab, normaler Klick bleibt im Tab; Mausrad rechts neben den
  Kacheln scrollt die Liste (0 → 600). Die Kalender-Notiz wächst schon mit dem Text (Spec 0070, AC-049) und bleibt so.
- Aufgabe 6: `rundgang-uebersicht-eintrag-0074.spec.ts` (AC-004, rot: `today-entry-…` fehlte; grün auf phone und
  desktop). Auf der Karte oben links „Eintrag öffnen“ (Kalendersymbol) und bei einer Notiz das Notiz-Symbol: mit der
  Maus zeigt Darüberfahren die Notiz, Tippen heftet sie an, erneutes Tippen schließt; Bild und Titel öffnen weiter das
  Rezept/den Ort. Geprüft Desktop hell, Handy dunkel.
- Aufgabe 7: `recipe-editor.test.ts` (`renameIngredientGroup`, AC-010, rot gezeigt), `rundgang-rezept-0074.spec.ts`
  (AC-010, AC-011 rot: `recipe-import-empty` fehlte; AC-012) grün, dazu `rundgang-rezeptseite-0056`,
  `rundgang-unfertige-rezepte-0061`, `rundgang-ki-fenster-0055` grün. Stift neben dem Gruppennamen im Bearbeiten-Modus;
  ein geleerter Name löst die Gruppe auf. „+ Zutat“ unter jeder Gruppe der Rezeptseite. „Rezept importieren“ im ⋯ und
  unter „Noch keine Zutaten.“ öffnet den Bearbeiten-Modus mit „Mit KI ausfüllen“ auf „Prompt“.
- Aufgabe 8: `rundgang-foto-dialog-0074.spec.ts` (AC-013 für Aktivität, Restaurant, Rezept anlegen; AC-014, alle rot:
  Fenster/Vorlage fehlten) grün; `rundgang-aktivitaeten`, `rundgang-anlegen-0062`, `ki-rezept-foto-der-quelle-0065`
  grün. Gesucht wurden alle Dateiauswahlen der App: Lücken waren nur die drei Anlegen-Fenster (die Fotos für die
  Rezept-KI und den AI-Agent sind Eingaben an die KI, keine Fotos des Eintrags, und bleiben). Im Reiter „KI“
  „Vorlage hochladen“, mit der Maus auch Hineinziehen/Einfügen; die Vorlage ersetzt dann „Aktuelles Foto als Vorlage“.
  „Foto entfernen“ steht in Formularen jetzt im Fenster wie auf der Seite. Geprüft Desktop hell, Handy dunkel.
- Aufgabe 9: `activity-series.test.ts` (AC-001 – AC-003, letzter Dienstag, Schema; rot gezeigt), `plan-recipe.test.ts`
  (Knopf „Monatlich ab …“, rot), `agent-tools.test.ts` (Agent-Kalender kennt die Regel, rot),
  `supabase/tests/series_monthly_weekday.test.sql` (10 Fälle inkl. ordinal 5/0, weekday 8, Text, Zusatzschlüssel,
  Dauerposten, fremder Haushalt, abgemeldet; rot: die gültigen Regeln wurden abgelehnt) grün, dazu
  `recurring_items`, `activity_kinds_and_series`, `plan_series_recipes_restaurants`, `schema_lint`.
  `rundgang-rhythmus-0074.spec.ts` (AC-001, rot: Auswahl fehlte) und `rundgang-serie-0071` grün. Migration
  `20261201125750_series_monthly_weekday.sql`, additiv.
- Aufgabe 11 (01.12.): `rundgang-uebersicht-eintrag-0074.spec.ts` (AC-004, rot: `today-note-sheet` fehlte; grün auf
  phone und desktop). Das Notiz-Symbol öffnet das Fenster „Notiz“ (klein, Titel des Eintrags, ganze Notiz auswählbar,
  „Eintrag öffnen“); die Blase und das Darüberfahren sind entfallen. Der Test nimmt die erste Karte des Tages, gleich
  welcher Art.
- Aufgabe 12 (04.12.): `rundgang-uebersicht-eintrag-0074.spec.ts` in einem eigenen Haushalt (AC-015 rot: nach dem
  Wischen `scrollLeft` 310 statt 0; AC-016 rot: „Eintrag“ auf der 156-pt-Karte), danach grün auf phone und desktop
  (AC-015 nur phone). Die Reihe ist je Tag neu (`key`), steht also ohne Animation vorne; die Breite misst der Abschnitt
  (`onLayout`), die Kartenbreite folgt aus den drei Anordnungen. Geprüft Handy 390 px und Desktop 1440 px, hell und
  dunkel: Handy 1 Karte „Eintrag“ + Notiz + Route, 2 und 4 Karten nur Symbol; Desktop 3 Spalten (209 pt) mit „Eintrag“,
  eine Karte mit Notiz und Route nur Symbole.
- Aufgabe 10 (04.12., mit v2026.12.2): Migration `20261204161652_contract_after_2026_12_1.sql` (zusammen mit Spec 0075,
  Aufgabe 11) setzt `public.min_app_version()` auf `2026.12.1`, die veröffentlichte Version mit Aufgabe 9. Entscheidung 1
  nennt außer der Mindestversion nichts, das wegfällt: das Überspringen unbekannter Regeln (`toActivitySeries`,
  `safeParse`) bleibt als Schutz (Risiken), es ist kein Übergangscode. `app_version.test.sql` rot (2026.11.2 statt
  2026.12.1), nach `supabase migration up` grün; die doppelte Prüfung des Werts in `notice_acknowledgements.test.sql`
  ist entfallen. `pnpm exec supabase test db` 70 Dateien grün.
