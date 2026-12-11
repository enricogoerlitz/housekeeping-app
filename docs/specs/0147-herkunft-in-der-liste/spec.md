---
status: umgesetzt
datum: 2026-12-11
---

# 0147 — Herkunft unter dem Posten auch in der Liste

**Quelle:** Wunsch von Enrico vom 11.12.2026 beim Einkaufen: „In der Einkaufssicht sehe ich ja
jetzt unten die Herkunft. Und in der Nicht-Einkaufssicht, also nur auf der Listensicht, da sehe ich
den Artikel, kann raufklicken und dann die Herkunft. Aber es wäre cool, wenn ich auch darunter schon
die Herkunft sehen würde. Also quasi wie in der Einkaufsview.“ Vorbild: Spec 0107, REQ-001.
**Kritischer Pfad:** nein (nur Anzeige aus dem Cache).

## Ziel

Auf der „Liste“ sieht man unter jedem offenen Einkaufsposten schon ohne Antippen, wofür er
gebraucht wird – dieselbe kleine, gedämpfte Zeile wie in „Einkaufen“, z. B. „Lasagne (Mo) ·
Pancakes (Di)“. Wer die Liste vor dem Einkauf durchgeht, muss nicht mehr jeden Posten öffnen.

## Nicht-Ziele

- Keine neue Schreibweise und keine eigene Kürzung: Die Zeile ist dieselbe wie in „Einkaufen“
  (Spec 0107, REQ-001), auch kein „+1“-Zähler.
- Das Antippen, das Wischen und „− 2× +“ der Zeile ändern sich nicht; das Fenster „Posten“ zeigt
  seine Herkunft wie bisher.
- „Erledigt“ bekommt keine Herkunft (siehe Entscheidung 3).
- „Einkaufen“ sieht aus wie bisher.

## Schon erledigt

- Die Zeile in „Einkaufen“ und ihre Regeln: `originLine` in `packages/core/src/shopping-list.ts`
  (Spec 0107, REQ-001, Unit-Tests AC-001, AC-002, AC-004 dort).

## Anforderungen

**REQ-001 — Herkunft unter dem offenen Posten der Liste.** Auf der „Liste“ steht unter dem Namen
jedes offenen Postens dieselbe gedämpfte zweite Zeile wie in „Einkaufen“: seine Herkünfte wie im
Fenster „Posten“, getrennt mit „ · “, nach einer Zeile mit „…“ abgeschnitten; ein Posten nur „von
Hand“ hat keine. Am Handy und am Desktop. Quelle: Wunsch 11.12. Offline: offline vollständig
(liest nur den Cache).

- AC-001: Angenommen „Testmilch“ kommt aus „Lasagne (Mo)“, „von Hand“ und „Pancakes (Di)“ · Wenn
  ich die „Liste“ öffne · Dann steht unter „Testmilch“ „Lasagne (Mo) · Pancakes (Di)“
- AC-002: Angenommen „Testbrot“ steht nur „von Hand“ auf der Liste · Wenn ich die „Liste“ öffne ·
  Dann hat „Testbrot“ keine zweite Zeile
- AC-003: Angenommen „Testsalz“ kommt aus fünf Rezepten mit langen Namen · Wenn ich die „Liste“ am
  Handy öffne · Dann ist seine Herkunft eine Zeile und abgeschnitten
- AC-004: Angenommen ich bin offline · Wenn ich die „Liste“ öffne · Dann steht unter „Testmilch“
  weiter „Lasagne (Mo) · Pancakes (Di)“
- AC-005: Angenommen ich bin am Desktop (1440 × 900) · Wenn ich die „Liste“ öffne · Dann steht
  unter „Testmilch“ „Lasagne (Mo) · Pancakes (Di)“
- AC-006: Angenommen „Testmehl“ aus „Lasagne (Mo)“ ist erledigt · Wenn ich „Erledigt“ aufklappe ·
  Dann hat „Testmehl“ dort keine zweite Zeile
- AC-007: Angenommen „Testmilch“ steht mit Herkunft auf der Liste · Wenn ein Screenreader die Zeile
  liest · Dann heißt sie weiter „Testmilch“ Und die Herkunft ist ihre Beschreibung

**REQ-002 — Bedienung und „Einkaufen“ bleiben.** Antippen, Wischen und „− 2× +“ der Zeile mit
Herkunft verhalten sich wie vorher; „Einkaufen“ zeigt seine Zeile unverändert. Quelle: Auftrag.
Offline: wie bisher (Erledigt-Wischen offline vollständig, Entfernen nur online).

