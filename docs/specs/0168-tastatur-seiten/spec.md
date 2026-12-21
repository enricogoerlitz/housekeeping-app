---
status: umgesetzt
datum: 2026-12-21
---

# 0168 — Tastatur auf Seiten und im Agent-Chat

**Quelle:** UX-Review 5 (`tmp/ux-review-5/tastatur-seiten.md`, TS-01–TS-12, TS-14, TS-15;
`tastatur-fenster.md`, TF-19), alle „sollte“ und nice-to-have von Enrico freigegeben.
**Kritischer Pfad:** nein (nur Oberfläche, keine Daten, kein Sync).

## Ziel

Felder auf Seiten (Liste, Kommentare, Suche) und die Eingabe des KI-Agenten bewegen sich mit der
Tastatur in einer Bewegung, ohne Stufen, Sprünge oder verdeckte Inhalte, im Browser und in der
installierten App.

## Nicht-Ziele

- Fenster (Sheets), Overlay und der zentrale Autofokus-Schutz: Spec 0167.
- TS-13 (Lösch-Bestätigung), Wischen und Navigation, Sport: Specs 0169–0171.
- Kein neues Verhalten am Desktop; dort gibt es keine Bildschirmtastatur.

## Anforderungen

Offline gilt für alle: unverändert, die Tastatur braucht kein Netz.

**REQ-001 — Ein Schließen, eine Bewegung (TS-01, TS-02, TS-08).** Die Tab-Leiste und ihr Platz
gehen und kommen im selben Takt wie die Seitenhöhe (CSS über `data-keyboard-up`), nicht erst mit
dem Rendern der App; die Eingabezeile folgt ihrer Unterkante, nicht der Oberkante.

- AC-001: Angenommen die Liste mit Korb-Knopf über dem Feld · Wenn die Tastatur geht und der Knopf
  zurückkommt · Dann bleibt das Feld, wo es gleitet
- AC-002: Angenommen eine offene Tastatur · Wenn sie geht · Dann ist die Tab-Leiste im selben Takt
  wieder da, ohne erneutes Einhängen
- AC-008: Angenommen der Agent nach dem Senden · Wenn der Rand unter dem Feld zurückkommt · Dann
  endet die Verschiebung sofort, das Feld bleibt stehen

**REQ-002 — Agent-Chat (TS-03, TS-04, TS-07, TS-09, TS-11).**

- AC-003: Angenommen der Chat steht am Ende · Wenn die Tastatur kommt · Dann bleibt das Ende der
  letzten Antwort sichtbar
- AC-004: Angenommen offene Tastatur · Wenn „+ › Prompts“ getippt wird · Dann geht die Tastatur
  mit dem Tipp und das Blatt kommt in einer Bewegung
- AC-007: Angenommen ein leerer Chat · Wenn die Tastatur kommt oder geht · Dann bleibt der große
  Titel (nur im Gespräch wird er kompakt)
- AC-009: Angenommen ein langer Text im Feld · Wenn der Chat überläuft · Dann blendet der Gruß aus
- AC-011: Angenommen der Auswahl-Knopf ist sichtbar · Wenn der Chat am Ende steht · Dann hat die
  letzte Nachricht Platz über dem Knopf

**REQ-003 — Kommentare (TS-05, TS-06, TF-19).**

- AC-005: Angenommen ein eigener Kommentar · Wenn „Bearbeiten“ getippt wird · Dann öffnet die
  Tastatur mit dem Tipp, der Cursor steht am Ende, die Seite gleitet einmal
- AC-006: Angenommen eine Seite am Ende · Wenn die Tastatur geht · Dann gleitet der Inhalt nach
  unten, statt ~300 pt zu springen
- AC-016: Angenommen ein Feld am Seitenende · Wenn es getippt wird · Dann beginnt das Hochgleiten
  im zweiten Bild, nicht mit einem harten ersten Schritt

**REQ-004 — Tastatur passt zum Feld (TS-10, TS-12).**

- AC-010: Angenommen ein Suchfeld · Wenn getippt wird · Dann ohne Autokorrektur und
  Rechtschreibprüfung (die KI-Rezeptsuche behält sie)
- AC-012: Angenommen „Neu › Listeneintrag“ · Wenn „Was fehlt?“ die Tastatur übernimmt · Dann mit
  Vorschlagsleiste und blauem ✓ wie beim direkten Tipp, gleiche Höhe

**REQ-005 — Einkaufen öffnen (TS-14).**

- AC-014: Angenommen die Liste · Wenn „Einkaufen“ den Einkaufsgang startet · Dann bleibt die
  Liste darunter während des Übergangs ruhig; die Zeile „Einkauf läuft“ kommt erst beim Zurückkehren

**REQ-006 — Installierte App (TS-15).**

- AC-015: Angenommen die App vom Home-Bildschirm · Wenn ins Agent-Feld getippt wird · Dann gleitet
  das Feld in eine Richtung mit der Tastatur, ohne Sprung vorweg und ohne Zurückfallen

## Entscheidungen

1. Die Tab-Leiste bleibt im Web eingehängt und wird per CSS-Regel versteckt
   (`html[data-keyboard-up] [data-keyboard-hides]`, `KEYBOARD_HIDES`); so geht und kommt sie im
   selben Takt wie `--app-height`. Nativ bleibt das Ausblenden über den State.
