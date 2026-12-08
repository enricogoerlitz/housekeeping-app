---
status: freigegeben
datum: 2026-12-08
---

# 0105 — Diktat über das Gerät

**Quelle:** Enrico, 08.12.2026: Das Diktat der iPhone-Tastatur funktioniert sehr gut; das Mikrofon
der App soll die Spracherkennung des Geräts nutzen statt eines externen Dienstes. Entschieden:
Option A (Spracherkennung des Geräts zuerst, Azure Speech nur als Rückfall). **Kritischer Pfad:**
nein (keine Daten, keine Anmeldung, kein Sync; nur woher der Text des Mikrofons kommt).

## Ziel

Ich tippe auf das Mikrofon – im AI Agent, in der Einkaufsliste, in „Mit KI ändern“ – und spreche. Die
Wörter erscheinen so zuverlässig wie beim Diktat der iPhone-Tastatur, auch wenn ich zwischendurch
kurz Pause mache. Wo das Gerät keine Spracherkennung hat, geht das Mikrofon weiter wie bisher.

## Nicht-Ziele

- Azure Speech entfernen: Es bleibt Rückfall, bis Enrico das Diktat über das Gerät auf seinem iPhone
  (Home-Bildschirm) und am Mac bestätigt hat; das Entfernen ist eine eigene Spec.
- Eine Auswahl der Spracherkennung in den Einstellungen oder ein sichtbarer Hinweis, welche läuft.
- Die nativen Apps (iOS/Android): Sie haben weiter keine Spracheingabe (`speech.ts`).
- Mikrofon-Knöpfe offline freischalten: Was diktiert wird, geht an die KI und braucht Netz; die
  Knöpfe bleiben offline gesperrt wie bisher.

## Anforderungen

**REQ-001 — Gerät zuerst.** Hat der Browser die Spracherkennung des Geräts (Web Speech API,
`SpeechRecognition` oder `webkitSpeechRecognition`; Safari ab iOS 14.5 und macOS nutzen das
Apple-Diktat, Chrome seine eigene), hört das Mikrofon darüber zu: Deutsch (`de-DE`),
Zwischenergebnisse live, fortlaufend. Das Kurz-Token `speech-token` wird nicht geholt. Welche
Erkennung lief, steht unsichtbar am Dokument (`data-speech-engine="device"` bzw. `"azure"`).
Offline: offline lesend – die Erkennung selbst braucht kein Netz von der App; die Knöpfe sind
offline gesperrt (Nicht-Ziele).

- AC-001: Angenommen der Browser hat `webkitSpeechRecognition` · Wenn ich im AI Agent auf das
  Mikrofon tippe und „Zwei Rezepte mit Linsen“ sage und wieder tippe · Dann steht „Zwei Rezepte mit
  Linsen“ im Feld Und `speech-token` wurde nicht abgefragt Und `data-speech-engine` ist „device“
- AC-002: Angenommen die Erkennung des Geräts liefert „Zwei Rezepte“ noch als Zwischenergebnis ·
  Dann steht „Zwei Rezepte“ schon im Feld, bevor ich ein zweites Mal tippe
- AC-003: Angenommen die Erkennung hört zu · Wenn ich „Ende“ als eigene Äußerung sage · Dann endet
  das Diktat wie mit dem zweiten Tipp Und „Ende“ steht nicht im Feld (Spec 0040, Entscheidung 7)

**REQ-002 — Pausen überstehen.** Beendet das Gerät die Erkennung nach einer Pause von sich aus
(Safari tut das), startet die App sie neu, solange ich das Diktat nicht beendet habe. Was schon
erkannt war, bleibt genau einmal stehen; Wörter, die beim Ende nur als Zwischenergebnis da waren,
gehen nicht verloren. Kommt die Erkennung dreimal hintereinander nicht mehr ans Mikrofon, endet das
Diktat mit „Die Spracheingabe hat gerade nicht geklappt“. Offline: wie REQ-001.

- AC-004: Angenommen ich habe „Milch“ gesagt und das Gerät beendet die Erkennung nach einer Pause ·
  Wenn ich danach „und Eier“ sage und tippe · Dann steht „Milch und Eier“ im Feld (nicht „Milch Milch
  und Eier“)
