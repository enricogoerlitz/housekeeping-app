---
status: umgesetzt
datum: 2026-12-10
---

# 0121 — AI Agent: kein Fokus beim Hineinnavigieren am Handy

**Quelle:** Enrico, Vorschau 10.12.2026, Punkt 19: „nerviges verhalten wenn ich zB von übersicht auf
AI Agent klicke -> der markiert ja jetzt den input -> wenn ich dann zurück swipe, wird kurz darauf,
für den bruchteil einer sekunde die bottom bar geflasht und generell ist der cursor einfach in der
mitte und total kacke alles bei diesem verhalten. so geht das mal gar nicht am iphone! vielleicht
erst nach 0,3s die textbox auswählen? beim wechsel gibts da große probleme! analysieren und
ordentlich fixen“. Betrifft Spec 0117, REQ-012. **Kritischer Pfad:** nein (Bedienung, keine Daten).

## Ziel

Der Wechsel zum AI Agent und wieder zurück ist am iPhone ruhig: die Seite gleitet herein, ohne dass
gleichzeitig die Tastatur steigt und das Eingabefeld schräg über den Schirm läuft, und beim
Zurückwischen bleibt die Leiste stehen. Kein Cursor steht irgendwo mitten im Bild. Wer schreiben
will, tippt ins Feld; „Neuer Chat“ im Agent öffnet die Tastatur wie bisher sofort. Am Computer hat
ein neuer Chat weiter gleich den Cursor.

## Nicht-Ziele

- Kein zusätzlicher Knopf oder Schritt, um die Tastatur am Handy beim Hineinnavigieren doch zu
  bekommen (Enrico: keine Umweg-Klicks).
- Das Gleiten der Seiten selbst (Spec 0114, REQ-009) und das Zurückwischen von iOS ändern sich
  nicht.
- „Neuer Chat“ im Agent (Spec 0107, REQ-003) und die übrigen Fokus-Wege aus Spec 0117 (Prompt,
  Kommentar, Einfügen) bleiben, wie sie sind.

## Anforderungen

**REQ-001 — Am Handy kein Fokus beim Hineinnavigieren.** Öffnet ein Tipp am Handy (Touch, iPhone
wie Android) die Seite „AI Agent“ mit einem neuen, leeren Chat – Leiste, Verwalten, „Zurück“ der
App, Zurück des Browsers –, nimmt kein Feld den Fokus: keine Tastatur, kein Cursor. Ein Tipp ins
Eingabefeld öffnet die Tastatur. Quelle: Enrico 10.12., Punkt 19. Offline: wie bisher (das Feld ist
offline gesperrt).

- AC-001: Angenommen „Übersicht“ am iPhone in der Ansicht „AI First 1“ · Wenn ich „AI Agent“ in der
  Leiste tippe · Dann nimmt im Tipp kein Feld den Fokus Und auch nach dem Hereingleiten hat kein
  Feld den Cursor
- AC-002: Angenommen „Verwalten“ am iPhone · Wenn ich „AI Agent“ tippe · Dann nimmt im Tipp kein
  Feld den Fokus Und auch nach dem Hereingleiten hat kein Feld den Cursor
- AC-003: Angenommen der neue Chat am iPhone nach AC-002 · Wenn ich ins Eingabefeld tippe · Dann
  hat es den Cursor
- AC-004: Angenommen ich bin am iPhone aus „Übersicht“ in einen neuen Chat gekommen · Wenn ich
  zurückwische · Dann steht „Übersicht“ mit ihrer Leiste da, ohne Tastatur, die über die Leiste
  fährt, Und ohne Cursor im Bild (Simulator, Bildfolge)
- AC-005: Angenommen ein Android-Handy (Touch) auf „Verwalten“ · Wenn ich „AI Agent“ tippe · Dann
  hat auch nach dem Hereingleiten kein Feld den Cursor

**REQ-002 — „Neuer Chat“ bleibt mit Tastatur.** Im Agent setzt ein Tipp auf „Neuer Chat“ den Cursor
noch im Tipp ins Eingabefeld, auf dem iPhone mit Tastatur (Spec 0107, REQ-003; dort gleitet keine
Seite). Offline: wie bisher.

