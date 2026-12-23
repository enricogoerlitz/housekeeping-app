---
status: umgesetzt
datum: 2026-12-23
---

# 0230 — Sport: gemeinsam ohne Doppel

**Quelle:** Sport-Test „Zu zweit“ (`tmp/sport-3/test/zu-zweit.md`), Fehler 3, 4, 5 und 7, Lücke B. Enrico
hat am 23.12.2026 freie Hand gegeben. **Kritischer Pfad:** ja: Sync, Offline-Warteschlange, Migration,
Löschen.

## Ziel

Wer zusammen trainiert, landet in **einem** gemeinsamen Training, auch wenn beide es starten. Entstehen ohne Netz
doch zwei, sagt die App es, statt still etwas zu ändern. Was man mit dem Filter „Nadja“ einträgt, steht bei Nadja. Fällt die KI aus, sagt die App
das, statt den Text zu bemängeln. Löscht der andere ein offenes Training, erfährt man es, und Getipptes ist
nicht wortlos weg. Hat nur einer mitgeschrieben, lässt sich der andere am nächsten Tag nachtragen.

## Nicht-Ziele

- Trainings mit dem Termin verschieben, Rückgängig nach dem Löschen eines Termins (Fehler 1, 2, 6: 0229).
- Umbau der Offline-Warteschlange (0228). Hier nur, was ein ersetztes Training braucht.
- Offline ohne Termin starten (Lücke A), gemeinsam absagen (Lücke C).
- Doppelte Trainings zusammenlegen, von selbst oder auf Knopfdruck: siehe „Nicht gebaut“.

## Anforderungen

### Ein Training statt zwei (Fehler 3)

**REQ-001 — Starten öffnet das gemeinsame Training, das es schon gibt.** Gilt im Start-Blatt und bei
„Training hinzufügen“ am Termin mit „Gemeinsam“. Offline: offline vollständig (was das Gerät kennt).

- AC-001: Angenommen Nadja hat am Termin schon „Gemeinsam“ gestartet · Wenn Enrico dort dieselbe Sportart
  „Gemeinsam“ startet · Dann öffnet sich sein Teil ihres Trainings, nichts Neues entsteht Und ein Hinweis
  nennt sie
- AC-002: Angenommen Enricos Start-Blatt ist offen, „Neuer Termin“ gewählt, und Nadja startet inzwischen
  gemeinsam · Wenn Enrico startet · Dann öffnet sich ihr gemeinsames Training und kein zweiter Termin entsteht
- AC-003: Angenommen das vorhandene hat eine andere Sportart, einen anderen Termin oder Tag, oder ich bin
  nicht dabei · Wenn ich „Gemeinsam“ starte · Dann entsteht ein neues

**REQ-002 — Zwei gemeinsame Trainings an einem Termin stehen ehrlich da.** Offline: offline vollständig.

- AC-004: Angenommen beide haben ohne Netz am selben Termin gemeinsam gestartet · Wenn abgeglichen ist · Dann steht auf
  der Trainingsseite und in „Heute“ leise „Es gibt zwei gemeinsame Trainings an diesem Termin · das andere öffnen“ Und
  ein Tipp öffnet das andere
- AC-005: Angenommen dieselben zwei · Dann ändert die App nichts von selbst: alle Sätze stehen, wo sie eingetragen wurden
  Und die Zeile fehlt bei nur einem Paar, bei anderer Sportart oder anderem Termin

### Der Filter gilt für die ganze Seite (Fehler 4)

**REQ-003 — Mit „Nadja“ im Filter gehört jedes Feld Nadja.** Name, Tag, Sportart, Dauer, Notiz, Termin,
Strecke, Routen, Bilder und „Nicht gespeichert“. In einem gemeinsamen Training nennen die Blätter für Dauer und
Notiz immer die Person. Offline: offline vollständig.

- AC-013: Angenommen Enricos Seite mit Filter „Nadja“ · Wenn er Dauer 45 und eine Notiz speichert · Dann stehen
  sie in Nadjas Training, in Enricos nicht Und die Blätter heißen „Dauer · Nadja“ und „Notiz zum Training · Nadja“
