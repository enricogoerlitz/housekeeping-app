---
status: umgesetzt
datum: 2026-12-23
---

# 0218 — Kalender und Aufgaben aus Review 15

**Quelle:** Review 15, Befunde L15-01, L15-02 (= A15-03 = Z15-03), L15-03, L15-05, L15-07, L15-08,
L15-09, L15-12 (`tmp/ux-review-15/alltag.md`, `android-chrome.md`, `zwei-personen.md`), Y15-03,
Y15-05, Y15-06 (`barrierefreiheit.md`), C15-02 (`code.md`). Enrico hat alle „sollte“ und
„nice-to-have“ freigegeben; Fragen ohne kritischen Pfad entscheide ich selbst. **Kritischer Pfad:**
ja, Löschen: „Rückgängig“ nach dem Entfernen eines Eintrags und nach dem Löschen einer Reise
(REQ-002); „Auf die Liste“ im Eintrag schreibt Beiträge mit Bezug zum Eintrag (REQ-001). RLS,
Migrationen und die Offline-Warteschlange bleiben unverändert.

## Ziel

Was man aus dem Fenster eines Kalendereintrags auf die Liste setzt, gehört zu diesem Eintrag und
geht mit ihm. Wer einen Eintrag entfernt oder eine Reise löscht, kann es mit „Rückgängig“
zurücknehmen. Löschfragen nennen, was mitgeht, auch Kommentare und geplante Besuche. Die Meldung
nach dem Speichern einer Reise nennt jede Vertretung an den Reisetagen. Zahlen und Wörter passen zur
Liste darunter, und ein Screenreader hört, wer eine Aufgabe macht, welcher Tag zu welchem Knopf
gehört und wie viele Portionen eingestellt sind.

## Nicht-Ziele

- Tastatur und Fenster (0217), KI-Agent (0216), Haushalt und Start (0219), Einkauf und Desktop (0220).
- Kein Raster mit `role=grid` im Kalender (Y15-06): die Namen der Knöpfe und Zeilen nennen Tag und
  Tageszeit, das genügt (Entscheidung 7).
- Keine e2e-Tests (Auftrag bis zum Release). Kein Simulator in diesem Paket. Sport bleibt unberührt.

## Anforderungen

### Kalender

**REQ-001 — „Auf die Liste“ im Eintrag gehört zum Eintrag.** Der Vorratscheck aus dem Fenster eines
geplanten Rezepts legt die Zutaten als Beiträge dieses Eintrags an: Herkunft mit Tag („Nudeln
(Mi)“), beim Entfernen bietet die Frage „Zutaten auch von der Liste nehmen“, beim Verschieben
wandert der Tag mit, wie bei „Aus Kalender“. Steht der Eintrag schon auf der Liste, ersetzt ein
zweites „Auf die Liste“ seine Beiträge (Spec 0031, REQ-027), statt sie zu verdoppeln. Quelle: L15-01.
Offline: nur online wie bisher.

- AC-001: Angenommen „Nudeln“ ist am Mi geplant · Wenn ich im Fenster des Eintrags „Auf die Liste“
  und „Übernehmen“ tippe · Dann tragen die Beiträge die Id des Eintrags und die Herkunft „Nudeln (Mi)“
- AC-002: Angenommen dasselbe zweimal · Dann steht jede Zutat einmal mit der Menge des Eintrags da
  Und der zweite Vorratscheck sagt bei ihnen nicht „schon auf der Liste: …, kommt dazu“
- AC-003: Angenommen die Rezeptseite · Wenn ich dort „Auf die Liste“ nutze · Dann bleibt die
  Herkunft ohne Tag (Spec 0106, REQ-003 unverändert)

**REQ-002 — „Rückgängig“ nach dem Entfernen und Löschen.** Nach dem Entfernen eines Eintrags (auch
mit Resten oder Zutaten) und nach dem Löschen einer Reise oder eines Urlaubs (auch mit Packliste)
steht der Hinweis mit „Rückgängig“; es bringt alles zurück, was mitging. Quelle: L15-02, A15-03,
Z15-03 (Spec 0172 REQ-002, Spec 0215 AC-023). Offline: nur online; „Rückgängig“ offline sagt es.

- AC-004: Angenommen ein Gericht mit Resten · Wenn ich es entferne · Dann steht „„…“ entfernt“ mit
  „Rückgängig“ Und „Rückgängig“ bringt Gericht und Reste zurück
