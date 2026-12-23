---
status: umgesetzt
datum: 2026-12-23
---

# 0227 — Schwebende Navigation

**Quelle:** Wunsch von Enrico, 23.12.2026 (Vorbild: Leiste von TikTok und YouTube, dazu unsere
schwebende Eingabe im KI-Agent). **Kritischer Pfad:** nein; nur Oberfläche, keine Daten, kein Sync.

## Ziel

Auf dem Handy schwebt die Navigation als Scheibe aus Glas über der Seite: so breit wie der Inhalt, nur
mit Symbolen. Die Seite läuft darunter durch und schimmert hindurch; ihr letzter Eintrag lässt sich
trotzdem ganz über die Leiste schieben. Auf der Liste ist „Was fehlt?“ die obere Zeile derselben
Scheibe. In jedem Theme, hell wie dunkel, sieht das aus, als gehöre es dazu.

## Nicht-Ziele

- Seitenleiste auf Tablet und Desktop: bleibt (bis auf das Haus-Symbol, Entscheidung 6).
- Keine anderen neuen Symbole; der Korb steht weiter am Tab „Liste“ und am Knopf „Einkaufen“.
- Die Leiste blendet sich beim Scrollen nicht aus. Die Trainingsseite behält ihre Fußleiste.

## Anforderungen

### Leiste

**REQ-001 — Eine Scheibe aus Glas mit Symbolen.** Zuhause und Sport zeigen auf dem Handy dieselbe
Leiste. „Übersicht“ trägt das Haus. Offline: offline vollständig.

- AC-001: Angenommen Handy · Wenn eine Seite mit Navigation offen ist · Dann steht unten eine runde
  Leiste ohne Beschriftung mit denselben Kanten wie die Karten Und jedes Ziel ist mindestens
  44 × 44 pt groß, auch bei 360 px Breite
- AC-002: Angenommen ein Screenreader oder die Tastatur · Dann sind es Links mit Namen in der
  „Hauptnavigation“, der aktuelle mit `aria-current="page"`; „Training starten“ ist ein Knopf
- AC-003: Angenommen ich halte „Erleben“ · Dann steht der Name über dem Symbol, bis kurz nach dem
  Loslassen Und die Seite wechselt nicht Und eine Maus zeigt ihn beim Verweilen
- AC-004: Angenommen iPhone vom Startbildschirm · Dann steht die Leiste knapp über dem Home-Balken;
  ohne sicheren Bereich 12 pt über dem Rand; auf Android über dessen ganzer Gestenleiste

**REQ-002 — Die Markierung zeigt ruhig, wo man ist.** Offline: offline vollständig.

- AC-005: Angenommen ein Bereich ist aktiv · Dann liegt eine Fläche hinter seinem Symbol, in
  „Frisch“ in Tinte; auf Seiten ohne Bereich („Verwalten“) keine
- AC-006: Wenn ich den Bereich wechsle · Dann gleitet die Fläche hinüber und lässt sich dabei durch
  einen zweiten Tipp umlenken; mit „Bewegung reduzieren“ steht sie sofort dort
- AC-007: Angenommen jedes Theme, hell und dunkel, dahinter ein weißes oder schwarzes Foto · Dann
  hat jedes Symbol mindestens 3:1 zum Glas und zur Fläche
- AC-019: Angenommen ein Browser ohne `backdrop-filter` oder „weniger Transparenz“ · Dann ist die
  Scheibe deckend

### Seiten

**REQ-003 — Die Seite läuft unter der Leiste durch.** Der Platz der Leiste ist Innenabstand am Ende
des Scrollbereichs, an einer Stelle (`Screen`, `InfiniteList`). Offline: offline vollständig.

- AC-008: Angenommen eine lange Seite · Dann reicht ihr Scrollbereich bis zum unteren Rand Und am
  Ende steht der letzte Eintrag ganz über der Leiste (und über Sports laufendem Timer)
- AC-010: Angenommen das Tages-Fenster im Kalender, ein Hinweis, der Knopf „Auswahl“ · Dann stehen sie
  über der Leiste, das Tages-Fenster reicht hinter ihr bis zum Rand Und Sports laufender Timer steht
  als Zeile in der Leiste
- AC-011: Wenn etwas ins Bild gerollt oder beim Ziehen am Rand weitergeblättert wird · Dann zählt der
  Rand über der Leiste, nicht der des Bildschirms

**REQ-004 — Seitenwechsel lassen die Leiste stehen.** Offline: offline vollständig.

