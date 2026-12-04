---
status: freigegeben
datum: 2026-12-04
---

# 0082 — Feinschliff nach 2026.12.2: Übersicht, Kalender, KI-Chat

**Quelle:** Enricos Anmerkungen vom 04.12.2026 nach dem Release v2026.12.2. **Kritischer Pfad:** nein
(kein Schema).

## Ziel

Vier Stellen fühlen sich auf dem Handy unruhig oder kaputt an: das Titelbild eines Kalendereintrags
platzt nach dem Laden herein, beim Wischen in der Übersicht blitzt langer Text, ein Serientermin
lässt sich in der Übersicht über sein Symbol nicht öffnen, und „Zurück“ nach „Prüfen und anlegen“
im KI-Chat kommt von der falschen Seite. Danach bleibt alles ruhig an seinem Platz und jede
Bewegung passt zur Richtung.

## Nicht-Ziele

- Neue Funktionen; Aufteilen beim Einkaufen kommt in eine eigene Spec.
- Änderungen am Datenmodell.

## Anforderungen

### Kalender

**REQ-001 — Titelbild ohne Hereinplatzen.** Öffnet man einen Kalendereintrag mit Titelbild (aus der
Übersicht oder dem Kalender), steht der Platz des Bildes sofort in seiner Endgröße da, mit
Platzhalter, und das Bild blendet beim Laden weich ein, wie beim Rezept (Spec 0071). Nichts darunter
verschiebt sich. Quelle: Enrico 04.12. Offline: offline lesend (Bild aus dem Cache, sonst Platzhalter).

- AC-001: Angenommen der Eintrag „Zoo“ hat ein Titelbild · Wenn ich ihn aus der Übersicht öffne · Dann steht der Bildplatz ab dem ersten Bild in Endgröße da Und Titel und Text darunter verschieben sich beim Laden des Bildes nicht
- AC-002: Angenommen das Bild lädt noch · Wenn es fertig ist · Dann blendet es weich ein statt hart zu erscheinen (bei „Bewegung reduzieren“ ohne Blende)

### Übersicht

**REQ-002 — Kein Blitzen beim Wischen.** Beim Wischen zwischen Tagen der Übersicht auf dem Handy
bleiben Einträge mit langem Text und Zusatz ruhig; kein Text blitzt auf, springt in eine andere
Zeile oder wird kurz anders gekürzt. Quelle: Enrico 04.12. Offline: offline vollständig.

- AC-003: Angenommen ein Tag hat einen Eintrag mit langem Titel und Zusatz · Wenn ich auf dem Handy zum Nachbartag und zurück wische · Dann zeigt der Eintrag in Vorschau, während der Bewegung und danach denselben Umbruch und dieselbe Kürzung ohne Aufblitzen

**REQ-003 — Serientermin über sein Symbol öffnen.** In der Übersicht öffnet ein Tipp auf einen
Termin einer Serie den Eintrag, egal ob man Text oder Symbol trifft, genau wie bei einem einzelnen
Termin. Quelle: Enrico 04.12. Offline: offline lesend.

- AC-004: Angenommen in der Übersicht steht ein Termin der Serie „Sport“ · Wenn ich auf sein Symbol tippe · Dann öffnet sich dieser Termin wie beim Tipp auf den Text
- AC-005: Angenommen in der Übersicht steht ein einzelner Termin · Wenn ich auf sein Symbol tippe · Dann öffnet er sich wie bisher
- AC-008: Angenommen ein Termin der Serie „Sport“ war gestern · Wenn ich ihn in der Übersicht (Text oder Symbol) öffne und 4 Sterne gebe · Dann steht er im Kalender mit „★ 4,0“

### KI-Chat

**REQ-004 — Zurück kommt von links.** Öffnet man aus einer Karte im KI-Chat „Prüfen und anlegen“,
speichert und tippt dann „Zurück“ (oder wischt zurück), gleitet der Chat von links herein wie bei
jedem Zurück, nicht von rechts oder von unten. Quelle: Enrico 04.12. Offline: nur online (Anlegen
schreibt).

- AC-006: Angenommen ich habe aus dem Chat einen Rezeptentwurf mit „Prüfen und anlegen“ gespeichert · Wenn ich „Zurück“ tippe · Dann gleitet der Chat von links herein mit dem Verlauf an der alten Stelle
- AC-007: Angenommen ich öffne „Prüfen und anlegen“ und breche ab · Wenn ich „Zurück“ tippe · Dann gleitet der Chat ebenfalls von links herein
- AC-009: Angenommen ich habe aus dem Chat einen Rezeptentwurf mit „Prüfen und anlegen“ gespeichert · Wenn ich vom linken Rand zurückwische · Dann ist der Chat sofort bedienbar und zeigt das angelegte Rezept, wie nach „‹ Agent“

