---
status: umgesetzt
datum: 2026-12-22
---

# 0176 — Werte-Knöpfe halten Feld und Tastatur

**Quelle:** UX-Review 7 (`tmp/ux-review-7/PAKETE.md`, Paket 0176): `fenster-formulare.md` F7-01,
F7-03, F7-10, F7-14; `einkauf-kalender-haushalt.md` E7-01, E7-02, E7-05. Enrico hat am 22.12.2026
alle „sollte“ und Nice-to-have freigegeben. **Kritischer Pfad:** nein (Bedienung, keine Daten).

## Ziel

Am iPhone schreibe ich in ein Feld eines Fensters und tippe dann einen Zähler, einen Tab, ein „×“
an einem Synonym oder ⇆ in der Zeile darunter: Der Tipp tut beim ersten Mal, was er sagt, Cursor
und Tastatur bleiben, nichts sinkt unter dem Finger weg. Das gilt in Safari und in der App vom
Home-Bildschirm.

## Nicht-Ziele

- Tastatur schließen ohne leere Fläche, Fenster ruhig beim Scrollen (Paket 0177); Getipptes und
  Hinweise am Platz (Paket 0178). Sport wird nicht angefasst.
- Knöpfe, die ein anderes Fenster öffnen, schließen oder speichern, bleiben, wie sie sind: Die
  Tastatur geht mit ihnen (0173 Entsch. 4).
- Keine eigene Erkennung der Home-Bildschirm-App für Tipps: Sie verhält sich wie Safari.

## Anforderungen

**REQ-001 — Zähler halten das Feld (F7-03).** Jeder Zähler „− Wert +“ ist ein `Stepper` aus
`packages/ui`; dessen „−“ und „+“ lassen Cursor und Tastatur im Feld des Fensters, ohne Opt-in an
der Aufrufstelle. Betroffen war der Rhythmus-Zähler („jede Woche“, „am 22.“) in Dauerposten, Serie
bearbeiten, Einplanen und Eintragsfenster. Offline: offline vollständig.

- AC-001: Angenommen ein `Stepper` · Wenn er gezeichnet ist · Dann sind „−“ und „+“ als Werte-Knopf
  markiert, zählen je einmal und ein gesperrter Knopf tut nichts
- AC-002: Angenommen „Dauerposten anlegen“ mit Cursor in „Zusatz“ und Rhythmus „Monatlich“ · Wenn
  ich „+“ bei „am 22.“ tippe · Dann steht „am 23.“, „Zusatz“ behält Cursor und Tastatur, das
  Fenster bewegt sich nicht

**REQ-002 — Tabs im Fenster halten das Feld (E7-01).** Ein Tipp auf einen Tab (`ViewTabs`) wechselt
die Ansicht und lässt Cursor und Tastatur im Feld desselben Fensters oder derselben Seite.
Offline: offline vollständig.

- AC-003: Angenommen Kalender › „Hinzufügen“ mit Cursor in „Was steht an?“ · Wenn ich „Rezepte“
  tippe · Dann zeigt das Fenster Rezepte, das Suchfeld behält Cursor und Tastatur, nichts sinkt
- AC-004: Angenommen eine Tab-Leiste · Wenn sie gezeichnet ist · Dann ist jeder Tab als Werte-Knopf
  markiert

**REQ-003 — Entfernen eines Werts hält das Feld (F7-10).** Ein Chip, den ein Tipp entfernt (Synonym,
aktiver Filter), und das eigene „✕“ eines Chips lassen Cursor und Tastatur im Feld. Offline:
offline lesend wie bisher (Synonyme brauchen Netz, der Chip ist offline gesperrt).

- AC-005: Angenommen „Artikel bearbeiten“ mit Cursor im Synonym-Feld · Wenn ich „×“ an einem
  Synonym tippe · Dann ist es weg und das Feld behält Cursor und Tastatur
- AC-006: Angenommen ein Chip mit `removable` oder mit eigenem „✕“ · Wenn er gezeichnet ist · Dann
  sind der Chip bzw. sein „✕“ markiert, der Öffnen-Teil nicht

**REQ-004 — ⇆ im Vorratscheck trifft beim ersten Tipp (E7-02).** Bei offenem Mengenfeld öffnet ⇆
einer anderen Zeile „Zutat tauschen“ beim ersten Tipp. Das Suchfeld dort übernimmt die Tastatur;
die getippte Menge geht nicht verloren. Offline: wie bisher (Tauschen braucht Netz nicht, die
Artikelsuche liest den Cache).

