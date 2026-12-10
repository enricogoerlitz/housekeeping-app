---
status: umgesetzt
datum: 2026-12-10
---

# 0117 — Runde 5: Tastatur und Fokus

**Quelle:** UX-Review 4 (`tmp/ux-review-4/REVIEW.md`), Bereich Tastatur und Fokus: R-10, R-25,
V-15, V-17, V-18, V-19, V-33, V-34, V-35, V-36; dazu Enrico, 10.12.2026: „auf dem iphone schließt
sich die tastatur ja schrecklich! die input box flimmert unten voll“ und „auch wenn man in ai chat
rein navigiert und das ein ‚neuer chat‘ ist also leerer chat, dann sollte direkt fokus sein!“.
**Kritischer Pfad:** nein (Bedienung, keine Daten).

## Ziel

Wo ein Tipp zum Schreiben führt, steht der Cursor im Feld und die Tastatur ist auf dem iPhone sofort
da – ohne zweiten Tipp. Das Feld bleibt beim Tippen sichtbar, Seite und Fenster gleiten in einem
Zug statt in Etappen oder mit Sprung. Geht die Tastatur weg, sinkt „Was fehlt?“ mit ihr, ohne
Stehenbleiben und zweite Bewegung. Ein neuer Chat des AI Agent ist sofort zum Schreiben bereit.

## Nicht-Ziele

- Die Einfahrt der Fenster selbst (V-17 „Fenster ohne Einfahrt“) gehört zu R-09 im Bereich
  Fenster; hier nur, dass die Tastatur nicht mehr vor dem Fenster kommt.
- Kein zusätzlicher Knopf oder Schritt, wo iOS etwas nicht erlaubt; dort bleibt es beim alten
  Verhalten (V-18, ˄ ˅ zu Feldern, die erst die Tastatur verschiebt, neuer Chat ohne Tipp).
- Die native App (Spec 0015 ruht) und der Computer ändern sich nur, wo es genannt ist.

## Anforderungen

### Fokus im Tipp

**REQ-001 — „Als Prompt speichern“ (V-19).** Der Tipp öffnet die Tastatur, das Fenster setzt den
Cursor in „Titel“. Offline: wie bisher (Prompts speichern braucht Netz).

- AC-001: Angenommen eine Nachricht im Agent am iPhone · Wenn ich „Als Prompt speichern“ tippe ·
  Dann nimmt noch im Tipp ein Feld die Tastatur Und danach steht der Cursor in „Titel“

**REQ-002 — „Neuer Prompt“ und „Bearbeiten“ (V-35).** Im offenen Fenster „Prompts“ setzt der Tipp
den Cursor im Tipp selbst in „Titel“. Offline: wie bisher.

- AC-002: Angenommen das Fenster „Prompts“ am iPhone · Wenn ich „Neuer Prompt“ tippe · Dann hat
  „Titel“ den Cursor noch im Tipp
- AC-003: Angenommen ein gespeicherter Prompt · Wenn ich ⋯ › „Bearbeiten“ wähle · Dann hat „Titel“
  den Cursor noch im Tipp

**REQ-003 — Prompt einfügen (V-34).** Ein Prompt aus der Liste steht im Eingabefeld, der Cursor
am Textende. Offline: wie bisher.

- AC-004: Angenommen das Fenster „Prompts“ · Wenn ich einen Prompt tippe · Dann ist das Fenster zu
  Und das Eingabefeld hat den Text und den Cursor an seinem Ende

**REQ-004 — „Kommentar“ (V-33).** Der Knopf „Kommentar“ an den eigenen Sternen (Eintrag, Reise)
setzt den Cursor im Tipp ins Kommentarfeld. Offline: offline lesend (Kommentare brauchen Netz).

- AC-005: Angenommen ein vergangener Eintrag mit meinen Sternen · Wenn ich „Kommentar“ tippe ·
  Dann hat das Kommentarfeld den Cursor noch im Tipp

**REQ-005 — Zutat aus der Ansicht (V-17).** Ein Tipp auf eine Zutat in der Rezeptansicht (und ⋯ ›
„Zutat bearbeiten“) öffnet das Fenster ohne Tastatur. Offline: wie Spec 0107, REQ-004.

- AC-006: Angenommen „Lasagne“ in der Ansicht · Wenn ich eine Zutat tippe · Dann geht ihr Fenster
  auf Und kein Feld hat den Cursor

