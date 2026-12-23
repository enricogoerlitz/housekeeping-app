---
status: umgesetzt
datum: 2026-12-23
---

# 0217 — Tastatur aus Review 15

**Quelle:** Review 15 (`tmp/ux-review-15/`): T15-01 (sollte, Regression), T15-02, T15-03, T15-04
(nice-to-have) aus `tastatur-regression.md`, T14-01 (Nachprüfung), C15-01 aus `code.md`, A15-01
(sollte, unsicher) aus `android-chrome.md`. Enrico hat alle Befunde freigegeben. **Kritischer
Pfad:** nein; nur Bewegungen, Cursor und Fokus der Oberfläche, keine Daten, kein Sync.

## Ziel

Ein kleines Fenster mit Eingabefeld („Bereich anlegen“, „Markt anlegen“, „Haushalt umbenennen“)
kommt auf dem iPhone mit der Tastatur, das Feld ist in keinem Bild verdeckt, und der Cursor blinkt,
sobald das Fenster steht. Ein Menü bei offener Tastatur öffnet ruhig an seinem Platz. Nach einem
Hinweis „… gibt es nicht mehr“ trägt der Seitentitel keinen Ring. Auf Android rückt ein weiter
unten angetipptes Feld eines hohen Fensters über die Tastatur.

## Nicht-Ziele

- Keine e2e-Tests (Auftrag), keine Migration, kein neuer Lese- oder Schreibweg.
- Sport bleibt unberührt.
- T14-04 (Schließen mit offener Tastatur) und T14-07 bleiben Grenzen (Spec 0212, Entscheidungen 7, 8).
- T15-05 (Beschriftung „Artikel“, irrelevant) wird nicht gebaut.

## Schon erledigt

- Gemeldet vor der Vorhersage startet die Tastatur mit der Meldung, „Was fehlt?“ gleitet mit: Spec
  0207, REQ-001 (`onKeyboardRetimed`, `keyboard-glide.ts`).
- Vorhersage ab dem Ende der Tipp-Aufgabe, Cursor beim Übergeben verborgen: Spec 0212, REQ-001,
  REQ-005.
- Menü folgt seinem Knopf, solange es offen ist: Spec 0178, REQ-011.

## Anforderungen

### Fenster und Tastatur (T15-01, T14-01)

**REQ-001 — Was mit der Tastatur hochfährt, startet mit ihr.** Meldet WebKit die Tastatur früher
als vorhergesagt (ein Wert, gelernt unter Last), startet nicht nur „Was fehlt?“ (Spec 0207), sondern
auch das Fenster, das mit ihr hereinfährt oder auf sie steigt, und sein Inhalt mit der Meldung.
Offline: offline vollständig.

- AC-001: Angenommen gelernt sind 300 ms · Wenn die Tastatur nach 110 ms gemeldet wird · Dann springt
  die noch gehaltene Fahrt des Fensters dorthin, wo sie mit der Meldung steht Und gemeldet nach der
  Vorhersage bleibt sie
- AC-002: Angenommen „Bereich anlegen“, „Markt anlegen“, „Haushalt umbenennen“ mit zu spät
  gelernter Verzögerung · Dann ist das Feld im Simulator in keinem Bild hinter der Tastatur

**REQ-002 — Der Cursor blinkt, sobald das Fenster steht.** Ist die vorhergesagte Tastatur
angekommen, steht das Fenster, das mit ihr fuhr: der verborgene Cursor (Spec 0212, REQ-005) kommt
zwei Bilder danach zurück, nicht 0,6 s später. Kam die Tastatur ohne Vorhersage, bleibt es, wie es
war. Offline: offline vollständig.

- AC-003: Angenommen ein Fenster übernimmt die vorhergesagte Tastatur · Wenn sie angekommen ist ·
  Dann ist der Cursor nach zwei Bildern wieder sichtbar
- AC-004: Angenommen „Haushalt umbenennen“, „Markt anlegen“ · Dann steht kein Cursor über dem
  Seitenkopf (Spec 0212, AC-006) Und er blinkt im Feld höchstens 0,15 s, nachdem das Fenster steht

### Menü, Fokus (T15-03, T15-04)

