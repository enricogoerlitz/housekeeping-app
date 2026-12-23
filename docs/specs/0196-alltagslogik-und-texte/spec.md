---
status: freigegeben
datum: 2026-12-22
---

# 0196 — Alltagslogik und Texte

**Quelle:** Review 11, Bereich „alltag“ (L11-01, L11-02, L11-03, L11-05, L11-07 bis L11-15) und
A11-08 aus „android-chrome“. L11-04 und L11-06 gehören zu Spec 0192. **Kritischer Pfad:** nein
(keine Migration, kein Sync, keine RLS; gelesen wird nur eine schon synchronisierte Spalte).

## Ziel

Die Alltagsabläufe rechnen und reden so, wie man es im Haushalt erwartet: „Was kochen wir?“ plant
keine Abende, an denen alle verreist sind; der Kochmodus wirft keinen laufenden Timer still weg;
der Vorratscheck sagt eindeutig, woher „3×“ kommt; umgerechnete Rezepte zeigen Küchenmengen; Aufgaben
bleiben nach einer Reise auf ihrem Wochentag. Kleine Texte sagen, was gemeint ist.

## Nicht-Ziele

- Die Einkaufsregel „Anzahl, 1× je Rezeptzutat“ selbst bleibt (Glossar „Einkaufsregel“).
- Kein Namensfeld für Reisen in der Datenbank (Entscheidung 9).
- Zurück-Taste und Navigation (Spec 0190), Konflikte (0191), Abgleich (0192).

## Anforderungen

### Essen planen und kochen

**REQ-001 — Verreiste Abende sind nicht frei (L11-01).** „Was kochen wir?“ zählt und wählt keinen
Abend, an dem alle Mitglieder auf einer Reise sind (kein Entwurf, nicht „Urlaub“); die Zeile nennt,
wie viele Abende ihr verreist seid. Offline: offline lesend.

- AC-001: Angenommen „Urlaub Mallorca“ 3.–9.1. für Enrico und Nadja · Wenn die Woche 4.–10.1. „Was kochen wir?“ rechnet · Dann ist nur So 10.1. frei und die Zeile heißt „1 Abend frei · 6 verreist“
- AC-002: Angenommen nur Nadja ist verreist, oder die Reise ist ein Entwurf oder „Urlaub“ · Wenn gerechnet wird · Dann bleibt der Abend frei

**REQ-002 — Kochmodus fragt bei laufendem Timer (L11-02).** „Fertig“ (oben und auf dem letzten
Schritt) fragt, solange ein Timer läuft. Offline: offline vollständig.

- AC-003: Angenommen ein Timer läuft · Wenn „Fertig“ · Dann „Timer läuft noch“ mit „Kochmodus trotzdem beenden? Der Timer endet mit ihm.“, „Beenden“ und „Weiterkochen“
- AC-004: Angenommen zwei Timer laufen · Wenn „Fertig“ · Dann „2 Timer laufen noch“; ohne laufenden Timer (auch pausiert oder abgelaufen) schließt „Fertig“ wie bisher

**REQ-003 — Vorratscheck eindeutig (L11-03).** Die Zeile sagt, dass „n×“ ein Stück je Gericht ist,
und die Rezeptmenge steht als Summe davor. Mehrere Herkünfte stehen mit Komma, damit „Grillabend ·
Nudelsalat (Sa)“ eine Herkunft bleibt. Offline: nur online (Schreiben auf die Liste).

- AC-005: Angenommen Knoblauch je 1 Zehe in drei Gerichten mit „Anzahl“ · Wenn der Vorratscheck zeigt · Dann „Rezepte: 3 Zehen · 1× je Gericht: Kichererbsen-Eintopf (Mi), Mango-Curry (Do), Pizza Margherita (Sa)“ neben „3×“
- AC-006: Angenommen ein Gericht oder Mengen statt Stück · Wenn der Vorratscheck zeigt · Dann bleibt es bei „125 g für Kichererbsen-Eintopf (Mi)“ bzw. „Mango-Curry (Mi), Dal (Do)“

**REQ-004 — Küchenmengen beim Umrechnen (L11-05).** Umgerechnet runden Stück, Dosen und andere
zählbare Einheiten auf halbe, EL und TL auf halbe, g und ml unter 10 auf ganze, unter 250 auf 5 und
sonst auf 10. Halbe stehen als „½“. Einheit und Artikel stehen bei höchstens 1 in der Einzahl. Die
Kopfzeile folgt den gewählten Portionen. Offline: offline vollständig.

