---
status: umgesetzt
datum: 2026-12-23
---

# 0213 — Aufgaben und Kalender aus Review 14

**Quelle:** UX-Review 14, Befunde A14-02 (`android-chrome.md`), D14-01, D14-03, D14-05
(`desktop.md`), L14-01, L14-09, L14-13 (`alltag.md`), Z14-01, Z14-03 (`zwei-personen.md`),
Y14-01, Y14-03, Y14-06 (`barrierefreiheit.md`), C14-04 (`code.md`), A14-04 (`android-chrome.md`).
Enrico hat alle Befunde freigegeben. **Kritischer Pfad:** nein. Kein neuer Schreib- oder Leseweg,
keine Migration; die Abhak-Liste nutzt die Prüfung, die das Aufgabenfenster seit Spec 0211 schon
nutzt.

## Ziel

Eine Aufgabe, die eine Reise verschoben hat, steht an genau einem Tag, und alle Stellen nennen
denselben: Kalender, Haushalt, Fenster, Übersicht und der Grund. Löscht die Partnerin eine offene
Aufgabe, sagt die App es und nennt, was noch nicht gespeichert war; das erste „Zurück“ verlässt den
Haushalt. Kleinere Stellen rund um „Abwechselnd mit Durchgängen“, Zähler, Vorlesetexte und
Fehlermeldungen werden verständlich.

## Nicht-Ziele

- Keine Änderung an den Regeln, wohin eine Reise einen Termin schiebt (Spec 0026, Spec 0196,
  REQ-007, Spec 0211, REQ-002/REQ-003): Liste und Fenster rechnen schon richtig, der Kalender
  folgt ihnen.
- Der KI-Agent liest weiter `next_due_on` ohne Reisen (Paket 0214, offener Punkt).
- Ein gelöschtes Objekt in der Übersicht, im Kalender und hinter der Glocke: unverändert (dort hat
  das Fenster keinen eigenen Eintrag im Verlauf; Z14-01 ist nur in „Haushalt“ belegt).

## Anforderungen

### Ein Termin überall

**REQ-001 — Eine Quelle für „wann ist sie fällig“ (A14-02, D14-01, L14-01).** Ob eine Aufgabe
heute offen im Kalender steht, folgt aus dem Zähltag nach Reisen (`choreDueOn`), wie in Liste,
Fenster und „Zu tun“. War der gespeicherte Termin ein Reisetag und die Person ist heute wieder da,
steht die Aufgabe nicht heute im Kalender, sondern nur an dem Tag, den Fenster und Liste nennen,
mit demselben Grund. Quelle: A14-02, D14-01, L14-01; Rest von Spec 0211, REQ-002. Offline:
offline lesend.

- AC-001: Angenommen „Bad putzen“ ist wöchentlich dienstags für Enrico, am Di 22.12. fällig, Enrico
  war am Di 22.12. auf Reise, heute ist Mi 23.12. · Dann steht sie im Kalender nicht am Mi 23.12.,
  sondern am Di 29.12. Und das Fenster sagt „Nächstes Mal Di 29.12.“ Und „Zu tun“ führt sie heute
  nicht Und Haushalt führt sie unter „Alle“ mit „Di 29.12. · verschoben von Di 22.12. (Enrico auf
  Reise)“
- AC-002: Angenommen dazu ist Enrico 28.–31.12. und 3.–9.1. auf Reise · Dann steht sie im Kalender
  nur am Di 12.1.2027 Und der Kalender nennt denselben Grund wie das Fenster: „Verschoben von Di
  22.12.: Enrico ist auf Reise bis Sa 9.1.2027“
- AC-003: Angenommen sie hat zwei feste Wochentage (Di und Mi) und Enrico war nur am Di 22.12. auf
  Reise · Dann ist sie heute (Mi 23.12.) offen, im Kalender, in „Zu tun“ und im Fenster
  („heute, nach der Reise“)
- AC-004: Angenommen Spec 0211, AC-007 bis AC-009 · Dann bleibt alles wie dort (Regressionsschutz)

### Zwei Personen

**REQ-002 — Gelöscht, während das Fenster offen ist (Z14-01).** Löscht jemand anderes die offene
Aufgabe, schließt ihr Fenster mit dem Hinweis „„Dach“ gibt es nicht mehr“; war im Formular etwas
geändert, nennt er es: „… Nicht gespeichert: „Dach und Rinne““ (geänderter Titel) bzw. „… Deine
Änderungen sind nicht gespeichert“. Der Fenster-Eintrag geht aus dem Verlauf wie bei ✕; am Desktop
bleibt der Fokus auf der Seite. Quelle: Z14-01, Muster von Spec 0207, REQ-013/REQ-014. Offline:
offline lesend (das Löschen kommt über den Sync).

