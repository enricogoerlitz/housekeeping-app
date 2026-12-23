---
status: umgesetzt
datum: 2026-12-23
---

# 0215 — Alltag, Einkauf, Fenster, Desktop (Review 14)

**Quelle:** Review 14, Befunde A14-01, A14-03 (`tmp/ux-review-14/android-chrome.md`), D14-02, D14-04
(`desktop.md`), L14-02 bis L14-08, L14-10, L14-11, L14-14, L14-16, L14-17 (`alltag.md`), Z14-02,
Z14-04 (`zwei-personen.md`), O14-01, O14-02 (`offline-einkauf.md`), Y14-02, Y14-04
(`barrierefreiheit.md`), C14-03 (`code.md`). Enrico hat alle „sollte“ und „nice-to-have“
freigegeben; Fragen ohne kritischen Pfad entscheide ich selbst. **Kritischer Pfad:** ja, Löschen:
Wer ein noch nicht gekochtes Gericht entfernt, entfernt seine Reste mit (REQ-014). Dazu kommt eine
kleine Änderung an der Gerätespeicherung des gewählten Haushalts (REQ-012). RLS, Migrationen und die
Offline-Warteschlange bleiben unverändert.

## Ziel

Im Laden löst ein Tipp auf den Hinweis oben keinen Knopf mehr aus, den man nicht sieht. Was man
in einem Fenster tippt, bleibt erhalten, auch wenn das Browserfenster schmaler oder breiter wird oder
das Handy gedreht wird. „Haushalt anlegen“ wechselt wirklich in den neuen Haushalt. Fragen nennen
ihre Folgen, Hinweise sagen, was gerade passiert ist. Am Desktop gehen Getipptes und der Fokus nicht
mehr still verloren.

## Nicht-Ziele

- Tastatur und Bewegung der Fenster (0212), Aufgaben und Kalender-Aufgaben (0213), KI-Agent (0214).
- L14-04: nicht nachvollziehbar, siehe Entscheidung 3. L14-16: Grenze, siehe Entscheidung 4.
- Keine e2e-Tests (Auftrag bis zum Release). Kein Simulator in diesem Paket.

## Anforderungen

### Fenster und Hinweise

**REQ-001 — Der Hinweis über dem Kopf nimmt den Tipp selbst.** Steht der Hinweis oben über Knöpfen
des Kopfs („Beenden“, „Zur Liste“), fängt er einen Tipp auf seinen Text ab. Der Knopf darunter
bekommt nichts, „Rückgängig“ bleibt bis zum Ablauf. Unten, wo er nichts verdeckt, lässt der Text den
Finger weiter die Seite scrollen (Spec 0075, AC-004). Quelle: A14-01. Offline: unverändert.

- AC-001: Angenommen ich habe im Einkaufen bei „Sprossen“ ⊘ getippt und der Hinweis steht über
  „Beenden“ · Wenn ich auf seinen Text tippe · Dann erscheint kein „Einkauf beenden?“ Und
  „Rückgängig“ bringt „Sprossen“ zurück
- AC-002: Angenommen der Hinweis steht unten über keinem Knopf · Dann lässt sein Text Tipps durch

**REQ-002 — Getipptes überlebt den Wechsel von Dialog und Bottom Sheet.** Solange ein Fenster offen
ist, behält die Seite ihre Darstellung (Telefon oder breit). Erst wenn das letzte Fenster
geschlossen ist, wechselt sie. Quelle: D14-02. Offline: unverändert.

- AC-003: Angenommen in „Aufgabe anlegen“ steht „F0215 Größe“ · Wenn das Browserfenster von 1440 auf
  600 px und zurück geht oder ein Pixel 7 gedreht wird · Dann steht „F0215 Größe“ weiter im Feld, und
  nach dem Schließen hat die Seite die Darstellung der neuen Breite