- AC-006: Angenommen am iPhone ein Chat mit einer Nachricht · Wenn ich „Neuer Chat“ tippe · Dann
  nimmt noch im Tipp ein Feld die Tastatur Und danach hat das Eingabefeld den Cursor

**REQ-003 — Am Computer weiter mit Cursor.** Mit Maus oder Trackpad hat ein neuer Chat beim
Hineinnavigieren den Cursor (Spec 0117, AC-018, unverändert). Offline: wie bisher.

- AC-007: Angenommen der Computer · Wenn ich „AI Agent“ in der Seitenleiste klicke oder mit Zurück
  zum neuen Chat komme · Dann hat das Eingabefeld den Cursor

## Entscheidungen

1. **Ursache (Simulator, iPhone 18 Pro Max, Bildfolgen mit 60 Bildern/s in `tmp/0121/vid/`,
   Messprotokoll je Bild).** Seit Spec 0117 öffnete der Tipp auf „AI Agent“ die Tastatur über ein
   verborgenes Feld, und das Eingabefeld übernahm sie, sobald die Seite erschien – zu diesem
   Zeitpunkt stand es noch 440 pt rechts außerhalb des Bildes (x = 507 statt 67), am Anfang des
   300 ms langen Hereingleitens. Drei Bewegungen liefen gleichzeitig: Seite von rechts, Tastatur von
   unten, Feld mit der Tastatur nach oben – das Feld lief schräg über den Schirm (`n1`, Bilder
   116–127).
   (b) **Cursor in der Mitte:** iOS legt den Cursor nach der Lage beim Fokus und folgt dem Gleiten
   (CSS-Transform) nicht; in Safari stand er danach ~18 pt zu weit rechts mitten im Platzhalter
   („Na|chricht“, `nav1`, blieb so). (a) **Leiste beim Zurückwischen:** die Tastatur war beim
   Seitenwechsel offen; iOS nimmt sie mit der Seite weg, und ihre Zubehörleiste (˄ ˅ ✓) fährt über
   die Leiste der Übersicht nach unten (`n1`, Bilder 262–269). Das Feld der verlassenen Seite
   verliert den Fokus dabei ohne Blur-Ereignis (Protokoll: kein `focusout`, danach `body`); die App
   erfährt das Schließen nur aus der Höhe der sichtbaren Fläche, und solange sie die Tastatur für
   offen hält, zeigt sie keine Leiste (`TabBar`). Das echte Randwischen löst der Simulator nicht aus
   (idb-Berührungen kommen als normaler Touch an); nachgestellt mit WebKits Wisch-Testschnittstelle
   in einer WKWebView ohne Safari-Leisten wie die installierte Web-App, dort mit dem Bild des
   Wischens von iOS. Das Blitzen genau so, wie Enrico es sah, war dort nicht nachzustellen; die
   gemeinsame Ursache von (a) und (b) ist die offene Tastatur beim Seitenwechsel.
2. **„Erst nach 0,3 s fokussieren“ geht auf dem iPhone nicht mit Tastatur.** Probe: Fokus 400 ms
   nach dem Tipp ohne das verborgene Feld – in Safari und in der WKWebView steht der Cursor im Feld,
   die Tastatur kommt nicht (`tmp/0121/shots/e1safari`). iOS öffnet die Tastatur nur für einen Fokus
   im Tipp, und dann steigt sie sofort, also mitten im Seitenwechsel. Ein Cursor ohne Tastatur ließ
   Safari beim nächsten Tipp die ganze Seite hochschieben (Spec 0117, Entscheidung 7).
3. **Gewählt: am Handy kein Fokus beim Hineinnavigieren (Plattformgrenze → altes Verhalten, Enricos
   Regel „keine Umweg-Klicks“).** Der Fokus beim Erscheinen gilt nur mit Maus oder Trackpad
   (`(hover: hover) and (pointer: fine)`); die Tipp-Wege öffnen keine Tastatur mehr für einen neuen
   Chat. Android (Touch) gleich, damit beide Handys gleich arbeiten; ob Chrome dort die Tastatur
   mitten im Gleiten geöffnet hätte, ist nicht geprüft. Erwogen und verworfen: Tastatur aus dem Tipp, Seite ohne Gleiten und
   Übergabe erst, wenn sie steht – behebt den Cursor, lässt aber die Tastatur beim Zurückwischen
   offen (nicht prüfbar, Entscheidung 1) und macht den Agent zur einzigen Seite ohne Gleiten.