- AC-012: Wenn „Zurück“ in einen anderen Bereich führt · Dann gleitet die ganze alte Seite hinaus und
  die Leiste bleibt still zu sehen (ersetzt Spec 0186, AC-004: „endet über der Leiste“)
- AC-013: Wenn „Einkaufen“, „Kochen“ oder der KI-Agent aufgeht oder sich schließt · Dann geht und
  kommt die Leiste mit der Seite darunter Und die neue Seite hat keinen Platz für sie

### Liste und Eingaben

**REQ-005 — „Was fehlt?“ und die Leiste sind eine Scheibe.** Offline: offline vollständig.

- AC-014: Angenommen die Liste auf dem Handy · Dann stehen oben Feld, + und „Einkaufen“, darunter die
  Symbole, mit einem Grund und einem Schatten
- AC-015: Wenn ich tippe · Dann stehen Menge und Vorschläge in derselben Scheibe über dem Feld
- AC-020: Dann haben „+ Posten hinzufügen“ in „Einkaufen“ und die Eingabe im KI-Agent dasselbe Glas

### Tastatur

**REQ-006 — Die Leiste geht und kommt mit der Tastatur wie bisher.** Offline: offline vollständig.

- AC-016: Wenn die Tastatur kommt oder geht · Dann verschwindet und erscheint die Zeile der Symbole mit
  der Seitenhöhe (Spec 0168, AC-002; Android: Spec 0197, REQ-012); es bleibt die Eingabe allein
- AC-017: Dann fährt „Was fehlt?“ mit ihr, im Simulator nicht schlechter als vorher
- AC-018: Angenommen ein Feld am Ende einer Seite · Wenn ich hineintippe · Dann rollt die Seite nur
  so weit, wie sie mit der Tastatur noch kann

## Entwurf

Erste Runde: eine schmale, fast deckende Kapsel. Enrico fand sie noch nicht schön (schmaler als alles
andere, ein weißer Block, zwei lose Teile auf der Liste) und wünschte dieselbe Breite wie der Inhalt
und etwas Glas. Zweite Runde, drei Konzepte als echte Seiten in drei Themes:

| Konzept          | Liste                                          | Urteil                                                            |
| ---------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| **1 — ein Dock** | eine Scheibe, oben das Feld, unten die Symbole | von Enrico gewählt: eine Form, ein Schatten, eine unscharfe Ebene |
| 2 — zwei Ebenen  | zwei gleich breite Scheiben mit 6 pt Abstand   | im Spalt blitzen Zeilenreste auf, zwei unscharfe Ebenen           |
| 3 — eingeklappt  | runder Knopf und Feld in einer Zeile           | jeder Wechsel kostet zwei Tipps                                   |

## Entscheidungen

1. **Glas** (`glass.ts`): hell `surface` mit etwas `accentSoft` zu 62 %, dunkel `surfaceRaised` zu
   60 %, dahinter 20 px Unschärfe und mehr Sättigung, eine Lichtkante oben, ein weicher Schatten. Nie
   mehr als eine unscharfe Ebene zugleich; der Radius wird nie bewegt. Ersetzt die frühere Vorgabe
   „keine Unschärfe“.
2. **Farben ohne neue Rolle:** Symbole in `text` (Grau ging über Fotos unter). Markierung deckend:
   hell `accentSoft` mit 7 % Akzent, dunkel `surfaceRaised` mit 24 % Akzent.
3. **Maße:** 60 pt hoch, ganz rund; 34 pt über dem Rand auf dem iPhone, der ganze sichere Bereich
   (Nachtrag 23.12.2026, Enrico: mit 21 pt stand sie zu tief). Die Markierung hat ringsum 6 pt Abstand, ihre Rundung (24)
   läuft parallel zu der der Scheibe (30).
4. **Langes Drücken wechselt die Seite nicht**, wie ein Tooltip auf Android.
5. **Tab des KI-Agents** (nur mit KI-Ansicht): ohne Beschriftung trägt er gewählt eine Fläche in
   seiner Bereichsfarbe (ersetzt Spec 0067, Entscheidung 35, „nie eine Fläche“); im Dunkeln ist sein
   Symbol sonst wie die anderen, die Bereichsfarbe hätte über Fotos keine 3:1.
6. **Haus auch in der Seitenleiste:** ein Bereich hat ein Symbol, wie „Heute“ in Sport.
7. **Wer das Glas zeichnet:** auf der Liste die Seite (`BarDock`), damit es mit dem Feld auf die
   Tastatur fährt; die Leiste legt dann nur ihre Symbole darüber.
