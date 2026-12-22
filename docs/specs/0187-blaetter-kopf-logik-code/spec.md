---
status: umgesetzt
datum: 2026-12-22
---

# 0187 — Blätter, Kopf, Logik und Code (Review 10)

**Quelle:** UX-Review 10 (22.12.2026), `tmp/ux-review-10/blaetter-kopf-logik.md` B10-01 bis B10-16 und
`tmp/ux-review-10/code.md` C10-02, C10-03, C10-06 bis C10-10; Paket 0187 in `tmp/ux-review-10/PAKETE.md`.
Enrico hat alle „sollte“ und nice-to-have freigegeben. **Kritischer Pfad:** ja: Anmeldung (Abmelden
vergisst Entwürfe, C10-02).

## Ziel

Was man auf einer Seite getippt und nicht gesendet hat, sieht nach dem Abmelden niemand und in einem
anderen Haushalt keiner. Ein Rezept aus „Was kochen wir?“ liegt sichtbar über dem Fenster, das große
Tagesfenster behält seinen Kopf, „Verwalten“ beginnt bei jedem Öffnen oben mit dem richtigen Zurück.
Dazu Kleinkram in Köpfen, Wörtern und Logik und Aufräumarbeiten im Code ohne geändertes Verhalten.

## Nicht-Ziele

- Sport (B10-14 „Training eintragen ↗“ und „+ Training hinzufügen“): nicht angefasst.
- Fenster-Einblendung, Tastaturwege und „Weiter bearbeiten“ allgemein (C10-05): Paket 0184. Agent-Chat
  und Auswahl-Knopf-Blinken (S10-09): Paket 0185. Wischen und Navigation: Paket 0186.

## Anforderungen

### Entwürfe und Anmeldung

**REQ-001 — Entwürfe gehören zur Sitzung und zum Haushalt.** Abmelden vergisst alle gemerkten
Entwürfe (`useKeptDraft`); „Was fehlt?“ merkt seinen Text je Haushalt. Quelle: C10-02. Offline: offline
vollständig (nur Speicher im Gerät).

- AC-001: Angenommen „R10d Entwurf“ steht ungesendet in „Was fehlt?“ · Wenn ich mich abmelde und als
  „Nadja (Test)“ anmelde · Dann ist „Was fehlt?“ leer
- AC-002: Angenommen „R10d Entwurf“ steht in „Was fehlt?“ von „Enrico & Nadja“ · Wenn ich zu „Test“
  wechsle · Dann ist „Was fehlt?“ dort leer Und zurück in „Enrico & Nadja“ steht der Text wieder

### Fenster und Seiten

**REQ-002 — Rezept über „Was kochen wir?“.** Ein aus dem Fenster geöffnetes Rezept liegt sichtbar
darüber; zurück steht das Fenster mit der Auswahl wieder da. Quelle: B10-01. Offline: offline lesend.

- AC-003: Angenommen „Was kochen wir?“ mit „Chili sin Carne“ angehakt · Wenn ich das Buch-Symbol
  tippe · Dann steht die Rezeptseite „Chili sin Carne“ im Bild Und „‹ Kalender“ führt zurück ins
  Fenster mit „Chili sin Carne“ angehakt

**REQ-003 — Tagesfenster ganz oben.** Am Handy liegt ein Fenster der Seite (`aside`) über dem
Seitenkopf. Quelle: B10-02. Offline: offline lesend.

- AC-004: Angenommen das Tagesfenster „Mi 23. Dezember“ · Wenn ich es ganz hochziehe · Dann stehen
  Griff und ✕ über dem Seitenkopf und lassen sich bedienen

**REQ-004 — PWA-Kaltstart ohne Schwarz.** Quelle: B10-03. Nicht gebaut (Entscheidung 8).

- AC-005: Angenommen die installierte App im Dunkelmodus · Wenn ich sie kalt starte · Dann kommt
  sofort eine dunkle Fläche oder das Startbild, ohne Creme

**REQ-005 — „Verwalten“ neu geöffnet.** Aus einem Tab geöffnet beginnt „Verwalten“ oben und führt
zurück zu diesem Tab; zurück von einer Unterseite bleibt die Stelle. Quelle: B10-04. Offline: offline
lesend.

- AC-006: Angenommen „Verwalten“ war aus „Kalender“ offen und gescrollt · Wenn ich es aus „Liste“
  öffne · Dann steht „‹ Liste“ da Und die Seite beginnt oben

**REQ-006 — Auswahl-Knopf unter einem Menü.** Liegt ein Menü oder Fenster über dem Knopf, behält er
seinen Zustand. Quelle: B10-05. Offline: offline lesend.

