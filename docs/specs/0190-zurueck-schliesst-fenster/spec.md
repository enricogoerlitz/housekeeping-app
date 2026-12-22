---
status: umgesetzt
datum: 2026-12-22
---

# 0190 — Zurück schließt erst das Fenster und fragt vor dem Verwerfen

**Quelle:** Review 11, Befunde A11-01, A11-02 (`tmp/ux-review-11/android-chrome.md`), D11-01
(`desktop.md`), Z11-04 (`zwei-personen.md`), K11-10 (`ki-agent.md`). Enrico hat alle „sollte“ und
„nice-to-have“ freigegeben; Fragen ohne kritischen Pfad entscheide ich selbst. **Kritischer Pfad:**
nein (nur Oberfläche und Browser-Verlauf; es wird nichts anders geschrieben, gelesen oder gelöscht).

## Ziel

Die Zurück-Taste von Android, die Maus-Zurück-Taste, das Zurück-Wischen am Mac und am iPhone wirken
wie das „‹“ oder ✕ der App: Ein offenes Fenster, Menü, die Mitteilungen, „Haushalt wechseln“, eine
Rückfrage oder das Bearbeiten eines Rezepts schließt zuerst, statt die Seite oder die App zu
verlassen. Wer etwas getippt hat, bekommt dieselbe Frage „Änderungen verwerfen?“ wie bei ✕, und
„Weiter bearbeiten“ behält alles. Löscht der Partner den Eintrag, den ein Fenster zeigt, sagt das
Fenster es und der getippte Text bleibt sichtbar.

## Nicht-Ziele

- Keine neuen Fenster in der Adresse: Menüs und Fenster ohne eigenen Parameter bleiben ohne.
- Vorwärts in ein schon geschlossenes Fenster öffnet es nicht wieder (wie bisher bei Fenstern ohne
  Adresse); ein solcher Vorwärts-Schritt bleibt auf derselben Seite.
- Andere Fenster, deren Eintrag der Partner löscht (Aufgabe, Posten), bleiben wie sie sind; dort
  gibt es schon einen Hinweis.
- Keine e2e-Tests (Auftrag bis zum Release).

## Anforderungen

### Zurück schließt die oberste Ebene

**REQ-001 — Eine Ebene nach der anderen.** Jede offene Ebene über der Seite – Fenster (`Sheet`),
Menü, Auswahlfeld am Desktop (`Popover`), Fotoansicht, Rückfrage und das Bearbeiten auf der
Rezeptseite – hat einen eigenen Eintrag im Browser-Verlauf. Zurück schließt die oberste Ebene wie
Escape bzw. ✕; erst wenn keine Ebene mehr offen ist, geht Zurück eine Seite zurück. Quelle: A11-01,
D11-01. Offline: offline vollständig.

- AC-001: Angenommen Übersicht als erste Seite des Tabs, Mitteilungen offen · Wenn ich Zurück
  drücke · Dann schließen die Mitteilungen Und ich bleibe auf der Übersicht in der App
- AC-002: Angenommen Liste mit offenem „…“-Menü (bzw. Erleben mit „Filter“ oder Sortierung
  „Zuletzt“, Übersicht mit „Haushalt wechseln“) · Wenn ich Zurück drücke · Dann schließt das Menü
  bzw. Fenster Und die Seite bleibt · Wenn ich noch einmal Zurück drücke · Dann geht es zur Seite
  davor
- AC-003: Angenommen Liste › „…“ › „Liste leeren …“, die Rückfrage steht · Wenn ich Zurück drücke ·
  Dann schließt nur die Rückfrage, nichts wird geleert
- AC-004: Angenommen ein Menü wählt einen Eintrag, der eine andere Seite oder ein Fenster öffnet ·
  Dann bleibt kein toter Verlaufseintrag: Einmal Zurück (bzw. ✕) führt zurück zur Seite mit dem
  Menü, ein weiteres Zurück zur Seite davor
- AC-005: Angenommen ein Fenster mit Adresse ist offen und darüber eine Rückfrage · Wenn ich in der
  App „‹“ oder ✕ wähle, oder nach „Löschen“ die Seite verlassen wird · Dann geht die App in einem
  Schritt über die Einträge der Ebenen hinweg zurück, nie nur einen Eintrag einer Ebene

