---
status: umgesetzt
datum: 2026-12-10
---

# 0106 — Runde 10.12.: Kalender – Eintrag aus „Wie war's?“, Fenster bleibt, Liste, Wischen

**Quelle:** Enrico, 10.12.2026: „Bei ‚Wie war's?‘ oben rechts in jeder Karte bzw. jedem Fenster ein
Kalender-Icon, das den Kalendereintrag öffnet“; „iPhone: Kalendereintrag (z. B. ein Rezept) öffnen,
ins Rezept springen, zurückwischen – das Fenster des Eintrags geht für einen Bruchteil einer
Sekunde runter und wieder hoch. Es soll einfach offen bleiben“; „Im Kalendereintrag eines Rezepts
‚Auf die Liste‘, nur als Icon“; „Handy-Kalender: Wischen soll nicht mehr zwischen Woche, Monat und
Jahr wechseln, sondern blättern – Woche zur nächsten Woche, Monat zum nächsten Monat. Die Ansicht
wechselt nur über die Tabs.“ **Kritischer Pfad:** nein (Bedienung und Darstellung; geschrieben
wird nur über bestehende Wege).

## Ziel

Aus „Wie war's?“ komme ich mit einem Tipp an den Kalendereintrag. Gehe ich aus dem Fenster eines
Eintrags ins Rezept und zurück, steht das Fenster einfach da. Aus dem Eintrag eines Rezepts lege ich
die Zutaten auf die Einkaufsliste, ohne erst ins Rezept zu gehen. Auf dem Handy blättert Wischen im
Kalender immer den Zeitraum, egal wo ich wische.

## Nicht-Ziele

- Kein neuer Weg auf die Einkaufsliste: der Kalendereintrag nutzt das Fenster „Was brauchst du
  wirklich?“ des Rezepts (Spec 0008, REQ-010), die Posten hängen wie dort nicht am Eintrag.
- Am Tablet und Desktop ändert sich am Kalender-Wischen nichts (dort gibt es keins).
- Das Wischen im Raster selbst (Vorschau daneben, Spec 0034 REQ-013, Spec 0089) bleibt, wie es ist.

## Anforderungen

**REQ-001 — „Wie war's?“ öffnet den Kalendereintrag.** Jede Karte von „Wie war's?“ und das Fenster
„Wie war's?“ (Sterne und Kommentar) haben oben rechts ein Kalender-Symbol „Eintrag öffnen“. Es
öffnet über der Übersicht das Fenster des Eintrags wie „Heute geplant“ (Spec 0074, REQ-002): ein
Planeintrag sein Fenster, ein Termin einer Serie das Fenster des Termins (Spec 0041), eine Reise das
Reise-Fenster. Aus dem Fenster „Wie war's?“ schließt es zuerst dieses (mit der Frage „Verwerfen?“,
wenn etwas eingegeben ist). Ein Tipp auf das Symbol bewertet nichts und öffnet nicht das Fenster
„Wie war's?“. Offline: offline lesend (öffnen geht, im Eintrag ist Ändern wie immer grau).

- AC-001: Angenommen „Wie war's?“ fragt nach „Kürbis-Risotto“ von gestern · Wenn ich auf der Karte
  „Eintrag öffnen“ tippe · Dann ist das Fenster „Kürbis-Risotto“ mit „Fertig“ offen Und das Fenster
  „Wie war's?“ war nie zu sehen
- AC-002: Angenommen das Fenster „Wie war's?“ von „Kürbis-Risotto“ ist offen · Wenn ich dort „Eintrag
  öffnen“ tippe · Dann ist es zu Und das Fenster „Kürbis-Risotto“ ist offen
- AC-003: Angenommen „Wie war's?“ fragt nach der Reise „Mallorca“ · Wenn ich „Eintrag öffnen“ tippe ·
  Dann ist das Reise-Fenster „Mallorca“ offen