- AC-007: Angenommen „Sommerfest“ oben, der Auswahl-Knopf weicht „Einplanen“ · Wenn ich ⋯ öffne ·
  Dann bleibt der Knopf weg

**REQ-007 — Fenster ohne Zwischenbild.** Quelle: B10-06, B10-07, B10-08, B10-15. Offline: offline
lesend.

- AC-008: Angenommen „Reisetaschen“ · Wenn ich „Urlaub Mallorca“ unter „Kommende Packlisten“ tippe
  · Dann zeigt kein Bild der Einblendung die Formularspitze
- AC-009: Angenommen „Was soll auf die Liste?“ · Wenn ich „Weiter: 4 Gerichte“ tippe · Dann steht
  „Was brauchst du?“ im Kopf zwischen „‹ Zurück“ und „32 übernehmen“, ohne Zeilensprung
- AC-010: Angenommen die Übersicht · Wenn ich das Kalender-Symbol einer Karte tippe · Dann zeigt
  kein Bild die Tab-Leiste über dem Fenster (nicht gebaut, Entscheidung 9)
- AC-011: Angenommen ein Fenster öffnet · Dann zeigt das erste Bild den Anfang der Bewegung (nicht
  gebaut, Entscheidung 9)

### Köpfe

**REQ-008 — Fensterkopf und Kopfsymbole.** Am Handy hat das Zeitraum-Fenster Titel und ✕ (nichts zu
bestätigen); in „Änderungen verwerfen?“ steht „Verwerfen“ dunkel und „Weiter bearbeiten“ grau; die
Glocke steht vorn, die anderen Kopfsymbole bleiben an ihrem Platz. Quelle: B10-12, B10-16. Offline:
offline lesend.

- AC-012: Angenommen „Urlaub & Reisen“ am Handy · Wenn ich „Alle Zeiträume“ tippe · Dann hat das
  Fenster „Zeitraum“ ein ✕ und kein „Fertig“ Und am Desktop bleibt „Fertig“
- AC-013: Angenommen „Haushalt“ ohne Mitteilung, „+“ vor ⊞ und Profil · Wenn eine
  Mitteilung kommt · Dann erscheint die Glocke links davon Und „+“ bleibt an seiner Stelle

### Wörter und Logik

**REQ-009 — Wörter und Logik.** Quelle: B10-09, B10-10, B10-11, B10-13, B10-14. Offline: offline
lesend.

- AC-014: Angenommen „Einstellungen › Darstellung › Ansicht“ · Dann stehen „Standard“, „KI Mitte ·
  Liste“, „KI Mitte · Haushalt“, „KI rechts · Liste“, „KI rechts · Haushalt“
- AC-015: Angenommen „Lasagne“ mit „Gekocht: Montag, 21. Dezember“ · Wenn ich die Zeile tippe ·
  Dann öffnet der Eintrag als Fenster über dem Rezept Und ein Eintrag von heute heißt „heute geplant“
- AC-016: Angenommen „Was soll auf die Liste?“ zeigt „22.–28. Dez“ mit Gerichten nur in KW 52 ·
  Dann heißt die Gruppe „KW 52“, nicht „22.–27. Dez“
- AC-017: Angenommen „Bad putzen“, wöchentlich Mo, fällig seit gestern · Wenn ich die Aufgabe öffne ·
  Dann steht „Fällig seit gestern (Mo 21.12.)“, nicht „Nächstes Mal Mo 21.12.“
- AC-018: B10-14 nicht gebaut (Sport, Entscheidung 10)

### Code

**REQ-010 — Schließsperre endet.** Die Sperre „Fenster schließt gerade“ endet spätestens nach 1 s,
auch wenn die Seite, die sie setzte, verschwunden ist. Quelle: C10-03. Offline: offline vollständig.

- AC-019: Angenommen eine Seite setzt die Sperre und verschwindet · Wenn später ein Fenster öffnen
  soll · Dann öffnet es

**REQ-011 — Aufräumen ohne Verhaltensänderung.** Gemeinsame Helfer einmal (`dom-input.ts`), ein
Integrationstest Tastatur–Fenster–schwebendes Feld, Tests räumen auf. Quelle: C10-06 bis C10-10.

- AC-020: Angenommen `packages/ui` · Dann definiert nur `dom-input.ts` `isTextField`, `installedApp`,
  `TAP_SLOP` und `EASE_OUT` (Ausnahmen in Entscheidung 11)
- AC-021: Angenommen ein Fenster mit Feld und das schwebende Feld · Wenn die Tastatur kommt oder geht
  · Dann bewegen sich beide genau mit der vorhergesagten Tastatur
- AC-022: Angenommen ein Test endet mit offenem Idle-Callback oder Tastatur-Übergabe · Dann findet der
  nächste Test nichts davon