- AC-005: Angenommen „Milch“ war beim Ende der Erkennung nur Zwischenergebnis · Dann steht „Milch“
  nach dem Neustart weiter im Feld
- AC-006 (Rand): Angenommen die neu gestartete Erkennung endet dreimal, ohne das Mikrofon zu öffnen
  · Dann endet das Diktat Und unter dem Feld steht „Die Spracheingabe hat gerade nicht geklappt“
- AC-007 (Rand): Angenommen ich tippe das zweite Mal · Dann startet die Erkennung nicht neu Und im
  Feld steht, was bis dahin erkannt war

**REQ-003 — Rückfall auf Azure.** Fehlt die Spracherkennung des Geräts (z. B. Firefox) oder meldet
sie beim Start, dass sie nicht verfügbar ist (`service-not-allowed`, `language-not-supported`, der
Start wirft, oder die erste Runde endet ohne Grund, bevor das Mikrofon offen war – etwa in der
installierten iPhone-App), läuft das Diktat wie bisher über Azure Speech (Spec 0003, AC-028), mit dessen
Online-Pflicht. Offline: Azure-Weg nur online (Hinweis „Offline – zum Bearbeiten brauchst du Netz“
wie bisher).

- AC-008: Angenommen der Browser hat keine Spracherkennung · Wenn ich auf das Mikrofon tippe · Dann
  holt die App `speech-token` Und `data-speech-engine` ist „azure“
- AC-009: Angenommen die Erkennung des Geräts meldet beim Start „service-not-allowed“ (Diktat am
  iPhone ausgeschaltet) · Wenn ich auf das Mikrofon tippe · Dann diktiere ich über Azure Speech
  weiter, ohne Fehlermeldung

**REQ-004 — Fehler verständlich.** Verweigere ich das Mikrofon (`not-allowed`), zeigt die App den
bestehenden Hinweis aus Spec 0040, AC-009, und fällt nicht auf Azure zurück; ohne Mikrofon
(`audio-capture`) „Kein Mikrofon gefunden“; fehlt der Erkennung das Netz (`network`), offline der
Offline-Hinweis, sonst „Die Spracheingabe hat gerade nicht geklappt“. Offline: wie REQ-001.

- AC-010: Angenommen das Mikrofon ist verweigert · Wenn ich auf das Mikrofon tippe · Dann steht
  „Ohne Freigabe fürs Mikrofon geht die Spracheingabe nicht. …“ unter dem Feld Und `speech-token`
  wurde nicht abgefragt
- AC-011 (Rand): Angenommen die Erkennung bricht während des Zuhörens mit „network“ ab und das Gerät
  ist online · Dann endet das Diktat mit „Die Spracheingabe hat gerade nicht geklappt“

## Entscheidungen

1. Option A von Enrico (08.12.2026): Gerät zuerst, Azure als Rückfall. Ändert Spec 0003, AC-028 und
   ADR-0009 (Nachtrag 08.12.2026): Azure Speech ist nicht mehr der erste Weg im Browser.
2. Rückfall nur bei „nicht verfügbar“ (`service-not-allowed`, `language-not-supported`, Start wirft),
   nicht bei verweigertem Mikrofon: Azure bräuchte dieselbe Freigabe. Von mir entschieden.
3. „Hört zu“ (Ring um das Feld, Spec 0075, REQ-022) beginnt mit `audiostart`, wenn das Mikrofon
   wirklich offen ist – wie bei Azure mit verbundenem Dienst. Von mir entschieden.
4. `no-speech` (Chrome nach Stille) ist kein Fehler: Die Erkennung wird wie nach einer Pause neu
   gestartet. Der Neustart nutzt dasselbe Erkennungsobjekt.
5. Jede Runde der Erkennung wird aus der vollständigen Ergebnisliste neu gebaut, nicht aus
   einzelnen Ereignissen angehängt: So doppelt sich kein Text, auch wenn ein Ergebnis mehrfach
   aktualisiert wird. Zusätzlich fasst die App Teile zusammen, die mit dem vorigen Teil beginnen
   („Milch“, „Milch und Eier“ → „Milch und Eier“), falls Safari Ergebnisse aufsummiert liefert.
   OFFEN: Ob Safari auf dem iPhone so liefert, prüft Enrico auf seinem Gerät; ein wörtlich
   wiederholtes Wort in einer neuen Äußerung („Ja“, „Ja“) erscheint dadurch nur einmal.
