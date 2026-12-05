---
status: freigegeben
datum: 2026-12-05
---

# 0086 — Ruhiger Kopf der Übersicht

**Quelle:** Enrico 05.12.2026 (diktiert): „Übersichtsseite: gefällt mir das Verhalten mit dem Header
nicht! Da steht zu viel (Guten Morgen + Datum + Haushalts-Dropdown). Und wenn man scrollt, dann
knallt das … Und wenn man runterscrollt und in den nächsten Tag, knallt es auch. … smoothe Animation
…, dass man runterscrollt, aber nichts ausgeblendet wird, und wenn man beim Übergang ist, dass dann
im Header oben links das so rein verschwimmt und umgekehrt? Und beim Tageswechsel auch verschwimmen
und dann wieder scharf mit neuem Wert?“ „Leg los.“ **Kritischer Pfad:** nein (nur Darstellung).

## Ziel

Auf dem Handy zeigt der Kopf der Übersicht nur noch, was zählt: den Tag, den Haushalt (wenn es
mehrere gibt) und die Knöpfe. Beim Scrollen gleitet alles mit dem Finger, nichts schrumpft oder
springt; ist der große Titel unter der Kopfleiste verschwunden, verschwimmt oben links das Datum
herein, beim Zurückscrollen wieder hinaus. Wechselt der Tag, verschwimmt der Wert und kommt scharf mit
dem neuen Tag zurück. Dasselbe ruhige Verhalten haben alle Seitenköpfe am Handy.

## Nicht-Ziele

- Tablet und Desktop: dort scrollt der Kopf nicht weg; Aufbau und Gruß bleiben wie bisher.
- Reihenfolge und Inhalt der Abschnitte der Übersicht (Spec 0085), die Tagesleiste selbst und das
  Wischen zwischen Tagen (`TabSwipeArea`, Spec 0034/0071) bleiben, wie sie sind.
- Keine neue Funktion, keine Daten.

## Skizze (Handy)

```
oben                                   gescrollt (großer Titel unter der Leiste)
┌────────────────────────────────┐     ┌────────────────────────────────┐
│ Enrico & Nadja ▾    + 🔔 ⊞ (E) │ ←── │ Sa., 5. Dez.        + 🔔 ⊞ (E) │  Kopfleiste, immer gleich hoch
│ Sa., 5. Dez.                   │     ├────────────────────────────────┤
│ Heute    ‹ Fr 4.12. – Do 10.12. ›│     │ (Tagesleiste kommt beim          │
│ Fr Sa So Mo Di Mi Do           │     │  Hochscrollen zurück)            │
└────────────────────────────────┘     └────────────────────────────────┘
großer Titel, Tagesleiste und Inhalt scrollen 1:1 mit; links in der Leiste verschwimmt
„Enrico & Nadja ▾“ ⇄ „Sa., 5. Dez.“ (Unschärfe + Deckkraft). Tageswechsel: „Sa., 5. Dez.“
verschwimmt, „So., 6. Dez.“ wird scharf – im großen Titel und, wenn sichtbar, in der Leiste.
```

## Anforderungen

### Weniger im Kopf

**REQ-001 — Nur Tag, Haushalt und Knöpfe.** Auf dem Handy entfällt die Zeile unter dem Titel
(„Guten Morgen, Enrico“ bzw. „In 8 Tagen“). Der Haushalt (nur bei mehreren Haushalten) steht oben
links in der Kopfleiste neben den Knöpfen, der Tag groß darunter. Ein Tipp auf den Haushalt öffnet wie
bisher „Haushalt wechseln“. Quelle: Enrico 05.12. Offline: offline vollständig (Wechsel ist lokal).

