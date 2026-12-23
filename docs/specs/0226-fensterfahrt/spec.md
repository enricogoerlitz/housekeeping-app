---
status: umgesetzt
datum: 2026-12-23
---

# 0226 — Fensterfahrt ohne Rücksprung

**Quelle:** Review 16 (`tmp/ux-review-16/`): T16-01 aus `tastatur.md`, C16-05 aus `code.md`
(Rückschritt durch Spec 0217). **Kritischer Pfad:** nein; nur Bewegungen der Oberfläche.

## Ziel

Kommt die iPhone-Tastatur früher, als die App sie gelernt hat (gelernt unter Last, ab etwa 200 ms),
fährt das angetippte Feld eines hohen Fensters („Notiz“ im Kalendereintrag) in einer Bewegung an
seinen Platz. Der Inhalt springt nicht zurück, und das Feld steckt nicht unter der Tastaturleiste.

## Nicht-Ziele

- Keine e2e-Tests (Auftrag), keine Migration, kein neuer Lese- oder Schreibweg.
- T16-02 (Menü in der installierten App) gehört nicht dazu.

## Anforderungen

**REQ-001 — Die Fahrt weiß, wo sie steht.** Was mit der Tastatur hochfährt, wird dort weitergerechnet,
wo es gezeichnet ist, nicht dort, wo es nach der ersten Vorhersage stünde. Offline: offline
vollständig.

- AC-001: Angenommen gelernt sind 250 ms, das Feld liegt tief in einem hohen Fenster · Wenn die
  Tastatur nach 110 ms gemeldet und das Feld danach noch einmal geprüft wird · Dann bleibt der Inhalt
  an seinem Platz
- AC-002: Angenommen die Tastatur steigt schon · Wenn eine neue Fahrt beginnt · Dann beginnt sie an
  ihrem Anfang und springt nicht um die schon vergangene Zeit vor

## Entscheidungen

1. Ursache (im Simulator mitgeschrieben und im Test nachgestellt): Meldet WebKit die Tastatur früher
   als vorhergesagt, schiebt `alignRides` (Spec 0217) die Fahrt per `currentTime` vor. Der Reststand
   des Inhalts (`rideFrom`, `shift()`) zählte weiter ab der ersten Vorhersage. 280 ms nach dem Tipp
   prüft die App das Feld noch einmal, zog den zu großen Rest ab und rollte zurück. Der Reststand kommt
   jetzt aus der Zeit der Animation selbst; damit gilt auch Spec 0218, REQ-012 weiter (sie läuft erst,
   wenn WebKit nach der Tipp-Aufgabe zeichnet).
2. C16-05: Eine Fahrt, die erst während der Tastatur beginnt, meldet einen negativen Halt; das
   Ausrichten zählt dann ab ihrem eigenen Anfang. Gilt für den Inhalt und beide Fahrten des Fensters.

## Daten

Entfällt: nichts Neues gelesen oder geschrieben.

## Umsetzung

- [x] 1. UI: Reststand aus der Animation (AC-001)
- [x] 2. UI: späte Fahrt ohne Vorsprung (AC-002)
- [x] 3. Skill `mobile-sheets-keyboard` ergänzt
- [x] Nachweis: `pnpm format:check && pnpm check` grün; iPhone-Simulator

## Nachweis

Gemessen im iPhone-Simulator (iPhone 18 Pro, Safari, hell, Produktions-Build auf Port 8129), Video Bild
für Bild und Mitschrift der Animationen; „vorher“ ist develop (1e7b6651), beide Stände abwechselnd, Last
beim Messen unter 15. Rote Läufe der Tests: `tmp/ux-review-16/fix-0226/red/`.

| Prüfung                                                                    | vorher                        | nachher       |
| -------------------------------------------------------------------------- | ----------------------------- | ------------- |
| Hohes Fenster gerollt, „Notiz“, gelernt 250 ms: Inhalt rollt zurück        | 5/5 (207–311 pt)              | 0/5           |
| … Feld steckt unter der Leiste                                             | 3/3 mit Video (bis 0,9–1,0 s) | 0/4 mit Video |
| Hohes Fenster ungerollt, „Notiz“, gelernt 250 ms: Inhalt rollt zurück      | 3/4                           | 0/4           |
| Hohes Fenster gerollt, gelernt 150 ms: rollt zurück                        | 0/4                           | 0/4           |
| Hohes Fenster gerollt, natürlich gelernt: rollt zurück                     | 0/5                           | 0/5           |
| Kleines Fenster „Markt anlegen“, gelernt 200 ms / natürlich: Feld verdeckt | 0/10 / 0/5                    | 0/10 / 0/5    |
| … Cursor nach dem Stehen des Fensters (Spec 0217, AC-004)                  | 68–122 ms                     | 51–130 ms     |
| „Was fehlt?“, gelernt 250 ms: verdeckt                                     | 0/8                           | 0/8           |

Tests: AC-001 und AC-002 in `keyboard.test.tsx`. `pnpm format:check && pnpm check` grün.

**Nicht geprüft:** installierte App, dunkel, echtes iPhone. AC-002 ist nur im Test geprüft; im Simulator
kam die späte Fahrt nur zusammen mit dem Rücksprung vor.
