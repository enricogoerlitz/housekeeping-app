---
status: freigegeben
datum: 2026-12-07
---

# 0096 — Kalendereintrag: „bis“, Notiz in Markdown, Duplizieren

**Quelle:** Enrico, Notizen vom 07.12.2026 (`tmp/TMP.md`, Block „Copilot“); am 07.12. gewählt:
„bis“ ist eine Uhrzeit am selben Tag, „nur zur Anzeige – von hat den Einfluss fürs Sortieren, bis
soll wirklich nur der Anzeige dienen“. **Kritischer Pfad:** ja: Migration (neue Spalten).

## Ziel

Ein Restaurant- oder Aktivitätseintrag kann „19:30–22:00“ zeigen. Die Zeitfelder sind kleiner. Eine
Notiz am Eintrag darf Markdown enthalten und erscheint in der Übersicht formatiert. Ein Eintrag lässt
sich duplizieren: das Fenster „Hinzufügen“ geht mit seinen Werten auf, ich ändere nur den Tag.

## Nicht-Ziele

- Mehrtägige Einträge (ein Bis-Datum): eigenes Thema.
- „bis“ beeinflusst nichts außer der Anzeige: nicht das Sortieren, nicht die Erinnerung, nicht den
  Kalender-Export.
- Ein Markdown-Editor mit Knöpfen: Markdown wird getippt.
- Serien-Termine duplizieren (Enrico: „keine Serien“).

## Anforderungen

### Uhrzeit

**REQ-001 — „bis“.** Restaurant- und Aktivitätseinträge und ihre Serien haben neben „Uhrzeit“
(„von“) ein optionales „bis“ in denselben Fünf-Minuten-Schritten. Angezeigt wird „19:30–22:00“, nur
„bis“ als „bis 22:00“; „bis“ vor „von“ ist erlaubt (über Mitternacht). Offline: offline lesend
(Speichern braucht Netz, wie jedes Feld des Eintrags).

- AC-001: Angenommen „Eislaufen“ heute um 10:00 · Wenn ich „bis“ 12:00 wähle und das Fenster
  schließe · Dann zeigt die Woche „Eislaufen · 10:00–12:00“ Und die Übersicht „Vormittag ·
  10:00–12:00“
- AC-002: Angenommen nur „bis“ 22:00 · Dann zeigt die Zeile „bis 22:00“
- AC-003: Angenommen zwei Einträge am Abend, A von 19:00 bis 23:00 und B von 20:00 · Dann steht A
  vor B (sortiert nur nach „von“)
- AC-004: Angenommen ein Eintrag mit „bis“ · Wenn ich ✕ an „bis“ wähle und schließe · Dann ist
  „bis“ weg
- AC-005: Angenommen ein Wert, der nicht auf fünf Minuten liegt oder kein „HH:MM“ ist · Wenn er
  gespeichert werden soll · Dann lehnt der Server ab (Prüfung wie bei „von“)
- AC-006: Angenommen eine Serie „Bouldern“ mittwochs 18:00–20:00 · Dann zeigt jeder Termin
  „18:00–20:00“ Und „Einplanen als Einzeltermin“ übernimmt beides

**REQ-002 — Kleinere Zeitfelder.** „von“ und „bis“ stehen nebeneinander in einer Zeile (auf dem
Handy umbrechend), die Auswahlfelder sind niedriger und schmaler als heute (40 statt 50 px hoch).
Offline: offline vollständig.

- AC-007: Angenommen das Fenster eines Restaurant-Eintrags auf dem Desktop · Dann stehen „von“ und
  „bis“ in einer Zeile Und jedes Auswahlfeld ist höchstens 40 px hoch

### Notiz

**REQ-003 — Notiz in Markdown.** Die Notiz am Eintrag wird wie bisher als Text getippt; überall, wo
sie gelesen wird (Fenster „Notiz“ in der Übersicht), erscheint sie mit Markdown formatiert: fett,
kursiv, Listen, Überschriften, Links, Zeilenumbrüche – mit derselben Darstellung wie die Antworten
des AI Agent. Offline: offline vollständig (Lesen aus dem Cache).

- AC-008: Angenommen die Notiz „**Tisch 4** reserviert\n- Ausweis mitnehmen“ · Wenn ich in der
  Übersicht „Notiz anzeigen“ wähle · Dann steht „Tisch 4“ fett Und „Ausweis mitnehmen“ als
  Listenpunkt Und keine Sternchen
- AC-009: Angenommen eine Notiz ohne Markdown mit zwei Zeilen · Dann stehen beide Zeilen untereinander
  wie getippt
- AC-010: Angenommen ein Link `[Karte](javascript:alert(1))` · Dann ist er nicht antippbar (nur
  https-Links, wie beim AI Agent)
- AC-016: Angenommen das Handy · Wenn ich in der Übersicht „Notiz anzeigen“ wähle · Dann ist das
  Fenster 90 % hoch (Vorschau-Feedback 07.12.: z. B. eine Speisekarte zum Vorlesen)
- AC-017: Angenommen eine Maus über einem Kalendereintrag mit Notiz · Dann zeigt der Tooltip die Notiz
  unter „Notiz“ mit Markdown formatiert (fett, Liste) statt als Rohtext

### Duplizieren