- AC-004: Angenommen „Wie war's?“ fragt nach einem Termin der Serie „Yoga“ · Wenn ich „Eintrag
  öffnen“ tippe · Dann ist das Fenster des Termins offen
- AC-005: Angenommen ein Eintrag aus „Wie war's?“ · Wenn ich die Seite offline öffne · Dann ist
  „Eintrag öffnen“ bedienbar Und im Fenster des Eintrags steht „Offline – zum Bearbeiten brauchst
  du Netz“

**REQ-002 — Fenster des Eintrags bleibt offen.** Öffnet „Rezept öffnen“, „Aktivität öffnen“ oder
„Restaurant öffnen“ aus dem Fenster eines Eintrags (im Kalender und auf der Übersicht, auch ein
Termin einer Serie) die Seite, bleibt das Fenster darunter offen; zurück (Knopf „Zurück“, Wischen
oder Browser) steht es sofort an seinem Platz, ohne zu- und wieder aufzugehen oder hereinzugleiten.
Was im Fenster getippt war, bleibt. Solange die Seite obenauf ist, ist das Fenster nicht zu sehen
(bisher stand es auf der Übersicht über der Rezeptseite). Gleiche Lösung wie die Auswahl (Spec 0104,
REQ-003). Offline: offline lesend.

- AC-006: Angenommen im Kalender ist das Fenster „Kürbis-Risotto“ offen · Wenn ich „Rezept öffnen“
  tippe und zurückgehe · Dann steht das Fenster sofort an seinem Platz, ohne hereinzugleiten
- AC-007: Angenommen auf der Übersicht ist das Fenster „Kürbis-Risotto“ offen · Wenn ich „Rezept
  öffnen“ tippe · Dann ist die Rezeptseite ohne das Fenster zu sehen Und zurück steht es sofort da
- AC-008: Angenommen das Fenster ist nach dem Zurück wieder da · Wenn ich „Fertig“ tippe · Dann ist
  es zu und bleibt zu

**REQ-003 — „Auf die Liste“ im Eintrag eines Rezepts.** Das Fenster eines Eintrags mit einem Rezept
(nicht Sammlung) hat neben „Rezept öffnen“ einen Symbol-Knopf (Korb) mit dem Namen „Auf die Liste“.
Er öffnet „Was brauchst du wirklich?“ wie „Auf die Liste“ auf der Rezeptseite, mit den Portionen
und Varianten des Eintrags; „Übernehmen“ oder Schließen führt zurück ins Fenster des Eintrags. Hat
das Rezept nichts zu kaufen, fehlt der Knopf (wie auf der Rezeptseite, Spec 0008, AC-060). Offline:
offline lesend (grau mit dem Offline-Hinweis wie die anderen Schreib-Aktionen).

- AC-009: Angenommen das Fenster „Kürbis-Risotto“ (Zutat „Kürbis“, 2 Portionen) ist offen · Wenn ich
  „Auf die Liste“ tippe · Dann steht „Was brauchst du wirklich?“ mit „Kürbis“ da Und nach
  „1 übernehmen“ steht „Kürbis“ auf der Einkaufsliste Und das Fenster „Kürbis-Risotto“ ist wieder da
- AC-010: Angenommen ich bin offline · Wenn ich das Fenster „Kürbis-Risotto“ öffne · Dann ist „Auf
  die Liste“ grau mit „Offline – zum Bearbeiten brauchst du Netz“
- AC-011: Angenommen ein Eintrag mit einem Rezept ohne Zutaten oder ein Restaurant · Wenn ich sein
  Fenster öffne · Dann gibt es „Auf die Liste“ nicht

**REQ-004 — Handy-Kalender: Wischen blättert, die Ansicht wechselt nur mit den Tabs.** Auf dem
Handy blättert ein Wischen zur Seite überall im Kalender den Zeitraum wie ‹ ›: in der Woche zur
nächsten oder vorigen Woche, im Monat zum Monat, im Jahr zum Jahr – auch unter dem Raster
(„Vorgemerkt“, „Reisen“). Woche, Monat und Jahr wechseln nur über die Tabs. Daneben steht beim
Wischen schon der nächste Zeitraum. Ersetzt Spec 0034, REQ-006 (AC-013, AC-025). Offline: offline
vollständig.