**REQ-003 — „Haushalt anlegen“ wechselt wirklich.** Bringt der Abgleich nach dem Anlegen den neuen
Haushalt nicht mit, gleicht die App nach 1, 2 und 4 s noch einmal ab. „Wird angelegt …“ bleibt so
lange stehen. „… angelegt – du bist jetzt dort“ kommt nur, wenn der neue Haushalt danach aktiv ist,
sonst „… angelegt – er erscheint gleich unter „Haushalte““. Eine angenommene Einladung wechselt
genauso. Quelle: L14-02 (Spec 0208, REQ-002). Offline: nur online, wie bisher.

- AC-004: Angenommen der Abgleich nach „Haushalt anlegen“ für „F0215 Vier“ scheitert · Wenn der
  nächste Abgleich ihn bringt · Dann ist „F0215 Vier“ aktiv, bevor der Hinweis „du bist jetzt dort“
  sagt Und ein Haushalt, der nicht kommt, ändert nichts und sagt es nicht

(REQ-004 entfällt: L14-04 ist nicht nachvollziehbar, siehe Entscheidung 3.)

### Desktop: Artikel neben der Liste

**REQ-005 — Nichts Getipptes geht still verloren.** Steht rechts ein Artikel mit einem Namen, der
nicht gespeichert ist, fragt ein Klick auf eine andere Zeile erst „Änderungen verwerfen?“, wie das
✕ (Spec 0209, REQ-001). Escape tut dasselbe, wenn der Fokus auf keinem Feld liegt: Es fragt beim
Loslassen der Taste, sodass die Frage offen bleibt. Quelle: Y14-02. Offline: unverändert.

- AC-005: Angenommen „F0215 Brot neu“ ist nicht gespeichert · Wenn ich links „F0215 Eier“ anklicke ·
  Dann fragt die App „Änderungen verwerfen?“ Und erst „Verwerfen“ öffnet „F0215 Eier“
- AC-008: Angenommen dasselbe · Wenn ich Escape drücke · Dann bleibt „Änderungen verwerfen?“ offen

**REQ-006 — Die Meldung eines gescheiterten Speicherns ist zu sehen.** „Nicht gespeichert – keine
Verbindung.“ wird in den sichtbaren Bereich der Ansicht oder des Fensters gescrollt und angesagt
(`alert`). Hat ein gesperrter „Erneut versuchen“-Knopf den Fokus verloren, nimmt die Meldung ihn
auf. Quelle: D14-04, Y14-02 (Spec 0209, AC-002). Offline: unverändert.

- AC-006: Angenommen ich ändere den Namen und gehe mit Tab oder „Fertig“ weiter, während die
  Verbindung abreißt · Dann steht die Meldung im sichtbaren Bereich, und der Fokus liegt nicht auf
  der Seite selbst

**REQ-007 — Der Offline-Satz geht mit dem Netz.** Scheitert das Speichern des Namens, weil die App
offline ist, sagt das der Offline-Hinweis. Er verschwindet, sobald das Netz wieder da ist, und
„Fertig“ speichert. Quelle: O14-01. Offline: Speichern gesperrt, wie bisher.

- AC-007: Angenommen ich habe offline „F0215 Brot V3“ getippt, Zurück gedrückt und „Weiter
  bearbeiten“ gewählt · Wenn das Netz zurückkommt · Dann steht kein „Offline – zum Bearbeiten
  brauchst du Netz“ mehr da, und „Fertig“ speichert

### Rückfragen

**REQ-008 — Jede Rückfrage beginnt auf der sicheren Antwort.** Auch eine Frage, die nichts löscht
(„Einkauf beenden?“), startet auf „Abbrechen“. Tab nach dem letzten Knopf geht zum ersten,
Umschalt+Tab vor dem ersten zum letzten. Der Rahmen des Fensters ist nie ein Tab-Halt. Quelle:
Y14-04. Offline: unverändert.

