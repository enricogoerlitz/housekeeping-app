---
status: freigegeben
datum: 2026-12-03
---

# 0078 — Semantische Suche im AI Agent

**Quelle:** Enricos Anmerkung vom 03.12. (`tmp/TMP.md`), Konzept freigegeben am 03.12.. **Kritischer Pfad:** ja:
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

**REQ-003 — Geänderte Einträge nachziehen.** Die Einbettungen liegen dauerhaft in der Datenbank. Neu eingebettet werden
nur Einträge, deren Text sich geändert hat oder die noch keine haben: beim Start der App und beim Öffnen des AI Agent (beides im Hintergrund), vor
jeder Suche (falls seit dem Öffnen etwas dazukam, höchstens 200) und auf Knopfdruck (REQ-005). Speichern ruft keinen
fremden Dienst. Nur online.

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

**REQ-005 — Stand sehen und anstoßen.** Fehlt etwas, steht oben im Agent eine schmale Zeile: „12 Einträge werden
vorbereitet …“, nach einem Fehler „12 Einträge fehlen in der Suche · Jetzt starten“. Ist alles aktuell, steht dort
nichts. Einstellungen → KI zeigt immer den Stand („808 von 808 aktuell“), den letzten Fehler und denselben Knopf; er
arbeitet in Teilen, bis nichts mehr fehlt. Dasselbe kann Claude per Skript. Nur online.

- AC-010: Angenommen 3 veraltete Einträge · Wenn Enrico „Jetzt aktualisieren“ tippt · Dann steht danach „808 von 808“
- AC-011: Angenommen 12 veraltete Einträge · Wenn Enrico den Agent öffnet · Dann laufen sie im Hintergrund nach, das
  Eingabefeld ist sofort nutzbar, und die Zeile verschwindet, wenn alles aktuell ist
- AC-012: Angenommen alles ist aktuell · Wenn er den Agent öffnet · Dann geht keine Anfrage an Foundry
- AC-013: Angenommen Enrico und Nadja öffnen App oder Agent gleichzeitig oder wenige Sekunden versetzt mit 12 veralteten Einträgen · Wenn beide nachziehen · Dann
  wird jeder Eintrag einmal eingebettet
- AC-014: Angenommen ein Aufruf ist nach dem Reservieren abgebrochen · Wenn nach 2 Minuten der nächste Auslöser kommt ·
  Dann wird der Eintrag eingebettet
- AC-015: Angenommen 12 veraltete Einträge · Wenn Enrico die App startet, ohne den Agent zu öffnen · Dann laufen sie im
  Hintergrund nach, und der Start wird nicht langsamer

## Konzept

```mermaid
flowchart LR
  S[Speichern] --> DB[(recipes, restaurants, activities)]
  O[Agent öffnen, Suche, Knopf] --> N[Nachziehen: Text-Hash anders?]
  N --> DB
  N -- "nur die geänderten, gesammelt" --> E[Foundry text-embedding-3-large]
  E --> I[(private.search_embeddings)]
  A[Agent sucht] -- "Frage einbetten" --> E
  A -- "Vektor- und Wortsuche" --> I
  I -- "IDs + Titel, Sterne, Favorit, zuletzt" --> A
```

- **Text je Eintrag** (ein Stück, keine Zerlegung), in SQL gebaut. Rezept: Titel, Beschreibung, Gang, Küche,
  Schlagworte, Dauer, Zutatennamen, Varianten, Notizen, ohne Schritte (sie verwässern die Bedeutung und verdreifachen
  den Text). Restaurant: Name, Küche, Schlagworte, Preisstufe, Notizen, Ort. Aktivität: Name, Art, Beschreibung, Ort.
- **Warum Hash statt Zeitstempel:** `updated_at` ändert sich auch bei Foto oder Schritten (unnötig neu) und nicht, wenn
  ein Artikel umbenannt wird (fälschlich aktuell). Der Hash trifft beides.
- **Die Suche selbst ist die übliche:** gespeicherte Vektoren, die Frage wird eingebettet, `pgvector` liefert die
  nächsten Einträge, dazu kommen ID und Metadaten. Anders ist nur, **wann ein geänderter Vektor erneuert wird**.
