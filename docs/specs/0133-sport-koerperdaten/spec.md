---
status: umgesetzt
datum: 2026-12-11
---

# 0133 — Sport: Körperdaten und Gewicht

**Quelle:** Konzept `docs/product/sport/README.md`, Abschnitte 10 (Sichtbarkeit: alle sehen alles),
12 „Körperdaten und Gewicht“ und 18 (offene Frage 8: beim Austritt „wie Trainings: bleiben“). Enrico,
11.12.2026: Sport-Phasen 0–8 freigegeben; diese Spec ist ein Teil der Phase „Körperdaten mit
Monats-Erinnerung“ und wird vorgezogen, weil sie von den anderen Phasen unabhängig ist. **Beim
Austritt bleiben die Körperdaten** als „Ehemaliges Mitglied“ (Enricos Entscheidung). Gesammelt auf
`feat/sport` (Skill `sammelzweig`), geht mit den anderen Sport-Specs nach `develop`.
**Kritischer Pfad:** ja: Migration, RLS (Gesundheitsdaten), Sync, Löschen.

## Ziel

Jede Person im Haushalt hält in Sport ihre Körperdaten fest – Größe, Jahrgang, Geschlecht, auf
Wunsch Ruhe- und Maximalpuls und Erfahrung – und trägt ihr Gewicht ein, wann sie will. Einmal im
Monat erinnert die Glocke daran. Gelöst, wenn Enrico unter „Körper“ sein Profil ausfüllt, drei
Gewichte einträgt und den Verlauf als Linie sieht, Nadja das alles sieht, aber nichts davon ändern
kann, und Enrico am 1. Januar „Gewicht nachtragen?“ an der Glocke findet und dort sofort eintragen
kann.

## Nicht-Ziele

- Die ganze Seite „Fortschritt“ mit Zeiträumen, Vergleich zweier Personen, Ziellinien und
  Kraft relativ zum Körpergewicht; Pulszonen, Kalorien, Startgewichte aus dem Profil (spätere Phasen).
- Daten aus Apple Health, einer Waage oder einer anderen App übernehmen (Phase 10).
- Körperdaten oder Gewicht ohne Netz eintragen, ändern oder löschen (Regel 4: kein Training, darum
  online wie alles außer Einkauf, Packen und Trainings).
- Der Personen-Filter „Alle · Nur ich · Nadja“ über alle Sport-Seiten (kommt mit Phase 5); hier gibt
  es nur die Wahl der Person auf der Seite „Körper“.
- Eine Glocke in Sport; Mitteilungen bleiben, wo sie sind (Entscheidung 9).
- Weitere Maße (Brust, Arme, Hüfte), Fotos vom Körper, BMI.

## Anforderungen

### Profil

**REQ-001 — Körperprofil je Person.** Jede Person hat ein Körperprofil mit Größe (cm), Geburtsjahr,
Geschlecht („weiblich“, „männlich“, „divers“) und optional Ruhepuls, Maximalpuls und Erfahrung
(„Einsteiger“, „Fortgeschritten“, „Erfahren“). Alles ist optional. Alle im Haushalt sehen jedes
Profil; ändern kann jede Person nur ihr eigenes, im Blatt „Körperdaten“. Offline: offline lesend
(Speichern braucht Netz, Regel 4).

- AC-001: Angenommen Enrico ohne Profil · Wenn er unter „Körper“ bei „Körperdaten“ „Bearbeiten“ wählt,
  Größe „181,5“, Geburtsjahr „1993“, „männlich“ und „Fortgeschritten“ speichert · Dann zeigt „Körper“
  „181,5 cm · Jahrgang 1993 · männlich · Fortgeschritten“ Und Nadja sieht es nach dem Abgleich
- AC-002: Angenommen Enrico hat ein Profil · Wenn er die Größe leert und speichert · Dann ist die
  Größe weg Und der Rest bleibt