- AC-005: Angenommen ein Gericht mit Zutaten auf der Liste · Wenn ich es mit „Zutaten auch von der
  Liste nehmen“ entferne und „Rückgängig“ tippe · Dann sind Eintrag und Beiträge wieder da
- AC-006: Angenommen eine Reise mit Packliste · Wenn ich sie lösche und „Rückgängig“ tippe · Dann
  sind Reise, Mitreisende und Packliste wieder da

**REQ-003 — Ein Restaurant oder eine Aktivität löschen nennt die Folgen.** Die Frage vor dem Löschen
eines Restaurants oder einer Aktivität nennt wie beim Rezept, welche geplanten Einträge entfallen,
welche als Text bleiben und welche Bewertungen und Kommentare mitgehen. Wird es aus dem Fenster
eines seiner Einträge heraus gelöscht und der Eintrag geht mit, schließt sich das Fenster ohne den
Hinweis „wurde gelöscht. Dein Text bleibt hier …“. Quelle: L15-03. Offline: nur online wie bisher.

- AC-007: Angenommen „Trattoria“ ist am Mo geplant · Wenn ich ⋯ › Löschen tippe · Dann sagt die
  Frage „1 geplanter Eintrag entfällt.“
- AC-008: Angenommen das Fenster des Eintrags ist offen und darüber die Seite „Trattoria“ · Wenn ich
  sie lösche · Dann ist das Fenster des Eintrags zu Und kein Hinweis „wurde gelöscht“ erscheint
- AC-009: Angenommen der Eintrag wird auf einem anderen Gerät entfernt, während das Fenster offen ist
  · Dann bleibt das Fenster mit dem Hinweis (Spec 0190, REQ-004 unverändert)

**REQ-004 — Die Löschfrage eines Rezepts nennt Kommentare der Besuche.** Kommentare unter „Wie
war's?“ zu Einträgen des Rezepts gehen beim Löschen mit; die Frage zählt sie unter „Kommentar“ mit.
Das gilt auch für Restaurants und Aktivitäten (REQ-003). Quelle: L15-07. Offline: nur online.

- AC-010: Angenommen ein Rezept mit einer Bewertung und dem Kommentar „Etwas zu salzig“ zum Besuch am
  Di · Wenn ich es löschen will · Dann sagt die Frage „1 Bewertung und 1 Kommentar werden gelöscht.“

**REQ-005 — Wörter: Portionen und Einzahl.** Der Vorratscheck sagt „Für 3 Portionen“ statt „Für 3
Personen“, wie Rezeptseite und Stepper. Das Rezeptformular zeigt „1 Zwiebel“ wie die Rezeptseite.
Quelle: L15-12. Offline: unverändert.

- AC-011: Angenommen der Vorratscheck eines Rezepts · Dann steht „Für 2 Portionen“ mit „Eine Portion
  weniger/mehr“
- AC-012: Angenommen im Rezeptformular eine Zutat „1“ „Zwiebeln“ · Dann steht „1 Zwiebel“

### Aufgaben und Reisen

**REQ-006 — Die Reise-Meldung nennt jede Vertretung an den Reisetagen.** Speichern einer Reise nennt
für jedes Vorkommen bis zum Ende der Reise, an dem jemand anderes übernimmt, die Aufgabe mit Tag:
„Nadja vertritt: Müll rausbringen (Do 31.12.)“. Quelle: L15-05 (Rest von L14-08, Spec 0215
REQ-017). Offline: nur online wie bisher.

- AC-013: Angenommen „Müll“ ist abwechselnd, das nächste Mal Do 24.12. (Enrico), dann Do 31.12.
  (Nadja) und Do 7.1. (Enrico), und Enrico reist Mi 6.1. bis Do 7.1. · Dann sagt die Meldung „Nadja
  vertritt: Müll (Do 7.1.2027)“ (anderes Jahr mit Jahreszahl wie überall)
- AC-014: Angenommen eine Reise, die niemanden vertreten lässt · Dann nennt die Meldung keine
  Vertretung

**REQ-007 — „Zu tun heute“ passt zur Liste.** Die Zahl über „Anstehend“ nennt fällige flexible
Aufgaben getrennt: „2 Aufgaben, 1 flexibel · mittlerer Aufwand“. Quelle: L15-08. Offline: offline
lesend.

