---
status: umgesetzt
datum: 2026-12-11
---

# 0141 — Sport: eigene Glocke

**Quelle:** Enrico, 11.12.2026: „Sport bekommt eine eigene Glocke.“ Löst das OFFEN aus Spec
[0133](../0133-sport-koerperdaten/spec.md), Entscheidung 9. Gesammelt auf `feat/sport` (Skill
`sammelzweig`), geht mit den anderen Sport-Specs nach `develop`. **Kritischer Pfad:** nein (keine
Migration, keine neue Tabelle; Bestätigen nutzt das vorhandene RPC `acknowledge_notices`).

## Ziel

Wer Sport nutzt, sieht dort, was für ihn in Sport ansteht: „Gewicht nachtragen?“, ein gerade
erreichtes Ziel und ein Ziel, das bald abläuft – an einer Glocke wie in Zuhause, im Kopf am Handy und
in der Seitenleiste am Desktop. Zuhause zeigt nur noch die Mitteilungen von Zuhause. Gelöst, wenn
Enrico am 02.01. in Sport „Gewicht nachtragen?“ an der Glocke findet, es dort bestätigt, es danach
auch auf dem anderen Gerät nicht mehr sieht, und die Glocke in Zuhause davon nichts zeigt.

## Nicht-Ziele

- Neue Arten von Mitteilungen außerhalb von Sport; Zuhause behält seine Arten unverändert.
- Mitteilungen für Ziele anderer Personen, für jedes erreichte Wochen- oder Monatsziel eines laufenden
  Ziels („3 × pro Woche“ diese Woche geschafft) oder für Duelle und Serien.
- Eine Glocke, die beide Bereiche zusammen zeigt, oder ein Schalter je Mitteilungsart.
- Push oder Mitteilungen außerhalb der App (ADR-0017).

## Anforderungen

Beispiele: Haushalt Enrico und Nadja; heute ist, wo nicht anders gesagt, Sa 02.01.2027.

### Die Glocke

**REQ-001 — Glocke in Sport.** Sport hat die Glocke von Zuhause (dieselbe Komponente, roter Zähler,
Fenster „Mitteilungen“ mit ✓ je Zeile und „Alle bestätigen“), in den Farben von Volt: am Handy im Kopf
der Seiten „Heute“, „Trainings“, „Fortschritt“ und „Kalender“ links vom Avatar, nur wenn etwas ansteht
(wie Zuhause, Spec 0070, AC-043); auf Tablet und Desktop in der Seitenleiste unten neben der Person,
immer. Offline: offline lesend (Liste aus dem Cache, Bestätigen braucht Netz).

- AC-001: Angenommen Enrico in Sport am Desktop ohne offene Mitteilung · Wenn er die Glocke unten in
  der Seitenleiste wählt · Dann öffnet „Mitteilungen“ mit „Gerade steht nichts an.“
- AC-002: Angenommen Enrico am Handy in Sport ohne offene Mitteilung · Dann steht im Kopf von „Heute“
  keine Glocke, nur der Avatar
- AC-003: Angenommen „Gewicht nachtragen?“ steht an · Wenn Enrico am Handy „Heute“ öffnet · Dann steht
  links vom Avatar die Glocke mit „1“ Und „Mitteilungen, 1 offen“ als Name

**REQ-002 — Jeder Bereich zeigt seine Mitteilungen.** Die Glocke in Sport zeigt nur
Sport-Mitteilungen (REQ-003 bis REQ-005), die in Zuhause nur die von Zuhause (Einträge, Aufgaben,
Vorlauf, „Du kochst“, Aktivitäten, Vorwarnung, Packen). Während einer eigenen Reise sind beide still
(Spec 0051, Entscheidung 3). Offline: offline lesend.

- AC-004: Angenommen „Gewicht nachtragen?“ steht an und „Müll rausbringen“ ist für Enrico fällig ·
  Dann zeigt die Glocke in Sport nur „Gewicht nachtragen?“ Und die in Zuhause nur „Müll rausbringen“
  (Unit)