- AC-007: Angenommen der Vorratscheck, Mengenfeld bei „Zitronen“ offen mit neuer Menge · Wenn ich ⇆
  bei „Gehackte Tomaten“ tippe · Dann ist „Zutat tauschen“ offen und nach „Zurück“ steht bei
  „Zitronen“ die neue Menge

**REQ-005 — Einladen mit ungültiger Adresse behält das Feld (F7-14).** „Einladen“ mit einer
Adresse ohne gültige Form zeigt „Das ist keine E-Mail-Adresse“ und gibt dem Feld den Cursor im
selben Tipp zurück; die Tastatur bleibt. Offline: nur online (Knopf ist offline gesperrt).

- AC-008: Angenommen eine Adresse „r7test“ · Wenn die Form geprüft wird · Dann kommt „Das ist keine
  E-Mail-Adresse“ ohne Anfrage an den Server; „ Nadja@Example.com “ ist gültig
- AC-009: Angenommen „Haushalt & Mitglieder“ mit „r7test“ im Feld · Wenn ich „Einladen“ tippe ·
  Dann steht der Fehler unter dem Feld und es behält Cursor und Tastatur

**REQ-006 — Werte-Chips halten das Feld auch in der App vom Home-Bildschirm (F7-01).** In der
installierten App verhalten sich Chips, Zähler und Tabs wie in Safari. Offline: entfällt.

- AC-010: Angenommen die App vom Home-Bildschirm mit aktuellem Stand, Cursor in „Titel“ von
  „Aufgabe anlegen“ · Wenn ich „Monatlich“ und danach „+“ tippe · Dann wechseln beide, Cursor und
  Tastatur bleiben

**REQ-007 — Autokorrektur-Markierung (E7-05).** Nicht umgesetzt, siehe Entscheidung 6.

## Entscheidungen

1. **F7-01 hatte keinen Fehler im Code.** Die Review-App vom Home-Bildschirm (127.0.0.1:8790) lief
   mit einem alten, vom Service Worker gespeicherten Stand ohne 0173: Ihr Speicher hielt beim
   Start um 00:47 `entry-f559…` (alt), erst danach lud der Worker `entry-038c…` (23:41, mit 0173).
   Der lokale Build meldet immer dieselbe Version (`2099.12.1`), darum bot die App kein „Neu
   laden“ an. Mit dem neuen Stand (zweiter Kaltstart) bleiben Cursor und Tastatur; die Ereignisse
   sind dort dieselben wie in Safari (`pointerdown` mit `pointerType` „touch“, dann `mousedown`,
   beide abgefangen). In Produktion kommt ein neuer Stand über „Neu laden“ (ADR-0015). Die
   Simulator-Anleitung (`ui-verify`) sagt jetzt, wie man den Stand der App prüft.
2. **Zähler als Baustein:** `Stepper` (`packages/ui`) trägt die Markierung; die sieben Zähler der
   Features (Rhythmus, Aufgaben, Portionen, Einplanen, Einkaufszeile, Vorratscheck ×2) nutzen ihn
   mit ihrem bisherigen Aussehen. `IconButton keepsField` bleibt für einzelne Werte-Knöpfe.
3. **Tabs markiert:** Ein Tab ändert eine Ansicht, er öffnet und speichert nichts. Hat der neue Tab
   ein eigenes Feld, nimmt es die Tastatur (Skill-Checkliste 5); verschwindet das Feld, geht sie.
4. **⇆ hält das Feld:** Ohne Markierung nahm der Knopf den Cursor, das Mengenfeld speicherte beim
   Blur und baute die Zeilen um, bevor der Klick ankam (wie E6-01). Markiert bleibt die Zeile
   stehen, der Schritt „Zutat tauschen“ öffnet, sein Suchfeld nimmt die Tastatur. Das Mengenfeld
   speichert dabei beim Verschwinden, was getippt war.
5. **Einladen prüft die Form sofort** (`inviteAddressProblem`, gleiche Regel wie `inviteMember`)
   und gibt dem Feld den Cursor im Tipp zurück, wie „Titel fehlt“. Fehler vom Server kommen später;
   dort bleibt es beim Hinweis ohne Cursor (iOS holt die Tastatur nur im Tipp).
6. **E7-05 bleibt offen (in der App nicht lösbar).** Nachgestellt (2/2): Notiz „popcorn salz
   pfeffer“, die blaue Markierung auf „pfeffer“ bleibt beim Rollen des Fensters an der alten
   Stelle; ein Tipp darauf erreicht die Seite gar nicht (kein `pointerdown`, `touchstart`), die
   Markierung ist eine Ebene von iOS über der Seite. Versucht und verworfen: die Auswahl nach dem
   Rollen neu setzen (gleich, oder erst an den Anfang und 120 ms später zurück) – die Markierung
   bleibt. Ein Leerzeichen oder ✓ nimmt sie weg. `autoCorrect={false}` an Notizen würde sie
   vermeiden, nimmt aber beim Tippen langer deutscher Notizen die Korrektur; das bleibt so, bis
   Enrico es anders will.