- AC-015: Angenommen 2 Aufgaben sind heute fällig und 1 flexible fast fällig · Dann steht „2
  Aufgaben, 1 flexibel · …“
- AC-016: Angenommen nur Aufgaben mit Tag sind fällig · Dann steht wie bisher „2 Aufgaben · …“

**REQ-008 — Fällig heute heißt „Fällig heute“.** Das Fenster einer heute fälligen Aufgabe sagt
„Fällig heute“ statt „Nächstes Mal Mi 23.12.“. Quelle: L15-09. Offline: offline lesend.

- AC-017: Angenommen „Küche wischen“ ist heute fällig · Wenn ich ihr Fenster öffne · Dann steht
  „Fällig heute“

### Barrierefreiheit

**REQ-009 — Portionenzähler sagen den Wert an.** Die Zähler für Portionen (neues Rezept,
Rezeptseite, Kochmodus, Vorratscheck, Einplanen und Eintragsfenster) sagen nach einem Tipp den neuen
Wert an, z. B. „3 Portionen“. Quelle: Y15-03. Offline: offline vollständig.

- AC-018: Angenommen der Zähler steht auf 2 · Wenn ich „Eine Portion mehr“ tippe · Dann wird „3
  Portionen“ angesagt

**REQ-010 — Wer zuständig ist, hört man.** Der Name einer Aufgabenzeile nennt bei fester Zuständigkeit
die Person, bei „zu zweit“ alle; im Kalender nennt die erledigte Zeile, wer sie erledigt hat, die
offene oder geplante, wer dran ist. Quelle: Y15-05. Offline: offline lesend.

- AC-019: Angenommen „Küche wischen“ ist fest bei Nadja · Dann endet der Name mit „Nadja, Details“
- AC-020: Angenommen „Matratze drehen“ ist zu zweit · Dann nennt der Name „Enrico und Nadja“
- AC-021: Angenommen Nadja hat „Bad“ erledigt · Dann heißt die Zeile im Kalender „Erledigt von
  Nadja: Bad“

**REQ-011 — Das Wochenraster nennt Tag und Tageszeit.** Am Desktop heißen die Knöpfe „Hinzufügen, Do 24. Dez, Abend“; Einträge und Aufgaben des Rasters nennen ihren Tag (und Tageszeit) am Ende des
Namens. Quelle: Y15-06. Offline: offline lesend.

- AC-022: Angenommen Kalender Woche am Desktop · Dann heißt jeder „Hinzufügen“-Knopf mit Tag und
  Tageszeit Und „Lasagne“ nennt „Do 24. Dez, Abend“

### Tastatur

**REQ-012 — Gleitbewegungen aus dem Tipp rechnen mit dem verschobenen Start.** Verschiebt das Ende
der Tipp-Aufgabe den vorhergesagten Start der Tastatur, folgen Feld und Inhalt dieser Verschiebung
auch bei einem Neustart der Bewegung (Spec 0212, REQ-001). Quelle: C15-02. Offline: unverändert.

- AC-023: Angenommen eine Bewegung aus dem Tipp und eine Tipp-Aufgabe von 150 ms · Dann steht die
  gemerkte Lage bei „Tipp + 150 ms“ noch am Anfang

## Entscheidungen

1. REQ-001: Der Vorratscheck erhält zum Rezept die Id des Eintrags (`PantryRecipe.entryId`) und baut
   die Beiträge wie bei „Aus Kalender“ aus dem Eintrag, aber mit Portionen und Varianten, wie das
   Fenster sie gerade zeigt. Ändert man danach die Portionen im Fenster, folgt die Liste beim
   Schließen wie bisher (Spec 0021, REQ-007). „Für N Portionen“ bleibt im Vorratscheck. Ersetzt im
   Fenster eines Eintrags den Bezug „wie auf der Rezeptseite“ aus Spec 0106, REQ-003.
2. REQ-002 ersetzt für zwei Stellen das Nicht-Ziel aus Spec 0172 („Hinweise nach dem Löschen nach
   einer Rückfrage bleiben, wie sie sind“): das Entfernen eines Eintrags und das Löschen einer Reise.
   Grund: 0172 REQ-002 und 0215 AC-023 versprechen dort „Rückgängig“, und es geht viel mit (Reste,
   Zutaten, Packliste). Die Rückfrage bleibt.