### Gleiten mit der Tastatur

**REQ-006 — Hohe Fenster gleiten gleichmäßig (V-15).** Ein hohes Fenster, das auf die Meldung der
Tastatur wartet, gleitet mit gleichmäßiger Kurve statt mit einem Ruck am Anfang. Offline: offline
vollständig.

- AC-007: Angenommen ein hohes Fenster am iPhone · Wenn die Tastatur gemeldet wird · Dann gleitet
  es mit der Kurve `cubic-bezier(0.25, 0.1, 0.25, 1)`

**REQ-007 — Feld am Seitenende (V-36).** Ein Feld am Ende einer Seite steht schon im Tipp über der
kommenden Tastatur; unten ist Platz, bis die Seite kürzer ist. Offline: offline vollständig.

- AC-008: Angenommen eine Seite ganz unten gescrollt · Wenn ich das letzte Feld tippe · Dann steht
  es sofort über der erwarteten Tastatur Und bleibt dort, wenn sie gemeldet wird

**REQ-008 — Feld am Ende eines hohen Fensters (R-25).** Ein hohes Fenster, das auf die Tastatur
wartet, rückt sein Feld sofort an die Stelle über der Tastatur, ohne gestufte Scroll-Animation.
Offline: offline vollständig.

- AC-009: Angenommen „Neuer Haushalt“ in einem hohen Fenster · Wenn ich das Feld tippe · Dann steht
  es sofort an seiner Stelle Und unten bleibt Platz, bis das Fenster kürzer ist

**REQ-009 — ˄ ˅ nur, wo sie wirken (R-10).** iOS entscheidet beim Fokus, welche Nachbarn ˄ ˅
erreichen. Felder, die nach dem Aufdecken unter der Tastatur oder dem Kopf liegen, nehmen in diesem
Moment keine Treffer an: der Pfeil ist grau statt an und tot. Offline: offline vollständig.

- AC-010: Angenommen „Zutat bearbeiten“ am iPhone · Wenn ich „Menge“ tippe · Dann ist ˅ grau, weil
  „Zusatz“ unter der Tastatur läge Und einen Frame später nehmen alle Felder wieder Tipps an
- AC-011: Angenommen „Rezept bearbeiten“ · Wenn ich mit ˅ von „Titel“ bis „Minuten“ und mit ˄
  zurück gehe · Dann wandert der Cursor in beide Richtungen (Simulator)

**REQ-010 — Links bei offener Tastatur (V-18).** Bewusst nicht geändert: ein Tipp auf einen Link
unter Safaris schwebender Adressleiste (über der Tastatur) erreicht die Seite nicht. Offline: –.

- AC-012: Angenommen „Neu anlegen“ im Kalender mit offener Tastatur · Wenn ich einen Link weiter
  oben tippe · Dann löst der erste Tipp ihn aus (Simulator)

**REQ-011 — Tastatur schließen ohne Flimmern (Enrico 10.12.; Spec 0107, REQ-002).** Geht die
Tastatur von „Was fehlt?“ (˅, Wischen, ✓) oder vom Eingabefeld des AI Agent, sinkt das Feld in
einem Zug an seine Stelle über der Leiste: kein Stehenbleiben bis zum Sprung, keine zweite
Bewegung, wenn die Leiste und der Rand unter dem Feld zurückkommen. Offline: offline vollständig.

- AC-013: Angenommen der Cursor in „Was fehlt?“ am iPhone · Wenn ich „Tastatur schließen“ tippe ·
  Dann gleitet das Feld in einer Bewegung an die Stelle über der Leiste Und bewegt sich nicht mehr,
  wenn die Leiste erscheint (beim AI Agent auch nicht, wenn der Rand unter dem Feld zurückkommt)
- AC-014: Angenommen die Tastatur geht · Dann rendert die App erst, wenn sie weg ist (200 ms)

### AI Agent

**REQ-012 — Neuer Chat mit Cursor (Enrico 10.12.; erweitert Spec 0107, REQ-003).** Öffnet die
Seite „AI Agent“ einen neuen, leeren Chat – aus Leiste, Verwalten, Seitenleiste, Zurück –, hat das
Eingabefeld den Cursor; auf dem iPhone mit Tastatur, wenn ein Tipp dorthin geführt hat. Offline:
nur online (das Feld ist offline gesperrt; dann kein Cursor und keine Tastatur).

