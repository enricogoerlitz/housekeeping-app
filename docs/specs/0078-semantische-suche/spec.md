---
status: entwurf
datum: 2026-12-03
---

# 0078 — Semantische Suche im AI Agent

**Quelle:** Enricos Anmerkung vom 03.12. (`tmp/TMP.md`), Konzept wartet auf Freigabe. **Kritischer Pfad:** ja:
Migration (Erweiterung `vector`, Tabelle in `private`), RLS.

## Ziel

Der Agent findet „Lasagne“, wenn man „Gemüselasagne“ sagt, und versteht „Lust auf was Frisches“ oder „etwas Deftiges“.
Das gilt für Rezepte, Restaurants und Aktivitäten, zuerst in den eigenen Daten, dann im Web.

## Nicht-Ziele

- Die Suchfelder der App bleiben Wortsuche auf dem Gerät (offline).
- Bewertungen, Favoriten und „zuletzt“ werden nicht eingebettet; sie ändern sich ständig und kommen live dazu.
- Kein Zeitplan-Job, kein Datenbank-Trigger, der einen fremden Dienst ruft.

## Anforderungen

**REQ-001 — Suchen nach Bedeutung.** Das Werkzeug `search_household` sucht über Bedeutung und Wörter zugleich, in einer
oder mehreren Arten, mit den bekannten Filtern (Ernährung, Gang, Dauer …). Ergebnis je Treffer: ID, Titel, Kerndaten,
Sterne je Person, Favorit von, zuletzt am, wie oft. Nur online.

- AC-001: Angenommen „Lasagne“, keine „Gemüselasagne“ · Wenn Enrico nach „Gemüselasagne“ fragt · Dann ist Lasagne unter
  den ersten drei Treffern
- AC-002: Angenommen der Testhaushalt · Wenn Enrico „heute was Frisches“ schreibt · Dann sind die Treffer überwiegend
  Salate, Bowls, kalte Gerichte (Testkatalog, 8 von 10)
- AC-003: Angenommen „lange nicht gemacht, aktiv und draußen“ · Wenn der Agent Aktivitäten sucht · Dann filtert er nach
  Bedeutung und sortiert nach dem letzten Termin

**REQ-002 — Einzelheiten nachladen.** `get_details` gibt zu bis zu zehn IDs alles her (Zutaten mit Gruppen, Schritte,
Varianten, Notizen). Nur online.

- AC-004: Angenommen ein Treffer · Wenn Enrico nach der Zubereitung fragt · Dann antwortet der Agent aus dem Rezept

**REQ-003 — Einbettungen sind beim Suchen aktuell.** Beim Suchen werden zuerst nur die Einträge eingebettet, deren Text
sich geändert hat oder die noch keine haben, höchstens 200 je Suche. Speichern ruft keinen fremden Dienst. Nur online.

- AC-005: Angenommen ein Rezept wurde eben umbenannt · Wenn der Agent sucht · Dann findet er es unter dem neuen Namen,
  und genau ein Eintrag wurde eingebettet
- AC-006: Angenommen nichts hat sich geändert, oder nur Foto, Bewertung oder Favorit · Wenn er sucht · Dann wurde nichts
  eingebettet
- AC-007: Angenommen der Artikel „Spinat“ wurde in „Blattspinat“ umbenannt · Wenn er sucht · Dann wurden genau die
  Rezepte damit neu eingebettet

**REQ-004 — Ausfälle stören nicht.** Antwortet der Einbettungs-Dienst nicht in 5 s, sucht der Agent mit Wörtern und den
vorhandenen Einbettungen. Nur online.

- AC-008: Angenommen Foundry antwortet mit 500 · Wenn der Agent sucht · Dann kommen Treffer der Wortsuche, und der
  Eintrag zählt einen Fehlversuch
- AC-009: Angenommen drei Fehlversuche mit demselben Text · Wenn er wieder sucht · Dann wird dieser Eintrag nicht noch
  einmal versucht, bis sich sein Text ändert

**REQ-005 — Stand sehen und anstoßen.** Einstellungen → KI zeigt „Suche: 808 von 808 aktuell“; fehlt etwas, stehen dort
Zahl, letzter Fehler und „Jetzt aktualisieren“. Dasselbe kann Claude per Skript. Nur online.

- AC-010: Angenommen 3 veraltete Einträge · Wenn Enrico „Jetzt aktualisieren“ tippt · Dann steht danach „808 von 808“

## Konzept

```mermaid
flowchart LR
  S[Speichern] --> DB[(recipes, restaurants, activities)]
  A[Agent sucht] --> F[Edge Function]
  F -- "Text-Hash ≠ gespeicherter Hash?" --> DB
  F -- "nur diese, in einem Aufruf" --> E[Foundry Embedding]
  E --> I[(private.search_embeddings)]
  F -- "Bedeutung + Wörter" --> I
```

- **Text je Eintrag** (ein Stück, keine Zerlegung), in SQL gebaut. Rezept: Titel, Beschreibung, Gang, Küche,
  Schlagworte, Dauer, Zutatennamen, Varianten, Notizen, ohne Schritte (sie verwässern die Bedeutung und verdreifachen
  den Text). Restaurant: Name, Küche, Schlagworte, Preisstufe, Notizen, Ort. Aktivität: Name, Art, Beschreibung, Ort.
- **Warum Hash statt Zeitstempel:** `updated_at` ändert sich auch bei Foto oder Bewertung (unnötig neu) und nicht, wenn
  ein Artikel umbenannt wird (fälschlich aktuell). Der Hash trifft beides.