- AC-001: Angenommen ich gehöre zu zwei Haushalten und bin am Handy oben auf der Übersicht · Wenn die Seite steht · Dann zeigt die Kopfleiste links „Enrico & Nadja ▾“ und rechts +, Glocke, ⊞ und Profil Und darunter steht groß der Tag „Sa., 5. Dez.“ Und kein Gruß
- AC-002: Angenommen die Übersicht am Handy · Wenn ich auf „Enrico & Nadja ▾“ tippe · Dann öffnet sich „Haushalt wechseln“ mit einem Tipp
- AC-003: Angenommen ich gehöre nur zu einem Haushalt · Wenn ich die Übersicht am Handy öffne · Dann ist links in der Kopfleiste nichts Und der Tag steht groß darunter
- AC-004: Angenommen die Übersicht am Desktop (1440 px) · Wenn die Seite steht · Dann stehen Tag und Gruß wie bisher

### Ruhig scrollen

**REQ-002 — Nichts springt beim Scrollen.** Die Kopfleiste behält ihre Höhe; großer Titel, Zeile
„Heute ‹ ›“, Tagesleiste und Inhalt gleiten beim Scrollen 1:1 mit dem Finger, bis der Titel unter der
Leiste verschwunden ist. Nichts ändert Größe oder Lage sprunghaft, in beide Richtungen. Die Tagesleiste
kommt wie bisher beim Hochscrollen zurück (Spec 0071). Quelle: Enrico 05.12. Offline: offline
vollständig.

- AC-005: Angenommen die Übersicht am Handy oben · Wenn ich in kleinen Schritten bis 240 px hinunterscrolle · Dann bewegt sich die erste Karte bei jedem Schritt genau um die gescrollte Strecke (±1 px) Und die Kopfleiste bleibt gleich hoch
- AC-006: Angenommen ich bin 240 px hinuntergescrollt · Wenn ich in kleinen Schritten zurück nach oben scrolle · Dann bewegt sich die erste Karte ebenso gleichmäßig Und oben steht der Kopf genau wie vorher

**REQ-003 — Datum verschwimmt in die Leiste.** Sobald der große Titel unter der Kopfleiste
verschwunden ist, verschwimmt oben links der Tag herein (Unschärfe und Deckkraft, rund 200 ms) und der
Haushalt hinaus; scrollt man zurück, umgekehrt. Mit „Bewegung reduzieren“ nur kurzes Überblenden ohne
Unschärfe. Quelle: Enrico 05.12. Offline: offline vollständig.

- AC-007: Angenommen die Übersicht am Handy oben · Wenn ich scrolle, bis der große Titel unter der Leiste ist · Dann steht oben links scharf „Sa., 5. Dez.“ Und der Haushalt ist weder sichtbar noch antippbar
- AC-008: Angenommen der Tag steht in der Leiste · Wenn ich zurück nach oben scrolle · Dann verschwimmt er hinaus und „Enrico & Nadja ▾“ ist wieder da und antippbar
- AC-009: Angenommen „Bewegung reduzieren“ ist an · Wenn der Tag in die Leiste kommt · Dann blendet er ohne Unschärfe über

### Tageswechsel

**REQ-004 — Neuer Tag verschwimmt und wird scharf.** Wechselt der gezeigte Tag (Wischen, Tipp in der
Tagesleiste, ‹ ›, „Heute“), verschwimmt der alte Wert im großen Titel – und in der Leiste, wenn er
dort steht – und kommt scharf mit dem neuen Wert zurück (rund 250 ms); Lage und Größe bleiben. Beim
Wischen weit unten gleitet der Kopf in rund 250 ms an seinen Platz statt hereinzuspringen; der Inhalt
steht wie bisher ab dem ersten Bild oben (Spec 0034, REQ-015). Mit „Bewegung reduzieren“ ohne Unschärfe.
Quelle: Enrico 05.12. Offline: offline vollständig.

- AC-010: Angenommen die Übersicht am Handy zeigt Sa., 5. Dez. · Wenn ich zum nächsten Tag wische · Dann zeigt der große Titel „So., 6. Dez.“ an derselben Stelle Und während des Wechsels ist der Titel kurz unscharf
- AC-011: Angenommen ich bin hinuntergescrollt und der Tag steht in der Leiste · Wenn ich in der Tagesleiste einen anderen Tag tippe · Dann wechselt der Wert in der Leiste über Unschärfe zum neuen Tag
- AC-012: Angenommen ich bin weit hinuntergescrollt · Wenn ich zum nächsten Tag wische · Dann steht der Inhalt oben Und großer Titel und Tagesleiste gleiten an ihren Platz, ohne dass die Kopfleiste ihre Höhe ändert

