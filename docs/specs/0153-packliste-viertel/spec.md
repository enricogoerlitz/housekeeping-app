---
status: umgesetzt
datum: 2026-12-11
---

# 0153 — „je Tag“ in Viertel-Schritten

**Quelle:** Wunsch von Enrico vom 11.12.2026: „Bei Packlisten kann man aktuell nur eine ganze Zahl
je Tag eingeben. Ich würde das gerne in 0,25er Schritten haben, sodass ich dann 0,25 pro Tag haben
kann. Und das wird dann immer aufgerundet, aber hart aufgerundet. Also bei 1,25 wären das dann 2.
… zum Beispiel nur alle 2 Tage einen neuen Pullover … 0,5 pro Tag.“ **Kritischer Pfad:** ja:
Migration (Spaltentypen von Tabellen mit Produktionsdaten, Trigger), alte App v2026.12.10.

## Ziel

Ein Packstück „je Tag“ kann auch einen Bruchteil je Tag haben: 0,25, 0,5, 0,75, 1,25 … So steht
„Pullover 0,5 je Tag“ in der Reisetasche, und eine Reise mit 5 Tagen packt 3 Pullover ein – immer
aufgerundet. Man erkennt es daran, dass „Anzahl“ bei „je Tag“ in Viertel-Schritten zählt und die
Packliste ganze Stück zeigt.

## Nicht-Ziele

- Feste Anzahlen („Badehose 2×“) bleiben ganze Zahlen 1–99; „0,5×“ gibt es nicht.
- Keine andere Rundung (kaufmännisch, abrunden) und keine Einstellung dafür: immer aufrunden.
- Keine freie Eingabe mit Tastatur im Fenster: „Anzahl“ bleibt das „− … +“; nur die getippte
  Zeile „+ Packstück“ versteht Kommazahlen.
- Keine Schritte feiner als 0,25 (kein 0,1, kein 1/3).

## Schon erledigt

- „je Tag“ rechnet der Server (Trigger `packing_items_before_insert`, `…_before_update`,
  `recalc_packing_quantities`, Spec 0012, 0022, 0031); `packages/core/src/packing.ts` spiegelt es.

## Anforderungen

**REQ-001 — Viertel-Schritte im Fenster.** Im Fenster eines Packstücks der Packliste und der
Reisetasche zählt „Anzahl“ bei eingeschaltetem „je Tag“ in Schritten von 0,25, von 0,25 bis 99;
ohne „je Tag“ weiter in ganzen Schritten von „ohne Anzahl“ bis 99. Schaltet man „je Tag“ aus,
wird ein Bruchteil auf die nächste ganze Zahl aufgerundet. Quelle: Wunsch 11.12. Offline: offline
lesend (Speichern braucht Netz, wie bisher).

- AC-001: Angenommen „Pack0153 Pullover“ steht mit „1 je Tag“ in der Packliste · Wenn ich im
  Fenster bei „Anzahl“ zweimal „−“ tippe · Dann steht dort „0,5 je Tag“
- AC-002: Angenommen „Anzahl“ steht auf „0,25 je Tag“ · Wenn ich das Fenster ansehe · Dann ist
  „−“ ausgeschaltet
- AC-003: Angenommen „Anzahl“ steht auf „0,5 je Tag“ · Wenn ich „je Tag“ ausschalte · Dann steht
  dort „1×“
- AC-004: Angenommen „Anzahl“ steht auf „2×“ ohne „je Tag“ · Wenn ich „+“ tippe · Dann steht dort
  „3×“
- AC-005: Angenommen ein Packstück der Reisetasche „Pack0153 Strand“ · Wenn ich „je Tag“
  einschalte und dreimal „−“ von „1 je Tag“ tippe · Dann steht dort „0,25 je Tag“ Und nach
  „Speichern“ zeigt die Reisetasche „… · 0,25 je Tag“