## Entscheidungen

1. Eine Spec für die vier Punkte, weil jeder klein ist; die Aufteilung beim Einkaufen braucht ein
   Datenmodell und bekommt eine eigene Spec.

## Offene Fragen

- OFFEN (AC-008, „Text oder Symbol“): Der Tipp auf den Text einer Karte öffnet wie bei jedem Eintrag
  die Aktivität (Spec 0074, REQ-002); den Termin selbst öffnet das Symbol. Gebaut so, ohne den Text
  umzuleiten.

## Daten

Entfällt: nur Darstellung und Navigation.

## Umsetzung

- [x] 1. Kalendereintrag: Bildplatz fest, weiches Einblenden (AC-001, AC-002)
      Nachweis: `EntryPhoto` zeigt solange den atmenden Rahmen des Rezepts (`Photo loadingLabel`), offline ohne Foto das Symbol (ersetzt 0047 AC-017); Blende 120 ms, bei „Bewegung reduzieren“ keine; ui `display.test.tsx` AC-002 und e2e `rundgang-kalender-titelbild-0082` AC-001 zuerst rot, jetzt grün; Playwright 1440×900 und 390×844, hell/dunkel, gedrosselt: Rahmen und Inhalt stehen still.
- [x] 2. Übersicht: Text beim Wischen ohne Blitzen (AC-003)
      Nachweis: Ursache war das Kürzen ganzer Wörter erst nach dem Layout-Ereignis (1–2 Bilder zweizeilig, dann „…“); jetzt vor dem Malen gemessen. Vitest `primitives.test.tsx` (rot → grün), e2e `rundgang-uebersicht-serie-wischen-0082` AC-003 (rot → grün), iPhone-Simulator Video Bild für Bild ruhig.
- [x] 3. Übersicht: Serientermin über das Symbol öffnen (AC-004, AC-005, AC-008)
      Nachweis: Das Symbol öffnete das Eintragsfenster, das einen Serientermin nicht findet und nichts zeigt; jetzt öffnet es das Terminfenster wie im Kalender, Bewerten dort und in „Wie war's?“ geht. e2e Handy + Desktop (rot → grün), iPhone-Simulator hell/dunkel.
- [x] 4. KI-Chat: Zurück nach „Prüfen und anlegen“ von links (AC-006, AC-007)
      Nachweis: Ursache: der Agent ist ein Tab außerhalb der Leiste und glitt nach Tab-Reihenfolge von rechts; nach jedem Zurück (App-„Zurück“, Browser-/Android-Zurück) kommt die gezeigte Seite jetzt von links (`stack-transition.ts`); `stack-options.test.mjs` AC-006/AC-007 und e2e `rundgang-agent-zurueck-0082` (Bild für Bild: vorher 387 → 0 px, nachher −387 → 0 px, Verlauf an derselben Stelle) zuerst rot, dann grün; dazu grün `rundgang-seite-gleitet-1204`, `-verwalten`, `-agent-handy-0075`, `-wischen-0034`, `-shell`; Bilder 390 × 844 und 1440 × 900, hell und dunkel, in `tmp/0082-chat-zurueck/`.
- [x] 5. KI-Chat: Zurückwischen vom Rand wie „‹ Agent“ (AC-009)
      Nachweis: Ursache gemessen (WebKit-Log „Swipe Snapshot Removal“ im iPhone-Simulator, WKWebView mit WebKits Wisch-Testschnittstelle): iOS nimmt sein Bild des Chats (Entwurf noch ungespeichert) erst weg, wenn der Render-Baum halb so groß ist wie beim Öffnen des Rezepts – das Bild zählte den Editor mit, der Chat allein blieb darunter, also hielt WebKit es bis zum 3-s-Watchdog (3002 ms); jetzt bleibt beim Randwischen die Größe der verlassenen Seite unsichtbar bis zum ersten Bild (`holdRenderTree`), das Bild geht nach 515 ms; ui `render-tree-hold.test.tsx` und e2e `rundgang-agent-zurueck-0082` AC-009 zuerst rot (263 statt ≥ 1504 Elemente), dann grün, AC-006/AC-007 weiter grün.
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

Je Aufgabe eine Zeile direkt unter der Aufgabe.