4. Ersetzt Spec 0117, REQ-012 am Handy: AC-016 („Verwalten“ › „AI Agent“ mit Tastatur) entfällt,
   AC-015 (`opensNewAgentChat`) und Entscheidung 7 (Tipp-Wege öffnen die Tastatur) entfallen;
   AC-017 und AC-018 gelten weiter. Spec 0107, Nicht-Ziel 3 gilt am Handy wieder.
5. Nicht Teil dieser Spec: in der WKWebView mit der Wisch-Testschnittstelle ist nach jedem
   Zurückwischen 1–2 Bilder lang die ganze Seite leer, auch von „Verwalten“ zur „Übersicht“ ohne
   Agent (`b1`, Bild 280; nachher `n3`, Bilder 287–288). Ob das am iPhone mit echtem Wischen
   auftritt, ist offen (Spec 0082, `holdRenderTree`); vor dieser Spec deckte die sinkende Tastatur
   diese Bilder zu.

## Daten

Keine. Entfällt: –

## Umsetzung

- [x] 1. e2e `rundgang-agent-fokus-0121` (iPhone, Android, „Neuer Chat“) und Unit
      `keyboard-proxy.test.tsx` rot zuerst (AC-001, AC-002, AC-003, AC-005, AC-006, AC-007)
- [x] 2. `focusOnArrival` nur mit feinem Zeiger; Tipp-Wege ohne Tastatur für den neuen Chat
      (`useKeyboardForNewChat`, `opensNewAgentChat` entfernen); e2e 0117 AC-016 entfernen
- [x] 3. Simulator: Bildfolgen vorher/nachher für Hereingleiten und Zurückwischen (AC-004), hell und
      dunkel
- [x] Nachweis: `pnpm format && pnpm check` grün

## Nachweis

- Rot → grün, e2e (eigene Konfiguration `tmp/0121/pw.config.ts`, Port 8092, ohne DB-Reset):
  `rundgang-agent-fokus-0121` AC-001 und AC-002 rot (im Tipp `["keyboard", …]` statt `[]`), AC-005
  rot (Android: Eingabefeld hatte den Cursor), AC-006 grün (unverändert); danach 4/4 grün. Dazu
  `rundgang-tastatur-0117` und `rundgang-agent-fokus-0117` (AC-017, AC-018 Computer): 13 bestanden,
  2 übersprungen (anderes Projekt).
- Rot → grün, Unit: `keyboard-proxy.test.tsx` AC-001 (übernahm die Tastatur eines Tipps) und AC-005
  (Android fokussierte) rot, danach 15/15 grün; `place.test.ts` 49/49 nach Entfernen von
  `opensNewAgentChat`.
- Simulator (iPhone 18 Pro Max), Bildfolgen in `tmp/0121/vid/`, Protokoll je Bild in `log.txt`:
  vorher `nav1` (Safari, „Verwalten“ › „AI Agent“: Cursor „Na|chricht“) und `n1` (Web-App-Ansicht,
  „AI First 1“: Fokus bei x = 507, Tastatur steigt im Gleiten, Feld schräg; Zurückwischen mit
  Zubehörleiste über der Leiste); nachher `n2` hell und `n3` dunkel (Seite gleitet allein herein,
  sichtbare Fläche bleibt 956 pt, kein Fokus; Zurückwischen ohne Tastatur, „Übersicht“ mit Leiste)
  und `nav2` dunkel (Safari: kein Cursor beim Ankommen; ein Tipp ins Feld setzt ihn vor
  „Nachricht“ mit Tastatur). Probe „Fokus nach 400 ms“: `shots/e1safari` (Cursor ohne Tastatur).
- `pnpm format && pnpm check` grün.
