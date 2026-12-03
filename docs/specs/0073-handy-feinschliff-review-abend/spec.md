---
status: freigegeben
datum: 2026-11-29
---

# 0073 — Feinschliff aus den Tests vom 29./30.11.

**Quelle:** Enricos Test am 29.11.2026 abends (iPhone-PWA). Die übrigen Punkte desselben Tests stehen in Spec 0069
(AI-Chat, Nachtrag „abends“), 0070 (REQ-010) und 0071 (AC-012, REQ-012 – REQ-014). **Kritischer Pfad:** nein.

## Ziel

Am iPhone lassen sich im Kochmodus lange Zutatenlisten nicht nach Gruppen zusammenklappen, und das Ziehen einer Reise
im Kalender lässt das Fenster „Neue Reise“ flackern; am Desktop flackert die Kalender-Woche bei einer bestimmten
Fensterbreite. Gelöst ist es, wenn Kochen mit Gruppen übersichtlich ist, das Reisefenster ruhig aufgeht und die Woche
bei jeder Breite stillsteht.

## Nicht-Ziele

- Keine Gruppen für Zubereitungsschritte (es gibt nur Zutatengruppen, `groupIngredients`).
- Kein neues Reisefenster; Inhalt und Felder bleiben wie in Spec 0022.
- Nichts am Mikrofon/Diktat (REQ-003 verworfen).

## Anforderungen

**REQ-001 — Zutatengruppen im Kochmodus ein- und ausklappen.** Jede Gruppe („Für den Teig“, „Für die Soße“) hat im
Kochmodus einen Kopf mit Pfeil, der sie ein- und ausklappt; Zutaten ohne Gruppe bleiben immer offen. Offline: offline
vollständig (nur Anzeige; der Zustand gilt, solange der Kochmodus offen ist).

- AC-001: Angenommen ein Rezept mit den Gruppen „Teig“ und „Soße“ im Kochmodus · Wenn Enrico auf „Teig“ tippt · Dann
  sind die Zutaten von „Teig“ verborgen, „Soße“ bleibt offen, und der Pfeil zeigt den Zustand (Bildschirmleser:
  „zugeklappt“)
- AC-002: Angenommen „Teig“ ist zugeklappt · Wenn Enrico den Kochmodus schließt und wieder öffnet · Dann sind alle
  Gruppen offen
- AC-003: Angenommen ein Rezept ohne Gruppen · Wenn der Kochmodus erscheint · Dann gibt es keinen Gruppenkopf

**REQ-002 — Reise ziehen am iPhone ohne Flackern.** Zieht Enrico im Kalender über Tage, um eine Reise anzulegen
(Spec 0016, REQ-007), öffnet das Fenster „Neue Reise“ einmal und ruhig; heute blitzt es auf, springt oder öffnet
ruckelig. Offline: offline lesend (Anlegen braucht Netz; offline ist das Ziehen wie heute gesperrt).

- AC-004: Angenommen iPhone, Kalender · Wenn Enrico von Freitag bis Sonntag zieht und loslässt · Dann öffnet „Neue
  Reise“ genau einmal mit Freitag bis Sonntag, ohne Aufblitzen, und der Kalender dahinter bleibt stehen
- AC-005: Angenommen das Fenster ist offen · Wenn Enrico „Abbrechen“ tippt · Dann ist keine Reise angelegt und die
  gezogene Markierung weg

**REQ-003 — Mikrofon so selten fragen wie möglich.** Verworfen (Enrico, 29.11. abends): war eine iPhone-Einstellung,
in der App ist nichts zu tun.

**REQ-004 — Kalender-Woche flackert bei bestimmter Fensterbreite.** Am Desktop springen in der Wochenansicht bei
einer bestimmten Fensterbreite die Titel der Einträge („Yoko Sushi“, „Vorgemerkt“, …) ständig auf und ab (im Video
endlos, auf dem Foto doppelt/verschwommen). Quelle: Enrico, 30.11. (Video IMG_8693, Foto IMG_8694, MacBook-Bildschirm).
Offline: offline vollständig.

- AC-008: Angenommen Wochenansicht am Desktop · Wenn Enrico die Fensterbreite langsam von 900 bis 1600 px ändert und
  bei jeder Breite anhält · Dann steht jeder Titel nach dem Anhalten still (kein wiederholtes Neu-Anordnen; höchstens
  eine Anordnung je Breite)
- AC-009: Angenommen ein Titel passt nicht in seine Spalte · Wenn die Woche erscheint · Dann endet er mit „…“ in einer
  festen Zeilenzahl, ohne zwischen ein- und zweizeilig zu wechseln

## Entscheidungen