- AC-003: Angenommen Nadja sieht Enricos Profil unter „Körper“ · Dann gibt es dort kein „Körperdaten
  bearbeiten“ („Bearbeiten“) Und Nadja ändert Enricos Profil direkt über die API nicht (pgTAP)
- AC-004: Angenommen das Blatt „Körperdaten“ · Wenn die Größe „90“, das Geburtsjahr „2030“, der
  Ruhepuls „10“ oder der Maximalpuls „250“ ist · Dann steht unter dem Feld, was erlaubt ist
  („Zwischen 100 und 250 cm“ …) Und „Speichern“ ist aus Und der Server lehnt solche Werte ab (Unit,
  pgTAP)
- AC-005: Angenommen offline · Wenn ich „Körper“ öffne · Dann sehe ich alle Profile Und „Bearbeiten“
  ist aus mit „Offline – zum Bearbeiten brauchst du Netz“

**REQ-002 — Geschätzter Maximalpuls.** Ohne eingetragenen Maximalpuls, aber mit Geburtsjahr zeigt das
Profil den geschätzten Maximalpuls nach Tanaka (208 − 0,7 × Alter, Alter = laufendes Jahr −
Geburtsjahr, gerundet), sichtbar als Schätzung. Ein eingetragener Wert geht immer vor. Offline:
offline vollständig (Rechnung auf dem Gerät).

- AC-006: Angenommen 2026, Enrico mit Geburtsjahr 1993 und ohne Maximalpuls · Wenn ich „Körper“
  ansehe · Dann steht „Maximalpuls ≈ 185 (geschätzt)“
- AC-007: Angenommen Enrico mit Maximalpuls 192 · Dann steht „Maximalpuls 192“ ohne „geschätzt“
- AC-008: Angenommen kein Geburtsjahr und kein Maximalpuls · Dann steht kein Maximalpuls da (Unit)

### Gewicht

**REQ-003 — Gewicht eintragen, ändern, löschen.** Ein Gewichtseintrag hat Datum (Standard heute,
nicht in der Zukunft), Gewicht in kg (Pflicht) und optional Körperfett in % und Bauchumfang in cm.
Zahlen mit Komma oder Punkt, höchstens eine Nachkommastelle; angezeigt mit Komma. Jede Person trägt
nur ihre eigenen Einträge ein und ändert nur diese; Löschen hat „Rückgängig“. Offline: offline lesend.

- AC-009: Angenommen Enrico unter „Körper“ · Wenn er „Gewicht eintragen“ wählt, „82,4“ und Körperfett
  „18“ einträgt und „Eintragen“ wählt · Dann steht oben „82,4 kg“ mit „heute“ Und in der Liste „82,4 kg · 18 %
  Körperfett“ Und Nadja sieht es nach dem Abgleich
- AC-010: Angenommen Enricos Eintrag „82,4 kg“ vom 05.12. · Wenn er ihn antippt, „81,9“ einträgt und
  speichert · Dann steht dort „81,9 kg“
- AC-011: Angenommen Enricos Eintrag „81,9 kg“ · Wenn er „Eintrag löschen“ wählt · Dann ist er weg Und
  „Gewicht gelöscht“ mit „Rückgängig“ erscheint Und „Rückgängig“ bringt ihn mit denselben Werten
  zurück, auch auf Nadjas Gerät
- AC-012: Angenommen das Blatt „Gewicht eintragen“ · Wenn das Gewicht „19“, „301“ oder „82,45“ ist,
  oder Körperfett „70“ oder Bauchumfang „30“ · Dann steht unter dem Feld, was erlaubt ist Und
  „Eintragen“ ist aus (bei leerem Gewicht mit „Trag dein Gewicht ein“; Buchstaben nimmt das Feld gar
  nicht an) Und der Server lehnt solche Werte und ein Datum nach morgen ab (Unit, pgTAP)
- AC-013: Angenommen Nadja sieht Enricos Gewicht · Wenn sie einen Eintrag antippt · Dann öffnet er nur
  zum Lesen Und Nadja kann für Enrico keinen Eintrag anlegen, ändern oder löschen, auch nicht direkt
  über die API (pgTAP)