**REQ-002 — Hart aufrunden.** Die Anzahl eines „je Tag“-Packstücks ist „je Tag × Tage der Reise“,
auf die nächste ganze Zahl aufgerundet, höchstens 9999 – beim Anlegen der Packliste, beim Ändern
des Packstücks und wenn sich die Dauer der Reise ändert; gerechnet vom Server, das Gerät zeigt
dasselbe sofort. Quelle: Wunsch 11.12. Offline: offline lesend.

- AC-006: Angenommen eine Reise mit 5 Tagen und „Pullover 0,5 je Tag“ · Wenn die Anzahl gerechnet
  wird · Dann ist sie 3
- AC-007: Angenommen eine Reise mit 5 Tagen und „0,25 je Tag“ · Wenn die Anzahl gerechnet wird ·
  Dann ist sie 2 (1,25 aufgerundet)
- AC-008: Angenommen eine Reise mit 4 Tagen und „0,5 je Tag“ · Wenn die Anzahl gerechnet wird ·
  Dann ist sie genau 2
- AC-009: Angenommen „Pack0153 Pullover 0,5 je Tag“ auf einer Reise mit 5 Tagen · Wenn die Reise
  auf 7 Tage verlängert wird · Dann zeigt die Packliste „Pack0153 Pullover 4×“
- AC-010: Angenommen ein Gerät schickt für „0,5 je Tag“ auf 5 Tagen die Anzahl 2,5 (alte App) ·
  Wenn der Server das Packstück speichert · Dann steht dort 3
- AC-011: Angenommen das Fenster eines „je Tag“-Packstücks einer Reise mit 5 Tagen · Wenn
  „Anzahl“ „0,5 je Tag“ zeigt · Dann steht unter „je Tag“ „… der 5 Tage der Reise, zusammen 3.“

**REQ-003 — Getippte Zeile.** „+ Packstück“ versteht „Pullover 0,5 je Tag“, „0,5 Pullover pro
Tag“ und „Pullover 0.25/Tag“ (Komma oder Punkt); eine Zahl, die kein Vielfaches von 0,25 ist, oder
eine Kommazahl ohne „je Tag“ bleibt Teil des Namens. Quelle: Folge aus REQ-001. Offline: offline
lesend.

- AC-012: Angenommen das Feld „+ Packstück“ · Wenn ich „Pullover 0,5 je Tag“ tippe · Dann wird
  „Pullover“ mit „0,5 je Tag“ angelegt
- AC-013: Angenommen das Feld „+ Packstück“ · Wenn ich „Pullover 0,3 je Tag“ tippe · Dann heißt
  das Packstück „Pullover 0,3 je Tag“ ohne Anzahl
- AC-014: Angenommen das Feld „+ Packstück“ · Wenn ich „0,5 Badehose“ tippe · Dann heißt das
  Packstück „0,5 Badehose“ ohne Anzahl

**REQ-004 — Der Server prüft.** Die Datenbank nimmt „je Tag“ nur als Vielfaches von 0,25 zwischen
0,25 und 99 an, feste Anzahlen nur ganz; alte Zeilen bleiben unverändert gültig. Quelle: Regel 5,
kritischer Pfad. Offline: –.

- AC-015: Angenommen ein Packstück der Packliste · Wenn jemand „je Tag“ 0,3, 0 oder 99,25 setzt ·
  Dann lehnt die Datenbank ab (23514)
- AC-016: Angenommen ein Packstück der Reisetasche ohne „je Tag“ · Wenn jemand die Anzahl 1,5 setzt
  · Dann lehnt die Datenbank ab (23514)
- AC-017: Angenommen ein Packstück der Reisetasche mit „je Tag“ · Wenn jemand die Anzahl 0,75
  setzt · Dann wird sie gespeichert
- AC-018: Angenommen ein Packstück eines fremden Haushalts · Wenn ich „je Tag“ auf 0,5 setze ·
  Dann ändert sich keine Zeile
