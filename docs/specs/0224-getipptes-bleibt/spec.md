---
status: umgesetzt
datum: 2026-12-23
---

# 0224 — Getipptes bleibt (Fehler aus den E2E-Tests)

**Quelle:** e2e-Lauf 51258218639 auf `develop` vor dem Release: `rundgang-backend-sync` (0018,
AC-007 bis AC-009), `rundgang-agent-uebergabe-0075` (AC-036, AC-040), `rundgang-rezepte-kochmodus`
(AC-009, AC-010). **Kritischer Pfad:** nein. Kein Schema, keine Sync-Regel und kein Schreibweg
ändern sich, nur was Felder und Fenster auf dem Gerät zeigen.

## Ziel

Was jemand getippt hat, verschwindet nicht: nicht, wenn der Server das Speichern ablehnt, nicht,
wenn ein langer Chat in einem neuen weitergeht, und mit Escape fragt das Rezept wieder, bevor es
Änderungen verwirft.

## Nicht-Ziele

- Keine Änderung an `e2e/`: Die drei Tests beschreiben das gewollte Verhalten und bleiben.
- Sport bleibt unberührt (Entscheidung 3).

## Anforderungen

**REQ-001 — Abgelehnt gespeichert, Getipptes bleibt.** Lehnt der Server das Speichern im Fenster
eines Kalendereintrags ab, bleiben die getippten Felder stehen und das nächste „Fertig“ speichert
sie. Das Fenster folgt fremden Änderungen weiter (Spec 0191, REQ-004), nur nicht, solange das eigene
Speichern läuft; danach holt es sie nach. Offline: unverändert (Speichern ist gesperrt).

- AC-001: Angenommen Zusatz und Uhrzeit sind geändert · Wenn der Server „Fertig“ ablehnt · Dann
  stehen beide noch im Fenster Und das nächste „Fertig“ speichert sie
- AC-002: Angenommen mein Speichern läuft und wird abgelehnt · Wenn Nadja währenddessen die Notiz
  ändert · Dann steht ihre Notiz im Fenster Und mein Zusatz bleibt
- AC-003: Angenommen ich habe den Zusatz mit Enter gespeichert · Wenn Nadja ihn danach ändert · Dann
  zeigt das offene Fenster ihren Wert

**REQ-002 — Der Text geht in den neuen Chat mit.** Geht der KI-Agent selbst in einem anderen Chat
weiter, nimmt er den Text im Feld mit (Spec 0075, REQ-018). Der Entwurf je Chat bleibt (Spec 0203,
REQ-010). Offline: Senden und Übergabe brauchen Netz, der Entwurf liegt nur auf dem Gerät.

- AC-004: Angenommen im langen Chat steht „Hier die nächsten“ · Wenn ich „Im neuen Chat
  weitermachen“ tippe · Dann steht der Text im neuen Chat Und nicht mehr im alten
- AC-005: Angenommen die erste Frage eines neuen Chats ist gesendet und ich tippe schon die nächste ·
  Wenn der Server dem Chat seine Adresse gibt · Dann bleibt das Getippte stehen
- AC-006: Angenommen in einem anderen Chat steht ein Entwurf · Wenn ich dorthin wechsle · Dann steht
  dort sein eigener Entwurf

**REQ-003 — Escape fragt, und die Frage bleibt.** Escape im bearbeiteten Rezept öffnet „Änderungen
verwerfen?“ beim Loslassen der Taste, wie „Liste und Detail“ (Spec 0215, REQ-005) und der
Kochmodus. Offline: unverändert.

- AC-007: Angenommen der Titel ist geändert · Wenn ich Escape drücke · Dann bleibt „Änderungen
  verwerfen?“ stehen Und ein zweites Escape schließt nur die Frage
- AC-008: Angenommen nichts ist geändert, oder ein Menü steht offen · Wenn ich Escape drücke · Dann
  endet das Bearbeiten ohne Frage, bzw. schließt nur das Menü

## Entscheidungen

1. AC-005 stand nicht im e2e-Befund, hat aber dieselbe Ursache (der Entwurf hängt seit 0203 an der
   Chat-Kennung, und die wechselt) und wird vom selben Handgriff behoben.
2. Andere Fenster mit Entwurf: „Reise“, „Aufgabe“, „Artikel“ und „Dauerposten“ übernehmen keine
   fremden Werte in ihre Felder und haben den Fehler nicht.
3. „Satz N“ in Sport folgt fremden Änderungen auch, schließt aber beim Speichern sofort; dort kann
   nichts zurückspringen, das man noch sieht. Nichts geändert.
4. Andere Escape-Wege: Das Tages-Fenster, Filter, Menüs, Tooltips und das Ziehen stellen auf den
   Tastendruck keine Frage; „Liste und Detail“ und Kochmodus fragen schon beim Loslassen.

## Daten

Entfällt: keine neuen Daten, nur der Zustand im Speicher des Geräts.

## Umsetzung

- [x] 1. REQ-001 in `entry-sheet.tsx` (AC-001 bis AC-003)
- [x] 2. REQ-002: `moveKeptDraft` in `packages/ui`, `agent-screen.tsx` (AC-004 bis AC-006)
- [x] 3. REQ-003 in `use-page-editor.ts` (AC-007, AC-008)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; Playwright wie unten

## Nachweis

Rot vorher, Logs in `tmp/ux-review-16/fix-0224/red/`. Grün danach in `after.log`. Playwright
(Chromium) gegen den eigenen Dev-Server, Desktop hell und Pixel 7 dunkel; die Zahlen sind einzelne
Prüfungen:

| Punkt   | Skript       | Vorher | Nachher |
| ------- | ------------ | ------ | ------- |
| REQ-001 | `entry.cjs`  | 6/16   | 16/16   |
| REQ-002 | `agent.mts`  | 4/10   | 10/10   |
| REQ-003 | `escape.cjs` | 4/10   | 14/14   |

REQ-003 hat nachher mehr Prüfungen, weil das Skript vorher am fehlenden Verwerfen aufhörte. Der
KI-Agent antwortet im Skript aus `e2e/agent-fake.ts`, ohne echte KI. Die drei e2e-Tests selbst
liefen hier nicht. Testdaten mit Präfix F0224 sind gelöscht.