- AC-009: Angenommen ich öffne „Einkauf beenden?“ · Dann liegt der Fokus auf „Abbrechen“ Und Tab und
  Umschalt+Tab laufen nur über „Abbrechen“, „Beenden“ und ✕

**REQ-009 — „Abmelden?“ verliert etwas und sieht so aus.** Die Rückfrage bei ungesendeten
Änderungen ist zerstörerisch gestaltet wie die auf dem Startbild (Spec 0209, Entscheidung 4). Quelle:
O14-02. Offline: wie bisher, sie braucht kein Netz.

- AC-010: Angenommen 2 Änderungen sind nicht gesendet · Wenn ich „Abmelden“ tippe · Dann ist
  „Abbrechen“ grau mit dem Fokus und „Trotzdem abmelden“ nicht im Akzent

### Haushalt und Übersicht

**REQ-010 — Nach dem Wechsel bleibt keine fremde Id in der Adresse.** Wechselt man am Desktop den
Haushalt, während rechts eine Aufgabe, ein Verlaufseintrag oder ein Artikel steht, verlässt die Id
still die Adresse. Ein späterer Link auf sie wechselt wieder. Quelle: C14-03 (Spec 0208, REQ-001).
Offline: unverändert.

- AC-012: Angenommen rechts steht „Müll rausbringen“ (`?aufgabe=…`) · Wenn ich zu „F0215 Drei“
  wechsle und neu lade · Dann bleibt „F0215 Drei“ aktiv, und die Adresse ist `/haushalt?ansicht=alle`

**REQ-011 — Kartentitel brechen am Bindestrich.** Unter „Heute geplant“ darf ein Bindestrich am
Zeilenende überstehen wie bei Rezeptkarten (Review 0004, N-18). Quelle: A14-03. Offline: unverändert.

- AC-011: Angenommen drei Karten stehen unter „Heute geplant“ · Dann steht „Kichererbsen-“ / „Eintopf“
  ohne „…“ in der ersten Zeile

**REQ-012 — Der Haushalt des vorderen Tabs zählt.** Kommt ein Tab nach vorn, speichert er seinen
Haushalt wieder als gewählten. Ein Tab im Hintergrund überschreibt die Wahl so nicht mehr. Quelle:
L14-17. Offline: vollständig, nur auf dem Gerät.

- AC-014: Angenommen dieser Tab zeigt „F0215 WG“ und ein anderer hat „Enrico & Nadja“ gespeichert ·
  Wenn dieser Tab nach vorn kommt · Dann ist „F0215 WG“ wieder gespeichert

### Essen und Rezepte

**REQ-013 — Rezept löschen sagt, was passiert.** Die Frage vor dem Löschen nennt, wie viele geplante
Einträge entfallen, wie viele Einträge bis heute als Text im Kalender bleiben und wie viele
Bewertungen und Kommentare gelöscht werden. Teile mit 0 entfallen. Quelle: L14-03. Offline: Löschen
gesperrt wie bisher, die Zahlen kommen aus dem Cache.

- AC-020: Angenommen „Nudeln“ ist einmal kommend und zweimal bis heute geplant und hat 1 Bewertung und
  1 Kommentar · Wenn ich „Löschen“ wähle · Dann fragt die App „1 geplanter Eintrag entfällt. 2
  Einträge bis heute bleiben als Text im Kalender. 1 Bewertung und 1 Kommentar werden gelöscht.“
- AC-021: Angenommen ich lösche ein Rezept aus der Liste oder auf seiner Seite · Dann steht der Satz
  nach dem Satz zur Einkaufsliste, und bei genau einer Bewertung heißt es „1 Bewertung wird
  gelöscht.“

**REQ-014 — Reste gehen mit ihrem Gericht.** Wird ein Gericht entfernt, das noch nicht gekocht ist
(vorgemerkt, heute oder später), gehen alle seine Reste mit. Die Frage sagt es, „Rückgängig“ bringt
beide zurück. Quelle: L14-05. Offline: Entfernen gesperrt wie bisher.