- AC-007: Angenommen Lasagne für 4 · Wenn 5 Portionen · Dann „190 g“ Rote Linsen, „1½“ Zwiebeln, „2½ Zehen“ Knoblauch, „2½ Dosen“ Tomaten, „310 ml“ Brühe und oben „5 Portionen“
- AC-008: Angenommen „1“ Zwiebeln im Rezept · Wenn es angezeigt wird · Dann „1 Zwiebel“; „½ Dose“, „1 Ei“, „1 Tomate“, „1 Kartoffel“; „2 Zwiebeln“ bleibt

**REQ-005 — „Mehrere einfügen“ legt Neues an (L11-07).** Eine Zeile, die die Vorschau als „(neu)“
zeigt, wird beim Einfügen als neuer Artikel übernommen (angelegt mit „Fertig“); „Meinst du …?“-
Zeilen bleiben zur Wahl. Ersetzt Spec 0050, AC-015 für den neuen Fall. Offline: nur online.

- AC-009: Angenommen „R11L Kürbis (neu)“ in der Vorschau · Wenn „Einfügen“ · Dann hat die Zeile den neuen Artikel „R11L Kürbis“ und ist nicht orange

### Kalender und Aufgaben

**REQ-006 — Ende vor Beginn heißt Folgetag (L11-08).** Liegt „bis“ vor der Uhrzeit, sagt das
Formular „Endet am Folgetag.“, und die Anzeige „18:00–17:00 (+1)“. Offline: offline lesend.

- AC-010: Angenommen Von 18:00 · Wenn Bis 17:00 · Dann steht unter der Zeit „Endet am Folgetag.“ und im Kalender „Bouldern · 18:00–17:00 (+1)“

**REQ-007 — Wochentage bleiben nach einer Reise (L11-09).** Eine wöchentliche Aufgabe mit festen
Tagen, deren Termin in eine Reise fällt, springt auf ihren nächsten Tag im Rhythmus nach der Reise;
die anderen warten wie bisher auf den ersten freien Tag. Ein mit „Später“ verschobener Termin wartet
auf den ersten freien Tag. Ersetzt Spec 0026, AC-034 und den Müll-Teil von AC-035. Offline:
offline lesend.

- AC-011: Angenommen „Staubsaugen“ (Mo, Do) am Mo 7.12., Reise 4.–10.12. · Wenn gerechnet wird · Dann steht es am Mo 14.12., nicht am Fr 11.12.
- AC-012: Angenommen „Müll rausbringen“ (Sa, Enrico) am Sa 19.12., Enrico 18.–19.12. weg · Wenn gerechnet wird · Dann „nach der Reise am Sa 26.12.“; „Bad putzen“ (Fr) bleibt Fr 11.12.

**REQ-008 — Neue Wochenaufgabe mit heutigem Tag (L11-10).** Offline: nur online.

- AC-013: Angenommen heute ist Dienstag · Wenn „Neue Aufgabe“ öffnet · Dann ist „Di“ gewählt

**REQ-009 — Aufwand statt Punkte (L11-11).** „Zu tun heute“ nennt die Zahl der Aufgaben und den
Aufwand in Worten; die Aufgabe zeigt „Aufwand leicht/mittel/groß“ wie das Formular. Offline: offline
lesend.

- AC-014: Angenommen drei Aufgaben mit 1, 2 und 2 · Wenn „Anstehend“ zeigt · Dann „Zu tun heute: 3 Aufgaben · mittlerer Aufwand“ (bis 3 „wenig“, ab 7 „viel Aufwand“)

**REQ-010 — Einmal-Aufgabe im Verlauf (A11-08).** Ein Eintrag, der eine einmalige Aufgabe
erledigt hat, sagt „einmalige Aufgabe“ statt „Aufgabe gelöscht“. Offline: offline lesend.

- AC-015: Angenommen „R11A Aufgabe“ (einmalig) abgehakt · Wenn der Verlaufseintrag öffnet · Dann „Erledigt am Di 22.12. · einmalige Aufgabe“; eine gelöschte Aufgabe bleibt „Aufgabe gelöscht“

### Liste, Reisen, Mitglieder

**REQ-011 — Eine Zahl mit Bezug, kein Ein-Punkt-Menü (L11-12).** Das Banner heißt „Einkauf läuft ·
10 von 33 im Korb“; im Einkaufsmodus steht „Einkauf beenden“ als Knopf statt im ⋯-Menü (nicht,
wenn „Fertig“ den Einkauf ohnehin beendet). Offline: offline vollständig.