- AC-014: Angenommen ein Blatt (Dauer, Notiz, Tag), eine Strecken-Zelle oder eine Route für Nadja ist offen · Wenn sich der
  Filter ändert oder ihr Training verschwindet · Dann geht nie etwas in Enricos Training: Der Wert geht zu der Person,
  für die das Blatt geöffnet wurde, oder das Blatt schließt mit dem Hinweis aus REQ-005

### Mitschrift (Fehler 5)

**REQ-004 — „Nicht verstanden“ nur, wenn die KI geantwortet hat.** Offline: nur online (KI).

- AC-015: Angenommen kein Netz, Zeitlimit, Ablehnung oder Serverfehler · Wenn ich ausfülle · Dann steht „Die KI ist
  gerade nicht erreichbar – dein Text bleibt hier.“ Und der Text bleibt im Feld
- AC-016: Angenommen die KI antwortet, findet aber nichts · Dann steht wie bisher „„…“ nicht verstanden – schreib …“

### Der andere löscht (Fehler 7)

**REQ-005 — Ein Hinweis sagt, wer was gelöscht hat.** Offline: offline lesend (kommt mit dem Abgleich).

- AC-017: Angenommen Nadjas Trainingsseite oder „Im Studio“ ist offen · Wenn Enrico das Training löscht · Dann
  verlässt sie die Seite Und liest „Enrico hat „S3Z Push“ gelöscht“
- AC-018: Angenommen dazu ist ein Blatt mit getippten Werten offen, am eigenen Training oder an dem des anderen ·
  Dann fragt ein Fenster, das die Werte nennt, mit „Zurückholen und speichern“ und „Verwerfen“ Und das erste holt
  das Training zurück und trägt die Werte ein
- AC-019: Angenommen ich habe es auf meinem anderen Gerät gelöscht oder der Server weiß es nicht · Dann nennt der
  Hinweis niemanden falsch
- AC-020: Angenommen ich lösche selbst auf diesem Gerät · Dann erscheint nur der bisherige Hinweis mit „Rückgängig“

### Nachtragen (Lücke B)

**REQ-006 — Den anderen an einem vergangenen Tag dazunehmen, auf einen vergangenen Tag kopieren.** Offline:
offline vollständig.

- AC-021: Angenommen mein Training von gestern ohne Nadja · Wenn ich ⋯ › „Nadja dazunehmen“ wähle · Dann hat sie es
  gestern, Sätze offen mit ihren Werten von davor (nicht von danach)
- AC-022: Angenommen ein Training vom 20.12. · Wenn ich „Für mich kopieren“ wähle · Dann kann ich auch diesen Tag
  oder einen anderen vergangenen Tag wählen
- AC-023: Angenommen ein Ehemaliger oder jemand außerhalb des Haushalts · Dann geht beides nicht

### Zwei Tage in einem Paar (aus Spec 0229)

**REQ-007 — Steht das Training des anderen an einem anderen Tag, gehört es nicht auf diese Seite.** Einer hat trainiert, der
Plan des anderen ist mit dem Termin umgezogen. Offline: offline vollständig.

- AC-025: Angenommen Enricos Training vom Montag, Nadjas steht am Mittwoch · Wenn er in der Mitschrift „Nadja: …“
  einträgt · Dann sagt die App „Nadjas Training ist am Mi 30.12. – trag es dort ein“ Und nichts ist eingetragen
- AC-026: Angenommen dieselben zwei · Dann hat Nadja auf Enricos Seite keine Tabelle und keinen Filter Und eine Zeile
  „Nadjas Training ist am Mi 30.12. · öffnen“ führt hin
- AC-027: Angenommen Enrico tippt gerade einen Satz für Nadja, und ihr Plan zieht auf einen anderen Tag · Dann schließt das Blatt,
  und ein Fenster nennt die Werte und bietet „Training öffnen“ an

## Entscheidungen

1. **Kein automatisches Zusammenlegen** (Audit zu PR 569, 23.12.2026). Ein sichtbares Doppel ist besser als ein
   verlorener Satz, und dass beide ohne Netz im selben Moment starten, ist selten. Gründe unter „Nicht gebaut“.