**REQ-003 — Ein Menü bei offener Tastatur öffnet nach ihr.** Tippt man auf dem iPhone mit offener
Tastatur auf den Knopf eines Menüs („Reihenfolge übernehmen von …“), geht erst die Tastatur
(`keyboardAwayFirst`), dann öffnet das Menü dort, wo es bei stehendem Fenster hingehört. Ohne
Tastatur und am Computer öffnet es sofort. Offline: offline vollständig.

- AC-005: Angenommen iPhone, ein Feld im Fenster hat den Cursor · Wenn ich auf den Menüknopf tippe ·
  Dann bleibt das Menü zu, bis die Tastatur gegangen ist Und öffnet dann an der Stelle, wo der Knopf
  jetzt steht
- AC-006: Angenommen keine Tastatur · Wenn ich auf den Menüknopf tippe · Dann öffnet es sofort

**REQ-004 — Ein Seitentitel, der den Fokus nach einem Fenster bekommt, zeigt nach Fingern keinen
Ring.** Nimmt der Titel der Seite den Fokus per Skript (das Fenster ging, sein Auslöser auch), trägt
er keinen Ring, wenn zuletzt ein Finger oder eine Maus bedient hat; nach Tab oder Escape bleibt der
Ring. Offline: offline vollständig.

- AC-007: Angenommen zuletzt ein Tipp · Wenn der Titel den Fokus bekommt · Dann ohne Ring
- AC-008: Angenommen zuletzt die Tab-Taste · Wenn der Titel den Fokus bekommt · Dann mit Ring

### Android (A15-01)

**REQ-005 — Android: das Feld rückt über die Tastatur.** Wird die Seite auf Android für die
Tastatur niedriger (Spec 0197, REQ-012), rollt die App den Inhalt um das Feld mit dem Cursor nur
so weit, dass Feld und Beschriftung ganz zu sehen sind; hat Chrome es schon selbst ins Bild
gerollt, bewegt sich nichts. Offline: offline vollständig.

- AC-009: Angenommen Android, „Zusatz“ im Kalendereintrag hat den Cursor · Wenn die Seite für die
  Tastatur niedriger wird · Dann rollt der Inhalt, bis das Feld ganz über der Tastatur steht
- AC-010: Angenommen das Feld steht schon ganz im Bild · Dann rollt nichts

## Entscheidungen

1. REQ-001: Ursache von T15-01: nur `keyboard-glide.ts` folgte einer früheren Meldung (Spec 0207);
   ein Fenster wartete auf die Vorhersage. Die Fahrten (Eingang, Höhenänderung, Inhalt;
   `startsWithKeyboard`) springen per `currentTime` auf den Stand, den sie mit der Meldung hätten,
   nie zurück, erst ab 20 ms Rückstand (jeder Sprung übergibt die Animation neu an den Compositor).
   `startTime` zu setzen wirkt in WebKit an einer laufenden Animation nicht (Simulator 6/6 verdeckt
   wie ohne). Im ersten Bild nach dem Anlegen wird ebenso ausgerichtet: WebKit startet eine im Tipp
   gemachte Animation erst mit dem nächsten gezeichneten Bild. Die Meldung kommt bis 70 ms nach dem
   sichtbaren Start der Tastatur; die Fahrten starten deshalb mit ihr, nicht 20 ms danach. Von mir
   entschieden.
2. REQ-002 ersetzt für die vorhergesagte Ankunft die Wartezeit aus `caretQuietMs`
   (`SHEET_GLIDE_MS + 350 ms`) aus Spec 0212, REQ-005; Spec 0212, AC-006 (kein Cursor über dem
   Kopf) bleibt. Kam die Tastatur früher, zählt die neue Ankunft.
3. REQ-003: Das Menü wartet auf das Ende der Sink-Bewegung der Tastatur (`keyboardMotion()`), nicht
   auf eine eigene Zeit; sein Knopf behält dafür den Cursor (`keepsField`), damit die Engine das
   Gehen voraussieht (Skill-Regel 5).
4. REQ-005: Ob Chrome auf dem Gerät selbst rollt, lässt sich ohne Gerät nicht prüfen (Befund
   unsicher). Die App rollt deshalb selbst, nur bei verdecktem Feld; rollt Chrome zuerst, ist das Feld
   sichtbar und nichts geschieht. Von mir entschieden.