- AC-005: Angenommen Enrico ist auf einer Reise vom 01.01. bis 05.01. · Dann zeigt die Glocke in Sport
  am 02.01. nichts (Unit)

### Sport-Mitteilungen

**REQ-003 — „Gewicht nachtragen?“ nur in Sport.** Die Mitteilung aus Spec 0133 (REQ-006, REQ-007,
Schlüssel `weight:<JJJJ-MM>:<letzter Tag>`) steht nur noch an der Glocke in Sport; ein Tipp öffnet
„Gewicht eintragen“ über der Seite. Der Schalter „Monatlich ans Gewicht erinnern“ sagt „an der
Glocke in Sport“. Ersetzt Spec 0133, Entscheidung 9 (dort: nur in Zuhause). Offline: offline lesend.

- AC-006: Angenommen Enricos letzter Eintrag am 05.12. · Wenn am 02.01. die Glocke in Sport zählt ·
  Dann steht dort „Gewicht nachtragen?“ mit „Zuletzt 81,9 kg · 5.12.“ (Unit + e2e)
- AC-007: Angenommen dieselbe Lage · Wenn Enrico die Glocke in Zuhause öffnet · Dann steht dort kein
  „Gewicht nachtragen?“ (Unit + e2e)
- AC-008: Angenommen die Mitteilung in Sport · Wenn Enrico sie antippt, „81,5“ einträgt und speichert ·
  Dann ist sie weg (e2e)

**REQ-004 — „Ziel erreicht“.** Ein eigenes oder gemeinsames Ziel, das abgeschlossen „erreicht“ ist
(Leistungsziel, Ziel mit nur einem Zeitraum; Spec 0138, REQ-006), steht ab dem Tag des Erreichens
7 Tage an der Glocke: Titel des Ziels, darunter „Erreicht am 12.2.“. Ein Tipp öffnet „Ziele“. Ziele
anderer Personen, archivierte und Ziele ehemaliger Mitglieder melden nichts. Offline: offline lesend.

- AC-009: Angenommen Enricos „Bankdrücken 90 kg bis 31.3.“ und am 12.02. ein Training mit 90 kg × 3 ·
  Wenn der 14.02. ist · Dann steht „Bankdrücken 90 kg bis 31.3.“ mit „Erreicht am 12.2.“ an der Glocke
  in Sport (Unit + e2e)
- AC-010: Angenommen dasselbe Ziel · Wenn der 19.02. ist · Dann steht es nicht mehr da (Unit)
- AC-011: Angenommen Nadjas erreichtes Ziel, ein archiviertes eigenes und ein laufendes „3 × pro
  Woche“ mit 3 Trainings diese Woche · Dann meldet keines etwas an Enricos Glocke (Unit)
- AC-012: Angenommen „Gemeinsam 10 × im Januar 2027“ mit 10 Trainings am 20.01. · Dann steht es bei Enrico
  und bei Nadja an der Glocke (Unit)
- AC-013: Angenommen die Mitteilung zu Enricos Ziel · Wenn er sie antippt · Dann öffnet „Ziele“ (e2e)

**REQ-005 — „Läuft bald ab“.** Ein eigenes oder gemeinsames Ziel mit Ende, das noch läuft, nicht
erreicht ist und mindestens 28 Tage dauert, steht in seinen letzten 7 Tagen an der Glocke: Titel des
Ziels, darunter „Läuft bald ab · “ und die Zeile des Ziels („38 von 100 km · noch 5 Tage“, „80 kg ·
bis 31.3.“). Ein Tipp öffnet „Ziele“. Offline: offline lesend.

- AC-014: Angenommen Enricos „Bankdrücken 90 kg bis 31.3.“ mit bestem Wert 80 kg · Wenn der 25.03. ist
  · Dann steht „Läuft bald ab · 80 kg · bis 31.3.“ an der Glocke Und am 24.03. noch nicht (Unit)
- AC-015: Angenommen dasselbe Ziel · Wenn der 01.04. ist oder 90 kg erreicht sind · Dann steht kein
  „Läuft bald ab“ da (Unit)