- AC-014: Angenommen offline · Wenn ich „Körper“ öffne · Dann sehe ich Verlauf und Liste Und „Gewicht
  eintragen“ ist aus mit dem Offline-Hinweis

### Seite „Körper“

**REQ-004 — Seite „Körper“ mit Verlauf.** Unter `/sport/koerper` zeigt „Körper“ für eine gewählte
Person (Start: ich; Chips aller Mitglieder, dazu „Ehemaliges Mitglied“, wenn es solche Daten gibt):
das Profil, das letzte Gewicht mit Datum und Änderung zum letzten Eintrag eines früheren Tages
(„−0,5 kg seit 5.12.“), ab Einträgen an zwei Tagen eine Linie des Gewichts über die Zeit (kleinstes und größtes Gewicht und erstes und letztes
Datum beschriftet) und die Einträge, neuester zuerst. Ohne Einträge erklärt ein leerer Zustand, was
hier hinkommt. Offline: offline lesend.

- AC-015: Angenommen Enrico mit „83,0“ (01.10.), „82,4“ (05.11.), „81,9“ (05.12.) · Wenn er „Körper“
  öffnet · Dann steht „81,9 kg“ mit „−0,5 kg seit 5.11.“ Und eine Linie mit drei Punkten, beschriftet
  „83“ und „81,9“, „1.10.“ und „5.12.“
- AC-016: Angenommen Enrico mit einem Eintrag · Dann gibt es keine Linie, nur den Wert
- AC-017: Angenommen Nadja ohne Einträge · Wenn sie „Körper“ öffnet · Dann steht „Noch kein Gewicht“
  mit „Gewicht eintragen“
- AC-018: Angenommen Enrico und Nadja · Wenn Enrico den Chip „Nadja“ wählt · Dann zeigt „Körper“
  Nadjas Profil und Gewicht ohne „Bearbeiten“ und ohne „Gewicht eintragen“

> Ersetzt durch 0152 (REQ-002, REQ-004): „Körper“ ist ein Reiter von „Fortschritt“ (`/sport/fortschritt?reiter=koerper`), `/sport/koerper` leitet dorthin; nichts mehr in den Einstellungen, „Gewicht eintragen“ nur im Kopf.

**REQ-005 — Wege zu „Körper“.** Desktop und Tablet: Seitenleiste, Gruppe „Auswertung“ mit „Körper“.
Handy: in den Sport-Einstellungen der Abschnitt „Körper“ mit „Körper und Gewicht“. Offline: offline
vollständig (Navigation).

- AC-019: Angenommen Desktop in Sport · Wenn ich in der Seitenleiste „Körper“ wähle · Dann öffnet
  „Körper“ Und der Eintrag ist markiert
- AC-020: Angenommen Handy in Sport · Wenn ich Avatar → „Körper und Gewicht“ tippe · Dann öffnet
  „Körper“ Und „‹ Einstellungen“ führt zurück

### Erinnerung

**REQ-006 — „Gewicht nachtragen?“ einmal im Monat.** Hat eine Person schon einmal Gewicht
eingetragen, in diesem Monat (Kalender des Haushalts) noch nicht, und liegt ihr letzter Eintrag
mindestens 28 Tage zurück, steht für sie hinter der Glocke (ADR-0017) „Gewicht nachtragen?“ mit
„Zuletzt 81,9 kg · 5.12.“. Ein Tipp öffnet das Blatt „Gewicht eintragen“ über der Seite; nach dem
Speichern oder Bestätigen ist bis zum nächsten Monat Ruhe. Offline: offline lesend (die Mitteilung
steht auch offline da, eintragen und bestätigen brauchen Netz).

- AC-021: Angenommen Enrico mit dem letzten Eintrag am 05.12. · Wenn am 02.01.2027 die Glocke zählt ·
  Dann steht dort „Gewicht nachtragen?“ mit „Zuletzt 81,9 kg · 5.12.“
