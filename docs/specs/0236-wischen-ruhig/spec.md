---
status: umgesetzt
datum: 2026-12-23
---

# 0236 — Wischen ruhig, auch im Stromsparmodus

**Quelle:** Enrico, 23.12.2026 (iPhone, installierte App): Das Wischen zwischen den Reitern ruckelt.
**Kritischer Pfad:** nein.

## Ziel

Wer auf dem iPhone zwischen Reitern wischt („Rezepte | Restaurants | Aktivitäten“), sieht den Inhalt
nach dem Loslassen ohne Halt weitergleiten, auch wenn das iPhone im Stromsparmodus weniger Bilder
zeichnen lässt. Aussehen und Bedienung bleiben, wie sie sind.

## Nicht-Ziele

- Kein Umbau von „Erleben“ (jeder Reiter bleibt eine eigene Seite) und kein Wechsel auf natives
  seitliches Scrollen.
- Nichts am Verhalten beim Ziehen selbst, an Schwellen, Texten oder Farben.
- Das Tages-Fenster (`SwipeArea`) und das Wegwischen von Zeilen bleiben unverändert.

## Anforderungen

**REQ-001 — Gleiten ohne Halt.** Der Weg nach dem Loslassen läuft im Takt des Bildschirms, nicht im
Takt der Seite. Offline: vollständig.

- AC-001: Angenommen, die Seite bekommt nur 30 Bilder je Sekunde · Wenn der Finger loslässt · Dann
  gleitet der Inhalt im nächsten Bild von seiner Stelle mit dem Tempo des Fingers weiter und endet
  genau auf dem Reiter, ohne darüber hinauszugehen
- AC-002: Angenommen, der Inhalt gleitet noch · Wenn ein Finger ihn greift · Dann hält er dort, wo er
  gerade zu sehen ist, und folgt dem Finger

**REQ-002 — Die Linie geht mit.** Offline: vollständig.

- AC-003: Angenommen, der Inhalt gleitet zu einem Reiter · Wenn die Linie unter den Reitern mitgeht ·
  Dann läuft sie im selben Takt und steht am Ende in Breite und Lage wie bisher

**REQ-003 — Arbeit nach der Bewegung.** Was die Seite beim Loslassen neu zeichnet, hält das
Gleiten nicht auf. Offline: vollständig.

- AC-004: Angenommen, der Finger lässt über der Schwelle los · Wenn das Gleiten beginnt · Dann
  zeichnet die Seite Name des Reiters, Kopf und den übernächsten Nachbarn erst danach (ein bis zwei
  Bilder später), aber immer, bevor ein Finger den Inhalt greift oder das Gleiten endet

## Entscheidungen

1. `swipe-glide.ts` gibt den ganzen Weg beim Loslassen als Web-Animation (`transform`) an den Browser.
   Kurve und Dauer sind die der bisherigen Feder. Der Wert `offset` läuft auf derselben Uhr mit, damit
   Kopf, `toolbar` und das Ende des Wischens wie bisher davon lesen.
2. Die Linie wird während des Gleitens gestreckt (`scaleX`) statt neu vermessen: Eine geänderte Breite
   kann der Browser nicht selbst zeichnen.
3. Kopf und `toolbar` gleiten nach dem Loslassen schon mit einer CSS-Transition (Spec 0086), sie
   brauchen nichts Neues.
4. Beim Ziehen zeichnet weiter die Seite. Im Stromsparmodus kommen dort höchstens 30 Bilder je Sekunde
   an; glätten ließe sich das nur mit einem Rückstand hinter dem Finger. Nicht gebaut.
5. OFFEN: Der Stromsparmodus als Ursache ist eine Annahme (gelber Akku auf Enricos Bildern). Der
   Simulator kennt ihn nicht; gemessen ist mit auf 30 Bilder begrenztem `requestAnimationFrame`.

## Daten

Entfällt.

## Umsetzung

- [x] 1. Ersatz für den Stromsparmodus und Messung vorher
- [x] 2. `swipe-glide.ts` mit Tests (AC-001, AC-002), Einbau in `TabSwipeArea`
- [x] 3. Linie der Reiter (AC-003)
- [x] 4. Nachweis

## Nachweis

„Erleben“ mit 150 Rezepten, 25 Restaurants und 45 Aktivitäten, alle mit Foto; Median / Maximum in ms.
Ersatz für den Stromsparmodus: `requestAnimationFrame` auf 30 Bilder je Sekunde begrenzt, in Chromium
dazu vierfach gedrosselte CPU. Der echte Stromsparmodus ist nicht gemessen.

| Messung                                             | n je Stand | Vorher   | Nachher  |
| --------------------------------------------------- | ---------- | -------- | -------- |
| Chromium, längster Halt im Gleiten                  | 20         | 55 / 69  | 30 / 49  |
| Simulator, Halt nach dem Loslassen, 30 Bilder       | 16         | 49 / 75  | 15 / 28  |
| Simulator, Halt nach dem Loslassen, 60 Bilder       | 16         | 35 / 53  | 15 / 28  |
| Simulator-Video, 30 Bilder: neue Bilder im Gleiten  | 16         | 9        | 16       |
| Simulator-Video, 30 Bilder: Halte über 25 ms        | 16         | 7 / 9    | 2 / 3    |
| Simulator-Video, 30 Bilder: längster einzelner Halt | 16         | 63 / 75  | 58 / 78  |
| Chromium, größter Abstand Finger–Inhalt (px)        | 20         | 17 / 33  | 16 / 34  |
| Chromium, längste Lücke beim Seitentausch           | 20         | 97 / 130 | 92 / 122 |

Nicht besser: ein einzelner Halt um das Loslassen bleibt im Video des Simulators, das Ziehen selbst
und der Seitentausch am Ende (dabei bewegt sich nichts, und im Video ändert sich kein Bild).