8. **8 pt unter dem Feld** bei offener Tastatur, sonst wäre der Schatten am Seitenende abgeschnitten.

## Zurücknehmen

Die Leiste ist ein einziger Commit ohne Migration und ohne andere Änderungen. `git revert <Commit>`
bringt die alte Leiste zurück. Ausprobiert am 23.12.2026: danach gleich dem Stand davor, `pnpm check`
grün.

## Daten

Entfällt: nichts gelesen oder geschrieben.

## Umsetzung

- [x] 1. UI: Leiste, Markierung, Name beim Halten, Glas mit Ersatz (AC-001–AC-007, AC-019)
- [x] 2. UI: Platz als Innenabstand, Panel, Hinweise, Rollen (AC-008, AC-010, AC-011)
- [x] 3. UI und App: Seitenwechsel (AC-012, AC-013)
- [x] 4. App: Liste, „Einkaufen“, KI-Agent, Timer, Haus (AC-014, AC-015, AC-020)
- [x] 5. Tastatur: gemessen vorher und nachher (AC-016–AC-018)
- [x] 6. DESIGN.md, Showroom, Skill `mobile-sheets-keyboard`, e2e angepasst
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün, e2e in CI

## Nachweis

iPhone-Simulator (iPhone 18 Pro, iOS 27), Produktions-Build, vorher (develop) und nachher
abwechselnd, Last unter 15, Video Bild für Bild:

| Prüfung                                                    | vorher               | nachher              |
| ---------------------------------------------------------- | -------------------- | -------------------- |
| „Was fehlt?“ von der Tastatur verdeckt, installierte App   | 1/20                 | 1/20                 |
| Feld am Seitenende („Neuer Haushalt“), Platz mit Tastatur¹ | 210 pt, 4/4          | 210 pt, 4/4          |
| Scrollen „Erleben“ mit Fotos: Bildabstand im Mittel / p95  | 17,0 ms / 17–18 ms   | 17,0–17,1 / 18 ms    |
| Scrollen lange Liste: Bildabstand im Mittel / p95          | 17,9–18,0 / 32–33 ms | 17,8–18,1 / 28–33 ms |

¹ mit der ersten, schmalen Fassung gemessen; dieser Teil ist seitdem unverändert.

Ohne Unschärfe scrollt es gleich schnell (17,6–18,0 ms auf der Liste), der Radius bleibt bei 20 px.
Die Scheibe fährt als Ganzes mit dem Feld hoch, ihre untere Hälfte verschwindet hinter der Tastatur;
die Liste bewegt sich nicht.

Kontrast in allen zehn Themes, hell und dunkel, über Weiß und Schwarz: `themes/contrast.test.ts`.
Komponententests: `tab-bar.test.tsx`, `use-glass.test.tsx`, `page-exit.test.tsx`, `keyboard.test.tsx`,
`scroll-reveal.test.ts`, `docked-panel-state.test.ts`, `bottom-inset.test.ts`. Die Leiste entstand als
Entwurf vor ihren Tests; rot gezeigt sind sie gegen develop (`tmp/schwebende-leiste/red/`).

Angesehen: alle Hauptseiten am Ende ihres Scrollwegs, alle Themes hell und dunkel, 360 und 402 px,
Text 150 %, Safari mit Leiste und installierte App, Tages-Fenster, Hinweis, Offline-Zeile, Sports
Timer, Wege vor und zurück. Quer bleibt „Bitte Handy hochkant halten“.

**Offen:** Nicht auf einem echten Gerät geprüft (Android nur emuliert). Safari meldet „Transparenz
reduzieren“ von iOS nicht an Webseiten; dort bleibt das Glas durchscheinend.

## Nachtrag 23.12.2026: Wischen zwischen Reitern (Enrico)

- **Linie unter den Reitern blitzte nach jedem Wischen:** „Erleben“ baut je Reiter eine neue Seite.
  Ihre Reiter maßen sich erst aus, solange fehlte die Linie zwei Bilder lang (8 von 8 Wischern, in
  jeder Version seit mindestens v2026.12.17). Die neue Zeile beginnt jetzt mit den bekannten Plätzen
  (0 von 8).
- **React Compiler:** Eine abgeschaltete Lint-Regel (0194, 0205) nahm `ViewTabs` und den Baustein für
  jeden Text aus der Optimierung. Beide nutzen jetzt `useEffectEvent`. Messbar schneller wurde das
  Wischen dadurch nicht.