- AC-022: Angenommen die Mitteilung „Gewicht nachtragen?“ · Wenn Enrico sie antippt, „81,5“ einträgt
  und speichert · Dann ist sie weg Und kommt im Januar nicht wieder
- AC-023: Angenommen die Mitteilung · Wenn Enrico sie bestätigt (✓) · Dann ist sie bis Ende Januar weg
  Und am 01.02. ist sie wieder da (Unit)
- AC-024: Angenommen der letzte Eintrag am 30.12. · Wenn der 02.01. ist · Dann gibt es keine
  Mitteilung Und ab dem 27.01. schon (Unit)
- AC-025: Angenommen Nadja hat nie Gewicht eingetragen · Dann bekommt sie keine Mitteilung (Unit)
- AC-026: Angenommen Nadjas Eintrag ist alt · Dann bekommt Enrico ihretwegen keine Mitteilung (Unit)

**REQ-007 — Erinnerung abschaltbar.** In den Sport-Einstellungen, Abschnitt „Körper“, schaltet
„Monatlich ans Gewicht erinnern“ (Standard an) die Mitteilung für die eigene Person ab und wieder an.
Offline: offline lesend (Umschalten braucht Netz).

- AC-027: Angenommen die Mitteilung steht da · Wenn Enrico „Monatlich ans Gewicht erinnern“ ausschaltet
  · Dann ist sie weg Und kommt nicht wieder, bis er es einschaltet
- AC-028: Angenommen offline · Wenn ich die Sport-Einstellungen öffne · Dann ist der Schalter aus mit
  dem Offline-Hinweis

### Ehemalige Mitglieder

**REQ-008 — Körperdaten bleiben beim Austritt.** Verlässt jemand den Haushalt (oder wird entfernt),
bleiben Profil und Gewichtseinträge ohne Bezug zur Person und zeigen „Ehemaliges Mitglied“. Jedes
Mitglied darf sie löschen (mit Rückfrage), aber nicht ändern. Offline: offline lesend.

- AC-029: Angenommen Nadja hat Profil und zwei Einträge · Wenn sie den Haushalt verlässt · Dann gibt es
  unter „Körper“ den Chip „Ehemaliges Mitglied“ mit Profil und beiden Einträgen (pgTAP + Unit)
- AC-030: Angenommen ein Eintrag eines ehemaligen Mitglieds · Wenn Enrico ihn antippt · Dann öffnet er
  nur zum Lesen mit „Eintrag löschen“ Und nach der Rückfrage ist er weg, auch auf den anderen Geräten
- AC-031: Angenommen Profil oder Eintrag eines ehemaligen Mitglieds · Wenn ein Mitglied ihn über die
  API ändern oder sich zuordnen will · Dann lehnt der Server ab (pgTAP)

### Sicherheit

**REQ-009 — Nur der eigene Haushalt.** Körperprofile und Gewichtseinträge sieht nur, wer Mitglied des
Haushalts ist; Abgemeldete nichts; keine Zeile wandert in einen anderen Haushalt; jede Änderung
erreicht alle Geräte des Haushalts über den Abgleich. Offline: entfällt (Regel des Servers).

- AC-032: Angenommen ein Mitglied eines anderen Haushalts · Wenn es Profile oder Einträge liest,
  anlegt, ändert oder löscht · Dann sieht es nichts Und nichts ändert sich (pgTAP)
- AC-033: Angenommen abgemeldet (`anon`) · Wenn `body_profiles` oder `weight_entries` gelesen oder
  geschrieben werden · Dann ist das verweigert (pgTAP)
- AC-034: Angenommen ein eigenes Profil · Wenn es in einen anderen Haushalt verschoben oder einer
  anderen Person zugeordnet werden soll · Dann lehnt der Server ab (pgTAP)
- AC-035: Angenommen Profil und Eintrag · Wenn sie angelegt, geändert und gelöscht werden · Dann setzt
  der Server `updated_at`, legt Grabsteine an, die nur der Haushalt sieht, und `sync_pull` liefert
  beide Tabellen (pgTAP)

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico schlief; Empfehlungen des Agenten, im Vorschau-Test
prüfen):

