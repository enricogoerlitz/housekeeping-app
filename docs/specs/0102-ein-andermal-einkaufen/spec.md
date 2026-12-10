---
status: freigegeben
datum: 2026-12-07
---

# 0102 — Ein andermal einkaufen

> **Teilweise ersetzt durch Spec 0108 (10.12.2026):** „Ein andermal“ gilt jetzt für den gemeinsamen
> Einkaufsgang des Haushalts, ist in der Datenbank gespeichert und bei allen Mitgliedern sichtbar; es
> endet nur mit „Fertig“. Damit gelten nicht mehr: das Nicht-Ziel „mit anderen teilen“, AC-003
> (zweiter Teil: Nadja sieht „Milch“ weiter), AC-008 (Verlassen beendet), Entscheidung 1 und 2 und
> der Abschnitt „Daten“.
>
> **Teilweise ersetzt durch Spec 0119 (10.12.2026):** „Fertig“ schließt nur, beendet wird mit
> „Einkauf beenden“ und ohne Hinweis mit „Rückgängig“. AC-006 gilt für die Rückfrage von „Einkauf
> beenden“ („… 4 Posten bleiben“) statt für einen Hinweis nach „Fertig“.

**Quelle:** Enrico, 07.12.2026 („In der Einkaufsansicht → bei den drei Punkten: ‚Ein andermal
einkaufen‘ – wird nur aus der aktuellen Einkaufssicht genommen, aber nicht von der Liste; also lokal
lösen, ohne DB würde ich sagen.“). **Kritischer Pfad:** nein (nur auf dem Gerät, keine Daten in der
Datenbank, kein Sync).

## Ziel

Im Laden merke ich: „Milch“ kaufe ich heute nicht. Ich nehme sie mit zwei Tipps aus „Einkaufen“, damit
die Liste im Laden nur zeigt, was heute noch fehlt. Auf der Einkaufsliste bleibt „Milch“ stehen, und
beim nächsten Einkaufsgang ist sie wieder dabei.

## Nicht-Ziele

- Den Posten von der Einkaufsliste löschen, abhaken oder auf der Liste kennzeichnen.
- Auf einen Tag oder Markt verschieben („ab Donnerstag“, „bei Lidl“) – dafür gibt es „nicht da“.
- Mit anderen Geräten oder Mitgliedern teilen: Nadja sieht „Milch“ in ihrem „Einkaufen“ weiter.

## Anforderungen

**REQ-001 — „Ein andermal einkaufen“ im ⋯.** Das ⋯ jeder offenen Zeile in „Einkaufen“ hat unter
„Liegt woanders …“ den Eintrag „Ein andermal einkaufen“. Er nimmt den Posten für diesen
Einkaufsgang aus den Bereichen und zeigt den Hinweis „„Milch“ ein andermal“ mit „Rückgängig“. Die
Einkaufsliste bleibt unverändert, nichts geht an den Server. Offline: offline vollständig (nur auf
dem Gerät).

- AC-001: Angenommen „Milch“ steht offen in „Einkaufen“ · Wenn ich in ihrem ⋯ „Ein andermal
  einkaufen“ wähle · Dann steht „Milch“ in keinem Bereich mehr Und der Hinweis „„Milch“ ein andermal“
  mit „Rückgängig“ erscheint
- AC-002: Angenommen „Milch“ ist ein andermal · Wenn ich im Hinweis „Rückgängig“ tippe · Dann steht
  „Milch“ wieder in ihrem Bereich
- AC-003: Angenommen „Milch“ ist ein andermal · Wenn ich die Einkaufsliste öffne · Dann steht „Milch“
  dort offen wie vorher Und auf Nadjas Gerät steht „Milch“ in „Einkaufen“
- AC-004: Angenommen ich bin offline · Wenn ich „Ein andermal einkaufen“ wähle · Dann verschwindet
  „Milch“ genauso, ohne Hinweis auf fehlendes Netz

**REQ-002 — Fortschritt.** Was ein andermal ist, zählt im Fortschritt dieses Einkaufsgangs nicht mit;
„Fertig“ zählt es unter „bleiben“, denn es bleibt auf der Liste. Offline: offline vollständig.

- AC-005: Angenommen 5 Posten dieses Einkaufsgangs, 1 davon abgehakt („1/5“) · Wenn „Milch“ ein
  andermal ist · Dann steht „1/4“
- AC-006: Angenommen dazu online · Wenn ich „Fertig“ tippe · Dann lautet der Hinweis „1 gekauft ·
  4 bleiben“ Und „Milch“ steht offen auf der Einkaufsliste

**REQ-003 — Dauer: bis der Einkaufsgang endet.** „Ein andermal“ gilt, bis der Einkaufsgang mit
„Fertig“ oder Verlassen von „Einkaufen“ endet, und übersteht ein Neuladen der Seite. Hakt jemand den
Posten doch ab, gilt er als gekauft. Offline: offline vollständig.

- AC-007: Angenommen „Milch“ ist ein andermal · Wenn ich die Seite neu lade · Dann steht „Milch“ in
  keinem Bereich
- AC-008: Angenommen „Milch“ ist ein andermal · Wenn ich „Einkaufen“ verlasse und wieder öffne · Dann
  steht „Milch“ wieder in ihrem Bereich
- AC-009 (Rand): Angenommen „Milch“ ist ein andermal · Wenn Nadja „Milch“ abhakt · Dann steht „Milch“
  unter „Im Wagen“ Und zählt als gekauft