- AC-012: Angenommen Handy, Kalender „Monat Dezember 2026“ · Wenn ich unter dem Raster („Vorgemerkt“)
  nach links wische · Dann steht „Januar 2027“ da Und „Monat“ bleibt gewählt
- AC-013: Angenommen Handy, Kalender „Woche“ · Wenn ich auf „Vorgemerkt“ nach links wische · Dann
  steht die nächste Woche da Und „Woche“ bleibt gewählt
- AC-014: Angenommen Handy, Kalender „Jahr 2026“ · Wenn ich auf „Reisen 2026“ nach rechts wische ·
  Dann steht „2025“ da Und „Jahr“ bleibt gewählt
- AC-015: Angenommen Handy, Kalender „Woche“ · Wenn ich auf „Monat“ tippe · Dann ist „Monat“ gewählt
  (der einzige Weg zur anderen Ansicht)

## Entscheidungen

1. REQ-001: Das Symbol öffnet das Fenster des Eintrags über der Übersicht, statt in den Kalender zu
   springen – wie das Kalender-Symbol der Karten von „Heute geplant“, gleicher Name „Eintrag
   öffnen“, gleiches Symbol. Grund: kein Tab-Wechsel, zurück steht man wieder in „Wie war's?“. Von
   mir entschieden.
2. REQ-001: Auf der Karte steht das Symbol außerhalb der Tippfläche der Karte (kein Knopf im
   Knopf, wie bei „Heute geplant“); im Fenster „Wie war's?“ oben rechts neben dem Namen, denn der
   Kopf hat auf dem Handy schon „Abbrechen“ und „Speichern“. Von mir entschieden.
3. REQ-002: Ursache im Kalender: Das Fenster wurde beim Verlassen der Seite entfernt
   (`openEntry && focused`) und beim Zurück neu eingeblendet – es glitt von unten herein
   (iPhone-Simulator, Video vorher). Auf der Übersicht blieb es sogar über der Rezeptseite stehen.
   Jetzt bleibt es offen und ist nur verborgen (`Sheet suspended`, Spec 0104 Nachtrag 08.12.).
4. REQ-003: Symbol „shopping-basket“ wie „Auf die Liste“ auf der Rezeptseite und „Auf die
   Einkaufsliste“ im Kalender. Das Fenster „Was brauchst du wirklich?“ tritt an die Stelle des
   Eintrags-Fensters und gibt es danach zurück (wie „Route“). Sammlungen haben andere Portionsregeln
   (Spec 0009) und bleiben ohne den Knopf. Von mir entschieden.
5. REQ-004 ersetzt Spec 0034, REQ-006 (AC-013 und AC-025): Unter dem Raster blätterte Wischen bisher
   die Ansicht. Dort wird jetzt der Zeitraum geblättert; der Nachbar daneben ist der ganze Kalender
   im nächsten Zeitraum (wie bisher die Nachbar-Ansicht, Spec 0034 REQ-007). Im Raster bleibt das
   bisherige Blättern mit dem Raster als Nachbar; im Jahr blättert es weiter das Jahr.
6. REQ-004 (Umsetzung): Der Strich unter den Tabs folgte dem Wischen des Bildschirms und stand mit
   dem Zeitraum-Wischen (drei Zeiträume, der mittlere gezeigt) unter „Monat“, obwohl „Woche“ gewählt
   war (iPhone-Simulator). Ein Wischen mit `pages` blättert Zeiträume; Strich und Markierung der
   Tabs bleiben davon unberührt.