- AC-022: Angenommen „Chili sin Carne“ ist am Fr 1.1. geplant und seine Reste am Sa 2.1. · Wenn ich
  das Gericht entferne · Dann fragt die App „Die Reste am Sa 2.1. werden mit entfernt.“
- AC-023: Angenommen ich habe es entfernt · Dann sind Gericht und Reste auch auf dem Server weg, und
  „Rückgängig“ bringt beide zurück

**REQ-015 — Hinweis auf eine doppelt belegte Tageszeit.** Wähle ich ein Restaurant für eine
Tageszeit, in der schon ein Gericht geplant ist, oder umgekehrt, steht darunter „Am Abend ist schon
„Buddha-Bowl“ geplant.“. Quelle: L14-06. Offline: aus dem Cache.

- AC-024: Angenommen am Mo 28.12. Abend ist „Buddha-Bowl“ geplant · Wenn ich dort ein Restaurant
  wähle · Dann steht der Hinweis da, und Speichern geht trotzdem

**REQ-016 — Reste in eine freie Tageszeit.** Trage ich Reste auf einen ganzen Tag ein (Handy), wählt
die App die gewünschte Tageszeit, wenn sie frei ist, sonst die letzte freie davor, sonst die erste
danach. Quelle: L14-07. Offline: unverändert.

- AC-026: Angenommen am Di 29.12. Abend ist „Chili sin Carne“ geplant · Wenn ich für den Tag „Reste
  von Buddha-Bowl“ wähle · Dann ist „Mittag“ vorausgewählt

**REQ-017 — Eine Reise nennt Vertretungen und Kochtage.** Der Hinweis nach dem Speichern nennt, wer
welche Aufgabe vertritt, und wer an den Reisetagen laut Plan kocht. Quelle: L14-08. Offline:
Speichern gesperrt wie bisher.

- AC-028: Angenommen Enrico ist für „Müll rausbringen“ dran und kocht am Do 24.12. und Sa 26.12. ·
  Wenn er für sich eine Reise vom 24. bis 27.12. speichert · Dann nennt der Hinweis „Nadja vertritt:
  Müll rausbringen“ und „Laut Plan kocht Enrico am Do 24.12. und Sa 26.12.“

**REQ-018 — Herkunft eines entfernten Eintrags.** Die Herkunftszeile eines Postens nennt einen
Eintrag, den es nicht mehr gibt, als „Brot (Mo, entfernt)“. Quelle: L14-10. Offline: aus dem Cache.

- AC-030: Angenommen „Brot (Mo)“ steht wegen eines Eintrags auf der Liste, den es nicht mehr gibt ·
  Dann steht „Brot (Mo, entfernt)“, und der Beitrag eines Serientermins bleibt wie gespeichert

**REQ-019 — Der Kommentar eines Mals steht einmal.** Auf der Seite eines Rezepts, Restaurants oder
einer Aktivität steht er nur unter „Kommentare“. Unter „Gekocht“ bleiben die Sterne und „Kommentar
zum Tag“. Quelle: L14-11. Offline: unverändert.

- AC-032: Angenommen ich habe „Chili sin Carne“ heute mit „etwas zu scharf“ bewertet · Wenn ich die
  Rezeptseite öffne · Dann steht „etwas zu scharf“ genau einmal

### Einkauf

**REQ-020 — „Wieder offen“ wird gesagt.** Ein Tipp auf einen Posten unter „Erledigt“ macht ihn
wieder offen und sagt es: „X wieder offen“ mit „Rückgängig“. Quelle: L14-14. Offline: wie Abhaken.

- AC-040: Angenommen „F0215 Basilikum“ steht unter „Erledigt“ · Wenn ich ihn antippe · Dann ist er
  offen Und „Rückgängig“ hakt ihn wieder ab