1. **Zwei Tabellen auf dem Diff-Weg** (`apply_changes`, wie Kommentare, Spec 0098):
   `body_profiles` (eine Zeile je Person und Haushalt) und `weight_entries`. Kein eigenes RPC: die
   Rechte stehen in RLS, „Rückgängig“ ist das übliche Gegenstück des Diffs.
2. **Die Person ist `member_id`, und RLS verlangt `member_id = auth.uid()`** beim Anlegen und
   Ändern; ein Update-Grant fehlt auf `member_id` und `household_id`. Ein Trigger, der die Person
   still überschreibt (wie bei Kommentaren), hätte einen Fehler des Geräts versteckt; so lehnt der
   Server ab, und der Test „anderes Mitglied schreibt meine Daten“ ist eindeutig.
3. **Austritt:** zusammengesetzter Fremdschlüssel `(household_id, member_id)` auf die Mitgliedschaft
   mit `on delete set null (member_id)`, wie bei Trainings (Spec 0111, Entscheidung 5). Das ist ein
   Update, `updated_at` wandert, alle Geräte zeigen „Ehemaliges Mitglied“. Löschen dürfen alle
   (eigene und ehemalige), ändern niemand mehr.
4. **Löschen eines ehemaligen Eintrags mit Rückfrage statt „Rückgängig“.** „Rückgängig“ legt die
   Zeile neu an; ohne Person müsste der Server dann personenlose Einträge annehmen, und jedes
   Mitglied könnte „Ehemaliges Mitglied“-Daten erfinden. Eigene Einträge haben „Rückgängig“.
5. **Maximalpuls nach Tanaka** (208 − 0,7 × Alter) statt 220 − Alter: genauer über alle Altersgruppen
   und im Konzept genannt. Alter aus dem Geburtsjahr allein (kein Geburtstag gespeichert), darum
   „≈ … (geschätzt)“. Nicht gespeichert, nur angezeigt.
6. **Wertebereiche:** Größe 100–250 cm, Geburtsjahr 1900 bis laufendes Jahr, Ruhepuls 25–120,
   Maximalpuls 100–230 (ganze Zahlen), Gewicht 20–300 kg, Körperfett 3–60 %, Bauchumfang 40–200 cm;
   Größe, Gewicht, Körperfett und Bauch mit höchstens einer Nachkommastelle. Angezeigt ohne „,0“
   („83 kg“, „81,9 kg“). Datum vom 01.01.1900 bis morgen nach Serveruhr (UTC, wie Trainings).
7. **Mehrere Einträge am selben Tag sind erlaubt** (kein eindeutiger Tag): wer morgens und abends
   wiegt, verliert nichts; die Liste zeigt alle, am selben Tag in der Reihenfolge der Eingabe (zur
   Linie siehe 16).
8. **Erinnerung entsteht auf dem Gerät** in `dueNotices` (ADR-0017, Regel 31-sync): kein Zeitplaner,
   keine Server-Funktion. Schlüssel `weight:<JJJJ-MM>:<letzter Tag des Monats>`; der letzte Tag, weil
   Bestätigungen 14 Tage nach dem Tag ihres Schlüssels verfallen – so hält „Bestätigen“ den ganzen
   Monat. Die Mitteilung gilt ab 0 Uhr des späteren von Monatserstem und letztem Eintrag + 28 Tage,
   damit ein Eintrag am 30.12. nicht am 01.01. erinnert.
9. **Glocke nur in Zuhause, wie bisher.** Sport hat keine Glocke; die Mitteilungen von Zuhause führen
   auf Seiten von Zuhause. „Gewicht nachtragen?“ öffnet sein Blatt über der Seite, auf der die Glocke
   ist, darum braucht es keine Sport-Seite. OFFEN: Soll Sport eine eigene Glocke bekommen (nur für
   Sport-Mitteilungen)? Annahme: nein, bis Enrico es im Vorschau-Test wünscht. **Abgelöst durch
   [Spec 0141](../0141-sport-glocke/spec.md):** Sport hat eine eigene Glocke, „Gewicht nachtragen?“
   steht nur noch dort.