### Alle Seitenköpfe am Handy

**REQ-005 — Ein gemeinsamer Kopf.** Jeder Seitenkopf am Handy (`ScreenHeader`) folgt derselben Regel:
eine Kopfleiste fester Höhe mit Zurück bzw. Haushalt links und den Knöpfen rechts; was nicht hineinpasst
(großer Titel, Unterzeile), scrollt mit dem Inhalt; der kleine Titel verschwimmt in die Leiste, sobald
der große darunter ist. Startseiten der Tabs ohne Zusatzzeilen behalten ihren Titel in der Leiste;
deren Kopf schrumpft nicht mehr. Der Chat behält seine schmale Leiste mit Unterzeile. Quelle:
Entscheidung 2. Offline: offline vollständig.

- AC-013: Angenommen die Einstellungen am Handy („‹ Übersicht“ und großer Titel „Einstellungen“) · Wenn ich hinunterscrolle · Dann bleibt die Kopfleiste gleich hoch Und neben „‹ Übersicht“ verschwimmt „Einstellungen“ herein
- AC-014: Angenommen „Essen“ am Handy · Wenn ich hinunterscrolle · Dann bleibt der Kopf mit Titel und Knöpfen gleich hoch Und nichts darunter springt
- AC-015: Angenommen der KI-Chat mit einem Gespräch · Wenn er offen ist · Dann zeigt die schmale Leiste Titel und Unterzeile wie bisher

## Entscheidungen

1. Der Gruß und „In N Tagen“ entfallen am Handy: der Tag steht im Titel, „Heute“ und der Zeitraum
   zeigen, wo man ist. Tablet und Desktop behalten die Zeile, dort ist Platz und nichts scrollt weg
   (ersetzt Spec 0020, AC-007/AC-008 für das Handy). Der Haushalt wandert aus der Zeile über dem Titel
   in die Kopfleiste (Spec 0019, AC-019: weiter ein Tipp).
2. Ein gemeinsamer Baustein statt einer Sonderlösung: `Screen`/`ScreenHeader` bekommen das Muster
   „feste Kopfleiste + großer Titel, der mitscrollt“ (wie die großen Titel von iOS) für alle Seiten am
   Handy. So knallt keine Seite mehr. Startseiten der Tabs ohne Zusatzzeile behalten den Titel in der
   Leiste (sonst kostete der Kopf ~44 pt mehr); Seiten mit `titleOnScroll` (Rezept) bekommen dieselbe
   Unschärfe beim Einblenden. Ersetzt DESIGN.md „auf dem Handy schrumpft der Titel zur schmalen Leiste“.
3. Bewegung nur über `transform`, `opacity` und `filter: blur()` auf kleinen Textflächen; keine
   Größe ändert sich beim Scrollen (kein Layout pro Bild). Das Ein- und Ausblenden läuft als
   CSS-Übergang bzw. -Animation im Browser (Compositor), auch wenn React gerade den neuen Tag rendert.
   Die Verschiebung beim Scrollen bleibt an den Scroll gekoppelt wie die bisherige Werkzeugleiste.
4. Der kleine Titel in der Leiste ist für Vorleser verborgen (`aria-hidden`); die Überschrift der
   Seite bleibt der große Titel, so gibt es sie nur einmal.
5. Die Tagesleiste bleibt Werkzeugleiste (bleibt beim Wischen stehen, kommt beim Hochscrollen zurück,
   Spec 0071, AC-012); sie gleitet nur zusätzlich mit dem großen Titel.
6. Ein „aktueller Tag je Scroll-Position“ gibt es nicht: die Übersicht zeigt genau einen Tag; der
   Tageswechsel kommt nur vom Wischen, der Tagesleiste, ‹ › und „Heute“.