- AC-016: Angenommen ein Einkauf läuft · Wenn die Liste zeigt · Dann „Einkauf läuft · 10 von 33 im Korb“ und daneben „25 offen“
- AC-017: Angenommen Einkaufsmodus mit offenen Posten · Wenn man ihn ansieht · Dann gibt es kein ⋯, sondern „Einkauf beenden“

**REQ-012 — Reise-Titel (L11-13).** Das Feld heißt „Titel (optional)“. Offline: nur online.

**REQ-013 — Einladen spricht richtig an (L11-14).** Für Enrico „musst du sie …“, für alle anderen
„muss Enrico sie …“, im Hinweis und in der Meldung. Offline: offline lesend.

- AC-018: Angenommen Enrico ist angemeldet · Wenn „Einladen“ zeigt · Dann „Ist die Adresse neu, musst du sie zusätzlich bei Google als Testnutzer eintragen. …“

**REQ-014 — Kleinigkeiten (L11-15).** Offline: wie die jeweilige Stelle.

- AC-019: „Was kochen wir?“ sagt „Gerichte antippen, die ihr essen wollt“
- AC-020: Der Wochenkopf im Kalender nennt die KW auch am Telefon („KW 53 · 28. Dez – 3. Jan“), wie „Aus Kalender“
- AC-021: Reste in der Auswahl stehen immer mit Datum („Kartoffelsuppe (Do 31.12.)“), am selben Tag mit der Tageszeit
- AC-022: Ist eine Aufgabe heute schon erledigt, ist „Erledigt“ nicht mehr die Hauptaktion (zweitrangiger Knopf)

## Entscheidungen

1. L11-01: Es zählt nur „alle verreist“ (wie „Woche füllen“, `householdAwayOn`); ist einer da, bleibt
   der Abend frei. Die verreisten Abende stehen als Zahl in der Zeile („6 verreist“).
2. L11-02: Rückfrage statt „Rückgängig“: ein beendeter Kochmodus lässt sich nicht wiederherstellen.
   Nur laufende Timer zählen; pausierte und abgelaufene gehen ohne Frage.
3. L11-03: Die Regel ist richtig (Glossar: „Anzahl, Standard 1× je Rezeptzutat“; die Liste addiert die
   Beiträge). Missverständlich war nur die Zeile. „1× je Gericht“ steht nur, wenn jeder Beitrag 1×
   aus einem Gericht ist; die Summe der Rezeptmengen heißt „Rezepte: …“.
4. L11-05: Rundung in `packages/core` (`scaleAmount`); kg, l und andere Einheiten behalten zwei
   Nachkommastellen. Die Einzahl des Artikels ist eine vorsichtige Regel für das letzte Wort
   (-eln → -el, -en → -e, Eier → Ei, -os/-as/-is → ohne s); „-chen“, „Kuchen“, „Schinken“ bleiben.
   Die Einkaufsliste rundet weiter mit `buyableQty` auf.
5. L11-07: Nur Zeilen ohne jeden Treffer werden neu; ähnliche Zeilen fragen weiter.
6. L11-08: Ein Hinweis statt Rückfrage: über Mitternacht ist erlaubt (Spec 0096).
7. L11-09: Bei „alle n Wochen“ zählt der Rhythmus ab der Woche des Termins.
8. L11-11: Schwellen nach der Summe: bis 3 „wenig Aufwand“, 4–6 „mittlerer Aufwand“, ab 7 „viel
   Aufwand“. Das Wort „Punkte“ verschwindet aus der Oberfläche.
9. L11-13: Nur die Beschriftung ändert sich; gespeichert wird weiter `trips.note` (keine Migration).
10. L11-14: Wer Testnutzer bei Google einträgt, steht schon im Text (Enrico); verglichen wird mit
    dem ersten Wort im Namen des angemeldeten Mitglieds („Enrico (Test)“ zählt auch).
11. A11-08: Der Eintrag kennt die erledigte Einmal-Aufgabe an `prev_chore_id`, das der Server
    beim Abhaken setzt und der Abgleich schon mitbringt (kein neuer Cache-Stand).
12. L11-15 „neues leeres Rezept ist vegan“: nicht nachvollziehbar – das Abzeichen im Beleg gehört zu
    „R11K Kürbissuppe“ mit Zutaten; ein leeres Rezept hat keins (`recipeDietChip`, Nachweis).
    „Uhrzeit schaltet Erinnerung ein“: gewollt (`reminder-block.tsx`), bleibt.
