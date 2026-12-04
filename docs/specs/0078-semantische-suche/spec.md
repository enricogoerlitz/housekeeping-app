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
  `recipes.updated_at` noch Sync noch Realtime. Dazu: Reservierung je Eintrag, 200 je Durchgang, drei Versuche je Text.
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

| Risiko                           | Gegenmaßnahme                                                 | Test               |
| -------------------------------- | ------------------------------------------------------------- | ------------------ |
| Treffer aus fremdem Haushalt     | Funktionen filtern nach `auth.uid()`-Mitgliedschaft           | pgTAP fremd, anon  |
| Fremde Einbettung untergeschoben | Schreibfunktion prüft Haushalt und ID des Eintrags            | pgTAP ungültige ID |
| Schleife, unbemerkte Kosten      | kein Trigger, kein Job; Deckel je Durchgang und Text; Anzeige | AC-006, AC-009     |
| Modellwechsel mischt Vektoren    | `model` je Zeile; anderes Modell gilt als veraltet            | pgTAP              |

**`/security-check` über den Diff (03.12.2026, vom bauenden Agent selbst):** keine Befunde ab „mittel“. Geprüft: jede der vier
Funktionen prüft zuerst die Mitgliedschaft (`private.check_search_caller`), `search_path = ''`, keine Rechte für `anon`, kein
Zugriff auf die Tabelle; Function und Werkzeuge nehmen den Haushalt nie vom Modell; Argumente nur über Listen erlaubter Werte,
IDs als UUID; Logs nur Codes; kein neues Geheimnis, keine neue Abhängigkeit.

- [hinweis] Ein Mitglied kann über die Datenbankfunktionen Einträge des **eigenen** Haushalts reservieren, ohne sie
  einzubetten, oder falsche Vektoren speichern. Schlimmstenfalls findet der Agent schlechter; nach 2 Minuten bzw. mit geleerter
  Tabelle ist es behoben. Hingenommen, weil die Functions als die Person arbeiten und keinen Server-Schlüssel haben.
- [hinweis] `retry` hat bewusst keine Tagesgrenze. Jeder Aufruf bettet höchstens 200 veraltete Einträge ein.

## Umsetzung