3. REQ-003: Die Frage nennt keine Tage, sondern zählt wie beim Rezept (Spec 0215, REQ-013), damit
   beide gleich sprechen. Das Fenster schließt sich nur, wenn der Eintrag verschwindet, während die
   Seite seines Restaurants, seiner Aktivität oder seines Rezepts darüber steht und dieses nicht mehr
   im Speicher ist. Ein Entfernen auf einem anderen Gerät bei offenem Fenster bleibt wie in Spec 0190.
4. REQ-004: Gezählt werden Kommentare unter „Wie war's?“ der Einträge, die mit dem Löschen ihren
   Bezug verlieren (der Server löscht ihre Besuchsbewertungen, auch bei Einträgen, die als Text
   bleiben). Die Frage bleibt in der Form „1 Bewertung und 1 Kommentar werden gelöscht.“
5. REQ-006: Vertretungen werden je Vorkommen wie im Kalender berechnet (core `householdRow`, Reisen
   vorher und nachher), bis zum letzten Tag der alten oder neuen Reise. Gemeldet wird ein Vorkommen,
   bei dem nachher jemand vertritt und vorher an diesem Tag nicht dieselbe Person dran war. Der
   Wortlaut bleibt „Nadja vertritt: …“ (Spec 0215), mit dem Tag in Klammern.
6. REQ-007: Gilt auf „Haushalt“ und der Übersicht gleich, damit es eine Zählweise gibt. Nur flexible:
   „1 flexibel · wenig Aufwand“.
7. Y15-06: Die Namen mit Tag und Tageszeit lösen es für Screenreader und Sprachsteuerung ohne
   Umbau des Rasters; ein echtes `grid` wäre ein großer Umbau ohne weiteren Gewinn.
8. REQ-010: `choreTurnLabel` liefert bei fester Zuständigkeit den Namen und bei „zu zweit“ alle
   Namen („Enrico und Nadja“); „abwechselnd“ bleibt „dran: …“.
9. REQ-012: `motionAnimation` liest den Start der Tastatur bei jedem Zugriff (Getter), solange die
   Bewegung aus dem Tipp gehalten wird; Feld und Inhalt merken sich den Start nicht mehr als Zahl.
10. Ersetzte Kriterien: Spec 0018, AC-017 („zu zweit“ ohne Namen für den Screenreader) – jetzt
    „Enrico und Nadja“ (REQ-010); Spec 0187, AC-017 nur am Fälligkeitstag („Nächstes Mal Fr 20.11.“
    wird „Fällig heute“, REQ-008); Spec 0037, REQ-007 im Wortlaut („Für N Personen“ wird „Für N
    Portionen“, „Eine Person mehr“ wird „Eine Portion mehr“, REQ-005); Spec 0215, AC-028 nennt die
    Vertretung jetzt mit Tag („Müll rausbringen (Mi 30.12.)“, `tripStandIns` ersetzt
    `choresStandInBy`).

## Daten

Keine Schema-Änderung. REQ-001 schreibt Beiträge mit `entryId` über den bestehenden Weg
(`replace_entry_contributions`). REQ-002 nutzt das bestehende `snapshot()`/`undoable()`.

## Risiken

| Risiko                                                                 | Gegenmaßnahme                                                                   | Test                                  |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------- |
| „Auf die Liste“ verdoppelt Zutaten eines Eintrags                      | Beiträge mit `entryId` werden ersetzt (Spec 0031, REQ-027)                      | `pantry-entry.backend.test.ts` AC-002 |
| Ein Eintrag eines anderen Haushalts bekommt Beiträge                   | `entryId` nur aus dem eigenen Cache; Server prüft wie bei „Aus Kalender“        | AC-001 (fremde Id: Herkunft ohne Tag) |
| „Rückgängig“ bringt nur einen Teil zurück (Reste, Beiträge, Packliste) | Ein `snapshot()` vor dem ganzen Schreibvorgang                                  | AC-004 bis AC-006 (Backend-Tests)     |
| „Rückgängig“ offline                                                   | `undoAction`: Hinweis statt Fehler                                              | bestehend (`offline.ts`)              |
| „Rückgängig“ überschreibt eine spätere Änderung                        | `undoable` nimmt nichts zurück, wenn jemand die Zeilen geändert hat (Spec 0191) | bestehend                             |
| Das Fenster schließt bei fremdem Entfernen und Text geht verloren      | Nur bei offener Seite darüber und fehlendem Ziel                                | AC-009 (Unit)                         |