10. **Erinnerung erst nach dem ersten Eintrag** (Standard an): wer Sport nicht nutzt, bekommt in
    Zuhause keine Mitteilung über ein Gewicht, das sie nie eingetragen hat.
11. **Schalter in `body_profiles.weight_reminder`** statt in `notification_settings`: dessen Zeile
    schreibt nur `acknowledge_notices`, ein zweiter Schreibweg wäre neu. Der Schalter ist für den
    Haushalt lesbar; das verrät nichts Gesundheitliches. Umschalten legt das Profil an, falls es fehlt.
12. **Wahl der Person auf der Seite** statt „Alle · Nur ich“: Gewicht ist eine Linie je Person; der
    seitenübergreifende Filter kommt mit Phase 5. Reihenfolge: ich, dann die anderen nach Beitritt,
    zuletzt „Ehemaliges Mitglied“ (alle Ehemaligen zusammen, wie bei Trainings).
13. **Seitenleisten-Gruppe „Auswertung“** mit „Körper“: Körper ist keine Verwaltung; „Fortschritt“
    kommt später in diese Gruppe (Konzept Abschnitt 10, „Fortschritt → Körper“). Am Handy über die
    Sport-Einstellungen, wie „Übungen“ und „Geräte“; eigener Bereich `koerper`.
14. **Linie als einfache SVG-Komponente** `TrendLine` in `packages/ui` (`react-native-svg` ist schon
    da, die Symbole nutzen es). Keine neue Abhängigkeit, kein Zoom, keine Zeitachse mit Lücken: die
    x-Achse ist die Zeit, beschriftet nur Anfang und Ende.
15. **Das eigene Profil löscht man nicht**, man leert Felder; ein Profil ohne Werte zeigt „Noch keine
    Körperdaten“. Das Profil eines ehemaligen Mitglieds löscht jedes Mitglied mit Rückfrage;
    `deleteBodyProfile` lehnt das eigene ab.
16. **Ein Punkt je Tag** (aus dem Selbsttest): die Linie zeigt je Tag den letzten Eintrag, die
    Änderung vergleicht mit dem letzten Eintrag eines früheren Tages. Sonst stand nach zwei Einträgen
    am 11.12. „−1,1 kg seit 11.12.“ und die Linie hatte einen senkrechten Strich. Alle Einträge an
    einem Tag: kein Änderungstext, keine Linie.

## Daten

- **Neu `body_profiles`** (Körperprofil): `id`, `household_id`, `member_id` (null = ehemaliges
  Mitglied; eindeutig je Haushalt), `height_cm numeric(4,1)`, `birth_year smallint`, `sex`
  (`female` · `male` · `diverse`), `resting_pulse smallint`, `max_pulse smallint`, `experience`
  (`beginner` · `intermediate` · `advanced`), `weight_reminder boolean not null default true`,
  Zeitstempel. Alle Werte außer dem Schalter nullable.
- **Neu `weight_entries`** (Gewichtseintrag): `id`, `household_id`, `member_id`, `measured_on date`,
  `weight_kg numeric(4,1) not null`, `body_fat_pct numeric(3,1)`, `waist_cm numeric(4,1)`,
  Zeitstempel.
- Je Tabelle: Checks der Wertebereiche, Trigger gegen Geburtsjahr und Datum in der Zukunft, RLS mit
  vier Policies (Lesen: Haushalt; Anlegen und Ändern: nur `member_id = auth.uid()`; Löschen: eigene
  und ehemalige), Grants nur für `authenticated` (Update ohne `member_id`, `household_id`),
  `attach_sync_triggers`, Index `(household_id, updated_at)` und `(household_id, member_id)`,
  `sync_pull` und `apply_changes`. Cache-Version + 1.