**REQ-004 — Eintrag duplizieren.** Unten im Fenster eines Eintrags steht neben „Entfernen“
„Duplizieren“. Es speichert offene Änderungen wie das Schließen und öffnet „Hinzufügen“ mit Ziel,
Tag, Tageszeit, „von“, „bis“, Zusatz, Notiz, wer dabei ist, Gästen, Portionen und Koch des Eintrags;
erst „Einplanen“ legt den neuen Eintrag an. Nicht für Reste (sie hängen an ihrem Eintrag). Offline:
offline lesend (der Knopf ist offline grau wie „Entfernen“).

- AC-011: Angenommen „Eislaufen“ heute Vormittag 10:00 mit Enrico und Nadja · Wenn ich „Duplizieren“
  wähle · Dann geht „Hinzufügen“ mit „Eislaufen“, heute, Vormittag, 10:00 und beiden auf
- AC-012: Angenommen das Duplikat-Fenster · Wenn ich übermorgen wähle und „Einplanen“ · Dann steht
  „Eislaufen“ heute und übermorgen im Kalender
- AC-013: Angenommen das Duplikat-Fenster · Wenn ich es schließe · Dann gibt es weiterhin nur den
  einen Eintrag
- AC-014: Angenommen ein Reste-Eintrag · Dann gibt es kein „Duplizieren“
- AC-015: Angenommen offline · Dann ist „Duplizieren“ grau

## Entscheidungen

1. `ends_at` als eigene nullable Spalte an `meal_plan_entries`, `activity_series` und
   `activity_series_exceptions` (verschobene Termine tragen ihre Zeiten selbst), gleiche Prüfung wie
   `starts_at`; nur additiv, alte App-Versionen schreiben die Spalte nie.
2. „bis“ gibt es nur, wo es „von“ gibt (Restaurant, Aktivität); beim Wechsel der Art fällt es weg wie
   „von“.
3. Markdown: die Darstellung der Agent-Antworten (`AnswerText`, Spec 0075, REQ-020) wird zu einer
   gemeinsamen Komponente; kein neues Paket.
4. Duplizieren im Fenster selbst: der Eintrag schließt (speichert) und „Hinzufügen“ öffnet an seiner
   Stelle – wie „Route“ – damit Kalender, Übersicht und Glocke es ohne eigenen Code können.

## Daten

Neu: `meal_plan_entries.ends_at`, `activity_series.ends_at`, `activity_series_exceptions.ends_at`
(`time`, nullable, Fünf-Minuten-Raster); Spalten-Grants für insert/update; `apply_changes`-Allowlist;
Sync unverändert (die Zeile wird ganz gesendet). Keine personenbezogenen Daten.

## Risiken

| Risiko                              | Gegenmaßnahme                                      | Test                  |
| ----------------------------------- | -------------------------------------------------- | --------------------- |
| Fremder Haushalt setzt `ends_at`    | bestehende RLS der Tabellen, Spalte nur per Grant  | pgTAP `entry_ends_at` |
| Ungültiger Wert (kein Raster, Text) | Check-Constraint wie `starts_at`, App prüft vorher | pgTAP, Unit-Test      |
| Abgemeldet schreibt `ends_at`       | keine Grants für `anon`                            | pgTAP                 |
| Link in der Notiz führt Skript aus  | nur https-Links (Parser des AI Agent)              | Unit-Test (AC-010)    |

## Umsetzung

- [x] 1. Migration, Grants, `apply_changes`, pgTAP (AC-005)
- [x] 2. Typen, Mapping, Befehle, Serien-Termine (AC-001–006)
- [x] 3. Kleinere Zeitfelder, „von“/„bis“ in einer Zeile (AC-007)
- [x] 4. Markdown-Notiz (AC-008–010)
- [x] 5. Duplizieren (AC-011–015)
- [x] 6. e2e `rundgang-kalendereintrag-0096`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`

## Nachweis (07.12.2026)

- Nachtrag Vorschau-Feedback 07.12. (AC-016, AC-017): `tooltip.test.tsx` erst rot, dann grün; neue
  e2e einzeln grün; angesehen: Notiz am Handy 90 % hoch, Tooltip am Desktop mit Überschrift, fett,
  Liste und kursiv.

- Rot zuerst: neue Tests in `commands-plan.backend.test.ts`, `commands-activity-series.backend.test.ts`,
  `add-entry.test.ts`, `entry-changes.test.ts`, `notifications.test.ts`, `answer-blocks.test.ts` und
  `time-field.test.tsx` liefen erst rot (fehlende Felder/Funktionen), dann grün. Der pgTAP-Test
  `entry_ends_at.test.sql` entstand mit der Migration und lief nicht separat rot.
- `pnpm exec supabase test db` – 71 Dateien, 3128 Tests, PASS; `pnpm db:types` ohne Abweichung.
- `pnpm format:check && pnpm check` – grün (20/20); `pnpm build:web` – grün.
- e2e einzeln nach `pnpm db:reset` (`E2E_SKIP_RESET=1`): `rundgang-kalendereintrag-0096` – 3 bestanden
  (erst 3 rot); volle Suite erst beim Release.
- Angesehen (Playwright, Telefon 390 px, hell und dunkel): „von“/„bis“ kompakt, „bis“ bricht auf dem
  Handy in die zweite Zeile; „Duplizieren“ neben „Entfernen“; Notiz in der Übersicht mit fett, Liste,
  kursiv. Detail: auf der schmalen Karte der Übersicht wird „19:30–22:00“ gekürzt. Der Duplikat-Schritt
  zeigt die Tag-Auswahl („Wann?“) wie „Einplanen“ an einer Aktivität. Aktivitätskarten in der
  Übersicht zeigen jetzt auch ihre Uhrzeit (vorher nur Restaurants).