**REQ-002 — Zurück fragt wie ✕.** Zurück auf einem Fenster mit Eingaben, auch einem mit Adresse
(`?posten=`, `?fenster=neu-aufgabe`, `?eintrag=`), und auf dem Bearbeiten eines Rezepts geht den Weg
von Escape: Das Fenster bzw. die Seite fragt „Änderungen verwerfen?“, wenn etwas geändert ist. Der
Verlaufseintrag bleibt, bis entschieden ist. Quelle: A11-02, D11-01. Offline: offline vollständig.

- AC-006: Angenommen Posten „F0190 Nudeln“ offen, bei Zusatz „test“ getippt · Wenn ich Zurück drücke
  · Dann steht „Änderungen verwerfen?“ Und das Fenster mit „test“ bleibt · Wenn ich „Weiter
  bearbeiten“ wähle · Dann steht „test“ noch da Und ein weiteres Zurück fragt erneut
- AC-007: Angenommen dieselbe Rückfrage · Wenn ich „Verwerfen“ wähle · Dann schließt das Fenster Und
  die Liste bleibt Und ein weiteres Zurück geht zur Seite davor
- AC-008: Angenommen Rezept „F0190 Suppe“ im Bearbeiten, Titel geändert · Wenn ich Zurück drücke ·
  Dann steht „Änderungen verwerfen?“ Und ich bleibe im Bearbeiten · Angenommen nichts geändert ·
  Wenn ich Zurück drücke · Dann endet nur das Bearbeiten, das Rezept bleibt offen
- AC-009: Angenommen „Rezept anlegen“, „Aufgabe anlegen“ oder „Reisetasche anlegen“ mit Text ·
  Wenn ich Zurück drücke · Dann steht „Änderungen verwerfen?“ Und die Seite bleibt
- AC-010 (Rand): Angenommen ein Fenster ohne Eingaben · Wenn ich Zurück drücke · Dann schließt es
  ohne Frage

**REQ-003 — iPhone.** Das Zurück-Wischen am linken Rand in Safari ist dasselbe Ereignis; es
schließt ebenso zuerst die Ebene. Quelle: Auftrag. Offline: offline vollständig.

- AC-011: Angenommen iPhone, Safari, Mitteilungen offen · Wenn ich vom linken Rand wische · Dann
  schließen die Mitteilungen Und die Seite bleibt

### Gelöschter Eintrag im offenen Fenster

**REQ-004 — Das Kalenderfenster sagt, dass der Eintrag weg ist.** Löscht der Partner den Eintrag,
während ich sein Fenster offen habe, bleibt das Fenster offen, oben steht „„Suppe“ wurde gelöscht.
Dein Text bleibt hier, bis du das Fenster schließt.“, alles Getippte bleibt sichtbar und kopierbar,
Speichern geht nicht mehr; ✕ schließt ohne weitere Frage. Stellt Spec 0021, AC-027 wieder her (das
Fenster verschwand bisher still). Quelle: Z11-04. Offline: offline lesend (der Hinweis kommt mit
dem nächsten Abgleich).

- AC-012: Angenommen Eintrag „F0190 Suppe“ offen, Zusatz „Mit Brot“ getippt · Wenn Nadja den
  Eintrag löscht · Dann bleibt das Fenster mit „Mit Brot“ offen Und zeigt „„F0190 Suppe“ wurde
  gelöscht …“ · Wenn ich ✕ wähle · Dann schließt es
- AC-013 (Rand): Angenommen `/kalender?eintrag=<unbekannte ID>` direkt geladen · Dann öffnet sich
  nichts und „Diesen Eintrag gibt es nicht mehr“ erscheint (Spec 0019, AC-052, unverändert)

### KI-Agent

**REQ-005 — Zurück in den offenen Chat (K11-10).** „KI-Agent“ in der Seitenleiste (bzw. unter
„Verwalten“) öffnet den Bereich so, wie man ihn zuletzt verlassen hat, also den zuletzt offenen
Chat, wie es die Tabs der Hauptbereiche schon tun. Quelle: K11-10. Offline: offline lesend (der
Chat lädt seine Nachrichten online, ADR-0018).