- **Personenbezogen und gesundheitsnah:** für alle im Haushalt sichtbar (Konzept, Enrico 09.12.),
  für niemanden sonst; gehen mit dem Haushalt; der KI-Agent liest sie nicht (keine Edge Function
  liest diese Tabellen). Bleiben beim Austritt ohne Personenbezug (Enrico, 11.12.).

## Risiken

| Risiko                                                                                                                                                  | Gegenmaßnahme                                                                                                                                                                                     | Test                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Fremder Haushalt liest Gesundheitsdaten                                                                                                                 | RLS je Operation über `my_household_ids`, Grants nur `authenticated`                                                                                                                              | pgTAP (AC-032)         |
| Abgemeldet erreicht die Tabellen                                                                                                                        | keine Grants für `anon`                                                                                                                                                                           | pgTAP (AC-033)         |
| Mitglied schreibt Daten einer anderen Person                                                                                                            | RLS `member_id = auth.uid()` bei insert und update; kein Update-Grant `member_id`                                                                                                                 | pgTAP (AC-003, AC-013) |
| Zeile wandert in fremden Haushalt oder zu anderer Person                                                                                                | kein Update-Grant auf `household_id`, `member_id`; `with check`                                                                                                                                   | pgTAP (AC-034)         |
| Ehemaliges Mitglied: Daten geändert oder erfunden                                                                                                       | Policies verlangen eine Person; Löschen ohne „Rückgängig“                                                                                                                                         | pgTAP (AC-031)         |
| Ungültige Werte (Bereich, Nachkommastellen, Zukunft)                                                                                                    | Checks und Trigger in der Tabelle, Prüfung im Client vor dem Senden                                                                                                                               | pgTAP + Unit (AC-012)  |
| Änderung erreicht andere Geräte nicht                                                                                                                   | `updated_at`- und Lösch-Trigger, `sync_pull`, Austritt als Update                                                                                                                                 | pgTAP (AC-029, AC-035) |
| Erinnerung nervt (jeden Tag, nach frischem Eintrag)                                                                                                     | Monatsschlüssel, 28-Tage-Regel, erst nach erstem Eintrag, abschaltbar                                                                                                                             | Unit (AC-023 – AC-027) |
| Schreiben scheitert (offline, Server lehnt ab)                                                                                                          | online-only mit Hinweis; Diff nimmt die lokale Änderung zurück, Toast                                                                                                                             | API-Test               |
| Entfernt der Eigentümer jemanden, bleiben dessen Körperdaten für den Haushalt sichtbar, die Person kann sie nicht mehr löschen (Security-Check, mittel) | so entschieden (Enrico, 11.12.); jedes Mitglied kann sie löschen. OFFEN: beim Entfernen durch den Eigentümer oder beim Verlassen Körperdaten mitlöschen? Annahme: nein, bis Enrico es anders will | pgTAP (AC-029–AC-031)  |
| Letztes Gewicht steht in der Glocke von Zuhause (Security-Check, Hinweis)                                                                               | nur das eigene, nur auf dem eigenen Gerät, kein System-Push; angenommen                                                                                                                           | Unit (AC-021)          |

## Umsetzung

- [x] 1. pgTAP `body_data.test.sql` rot, dann Migration `body_data` mit Tabellen, Checks, Triggern,
      RLS, Grants, `apply_changes`, `sync_pull` (AC-003, AC-004, AC-012, AC-013, AC-029, AC-031 bis
      AC-035)
- [x] 2. core: Typen, Zahlen mit Komma, Prüfungen, geschätzter Maximalpuls, Verlauf, Mitteilung
      `weight` in `dueNotices` (AC-004, AC-006 bis AC-008, AC-012, AC-015, AC-016, AC-021 bis AC-027)
- [x] 3. api: Tabellen-Register, Mapping, Befehle, Hooks, Fake-Server, Typen, Cache-Version (AC-001,
      AC-002, AC-009 bis AC-011, AC-013, AC-027, AC-029, AC-030)