- AC-019: Angenommen die Produktion hat „T-Shirts 1 je Tag“ und „Badehose 2×“ · Wenn die Migration
  läuft · Dann sind beide unverändert

## Entscheidungen

1. Viertel gelten auch in der Reisetasche (nicht nur in der Packliste): Dort steht die Regel
   „jeden zweiten Tag einen Pullover“, und „Auch in der Reisetasche … ändern“ schreibt den Wert
   dorthin – ohne Viertel in der Reisetasche schlüge das fehl.
2. Schritt 0,25 über den ganzen Bereich 0,25–99 (auch 1,25, 2,5); keine größeren Sprünge ab 1.
3. Anzeige mit deutschem Komma ohne Nullen am Ende: „0,25“, „0,5“, „1,75“, „2“.
4. Unter „je Tag“ der Packliste steht die gerundete Summe („zusammen 3“), damit das Aufrunden vor
   dem Speichern sichtbar ist (AC-011); die Reisetasche kennt keine Tage und erklärt es im Text.
5. Schema: `packing_items.per_day_quantity` smallint → `numeric(5,2)`,
   `packing_bag_items.quantity` smallint → `numeric(5,2)` (ganz, wenn nicht „je Tag“),
   `packing_items.quantity` integer → `numeric(6,0)`. Ganze Werte bleiben gleich; der Typ in
   TypeScript bleibt `number`, der Cache ändert seine Form nicht (keine neue Cache-Version).
6. Alte App v2026.12.10: `public.min_app_version()` bleibt `2026.12.1`, kein `contract:`-Kopf. Die
   Migration ändert nur Typen (kein `drop`/`rename`), und die Pipeline lässt höchstens die zuletzt
   veröffentlichte Version 2026.12.10 zu – die alte App selbst kann also gar nicht gesperrt werden.
   Stattdessen verträgt der Server sie: Sie rechnet lokal 0,5 × 5 = 2,5 und schickt das als
   Anzahl; `numeric(6,0)` nimmt das an, der Trigger setzt 3 (AC-010). Die alte App zeigt bis zum
   Neuladen „0.5 je Tag“ mit Punkt und lehnt das Bearbeiten eines solchen Packstücks mit „Anzahl 1
   bis 99“ ab; Packen, Anzeigen und Sync laufen.
7. Kein Agent-Werkzeug setzt „je Tag“ (Agent-Fenster „Reise“ wählt nur Reisetaschen); nichts zu
   ändern.

## Daten

Geändert: Typen und Prüfungen von `packing_items.per_day_quantity`, `packing_items.quantity`,
`packing_bag_items.quantity`; Trigger `packing_items_before_insert`, `packing_items_before_update`
und `recalc_packing_quantities` runden mit `ceil`. Keine neue Tabelle, keine neue Spalte, keine
Grants, RLS unverändert. Keine personenbezogenen Daten. Entfällt: nichts.

## Risiken

| Risiko                                                         | Gegenmaßnahme                                                                              | Test                                       |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------ |
| Typwechsel verändert oder verliert Produktionsdaten            | Nur verlustfreie Erweiterung (smallint/integer → numeric), Prüfungen gelten für alte Werte | pgTAP AC-019                               |
| Alte App schickt Bruchteil als Anzahl → Speichern schlägt fehl | `quantity numeric(6,0)`, Trigger rechnet neu                                               | pgTAP AC-010                               |
| Ungültige Werte (0,3, 0, > 99, halbe feste Anzahl)             | Check-Constraints, Fehler 23514                                                            | pgTAP AC-015, AC-016                       |
| Fremder Haushalt ändert „je Tag“                               | RLS unverändert                                                                            | pgTAP AC-018                               |
| Abgemeldet ändert „je Tag“                                     | kein Grant für `anon`                                                                      | pgTAP „anon kann per_day_quantity nicht …“ |
| Rundung auf Gerät und Server weicht ab                         | Beide `ceil`, Fake-Transport rechnet mit `packQuantity`                                    | Vitest AC-006–AC-008, pgTAP AC-006, AC-009 |
| `'NaN'` als Text über `apply_changes` (numeric kennt NaN)      | Prüfungen `between` schlagen für NaN fehl → 23514                                          | pgTAP „Security check 0153 … NaN“          |
| Feste Anzahl 2,5 von einem fremden Client wird still zu 3      | Hinnehmen: nur ein eigener Haushalt, kein Rechtegewinn; die App schickt nur ganze Zahlen   | – (Security-Check: hinweis)                |