## Entscheidungen

1. **C10-02:** `forgetKeptDrafts()` in `clearDeviceStores()` (Abmelden und Konto-Wechsel). Kommentar-
   Entwürfe tragen schon die Eintrags-ID (UUID) im Schlüssel und sind damit je Haushalt getrennt; nur
   „Was fehlt?“ bekommt die Haushalts-ID dazu.
2. **B10-01:** `WeekMenuSheet` liegt wie die anderen Fenster der Kalenderseite in `WhileFocused`
   und ist `suspended`, solange eine Seite darüber liegt.
3. **B10-02:** Am Handy liegt `aside` in einer eigenen Ebene über dem Seitenkopf (`zIndex: 2`).
4. **B10-04:** `openedFromTab()` (core) zählt eine Öffnung aus einem Tab; `useOpening()` gibt
   `ManageScreen` einen neuen Schlüssel. Zurück von einer Unterseite zählt nicht.
5. **B10-05:** Nur der Menü-Fall ist gebaut. Dass der Knopf eine Beschriftung („Portionen“) oder
   einen Teil einer großen Karte überdeckt, bleibt nach Spec 0171, Entscheidung 10 und Spec 0175,
   AC-012: der Knopf weicht Bedienelementen, Inhalte lassen sich unter ihm hervorscrollen.
6. **B10-07:** Titel „Was brauchst du?“ statt „Was brauchst du wirklich?“ (passt neben „‹ Zurück“ und
   „32 übernehmen“); ersetzt den Fenstertitel aus Spec 0106, AC zu „Auf die Liste“, und Spec 0025.
7. **B10-10, B10-11, B10-12, B10-09:** Eine „Gekocht“-/„Besuche“-Zeile öffnet ihren Eintrag als Fenster;
   ersetzt Spec 0024, AC-023/AC-024 („der Kalender zeigt die Woche“) und Spec 0079, REQ-005. Heute
   heißt „heute geplant“ (ersetzt Spec 0122, Entscheidung 1, „heute“). Eine Woche allein heißt „KW 52“
   (ersetzt in Spec 0025 die Gruppenbeschriftung mit Tagen). Das Zeitraum-Fenster am Handy hat ✕
   statt „Fertig“ (ersetzt Spec 0100, Entscheidung 1, am Handy). Ansicht-Namen ersetzen „AI First /
   AI Second“ aus Spec 0067/0069; Glossar angepasst.
8. **B10-03 nicht gebaut (OFFEN):** Die Startbilder für 402 × 874 @3 hell und dunkel liegen mit
   passender `media`-Abfrage in `index.html`; der Simulator zeigt Startbilder nicht verlässlich
   (Referenz ios-simulator), das Manifest kennt nur eine `background_color`. Ohne echtes iPhone wäre
   jede Änderung geraten. Prüfen auf Enricos iPhone; Vermutung: iOS malt vor dem ersten Bild die
   Manifestfarbe #FAF6EE.
9. **B10-08, B10-15 nicht gebaut:** B10-08 nachgestellt (1 von 3: das erste Fensterbild ist unten
   noch nicht gemalt, die Tab-Beschriftung scheint durch); beides liegt in der Einblendung von
   `overlay.tsx`, die Paket 0184 umbaut. Ein Pausieren der Einblendung bis zum zweiten Bild stößt an
   Spec 0116, AC-007 („läuft ohne Pause auf dem Compositor“).
10. **B10-14 nicht gebaut:** Sport ist ausgenommen; die beiden Knöpfe tun Verschiedenes (Spec 0160).
11. **C10-06:** Nach 0184 holt auch `keyboard.web.ts` die Helfer aus `dom-input.ts`; die eigene
    Feld-Merkung in `confirm-dialog.tsx` hat 0184 entfernt. Ausgenommen bleibt nur
    `chat-keyboard.ts` (Paket 0185 baut es um); dazu die Tag-Vergleiche in `overlay.tsx` und
    `controls.tsx` und `TAP_SLOP = 6` in `docked-panel-state.ts` (anderes Maß). Proxy und
    Fokus-Rückgabe zählen Schieber, Farbwähler und Bild-Knöpfe nicht mehr als Textfeld.
12. **Weitere Kopf-Befunde nicht geändert:** „Mitteilungen“ behält „Schließen“ (nichts abzubrechen, ein ✕
    stieße an „Alle bestätigen“); das Reisefenster behält ✕ und zeigt „Speichern“, sobald etwas
    geändert ist (DESIGN „Fensterkopf“).
13. OFFEN: `CLOSING_LOCK_MAX_MS = 1000` reicht auf langsamen Geräten vermutlich; zu kurz hieße, ein
    Fenster öffnet während des Schließens wieder.