## Daten

Entfällt: nur Bedienung, keine Daten, kein Schema.

## Umsetzung

- [x] 1. `Stepper` in `packages/ui`, Zähler der Features darauf umgestellt (AC-001, AC-002)
- [x] 2. `ViewTabs` markiert (AC-003, AC-004)
- [x] 3. Entfernbare Chips und „✕“ markiert (AC-005, AC-006)
- [x] 4. ⇆ im Vorratscheck markiert, Suchfeld übernimmt die Tastatur, Menge speichert beim
      Verschwinden (AC-007)
- [x] 5. Einladen prüft sofort, Feld behält den Cursor (AC-008, AC-009)
- [x] 6. PWA-Stand geprüft, Anleitung `ui-verify` ergänzt (AC-010)
- [x] 7. E7-05 nachgestellt (Entsch. 6)
- [x] 8. Skill `mobile-sheets-keyboard` Regel 8 angepasst
- [x] 9. Simulator Safari und Home-Bildschirm-App, hell und dunkel, je Befund 3× („R7a “, danach gelöscht)
- [x] Nachweis: `pnpm format:check && pnpm check` grün

## Nachweis

- **Rot zuerst** (Vitest): `stepper.test.tsx` (Modul fehlte), AC-004 (Tabs), AC-006 (zwei Fälle),
  AC-008 (`inviteAddressProblem` fehlte) rot vor der Umsetzung, danach grün. Ausgabe in
  `tmp/ux-review-7/fix-0176/red.txt`.
- **Simulator** (iPhone 18 Pro, 22.12., eigener Dev-Server, Bilder in `tmp/ux-review-7/fix-0176/`;
  je Tipp ein Bild nach 0,3 s und eines nach 1,3 s):

  | Befund | Ergebnis                                                                                                                                              | n/m                                                  |
  | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
  | F7-01  | Review-App lief mit altem Stand (`f701-old-vs-new.png`); neue App: Monatlich, „+“, Wöchentlich, Do je beim ersten Tipp, Tastatur bleibt               | Home-Bildschirm hell 3/3 (12 Tipps, `f701-*-strip`)  |
  | F7-03  | Rhythmus „jede Woche“ +3 (Safari hell), „am 22.“ +3 (Home-Bildschirm dunkel): zählt, Tastatur bleibt, nichts bewegt sich                              | 3/3 hell, 3/3 dunkel (`f703-strip`, `dk-f703-strip`) |
  | E7-01  | „Was steht an?“ › Rezepte/Aktivitäten/Alle: Tab wechselt, Suchfeld behält Cursor und Tastatur                                                         | 3/3 Safari hell, 3/3 Home-Bildschirm dunkel          |
  | E7-02  | ⇆ bei offenem Mengenfeld öffnet „Zutat tauschen“ beim ersten Tipp, Suchfeld hat den Cursor; nach „Zurück“ steht die neue Menge (450 g, 500 g, 400 ml) | 3/3 Safari hell (`e702-*-strip`)                     |
  | F7-10  | Synonym-„×“ entfernt, Feld behält Cursor und Tastatur                                                                                                 | 3/3 hell, 3/3 dunkel                                 |
  | F7-14  | „Einladen“ (2×) und Senden-Taste (1×) mit „rtest…“: Fehler, Cursor und Tastatur bleiben                                                               | 3/3 hell (`f714-strip`)                              |
  | E7-05  | Markierung bleibt nach dem Rollen stehen, Tipp darauf erreicht die Seite nicht                                                                        | 2/2 nachgestellt, nicht behoben (Entsch. 6)          |

- Tabs einer Seite mit eigener Suche je Tab (Erleben): Der Tab wechselt beim ersten Tipp; das
  Feld des alten Tabs verschwindet, die Tastatur geht ruhig (`pagetabs-strip.png`).
- `pnpm format:check && pnpm check` grün.

## Offen

- **E7-05:** siehe Entscheidung 6.
- **Fehler vom Server beim Einladen** („schon Mitglied“) kommen nach dem Tipp; dort bleibt der
  Cursor nicht (iOS holt die Tastatur nur im Tipp).
- Beobachtet, gehört zu 0177: „Abbrechen“ bei offener Tastatur lässt das Fenster mit der Rückfrage
  auf Tastaturhöhe stehen, darunter leer.