- AC-014: Angenommen Chat „F0190 Probe“ offen, dann „Liste“ · Wenn ich in der Seitenleiste
  „KI-Agent“ wähle · Dann öffnet `/ki-agent?chat=<id>` mit diesem Chat, nicht ein leerer Chat
- AC-015 (Rand): Angenommen der KI-Agent war in dieser Sitzung noch nicht offen · Wenn ich
  „KI-Agent“ wähle · Dann öffnet die Startseite des Bereichs wie bisher

## Entscheidungen

1. **Ein Mechanismus für alle Ebenen.** `packages/ui` führt eine Liste offener Ebenen
   (`useBackLayer`); `Sheet`, `Menu`, `Popover`, `PhotoViewer` und das Bearbeiten der Rezeptseite
   melden sich dort mit ihrem Escape-Weg an. `url-state.ts` gibt jeder Ebene ohne eigenen
   Adress-Eintrag einen Verlaufseintrag (Kopie der Seite) und ruft bei Zurück den Escape-Weg der
   obersten Ebene auf; Fenster mit Adresse behalten ihren Eintrag und bekommen die Ebene
   zugeordnet. Kein Code je Bildschirm. Die Entscheidungen sind reine Funktionen in core
   (`back-layers.ts`). Von mir entschieden.
2. **Zurück stellt den Eintrag erst wieder her, dann fragt die Ebene.** Der Browser hat den Eintrag
   schon verlassen, wenn die App davon erfährt. Die App legt ihn sofort wieder an und ruft Escape;
   schließt die Ebene, geht sie wie bei ✕ selbst zurück. So bleibt bei „Weiter bearbeiten“ der
   Eintrag da (A11-02 „der Verlaufseintrag bleibt, bis entschieden ist“). Von mir entschieden.
3. **Navigation API als Voraussetzung.** Einträge der Ebenen sind Kopien der Seite mit derselben
   Router-ID; nur der Schlüssel und der Index der Navigation API (Chromium, Safari ab 26.2,
   Firefox) unterscheiden sie sicher. Ohne sie bleibt alles wie bisher. Grenze, von mir
   entschieden.
4. **Verlaufsschreiben wartet auf das eigene Zurück.** Schließt eine Ebene selbst (Auswahl im
   Menü, ✕), geht die App einen Eintrag zurück. Bis der Browser das gemeldet hat, warten
   `pushState`, `replaceState` und `go` des Routers und der App (sonst landet die neue Seite auf
   dem Eintrag, den das Zurück gleich entfernt). Ein neues Fenster mit Adresse, das aus einer
   Ebene heraus öffnet, wartet einen Takt, damit eine schließende Ebene vorher zurückgeht. Von mir
   entschieden.
5. **Rückfrage bei Zurück = Escape-Weg, nicht „Abbrechen“.** Escape, ✕ und Zurück sind derselbe
   Weg (`Sheet.onClose`); Fenster mit Eingaben rufen dort `discardFirst`. Von mir entschieden.
6. **K11-10:** Nachgestellt: Die Seitenleiste führte immer auf `/ki-agent`, also in einen neuen
   Chat. Einträge unter „Verwalten“, die Startseite eines Bereichs sind, gehen jetzt wie die Tabs
   dorthin, wo man den Bereich verlassen hat (`manageEntryHref` in core, `place.ts`). Ob die Karte
   dann noch übernehmbar ist, entscheidet weiter Spec 0067, Entscheidung 24; das ist hier nicht
   geändert. Von mir entschieden.
7. **Z11-04:** Das Kalenderfenster bleibt für einen einmal gezeigten Eintrag offen, solange die
   Adresse ihn nennt; der Hinweis steht oben im Fenster (nicht als Toast, der verschwindet).
   Ersetzt für dieses Fenster das stille Schließen (Kommentar zu Spec 0019, AC-052 in
   `calendar-screen.tsx`). Weil der Eintrag fehlt, schließt „Fertig“ ebenfalls ohne Speichern und
   ohne Frage; der Hinweis hat es vorher gesagt. Von mir entschieden.