## Daten

Entfällt: kein Schema. Gelesen und geschrieben wird nur Speicher im Gerät (Entwürfe im Arbeitsspeicher).

## Risiken

| Risiko                                          | Gegenmaßnahme                                               | Test                                                                         |
| ----------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Nächstes Konto am Gerät sieht ungesendeten Text | `forgetKeptDrafts()` in `clearDeviceStores()` beim Abmelden | `kept-draft.test.tsx` AC-001, `apps/app/scripts/kept-drafts.test.mjs` AC-001 |
| Text aus Haushalt A erscheint in Haushalt B     | Schlüssel `smart-composer:<householdId>:…`                  | `kept-drafts.test.mjs` AC-002; Simulator Haushaltswechsel                    |
| Entwurf landet doch auf dem Server              | Entwürfe nur im Arbeitsspeicher, kein neuer Schreibweg      | Diff ohne Schreibpfad; `/security-check`                                     |
| Ein Fenster öffnet nicht mehr (Sperre hängt)    | Sperre endet nach 1 s                                       | `place.test.ts` AC-019                                                       |

## Umsetzung

- [x] 1. Entwürfe vergessen beim Abmelden, „Was fehlt?“ je Haushalt (AC-001, AC-002)
- [x] 2. Rezept über „Was kochen wir?“ (AC-003), Tagesfenster über dem Kopf (AC-004)
- [x] 3. „Verwalten“ neu geöffnet (AC-006), Auswahl-Knopf unter Menü (AC-007)
- [x] 4. Reisefenster, Bedarfstitel (AC-008, AC-009)
- [x] 5. Zeitraum-✕, „Verwerfen“ dunkel, Glocke vorn (AC-012, AC-013)
- [x] 6. Ansicht-Namen, „Gekocht“ öffnet Eintrag, „KW 52“, überfällige Aufgabe (AC-014 bis AC-017)
- [x] 7. Schließsperre (AC-019), Helfer, Integrationstest, Aufräumen, Kommentare, Skill-Regeln 5 und 8
      (AC-020 bis AC-022, C10-07, C10-08)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; e2e nur angepasst und typgeprüft.

## Nachweis

Rot vor Grün: `forgetKeptDrafts is not a function` und App-Skript 2 rot (AC-001/002); `shell.test`
AC-004 `expected null not to be null`; `openedFromTab is not a function` (AC-006); `avoided-bands`
AC-007 `expected '1' to be '0'`; `shopping-picker` AC-016 und AC-002 (2 rot); `popover` AC-012
`expected <button Fertig> to be null`; `choreNextLabel is not a function` (AC-017); `closingPatch is
not a function` (AC-019); `keyboard.test` AC-022 `expected { rising: true, … } to be undefined`, ohne
Idle-Stub `expected true to be false`, ohne Proxy-Freigabe `expected [Function focusTextOnly] to be
[Function focus]`. AC-021 war sofort grün (deckt bestehendes Verhalten ab).

iPhone-Simulator (Safari, Port 8105, hell und dunkel), Belege in `tmp/ux-review-10/fix-0187/`:
B10-01 3/3, B10-02 3/3, B10-04 4/4, B10-05 Menü 3/3, B10-06 4/4 ohne Formularspitze (ein Bild Kopf
mit leerem Inhalt bleibt), B10-07 3/3 vorwärts, zurück 1 von 3 zwei Bilder gekürzter Titel
(`useTitleFit` misst nach dem ersten Bild), B10-09 2/2, B10-10 3/3, B10-11 2/2, B10-12 Verwerfen 2/2
und Zeitraum 2/2, B10-13 3/3, B10-16 alle Tabs 2/2, C10-02 Abmelden 2/2 und Haushaltswechsel 1/1.
Desktop 1440 × 900 hell und dunkel (`desk/`): Köpfe unverändert, Zeitraum mit „Fertig“.

Nachtrag 22.12. (e2e vor dem Release): „Verwalten“ aus „Liste“, dann „Märkte“ und zurück zeigte
„‹ Übersicht“ statt „‹ Liste“ und führte zur Übersicht (AC-006, „zurück von einer Unterseite bleibt
die Stelle“). Ursache: `keptOpener` (Spec 0186, REQ-002) nahm einen neuen Öffner, sobald die Adresse
des Routers wechselte, auch für die Seite darunter. Jetzt bleibt der Öffner, solange die Seite nicht
im Fokus ist. Rot vor Grün: `place.test` AC-006 `expected { … "/maerkte" } to be { … "/verwalten" }`;
e2e `rundgang-liste` AC-058 und AC-034 grün.