- AC-005: Angenommen ich habe „Dach“ offen und nichts geändert · Wenn Nadja sie löscht · Dann lese
  ich „„Dach“ gibt es nicht mehr“ Und ein „Zurück“ führt zur vorigen Seite
- AC-006: Angenommen ich habe den Titel auf „Dach und Rinne“ geändert · Wenn Nadja sie löscht ·
  Dann lese ich „„Dach“ gibt es nicht mehr. Nicht gespeichert: „Dach und Rinne““
- AC-007: Angenommen ich habe nur den Rhythmus geändert · Dann „… Deine Änderungen sind nicht
  gespeichert“
- AC-008: Angenommen ich lösche sie selbst · Dann bleibt es bei „„Dach“ gelöscht“ (kein zweiter
  Hinweis)

**REQ-003 — Inzwischen gebucht: eine Regel (C14-04, Y14-06).** Die Abhak-Liste („Anstehend“, „Zu
tun“, Kalender) merkt sich beim Tippen die Buchungen der Aufgabe und bucht über dieselbe Prüfung
wie das Fenster (`seenEntryIds`, Spec 0211, REQ-001). Der Hinweis „Gerade erledigt · von Nadja
(hh:mm)“ im Fenster wird vorgelesen. Quelle: C14-04, Y14-06. Offline: nur online (Buchung).

- AC-009: Angenommen ich tippe „Blumen“ ab und Nadja überspringt sie, bevor meine Liste bucht · Dann
  bucht meine Liste nichts Und ich lese „Gerade übersprungen · von Nadja (hh:mm)“
- AC-010: Angenommen nur das Datum wurde inzwischen von Hand verschoben · Dann bucht die Liste wie
  das Fenster
- AC-011: Angenommen Nadja hakt ab, während mein Fenster offen ist · Dann sagt der Screenreader
  „Gerade erledigt · von Nadja (hh:mm)“

### Abwechselnd mit Durchgängen

**REQ-004 — Die Zusammenfassung beginnt bei der Person, die dran ist (Z14-03).** „Wie oft
hintereinander“ und der Satz darunter beginnen bei „Als Nächstes dran“. Quelle: Z14-03. Offline:
offline lesend.

- AC-012: Angenommen „Als Nächstes dran: Enrico“, Nadja 1×, Enrico 2× · Dann lautet der Satz
  „Enrico 2×, dann Nadja 1×, dann wieder von vorn.“ Und der Zähler von Enrico steht oben
- AC-013: Angenommen drei Personen Enrico, Nadja, Ole und Nadja ist dran · Dann „Nadja …, dann
  Ole …, dann Enrico …“ (Reihenfolge der Runde bleibt)

**REQ-005 — „1 von 2×“ (L14-13).** Neben dem Bild steht „1 von 2×“ statt „1 von 2“, damit man es
als Durchgang liest. Vorgelesen bleibt „dran: Enrico (1 von 2)“ (Spec 0206, AC-015). Quelle:
L14-13. Offline: offline vollständig.

- AC-014: Angenommen Enrico 2× ist dran, Verlauf leer · Dann steht neben dem Bild „1 von 2×“

**REQ-006 — Am Desktop bleibt die Aufgabe rechts offen (D14-03).** „Erledigt“, „Überspringen“ und
„Später“ in der Ansicht rechts von „Alle“ lassen sie offen und zeigen den neuen Stand; der Hinweis
mit „Rückgängig“ kommt wie bisher. Im Fenster (Telefon) schließt es wie bisher. Quelle: D14-03.
Offline: nur online.

- AC-015: Angenommen „Bad“ rechts mit „dran: Enrico (1 von 2)“ · Wenn ich „Erledigt“ klicke · Dann
  bleibt die Ansicht offen Und zeigt „dran: Enrico (2 von 2)“ Und kein „Gerade erledigt“ für meine
  eigene Buchung

### Bedienung und Vorlesen

**REQ-007 — Zähler behalten den Fokus und sagen den Wert (D14-05, Y14-03).** Sperrt ein Tipp auf
„mehr“ oder „weniger“ den Knopf an der Grenze, geht der Fokus auf den anderen Knopf; der neue Wert
wird angesagt („Enrico 3×“). Die Knöpfe der Durchgänge heißen wie die sichtbare Zeile: „Enrico
mehr“, „Enrico weniger“. Quelle: D14-05, Y14-03. Offline: offline vollständig.

- AC-016: Angenommen der Fokus steht auf „Enrico weniger“ bei 2× · Wenn ich Enter drücke · Dann
  steht 1× Und der Fokus auf „Enrico mehr“ Und angesagt wird „Enrico 1×“