7. REQ-002 (Umsetzung): In Chromium stand das Fenster beim Zurück schon fest, weil die App dort die
   verlassene Seite selbst hinausschiebt (Spec 0088). Auf dem iPhone animiert das System das
   Zurückwischen, die App schiebt nichts, und das neu eingeblendete Fenster glitt herein. Der
   e2e-Test spielt dieses Zurückwischen nach (Berührung vom Rand, `touchcancel`, `history.back`).

## Daten

Keine Schema-Änderung. REQ-003 schreibt Posten auf die Einkaufsliste über den bestehenden Weg des
Rezepts. Sonst wird nur gelesen.

## Umsetzung

- [x] 1. core: `recapEntryWindow` (welches Fenster ein Eintrag aus „Wie war's?“ öffnet); Test rot
      zuerst (AC-001, AC-003, AC-004)
- [x] 2. App: Symbol „Eintrag öffnen“ in Karte und Fenster „Wie war's?“ (AC-001 bis AC-005)
- [x] 3. App: Fenster des Eintrags und des Termins bleiben offen, verborgen ohne Fokus – Kalender
      und Übersicht (AC-006 bis AC-008)
- [x] 4. App: „Auf die Liste“ im Fenster des Eintrags (AC-009 bis AC-011)
- [x] 5. App: Handy-Kalender blättert beim Wischen außerhalb des Rasters (AC-012 bis AC-015);
      Spec 0034 REQ-006 als ersetzt markieren, e2e AC-025 aus `rundgang-wischen-0034` umstellen
- [x] 6. e2e `rundgang-runde-1012-0106.spec.ts`, rot zuerst
- [x] 7. iPhone-Simulator: Zurück aus dem Rezept vorher/nachher als Video; Desktop (Playwright) und
      iPhone hell und dunkel
- [x] Nachweis: `pnpm format && pnpm check` grün

## Nachweis

- Unit rot zuerst: `recap.test.ts` „spec 0106, REQ-001“ (AC-001, AC-003, AC-004) rot
  („recapEntryWindow is not a function“), danach 28/28 grün; `shell.test.tsx` „spec 0106, REQ-004“
  rot (die Tabs bekamen Bewegung und Ziel des Zeitraum-Wischens), danach 73/73 grün.
- e2e rot zuerst (`rundgang-runde-1012-0106`, Handy 390 × 844, `E2E_SKIP_RESET=1`): AC-001 und
  AC-007 rot (kein „Eintrag öffnen“), AC-006 rot (Fenster glitt in 14 Lagen von 844 auf 84 px
  herein), AC-009 rot (kein „Auf die Liste“), AC-012/AC-013/AC-014 rot (Wischen wechselte zu
  „Jahr“ bzw. „Monat“); `rundgang-wischen-0034` „spec 0106, AC-014“ rot („Dezember 2026“ statt
  „2025“). Danach grün: `rundgang-runde-1012-0106`, `rundgang-wischen-0034`,
  `rundgang-kalender-wischen-0034`, `rundgang-runde-0812-0104`, `rundgang-kommentare-0098`
  (Klick auf die freie Fläche der Karte jetzt unten links, oben rechts steht „Eintrag öffnen“),
  `rundgang-uebergaenge-wischen-0089`, `rundgang-reisen-bewerten-0099`.
- iPhone-Simulator (iPhone 18 Pro, Safari, Zurück über Safari): vorher glitt das Fenster
  „Mango-Curry“ nach dem Zurück aus dem Rezept von unten herein; nachher steht es vom ersten Bild
  an still, nur die Rezeptseite gleitet nach rechts hinaus (Videos `tmp/0106/sim/before.mp4`,
  `after.mp4`, Bildfolge `compare-back.png`). „Eintrag öffnen“ in Karte und Fenster, „Auf die
  Liste“ mit „Für 2 Personen“, Wischen unter dem Monatsraster → „Januar 2027“, Strich unter „Woche“;
  hell und dunkel. Desktop (Playwright 1440 × 900) hell und dunkel: Karte, Fenster „Wie war's?“,
  Fenster des Eintrags.
- `pnpm format && pnpm check` grün.