6. Keine Online-Prüfung im Weg über das Gerät: Ob die Erkennung Netz braucht, entscheidet das Gerät
   (Apple kann auf dem Gerät erkennen, Chrome braucht seinen Dienst und meldet sonst `network`).
7. Kein zusätzliches `getUserMedia` vor der Erkennung des Geräts: Sie fragt selbst nach dem Mikrofon,
   ein zweiter Zugriff könnte auf dem iPhone die Audiositzung stören.
8. CSP und Header bleiben: Die Web Speech API braucht kein `connect-src`; ein
   `Permissions-Policy`-Header ist nicht gesetzt (`staticwebapp.config.json`), das Mikrofon ist für
   die eigene Seite erlaubt.

## Daten

Keine. Gelesen, geschrieben oder gespeichert wird nichts; was gesprochen wird, verarbeitet das Gerät
bzw. dessen Anbieter (Apple, Google) wie beim Tastaturdiktat.

## Risiken

| Risiko                                                | Gegenmaßnahme                                           | Test                       |
| ----------------------------------------------------- | ------------------------------------------------------- | -------------------------- |
| Neustart-Schleife, wenn das Gerät sofort wieder endet | Abbruch nach drei Runden ohne Mikrofon (REQ-002)        | AC-006 (Unit)              |
| Text doppelt nach Neustart oder Aufsummieren          | Runde aus der vollständigen Liste, Teile zusammenfassen | AC-004, AC-005 (Unit, e2e) |
| Verweigertes Mikrofon landet still bei Azure          | `not-allowed` ist kein Rückfall                         | AC-010 (Unit)              |
| Bestehende Azure-Tests laufen über das Gerät          | `fakeSpeech` entfernt die Web Speech API im Test        | bestehende Diktat-e2e      |

## Umsetzung

- [x] 1. core: Runde aus der Ergebnisliste, Rundenende, Zusammenfassen, Rückfall-Fehler
      (`dictation-device.ts`); Tests rot zuerst (AC-003–AC-005, AC-009)
- [x] 2. App: `speech-device.ts` (Erkennung des Geräts, Neustart, Fehler, Wahl mit Rückfall),
      `speech.web.ts` nutzt sie, `data-speech-engine`; Tests rot zuerst
      (`scripts/speech-device.test.mjs`, AC-001–AC-011)
- [x] 3. e2e: `fakeSpeech` entfernt die Web Speech API; neu `e2e/rundgang-diktat-geraet-0105.spec.ts`
      (AC-001, AC-002, AC-004, AC-009)
- [x] 4. ADR-0009 Nachtrag 08.12.2026
- [x] Nachweis: `pnpm format:check && pnpm check` grün

## Nachweis

- core rot zuerst: `pnpm --filter @housekeeping/core exec vitest run src/dictation-device.test.ts` →
  rot (`dictation-device` fehlt), nach der Umsetzung 12/12 grün.
- App rot zuerst: `node --test apps/app/scripts/speech-device.test.mjs` → rot (ENOENT
  `speech-device.ts`), nach der Umsetzung 21/21 grün (Teil von `pnpm --filter @housekeeping/app
test`, 127/127).
- `pnpm format:check && pnpm check` grün (20/20 Aufgaben, Abdeckung core 96 % Zeilen); `pnpm build:web`
  grün.
- e2e `e2e/rundgang-diktat-geraet-0105.spec.ts` (3 Tests) und das geänderte `fakeSpeech` typgeprüft
  und gelintet, **noch nicht gelaufen**. Mitlaufen müssen die Diktat-e2e über Azure:
  `rundgang-diktat-csp-0003`, `senden-waehrend-diktat-0068`, `rundgang-agent-tastatur-mikro-1204`,
  `rundgang-agent-wischen-auswahl-diktat-1204`, `rundgang-backend-ki` (AC-028).
- Offen: Enrico prüft das Diktat über das Gerät auf dem iPhone (Home-Bildschirm) und am Mac
  (Entscheidung 5); danach eigene Spec zum Entfernen von Azure Speech.