- AC-015: Angenommen die Adresse `/ki-agent` ohne `chat` · Dann ist es ein neuer Chat; mit `chat`
  nicht
- AC-016: Angenommen „Verwalten“ am iPhone · Wenn ich „AI Agent“ tippe · Dann nimmt noch im Tipp ein
  Feld die Tastatur Und danach hat das Eingabefeld den Cursor
- AC-017: Angenommen ein neuer Chat am iPhone ohne Tipp geöffnet (Zurück des Browsers) · Dann hat
  kein Feld den Cursor Und ein Tipp ins Feld öffnet die Tastatur wie bisher
- AC-018: Angenommen der Computer · Wenn ich „AI Agent“ in der Seitenleiste klicke oder mit Zurück
  zum neuen Chat komme · Dann hat das Eingabefeld den Cursor

## Entscheidungen

1. REQ-001–004: Fokus synchron im Tipp über den vorhandenen Weg (`openKeyboardNow`,
   `focusAfterChange`); Kommentarfeld über `useOpenComment`. Von mir entschieden.
2. REQ-005: Kein Autofokus aus der Ansicht, auch nicht über ⋯ „Zutat bearbeiten“ (Fix-Idee V-17:
   meist will man die Menge nur sehen). Ersetzt für die Ansicht Spec 0107, AC-012 „mit Cursor“; der
   Bearbeiten-Modus öffnet weiter mit Cursor.
3. REQ-006: Hohe Fenster folgen der Meldung von WebKit, die ~190 ms nach dem Tipp kommt; die starke
   Ease-out-Kurve legte die halbe Strecke in einem Bild zurück und wirkte wie ein Sprung. Kleine
   Fenster behalten ihre Kurve.
4. REQ-009: iOS prüft beim Fokus, ob es den Nachbarn in seiner Mitte trifft, und beim Druck noch
   einmal. Felder, die nach dem Aufdecken nicht sichtbar sind, bekommen dafür einen Frame
   `pointer-events: none`. Grenze: ein Nachbar, der erst durch das Aufdecken sichtbar wird
   („Hinweis fürs Kochen“ unter „Zusatz“), bleibt grau – iOS hat ihn beim Fokus nicht im Blick, und
   ihn vorher zu zeigen hieße, den Inhalt ohne Gleiten springen zu lassen. Kein Extra-Schritt.
5. REQ-010: Plattformgrenze. Safari 26 legt seine Adressleiste als Pille über die Tastatur und
   nimmt die Tipps in den unteren ~40 pt der sichtbaren Fläche selbst (kein Touch-Ereignis erreicht
   die Seite). Als Web-App vom Home-Bildschirm gibt es die Pille nicht. Altes Verhalten bleibt.
6. REQ-011: Ursache (Simulator, jedes Bild): Safari zeigt die Seite mit ihrer neuen Höhe erst
   ~50 ms nach dem Tipp; das Feld stand bis dahin, sprang dann ~250 pt, und als die App die Leiste
   wieder zeigte, rückte es noch einmal. Jetzt: das Feld wartet zwei Bilder und gleitet dann in
   100 ms (ease-out) mit der Tastatur; es zielt gleich auf seine Stelle über der Leiste
   (`data-keyboard-room` von `BarRoom`, beim AI Agent dazu der Rand unter dem Feld, der erst mit
   dem Rendern zurückkam und das Feld noch ~14 pt rücken ließ); die App rendert erst nach 200 ms,
   damit nichts die Bilder aufhält. Grenze: die ~50 ms (Liste) bzw. ~90 ms (AI Agent), bis Safari
   die neue Seite zeigt, bleiben – vorher steht das Feld.
7. REQ-012: Der Tipp (Leiste, Seitenleiste, Verwalten, „Zurück“ der App) öffnet die Tastatur, wenn
   das Ziel ein neuer Chat ist (`opensNewAgentChat`); die Seite gibt sie beim Erscheinen ans Feld
   (`focusOnArrival`). Ersetzt Spec 0107, Nicht-Ziel 3 und Entscheidung 4. Ohne Tipp (Adresse,
   Zurück des Browsers, Neuladen) setzt das iPhone keinen Cursor: iOS öffnet die Tastatur dann
   nicht, und ein Cursor ohne Tastatur ließ Safari beim nächsten Tipp die ganze Seite hochschieben
   (Simulator). Am Computer immer Cursor.