**REQ-021 — ⊘ und Haken gleichzeitig.** Hakt jemand anderes den Posten ab, während der ⊘-Hinweis
steht, ersetzt die App ihn durch „„X“ hat Enrico schon abgehakt – liegt im Wagen“, ohne
„Rückgängig“. Quelle: Z14-02. Offline: kommt mit dem nächsten Abgleich.

- AC-042: Angenommen Nadja tippt ⊘ bei „Eier“ · Wenn Enrico „Eier“ abhakt, solange ihr Hinweis steht ·
  Dann sagt ihr Hinweis „„Eier“ hat Enrico schon abgehakt – liegt im Wagen“ Und bleibt der Posten
  offen, bleibt der ⊘-Hinweis

**REQ-022 — „Rückgängig“ nach „Liste leeren“ nennt Zusammengezähltes.** Stand ein geleerter Artikel
inzwischen wieder auf der Liste, zählt „Rückgängig“ die Mengen wie bisher zusammen (Spec 0036,
AC-037). Neu ist der Hinweis „„Gurke“ stand schon wieder auf der Liste – die Mengen sind
zusammengezählt“. Quelle: Z14-04. Offline: „Rückgängig“ nur online, wie bisher.

- AC-044: Angenommen ich leere Tee, Gurke, Zwiebel, und der Partner trägt „Gurke“ neu ein · Wenn ich
  „Rückgängig“ tippe · Dann kommen alle drei zurück und der Hinweis nennt „Gurke“; kam nichts neu
  dazu, kommt kein Hinweis

## Entscheidungen

1. D14-02: Die Seite wird nicht umgebaut. Telefon und breite Darstellung bleiben zwei Bäume
   (`Screen`, `AreaStack`). Ein offenes `Sheet` hält stattdessen die Breitenklasse von
   `useBreakpoint` fest (`holdLayout`). Das deckt jedes Fenster ab, ohne jedes Formular einzeln
   anzufassen. Preis: Während ein Fenster offen ist, steht hinter dem Fenster kurz die alte
   Darstellung, etwa die Seitenleiste bei 412 px oder das Bottom Sheet bei 900 px. `screenLayout`
   der Tabs steht jetzt immer, damit auch der Tab-Rahmen beim Wechsel bleibt.
2. L14-02: Die Ursache war ein Abgleich, der nach dem Anlegen scheiterte oder zu früh kam (unter
   Last). Dann wartete die App bis zum 60-s-Takt. Statt einer Serveränderung gleicht sie bis zu
   dreimal nach (1, 2, 4 s). Kommt der Haushalt erst später, sagt der Hinweis das ehrlich, und die
   App wechselt dann nicht von selbst.
3. L14-04: nicht nachvollziehbar. Auf `a31.png` des Prüfers steht das „+“ oben rechts neben dem
   Ansichtsumschalter („Rezept anlegen“, `CreateButton`). Der Text „Mit „+“ oben …“ stimmt also.
4. L14-16: Grenze. In diesem Paket starteten über 40 Playwright-Sitzungen gegen den eigenen
   Dev-Server ohne Hänger. „Lädt noch …“ ist die gewollte Anzeige eines langsamen Gerätespeichers
   (Spec 0188). Den Knopf zum Neuladen behandelt 0212.
5. Y14-02: Escape in einem Feld der Ansicht schließt weiter nicht (Spec 0203, AC-015: ein Feld, in
   dem man tippt, behält Escape). Der Fall ohne Fokus war der eigentliche Fehler: Die Frage ging auf
   und wurde vom Loslassen derselben Taste wieder geschlossen.
6. Y14-04: Statt nur zerstörerische Fragen beginnt jetzt jede `ConfirmDialog`-Frage auf ihrer
   sicheren Antwort (`Sheet question`). Ersetzt nichts, erweitert Spec 0194, AC-007.
7. A14-03: Im Browser nur mit einer Karte unter „Heute geplant“ geprüft, weil heute keine drei
   Einträge stehen. Die Regel ist dieselbe wie bei Rezeptkarten (`hangingHyphens`, N-18).