- AC-010 (Rand): Angenommen „Milch“ ist ein andermal · Wenn „Milch“ von der Liste gelöscht wird · Dann
  zählt sie nirgends mehr

**REQ-004 — Leise zurückholen.** Am Ende von „Einkaufen“ steht eine leise Zeile „2 ein andermal ·
Zeigen“. „Zeigen“ klappt die Posten auf; jede Zeile lässt sich abhaken und hat „Doch heute
einkaufen“ (↶), das sie in ihren Bereich zurückholt. Ohne solche Posten gibt es die Zeile nicht; ist
alles Offene ein andermal, steht darüber „Für diesen Einkauf steht nichts mehr an.“ Offline: offline
vollständig.

- AC-011: Angenommen „Milch“ und „Butter“ sind ein andermal · Dann steht am Ende „2 ein andermal ·
  Zeigen“ · Wenn ich „Zeigen“ tippe · Dann stehen „Milch“ und „Butter“ darunter
- AC-012: Angenommen aufgeklappt · Wenn ich bei „Milch“ „Doch heute einkaufen“ tippe · Dann steht
  „Milch“ wieder in ihrem Bereich Und die Zeile lautet „1 ein andermal · Ausblenden“
- AC-013: Angenommen nichts ist ein andermal · Dann gibt es keine Zeile „… ein andermal“
- AC-014 (Rand): Angenommen alle offenen Posten sind ein andermal · Dann steht „Für diesen Einkauf
  steht nichts mehr an.“

## Entscheidungen

1. Die Sitzung ist der bestehende Einkaufsgang (Spec 0025, REQ-013, Entscheidung 19): „ein andermal“
   liegt als Liste von Posten-Kennungen in ihm (`ShoppingRun.laterIds`). Er beginnt mit dem Öffnen
   von „Einkaufen“, übersteht im Web ein Neuladen (Sitzungsspeicher des Tabs) und endet mit „Fertig“
   oder Verlassen – damit endet auch „ein andermal“. Auf iOS/Android lebt er wie bisher im Speicher,
   solange „Einkaufen“ offen ist. Von mir entschieden: ein Begriff, eine Lebensdauer.
2. Nur auf dem Gerät, keine Tabelle, kein Sync und keine Offline-Schreibaktion im Sinne von ADR-0008
   (kein Eintrag in der Store-Queue): Enrico wollte es „lokal, ohne DB“.
3. Ein ein-andermal-Posten, der abgehakt ist (von Nadja oder in der aufgeklappten Zeile), gilt als
   gekauft und steht unter „Im Wagen“ – „Abhaken gewinnt“ wie im Sync. Von mir entschieden.
4. Der Fortschritt zählt ein-andermal-Posten nicht, damit der Balken voll wird, wenn alles für heute
   erledigt ist; „Fertig“ zählt sie unter „bleiben“, weil sie auf der Liste bleiben. Von mir
   entschieden.
5. Zurückholen leise am Ende statt in einer Gruppe oben: der Blick im Laden bleibt bei dem, was heute
   fehlt. Der Eintrag steht in jedem ⋯ einer offenen Zeile, auch unter „Woanders kaufen“. Von mir
   entschieden.

## Daten

Gelesen: Posten der Einkaufsliste aus dem Cache. Geschrieben: nur `laterIds` im Einkaufsgang auf dem
Gerät (Web: `sessionStorage` des Tabs, Schlüssel `housekeeping.shopping-run`), nur Kennungen, keine
personenbezogenen Daten. Ein gespeicherter Einkaufsgang ohne `laterIds` wird weiter gelesen.
Entfällt: Schema-Änderung, Sync, Server.

## Umsetzung

- [x] 1. core: `postponeItem`, `bringBackItem`, `splitLater`, Fortschritt und „Fertig“ mit
      ein-andermal-Posten, `laterIds` im Schema; Tests rot zuerst (AC-001–AC-014 als reine Logik)
- [x] 2. App: ⋯-Eintrag, Hinweis mit „Rückgängig“, Zeile „N ein andermal · Zeigen/Ausblenden“, „Doch
      heute einkaufen“, leerer Zustand (AC-001–AC-014)
- [x] 3. e2e `e2e/rundgang-ein-andermal-0102.spec.ts` (AC-001–AC-004, AC-007, AC-008, AC-011–AC-013)
- [x] 4. Screenshots Handy 390×844 und Desktop 1440×900, hell und dunkel → `tmp/ui-verify/0102/`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- e2e einzeln (`E2E_SKIP_RESET=1`): `rundgang-ein-andermal-0102` – 3 bestanden.

- core rot zuerst: `pnpm --filter @housekeeping/core exec vitest run src/shopping-mode.test.ts` → 12 neue
  Tests „AC-001“–„AC-014“ rot (`postponeItem is not a function`), nach der Umsetzung 28/28 grün.
- `pnpm format:check && pnpm check` grün (20/20 Aufgaben, Abdeckung core 96 % Zeilen); `pnpm build:web` grün.
- e2e `e2e/rundgang-ein-andermal-0102.spec.ts` geschrieben, typgeprüft und gelintet, **noch nicht
  gelaufen** (läuft mit der vollen Suite vor dem Release).
- Screenshots Handy 390×844 und Desktop 1440×900, hell und dunkel: ⋯-Menü, Hinweis mit „Rückgängig“,
  Zeile „2 ein andermal · Zeigen“, aufgeklappt mit ↶ → `tmp/ui-verify/0102/` (lokal). Befund: keiner.
