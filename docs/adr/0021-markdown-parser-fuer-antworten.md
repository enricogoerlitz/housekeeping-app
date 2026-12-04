---
status: angenommen
datum: 2026-12-03
autor: agent
betrifft: [0075, packages/core/src/answer-blocks.ts, apps/app/src/features/ai-agent]
---

# ADR-0021 — Markdown-Parser für Antworten des Agents

## Status

`angenommen` (Enrico, 03.12.2026: fertiger Parser statt eigenem, nur die Darstellung ist unsere)

## Kontext

Der Agent antwortet in Markdown. Der eigene Parser `answerBlocks` konnte Absätze, einfache Stichpunkte, **fett**, Links
und Überschriften; Tabellen, nummerierte und verschachtelte Listen standen als Rohtext da. Gegeben sind: keine
HTML-Ausgabe (`10-security`), eigene Bausteine und Farben aus `packages/ui` in neun Themes, Links nur mit `https` und auf
dem Weg der App, kein DOM (die App muss auch nativ laufen), und die Antwort wächst während des Lesens.

## Entscheidung

Wir zerlegen Antworten mit dem Lexer von `marked` in Tokens und zeichnen daraus eigene Bausteine; HTML erzeugt nichts.

## Betrachtete Optionen

Gemessen am 03.12.2026: Größe mit esbuild gebündelt und verkleinert; „bösartig“ sind 50.000 Zeichen nur aus Klammern,
Zitat- oder Listenzeichen. `npm audit` meldet für keinen der drei eine Lücke.

### Option A — `marked` 18.2.1

- **Pro:** MIT, keine Abhängigkeiten, 15 KB (gzip), kein DOM, GFM-Tabellen dabei, liefert einen Baum aus Tokens. Viele
  Veröffentlichungen im Jahr, 132 Mio. Downloads je Woche.
- **Contra:** Sehr tief verschachtelter Unsinn beendet nach rund 0,25 s den Stapel mit einem Fehler; `~x~` gilt als
  durchgestrichen; große Versionssprünge kommen oft.

### Option B — `markdown-it` 15.0.3

- **Pro:** MIT, am robustesten (nichts über 150 ms, keine Fehler, feste Verschachtelungsgrenze), HTML lässt sich abschalten.
- **Contra:** 41 KB (gzip) durch sechs Abhängigkeiten, flache Tokenliste, aus der der Baum erst wieder entstehen muss.

### Option C — `mdast-util-from-markdown` mit GFM-Tabellen

- **Pro:** MIT, folgt CommonMark am genauesten, echter Syntaxbaum.
- **Contra:** 18 KB (gzip), aber nur mit DOM; ohne DOM 30 KB. Rund 40 Pakete. Eine bösartige Liste blockiert 16 bis 24
  Sekunden, normaler Text braucht etwa zehnmal so lange wie mit A.

### Option D — fertige React-Native-Komponente (`react-native-markdown-display`)

- **Pro:** kaum eigener Code.
- **Contra:** letzte Veröffentlichung 2023, alte `markdown-it`-Version, eigenes Styling gegen unsere Themes.

## Begründung

Ausschlaggebend ist die Kombination aus kleinster Größe, null Abhängigkeiten und Tokenbaum. Den Stapelfehler fängt
`answerBlocks` ab (die Antwort steht dann als Text da), die Verschachtelung ist bei uns begrenzt, `~x~` bleibt Text.

Halbes Markdown während des Schreibens zeigt jeder der drei roh. Dafür gibt es `remend` (Apache-2.0, 10 KB); es schließt
offenes Fett, Code und Links, kennt aber keine Tabellen und lässt ein nacktes `**` stehen. Der kleine eigene Schritt
`closeOpenEnd` deckt beides ab und kommt ohne zweite Abhängigkeit aus.

## Konsequenzen

**Positiv:** Alles, was ein Modell üblicherweise schreibt, ist lesbar; Regeln für Links, Bilder und HTML stehen an einer
Stelle mit Tests.

**Negativ:** Der Web-Build wächst um 20 KB (gzip, 1.732 auf 1.752 KB, samt den neuen Bausteinen). Strenges CommonMark:
`**Tipp:**Text` ohne Leerzeichen danach wird nicht fett. `closeOpenEnd` bleibt eigener Code.

**Folgearbeiten:** Keine. Die Version ist fest (`18.2.1`, gut zwei Wochen alt); neue Versionen kommen einzeln mit
grünen Tests aus `answer-blocks.test.ts`.

## Wann diese Entscheidung neu bewertet wird

Wenn eine Sicherheitslücke in `marked` offen bleibt, wenn lange Antworten am Handy beim Schreiben ruckeln oder wenn
Formeln oder Diagramme in Antworten gebraucht werden.