2. Der Rand unter dem Agent-Feld ist ein eigenes Element mit `KEYBOARD_HIDES` statt eines
   Innenabstands; das Gleiten rechnet Platz, der im Feld weicht, mit ein.
3. Abweichung von Spec 0067: Ein leerer Agent-Chat behält mit Tastatur den großen Titel; kompakt
   wird er nur im Gespräch.
4. Suchfelder (`returnKeyType="search"`) haben Autokorrektur und Rechtschreibprüfung aus; die
   KI-Rezeptsuche schaltet sie bewusst ein (ganze Sätze).
5. `openKeyboardNow` nimmt optional die Tastatur-Eigenschaften des Zielfelds; iOS behält sie bei
   der Übergabe. Ohne Angabe bleibt das versteckte Feld wie bisher (I-03).
6. In der installierten App wartet das Anheben mit dem Tipp 60 ms, weil WebKit die Tastatur dort
   etwa zwei Bilder später startet (gemessen im Simulator).
7. `keyboardLeaving` wird aus `@housekeeping/ui` exportiert (Agent: Prompts-Blatt).
8. Geteilte Dateien mit Spec 0167: `keyboard.web.ts` (Regel `data-keyboard-up`, Sinken am
   Seitenende, Anheben ab Bild 2) und `shell.tsx` (TabBar). Keine Änderung an Sheet, Overlay oder
   Autofokus.

## Aufgaben

- [x] Tab-Leiste und Platz per CSS mit der Seitenhöhe, Gleiten an der Unterkante (AC-001, AC-002)
- [x] Platz im Feld beim Gleiten (AC-008, AC-015)
- [x] Chat bleibt am Ende, Gruß blendet aus, Platz über dem Auswahl-Knopf (AC-003, AC-009, AC-011)
- [x] Prompts-Blatt schließt die Tastatur mit dem Tipp (AC-004), großer Titel im leeren Chat (AC-007)
- [x] Kommentar bearbeiten mit Tastatur im Tipp (AC-005), Sinken und Anheben (AC-006, AC-016)
- [x] Suchfelder ohne Autokorrektur (AC-010), Tastatur-Eigenschaften der Übergabe (AC-012)
- [x] „Einkauf läuft“ erst nach dem Übergang (AC-014)
- [x] Anheben in der installierten App verzögert (AC-015)
- [x] Simulator hell und dunkel, Safari und installierte App

## Nachweis

- Unit-Tests rot gezeigt, dann grün: `keyboard.test.tsx` (AC-002, AC-006, AC-016),
  `keyboard-glide.test.tsx` (AC-001, AC-008, AC-015 ×2), `chat-scroll.test.tsx` (AC-003, AC-009),
  `controls.test.tsx` (AC-010), `keyboard-proxy.test.tsx` (AC-012), `shell.test.tsx` (AC-002).
  `pnpm check` grün (ui: 2395 Tests, Abdeckung 96 % Zeilen).
- iPhone-Simulator (Belege in `tmp/ux-review-5/fix-0168/`, Videos mit Bildfolgen in `vid/`):
  - AC-001/002: `vid/b-c1` vorher (Feld fällt 70 px nach, Leiste ploppt), `vid/a-c1` nachher eine
    Bewegung; installierte App `vid/pwa-list1`, `vid/pwa-list2`; dunkel `vid/dark-list`.
  - AC-003: `l3`; dunkel `dark-agent-pair.png`. AC-004: `vid/b-pr1` → `vid/a-pr1` (Blatt direkt
    in ~290 ms statt Stocken und Absacken). AC-005: `vid/b-kb1` → `vid/a-kb1`.
  - AC-006: `vid/b-kmc1` → `vid/a-kmc1`, Senden `vid/a-ks1`. AC-016: `vid/a-km1`, `vid/a-km2`.
  - AC-007: `ai1`. AC-008: `vid/a-se1`. AC-009: `ai2` → `ai3`. AC-011: `ts11-agent-s.png`, Liste
    am Ende `ts11-list2-s.png`.
  - AC-012: `vid/nl-a1` vorher (ohne Vorschläge, ⏎, Feld tiefer) → `vid/nl-a2`.
  - AC-015: `vid/pwa-ai1` vorher (Feld fällt, springt vorweg), `vid/pwa-ai3` (springt und fällt
    zurück) → `vid/pwa-ai7` (eine Richtung); Schließen `vid/pwa-ai7c`.

## Risiken und offene Punkte

| Punkt                                                                                                                       | Umgang                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| AC-014 im Simulator nicht prüfbar: im geteilten Datenbestand lief ein fremder Einkaufsgang                                  | Nicht beendet (fremde Daten); Code-Änderung klein, Prüfung in der Vorschau             |
| AC-015: das Feld läuft der Tastatur in der installierten App noch leicht voraus; beim Schließen startet es ~100 ms nach ihr | Kein Sprung und kein Zurückfallen mehr; Feinabstimmung, falls Enrico es am Gerät sieht |
| AC-016: nach dem Tipp hält der Hauptthread manchmal 70–170 ms                                                               | Anheben startet im zweiten Bild; ein einzelner Ruck einmal gesehen, nicht wiederholbar |
| AC-011 Liste: der Korb-Knopf liegt beim Scrollen in der Mitte über Zeilen                                                   | Am Listenende ist Platz; schwebende Knöpfe verdecken beim Scrollen naturgemäß          |
