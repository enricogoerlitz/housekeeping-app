---
status: umgesetzt
datum: 2026-12-10
---

# 0107 — Runde 10.12.: Einkaufen, Tastatur, Neuer Chat, Zutat, Seitenspalte

**Quelle:** Enrico, 10.12.2026: Herkunft im Einkaufen sehen; die Tastatur im Einkaufen und auf der
Einkaufsliste mit Scrollen oder einem Tipp wegbekommen; im AI Agent nach „Neuer Chat“ gleich
tippen können; in der Rezeptansicht eine Zutat antippen und nur sie bearbeiten; am Computer
beginnt der nächste geöffnete Eintrag in der Seitenspalte oben. **Kritischer Pfad:** nein (Anzeige
und Bedienung; Zutaten werden über den vorhandenen Speicherweg der Rezeptseite gespeichert).

## Ziel

Im Laden sehe ich bei jedem Posten, für welches Gericht er ist. Die Tastatur geht weg, sobald ich
in der Liste scrolle oder auf den Knopf im leeren Feld tippe. Nach „Neuer Chat“ kann ich sofort
lostippen. In der Rezeptansicht ändere ich eine Zutat mit einem Tipp, ohne in den Bearbeiten-Modus
zu wechseln. Am Computer beginnt jeder neu geöffnete Eintrag rechts oben.

## Nicht-Ziele

- Der Einkaufsgang (welche Posten zu diesem Einkauf gehören, „ein andermal“) bleibt, wie er ist;
  er zieht in einer eigenen Spec in die Datenbank.
- Der Kochmodus ändert sich nicht: ein Tipp auf eine Zutat tut dort weiter nichts.
- Das Öffnen der Seite „AI Agent“ selbst (aus der Leiste) setzt keinen Cursor; nur „Neuer Chat“.
- Keine Herkunft in der Einkaufsliste selbst (dort steht sie beim Antippen im Fenster „Posten“).

## Anforderungen

### Einkaufen

**REQ-001 — Herkunft unter dem Posten.** In „Einkaufen“ steht unter dem Namen eines Postens eine
kleine, gedämpfte zweite Zeile mit seinen Herkünften, wie das Fenster „Posten“ sie unter
„Herkunft“ listet, getrennt mit „ · “ („Lasagne (Mo) · Pancakes (Di)“). Lange Zeilen enden nach
einer Zeile mit „…“. Ein Posten nur „von Hand“ hat keine zweite Zeile. Offline: offline
vollständig (liest nur den Cache).

- AC-001: Angenommen „Milch“ kommt aus „Lasagne (Mo)“ und „Pancakes (Di)“ · Wenn ich „Einkaufen“
  öffne · Dann steht unter „Milch“ „Lasagne (Mo) · Pancakes (Di)“
- AC-002: Angenommen „Brot“ steht nur von Hand auf der Liste · Wenn ich „Einkaufen“ öffne · Dann
  hat „Brot“ keine zweite Zeile
- AC-003: Angenommen ein Posten mit fünf langen Herkünften · Dann ist seine zweite Zeile eine Zeile
  hoch und endet mit „…“
- AC-004: Angenommen „Milch“ kommt aus „Lasagne (Mo)“, zweimal von Hand und aus „regelmäßig“ · Dann
  ist die Zeile „Lasagne (Mo) · regelmäßig“ (Reihenfolge wie im Fenster, „von Hand“ nicht dabei)

**REQ-002 — Tastatur weg mit Scrollen oder einem Tipp.** In „Einkaufen“ und auf der
Einkaufsliste schließt ein Wischen über die Liste die Tastatur des Felds „+ Posten hinzufügen“
bzw. „Was fehlt?“ (wie in der Suche der Rezepte, Spec 0070). Steht der Cursor im leeren Feld, ist
der Knopf „Hinzufügen“ (+) durch „Tastatur schließen“ (˅) ersetzt; ein Tipp schließt die
Tastatur. Mit Text ist es wieder „Hinzufügen“. Gilt auf Geräten mit Touch; am Computer bleibt das
ausgegraute +. Offline: offline vollständig.

- AC-005: Angenommen „Einkaufen“ am Handy und der Cursor in „+ Posten hinzufügen“ · Wenn ich die
  Liste mit dem Finger verschiebe · Dann hat das Feld keinen Cursor mehr