`/security-check` über den Diff (11.12.): keine Befunde kritisch/hoch/mittel. Geprüft: RLS und
Grants unverändert, `recalc_packing_quantities` bleibt `security definer` mit `search_path = ''`,
keine Überläufe (Rechnung in `numeric`, `least(…, 9999)`), NaN/Infinity abgewiesen. Hinweis: siehe
letzte Zeile der Tabelle.

## Umsetzung

- [x] 1. Migration mit Typen, Prüfungen und `ceil` in den drei Funktionen (AC-006–AC-010,
      AC-015–AC-019); `types.gen.ts` bleibt, `numeric` ist dort wie `smallint` ein `number`
- [x] 2. Core: `packQuantity` rundet auf, `formatPackingCount`, `isPerDayCount`,
      `packingCountProblem`, `perDaySwitchCount`, `perDayDescription`, getippte Zeile
      (AC-001–AC-003, AC-005–AC-008, AC-011–AC-015)
- [x] 3. API: `updatePackingBagItem` prüft Viertel; Fake-Transport wie die Datenbank
      (AC-010, AC-012, AC-015–AC-017)
- [x] 4. UI: `Stepper` mit `step`, beide Fenster, Summe unter „je Tag“ (AC-001–AC-005, AC-011)
- [x] 5. `docs/architecture/sync.md` („je Tag“ rechnet der Server) nachgezogen
- [x] 6. Selbsttest Desktop und Handy-Breite (Playwright, `tmp/0153/`, hell und dunkel) und
      iPhone 17 im Simulator (Safari, hell und dunkel)
- [x] 7. `/security-check` über den Diff (siehe Risiken)
- [x] Nachweis (11.12.2026)

**Nachweis.** Rot zuerst: pgTAP `packing_quarter_per_day` scheiterte vor der Migration an den
Spaltentypen (`smallint` statt `numeric(5,2)`) und am Einfügen von 0,5 je Tag
(`packing_items_per_day_quantity_valid`); Vitest `packing-quarter.test.ts` 17 von 20 rot,
`packing-quarter.backend.test.ts` 5 von 5 rot. Danach grün: pgTAP 30/30 und die übrigen
Packlisten-Tests (339 in 6 Dateien, Vergleiche mit `quantity::int`), Vitest 20/20 und 5/5,
`pnpm format && pnpm check` grün, `node scripts/with-env.mjs pnpm build:web` Exit 0,
`node scripts/ci/migrations.mjs --base origin/develop` ok. `pnpm exec supabase test db` gesamt: rot
nur in sechs Sport-Dateien (`workouts*`, `workout_templates`, `schema_lint`), weil die geteilte lokale
Datenbank die Migration `20261211144310_workouts_trainingsbuch` eines anderen Zweigs trägt –
unabhängig von dieser Spec. Selbsttest: Playwright 8/8 (Handy und Desktop, hell und dunkel:
1 → 0,75 → 0,5 je Tag „zusammen 3“, 0,25 mit ausgeschaltetem „−“, „je Tag“ aus → „1×“, Speichern →
„Pack0153 Pullover 3×“; Reisetasche „· 0,25 je Tag“); iPhone 17: 0,5 je Tag „zusammen 3“ gespeichert,
Liste „3×“, Datenbank `quantity 3, per_day_quantity 0.50`. Testdaten „Pack0153“ gelöscht, Migration
in der geteilten lokalen Datenbank wieder zurückgenommen.