- AC-017: Angenommen der Cursor steht in einem Textfeld und ich tippe „+“ · Dann bleibt der Cursor
  im Feld (Spec 0176, REQ-001)

**REQ-008 — „Zu tun“ liest eine Aufgabe wie Haushalt (Y14-01).** Die Zeile einer Aufgabe auf der
Übersicht heißt für den Screenreader wie in Haushalt: Titel, Rhythmus, Fälligkeit, Gründe, „dran:
Enrico (1 von 2)“, „Details“. Quelle: Y14-01; Spec 0206, REQ-004. Offline: offline vollständig.

- AC-018: Angenommen „Bad“ wöchentlich Mi, heute, Enrico 2× dran · Dann heißt die Zeile „Bad,
  wöchentlich Mi, heute, dran: Enrico (1 von 2), Details“

**REQ-009 — Vertretung mit Datum (L14-09).** Die Zeile einer Vertretung nennt den Tag: „Mi 30.12.
· Nadja vertritt Enrico (auf Reise bis Do 31.12.)“. Das Fenster bleibt bei „Nadja vertritt Enrico:
auf Reise bis Do 31.12.“. Quelle: L14-09. Offline: offline vollständig.

- AC-019: Angenommen Enrico ist dran und 7.–13.12. auf Reise, die Aufgabe ist Fr 11.12. · Dann sagt
  die Zeile „Fr 11.12. · Nadja vertritt Enrico (auf Reise bis So 13.12.)“

**REQ-010 — „Anlegen“ zeigt die Meldung (A14-04).** Scheitert „Anlegen“ oder „Speichern“ an „Wähle
mindestens einen Tag.“, rückt das Fenster die Meldung ins Bild und sie wird angesagt. Quelle:
A14-04. Offline: offline lesend.

- AC-020: Angenommen „Wöchentlich“ ohne Tag, nach unten gescrollt · Wenn ich „Anlegen“ tippe · Dann
  steht „Wähle mindestens einen Tag.“ im sichtbaren Bereich

## Entscheidungen

1. REQ-001: Die eine Quelle ist `choreDueOn` (gespeicherter Termin, an Reisen vorbei). Der Kalender
   hatte für „heute offen“ den gespeicherten Termin genommen und danach von heute aus
   weitergerechnet; jetzt nimmt er denselben Zähltag wie `choreDueState`. Für flexible Aufgaben
   ändert sich nichts (ihr Zähltag ist der erste freie Tag ab dem gespeicherten Termin).
2. REQ-001: Die Zeitform des Grundes bleibt („ist auf Reise bis Sa 9.1.“ für eine Reise, die noch
   kommt); der falsche Grund am heutigen Tag verschwindet mit dem doppelten Eintrag.
3. REQ-002: Wie Spec 0207, Entscheidung 7: Der Hinweis nennt das Getippte, statt das Fenster offen
   zu halten; eine gelöschte Aufgabe könnte nichts speichern. Nur der Titel ist freier Text und wird
   wörtlich genannt; andere Änderungen nennt der Satz allgemein.
4. REQ-003 ersetzt die eigene Prüfung der Abhak-Liste (Stand beim Tippen: Termin, Zuletzt, dran,
   letzte Buchung). Ein von Hand verschobenes Datum lehnt nicht mehr ab (AC-010), wie im Fenster.
   Die Server-Prüfung (`complete_chore`, Spec 0011, AC-031) bleibt.
5. REQ-005: „1 von 2×“ nur neben dem Bild; Fenstertext und Vorlesetext bleiben bei „(1 von 2)“
   (Spec 0206, AC-015 unverändert).
6. REQ-006: Alle drei Buchungen lassen die Ansicht rechts offen, damit sich die Ansicht nicht je
   Knopf anders verhält. Die eigene Buchung zählt als gesehen (kein „Gerade erledigt“).
7. REQ-007: Fokus und Ansage im gemeinsamen `Stepper` von `packages/ui`, damit jeder Zähler es hat.
   Der Fokus wechselt nur, wenn der gedrückte Knopf ihn hatte; ein Tipp mit Cursor im Textfeld
   lässt den Cursor, wo er ist.
8. REQ-009: Der Tag steht vorn wie bei den anderen Gründen in Zeilen („Sa 12.12. · verschoben von
   …“), das Reiseende bleibt in Klammern.

## Daten

Keine Schemaänderung. Gelesen: `chores`, `chore_events`, `trips`, `members` aus dem Cache.
Geschrieben wie bisher über `complete_chore` bzw. die Zeile `chores`.

## Umsetzung