- AC-006: Angenommen die Einkaufsliste am Handy und der Cursor in „Was fehlt?“ · Wenn ich die Liste
  mit dem Finger verschiebe · Dann hat das Feld keinen Cursor mehr
- AC-007: Angenommen der Cursor im leeren Feld „+ Posten hinzufügen“ am Handy · Dann steht rechts
  „Tastatur schließen“ statt „Hinzufügen“ · Wenn ich ihn tippe · Dann hat das Feld keinen Cursor
  mehr Und es steht wieder „Hinzufügen“ (ausgegraut)
- AC-008: Angenommen der Cursor in „Was fehlt?“ am Handy · Wenn ich „2 Käse“ tippe · Dann steht
  „Hinzufügen“ da Und nach dem Hinzufügen bleibt der Cursor im Feld und rechts steht „Tastatur
  schließen“
- AC-009: Angenommen der Computer und der Cursor im leeren Feld „Was fehlt?“ · Dann steht dort das
  ausgegraute „Hinzufügen“ und kein „Tastatur schließen“

### AI Agent

**REQ-003 — „Neuer Chat“ setzt den Cursor.** Ein Tipp auf „Neuer Chat“ leert die Seite und setzt
den Cursor ins Eingabefeld, auf dem iPhone mit Tastatur. Der Fokus geschieht im Tipp selbst
(`focusAfterChange`), sonst öffnet iOS die Tastatur nicht. Ein neuer Chat, der nach dem Löschen
des offenen Chats im Verlauf entsteht, setzt keinen Cursor (das Fenster „Verlauf“ ist offen).
Offline: wie bisher (der Agent braucht Netz; das Feld ist offline gesperrt, dann kein Cursor).

- AC-010: Angenommen am Handy ein Chat mit einer Nachricht · Wenn ich „Neuer Chat“ tippe · Dann
  ist die Seite leer Und der Cursor steht im Eingabefeld
- AC-011: Angenommen am Computer ein Chat mit einer Nachricht · Wenn ich „Neuer Chat“ klicke ·
  Dann ist die Seite leer Und der Cursor steht im Eingabefeld

### Rezept

**REQ-004 — Zutat in der Rezeptansicht antippen.** In der Rezeptansicht (nicht im
Bearbeiten-Modus) öffnet ein Tipp auf eine Zutat das Fenster „Zutat bearbeiten“ für genau diese
Zutat (dasselbe wie im Bearbeiten-Modus, Spec 0095, REQ-007). „Speichern“ im Fenster speichert sofort, die
Seite bleibt in der Ansicht. ⋯ → „Zutat bearbeiten“ tut dasselbe. „Ist alle“ (Korb) und ⋯ bleiben
eigene Knöpfe. Der Kochmodus bleibt, wie er ist. Offline: offline lesend; ein Tipp zeigt
„Offline – zum Bearbeiten brauchst du Netz“, die Zeile bleibt normal lesbar.

- AC-012: Angenommen das Rezept „Linsensuppe“ in der Ansicht mit „200 g Rote Linsen“ · Wenn ich auf
  „Rote Linsen“ tippe · Dann geht „Zutat bearbeiten“ für „Rote Linsen“ auf (Menge „200 g“)
- AC-013: Angenommen „Zutat bearbeiten“ für „Rote Linsen“ ist offen · Wenn ich die Menge auf „250 g“
  ändere und „Speichern“ tippe · Dann ist das Fenster zu Und die Zeile zeigt „250 g“ Und die
  Seite ist nicht im Bearbeiten-Modus (kein „Speichern“)
- AC-014: Angenommen „Linsensuppe“ in der Ansicht · Wenn ich ⋯ → „Zutat bearbeiten“ wähle · Dann
  geht dasselbe Fenster auf Und die Seite ist nicht im Bearbeiten-Modus
- AC-015: Angenommen offline · Wenn ich auf „Rote Linsen“ tippe · Dann geht kein Fenster auf Und
  es erscheint „Offline – zum Bearbeiten brauchst du Netz“
- AC-016: Angenommen „Linsensuppe“ in der Ansicht · Wenn ich auf den Korb von „Rote Linsen“ tippe
  · Dann steht „Rote Linsen steht auf der Liste“ Und kein Fenster ist offen

### Seitenspalte am Computer

