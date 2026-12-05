---
status: freigegeben
datum: 2026-12-05
---

# 0087 — Such- und Filterzeile wischt in „Erleben“ mit

**Quelle:** Enrico, 05.12.2026: „Auf Erleben: Da wäre vielleicht auch sinnvoll, wenn man nicht nur
unten den Content, sondern auch die Search+Filter-Area mit in die Vorschau packt und die dann schon
da ist? Beim Wischen. Weil so wird sie halt fest angezeigt und dann alles hart aus und neu
eingeblendet. Auch hier alles smoother.“ **Kritischer Pfad:** nein.

## Ziel

Wischt man auf dem Handy in „Erleben“ zwischen „Rezepte“, „Restaurants“ und „Aktivitäten“, folgt
heute nur die Liste dem Finger; Suchfeld und Filterzeile bleiben stehen und werden beim Loslassen
hart gegen die der neuen Ansicht getauscht. Künftig gehört die Such- und Filterzeile zu ihrer
Ansicht: Sie gleitet mit der Liste zur Seite, und neben ihr kommt schon die Zeile der Nachbar-Ansicht
herein, mit deren eigenem Platzhalter, Suchtext und Filtern. Beim Loslassen springt und blitzt
nichts mehr.

## Nicht-Ziele

- Kopf („Erleben“, Knöpfe) und Ansichts-Tabs wischen nicht mit; sie bleiben stehen wie bisher.
- Die Übersicht („Heute“, Zeitraum und Tagesleiste über dem Tag) ändert sich nicht: Dort bleibt die
  Zeile beim Wischen stehen (Spec 0071, AC-012).
- Desktop und Tablet (kein Wischen) und das Wischen selbst (Schwelle, Geschwindigkeit, schnelles
  Wischen nacheinander, Spec 0034) bleiben, wie sie sind.

## Anforderungen

**REQ-001 — Zeile gehört zur Ansicht.** Auf dem Handy gleiten Suchfeld und Filterzeile einer
Ansicht von „Erleben“ beim Wischen mit ihrer Liste; neben ihr steht die Nachbar-Ansicht mit ihrer
eigenen Such- und Filterzeile (Platzhalter, Suchtext, Filter-Chips, wie man sie verlassen hat).
Quelle: Enrico 05.12. Offline: offline vollständig.

- AC-001: Angenommen Handy, „Erleben“ mit „Rezepte“ · Wenn ich halb nach links wische und halte · Dann steht im Nachbarn rechts das Suchfeld „Restaurants suchen …“ Und das Suchfeld „Rezepte suchen …“ ist mit der Liste nach links gerückt
- AC-002: Angenommen in „Restaurants“ steht die Suche „Pho“ und ich bin zu „Rezepte“ gewechselt · Wenn ich auf „Rezepte“ halb nach links wische · Dann zeigt das Suchfeld im Nachbarn „Pho“
- AC-003: Angenommen eine Ansicht ohne Einträge (keine Such- und Filterzeile) · Wenn ich zu ihr oder von ihr wische · Dann steht ihre Liste an derselben Stelle wie nach dem Wechsel

**REQ-002 — Nichts springt beim Loslassen.** Nach dem Loslassen gleitet die neue Ansicht an ihren
Platz; ihre Such- und Filterzeile steht danach genau dort, wo sie zuletzt im Wischen stand, und ist
in keinem Bild dazwischen weg. Quelle: Enrico 05.12. Offline: offline vollständig.

- AC-004: Angenommen ich wische von „Rezepte“ ganz zu „Restaurants“ · Wenn die Bewegung steht · Dann weicht das Suchfeld „Restaurants suchen …“ zwischen dem letzten Bild des Wischens und dem fertigen Zustand um höchstens 1 px ab Und in keinem Bild dazwischen fehlt es
- AC-005: Angenommen ich wische nicht weit genug · Wenn ich loslasse · Dann federt „Rezepte“ samt Suchfeld zurück an die alte Stelle

**REQ-003 — Was bleibt.** Tippen ins Suchfeld, Tastatur, Filterwörter, die Adresse je Ansicht, das
Wegschieben der Zeile beim Scrollen und alles auf Desktop bleiben unverändert. Quelle: Enrico 05.12.
Offline: offline vollständig.