- [x] 4. ui: `TrendLine` (AC-015, AC-016)
- [x] 5. Oberfläche: Seite „Körper“, Blätter „Körperdaten“ und „Gewicht eintragen“, Navigation,
      Einstellungen, Glocke (AC-001 bis AC-030)
- [x] 6. Glossar: Körperprofil, Gewichtseintrag, geschätzter Maximalpuls; Mitteilung ergänzt
- [x] 7. `/security-check` und `spec-auditor`; Funde beheben oder unter „Risiken“
- [x] 8. Selbsttest: Desktop und Handy-Ansicht (Playwright), iPhone-Simulator, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` und `pnpm exec supabase test db`
      grün

## Nachweis

- **Rot zuerst, dann grün:**
  - pgTAP `body_data.test.sql`: 92 von 92 rot (Tabellen fehlten), nach der Migration 92 grün;
    `pnpm exec supabase test db` ganz: 79 Dateien, 3589 Tests grün (`sync_pull` und
    `manage_household` um die zwei Tabellen ergänzt).
  - core `body.test.ts`: rot gezeigt, indem `body.ts` kurz fehlte (erst danach geschrieben, Modul
    fehlte), dann 17 grün; Entscheidung 16 danach rot (2: „−1,1 kg seit 11.12.“, `weightLine` fehlte),
    dann 19 grün. `notices-0133.test.ts`: 4 von 8 rot, dann 8 grün. `url-params.test.ts` „0133
    AC-019“ rot, dann grün.
  - api `commands-body.backend.test.ts`: rot (Modul fehlte), dann 12 grün; Entscheidung 15 rot
    (eigenes Profil ließ sich löschen), dann 13 grün.
  - ui `trend-line-layout.test.ts`: rot (Modul fehlte), dann 3 grün; `trend-line.test.tsx` erst nach
    dem Baustein geschrieben (nicht rot gezeigt).
- **e2e** `rundgang-sport-koerper-0133.spec.ts` (Desktop und Handy, gegen eigene Dev-Server 8840 und
  8841, Konfiguration `tmp/0133/pw.e2e.config.ts`, ohne Datenbank-Reset, Daten danach gelöscht): 13
  grün, 1 am Handy übersprungen (Seitenleiste). Glocke „Gewicht nachtragen?“ mit „Zuletzt 80 kg“ und
  Blatt (AC-021, AC-022), Eintragen, Grenzen, Ändern, Löschen mit „Rückgängig“ (AC-009–AC-012,
  AC-015), Körperdaten mit „Maximalpuls ≈ … (geschätzt)“ (AC-001, AC-004, AC-006), Nadja leer und
  nur lesend bei Enrico (AC-013, AC-017, AC-018), offline (AC-005, AC-014, AC-028), Schalter und Weg
  am Handy (AC-020, AC-027), Seitenleiste markiert (AC-019). Erst nach der Oberfläche geschrieben,
  nicht rot gezeigt. Nicht in e2e: Rückfrage beim Löschen eines Ehemaligen (AC-030, nur API und
  pgTAP).
- **Selbsttest Playwright** (Handy 390 und Desktop 1440, hell und dunkel) und **iPhone-Simulator**
  (iPhone Air, Safari, hell und dunkel): „Körper“, Blätter, Glocke, Einstellungen. Befunde behoben:
  Änderungstext und senkrechter Strich bei zwei Einträgen am selben Tag (Entscheidung 16).
- **Security-Check:** 0 kritisch, 0 hoch, 1 mittel (Körperdaten nach Entfernen, unter „Risiken“,
  OFFEN), 1 Hinweis (Gewicht in der Glocke, angenommen).
- **spec-auditor:** Abweichungen behoben: Entscheidung 16 aufgenommen, AC-001/009/012 an die
  Beschriftungen angepasst, `deleteBodyProfile` lehnt das eigene Profil ab, Glossar „geschätzter
  Maximalpuls“ korrigiert, Oberflächen-ACs in e2e.
- `pnpm format && pnpm check` grün; `pnpm build:web` grün.