- **Warum nicht beim Speichern:** Es gibt mehr Wege, auf denen sich der Text ändert, als das Speichern eines Rezepts:
  ein umbenannter Artikel ändert alle Rezepte mit ihm, dazu kommen Rückgängig, das Skript `recipe-crud`, alte
  App-Versionen und eine App, die gleich nach dem Speichern geschlossen wird. Ein Nachziehen braucht man also ohnehin.
  Dann reicht es als einziger Weg: ein Stück Code, eine Stelle für Fehler, und Speichern wartet nie auf Azure. Nachteil:
  direkt nach einem großen Import dauert es beim Öffnen des Agent ein paar Sekunden, bis alles gefunden wird.
- **Mehrere Personen oder Geräte zugleich:** Vor dem Einbetten **reserviert** ein Aufruf seine Einträge in der Datenbank
  (eine Anweisung, `for update skip locked`, Reservierung 2 Minuten gültig, gebunden an den Text-Hash). Wer Sekunden
  später kommt, bekommt nur noch, was niemand reserviert hat, meist nichts, und ruft Azure nicht auf. Stürzt ein Aufruf
  ab, läuft die Reservierung ab, und der nächste Auslöser übernimmt. Gespeichert wird nur, wenn der Hash noch der
  reservierte ist; hat sich der Text inzwischen geändert, gilt der Eintrag weiter als veraltet. Beim Start fragt ein Gerät
  höchstens alle 10 Minuten nach; die Frage selbst ist eine Datenbankabfrage ohne Azure.
- **Warum eine eigene Tabelle:** Eine Spalte in `recipes` würde bei jeder Einbettung `updated_at` ändern; dann lüden alle
  Geräte das ganze Rezept neu, samt Vektor, den die App nie braucht.
- **Warum keine Schleife möglich ist:** Einbettungen stehen in einer eigenen Tabelle. Ihr Schreiben berührt weder
  `recipes.updated_at` noch Sync noch Realtime. Dazu: Reservierung je Eintrag, 200 je Durchgang, 2.000 je Haushalt und Tag, drei Versuche je Text.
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

1. Nachziehen beim Start der App, beim Öffnen des AI Agent, vor der Suche und auf Knopfdruck (Enrico, 03.12.; der Start
   der App kam dazu, damit nach einem Import alles fertig ist, bevor man den Agent öffnet).
2. `text-embedding-3-large` (Enrico, 03.12.), auf 1.536 Dimensionen gekürzt. Bereitstellung `text-embedding-3-large-hk` in
   `msf-n8n-ai`, DataZoneStandard EU, volle Quota (am 03.12. frei: 2.000), von Hand per `az` angelegt und in
   `docs/architecture/betrieb.md` beschrieben. Das Modell läuft laut Azure bis 09.02.2028.
3. Restaurants und Aktivitäten sind von Anfang an dabei. Sterne werden nicht eingebettet (Enrico, 03.12.).
4. Genaue Suche ohne Vektorindex: bei einigen Tausend Zeilen je Haushalt ist sie schnell genug.
5. Treffer aus Bedeutung und Wörtern werden über ihre Ränge zusammengeführt, damit genaue Namen oben bleiben.

## Daten

Neu: `private.search_embeddings` (`household_id`, genau eine von `recipe_id`/`restaurant_id`/`activity_id` mit
`on delete cascade` und eindeutig (1:1 zum Eintrag), `text_hash`, `embedding halfvec(1536)`, `model`, `embedded_at`, `claimed_at`, `claimed_hash`, `attempts`, `last_error`), RLS an,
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

- [ ] 1. Modell bereitstellen, betrieb.md; 20 deutsche Testfragen in den Testkatalog
- [ ] 2. Migration, Funktionen, pgTAP
- [ ] 3. Edge: Nachziehen, Suche, `get_details` (AC-001–AC-009, AC-013, AC-014), Testkatalog
- [ ] 4. Anzeige, Öffnen und Skript (AC-010–AC-012, AC-015), einmaliges Füllen lokal, Vorschau, Produktion
- [ ] 5. ADR „Einbettungen nachziehen statt beim Speichern“, `docs/architecture/betrieb.md`
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`, `/security-check`