- AC-016: Angenommen „3 × nur diese Woche“ (7 Tage) · Dann meldet es nie „Läuft bald ab“ (Unit)

### Bestätigen

**REQ-006 — Bestätigt ist bestätigt.** ✓ und „Alle bestätigen“ speichern den Schlüssel wie in
Zuhause in der eigenen Zeile von `notification_settings` (ADR-0017); die ist für die Person
synchronisiert, nicht je Gerät oder Adresse. Eine Bestätigung in Sport gilt darum nach dem Abgleich
auf jedem Gerät, und weil jede Mitteilung nur in einem Bereich steht, bleibt nirgends eine doppelte
stehen. Schlüssel: `goalreached:<id>:<Tag des Erreichens>`, `goalending:<id>:<letzter Tag>`. Offline:
offline lesend (✓ und „Alle bestätigen“ aus mit „Offline – …“-Hinweis).

- AC-017: Angenommen „Gewicht nachtragen?“ in Sport · Wenn Enrico ✓ wählt · Dann ist sie weg Und bleibt
  es auch nach erneutem Laden (e2e)
- AC-018: Angenommen der Schlüssel `weight:2027-01:2027-01-31` wurde schon früher in Zuhause bestätigt ·
  Dann zeigt Sport „Gewicht nachtragen?“ im Januar nicht (Unit)
- AC-019: Angenommen ein bestätigtes „Läuft bald ab“ · Dann kommt es bis zum letzten Tag des Ziels
  nicht wieder; ein bestätigtes „Ziel erreicht“ nicht innerhalb seiner 7 Tage (Unit)
- AC-020: Angenommen offline in Sport mit „Gewicht nachtragen?“ · Wenn ich die Glocke öffne · Dann
  steht die Mitteilung da Und ✓ und „Alle bestätigen“ sind aus mit Hinweis (e2e)

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico nicht erreichbar; Empfehlungen des Agenten, im
Vorschau-Test prüfen):

1. **„Gewicht nachtragen?“ nur noch in Sport** (Empfehlung des Auftrags): Gewicht ist ein
   Sport-Thema, und eine Mitteilung an zwei Glocken wäre eine doppelte. Ersetzt Spec 0133,
   Entscheidung 9, und den Ort von AC-021 (jetzt Sport).
2. **Zwei getrennte Funktionen in `core`**: `dueNotices` (Zuhause, ohne Gewicht) und `sportNotices`
   (Gewicht, Ziele) statt einer Funktion mit Bereichs-Filter. Sport rechnet so nichts aus Kalender und
   Aufgaben, Zuhause nichts aus Trainings. Sortieren und Herausfiltern der bestätigten teilen sie
   (`openNotices`).
3. **Keine eigene Speicherung je Adresse**: Bestätigungen liegen schon in der synchronisierten Zeile
   je Person (ADR-0017), beide Builds lesen sie aus ihrem Cache. Gleiches Schlüsselformat, darum gilt
   eine alte Bestätigung von „Gewicht nachtragen?“ aus Zuhause auch in Sport (AC-018).
4. **Ziele melden nur „abgeschlossen erreicht“**, nicht jeden erreichten Zeitraum eines laufenden
   Ziels: „3 × pro Woche“ jede Woche zu melden wäre Lärm; die Serie zeigt „Heute“ schon.
5. **„Ziel erreicht“ 7 Tage**, so lange wie „erreicht ✓“ auf „Heute“ steht (Spec 0138,
   Entscheidung 12). Schlüsseltag ist der Tag des Erreichens; Bestätigungen halten 14 Tage, länger als
   die Mitteilung steht.
6. **„Läuft bald ab“ in den letzten 7 Tagen, nur bei mindestens 28 Tagen Dauer**: ein Ziel für eine
   Woche liefe sonst ab dem ersten Tag ab. Schlüsseltag ist der letzte Tag des Ziels, so hält ✓ bis
   zum Ende.
7. **Nur eigene und gemeinsame Ziele**: Ziele anderer sind ihre Sache (Konzept Abschnitt 10, keine
   Rangfolge); ehemalige Mitglieder haben keine Glocke.