- AC-008: Angenommen „Testmilch“ hat eine Herkunft · Wenn ich die Zeile antippe · Dann öffnet sich
  „Posten“ mit „Lasagne (Mo)“ und „Pancakes (Di)“ unter „Herkunft“
- AC-009: Angenommen „Testmehl“ kommt aus „Lasagne (Mo)“ · Wenn ich die Zeile am Handy nach rechts
  wische · Dann meldet die App „Testmehl erledigt“ Und die Zeile ist nicht mehr offen
- AC-010: Angenommen „Testei“ steht als „1×“ aus „Pancakes (Di)“ auf der Liste · Wenn ich „+“ tippe
  · Dann steht „2×“ da Und kein Fenster ist offen
- AC-011: Angenommen „Testmilch“ kommt aus „Lasagne (Mo)“ und „Pancakes (Di)“ · Wenn ich
  „Einkaufen“ öffne · Dann steht unter „Testmilch“ wie bisher „Lasagne (Mo) · Pancakes (Di)“

## Entscheidungen

1. Eine Darstellung für beide Ansichten: die Zeile wird zur Komponente `OriginLine` im Ordner
   `features/shopping` (Text `small`, `muted`, eine Zeile) auf `originLine` aus `core`; „Einkaufen“
   und „Liste“ nutzen sie beide. Keine zweite Variante. Von mir entschieden.
2. Kürzung und mehrere Herkünfte genau wie in „Einkaufen“: alle Herkünfte mit „ · “, nach einer
   Zeile „…“; ein Beitrag eines Dauerpostens heißt „regelmäßig“ (Glossar „Herkunft“), nicht
   „Dauerposten“; „von Hand“ steht nicht in der Zeile. Ein „+1“ wie in Enricos Frage gibt es in
   „Einkaufen“ nicht, also auch hier nicht. Von mir entschieden.
3. Nur offene Posten: Eine Zeile unter „Erledigt“ öffnet kein Fenster „Posten“, ein Tipp holt sie
   zurück; die Herkunft dort würde den aufgeklappten Bereich nur länger machen. Von mir entschieden.
4. Für Screenreader ist die Herkunft die Beschreibung der Zeile (`hint`, auf dem Web
   `aria-description`), nicht Teil ihres Namens: So bleibt der Name „Testmilch“ (mit Zusatz und
   Menge wie bisher) gleich. Von mir entschieden.
5. Die Zeile wird nur höher, wenn es eine Herkunft gibt; die Mindesthöhe von 56 pt bleibt, damit
   die Liste kompakt bleibt. Von mir entschieden.

## Daten

Keine Änderung. Gelesen werden die Beiträge des Postens aus dem Cache (`ShoppingItem.contributions`).

## Umsetzung

- [x] 1. e2e `e2e/rundgang-herkunft-liste-0147.spec.ts` (Handy und Desktop) rot (AC-001 bis
      AC-011)
- [x] 2. `OriginLine` aus „Einkaufen“ herauslösen, in der Liste unter dem offenen Posten zeigen,
      Herkunft als `hint` (AC-001 bis AC-007, AC-011)
- [x] 3. Selbsttest Desktop (Playwright) und iPhone-Simulator, hell und dunkel; „Einkaufen“ sieht
      aus wie vorher
- [x] Nachweis: `pnpm format && pnpm check` grün

## Nachweis

- e2e `e2e/rundgang-herkunft-liste-0147.spec.ts` (Handy und Desktop, gegen den Dev-Server auf
  Port 8960 ohne Datenbank-Reset, eigener Haushalt „L0147 …“, danach gelöscht): vor der Änderung
  rot 7 von 8 (die Zeile `item-<id>-origins` fehlte; AC-011 „Einkaufen“ war schon grün), danach
  8/8 grün. Spec 0107 AC-001 bis AC-004 („Einkaufen“) weiter grün.
- Nebenbefund: 0107 „AC-006 / AC-008“ (Text „2 Käse“ über „Hinzufügen“) scheitert gegen den
  Dev-Server ohne Reset auch auf `develop` ohne diese Änderung; nicht Teil dieser Spec.
- Desktop (Playwright, 1440 × 900) und Handy (390 × 844), hell und dunkel: Zeile unter „Milch“,
  „Eier“, „Tomaten“, „Salz“ (mit „…“), keine unter „Brot“ und „Zahnpasta“; Zeilen ohne Herkunft
  unverändert hoch. „Einkaufen“ vorher und nachher gleich.
- iPhone-Simulator (iPhone 17, Safari), hell und dunkel: Zeile unter dem Posten, Tipp auf die
  Herkunftszeile öffnet „Milch“ mit „Herkunft“, Wischen nach rechts meldet „Eier erledigt“.
- `pnpm format` und `pnpm check` grün.