- **Warum beim Suchen:** Es gibt nichts, das im Hintergrund laufen, hängen oder sich selbst auslösen könnte. Jede
  Einbettung hat einen Menschen, der gerade sucht. Der Bestand (heute 808 Einträge) zieht sich in fünf Suchen nach oder
  einmal per Skript.
- **Warum keine Schleife möglich ist:** Einbettungen stehen in einer eigenen Tabelle. Ihr Schreiben berührt weder
  `recipes.updated_at` noch Sync noch Realtime. Dazu: 200 je Suche, 2.000 je Haushalt und Tag, drei Versuche je Text.
- **Geprüfte Alternativen:** Supabase „Automatic Embeddings“ (Trigger → `pgmq` → `pg_net` → Function, `pg_cron` alle
  10 s) ist die native Lösung, aber genau der unsichtbare Dauerjob, den Enrico nicht will. Anstoß nach dem Speichern
  (202) verpasst Änderungen über Skripte, den Agent oder bei geschlossener App und braucht trotzdem ein Nachziehen.

## Kosten (gemessen in der Produktion am 03.12., nur Summen gelesen)

700 Rezepte, je im Schnitt 175 Zeichen Titel/Beschreibung/Schlagworte, 134 Zeichen Zutatennamen (12,9 Zutaten),
102 Zeichen Notizen; die Schritte hätten weitere rund 1.060 Zeichen (als JSON). Mit etwa 3 Zeichen je Token (Annahme für
deutschen Text) sind das **rund 150 Token je Rezept**, mit Schritten rund 500.

| Modell (Azure, USD je 1 Mio. Token, Listenpreis 03.12.)        | 1.000 Rezepte | 10.000 Rezepte |
| -------------------------------------------------------------- | ------------- | -------------- |
| `text-embedding-3-small`, EU-Datenzone, 0,022                  | 0,3 Cent      | 3 Cent         |
| `text-embedding-ada-002`, regional, 0,121 (ist schon da)       | 1,8 Cent      | 18 Cent        |
| **`text-embedding-3-large`, EU-Datenzone, 0,143** (Empfehlung) | 2,1 Cent      | 21 Cent        |

Enricos Schätzung (1.000 Token je Rezept, 10 Cent je 1.000 Rezepte) war also zu hoch, nicht zu niedrig. Eine Suchfrage
kostet unter 0,001 Cent. Auch mit fünf Änderungen je Rezept und Jahr bleibt es unter 1 € im Jahr. Platz: 1.536
Dimensionen als `halfvec` sind rund 3 KB je Eintrag, 1.000 Einträge rund 3 MB (Datenbank heute 27 MB).

## Entscheidungen

1. OFFEN (Freigabe): Konzept „beim Suchen nachziehen“ statt Job oder Anstoß beim Speichern.
2. OFFEN (Freigabe): `text-embedding-3-large`, auf 1.536 Dimensionen gekürzt, EU-Datenzone: deutlich besser auf Deutsch
   als `ada-002` (Vorgänger-Generation), für 0,3 Cent mehr je 1.000 Rezepte. Vor dem Bau mit 20 Fragen gegen `ada-002`
   gemessen; gewinnt `3-large` nicht klar, bleibt es beim vorhandenen Modell. Ob es in der Region der Ressource
   bereitsteht, zeigt derselbe Versuch.
3. OFFEN (Freigabe): Restaurants und Aktivitäten von Anfang an dabei.
4. Genaue Suche ohne Vektorindex: bei einigen Tausend Zeilen je Haushalt ist sie schnell genug.
5. Treffer aus Bedeutung und Wörtern werden über ihre Ränge zusammengeführt, damit genaue Namen oben bleiben.

## Daten

Neu: `private.search_embeddings` (`household_id`, genau eine von `recipe_id`/`restaurant_id`/`activity_id` mit
`on delete cascade`, `text_hash`, `embedding halfvec(1536)`, `model`, `embedded_at`, `attempts`, `last_error`), RLS an,
keine Rechte, kein Sync (AGENTS.md Regel 5). Zugriff nur über `security definer`-Funktionen, die die Mitgliedschaft
prüfen. Texte von Einträgen gehen an Foundry (EU), wie heute schon an den Agent.

## Risiken

| Risiko                           | Gegenmaßnahme                                                  | Test               |
| -------------------------------- | -------------------------------------------------------------- | ------------------ |
| Treffer aus fremdem Haushalt     | Funktionen filtern nach `auth.uid()`-Mitgliedschaft            | pgTAP fremd, anon  |
| Fremde Einbettung untergeschoben | Schreibfunktion prüft Haushalt und ID des Eintrags             | pgTAP ungültige ID |
| Schleife, unbemerkte Kosten      | kein Trigger, kein Job; Deckel je Suche, Tag und Text; Anzeige | AC-006, AC-009     |
| Modellwechsel mischt Vektoren    | `model` je Zeile; anderes Modell gilt als veraltet             | pgTAP              |

## Umsetzung

- [ ] 1. Versuch: 20 Fragen, `ada-002` gegen `3-large`, Ergebnis in diese Spec
- [ ] 2. Migration, Funktionen, pgTAP
- [ ] 3. Edge: Nachziehen, Suche, `get_details` (AC-001–AC-009), Testkatalog
- [ ] 4. Anzeige und Skript (AC-010), einmaliges Füllen lokal, Vorschau, Produktion
- [ ] 5. ADR „Einbettungen beim Suchen nachziehen“, `docs/architecture/betrieb.md`
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`, `/security-check`