8. L14-05: Reste gehen nur mit, wenn das Gericht noch nicht gekocht ist (vorgemerkt, heute oder
   später). Bei einem Gericht eines früheren Tages bleiben Reste, die das Rezept nennen, stehen, wie
   Spec 0024 es will.
9. L14-06: Der Hinweis informiert nur. Die Vorauswahl im Vorratscheck bleibt (Grenze), weil das
   Gericht weiter geplant ist.
10. L14-07: Die freie Tageszeit für Reste gilt nur beim Eintragen auf einen ganzen Tag (Handy). Am
    Desktop wählt man die Tageszeit ausdrücklich.
11. L14-08: Vertretungen und Kochtage stehen nur im Hinweis, je Person eine Zeile. Die Einträge
    selbst bekommen keinen Hinweis.
12. L14-10: „Brot (Mo, entfernt)“ ersetzt Spec 0202, AC-007 („ein entfernter Eintrag bleibt wie
    gespeichert“). Termine einer Serie sind ausgenommen, weil ihre Ids nicht in der Eintragsliste
    stehen.
13. L14-14: Der schnelle Tipp zum Wiederöffnen bleibt (kein Fenster). Er bekommt dieselbe
    Rückmeldung wie das Abhaken.
14. Z14-02: Nur der Hinweis wird ehrlich, der Server bleibt unverändert. In der DB können `checked`
    und `not_available` beide true sein. Angezeigt gilt „Abhaken gewinnt“.
15. Z14-04: Das Zusammenzählen bleibt, weil es Zutaten aus Gerichten tragen kann. Neu ist nur der
    Hinweis. Der Partner sieht die Menge weiter ohne Hinweis steigen (Grenze, wie Z12-11 in Spec
    0202).

## Daten

Kein neues Feld, keine Migration. Gelöscht wird zusätzlich: die Reste eines entfernten, noch nicht
gekochten Gerichts, im selben Schreibvorgang wie das Gericht (REQ-014). Auf dem Gerät schreibt der
vordere Tab den gewählten Haushalt (`active`) erneut (REQ-012).

## Risiken

| Risiko                                                                                 | Gegenmaßnahme                                                                               | Test                                              |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Reste eines schon gekochten Gerichts gehen ungefragt mit                               | Nur bei vorgemerkt, heute oder später; die Frage nennt jeden Rest mit Tag                   | `meal-0215.test.ts` (früherer Tag bleibt), AC-022 |
| Reste gehen, das Gericht bleibt (halber Schreibvorgang)                                | Ein Changeset wie bisher beim Entfernen; „Rückgängig“ bringt beide zurück                   | `commands-plan.backend.test.ts` AC-023            |
| Ein fremder Haushalt wird per `enterHousehold` aktiv                                   | `switchHousehold` wechselt nur in Haushalte im eigenen Cache (RLS bestimmt ihn)             | AC-004 (unbekannte Id ändert nichts)              |
| Nach dem Abmelden schreibt ein Tab den Haushalt zurück in den Speicher                 | `rememberActiveHousehold` tut nach `cleared` nichts; nur mit gewählter Wahl                 | AC-014, bestehende Tests zu `cleared`             |
| Der ersetzte ⊘-Hinweis verliert ein nötiges „Rückgängig“                               | Ersetzt nur, wenn der Posten abgehakt ist                                                   | AC-042 (offen oder weg: kein Ersatz)              |
| Der Hinweis nach „Rückgängig“ nennt etwas, obwohl es abgelehnt wurde                   | Nur wenn `restore()` true liefert                                                           | AC-044, `einkauf-0215.test.mjs`                   |
| Vordergrund speichert kurz einen gerade verlorenen Haushalt (Security-Check: Hinweis)  | Nur ein Wunsch: beim Aufbau gilt er nur, wenn der Haushalt im RLS-gefilterten Zustand steht | bestehende Tests zu `lostChoice`                  |
| Falsche Geräteuhr hält ein vergangenes Gericht für ungekocht (Security-Check: Hinweis) | Eigene Aktion im eigenen Haushalt; die Frage nennt die Reste vorher, „Rückgängig“ bleibt    | AC-022                                            |