7. OFFEN: Nach einem Wisch steht der neue Tag im Kopf erst, wenn die Feder des Wischens ganz
   ausgelaufen ist (`TabSwipeArea` meldet `onStep` erst dann, rund 0,3 s nach dem sichtbaren Halt).
   Früher verschwimmen bräuchte eine Meldung aus `tab-swipe-area.tsx` (Spec 0087 arbeitet dort);
   bis dahin bleibt es so.
8. Die Verschiebung beim Scrollen hängt am Scroll-Ereignis wie die bisherige Werkzeugleiste; in
   Safari kann sie bei schnellem Scrollen ein Bild hinter dem Inhalt liegen (gemessen im Simulator:
   höchstens ein Schritt). Ganz im Inhalt mitscrollen ginge nur, wenn die Tagesleiste beim Wischen
   mitwischt – das widerspricht Spec 0071, AC-012.

## Daten

Keine. Entfällt: am Handy die Unterzeile des Übersichtskopfs.

## Umsetzung

- [x] 1. Reine Logik der Kopfbewegung (Verschiebung, Werkzeugleiste, wann der kleine Titel kommt) mit
      Unit-Tests (AC-005, AC-006, AC-007, AC-008)
- [x] 2. `BlurSwap` in `packages/ui`: Wertwechsel mit Unschärfe, reduziert ohne (AC-009, AC-010, AC-011)
- [x] 3. `Screen`/`ScreenHeader` am Handy: Kopfleiste fester Höhe, großer Teil gleitet, kleiner Titel
      verschwimmt, Ankunft nach Wischen gleitet (AC-005–AC-008, AC-012–AC-015)
- [x] 4. Übersicht: Gruß am Handy weg, Haushalt in die Leiste (AC-001–AC-004)
- [x] 5. e2e `rundgang-uebersicht-kopf-0086` (AC-001, AC-002, AC-004, AC-005, AC-006, AC-007, AC-008,
      AC-010)
- [x] 6. iPhone-Simulator hell/dunkel: Aufnahmen unter `tmp/0086/`; DESIGN.md nachziehen
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- Unit rot gezeigt, dann grün: `header-motion.test.ts` (14), `blur-swap.test.tsx` (4), neue und
  angepasste Fälle in `shell.test.tsx`; `pnpm --filter @housekeeping/ui exec vitest run` 1990 grün.
- `pnpm format && pnpm check` grün; `node scripts/with-env.mjs pnpm build:web` grün.
- e2e einzeln (`E2E_SKIP_RESET=1`): `rundgang-uebersicht-kopf-0086` 5/5; betroffene Dateien grün:
  `rundgang-uebersicht-wischen-oben-0034`, `-serie-wischen-0082`, `-eintrag-0074`, `rundgang-wischen-0034`,
  `-schnell-0034`, `-tagesleiste-wischen-0034`, `-kalender-wischen-0034`, `-erleben-wischen-0087`,
  `rundgang-shell`, `rundgang-bedienung`, `rundgang-ui-0031`, `rundgang-wischen-fenster`,
  `rundgang-agent-wischen-auswahl-diktat-1204`.
- iPhone-Simulator (Safari, hell/dunkel): Scrollen ohne Sprung (Bildvergleich je Frame: Inhalt und
  Tagesleiste bewegen sich gleich, höchstens ein Bild Versatz), Datum verschwimmt in die Leiste und
  zurück, Tageswechsel per Wischen und Tipp verschwimmt, Ankunft von weit unten gleitet; Einstellungen,
  Mitglieder, Erleben, Kalender, Liste, Haushalt geprüft. Desktop 1440×900 hell/dunkel unverändert.
  Aufnahmen: `tmp/0086/1-scrollen-hell.mp4`, `2-tageswechsel-oben.mp4`, `3-tageswechsel-unten.mp4`,
  `dark-scroll.mp4` (lokal, nicht im Repo).