- [x] 1. core: Kalender „heute offen“ aus `choreDueOn` (AC-001 bis AC-004)
- [x] 2. core: `choreGoneMessage` (AC-005 bis AC-008); app: Haushalt meldet und schließt wie ✕
- [x] 3. app: Abhak-Liste mit `seenEntryIds`, Hinweis „Gerade erledigt“ angesagt (AC-009 bis
      AC-011)
- [x] 4. core: `turnsSummary` und Reihenfolge ab „Als Nächstes dran“ (AC-012, AC-013); app: „1 von
      2×“ (AC-014)
- [x] 5. app: Ansicht rechts bleibt offen (AC-015)
- [x] 6. ui: `Stepper` Fokus und Ansage; app: Namen der Durchgänge (AC-016, AC-017)
- [x] 7. ui: `CheckRow` mit eigenem Namen; app: „Zu tun“-Zeile (AC-018)
- [x] 8. core: Vertretung mit Tag (AC-019)
- [x] 9. app: Meldung „Wähle mindestens einen Tag.“ samt Wochentagen ins Bild (AC-020)
- [x] Nachweis: `pnpm format:check && pnpm check` grün, Playwright Telefon und Desktop, hell und
      dunkel, zwei Personen

### Nachweis

- Rot zuerst: `tmp/ux-review-14/fix-0213/red/core.log` (9 von 11 rot: AC-001, AC-002 – der
  Kalender legte die Aufgabe zusätzlich auf Mi 23.12. –, AC-005 bis AC-007, AC-012, AC-013,
  AC-019; AC-003 war schon grün und sichert den Fall „heute machbar“), `red/ui.log` (AC-016 Fokus
  und Ansage, AC-018 Name der Zeile rot; AC-017 grün als Schutz).
- Grün: `packages/core/src/chore-review-14.test.ts`, `packages/ui/src/stepper.test.tsx`,
  `packages/ui/src/lists.test.tsx`; Spec 0211 (AC-007 bis AC-012) und 0206 unverändert grün; der
  Test zur Vertretung in `chore-reasons.test.ts` erwartet die Zeile mit Tag (REQ-009).
  `pnpm format:check && pnpm check` grün.
- Playwright gegen den eigenen Dev-Server (Haushalt „Test“, Daten `F0213 …`, danach gelöscht):

| Befund               | Stand   | Läufe | Beleg                                                                                                                                                   |
| -------------------- | ------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A14-02/D14-01/L14-01 | behoben | 3/3   | `s1` Desktop hell, iPhone dunkel, Pixel: Kalender nicht heute, nur Di 29.12. bzw. mit drei Reisen nur Di 12.1.2027; Fenster, „Alle“, Grund gleich       |
| Z14-01               | behoben | 3/3   | `s2` iPhone (mit Getipptem), Pixel, Desktop: Hinweis, ein Zurück → Übersicht; Desktop-Fokus auf „Haushalt“; `s4` eigenes Löschen nur „… gelöscht“       |
| Z14-03               | behoben | 3/3   | `s5`: Satz und Zähler beginnen bei „Als Nächstes dran“                                                                                                  |
| D14-03               | behoben | 2/2   | `s3` Chromium hell, WebKit dunkel: Ansicht bleibt, „2 von 2“, kein „Gerade erledigt“                                                                    |
| D14-05/Y14-03        | behoben | 3/3   | `s5`: Fokus auf „Enrico (Test) mehr“ bzw. „Wochen mehr“, angesagt „Enrico (Test) 1×“                                                                    |
| Y14-01               | behoben | 3/3   | `s5`: „F0213 Dach, wöchentlich Mi, heute, dran: Enrico (Test) (1 von 2), Details“                                                                       |
| Y14-06               | behoben | 2/2   | `s3`: Nadja hakt ab → angesagt „Gerade erledigt · von Nadja (Test) (hh:mm)“                                                                             |
| L14-09               | behoben | 2/2   | `s6`: „Mi 30.12. · Nadja (Test) vertritt Enrico (Test) (auf Reise bis Do 31.12.)“                                                                       |
| L14-13               | behoben | 3/3   | `s3`, `s5`: „1 von 2×“ neben dem Bild                                                                                                                   |
| C14-04               | behoben | 2/2   | `s6`: Nadja überspringt/erledigt, Enrico hakt gleichzeitig ab → „Gerade übersprungen · von Nadja“ bzw. „Nadja war schneller“, nur ein Eintrag in der DB |
| A14-04               | behoben | 3/3   | `s5` Desktop, Pixel dunkel, iPhone: Meldung und Wochentage im Bild                                                                                      |

- Offen: Der KI-Agent liest `next_due_on` ohne Reisen und nennt eine verschobene Aufgabe am
  gespeicherten Tag (D14-01, Nebenbefund) – gehört zum KI-Agent (Paket 0214).