13. L11-12: Die e2e-Prüfung von Spec 0119 (⋯ › „Einkauf beenden …“) muss vor dem Release auf den
    Knopf `shopping-end-run` umgestellt werden (e2e ist bis dahin gesperrt).

## Daten

Gelesen: `chore_events.prev_chore_id` (schon im Cache). Keine Schema- oder Cache-Änderung.

## Umsetzung

- [x] 1. Core: freie Abende ohne Verreiste, Zeilentext (AC-001, AC-002, AC-019)
- [x] 2. Core + App: Kochmodus-Rückfrage (AC-003, AC-004)
- [x] 3. Core + App: Vorratscheck-Zeile (AC-005, AC-006)
- [x] 4. Core + App: Küchenmengen, Einzahl, Kopfzeile (AC-007, AC-008)
- [x] 5. Core + App: „Mehrere einfügen“ (AC-009)
- [x] 6. Core + App: Folgetag (AC-010)
- [x] 7. Core: Wochentage nach Reise, heutiger Tag, Aufwand (AC-011 bis AC-014)
- [x] 8. Api + App: Einmal-Aufgabe im Verlauf (AC-015)
- [x] 9. App: Einkauf (AC-016, AC-017), Reise-Titel, Einladen (AC-018), Kleinigkeiten (AC-020 bis AC-022)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; Playwright hell/dunkel,
      Telefon und Desktop

## Nachweis

- Rot zuerst: Core 30 Tests rot, Api 1 Test rot (Logs in `tmp/ux-review-11/fix-0196/red/`); danach
  Core 193 Dateien / 3956 Tests grün, `pnpm format:check && pnpm check` grün (20/20); `pnpm build:web`
  läuft in CI (lokal fehlen die `EXPO_PUBLIC_*_WEB_ORIGIN`-Werte).
- Playwright (WebKit iPhone 15 Pro und Chromium 1440×900, hell und dunkel, Daten „F0196 …“,
  danach gelöscht):
  - „Was kochen wir?“ KW 53 mit „Urlaub Mallorca“ 3.–9.1.: „6 Abende frei · 1 verreist“, So 3.1.
    fehlt in der Auswahl; KW 1 hat nur einen freien Abend und zeigt wie bisher keine Zeile.
  - Lasagne auf 5 Portionen: Kopf „5 Portionen“, „190 g Rote Linsen“, „1½ Zwiebeln“, „2½ Zehen
    Knoblauch“, „2½ Dosen“, „310 ml“; auf 1 Portion „1 Portion“, „½ Zwiebel“, „½ Zehe“.
  - Kochmodus mit laufendem Timer: „Timer läuft noch“ mit „Weiterkochen“ / „Beenden“; Weiterkochen
    bleibt, Beenden geht zur Rezeptseite.
  - Vorratscheck: „Knoblauch — Rezepte: 3 Zehen · 1× je Gericht: …“ mit „3×“, „Kichererbsen —
    125 g für Kichererbsen-Eintopf (Mi)“ mit „1×“; Reste mit Datum („Reste von Mango-Curry (Mo 21.12.)“).
  - „Mehrere einfügen“ mit „2 F0196 Zauberknollen“: Vorschau „(neu)“, nach „Einfügen“ steht der
    Artikel in der Datenbank und als Zutat im Rezept.
  - Restaurant 18 bis 17 Uhr: Hinweis „Endet am Folgetag.“
  - Haushalt: „Zu tun heute: 2 Aufgaben · mittlerer Aufwand“; neue Aufgabe „Wöchentlich“ wählt Di
    (heute) vor; Fakten „· Aufwand leicht“; nach „Erledigt“ ist der Knopf nicht mehr hervorgehoben.
  - Verlauf: erledigte Einmal-Aufgabe „Erledigt am Di 22.12. · einmalige Aufgabe“, gelöschte
    Wochenaufgabe „· Aufgabe gelöscht“.
  - Reise eintragen: Feld „Titel (optional)“; Einladen als Enrico: „… musst du sie zusätzlich …“.
- Nicht im Browser geprüft: Einkaufsbanner „… im Korb“ und Knopf „Einkauf beenden“ (ein Einkaufsgang
  wirkt auf den geteilten Haushalt; geprüft per Typprüfung und Code). iPhone-Simulator: Touch-Eingabe
  des Simulators war gestört (`dtuhidd connection invalidated`), WebKit-Läufe ersetzen ihn.