8. **Ein Tipp auf eine Ziel-Mitteilung öffnet die Seite „Ziele“**, nicht das Blatt des Ziels: dort
   steht es mit Balken und „Erreicht am …“; das Blatt ist zum Ändern da.
9. **Still während einer eigenen Reise, auch in Sport** (wie bisher für „Gewicht nachtragen?“, Spec
   0133): eine Regel für beide Glocken.
10. **Am Handy nur bei offenen Mitteilungen, am Desktop immer** – wie in Zuhause (Spec 0070, AC-043).
    Die Glocke steht auf den vier Seiten der Tab-Leiste, nicht auf Unterseiten (wie Zuhause).

## Daten

Gelesen (Cache): `weight_entries`, `body_profiles.weight_reminder`, `sport_goals`, `workouts`,
Reisen und Mitglieder, `notification_settings.acknowledged_notices`. Geschrieben nur über
`acknowledge_notices` (unverändert; das Schlüsselformat erlaubt die neuen Arten schon). Keine
Schema-Änderung, keine neuen personenbezogenen Daten.

## Umsetzung

- [x] 1. core: Tests rot, dann `sportNotices` mit Gewicht und Zielen, `dueNotices` ohne Gewicht,
      gemeinsames `openNotices`; Ziel `goals` → `/sport/ziele` (AC-004 bis AC-007, AC-009 bis AC-012,
      AC-014 bis AC-016, AC-018, AC-019)
- [x] 2. App: `useSportNotices`, `SportNoticeBell` aus derselben Glocke, im Kopf der vier Sport-Seiten
      und in der Seitenleiste; Zuhause ohne Gewicht; Text des Schalters (AC-001 bis AC-003, AC-008,
      AC-013, AC-017, AC-020)
- [x] 3. e2e `rundgang-sport-glocke-0141.spec.ts` (eigene Konfiguration, ohne Reset); 0133-e2e auf
      die Glocke in Sport umgestellt
- [x] 4. Glossar „Mitteilung“ um Sport ergänzt
- [x] 5. Selbsttest: Desktop und Handy (Playwright), iPhone-Simulator, hell und dunkel
- [x] Nachweis: `pnpm format && pnpm check` grün

## Nachweis

- Rot → grün: core `sport/notices.test.ts` rot (Modul `sport/notices` fehlt, `tmp/0141/core-red.txt`),
  AC-004/AC-007 zusätzlich gegen das alte `dueNotices` rot (Zuhause zeigte „Gewicht nachtragen?“,
  `tmp/0141/core-red-ac007.txt`) → 14 grün; `notices-0133.test.ts` auf `sportNotices` umgestellt, 8
  grün. Das e2e entstand nach der Verdrahtung der App und wurde nicht gegen den alten Stand rot
  gezeigt.
- `pnpm format && pnpm check` grün (core 3291, api 1383, ui 2358 Tests, Coverage gehalten).
- e2e mit eigener Konfiguration (`tmp/0141/pw.config.ts`, Zuhause 8920, Sport 8921, ohne Reset):
  `rundgang-sport-glocke-0141` 7/7 Handy und 7/7 Desktop, `rundgang-sport-koerper-0133` 13/13 (1
  übersprungen, Desktop-only). `rundgang-sport-0110` läuft nur mit den festen Ports der globalen
  Einrichtung (8790/8791) und wurde nicht ausgeführt.
- Selbsttest: Playwright Handy und Desktop, hell und dunkel (Heute mit Glocke „3“, Fenster
  „Mitteilungen“, Trainings, Fortschritt, Kalender mit „Zuhause“, Glocke und Avatar; Zuhause ohne
  Gewicht); iPhone-Simulator (iPhone 18 Pro Max, Safari) hell und dunkel: Glocke im Kopf, Fenster,
  Tipp auf „Läuft bald ab“ öffnet „Ziele“ mit „‹ Heute“. Keine Befunde.
- `/security-check` (security-auditor): keine Befunde.
- Testdaten „Sport0141“ und die Bestätigungen dazu wieder entfernt.