## Umsetzung

- [x] 1. Core/API: Beiträge mit Eintrag aus dem Vorratscheck (AC-001 bis AC-003), Fenster reicht
      `entryId` weiter; der zweite Vorratscheck nennt die eigenen Beiträge nicht als „schon auf der
      Liste“
- [x] 2. App: „Rückgängig“ nach Entfernen und Reise löschen (AC-004 bis AC-006)
- [x] 3. Core/API/App: Löschfragen Restaurant/Aktivität und Kommentare (AC-007, AC-010), Fenster
      schließt (AC-008, AC-009)
- [x] 4. Core/App: Wörter (AC-011, AC-012), „Zu tun heute“ (AC-015, AC-016), „Fällig heute“
      (AC-017), Vertretungen (AC-013, AC-014)
- [x] 5. App: Ansagen der Zähler (AC-018), Zuständige (AC-019 bis AC-021), Wochenraster (AC-022)
- [x] 6. UI: Gleitbewegung (AC-023)
- [x] Nachweis: `pnpm format:check && pnpm check` grün, Browser hell und dunkel, Telefon und
      Desktop, `/security-check` über den Diff

## Nachweis

- Rot zuerst (`tmp/ux-review-15/fix-0218/red/`): `core.log` 11 rot (`review-0218.test.ts`),
  `api.log` AC-001 rot, `api-onlist.log` AC-002 rot (zweiter Vorratscheck „kommt dazu“), `ui.log`
  AC-023 rot (Start blieb 1100 statt 1250), `app.log` 10 rot (`kalender-0218.test.mjs`). AC-002
  (Ersetzen), AC-005 und AC-006 (API-Rückgängig) waren schon grün; rot war dort die Oberfläche.
- Angepasst: `chores.test.ts` (0018 AC-017), `chore-schedule.test.ts` (0187 AC-017),
  `meal-0215.test.ts` und `meal-0215.test.mjs` (0215 AC-028), siehe Entscheidung 10.
- Browser (eigener Server, Port 8121, Testdaten „F0218 …“), Telefon (Pixel 7) und Desktop, hell und
  dunkel:
  - „F0218 Nudeln“ (Mo 28.12.) › „Auf die Liste“: „Für 2 Portionen“, Tipp auf + sagt „3
    Portionen“; Herkunft „F0218 Nudeln (Mo 28.12.)“, in der Datenbank mit `entryId`. Entfernen
    bietet „Zutaten auch von der Liste nehmen“, Hinweis „F0218 Nudeln entfernt · 2 Zutaten von der
    Liste genommen · Rückgängig“, „Rückgängig“ bringt Eintrag und Beiträge zurück (2/2).
  - Reise-Entwurf „F0218 Reise“ (Enrico, Mi 30.12.–Do 31.12.) bestätigt: „Nadja (Test) vertritt:
    Müll rausbringen (Do 31.12.)“ (vorher: keine Meldung). Löschen: „Reise gelöscht · Rückgängig“,
    danach Reise und Mitreisende wieder da (1/1).
  - „F0218 Trattoria“ aus dem Eintragsfenster gelöscht: Frage „1 geplanter Eintrag entfällt.“,
    danach kein Eintragsfenster und kein „wurde gelöscht“-Hinweis (Desktop hell, Telefon dunkel, 2/2).
  - „Haushalt“: „Zu tun heute: 1 Aufgabe, 1 flexibel · …“ über „Heute“ (1) und „Flexibel“;
    Fenster einer heute fälligen Aufgabe: „Fällig heute“; Rezeptformular „1 F0218 Zwiebel“; Namen:
    „Küche wischen, wöchentlich Mi · Küche, heute, Nadja (Test), Details“, Kalender „Erledigt von
    Nadja (Test): …, Mi 23. Dez“, Raster „Hinzufügen, Do 24. Dez, Vormittag“, „Mango-Curry, mit …,
    Mo 21. Dez, Abend“.
- `/security-check` (Agent `security-auditor`) über den Diff: keine Befunde.
- `pnpm format:check && pnpm check` grün.
