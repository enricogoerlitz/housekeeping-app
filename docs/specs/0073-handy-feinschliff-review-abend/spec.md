---
status: freigegeben
datum: 2026-11-29
---

# 0073 — Handy-Feinschliff aus dem Test am 29.11. abends

**Quelle:** Enricos Test am 29.11.2026 abends (iPhone-PWA). Die übrigen Punkte desselben Tests stehen in Spec 0069
(AI-Chat, Nachtrag „abends“), 0070 (REQ-010) und 0071 (AC-012, REQ-012 – REQ-014). **Kritischer Pfad:** nein.

## Ziel

Drei Stellen, die am iPhone stören: Im Kochmodus lassen sich lange Zutatenlisten nicht nach Gruppen zusammenklappen,
das Ziehen einer Reise im Kalender lässt das Fenster „Neue Reise“ flackern, und die installierte App fragt nach jedem
Start erneut nach dem Mikrofon. Gelöst ist es, wenn Kochen mit Gruppen übersichtlich ist, das Reisefenster ruhig
aufgeht und die Mikrofonfrage so selten kommt, wie iOS es erlaubt.

## Nicht-Ziele

- Keine Gruppen für Zubereitungsschritte (es gibt nur Zutatengruppen, `groupIngredients`).
- Kein neues Reisefenster; Inhalt und Felder bleiben wie in Spec 0022.
- Keine eigene Spracherkennung ohne Browser-Mikrofon; der Weg über Azure Speech (Spec 0040) bleibt.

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

**REQ-003 — Mikrofon so selten fragen wie möglich.** In der installierten App (iPhone-PWA) fragt iOS nach jedem
Neustart erneut nach dem Mikrofon. Die App fragt höchstens einmal je App-Start, und wenn iOS die Erlaubnis für die
installierte App merken kann, gar nicht mehr. Offline: nur online (Diktat braucht Azure Speech).

- AC-006: Angenommen die App ist gestartet und Enrico hat das Mikrofon einmal erlaubt · Wenn er erneut diktiert ·
  Dann kommt keine zweite Frage, bis die App neu startet
- AC-007: Angenommen Enrico tippt zum ersten Mal nach dem Start auf das Mikrofon · Wenn iOS fragt · Dann fragt es nur
  einmal (nicht erst unsere Prüfung und danach Azure Speech noch einmal)

## Entscheidungen

1. REQ-001: der aufgeklappte Zustand wird nicht gespeichert (AC-002); das hält den Kochmodus einfach.
2. OFFEN (REQ-003): Annahme: WebKit merkt die Mikrofonerlaubnis einer Home-Bildschirm-App nur für die laufende
   Sitzung; dann bleibt es bei einer Frage je Start, und die App erklärt das einmal kurz (Hinweis unter dem
   Mikrofon). Vor dem Bau prüfen, ob iOS-Einstellungen (Safari → Mikrofon „Erlauben“) für die installierte App
   gelten; wenn ja, nennt der Hinweis diese Einstellung.
3. REQ-002: Ursache erst im iPhone-Simulator mit Video nachstellen, dann beheben (wie bei Spec 0071, REQ-010).

## Daten

Keine Änderung an Datenbank oder Gerätespeicher.

## Umsetzung

- [ ] 1. Zutatengruppen im Kochmodus klappbar (AC-001 – AC-003)
- [ ] 2. Reise ziehen am iPhone: nachstellen, beheben (AC-004, AC-005)
- [ ] 3. Mikrofon: eine Frage je Start, Prüfung zu Entscheidung 2 (AC-006, AC-007)
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; iPhone-Simulator hell/dunkel