**REQ-005 — Neuer Eintrag beginnt oben.** Öffne ich am Computer in Rezepte, Restaurants oder
Aktivitäten einen Eintrag neben der Liste, scrolle in ihm nach unten und öffne einen anderen,
beginnt der neue oben. Dasselbe gilt für jede andere Liste mit Spalte daneben (`ListDetail`:
Aufgaben, Artikel, Märkte, Einstellungen, Packtaschen), für das Tages-Fenster des Kalenders bei
einem anderen Tag und für das Fenster „Artikel 1 von 3“ (neue Artikel prüfen) beim nächsten
Artikel. Offline: offline vollständig.

- AC-017: Angenommen Rezepte am Computer, „Lasagne“ rechts offen und nach unten gescrollt · Wenn
  ich „Linsensuppe“ öffne · Dann steht „Linsensuppe“ rechts ganz oben (Scroll 0)
- AC-018: Angenommen Restaurants am Computer, ein Restaurant rechts offen und nach unten gescrollt
  · Wenn ich ein anderes öffne · Dann steht es ganz oben
- AC-019: Angenommen Aktivitäten am Computer, eine Aktivität rechts offen und nach unten
  gescrollt · Wenn ich eine andere öffne · Dann steht sie ganz oben
- AC-020: Angenommen ein Eintrag rechts offen und nach unten gescrollt · Wenn sich an ihm etwas
  ändert (z. B. Sync) · Dann bleibt die Spalte, wo sie ist
- AC-021: Angenommen das Tages-Fenster bzw. „Artikel 1 von 3“ nach unten gescrollt · Wenn ein
  anderer Tag bzw. der nächste Artikel kommt · Dann beginnt er oben Und derselbe Tag bzw. Artikel
  bleibt, wo er ist

## Entscheidungen

1. REQ-001: Die Zeile nimmt genau die Herkünfte des Fensters (`originRows`, mit Tag in Klammern
   wie im Glossar „Herkunft“), neue reine Funktion `originLine` in `core`. Trenner „ · “ wie in
   Enricos Beispiel. Von mir entschieden.
2. REQ-002, Knopf: ein Symbol statt „Fertig“, weil DESIGN.md („Senden“) im runden Eingabefeld nur
   Symbole mit Namen erlaubt („Kein Text-Knopf“). Das Symbol ist ˅ (`chevron-down`, Name
   „Tastatur schließen“) in `soft` statt im Akzent: es ist keine Hauptaktion; der Pfeil nach
   unten ist das gewohnte „Tastatur einklappen“ von iOS. Lucide hat kein „Tastatur nach unten“.
   Am Computer gibt es keine Bildschirmtastatur, dort bleibt das + (`useFinePointer`). Von mir
   entschieden.
3. REQ-002, Scrollen: `useListDragDismiss` (Spec 0070) um den Inhalt beider Seiten; erst ein
   echtes Wischen (12 pt) schließt, ein Tipp auf einen Posten nicht.
4. REQ-003: Nur der Knopf „Neuer Chat“ fokussiert; er ruft `focusAfterChange` im Tipp (auf dem
   iPhone hält ein verborgenes Feld die Tastatur, bis das Eingabefeld sie übernimmt). Kein Pfad
   bleibt ohne Cursor, in dem Enrico „Neuer Chat“ tippt; das Löschen im Verlauf ist kein Tipp auf
   „Neuer Chat“ und bleibt wie bisher.
5. REQ-004: Heute tut ein Tipp auf eine Zutat in der Ansicht nichts (nur Korb und ⋯ sind Knöpfe),
   im Kochmodus ebenfalls nichts (keine Häkchen) – es gibt also kein Verhalten, das weichen muss.
   ⋯ → „Zutat bearbeiten“ öffnete bisher den Bearbeiten-Modus mit dem Fenster (Spec 0037, AC-002);
   gleiche Beschriftung, gleiches Tun: jetzt auch ohne Bearbeiten-Modus (ersetzt Spec 0037,
   AC-002). Gespeichert wird wie „+ Zutat“ der Ansicht (Spec 0056, REQ-001, `readViewSave` +
   `saveNow`); ist der Artikel inzwischen auf einem anderen Gerät gelöscht, öffnet sich wie dort
   der Bearbeiten-Modus mit der orangen Zeile (Spec 0056, AC-008) – der einzige Weg dorthin.