- [x] 1. Modell bereitstellen, betrieb.md; 20 deutsche Testfragen in den Testkatalog
- [x] 2. Migration, Funktionen, pgTAP
- [x] 3. Edge: Nachziehen, Suche, `get_details` (AC-001–AC-009, AC-013, AC-014), Testkatalog
- [x] 4. Anzeige, Öffnen und Skript (AC-010–AC-012, AC-015), einmaliges Füllen lokal
- [ ] 4b. Füllen in Vorschau und Produktion (geschieht beim ersten Öffnen von selbst, danach Stand prüfen)
- [x] 5. ADR „Einbettungen nachziehen statt beim Speichern“, `docs/architecture/betrieb.md`
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`, `/security-check`

## Testkatalog (03.12.2026, „Großhaushalt“: 233 Rezepte, 40 Restaurants, 40 Aktivitäten)

Echte Einbettungen, das echte Werkzeug `search_household` mit der Frage im Wortlaut und der passenden Art, ohne Filter und
ohne Modell davor. „Passend“ hat der Agent von Hand beurteilt, unter den ersten zehn (oder allen, wenn es weniger sind).
Rechts die alte Wortsuche mit dem naheliegendsten **einzelnen** Wort; mit der ganzen Frage fand sie bei keiner der 20 etwas.

| #   | Frage                                  | Art        | Treffer oben                                  | Passend      | Alte Wortsuche              |
| --- | -------------------------------------- | ---------- | --------------------------------------------- | ------------ | --------------------------- |
| 1   | Gemüselasagne                          | Rezept     | Zucchini-, Spinat-, Linsen-Lasagne            | 4 von 5      | 0                           |
| 2   | heute was Frisches                     | Rezept     | Feldsalat, Tomatensalat, Spinatsalat          | 8 von 10     | „frisch“: 0                 |
| 3   | etwas Deftiges                         | Rezept     | Wraps mit Hackfleisch, Speck-Quiche           | 8 von 10     | „deftig“: 0                 |
| 4   | was Schnelles nach der Arbeit          | Rezept     | Salate und Wraps, alle bis 30 Min.            | 10 von 10    | „schnell“: 115, unsortiert  |
| 5   | Lasanje                                | Rezept     | alle fünf Lasagnen                            | 5 von 5      | 0                           |
| 6   | Rissoto mit Spargl                     | Rezept     | Spargel-Risotto, vier weitere Risottos        | 5 von 5      | 0                           |
| 7   | was Süßes zum Kaffee                   | Rezept     | alle sieben Kuchen                            | 7 von 7      | „süß“: 10, nur Süßkartoffel |
| 8   | etwas Wärmendes bei Erkältung          | Rezept     | Suppen, dazwischen Wraps und ein Salat        | 6 von 10     | 0                           |
| 9   | Frühstück zum Vorbereiten              | Rezept     | alle fünf Overnight Oats                      | 5 von 5      | „Frühstück“: 5              |
| 10  | scharf und indisch                     | Rezept     | zehn Currys                                   | 10 von 10    | „indisch“: 34, nach Titel   |
| 11  | Meeresfrüchte                          | Rezept     | zehn Gerichte mit Garnelen                    | 10 von 10    | 0                           |
| 12  | Fast Food selber machen                | Rezept     | Wraps und alle vier Burger, keine Pizza       | 7 von 10     | 0                           |
| 13  | leichtes Abendessen ohne Kohlenhydrate | Rezept     | Overnight Oats, Pasta                         | **1 von 10** | 0                           |
| 14  | asiatische Nudelsuppe                  | Restaurant | Pho Hanoi, Saigon Kitchen, Ramen Ichiban      | 5 von 5      | 0                           |
| 15  | romantisch essen zu zweit              | Restaurant | Bistro Paris, Il Gusto, Le Petit Coin         | 4 von 5      | „romantisch“: 2             |
| 16  | vegetarisch oder vegan essen gehen     | Restaurant | Green Bowl, Kale & Co, Burger Bros, Taj Mahal | 4 von 5      | „vegan“: 3                  |
| 17  | ein gutes Stück Fleisch                | Restaurant | Steakhaus Gaucho, Gasthaus Krone              | 4 von 5      | „Fleisch“: 1                |
| 18  | aktiv und draußen                      | Aktivität  | Joggen, Fotowalk, dazwischen Wellness         | 6 von 10     | 0                           |
| 19  | etwas bei Regen mit Kindern            | Aktivität  | Brunch bei Oma, Flohmarkt                     | **1 von 10** | 0                           |
| 20  | entspannen                             | Aktivität  | Wellness-Tag, Yoga, Sauna                     | 3 von 4      | 0                           |

**Einschränkung:** Die Grenze, ab der ein Eintrag als Treffer zählt (85 %, mindestens fünf ab 75 %, sortiert 90 %), wurde nach
einem ersten Lauf an genau diesen 20 Fragen eingestellt. Sie ändert die Zahl der Treffer, nicht ihre Reihenfolge nach Bedeutung.
Die Werte sind also keine unabhängige Messung, und die Seed-Texte sind gleichförmiger als echte Rezepte. Mit echten Daten
in Vorschau oder Produktion einmal nachprüfen.

Im Mittel 145 ms je Suche samt Einbetten der Frage. Genaue Namen bleiben oben: „Pizza mit Rucola“ steht auf Platz 1, die
Pizzen mit Rucola und etwas dazu folgen.

**Was nicht geht und was hilft:**

- **Verneinungen und Bedingungen** (Nr. 13, 19): Ein Vektor kennt kein „ohne“; „ohne Kohlenhydrate“ liegt nah an
  Kohlenhydraten. Was bei Regen geht, steht in keinem Text. Es hilft, wenn der Agent die Frage in Beispiele übersetzt. So
  steht es in seiner Anweisung und in der Beschreibung von `query`. Gemessen: „Museum, Kino, Planetarium, Schwimmbad,
  Bowling, drinnen mit Kindern“ findet Planetarium, Bowling, Kino, Minigolf (4 von 5), „Suppe, Eintopf, Chili, wärmend“ zehn
  von zehn. „Salat, Gemüsesuppe, Ofengemüse, ohne Nudeln …“ bleibt mit 5 von 10 mäßig, weil „ohne Nudeln“ Couscous anzieht.
- **Sehr kurze Einträge** (Nr. 18): Die Aktivitäten im Seed haben kaum Text (im Schnitt 71 Zeichen). Mit „Wandern, Radtour,
  Klettern, Joggen, Paddeln, draußen in der Natur“ sind es 6 von 7. Eine Beschreibung am Eintrag hilft auch.
- **Zahlen** (Dauer, Preis): immer als Filter (`max_minutes`, `max_price_level`), nie als Text.
- Die Suche liefert immer die nächsten Einträge, auch wenn nichts passt. Der Agent muss das beurteilen (Anweisung).

## Offene Fragen

- **Entschieden (Koordinator, 03.12.2026) — Knopf und aufgegebene Einträge:** AC-009 sagt „nicht noch einmal versucht, bis sich sein Text ändert“. Bei einem
  längeren Azure-Ausfall wären nach drei Auslösern alle Einträge für immer aufgegeben. Gebaut: Die stillen Auslöser halten
  sich an AC-009, der Knopf (und das Skript) nimmt auch aufgegebene Einträge und gibt ihnen drei neue Versuche.
- **OFFEN 2 — Versuche zählen beim Reservieren**, nicht beim Fehler. So ist auch ein abstürzender Aufruf begrenzt. Ein
  Erfolg setzt den Zähler zurück.
- **OFFEN 3 — Sammlungen** sind Zeilen in `recipes` und deshalb dabei, als eigene Art `collection`, ohne die Titel ihrer Gerichte.
- **OFFEN 4 — Abschnitt „KI“ in den Einstellungen** war mit `features.ai = false` verborgen. Er ist jetzt da und zeigt nur
  die Suche des AI Agent; die beiden alten Schalter bleiben verborgen.
- **OFFEN 5 — Vor der Suche wartet der Agent höchstens 5 s** auf das Nachziehen; es läuft dann im Hintergrund zu Ende.
- **OFFEN 6 — Regeltexte:** Der Stand der Suche ist ein dritter Abruf, den es nur online gibt (neben Versionsprüfung und
  Chat-Nachrichten), und `search_embeddings` ist eine weitere Ausnahme im Schema `private`. AGENTS.md (Regeln 4 und 5) und
  `.claude/rules/31-sync.md` nennen beides noch nicht. Der Koordinator klärt die Ergänzung mit Enrico; hier wurden sie nicht geändert.

## Nachweis (03.12.2026)

| AC                            | Ergebnis            | Beleg                                                                                    |
| ----------------------------- | ------------------- | ---------------------------------------------------------------------------------------- |
| AC-001                        | erfüllt             | Testkatalog 1, `agent-household-search.test.ts`, `ai-agent/search.test.ts`               |
| AC-002                        | erfüllt (8 von 10)  | Testkatalog 2                                                                            |
| AC-003                        | erfüllt im Werkzeug | `agent-household-search.test.ts`; mit dem echten Modell prüft Paket G3-B                 |
| AC-004                        | erfüllt im Werkzeug | `agent-household-search.test.ts`, `ai-agent/search.test.ts`; wie AC-003                  |
| AC-005–AC-007, AC-009, AC-014 | erfüllt             | `supabase/tests/search_embeddings.test.sql`                                              |
| AC-008                        | erfüllt             | pgTAP, `embeddings.test.ts`, `ai-agent/search.test.ts`, `ai-agent/handler.test.ts`       |
| AC-010–AC-012, AC-015         | erfüllt             | `e2e/rundgang-ki-suche-0078.spec.ts`, `search-index.backend.test.ts`                     |
| AC-013                        | erfüllt             | `search-embeddings.integration.test.ts` (zwei Personen, sechs Verbindungen, 60 Einträge) |

- Echter Lauf lokal: 313 Einträge in zwei Durchgängen (1,9 s und 0,7 s), 25.408 Token; „Enrico & Nadja“ 33 von 33.
  Gesamtkosten der Entwicklung rund 30.000 Token, **0,4 Cent**.
- Textbau und Hash für 313 Einträge: 4 ms.

## Nachtrag (04.12.2026): Weiterblättern in der Suche

**Quelle:** Enricos Frage vom 04.12.: Der Agent soll sich zu derselben Frage die nächsten zehn Treffer holen können, damit er
bei Kombinationen mehr Auswahl hat.

**REQ-006 — Weiterblättern.** `search_household` nimmt `offset` (0 bis 60, Standard 0). Dieselbe `query` mit denselben
Filtern und `offset = next_offset` bringt die nächsten Treffer derselben Rangfolge; die Antwort nennt `total`, `offset` und
`next_offset` (`null`, wenn nichts mehr kommt), wie die `list_`-Werkzeuge. `limit` bleibt höchstens 30 je Aufruf; die
Rangfolge hat wie bisher höchstens 60 Treffer. Die Datenbank ändert sich nicht: `search_by_meaning` liefert schon alle
Ähnlichkeiten des Haushalts (höchstens 5.000), Rangfolge und Seite entstehen in `agent-household-search.ts`. Die Anweisung
sagt: Reichen die Treffer nicht, die nächste Seite derselben Suche holen statt vager neu zu suchen. Offline: wie REQ-001
(der Agent ist nur online).

- AC-016: Angenommen 25 passende Aktivitäten · Wenn der Agent „Ausflug“ sucht und dann mit `offset: 10` und `offset: 20`
  weiterblättert · Dann kommen 10, 10 und 5 Treffer, keiner doppelt, `next_offset` 10, 20 und `null`
- AC-017: Angenommen dieselbe Suche · Wenn die zweite Seite kommt · Dann steht im Verlauf „Sucht in euren Daten · „Ausflug“ ·
  Aktivitäten · 10 weitere von 25“ und im geöffneten Schritt „Treffer 11–20 von 25“; die erste Seite zeigt wie bisher
  „25 Treffer“ (mit „Treffer 1–10 von 25“), ein gespeicherter Chat zeigt dasselbe
- AC-018: Angenommen `offset: 40` bei 25 Treffern, `offset` als Text, Bruch, negativ oder über 60 · Wenn der Agent sucht ·
  Dann kommt eine leere Seite mit `next_offset: null`, Text und Bruch werden abgelehnt, negativ gilt als 0, über 60 als 60

**Risiken**

| Risiko                                    | Gegenmaßnahme                                                                                                                                                                                | Test                    |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Seite zeigt fremden Haushalt              | unverändert: Haushalt aus dem Chat, nie vom Modell; Zeilen und RPC als Person                                                                                                                | `search.test.ts` AC-016 |
| Schleife durch Weiterblättern             | höchstens 5 Werkzeugrunden je Antwort (`MAX_TOOL_ROUNDS`), `offset` höchstens 60                                                                                                             | AC-018                  |
| Rangfolge verschiebt sich zwischen Seiten | Ähnlichkeit auf 4 Stellen gerundet, Gleichstand nach Name; bettet das Nachziehen zwischen zwei Seiten neu ein, kann ein Treffer doppelt kommen oder fehlen. Hingenommen: der Agent sieht IDs | —                       |

Keine Tagesgrenze, keine neue Migration, keine neue Funktion.

- [x] 6. `offset` in Werkzeug, YAML und Anweisung; Schritt zählt Seiten (AC-016–AC-018)

**Nachweis (04.12.2026):** AC-016–AC-018 in `agent-household-search.test.ts` (4 Tests, zuerst rot: 4 von 18 fehlgeschlagen),
AC-016 durch die Edge Function in `ai-agent/search.test.ts` (zuerst rot gegen den alten Kern); YAML-Abgleich
`foundry/src/run.test.ts` grün; `pnpm format && pnpm check` und `pnpm build:web` grün. Mit dem echten Modell erst nach dem
Ausrollen des Agents (Pipeline) prüfbar.