2. Vor „Gemeinsam“ gleicht das Gerät mit Netz einmal ab und wartet dafür höchstens 2,5 Sekunden. Ein eben entstandenes
   Training wird so gefunden. Starten beide im selben Augenblick, bleibt eine Lücke: Dann gilt REQ-002.
3. „Neuer Termin“ zählt nur, was seit dem Öffnen des Blatts dazukam. Wer ein vorhandenes sah und trotzdem „Neuer Termin“
   wählt, will ein zweites.
4. Die Zeile erscheint auch, wenn eine Person bewusst zwei gemeinsame Trainings am Termin angelegt hat: Sie stimmt auch dann.
   In „Heute“ steht sie einmal unter den Zeilen.
5. In „Alle“ gelten die Felder oben weiter für das Training der Seite; die Blätter nennen dessen Person.
6. Im gemeinsamen Training nennt auch die Rückfrage beim Löschen die Person („„Push“ von Enrico löschen?“), denn ⋯ gilt für
   das Training der Seite. Mit Filter steht über den Feldern „Angaben von Nadja“.
7. **Wer gelöscht hat, braucht die Datenbank:** Das Gerät kann nicht unterscheiden, ob es die andere Person war oder das
   eigene zweite Gerät. Gespeichert wird es nur für Trainings und nur, solange die Person im Haushalt ist.
8. „Dazunehmen“ an vergangenen Tagen steht im ⋯ der Trainingsseite, nicht als Knopf am Termin. Ersetzt Spec 0151, AC-004
   (nur der Teil „an einem Training von gestern nicht“) und Entscheidung 3.
9. **Ein Paar auf zwei Tagen** bleibt verbunden (Verlauf, „Nächstes Mal planen“), wird aber nicht gemeinsam eingetragen: Was
   man auf der Seite vom Montag für Nadja einträgt, landete sonst als Plan am Mittwoch.
10. Ohne Termin gestartet (Spec 0229, REQ-006) zählen Tag und Sportart; die Zeile sagt dann „an diesem Tag“.
11. **Grenzen:** Verbinden zwei im selben Moment ihre schon vorhandenen eigenen Trainings, sind sie danach nicht verbunden; ein
    zweites „dazunehmen“ hilft. Was in einer Strecken-Zelle gerade getippt wird, ist weg, wenn der andere das Training
    löscht (der Hinweis kommt).

## Nicht gebaut: doppelte Trainings zusammenlegen

Gebaut, geprüft und wieder herausgenommen. Der Code liegt auf dem lokalen Zweig `park/0230-doppel` (Regeln in
`doubles.ts`, `engine-doubles.ts`, Funktion `merge_double_trainings`). Das Audit hat die Punkte F1 bis F5, F7 und F9 dafür
genannt; diese vier Folgen hat es nachgestellt, und ein späterer Versuch muss sie zuerst lösen:

- **Eintrag ohne bekannten Stand** (`base: null`, `engine-doubles.ts`, `moveEntry`): Beim Umziehen gilt er wie ein Eintrag
  einer alten App, und abgehakte Sätze fallen still weg.
- **Die laufende App v2026.12.19** verwirft ihren wartenden Eintrag, wenn das Training inzwischen ersetzt wurde: 4 von 4
  Sätzen weg. Die Regel hilft erst, wenn keine alte App mehr läuft (`min_app_version`).
- **Zusammen mit Spec 0229** wird das ersetzte Training wieder angelegt.
- **Zwei echte Einheiten** am selben Termin wurden zu einer, ohne Weg zurück. Es braucht die Zustimmung der Person oder
  ein „Rückgängig“.

## Daten

Migration `20261223071000`, nur Ergänzungen: Spalte `deleted_records.deleted_by` (Mitglieds-ID), gefüllt nur für
`workouts`, geleert, sobald die Person den Haushalt verlässt oder ihr Konto löscht (Trigger auf `household_members`), sonst
nach 30 Tagen mit dem Grabstein weg. `sync_pull` liefert sie als `deletedBy`. Das Gerät hält sie nur, solange die App läuft;
Cache-Form unverändert.

