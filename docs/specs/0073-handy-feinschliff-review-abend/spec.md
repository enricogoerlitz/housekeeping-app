---
status: freigegeben
datum: 2026-11-29
---

# 0073 — Handy-Feinschliff aus dem Test am 29.11. abends

**Quelle:** Enricos Test am 29.11.2026 abends (iPhone-PWA). Die übrigen Punkte desselben Tests stehen in Spec 0069
(AI-Chat, Nachtrag „abends“), 0070 (REQ-010) und 0071 (AC-012, REQ-012 – REQ-014). **Kritischer Pfad:** nein.

## Ziel

Zwei Stellen, die am iPhone stören: Im Kochmodus lassen sich lange Zutatenlisten nicht nach Gruppen zusammenklappen,
und das Ziehen einer Reise im Kalender lässt das Fenster „Neue Reise“ flackern. Gelöst ist es, wenn Kochen mit Gruppen
übersichtlich ist und das Reisefenster ruhig aufgeht.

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

## Entscheidungen

1. REQ-001: der aufgeklappte Zustand wird nicht gespeichert (AC-002); das hält den Kochmodus einfach.
2. REQ-003 verworfen: die wiederholte Mikrofonfrage lag an einer iPhone-Einstellung (Enrico).
3. REQ-002: Ursache erst im iPhone-Simulator mit Video nachstellen, dann beheben (wie bei Spec 0071, REQ-010).

## Daten

Keine Änderung an Datenbank oder Gerätespeicher.

## Umsetzung

- [ ] 1. Zutatengruppen im Kochmodus klappbar (AC-001 – AC-003)
- [ ] 2. Reise ziehen am iPhone: nachstellen, beheben (AC-004, AC-005)
- [x] 3. Mikrofon – verworfen (REQ-003)
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; iPhone-Simulator hell/dunkel