6. REQ-005: `ListDetail`, `DockedPanel` und `Sheet` bekommen einen Schlüssel des gezeigten
   Eintrags (`detailKey`, `contentKey`); ändert er sich, beginnt die Spalte oben. `ListDetail` und
   `DockedPanel` bauen ihre ScrollView neu auf (wie die Spalte neben dem Chat des Agents seit Spec
   0075); `Sheet` scrollt nach oben, weil seine ScrollView Zustand für die Tastatur hält.
   Betroffen und behoben: Rezepte, Restaurants, Aktivitäten, Aufgaben (Liste und Verlauf),
   Artikel, Märkte, Einstellungen, Packtaschen, das Tages-Fenster des Kalenders und „Artikel 1 von
   3“. Ohne den Fehler: die Spalte neben dem AI Agent (schon so gebaut); alle anderen Fenster
   öffnen jedes Mal neu und beginnen oben.

## Daten

Liest Einkaufsposten mit Beiträgen (Cache). REQ-004 schreibt die Zutaten des Rezepts über
`saveRecipePage` wie bisher. Keine Schema-Änderung, keine neuen personenbezogenen Daten.

## Umsetzung

- [x] 1. core: `originLine`; Unit-Tests rot zuerst (AC-001–AC-004)
- [x] 2. App: zweite Zeile in „Einkaufen“ (AC-001–AC-003)
- [x] 3. App: Wischen schließt Tastatur in „Einkaufen“ und Liste; Knopf „Tastatur schließen“
      (AC-005–AC-009)
- [x] 4. App: „Neuer Chat“ fokussiert im Tipp (AC-010, AC-011)
- [x] 5. App: Zutat antippen und ⋯ „Zutat bearbeiten“ in der Ansicht (AC-012–AC-016); e2e
      `rundgang-rezepte-kochmodus` (Spec 0037, AC-004) und `rundgang-essen` (Zeilen-Auswahl)
      angepasst
- [x] 6. ui: `ListDetail detailKey`, `DockedPanel contentKey`, `Sheet contentKey`; Unit-Tests rot
      zuerst; alle Nutzer geben den Schlüssel (AC-017–AC-021)
- [x] 7. e2e `rundgang-runde-1012-0107.spec.ts` (Handy und Computer), rot zuerst
- [x] 8. Selbsttest: Computer per Playwright, iPhone-Simulator, hell und dunkel
- [x] Nachweis: `pnpm format && pnpm check` grün

## Nachweis

- Unit rot zuerst: `shopping-list.test.ts` „originLine“ 3 rot (`originLine is not a function`);
  `list-detail.test.tsx` AC-017 und `docked-panel.test.tsx` „contentKey“ (Computer und Handy) rot
  (Scroll blieb 600 bzw. 400); `overlay.test.tsx` „Sheet contentKey“ rot (blieb 300). Danach grün;
  `pnpm check` grün (ui 2181 Tests, Abdeckung 96 % Zeilen).
- e2e rot zuerst (gegen den Dev-Server dieses Zweigs, ohne Datenbank-Reset, eigener Haushalt):
  `rundgang-runde-1012-0107` 12 von 14 rot – keine Herkunftszeile, Cursor blieb nach dem Wischen,
  kein „Tastatur schließen“, kein Cursor nach „Neuer Chat“ (Handy und Computer), Zeile nicht
  antippbar, ⋯ öffnete den Bearbeiten-Modus, Spalte blieb bei 400 px (Rezepte, Restaurants,
  Aktivitäten). AC-009 und AC-016 waren schon grün (sichern Bestehendes). Danach 14/14 grün.
- Verwandte e2e grün: `rundgang-listen-0076`, `rundgang-agent-eingabe-0075`,
  `rundgang-agent-desktop-0075`, `rundgang-einkauf-tastatur-1204`, `rundgang-fokus-fenster`
  („composers that stay open“). Nicht lokal gelaufen, weil sie die geteilten Demodaten ändern:
  `rundgang-rezepte-kochmodus`, `rundgang-essen` (nur typgeprüft).
- iPhone-Simulator (iPhone 17, iOS 27.2, Safari, hell und dunkel): Herkunft unter den Posten;
  Cursor in „+ Posten hinzufügen“ zeigt ˅, ein Tipp schließt die Tastatur; Wischen über die Liste
  schließt sie in „Einkaufen“ und auf der Liste; „Neuer Chat“ öffnet die Tastatur sofort; Tipp auf
  „Zwiebeln“ in der Lasagne öffnet „Zutat bearbeiten“ mit Tastatur, „Abbrechen“ lässt die Ansicht.
  Geprüft in Safari, nicht als Web-App vom Home-Bildschirm (gleiche Touch-Ereignisse).