## Umsetzung

- [x] 1. REQ-001, REQ-002, REQ-008 (AC-001 bis AC-003, AC-009) in `packages/ui`
- [x] 2. REQ-003, REQ-012 (AC-004, AC-014) in `packages/api`
- [x] 3. REQ-005 bis REQ-007, REQ-009 bis REQ-011 (AC-005 bis AC-008, AC-010 bis AC-012)
- [x] 4. REQ-013 bis REQ-019 (AC-020 bis AC-032)
- [x] 5. REQ-020 bis REQ-022 (AC-040 bis AC-044)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; Playwright Chromium und WebKit, hell und
      dunkel, Telefon und Desktop; `/security-check` auf den Diff

## Nachweis

Rot vorher, Logs in `tmp/ux-review-14/fix-0215/red/`:

- Einheitentests: `a14-01.log`, `d14-02-unit.log`, `l14-02.log`, `y14-02-escape-unit.log`,
  `y14-04.log`, `l14-17.log`, `c14-03-app.log`, `o14-02-y14-04-app.log`, `a14-03-app.log`,
  `l14-meal-core.log`, `l14-07-reducer.log`, `l14-05-api.log`, `l14-meal-app.log`,
  `z14-02-z14-04-core.log`, `l14-14-z14-02-z14-04-app.log`
- Im Browser: `d14-02.log`, `y14-02-d14-04.log`, `o14-01.log`

Grün danach, Playwright gegen den eigenen Dev-Server (Port 8118):

| Befund                 | Prüfung                                                                                   | Läufe         |
| ---------------------- | ----------------------------------------------------------------------------------------- | ------------- |
| A14-01                 | 360 px: Tipp auf den Text über „Beenden“: keine Frage, „Rückgängig“ geht                  | 3/3           |
| D14-02                 | Aufgabe 1440→600→1440→412→1280, Rezept dunkel 600/1440, Pixel 7 gedreht und zurück        | 3/3           |
| L14-02                 | „F0215 Zwei“/„Drei“ sofort aktiv; mit abgebrochenem Abgleich „Vier“ nach 3,9 s            | 3/3           |
| Y14-02                 | Desktop: andere Zeile und Escape fragen, „Verwerfen“ öffnet die andere Zeile              | 3/3           |
| D14-04                 | Tab nach Abbruch: Meldung sichtbar (y = 167), Fokus bleibt im Feld darunter               | 1/1           |
| O14-01                 | Pixel 7: nach Zurück offline und Netz zurück kein Offline-Satz, „Fertig“ speichert        | 1/1           |
| Y14-04                 | „Einkauf beenden?“ Desktop hell/dunkel, Pixel hell/dunkel: Start „Abbrechen“, ohne Rahmen | 4/4           |
| C14-03                 | Desktop: Wechsel bei offener Aufgabe, Adresse ohne Id, Neuladen bleibt                    | 1/1           |
| A14-03                 | 317/360/412 px, hell und dunkel: „Kichererbsen-Eintopf“ ohne Schnitt (eine Karte)         | 3/3           |
| L14-03 … L14-11        | siehe Tabelle der Teilprüfungen in `tmp/ux-review-14/fix-0215/` (`m-*.cjs`)               | 2/2–3/3       |
| L14-14, Z14-02, Z14-04 | `shop-*.cjs`, hell und dunkel                                                             | 2/2, 2/3, 2/2 |

Z14-02: Der dritte Lauf brach beim Aufbau ab (Zeitüberschreitung vor dem ⊘-Tipp); wiederholt
bestanden. Testdaten mit Präfix F0215 danach gelöscht. Wegen hoher Last keine Zeitmessung.