5. C15-01 (Cursor im leeren Feld unsichtbar) ist im Simulator nicht nachvollziehbar: vorher 8/8
   und nachher alle Läufe mit Cursor im leeren Feld; das Neuzeichnen aus Spec 0212, REQ-005 bleibt.
6. T14-01 („Was fehlt?“ hinter der Tastatur) ist am Stand von develop sauber (6/6, mit spät
   gelernter Verzögerung 3/3); diese Spec ändert `keyboard-glide.ts` nicht. Unter hoher Last bleibt
   es eine Grenze (Spec 0212).

## Daten

Entfällt: nichts Neues gelesen oder geschrieben.

## Umsetzung

- [x] 1. UI: gehaltene Fahrten folgen der früheren Meldung (AC-001)
- [x] 2. UI: Cursor nach vorhergesagter Ankunft (AC-003)
- [x] 3. UI: Menü nach der Tastatur (AC-005, AC-006)
- [x] 4. UI: Seitentitel ohne Ring nach Fingern (AC-007, AC-008)
- [x] 5. UI: Android-Feld über die Tastatur (AC-009, AC-010)
- [x] 6. Skill `mobile-sheets-keyboard` ergänzt
- [x] Nachweis: `pnpm format:check && pnpm check` grün; iPhone-Simulator (Safari), Playwright
      (Android-Emulation), hell und dunkel

## Nachweis

Gemessen im iPhone-Simulator (iPhone 18 Pro, Safari, Produktions-Build auf Port 8120), Video
Bild für Bild; „vorher“ ist develop (fd1c3cbf), Last unter 25, wenn nicht anders genannt. Rote
Läufe der Komponententests vor der Umsetzung: `tmp/ux-review-15/fix-0217/red/`.

| Prüfung                                                                 | vorher                      | nachher                        |
| ----------------------------------------------------------------------- | --------------------------- | ------------------------------ |
| „Bereich anlegen“, Verzögerung zu spät gelernt (`seedkb=200`), verdeckt | 6/6 (8–12 Bilder, ≤ 170 ms) | 0/10 (dazu 0/3 bei Last 26–33) |
| „Bereich anlegen“, normal gelernt, verdeckt                             | 0/10                        | 0/13                           |
| „Haushalt umbenennen“, normal / zu spät gelernt, verdeckt               | 0/5 / –                     | 0/5 / 0/3                      |
| „Markt anlegen“, normal / zu spät gelernt, verdeckt                     | 0/4                         | 0/5 / 0/3 (Last 28–60)         |
| Cursor nach dem Stehen des Fensters (AC-004)                            | 605–789 ms                  | 33–144 ms, nie über dem Kopf   |
| Cursor im leeren Feld sichtbar (C15-01)                                 | 8/8                         | alle Läufe                     |
| „Was fehlt?“ hinter der Tastatur (T14-01, A/B abwechselnd)              | 0/8                         | 0/8                            |
| Menü „Reihenfolge übernehmen von …“ bei offener Tastatur (AC-005)       | springt über den Kopf       | öffnet ruhig, hell und dunkel  |
| Android (Pixel-7-Emulation): „Zusatz“, „Notiz“ (dunkel), „Titel“ Reise  | „Zusatz“ verdeckt           | alle ganz über der Tastatur    |
| Desktop 1280 × 800: Menü öffnet sofort (AC-006), hell und dunkel        | –                           | ja                             |

Komponententests: AC-001, AC-003, AC-005, AC-006 in `keyboard.test.tsx`, `sheet-keyboard.test.tsx`,
`choice.test.tsx`; AC-007, AC-008 in `return-focus.test.tsx`; AC-009, AC-010 in
`use-layout-keyboard.test.tsx`. `pnpm format:check && pnpm check` grün.

Der Seitentitel ohne Ring (T15-04, AC-007, AC-008) ist nur im Komponententest geprüft.

**Offen:** Ob Chrome auf einem echten Android-Gerät selbst rollt, ist nur emuliert geprüft
(Entscheidung 4).