8. **Grenzen.** (a) Ohne Navigation API bleibt Zurück wie bisher. (b) Chrome darf Einträge, die
   ohne Tipp angelegt wurden, beim Zurück-Knopf überspringen („history manipulation
   intervention“); die Ebenen-Einträge entstehen beim Öffnen, also mit dem Tipp. Auf einem echten
   Android-Gerät ist das ungeprüft (Playwright-Chromium und Maus-Zurück am Desktop bestanden).
   (c) Das Zurück-Wischen in Safari lässt sich im Simulator nicht auslösen (idb-Wischen erreicht
   die Geste nicht); geprüft wurde mit Safaris Zurück-Knopf, der denselben Verlaufsschritt
   auslöst. (d) Im Kalenderfenster eines gelöschten Eintrags reagieren Auswahlchips noch auf
   Tippen; gespeichert wird nichts.

## Daten

Entfällt: nichts wird gelesen, geschrieben oder gelöscht, das es nicht schon gab.

## Umsetzung

- [x] 1. core `back-layers.ts`: welche Ebene ein Zurück verlassen hat, Einträge kürzen, Einträge
      über einem Ziel zählen (AC-001 bis AC-005), Unit-Tests rot zuerst
- [x] 2. ui `back-layer.ts` + Anmeldung in `Sheet`, `Menu`, `Popover`, `PhotoViewer` (AC-001 bis
      AC-003), Tests rot zuerst
- [x] 3. `url-state.ts`: Einträge der Ebenen, Zurück ruft Escape, Warten auf das eigene Zurück,
      `useOriginBack`/✕ springen über Ebenen (AC-001 bis AC-010)
- [x] 4. Rezeptseite: Bearbeiten als Ebene (AC-008)
- [x] 5. Kalenderfenster bleibt bei gelöschtem Eintrag mit Hinweis (AC-012, AC-013)
- [x] 6. K11-10 nachstellen und lösen oder begründen
- [x] 7. Prüfen wie Nutzende: Playwright Pixel 7 und Desktop, hell und dunkel; iPhone-Simulator
      einmal (AC-011)
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- Rot zuerst: `tmp/ux-review-11/fix-0190/red/` (core `back-layers`, core `manageEntryHref`, ui
  `back-layer`; Vorher-Lauf `01-survey-before.log`: Zurück verließ bei Mitteilungen, „Haushalt
  wechseln“, Filter, Sortierung, „…“-Menü die Seite, bei „Neu“ die App-Seite).
- Unit: core `back-layers.test.ts` 10, `place.test.ts` (AC-014 + Rand); ui `back-layer.test.tsx` 7
  (Sheet, Rückfrage über Fenster, Menu, Popover, PhotoViewer).
- Playwright (eigener Dev-Server, Pixel-7-Größe 360/412 px und Desktop 1280 px, hell und dunkel;
  Chromium, Posten zusätzlich WebKit): AC-001/002 alle sechs Ebenen 6/6 (Zurück schließt, Seite
  bleibt, zweites Zurück zur Seite davor); AC-003 1/1; AC-004 Menü → Dauerposten und Rezept-„…“ →
  „Mit KI ändern“ 2/2; AC-005 Löschen mit Rückfrage → Erleben in einem Schritt 1/1; AC-006/007
  Posten 3/3 (Chromium hell, dunkel, WebKit); AC-008 Rezept-Bearbeiten hell und dunkel 2/2;
  AC-009 drei Fenster 3/3; AC-010 1/1; Maus-Zurück-Taste (CDP) Posten 1/1; AC-012 hell und dunkel
  2/2; AC-014 1/1.
- iPhone-Simulator (Safari, hell): Mitteilungen + Zurück schließt, Seite bleibt; Posten mit Zusatz:
  Zurück fragt, „Weiter bearbeiten“ behält, erneutes Zurück fragt wieder, „Verwerfen“ schließt.
- `pnpm format:check && pnpm check && pnpm build:web` grün.