8. V-17, Fenster ohne Einfahrt: der erste Aufbau des Fensters belegt den Haupt-Thread ~130 ms;
   gehört zu R-09 (Bereich Fenster), hier nicht doppelt gelöst.

## Daten

Keine. Entfällt: –

## Umsetzung

- [x] 1. Fokus im Tipp: Prompt speichern, Neuer Prompt, Bearbeiten, Einfügen, Kommentar
      (AC-001–AC-005), e2e `rundgang-tastatur-0117`
- [x] 2. Zutat aus der Ansicht ohne Tastatur (AC-006)
- [x] 3. `overlay.tsx`: Kurve hoher Fenster (AC-007); `keyboard.web.ts`: Seitenende, hohes Fenster,
      ˄ ˅ (AC-008–AC-010); Unit-Tests rot zuerst
- [x] 4. Tastatur schließen: `keyboard-glide.ts`, `keyboard.web.ts`, `BarRoom`, Rand des AI Agent
      (AC-013, AC-014);
      Unit-Tests rot zuerst; Bildfolge vorher/nachher
- [x] 5. Neuer Chat mit Cursor: `opensNewAgentChat` (core), `focusOnArrival` (ui), Tipp-Wege
      und Agent-Seite (AC-015–AC-018); e2e `rundgang-tastatur-0117`, `rundgang-agent-fokus-0117`
- [x] 6. Simulator: AC-011, AC-012, Gleiten (V-15, V-36, R-25), Schließen, hell und dunkel
- [x] Nachweis: `pnpm format && pnpm check` grün

## Nachweis

- Rot → grün, Unit: `keyboard.test.tsx` AC-008 (scrollTop 800 statt 1180), AC-009 (`scrollTo`
  aufgerufen), AC-010 (`['', '', '']` statt `['none', '', 'none']`), AC-014 (App sofort statt nach
  dem Gehen); `overlay-handy.test.tsx` AC-007 (`cubic-bezier(0.23, 1, 0.32, 1)`);
  `keyboard-glide.test.tsx` AC-013 (Halt fehlte, Ziel `0px` statt `-64px`, reduzierte Bewegung
  `0` statt `-64`, Rand des AI Agent `-64px` statt `-78px`; der Test „weiter in der Restzeit“ kam
  nach der Umsetzung); `keyboard-proxy.test.tsx` AC-016–AC-018 (`focusOnArrival` fehlte);
  `place.test.ts` AC-015 (`opensNewAgentChat is not a function`). Danach alle grün.
- Rot → grün, e2e (eigene Konfiguration, Port 8124, ohne DB-Reset): AC-001–AC-004, AC-006 rot
  (kein Fokus im Tipp bzw. Tastatur in der Ansicht), AC-005 rot im Eintragsfenster
  („Expected entry-visit-comment-field-input, Received undefined“), AC-016–AC-018 rot (kein Cursor);
  danach 10/10 grün.
- Simulator (iPhone 17, Software-Tastatur), Bildfolgen in `tmp/0117/vid/`: V-15 Notiz gleitet
  gleichmäßig über ~220 ms statt 45 pt in 55 ms (`v15c`→`v15d`); V-36 Feld schon vor der Meldung bei
  176, ohne Etappen (`v36a`→`v36b`); R-25 Inhalt sofort an Ort, Feld nie unter der Tastatur
  (`r25a`→`r25b`); V-17 keine Tastatur aus der Ansicht (`v17a`); R-10 ˅ in „Menge“ grau statt tot,
  „Rezept bearbeiten“ ˅/˄ beide Richtungen; REQ-011 `lc1` (vorher: Feld steht 3 Bilder, springt
  247 pt, rückt nach) → `lc5` hell und `lc6` dunkel (nachher: das Feld steht noch ~4 Bilder bei
  120 Hz, dann ein Zug, keine zweite Bewegung, wenn die Leiste kommt); AI Agent `ak2` (vorher: rückt
  nach dem Rendern noch 14 pt) → `ak3` dunkel (nachher: an seinem Platz in einem Schritt, sobald
  Safari die Seite zeigt, kein Nachrücken); REQ-012 `ag3` (Tastatur kommt mit dem Tipp auf
  „AI Agent“).
- Verwandte e2e (eigene Konfiguration): `rundgang-tastatur-0117`, `rundgang-agent-fokus-0117`,
  `rundgang-fokus-fenster`, `rundgang-agent-tastatur-mikro-1204` – 26 bestanden, 2 übersprungen.