1. REQ-001: der aufgeklappte Zustand wird nicht gespeichert (AC-002); das hält den Kochmodus einfach.
2. REQ-003 verworfen: die wiederholte Mikrofonfrage lag an einer iPhone-Einstellung (Enrico).
3. REQ-004: vermutlich schaukelt eine Messung (Breite → Umbruch → Höhe → Breite); erst die flackernde Breite im
   Browser finden und die Schleife belegen, dann beheben.
4. REQ-002: Ursache erst im iPhone-Simulator mit Video nachstellen, dann beheben (wie bei Spec 0071, REQ-010).

Ergänzung zu den Entscheidungen: REQ-002 ersetzt für Finger Spec 0016, REQ-007 („Cursor in Notiz“ nach dem
Ziehen); mit Maus bleibt es.

## Daten

Keine Änderung an Datenbank oder Gerätespeicher.

## Nachtrag 30.11.2026 abends (Enrico, Preview)

- **AC-032 — „Notiz“ in „Reise eintragen“ springt nicht.** Angenommen iPhone, „Reise eintragen“ offen · Wenn Enrico
  auf „Notiz“ tippt · Dann gleitet das Fenster in einer Bewegung auf die Tastatur und das Feld steht darüber; kein
  erstes Scrollen und kein zweites danach. Ursache: Der Inhalt wurde für das noch große Fenster ausgerichtet (ging
  nicht, das Fenster war noch nicht scrollbar) und nach dem Gleiten ein zweites Mal. Jetzt richtet die App das Feld
  für den Platz aus, an dem das Fenster auf der Tastatur stehen wird, gleitet dabei mit und misst erst nach dem
  Gleiten nach. Gilt für alle Fenster am iPhone.
- [x] Nachweis: ui `keyboard-reveal.test.ts` (AC-032, zuerst rot); Simulator-Video, Einzelbilder mit 10 fps: eine
      Bewegung in ~0,3 s, danach steht das Feld.

## Umsetzung

- [x] 1. Zutatengruppen im Kochmodus klappbar (AC-001 – AC-003) – jede Gruppe ist eine `Disclosure` (offen beim Öffnen
      des Kochmodus, Zutaten ohne Gruppe immer offen). Nachweis: e2e `rundgang-rezepte-kochmodus` „spec 0073 AC-001 /
      AC-002“ (zuerst rot), die übrigen Kochmodus-Tests grün
- [x] 2. Reise ziehen am iPhone (AC-004, AC-005) – Enricos Video (30.11.): nach dem Loslassen setzte „Reise
      eintragen“ den Cursor in „Notiz“, die Tastatur kam ungefragt unter dem sich öffnenden Fenster hoch, und das Fenster
      sprang mehrmals. Mit dem Finger bleibt der Cursor jetzt draußen (Maus: weiter in „Notiz“). Nachweis: e2e
      `rundgang-kalender-ziehen` AC-029 (Handy, zuerst rot), Handy-Tests der Datei grün; die Desktop-Tests AC-031,
      AC-015, AC-028 schlugen am 30.11. auch auf develop fehl: Testfehler (am Monatsende zeigt der Monat den der
      Wochenmitte, also schon Dezember), seit #205 behoben und am 03.12. einzeln grün. Springen beim Antippen von „Notiz“ in der
      installierten App: am 03.12. im Simulator in der App vom Home-Bildschirm nachgestellt und behoben. iOS schob die Seite
      um 338 pt hoch, während das Fenster auf die Tastatur fuhr; als die App das zurücksetzte, stand das Fenster für
      0,1 s rund 270 pt zu tief (Videos, dazu Messung je Bild). Ein Feld in einem Fenster nimmt in der installierten App
      den Cursor jetzt beim Tippen selbst, wie das Feld des Chats; er steht dann am Textende. Danach „Reise“ 3 von 3 und
      „Urlaub“ 1 von 1 eine Bewegung nach oben. Test: `controls.test.tsx`, zuerst rot
- [x] 3. Mikrofon – verworfen (REQ-003)
- [x] 4. Kalender-Woche ohne Flackern (AC-008, AC-009) – Ursache: `wholeWords` kürzte einen Titel auf eine Zeile; der
      gekürzte Text nahm eine andere Breite ein, das hob die Kürzung wieder auf, und so fort (Breiten 1100–1400 px).
      Jetzt zählt die Breite des gekürzten Texts. Nachweis: ui `primitives.test.tsx` 0073 AC-008 (zuerst rot);
      Playwright-Messung der Woche bei 700–1800 px in 4–10-px-Schritten: vorher Flackern bei 1100–1400 px, jetzt keins
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; iPhone-Simulator hell/dunkel