- AC-006: Angenommen Handy, „Rezepte“ · Wenn ich nach unten scrolle · Dann schiebt sich die Such- und Filterzeile weg Und beim Zurückscrollen kommt sie wieder
- AC-007: Angenommen Desktop 1440 px · Wenn ich „Erleben“ öffne · Dann stehen Suchfeld und Filter an derselben Stelle wie vor dieser Spec

## Entscheidungen

1. Die Zeile wischt nur dort mit, wo eine Seite es verlangt (`Screen` mit `toolbarSwipes`): in den
   drei Ansichten von „Erleben“. Die Übersicht ist die einzige andere Seite mit Wischen und
   Werkzeugzeile; dort ist die Zeile Navigation über dem Tag und bleibt stehen (Spec 0071, AC-012).
   Andere wischbare Seiten (Kalender, Haushalt, Märkte, Rezeptseite) haben keine solche Zeile.
2. Die Nachbar-Ansicht zeichnet ihre eigene Zeile an derselben Stelle (unter Kopf und Tabs) und
   rückt ihre Liste um die eigene gemessene Zeilenhöhe ein; die neue Seite übernimmt diese Höhe
   beim Ankommen, damit die Liste nicht um den Unterschied springt.
3. Die Zeile liegt dafür im wischenden Inhalt. Ein seitlicher Finger auf Suchfeld oder Filterknopf
   wischt deshalb jetzt auch die Ansicht, wie überall sonst auf der Seite; Tippen bleibt Tippen, und
   Reihen, die selbst seitlich scrollen, behalten ihren Finger (Spec 0029, Entscheidung 8).

## Daten

Entfällt: nur Darstellung.

## Umsetzung

- [x] 1. Tests rot: e2e `rundgang-erleben-wischen-0087` (AC-001, AC-002, AC-004, AC-005), Unit-Tests
      in `shell.test.tsx`/`tab-swipe-area.test.tsx` (AC-001, AC-003, AC-004, AC-006, AC-007)
- [x] 2. `TabSwipeArea`: Inhalt über der Liste, der mitgleitet (`over`); Rahmen der Nachbarn mit
      Platz und Höhe der Zeile; gemessene Zeilenhöhe des Nachbarn geht an die ankommende Seite
      (AC-001–AC-005)
- [x] 3. `Screen`: `toolbarSwipes`, Zeile im wischenden Inhalt, im Nachbarn mit eigener Zeile
      (AC-001–AC-007); gesetzt in Rezepte, Restaurants, Aktivitäten
- [x] 4. Selbst prüfen: WebKit und Chromium 390×844 (Touch), Desktop 1440×900, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- Rot zuerst (05.12.): e2e `rundgang-erleben-wischen-0087` 3 von 4 rot (AC-001, AC-002, AC-004:
  kein Suchfeld im Nachbarn; AC-005 sichert nur das Zurückfedern); 5 Unit-Tests rot.
- Grün: `pnpm check` (ui 1968 Tests), `pnpm format:check`, `pnpm build:web`; e2e einzeln mit
  `E2E_SKIP_RESET=1`: `rundgang-erleben-wischen-0087` 4/4, `rundgang-wischen-0034`,
  `rundgang-wischen-schnell-0034`, `rundgang-erleben-0074`, `rundgang-ki-suche-0078`,
  `rundgang-uebersicht-wischen-oben-0034`, `rundgang-tagesleiste-wischen-0034`,
  `rundgang-kalender-wischen-0034` grün.
- Bild für Bild (Playwright, 390×844, Touch): Rezepte → Restaurants, Restaurants → Rezepte,
  Restaurants → Aktivitäten, Aktivitäten → Restaurants in Chromium und WebKit, hell und dunkel: das
  Suchfeld des Nachbarn gleitet mit, steht immer auf derselben Höhe (y = 118) und beim Tausch der
  Seite höchstens 1 px (Rest der Feder) neben dem letzten Bild. Nach Scrollen nach unten zeigt der
  Nachbar seine Zeile unter dem großen Kopf, wie er nach dem Wechsel steht. Desktop 1440×900
  unverändert (Unit-Test: gleiches DOM mit und ohne `toolbarSwipes`).
- Offen für das echte iPhone: Gefühl des Wischens mit Finger auf Suchfeld/Filterknopf,
  geöffnete Tastatur beim Wischen.