## Risiken

| Risiko                                            | Gegenmaßnahme                                                        | Test                                       |
| ------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------ |
| Eingabe landet bei der falschen Person            | Blätter und Zellen gehören dem Training, für das sie geöffnet wurden | zwei Browser (Tag, Dauer, Satz)            |
| Zwei Paare: jemand trägt ins falsche ein          | Zeile auf Seite und „Heute“, nichts ändert sich von selbst           | `commands-shared-0230` AC-005, core AC-004 |
| Name von jemandem, der nicht mehr im Haushalt ist | `deleted_by` wird beim Verlassen und mit dem Konto geleert           | pgTAP `training_deleted_by` F8             |
| Fremder Haushalt, abgemeldet                      | RLS der Grabsteine unverändert, Spalte nur lesbar                    | pgTAP `training_deleted_by`                |
| Hinweis nennt die falsche Person                  | nur, was der Server weiß; sonst ohne Namen                           | pgTAP, `workout-labels.test.ts` AC-019     |
| Alte App oder alte Datenbank                      | Feld ist auf beiden Seiten optional                                  | `transport.ts` (Zod, optional)             |
| Langsames Netz hält das Starten auf               | höchstens 2,5 s                                                      | –                                          |

**Sicherheits-Check (`/security-check`, 23.12.2026, nach dem Umbau):** keine Befunde. Geprüft: `record_deletion` und
`forget_deleted_by` sind `security definer` mit leerem `search_path` und als Trigger-Funktionen nicht aufrufbar; keine neue
Funktion für Clients; `sync_pull` liest weiter unter RLS; Getipptes nur als Text im Fenster; keine Zeilen im Protokoll.

## Umsetzung

- [x] 1. Core: vorhandenes gemeinsames Training finden, zweites nennen (AC-001 bis AC-005)
- [x] 2. Migration und pgTAP (AC-017, AC-019)
- [x] 3. Start-Blatt, „Training hinzufügen“, Zeile auf Seite und „Heute“ (AC-001 bis AC-005)
- [x] 4. Filter, Mitschrift, Hinweise beim Löschen (AC-013 bis AC-020)
- [x] 5. Nachtragen (AC-021 bis AC-023)
- [x] 6. Paar auf zwei Tagen (AC-025 bis AC-027)
- [x] 7. Automatisches Zusammenlegen herausgenommen
- [x] Nachweis: `pnpm format:check && pnpm check`, pgTAP, zwei Browser und Desktop

## Nachweis

- **Rot zuerst** (`tmp/sport-3/fix-0230/red/`): vergangener Tag, Paar auf zwei Tagen, Start ohne Termin, pgTAP
  `training_deleted_by` 12 von 14; danach grün.
- **Zwei Browser** (Enrico WebKit iPhone 15 oder Desktop, Nadja Chromium Pixel 7, hell und dunkel):
  offenes Blatt, der andere startet: ein Paar 4/4. Gleicher Moment 3/3 und beide ohne Netz 2/2: **zwei Paare**, alle Sätze da,
  die Zeile auf beiden Geräten und in „Heute“, der Link führt hin.
  Tag-Blatt für Nadja offen, sie löscht: 2/2 geschlossen, Enricos Training unverändert. Paar auf zwei Tagen 2/2.
  Dauer-Blatt 2/2, „Im Studio“ 2/2, Filter 1/1, KI-Ausfall 1/1, getippte Sätze zurückgeholt 1/1, nachtragen 1/1 (die letzten vier
  vor dem Umbau schon 3/3).
- pgTAP: neu `training_deleted_by` 14/14, dazu `workouts` grün. In der geteilten lokalen Datenbank ist die frühere Fassung der Migration
  entfernt, die neue einzeln eingespielt; von null an beweist sie CI.
- Nicht im Browser geprüft: „Training hinzufügen“ am Termin in Zuhause, „Neuer Termin“ (nur Test), Start ohne Termin auf beiden Seiten
  (nur Test), drei Personen, iPhone-Simulator, die alte App nach dem Umbau.
