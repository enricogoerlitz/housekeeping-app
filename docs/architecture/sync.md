# Sync-Konzept: offline lesen, online schreiben

> Entscheidung: [ADR-0008](../adr/0008-offline-lesen-mit-eigenem-delta-sync.md) (löst ADR-0002
> ab). Dieses Dokument beschreibt, **wie** Cache, Abgleich und Abhaken funktionieren, und gilt für
> jede Spec. Details einzelner Tabellen legt die jeweilige Spec fest.

## Ziel

| Ohne Netz möglich                                                                                     | Braucht Netz                                  |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Alles **lesen**: Rezepte, Wochenplan, Einkaufslisten, Märkte und Bereiche                             | Anlegen, bearbeiten, löschen                  |
| Im Laden: **abhaken**, „nicht da“, Posten **hinzufügen**, Bereich **zuordnen** (Nachtrag zu ADR-0008) | Einkaufsliste aus dem Wochenplan erzeugen     |
| Einkaufsmodus mit Laufreihenfolge                                                                     | Anmelden, Haushalt anlegen, einladen          |
| **Packen**, „Alles einpacken“, „Für die Rückreise zurücksetzen“ (ADR-0013)                            | Packstücke und Taschen ergänzen, entfernen    |
| **Mitteilungen** ansehen (Glocke, aus dem lokalen Speicher berechnet, Spec 0051)                      | Mitteilungen bestätigen, Einstellungen ändern |

Ohne Netz sind Bearbeiten-Aktionen sichtbar deaktiviert, mit dem Hinweis „Offline – zum Bearbeiten
brauchst du Netz“. Das ist ein normaler Zustand, kein Fehler.

## Bausteine

```mermaid
flowchart LR
  subgraph Geraet[Gerät]
    UI[UI] -- liest reaktiv --> C[(Lokaler Cache)]
    UI -- hakt ab --> Q[Abhak-Warteschlange]
    Q -. sofort sichtbar .-> C
  end
  subgraph SB[Supabase]
    API[API + RLS]
    PG[(Postgres)]
    RT[Realtime]
  end
  UI -- "Schreiben (nur online)" --> API
  Q -- "nachreichen, wenn online" --> API
  API --> PG
  PG -- "Delta: geändert + gelöscht seit Cursor" --> C
  PG -- Änderungssignal --> RT -- "jetzt abgleichen" --> C
```

- **Lokaler Cache:** eine Kopie aller Daten der eigenen Haushalte, gespeichert auf dem Gerät (im
  Browser IndexedDB/OPFS). Die UI liest **nur** daraus.
- **Supabase** ist die Quelle der Wahrheit. Gelesen und geschrieben wird über die normale API.
  **RLS gilt damit überall**, eine zweite Berechtigungsregel gibt es nicht.
- **Realtime** dient nur als Signal („es hat sich etwas geändert“). Daraufhin läuft der normale
  Delta-Abgleich. So gibt es genau einen Weg, auf dem Daten in den Cache kommen.

## Lesen: Delta-Abgleich

**Voraussetzungen je synchronisierter Tabelle:**

- `updated_at` wird **vom Server** per Trigger gesetzt, nie vom Client.
- Ein Lösch-Trigger schreibt jede gelöschte Zeile ins **Löschprotokoll** `deleted_records`
  (Tabelle, ID, Haushalt, Zeitpunkt). Es ist per RLS ebenfalls auf den eigenen Haushalt beschränkt.
- Ausnahme sind die kleinen Tabellen (`profiles`, `households`, `household_members`,
  `household_invitations`): `sync_pull` liefert sie bei jedem Abgleich vollständig. Sie brauchen
  weder Grabsteine noch einen Delta-Index; ein entferntes Mitglied oder eine zurückgezogene
  Einladung fehlt beim nächsten Abgleich (Spec 0031, D-05).

**Ablauf:**

1. Das Gerät merkt sich je Tabelle einen **Cursor**: das höchste gesehene `updated_at`.
2. Es holt alle Zeilen mit `updated_at > Cursor − Sicherheitsfenster` und schreibt sie per
   Upsert in den Cache. Das **Sicherheitsfenster** (Startwert 2 Minuten) fängt Transaktionen ab,
   die später committen als ihr Zeitstempel. Doppelt geladene Zeilen schaden nicht.
3. Es holt das Löschprotokoll seit dem Cursor und entfernt diese Zeilen aus dem Cache.
4. Es schreibt den Cursor fort, erst wenn Schritt 2 und 3 vollständig geklappt haben.

**Voll-Load** beim ersten Start, nach dem Abmelden und Wiederanmelden, nach einem Wechsel der
Cache-Version und wenn der Cursor älter ist als die Aufbewahrungsfrist des Löschprotokolls
(Startwert 30 Tage, aufgeräumt per `pg_cron`).

**Auslöser:** App-Start, App kommt in den Vordergrund, Netz ist wieder da, direkt nach eigenem
Schreiben, Realtime-Signal, und als Rückfallebene alle paar Minuten, solange die App offen ist.

**Verlust der Mitgliedschaft:** Taucht ein Haushalt nicht mehr in den eigenen Mitgliedschaften auf,
löscht das Gerät dessen Daten aus dem Cache.

## Schreiben: online

- Schreibaktionen gehen direkt an Supabase (API oder RPC). RLS und Constraints prüfen sie.
- Nach Erfolg läuft sofort ein Delta-Abgleich, und der Cache ist aktuell. Wo es sich lohnt, zeigt
  die UI das Ergebnis schon vorher an und korrigiert sich im Fehlerfall.
- **Mehrteilige Aktionen** (z. B. Liste aus dem Wochenplan erzeugen) laufen als eine RPC in einer
  Transaktion. Halbe Zustände gibt es nicht.
- Ändern zwei Personen gleichzeitig online dasselbe, gilt: Was zuletzt ankommt, gewinnt, je Feld.
  Gesendet werden nur geänderte Felder.

## Abhaken: offline

Abhaken und Haken zurücknehmen wirken **sofort lokal** und landen in einer gespeicherten
**Abhak-Warteschlange**. Mit Netz werden sie der Reihe nach per RPC nachgereicht, z. B.
`set_shopping_item_checked(item_id, checked, seen_checked_at)`. Die Regel setzt der Server in
einer Transaktion durch:

| Stand auf dem Server                         | Auf dem Gerät getan  | Ergebnis                                                   |
| -------------------------------------------- | -------------------- | ---------------------------------------------------------- |
| nicht abgehakt                               | abgehakt             | **abgehakt**                                               |
| abgehakt                                     | nichts               | **bleibt abgehakt**, unberührte Posten werden nie gesendet |
| abgehakt, seit dem Gerät bekannt unverändert | Haken zurückgenommen | **nicht abgehakt**                                         |
| inzwischen von jemand anderem abgehakt       | Haken zurückgenommen | **bleibt abgehakt** („Abhaken gewinnt“)                    |
| Posten inzwischen gelöscht                   | beliebig             | verworfen, kein Fehler                                     |

- Mehrfaches Hin- und Hertippen wird zusammengefasst: Gesendet wird nur der Endzustand je Posten.
  Gleicht er dem Ausgangszustand, wird nichts gesendet.
- Die Warteschlange blockiert nie. Vorübergehende Fehler (offline, 5xx, Timeout) werden später
  wiederholt. Dauerhafte Fehler (4xx) werden verworfen und protokolliert.

## Anmeldung offline

- Die Sitzung wird lokal gespeichert. Die App startet offline mit der letzten Sitzung und dem Cache.
- Tokens werden beim nächsten Netz erneuert. Bis dahin liest die App aus dem Cache und sammelt
  Haken.
- **Abmelden löscht Cache und Warteschlange** auf diesem Gerät.

## Web und PWA

Das MVP läuft als Web-App und wird auf dem Handy als PWA vom Home-Bildschirm genutzt (siehe
Vision). Damit sie im Laden ohne Netz überhaupt startet:

- **App-Hülle:** Ein Service Worker cached HTML, JavaScript und Assets.
- **Daten:** Der Cache liegt im Browser-Speicher.
- **iOS Safari:** Nicht installierte Websites können ihren Speicher nach längerer Nichtnutzung
  verlieren. Als PWA zum Home-Bildschirm hinzugefügt ist das deutlich robuster. Die App weist beim
  ersten Start darauf hin.

Der Code bleibt plattformneutral: Datenzugriff nur über `packages/api`, und der Cache-Speicher
steckt hinter einer Schnittstelle. Die nativen Apps bekommen später einen anderen Speicher, aber
denselben Abgleich.

## Schema-Entwicklung

- Der Cache ist **wegwerfbar**. Ändert sich seine Struktur, erhöht die App die Cache-Version und
  lädt einmal voll neu. Eine Client-Migration gibt es nicht.
- Auf dem Server gilt weiter **expand → migrate → contract**, weil ältere App-Versionen dieselbe
  API nutzen.

## Fotos

Fotos lädt das Gerät bei Netz und hält sie im Cache vor. Hochladen geht nur online. Das Detail
regelt die erste Spec mit Fotos.

## PDFs am Kalendereintrag

Namen und Größen (`meal_plan_entry_files`) kommen mit dem Delta-Sync und sind offline sichtbar. Die
Dateien selbst liegen nur auf dem Server und werden bei jedem Öffnen geladen, nie auf dem Gerät
gespeichert (Spec 0238). Anhängen und Entfernen gehen nur online.

## Testen

- **Reine Funktionen in `packages/core`:** Delta anwenden (Upsert, Löschungen, Cursor,
  Sicherheitsfenster) und Haken zusammenfassen. Hier liegen die meisten Tests.
- **pgTAP:** RLS je Tabelle, Lösch-Trigger, die Regeln der Abhak-RPC (alle Zeilen der Tabelle oben).
- **Ende-zu-Ende:** zwei Browser, einer offline beim Abhaken, beide wieder online. Kommt mit der
  ersten Daten-Spec.

## Bewusst nicht gewählt

- **Offline-Bearbeiten für alles:** Jede Tabelle bräuchte Konfliktregeln. Erweiterbar je Feature,
  wenn es gebraucht wird. Erster Kandidat: Posten im Laden hinzufügen.
- **PowerSync oder ein anderer Sync-Dienst:** ein Dienst mehr (ADR-0008).

## Nachtrag Spec 0003 — Umsetzung

- **Schreibweg:** Befehle wirken sofort lokal und gehen als genau eine RPC an den Server
  ([ADR-0011](../adr/0011-schreibweg-mit-lokaler-ueberlagerung.md)). Sichtbar ist
  `Serverzeilen ⊕ Offline-Warteschlange ⊕ ausstehende Änderungssätze`. Ein Satz fällt heraus, wenn
  er bestätigt ist und danach ein Pull angewendet wurde; lehnt der Server ab, fällt er und jeder
  spätere Online-Satz heraus, und die App zeigt „Hat nicht geklappt – bitte noch einmal versuchen“.
- **Cursor je Haushalt und Tabelle.** Ein neuer Haushalt lädt voll, ohne die anderen zu stören.
  Profile, Haushalte, Mitgliedschaften und Einladungen kommen bei jedem Pull vollständig, weil
  sich ihre Sichtbarkeit ohne `updated_at` ändert.
- **Grabstein und Zeile mit derselben ID:** Das spätere Ereignis gewinnt (`updated_at` gegen
  `deleted_at`). So erscheint eine per „Rückgängig“ wieder eingefügte Zeile auf allen Geräten.
- **Zeit:** Die 30-Tage-Grenze misst sich an `server_time` aus dem Pull, nie an der Uhr des
  Geräts. `statement_timeout` für `authenticated` bleibt bei 8 s; das deckt das
  Sicherheitsfenster von 2 Minuten.
- **Abhaken:** Statt eines Zeitstempel-Vergleichs zählt der Server `check_seq` bei jedem Wechsel
  von `checked` hoch. Die RPC heißt `set_shopping_item_checked(item_id, checked, seen_check_seq)`;
  Zurücknehmen greift nur, wenn `check_seq` noch dem gesehenen Wert entspricht.
- **Posten hinzufügen:** `add_shopping_contributions` löst den Namen über `name_key` bzw.
  `synonym_keys` auf, die der Client mit `normalizeText` berechnet; so gibt es die Normalisierung
  nur einmal.
- **Realtime:** Statement-Trigger senden `{table}` an das private Topic `household:<id>`; die
  Nachricht enthält keine Zeilendaten.
- **Vertrauensmodell der Grenzen:** `apply_changes` nimmt höchstens 200 Operationen und
  20 Löschungen je Aufruf an; jede ID in einer `remove_contributions`-Operation zählt als Löschung
  und als Operation. `replace_entry_contributions` (Spec 0021) zählt als eine Löschung: Sie nimmt
  nur die Beiträge der genannten Planeinträge (höchstens 200) von offenen Posten, so folgt die Liste
  auch einem Gericht mit mehr als 20 Zutaten in einem Aufruf. Die Grenzen fangen Fehler im Client ab (etwa einen Diff, der versehentlich
  ganze Tabellen löscht), keine böswilligen Mitglieder: Ein Mitglied darf Zeilen seines Haushalts
  ohnehin direkt über die API löschen. Schutz gegen Fremde geben RLS und die Spaltenrechte.
- **Einladungen** werden immer selbst angenommen (`accept_invitation`) oder abgelehnt
  (`decline_invitation`), auch beim ersten Anmelden; das neue Konto bekommt nur sein Profil.

## Nachtrag Spec 0006 — eine Einkaufsliste ohne eigene Tabelle

- **Eine Liste je Haushalt, keine Tabelle:** Die Einkaufsliste ist die Menge der `shopping_items`
  eines Haushalts (ADR-0012). Es gibt weder `shopping_lists` noch `households.default_list_id` noch
  `shopping_items.list_id`. Je Haushalt und Artikel gibt es höchstens einen offenen Posten
  (`shopping_items_open_article_idx (household_id, article_id) where not checked`).
- **Listen-Aktionen nehmen die Haushalts-Kennung:** `add_shopping_contributions`,
  `clear_checked_items`, `clear_shopping_list` und `restore_cleared_items` bekommen
  `p_household_id`; in `apply_changes` landet `add_contributions` im Haushalt des Aufrufs. Ein
  Haushalt, in dem der Aufrufer nicht Mitglied ist, ergibt `not_member` (42501) — auch in den
  security-invoker-Funktionen, damit eine fremde Kennung nicht still ein leeres Ergebnis liefert.
- **Sperre je Haushalt und Artikel:** Hinzufügen, Zurücknehmen eines Hakens und Wiederherstellen
  serialisieren über `private.lock_household_article(household, article)`.
- **Neue RPCs:** `clear_shopping_list` („Liste leeren …“, alle Posten samt Erledigtem, Rückgabe für
  „Rückgängig“) und `adjust_item_count` (+ und −, ein Aufruf je Tipp, atomar unter der Zeilensperre
  des Postens).
- **Offline-Warteschlange:** Ein „Hinzufügen“ trägt die Haushalts-Kennung. Fehler, die unsere
  Funktionen absichtlich werfen (SQLSTATE P0001/P0002, PostgREST antwortet darauf mit 500), sind
  endgültig: Der Eintrag wird verworfen und blockiert die Warteschlange nicht.
- **Speicher-Version 3:** Der Cache wird einmal neu geladen; Warteschlange, gewählter Haushalt und
  gewählter Markt des Geräts bleiben dabei erhalten.

## Nachtrag Spec 0007 — Artikel-Katalog, Märkte und Bereiche

- **Artikel werden nie direkt gelöscht:** `authenticated` hat kein `delete`-Recht auf `articles`,
  und die Allowlist von `apply_changes` steht für `articles` auf `"delete": false`; ein Diff
  schickt nie das Löschen eines Artikels. Gelöscht wird nur über zwei RPCs:
  - `delete_article` sperrt die Zeile `for update` und prüft erst danach „unbenutzt“ (in keinem
    Rezept, in keinem Posten, offen oder erledigt; sonst `article_in_use`). Es gibt die gelöschte
    Zeile zurück; „Rückgängig“ fügt sie über `apply_changes` wieder ein.
  - `merge_articles` führt die Quelle in einer Transaktion ins Ziel: Zutaten in
    `recipes.ingredients` umschreiben (zwei Zeilen im selben Rezept bleiben zwei), stehen beide
    offen auf der Liste, die Beiträge in den Posten des Ziels ziehen und den Quellposten löschen,
    übrige Posten der Quelle aufs Ziel, leere Angaben des Ziels füllen, die Quelle löschen, Name
    und Synonyme der Quelle als Synonyme ans Ziel. Mehr als 30 Synonyme oder mehr als 2000 Zeichen
    in allen Synonymen oder ihren Schlüsseln ergeben `too_many_synonyms`, und nichts ändert sich.
- **Bereiche:** `merge_areas` („Zusammenlegen“) ist eine RPC: Sie zieht die Artikel um, nimmt die
  Quelle aus `area_order` und `hidden_area_ids` jedes Markts und löscht sie. Einen Bereich löschen
  schickt `apply_changes` mit dem Löschen des Bereichs und dem Patch der Laufreihenfolge jedes
  betroffenen Markts im selben Änderungssatz; die Artikel verlieren den Bereich über den
  Fremdschlüssel (`on delete set null`, mit neuem `updated_at`).
- **Weiterleitung nach dem Zusammenführen:** Der Grabstein eines beim Zusammenführen gelöschten
  Postens trägt `deleted_records.replaced_by` (die ID des Postens des Ziels). Mitglieder können die
  Spalte nicht schreiben. `set_shopping_item_checked` und `set_shopping_item_not_available` folgen
  dem Verweis, wenn der Posten selbst fehlt: höchstens 5 Schritte, nur im Haushalt des Grabsteins
  und nur, wenn der Aufrufer dort Mitglied ist, sonst `null` wie bisher. Ein offline gemachter
  Haken auf die Quelle trifft so den Posten des Ziels (AC-040). Ein Zurücknehmen auf einen
  ersetzten Posten bleibt wirkungslos, weil der gesehene `check_seq` zum alten Posten gehört. Die
  30-Tage-Aufbewahrung der Grabsteine gilt auch für die Verweise.
- **Bereich zuordnen aus der Warteschlange:** `assign_article_area` gibt `null` zurück, wenn der
  Artikel fehlt (gelöscht oder zusammengeführt) oder der Bereich fehlt oder zu einem anderen
  Haushalt gehört; der Eintrag wird ohne Fehler verworfen. Für Bereichszuordnungen gibt es keine
  Weiterleitung.
- **Zutaten zeigen immer auf einen Artikel:** Der Trigger `recipes_check_ingredients` (vor
  Einfügen und vor Ändern von `ingredients`) verlangt je Zutat eine `articleId` eines Artikels des
  eigenen Haushalts und einen `prepNote` von höchstens 200 Zeichen, sonst
  `ingredient_article_invalid` (23503). Er liest die Artikel `for key share`, damit
  `delete_article` und `merge_articles` keinen davon entfernen, während das Rezept gespeichert
  wird.
- **Sperr-Reihenfolge:** `merge_articles` sperrt zuerst je Haushalt und Artikel
  (`lock_household_article`, wie die Laden-RPCs), dann die betroffenen Rezepte `for update`, dann
  die beiden Artikel `for update`. Ein gleichzeitiges Ändern von Zutaten sperrt erst die
  Rezeptzeile und liest dann die Artikel; weil beide die Rezepte vor den Artikeln sperren, können
  sie sich nicht gegenseitig blockieren. Bricht Postgres einen Aufruf trotzdem wegen Deadlock oder
  Serialisierung ab (40P01, 40001), wurde nichts geschrieben; der Transport versucht ihn genau
  einmal neu.
- **Eindeutigkeit:** Name und Synonyme eines Artikels kollidieren mit keinem Namen oder Synonym
  eines anderen Artikels desselben Haushalts (Trigger unter Haushalts-Sperre, `name_taken`);
  Bereichsnamen sind je Haushalt eindeutig über `lower(name)`. `name_key` und `synonym_keys`
  berechnet das Gerät (`normalizeText`); die Datenbank verlässt sich darauf, dass Mitglieder sie
  ehrlich schicken — ein falscher Schlüssel wirkt nur im eigenen Haushalt.
- **Speicher-Version 4:** neue Felder an Artikeln (`defaultShoppingRule`, `needsReview`) und
  Zutaten (`prepNote`, kein `name` mehr). Der Cache wird einmal neu geladen; Warteschlange,
  gewählter Haushalt und gewählter Markt bleiben erhalten.

## Nachtrag Spec 0008 — Rezept löschen mit „Rückgängig“

- **Rezepte werden nur per RPC gelöscht:** `authenticated` hat kein `delete`-Recht auf `recipes`,
  und die Allowlist von `apply_changes` steht für `recipes` auf `"delete": false`. Gelöscht wird
  nur über `delete_recipe(recipe_id, today)`; nur so lässt sich jedes Löschen rückgängig machen,
  und der Kalender bleibt stimmig. Einen Haushalt zu löschen, kaskadiert weiter ohne Grant. Löscht
  jemand ein eingeplantes Rezept an der RPC vorbei (Superuser), verhindert `on delete restrict`
  der Planeinträge das mit 23503.
- **Folgen für den Kalender:** Einträge des Rezepts mit Tag bis einschließlich `today` werden
  Freitext mit dem Titel (Reste: „Reste von <Titel>“); Esser, Portionen, Koch und „nicht gekocht“
  bleiben. Spätere und vorgemerkte Einträge werden gelöscht, und mit ihnen Reste ohne eigenes
  Rezept, die auf einen gelöschten Eintrag zeigen (auch Reste davon). `today` ist das Datum des
  Geräts; der Server nimmt nur `current_date` ± 1 Tag an (`invalid_value`). Beiträge auf der
  Einkaufsliste bleiben unverändert. Das Gerät rechnet dieselbe Wirkung vorab
  (`core.recipeDeletionEffect`) und zeigt sie sofort; die Geräte der anderen erfahren das Löschen
  über die Grabsteine von `recipes`, `recipe_ratings`, `recipe_favorites` und
  `meal_plan_entries` sowie das neue `updated_at` der umgeschriebenen Einträge.
- **Sperren:** `delete_recipe` sperrt die Rezeptzeile, dann seine Planeinträge und dann die
  mitgehenden Reste ohne Rezept `for update`, bevor es den Schnappschuss liest. Ein gleichzeitiges
  „Einplanen“ wartet auf die Sperre und scheitert danach am Fremdschlüssel (23503); das Gerät nimmt
  es zurück und zeigt „Das Rezept gibt es nicht mehr“. Artikel sperrt `delete_recipe` nicht.
- **`private.recipe_deletions` — bewusste Ausnahme von Regel 5:** Der Schnappschuss für
  „Rückgängig“ (Rezeptzeile, Bewertungen, Favoriten, alte Werte der Freitext-Einträge, gelöschte
  Einträge vollständig) liegt im Schema `private`, mit RLS ohne Policies, ohne Grants und ohne
  Sync. Kein Gerät liest ihn, damit niemand die Bewertungen anderer fälschen kann; deshalb hat
  die Tabelle weder `updated_at`-Abgleich noch Grabstein. Sie ist an den Haushalt gebunden
  (Fremdschlüssel mit Kaskade), ein Schnappschuss je Rezept. Aufgeräumt wird bei jedem
  `delete_recipe` des Haushalts und stündlich per `pg_cron` (`purge-recipe-deletions`, Minute 20).
- **Bedingungen für `restore_recipe(recipe_id)`:** nur die Person, die gelöscht hat, solange sie
  Mitglied des Haushalts ist, und nur innerhalb von 1 Stunde; sonst `recipe_not_restorable`
  (P0002). Das Gerät schickt nur die ID. Zurück kommen das Rezept mit derselben ID, `photo_path`
  und dem ursprünglichen `created_at` (`set_timestamps` mit `housekeeping.keep_created_at`, das nur
  der Funktionseigentümer nutzen kann; Spec 0031, REQ-013), Bewertungen und Favoriten
  heutiger Mitglieder, die gelöschten Einträge (Esser nur heutige Mitglieder, Koch leer, wenn er
  fehlt) und die Freitext-Einträge, solange sie unverändert sind. Das Rezept bekommt ein neues
  `updated_at` und gewinnt so gegen seinen Grabstein. Steht die ID im selben Haushalt schon wieder,
  antwortet der Server `false` und ändert nichts; das Gerät behandelt das als Ablehnung mit dem
  allgemeinen Hinweis. Ist die ID inzwischen in einem anderen Haushalt vergeben, heißt es
  `recipe_not_restorable`. Fehlt ein Artikel oder eine Tageszeit, scheitert der ganze Aufruf.
- **Foto:** Die Datenbank löscht keine Storage-Objekte. Die App löscht das eigene Foto erst, wenn
  der Hinweis „… gelöscht · Rückgängig“ ohne „Rückgängig“ ausläuft. Bricht die App vorher ab oder
  scheitert „Rückgängig“, bleibt das Objekt im Ordner des Haushalts liegen (hingenommen).
- **Kein neuer Cache:** keine neue synchronisierte Tabelle, keine neue Spalte; die
  Cache-Version bleibt.

## Nachtrag Spec 0009 — Sammlungen

- **Eine Sammlung ist ein Rezept mit anderer Art:** `recipes.kind` (`'recipe'` oder
  `'collection'`, Standard `'recipe'`). Die Art steht im `insert`-Grant und in der
  `insert`-Allowlist von `apply_changes`, aber weder im `update`-Grant noch in `patch`; direkt
  ergibt eine Änderung 42501, über `apply_changes` `invalid_change`. Für Wege mit `security
definer` wirft der Trigger `recipes_kind_immutable` `kind_immutable` (22023) für jede Rolle.
  Eine Sammlung hat keine Gerichtart, Zeit, Küche, Schlagworte, Varianten, Schritte und keinen
  Vorlauf, und keine ihrer eigenen Zutaten hat eine Variante (Check `recipes_kind_fields`, 23514);
  dafür ist `recipes.course` nullbar und bei Rezepten Pflicht. Bewertung, Favorit, Foto, Suche,
  Einplanen und „Wie war's?“ laufen unverändert über die Wege der Rezepte.
- **Neue Tabelle `collection_recipes`** (Glossar „Enthaltenes Rezept“), synchronisiert wie jede
  Haushaltstabelle (RLS über `attach_household_policies`, `updated_at` und Grabstein über
  `attach_sync_triggers`, `sync_pull` direkt nach `recipe_ratings`). Spalten: Sammlung, Rezept,
  eigene Portionen (leer = wie die Sammlung), Variante (leer = Standardvariante), `sort`.
  Zusammengesetzte Fremdschlüssel `(household_id, collection_id)` und `(household_id, recipe_id)`
  auf `recipes` mit Kaskade halten beide Seiten im selben Haushalt (23503). Ein Rezept steht
  höchstens einmal in einer Sammlung (`collection_recipes_recipe_once`, 23505). Änderbar sind nur
  `servings`, `variant_id` und `sort`; Sammlung, Rezept und Haushalt einer Zeile nie. Der Trigger
  `collection_recipes_check` (vor `insert`, security invoker) lässt nur Rezepte in Sammlungen zu
  (`collection_recipe_kind_invalid`, 23514) und höchstens 50 je Sammlung
  (`too_many_collection_recipes`, 23514; unter gleichzeitigen Aufrufen nicht hart, hingenommen).
- **Löschen und „Rückgängig“ nehmen die Inhalte mit:** `delete_recipe` sperrt zusätzlich alle
  Zeilen von `collection_recipes` der Sammlung bzw. des Rezepts (nach den Planeinträgen, vor den
  Resten), legt sie vollständig in den Schnappschuss (`collection_recipes`) und meldet in
  `collections`, aus wie vielen Sammlungen ein Rezept entfernt wurde. Die Kaskade löscht die
  Zeilen mit Grabsteinen; die enthaltenen Rezepte einer gelöschten Sammlung bleiben unverändert.
  `restore_recipe` setzt `kind` aus dem Schnappschuss und fügt die Zeilen mit ihren Kennungen,
  Portionen, Varianten und `sort` wieder ein, aber nur, wo die andere Seite im Haushalt noch
  existiert. Ist das Rezept dort inzwischen wieder enthalten, bleibt die vorhandene Zeile
  (`on conflict (household_id, collection_id, recipe_id) do nothing`). Ist eine Zeilen-Kennung
  inzwischen in einem anderen Haushalt vergeben, scheitert „Rückgängig“ laut mit 23505, ebenso an
  einer inzwischen vollen Sammlung; dann kommt nichts zurück.
- **„Gekocht“ aus dem Kalender, ohne Spalte:** `core.cookingHistory` zählt jeden Planeintrag mit
  Tag bis einschließlich heute ohne „nicht gekocht“ für sein Rezept und bei einer Sammlung für
  jedes Rezept, das sie heute enthält. `withCookingHistory` verbindet das mit den gespeicherten
  Werten (`last_cooked_on` = Maximum, `cooked_count` = Summe). Gerechnet wird auf dem Gerät, auch
  offline; es gibt keinen Trigger und keinen Schreibweg.
- **Auf dem Gerät:** `HouseholdData.collectionRecipes`; `changes.ts` schickt eine neue Sammlung
  vor ihren Zeilen (`TABLE_ORDER`). Jede Aktion ist ein Aufruf (Plan E12): „n Rezepte übernehmen“,
  „+ Neue Sammlung“ samt Zeile und „Enthält“ → „Fertig“ (Patches und Löschungen, höchstens 20)
  je ein `apply_changes`. Kommt die Entfernung eines Rezepts per Sync an, bevor das andere Gerät
  bei „Enthält“ „Fertig“ wählt, schickt das Gerät nichts, zeigt „Hat nicht geklappt – bitte noch
  einmal versuchen“ und öffnet den Abschnitt mit dem aktuellen Stand (`core.contentsRowsGone`).
  Die Cache-Version ist 7.

## Nachtrag Spec 0011 — Erledigungen mit Bedingung, Bewertungen in halben Schritten

- **Erledigungen nur über Domänen-Operationen:** Mitglieder haben auf `chore_events` nur noch
  `select` und `update (done_by)`; `insert` und `delete` sind entzogen, und die
  Allowlist von `apply_changes` erlaubt für `chore_events` weder `insert` noch `delete`. Gebucht
  wird mit der Operation `complete_chore` (`{"kind": "complete_chore", "completion": {…}}`),
  entfernt mit `remove_chore_event` (`{"kind": "remove_chore_event", "id": …}`). Beide laufen in
  derselben Transaktion wie der Rest des Aufrufs; eine neue Aufgabe aus „Was anderes erledigt?“
  geht als `insert` auf `chores` plus `complete_chore` in einen Aufruf.
- **Bedingung statt „letzte Änderung gewinnt“:** `complete_chore` sperrt die Aufgabe und bucht nur,
  wenn `next_due_on`, `last_done_on`, `next_assignee_id` und die zuletzt gebuchte Erledigung
  (`latest_event_id`, nach `created_at` auf die Mikrosekunde, dann `id`; `null` ohne Erledigung)
  noch dem gesehenen Stand (`seen`) entsprechen. Die Erledigung braucht es, weil eine zweite
  Buchung einer flexiblen Aufgabe für „egal wer“ am selben Tag die drei Spalten unverändert lässt.
  Sonst schreibt der Server nichts und antwortet `already_done` (P0001, `detail` mit
  `done_by` und `done_at`), wenn es am selben Tag schon eine Erledigung gibt, sonst
  `chore_changed` (P0001). Nächster Termin und nächste Person rechnet weiter `core`; der Server
  prüft nur die Grenzen (Tag heute − 3 bis heute + 1 nach Server-Datum, Termin nach dem Tag, kein
  Termin bei „bei Bedarf“).
- **Der Stand davor liegt an der Erledigung:** `prev_next_due_on`, `prev_last_done_on`,
  `prev_next_assignee_id` und `prev_recorded` setzt nur `complete_chore`, aus der gesperrten
  Zeile. Sie kommen wie jede Spalte über den Delta-Abgleich auf die Geräte, werden aber nie
  zurückgeschrieben. `remove_chore_event` stellt sie wieder her, wenn der Eintrag der zuletzt
  gebuchte seiner noch vorhandenen Aufgabe ist (`created_at`, dann `id`). Entfernen gewinnt gegen
  ein gleichzeitiges Ändern: Die spätere Änderung trifft keine Zeile mehr (`row_not_found`).
- **Zeitpunkt des Eintrags:** `created_at` einer Erledigung aus `complete_chore` ist
  `clock_timestamp()` (Trigger `chore_events_stamp_booking`), nicht der Beginn der Transaktion.
  Zwei Erledigungen derselben Aufgabe in einem Aufruf behalten so ihre Reihenfolge, und eine
  Erledigung, die auf die Sperre gewartet hat, liegt hinter der, auf die sie gewartet hat.
  `updated_at` bleibt `now()`; der Delta-Abgleich liest nur `updated_at`.
- **Aufgabe löschen und „Rückgängig“ (Spec 0031, REQ-016):** `delete_chore(chore_id)` legt die
  Aufgabe und die IDs ihrer Erledigungen in `private.deletions` (Art `chore`, 1 Stunde) und
  löscht sie; die Erledigungen bleiben mit ihrem Titel im Verlauf. `restore_chore(chore_id)` gilt
  wie bei Rezepten nur für die Person, die gelöscht hat: Die Aufgabe kommt mit derselben ID und
  ihrem `created_at` zurück, und genau die Erledigungen des Schnappschusses hängen wieder an ihr.
- **Die Verknüpfung bleibt:** `chore_id` einer Erledigung wechselt nur von leer auf eine Aufgabe
  (`restore_chore`) und wird nur durch das Löschen der Aufgabe leer. Jede andere
  Änderung lehnt der Trigger `chore_events_keep_chore` mit `invalid_change` (22023) ab. Sonst
  stellte `remove_chore_event` den Stand davor an der falschen Aufgabe her.
- **Grenzen:** `complete_chore` und `remove_chore_event` zählen je als eine Operation und eine
  Löschung. Ob `complete_chore` eine einmalige Aufgabe löscht, steht erst unter der Sperre fest;
  darum zählt jede Buchung.
- **Bewertungen:** `stars` ist `numeric(2,1)` (0,5 bis 5 in halben Schritten). Die
  `set_*_rating`-RPCs prüfen den ungerundeten Wert und schreiben immer, auch denselben Wert noch
  einmal; `updated_at` der Bewertungszeile sagt damit, wann die Person zuletzt bewertet hat.
- **Auf dem Gerät:** `ChoreEvent.previous` (aus `prev_*`, nur bei `prev_recorded`),
  `ChoreEvent.createdAt` und `ratedAt` (aus `updated_at` der eigenen Bewertungszeile) kommen nur
  vom Server; ein Diff schickt sie nie. Die Überlagerung zeigt eine neue Bewertung sofort mit
  `ratedAt`. Jeder Befehl ist genau ein `apply_changes`-Aufruf: Abhaken, Überspringen und
  Nachtragen schicken `complete_chore` mit dem gesehenen Stand, „Was anderes erledigt?“ ohne
  Treffer zusätzlich das `insert` der neuen Aufgabe davor; „Rückgängig“ schickt
  `remove_chore_event`. Die Cache-Version ist 5.

## Nachtrag Spec 0012 — Packen ohne Netz

Entscheidung: [ADR-0013](../adr/0013-packen-ohne-netz.md). Die Datenbank- und App-Teile ergänzen
die Tasks 2 und 5 von Spec 0012.

- **Packen ohne Netz.** „Gepackt / nicht gepackt“ ist eine weitere Aktion der
  Offline-Warteschlange mit der Regel „Abhaken gewinnt“ über den Zähler `pack_seq`: Packen gewinnt
  immer, Zurücknehmen greift nur, wenn `pack_seq` noch dem gesehenen Wert entspricht.
- **Sammel-Aktionen.** „Alles einpacken“ und „Für die Rückreise zurücksetzen“ legen je Packstück
  einen Eintrag an. Hin- und Hertippen fasst die Warteschlange wie beim Einkaufsposten je
  Packstück zum Endzustand zusammen; „Rückgängig“ nach „Alles einpacken“ nimmt so genau die eben
  gepackten Stücke zurück, auch ohne Netz.
- **Ein Aufruf je Folge.** Eine zusammenhängende Folge von Pack-Einträgen eines Haushalts geht als
  ein Aufruf `set_packing_items_packed(household_id, changes)` in einer Transaktion an den Server,
  höchstens 200 Änderungen je Aufruf. Die Folge endet am ersten Eintrag eines anderen Haushalts
  oder einer anderen Art.
- **Fehlende Packstücke** (Packstück, Tasche oder Abwesenheit inzwischen gelöscht, oder fremder
  Haushalt) überspringt der Server ohne Fehler; der Eintrag gilt als bestätigt und blockiert die
  Warteschlange nie.
- **Online bleiben** Hinzufügen und Entfernen von Packstücken und Taschen. Die Gepackt-Spalten
  (`packed`, `packed_at`, `packed_by`, `pack_seq`) schreibt nur der Server.

**Datenbank (Spec 0012, Task 1 und 2):**

- **Vier Tabellen**, alle mandantengebunden, mit RLS, Grants, Grabstein und Sync:
  `packing_bags` (Reisetaschen, Name eindeutig über `lower(name)` je Haushalt, optional „für“ ein
  Mitglied), `packing_bag_items` (Packstücke der Reisetasche, feste Anzahl 1–99 oder „je Tag“),
  `packing_list_bags` (Tasche der Packliste: Abwesenheit, Herkunftstasche, Name und Mitglied als
  Kopie, Reihenfolge; dieselbe Reisetasche höchstens einmal je Abwesenheit) und `packing_items`
  (Packstücke der Packliste). `sync_pull` liefert alle vier.
- **„Je Tag“ rechnet der Server.** Ein Trigger vor dem Einfügen setzt bei `per_day_quantity` die
  Anzahl auf `least(ceil(per_day_quantity × Tage), 9999)` (Tage = `to_on − from_on + 1`), egal was das
  Gerät schickt. „Je Tag“ geht in Vierteln von 0,25 bis 99 (`numeric(5,2)`), die Anzahl wird hart
  aufgerundet: 0,5 je Tag auf 5 Tagen sind 3 (Spec 0153). Gerechnet wird in `numeric`, damit auch
  eine absurd lange Abwesenheit nicht überläuft (Security-Check, Task 12). Ändern
  sich Von oder Bis einer Abwesenheit oder zieht eine Tasche der Packliste zu einer anderen
  Abwesenheit, rechnet ein Trigger die **offenen** „je Tag“-Packstücke dieser Abwesenheit neu;
  gepackte behalten ihre Anzahl. Nur geänderte Zeilen werden geschrieben und bekommen ein neues
  `updated_at`.
- **Gepackt-Spalten schreibt nur der Server:** `packed`, `packed_at`, `packed_by`, `pack_seq`
  haben kein Grant und stehen nicht in der Allowlist; `packing_items` hat gar kein `update`-Grant
  und in `apply_changes` kein `patch`. Ein Einfügen durch `authenticated` startet immer offen.
- **`set_packing_items_packed(p_household_id, p_changes)`:** 1 bis 200 Änderungen
  `{item_id, packed, seen_pack_seq}` (genau diese Schlüssel, keine Kennung doppelt), sonst
  `invalid_change` bzw. `too_many_changes` (22023); kein Mitglied → `not_member` (42501). Die
  gefundenen Packstücke werden nach `id` sortiert gesperrt, je Packstück gilt die Regeltabelle aus
  ADR-0013. Fehlende oder fremde Kennungen werden übersprungen. Antwort: `[{item_id, packed,
pack_seq}]` der gefundenen Packstücke.
- **Rückgängig nach dem Entfernen:** Domänen-Operation
  `{"kind": "restore_packing_items", "items": [...]}` in `apply_changes`, zählt als ihre Elemente.
  Elemente mit `id`, `list_bag_id`, `name` (Pflicht) und `quantity`, `per_day_quantity`, `sort`,
  `packed`,
  `packed_at`, `packed_by`, `pack_seq`; einfaches Einfügen (vorhandene Kennung → 23505, fremde
  Tasche oder fremde Person → 23503), `packed_at` höchstens `now()`, `pack_seq` 0 bis 999000.
  Ein Mitglied kann darüber `packed_by` und `packed_at` innerhalb des eigenen Haushalts frei
  setzen: „gepackt von“ ist deshalb keine verlässliche Aussage, nur ein Hinweis (bewusst
  hingenommen, Security-Check Task 12).
- **Kaskaden:** Abwesenheit löschen löscht ihre Taschen der Packliste und deren Packstücke;
  Reisetasche löschen löscht ihre Packstücke und leert `packing_list_bags.bag_id`; Tasche der
  Packliste löschen löscht ihre Packstücke. Jede mitgelöschte Zeile bekommt ihren Grabstein, das
  Gerät schickt also nur die Löschung der Eltern-Zeile. Verlässt jemand den Haushalt, werden
  „für“ und „gepackt von“ leer; die eigenen Abwesenheiten gehen samt Packliste mit.

**Gerät (Spec 0012, Task 5 und 6):**

- **Bündeln beim Senden.** Die Warteschlange schickt die zusammenhängende Folge von
  Pack-Einträgen am Anfang (`core.packBatch`: ein Haushalt, höchstens 200, bis zum ersten Eintrag
  anderer Art, jedes Packstück höchstens einmal) als einen Aufruf `set_packing_items_packed`. Eine Folge überholt nie eine Änderung,
  die nach ihrem ersten Eintrag entstand. Einträge, die im selben Schritt entstehen („Alles
  einpacken“), gehen gemeinsam los: Das Senden startet erst nach dem laufenden Schritt.
- **Zähler.** Den gesehenen `pack_seq` füllt die Engine aus der Zeile im Cache oder aus der
  letzten eigenen Antwort (der größere Wert). Die Antwort schreibt die neuen Zähler sofort in die
  noch wartenden Einträge desselben Packstücks; die gesendete Folge zählt bis zur Antwort zum
  erwarteten Stand, damit ein „Rückgängig“ während des Sendens nicht als „keine Änderung“
  wegfällt. Fehlt ein Packstück in der Antwort, ist es inzwischen weg: Der Eintrag ist erledigt,
  ohne Hinweis. Ein vorübergehender Fehler lässt die ganze Folge stehen; ein dauerhafter verwirft
  sie und protokolliert nur den Fehlercode.
- **Nach einem vorübergehenden Fehler** kommen die gesendeten Einträge wieder an den Anfang und
  werden dabei wie neu eingereiht mit dem zusammengefasst, was inzwischen dazukam
  (`core.requeue`): Ein Gegen-Eintrag (zweiter Tipp, „Rückgängig“) während des Sendens hebt den
  gesendeten Eintrag auf. Sonst stünde dasselbe Packstück zweimal in der nächsten Folge, der
  Server lehnte den ganzen Aufruf als `invalid_change` ab, und alle Haken der Folge gingen still
  verloren. Zusätzlich hält `packBatch` vor einer Wiederholung desselben Packstücks an. Für Haken
  des Einkaufspostens gilt dasselbe Zusammenfassen (Security-Check, Task 12).
- **Kaskaden im Diff.** Löscht ein Befehl eine Eltern-Zeile (Abwesenheit, Reisetasche, Tasche der
  Packliste), zeigt das Gerät ihre Kinder sofort als gelöscht, schickt aber nur die Löschung der
  Eltern-Zeile (`CASCADE_CHILDREN` in `db/tables.ts`); ebenso wird das Leeren eines Verweises auf
  sie (`SET_NULL_CHILDREN`: `packing_list_bags.bag_id`) nicht geschickt. Die Kind-Zeilen zählen
  nicht gegen die 20 Löschungen je Aufruf, auch nicht beim „Rückgängig“ einer neuen Packliste.
- **Vom Server gerechnet.** Eine neu gerechnete „je Tag“-Anzahl (`DERIVED_COLUMNS`:
  `packing_items.quantity`) zeigt das Gerät sofort, schickt sie aber nie; `packing_items` hat
  keinen Patch, `packing_list_bags` nur `bag_id`, `sort` (die Packliste bleibt bei ihrer Reise, Spec 0022) (`PATCH_COLUMNS`). Die
  Gepackt-Spalten stehen in `NEVER_SENT_COLUMNS`.
- **„Rückgängig“ nach dem Entfernen** eines Packstücks oder einer Tasche der Packliste schickt
  die Tasche (falls nötig) und `restore_packing_items` mit dem gepackten Stand in einem Aufruf.
- **Cache-Version 6.** Die vier Tabellen ändern die Form des Caches; Warteschlange, Haushalts- und
  Marktwahl bleiben beim Wechsel erhalten.

## Nachtrag Spec 0051 — Mitteilungen in der App

- **Lesen aus dem Cache:** `dueNotices` (`packages/core/src/notices.ts`) bildet die offenen
  Mitteilungen der angemeldeten Person im gezeigten Haushalt aus Planeinträgen (mit Serien),
  Rezepten, Aufgaben, Reisen und Mitgliedern, zur Uhrzeit des Haushalts; die Glocke rechnet jede
  Minute neu. Offline unverändert lesbar.
- **Bestätigen ist ein Schreiben online:** `acknowledge_notices(household_id, keys)` vereinigt die
  Schlüssel atomar mit `notification_settings.acknowledged_notices` der eigenen Zeile, wirft
  Bestätigungen von Tagen vor mehr als 14 Tagen weg und behält höchstens 400. Das Gerät zeigt das
  Ergebnis sofort (Überlagerung, ADR-0011; gleiche Regel in `acknowledgedAfter`), die anderen
  Geräte bekommen die Zeile über den Delta-Sync. Kein Schreiben über `apply_changes` (Allowlist
  leer), kein Update-Recht auf die Spalte.
- **Cache-Version 23.** Die Einstellungs-Spalten von Spec 0013 liest das Gerät nicht mehr; sie
  bleiben bis zum Rückbau in der Tabelle.

## Nachtrag Spec 0013 — Benachrichtigungen (Versand entfernt)

Der Versand aufs Gerät (ADR-0014) ist mit Spec 0051 entfallen. Mitteilungen erscheinen in der App (Glocke mit Zähler), berechnet aus dem lokalen Speicher; bestätigte Mitteilungen liegen je Person in `notification_settings.acknowledged_notices` (Spec 0051, ADR-0017). Übrig aus Spec 0013 sind die Spalten und die Tabelle `notification_settings`:

**Datenbank (Spec 0013, Task 1 und 2):**

- **Neue Spalten:** `households.timezone` (Standard „Europe/Berlin“, kein Grant zum Schreiben,
  nicht in der Allowlist), `chores.due_time` und `meal_plan_entries.reserved_at` (Uhrzeit in
  5-Minuten-Schritten, `private.is_five_minute_time`), `meal_plan_entries.remind_minutes_before`
  (30, 60, 120, 180 oder 240, Standard 120). `reserved_at` gibt es nur bei Restaurant-Einträgen
  (Check, 23514). Alle drei schreibbaren Spalten stehen in `apply_changes` bei `insert` und
  `patch`.
- **`notification_settings`** ist eine normale synchronisierte Haushaltstabelle (Grabstein,
  `updated_at`, Realtime-Signal, `sync_pull`), aber RLS liefert jedem Mitglied nur **die eigene
  Zeile**. Der Server legt sie beim Eintritt in den Haushalt an (Trigger an
  `household_members`, Standardwerte nur in den Spaltendefaults); das Mitglied ändert nur die
  sieben Einstellungs-Spalten (`apply_changes`: kein `insert`, kein `delete`, Patch der eigenen
  Zeile; eine fremde Zeile ergibt `row_not_found`). Wer den Haushalt verlässt, verliert die Zeile
  per Fremdschlüssel; der Grabstein enthält nur die Kennung.

**Gerät und Cache (Spec 0013, Task 5):**

- **Eigene Zeile im Cache:** `notification_settings` steht in `ID_TABLES`; die Zeile des
  angemeldeten Mitglieds ist `HouseholdData.notificationSettings` (`useNotificationSettings`).
  Ändern geht über den Diff-Weg als Patch nur der geänderten Spalten; einfügen, löschen oder
  Person und Haushalt ändern weist schon der Diff ab. Uhrzeiten sind im Gerät „HH:MM“, in den
  Zeilen „HH:MM:SS“ wie Postgres sie liefert, damit Diff und Server dasselbe vergleichen.
  `CACHE_VERSION` 8 (neue Tabelle und Spalten); Warteschlange und Haushaltswahl überleben das.

**Nachtrag Spec 0067 — Ansicht je Person:** Die eigene Zeile trägt seit Spec 0067 auch
`app_view` („normal“ oder „ai_first“ = „KI zuerst“). Geschrieben wird sie nur über
`set_app_view(view)` (security definer, nur `auth.uid()`, alle eigenen Zeilen auf einmal: die Ansicht
gehört der Person, nicht dem Haushalt); ein neuer Haushalt übernimmt sie beim Eintritt. Lesen wie
die Zeile: nur die Person selbst, offline aus dem Cache. `CACHE_VERSION` 27.

## Nachtrag Spec 0025 — Laden-Aktionen auf der Liste, ein Posten je Artikel

- „Abhaken“, „Posten hinzufügen“ und „Bereich zuordnen“ gehen auch auf „Liste“ und in „Posten
  bearbeiten“ / „Artikel bearbeiten“ über die Offline-Warteschlange (Nachtrag 2026-11-22 zu
  ADR-0008). Ein Haken auf der Liste trägt `onList` (Standard `false`) und setzt
  `shopping_items.checked_on_list`; „kauft gerade ein“ übergeht solche Haken.
- `shopping_items` ist eindeutig je `(household_id, article_id)`. `restore_cleared_items` behält
  `created_at` (höchstens `now()`), damit „Rückgängig“ einen Posten an seine Stelle zurückbringt;
  `private.set_timestamps` übernimmt ein früheres `created_at` nur während einer Wiederherstellung
  und nur für den Eigentümer der Funktionen.
- Neue Schreibwege, alle online und je eine Transaktion: `set_manual_amount`,
  `remove_item_contributions` (auch für „Entfernen“), `create_store`.

## Nachtrag Spec 0037 — Rezeptseite in einem Schritt speichern

- Der Bearbeitungsmodus schickt alle geänderten Blöcke der Rezept- oder Sammlungsseite als **ein**
  `save_recipe_page(p_household_id, p_recipe_id, p_seen_updated_at, p_ops)`: dieselben Ops wie
  `apply_changes` (die Funktion ruft es auf, Security invoker, RLS), beschränkt auf die Zeilen der
  Seite (Patch genau dieses Rezepts, neue Artikel und ihre Regel, `collection_recipes`, Planeinträge
  einer entfernten Variante). Ein Fehler in einer Op lässt nichts gespeichert.
- Geschickt werden nur geänderte Spalten und Zeilen; bei gleichzeitigem Speichern gewinnt je Spalte
  der Letzte. `p_seen_updated_at` ist das `updated_at` des Rezepts beim Öffnen (`Recipe.updatedAt`
  aus dem Cache, nur gelesen, nie gesendet); die Antwort `changed_meanwhile` zeigt den Hinweis
  „Das Rezept wurde zwischendurch geändert“. Das eigene letzte Speichern zählt nicht, auch bevor
  der Pull es bringt. „Rückgängig“ gibt es für das Speichern der Seite nicht.
- Cache-Form unverändert (die Zeilen trugen `updated_at` schon), daher kein neuer `CACHE_VERSION`.

## Nachtrag Spec 0066 — KI-Agent online (ADR-0018)

- **Zweite Online-Lesung:** Die Nachrichten eines Recherche-Chats lädt die Seite „KI-Agent“ online
  über die Edge Function `ai-agent` aus der Foundry-Conversation. Im Cache liegt nur `ai_chats`
  (Titel, Ort, wer, Antwort-IDs), synchronisiert wie jede Haushaltstabelle, mit Löschspur.
- **Schreiben:** `ai_chats` schreibt nur `ai-agent`, als die Person, über `create_ai_chat`,
  `record_ai_chat_turn` und `delete_ai_chat`; `apply_changes` kennt die Tabelle nicht, der Client
  ändert sie nie direkt (`RPC_ONLY` in `packages/api/src/changes.ts`). Nach einer Antwort oder einem
  Löschen folgt der normale Abgleich.
- **Offline:** Die Seite zeigt den Verlauf aus dem Cache; Eingabe, „Speichern“ und Öffnen eines Chats
  sind deaktiviert. Es gibt keine Warteschlange für Nachrichten.
- **Haushalt löschen:** Die App löscht zuerst alle Chats über `ai-agent` (`purge`);
  `delete_household` lehnt mit `ai_chats_remaining` ab, solange einer übrig ist.

## Nachtrag Spec 0080 — Urlaub und Reise

- `trips.kind` geht wie jede Spalte über `apply_changes`. `chores.postponed_from`, `postponed_by` und
  `postponed_at` setzt nur die Datenbank (Trigger `chores_mark_postponed`, Domänenfunktionen); sie stehen in
  `NEVER_SENT_COLUMNS`. Nach „Später“ kommt der Grund mit dem Abgleich, der jedem Schreiben folgt.
- `chore_events.prev_postponed_*` und `prev_chore_id` sind der Stand davor für „Rückgängig“, auch einer
  einmaligen Aufgabe, die mit „Erledigt“ verschwunden ist.
- Cache-Form unverändert: Zeilen ohne die neuen Spalten sind eine Reise und nicht verschoben, und ein Gerät mit
  2026.11.7 legt ganze Zeilen ab. Daher kein neuer `CACHE_VERSION`.

## Nachtrag Spec 0079 — Besuchsbewertungen

- `visit_ratings` (Schlüssel Haushalt, Eintrag, Person) wird wie die übrigen Bewertungstabellen gelesen und nur über
  `set_visit_rating` geschrieben (`apply_changes` kennt sie nicht). Im Gerät stehen die Sterne in
  `MealPlanEntry.ratings`; `from_entry_id` der drei Bewertungstabellen steht in `ratedFrom`. Den Durchschnitt rechnet das
  Gerät selbst (`core.averageRatings`), offline genauso. Cache-Version 28.
- **Ziel mitgeben:** `set_visit_rating` und `rate_occurrence` bekommen Art und ID des Ziels, das das Gerät zeigt; steht der
  Eintrag inzwischen für etwas anderes, antworten sie `visit_changed`. Gesperrt wird erst das Ziel, dann der Eintrag.
- **Serientermin bewerten:** `rate_occurrence` ruft `apply_changes` (neuer Eintrag, Ausnahme der Serie) und
  `set_visit_rating` in einer Transaktion auf.
- **Löschen und „Rückgängig“:** Ein Trigger auf `meal_plan_entries` legt die Sterne eines gelöschten oder zu Freitext
  gewordenen Eintrags in `private.deletions` ab (`kind = 'visit'`); kommt derselbe Eintrag mit demselben Ziel von
  derselben Person innerhalb einer Stunde zurück, kommen sie mit, auf jedem Weg (`apply_changes`, `restore_*`). Der Diff
  zeigt Verschwinden und Wiederkommen sofort und sendet dafür nichts (`RPC_ONLY`, `CASCADE_CHILDREN`).
- **Nachtrag Spec 0225:** Mit den Sternen kommen auch die Kommentare zurück. Für die Bewertungen einer gelöschten Reise
  gilt dasselbe (Trigger auf `trips`, `kind = 'trip'`), und die Schnappschüsse von `delete_recipe`, `delete_restaurant`
  und `delete_activity` enthalten auch die Kommentare (`item_comments`) und die Notizen der Serientermine.

## Nachtrag Spec 0108 — Gemeinsamer Einkaufsgang

- `shopping_runs` ist eine Haushaltstabelle (`ID_TABLES`, höchstens eine Zeile je Haushalt) mit
  Löschspur, nur lesbar; geschrieben nur über `start_shopping_run` und `end_shopping_run`
  (`RPC_ONLY`). `shopping_items.later_run_id` setzt nur `set_shopping_item_later` (`NEVER_SENT`).
  Im Gerät `HouseholdData.shoppingRuns` (`useShoppingRun`), Beginn = `created_at`.
- Alle drei gehen über die Offline-Warteschlange (`startRun`, `endRun`, `later`; ADR-0008, Nachtrag
  2026-12-10), also auch offline. Ein offline gestarteter Einkaufsgang trägt die Kennung des Geräts;
  hat der Server schon einen, antwortet er mit dessen Kennung, und die wartenden Einträge werden
  umgeschrieben (`remapQueue`).
- Beenden löscht die Zeile (Löschspur); `on delete set null` leert die Marken und setzt `updated_at`
  der Posten, sodass alle Geräte es im Abgleich bekommen.
- Cache-Form: neue Tabelle und neue Spalte, ältere Geräte legen ganze Zeilen ab; kein neuer
  `CACHE_VERSION`.

## Nachtrag Spec 0101 — Gespeicherte Prompts

- `saved_prompts` ist eine normale Haushaltstabelle (`ID_TABLES`) mit Löschspur und wird über `apply_changes`
  geschrieben: Einfügen mit `title`, `prompt` (und `author_id`, das der Trigger `private.set_author_id` mit
  `auth.uid()` überschreibt), Patch nur `title` und `prompt` (`PATCH_COLUMNS`: der Autor bleibt), Löschen. Im Gerät
  `HouseholdData.savedPrompts` (`useSavedPrompts`); ein ausgetretener Autor (`author_id` null) ist `''`.
- Offline ist die Liste vollständig lesbar; Anlegen, Bearbeiten und Löschen sind deaktiviert.
- Cache-Form unverändert: die Tabelle ist neu, ihre Zeilen tragen eine `id`, und ältere Geräte legen ganze Zeilen
  ab. Daher kein neuer `CACHE_VERSION`.

## Nachtrag Spec 0111 — Trainings ohne Netz (ADR-0024)

- `workouts` ist eine Haushaltstabelle (`ID_TABLES`) mit Löschspur, über die RPCs geschrieben
  (`RPC_ONLY`, nicht in der Allowlist von `apply_changes`): `save_workout(p_household_id, p_workout,
p_restore)` antwortet `saved`, `stale` oder `deleted`, `delete_workout(p_household_id, p_id,
p_edited_at)` immer `deleted`. Beide `security invoker`, RLS prüft. Im Gerät
  `HouseholdData.workouts` (`useWorkouts`), Cache-Version 30.
- Jede Änderung an einem Training geht als ganzes Dokument mit einer Kennung vom Gerät über die
  Offline-Warteschlange (`saveWorkout`, `deleteWorkout`), auch online. Einträge desselben Trainings
  werden zusammengefasst; Löschen eines nie gesendeten Trainings entfernt beide Einträge.
- Konflikte: Zwei Geräte werden zusammengeführt (Nachtrag Spec 0223). Nur für Einträge ohne Basis
  gewinnt der zuletzt geänderte Stand als Ganzes (`edited_at` vom Gerät, gekappt auf `now()`). Ein
  Grabstein sperrt veraltete Speicher-Einträge, nur „Rückgängig“ (`p_restore`) legt wieder an.
- Ein dauerhaft abgelehnter Trainings-Eintrag wird nicht verworfen: Er bleibt markiert auf dem
  Gerät (`HouseholdData.workoutSync`, „Nicht gespeichert“), wird nicht erneut gesendet und zählt für
  die Abmelde-Warnung; eine neue Änderung ersetzt ihn, „Verwerfen“ entfernt ihn. Abgelehnte Einträge
  eines Haushalts, der nicht mehr im Cache ist, fallen weg. Laden- und Pack-Einträge verhalten sich
  wie bisher.
- Sport hat als eigene Adresse eigenen Speicher (ADR-0025): Trainings aus Sport warten in dessen
  Warteschlange.

## Nachtrag Spec 0223 — Gemeinsames Training zusammenführen (ADR-0024, Nachtrag 23.12.2026)

- Ein wartender Trainings-Eintrag trägt `base` (Stand vor der ersten wartenden Änderung, `null` = neu),
  `maybeSent` (gesendete Fassungen ohne Antwort) und `times` (wann das Gerät welche Stelle geändert hat).
  Ersetzt ein Eintrag einen anderen desselben Trainings, bleibt die älteste Basis. Eine Änderung während
  des Sendens ist `baseUnconfirmed`: Ihre Basis wird erst genannt, wenn der Server sie genau so
  gespeichert hat; sonst wird zuerst abgeglichen und zusammengeführt. Einträge ohne `base`
  (ältere Version) gehen nach der alten Regel raus.
- `save_workout` liest `base_edited_at` im Dokument: Nur der Stand mit genau diesem `edited_at` wird
  ersetzt, sonst `stale` ohne Schreiben. Dann: Abgleich (`pullFresh`), `mergeWorkouts` (core), erneut
  speichern, höchstens fünfmal; gelingt der Abgleich nicht, wartet der Eintrag (Nachtrag Spec 0228).
- Regeln: unabhängige Änderungen bleiben alle; derselbe Satz: der spätere ganz; geändert schlägt
  gelöscht (Satz, Route, Übung); das ganze Training gelöscht: gelöscht. Was nicht gilt, nennt ein Hinweis
  (`workoutMergedMessage`) auf dem Gerät, dessen Änderung ersetzt wurde. Auf dem anderen Gerät erkennt
  ihn der Pull am Vermerk `overrode` („Person Zeitpunkt“) an Satz, Route oder Übung.
- Cache-Form unverändert, keine neue Spalte, kein neuer Lesezugriff.

## Nachtrag Spec 0228 — Warteschlange hält nichts auf (ADR-0024)

- **Löschen ohne Antwort:** Ein gesendeter Lösch-Eintrag trägt `maybeArrived`, bis der Server antwortet.
  Nur dann bleibt ein „Rückgängig“ an seiner Stelle `restore`; ein nie gesendetes Löschen wird wie
  bisher zum einfachen Speichern.
- **Zurückgestellt:** Scheitert der Abgleich vor dem Zusammenführen dreimal hintereinander, überspringt
  das Senden dieses Training (`setAside`, nur im Speicher der App), alles andere geht weiter. Der Eintrag
  bleibt an seiner Stelle in der gespeicherten Warteschlange. Der nächste gelungene Abgleich sendet ihn
  erneut (`resumeSetAside`). Ohne Netz wartet weiter die ganze Warteschlange.
- **Nach dem Abmelden** gleicht die alte Engine nicht mehr ab und schreibt und löscht nichts im
  Gerätespeicher: Er kann schon der nächsten Person gehören, und ihre Anmeldung gälte für den Abgleich.

## Nachtrag Spec 0229 — Training und Termin gehören zusammen

- Ein geplantes Training steht am Tag seines Termins. Das hält die Datenbank, nicht das Gerät: Trigger an
  `meal_plan_entries.date` und `activity_series_exceptions` ziehen die geplanten Trainings mit, und
  `guard_workout` setzt den Tag, wenn ein Plan mit einem alten ankommt. Beides erhöht `edited_at` um eine
  Mikrosekunde: Wartende Änderungen anderer Geräte bekommen `stale` und führen zusammen. Gemachte
  Trainings behalten ihren Tag. Das Gerät, das den Termin verschiebt, sieht den neuen Tag nach dem Pull.
- Ein gelöschter Termin merkt sich die Ids seiner Trainings (`private.deletions`, Art `trainings`);
  „Rückgängig“ derselben Person legt ihn mit seiner Id wieder an und verknüpft sie.
- „Termin und Trainings entfernen“: erst der Termin (online), dann nach Antwort und Pull die Pläne über die
  Warteschlange, nur was noch geplant ist: `delete_planned_workout` prüft es beim Löschen (`kept` = schon
  gemacht, bleibt). Scheitert der Pull oder bricht es ab, bleiben Pläne ohne Termin stehen.
- „Rückgängig“ ohne bekannte Basis: Gemachtes auf dem Server bleibt gemacht.
- `deleted` auf einen Eintrag, dessen Basis geplant und dessen Stand gemacht ist: Das Gerät speichert mit
  `p_restore` erneut (ohne Netz Trainiertes bleibt).
- Ohne Netz lässt sich ein Training ohne Termin anlegen; der Termin kommt später über „Termin wählen“.

## Nachtrag Spec 0148 — Trainingsbuch

- Ein Training ist nur noch `planned` oder `done`; das Gerät setzt `status` bei jeder Änderung aus
  dem Inhalt (`settleStatus` in core). `started_at` ist gelöscht, Soll-Felder und `restS` entfallen,
  Satz und Übung tragen eine `note` (1–500 Zeichen). `save_workout` und `guard_workout` prüfen das;
  Schreiben, Konflikte und Löschen blieben wie in Spec 0111 (ADR-0024). Cache-Version 43.
- Ältere Warteschlangen-Einträge mit `status: 'running'` und `startedAt` liest `WorkoutSchema`
  als Training mit Status aus dem Inhalt und ohne Startzeit; ein unbekannter Status wird abgelehnt.
- „Für Nadja kopieren“ (`copyTraining` mit `memberId`) legt die Kopie als Dokument der anderen
  Person über dieselbe Warteschlange an; „Übung hinzufügen“ im gemeinsamen Training schreibt je
  Person ein Dokument.

## Nachtrag Spec 0146 — Angepinnte Prompts

- `saved_prompt_pins` ist eine Tabelle je Mitglied (`COMPOSITE_TABLES`, Kennung `prompt_id:member_id`) mit
  Löschspur; geschrieben nur über `set_saved_prompt_pin` (`RPC_ONLY`, `security invoker`, die RLS entscheidet).
  Die RLS lässt jede Person nur ihre eigenen Zeilen lesen, einfügen und löschen; `sync_pull` liefert also nur die
  eigenen Pins. Im Gerät `SavedPrompt.pins` (Mitglied → `created_at`).
- Löschen eines Prompts nimmt seine Pins mit (`on delete cascade`, `CASCADE_CHILDREN`): der Diff sendet nur den
  Prompt. Die Löschspur eines Pins ist für den ganzen Haushalt lesbar, enthält aber nur die beiden Kennungen.
- `sync_pull` wurde nicht neu geschrieben: die Migration hängt die Tabelle an die gerade gültige Fassung an
  (Spec 0146, Entscheidung 8), damit parallele Zweige ihre Tabellen behalten.
- Offline: lesbar; „Anpinnen“ ist deaktiviert. Cache-Form: neue Tabelle, kein neuer `CACHE_VERSION`.

## Nachtrag Spec 0188 — Abgleich bleibt nicht hängen

- Jede Stufe eines Pulls hat eine Frist von 30 s (`PULL_STAGE_LIMIT_MS`): die Antwort des Servers
  und das Schreiben auf dem Gerät (IndexedDB). Reißt eine Stufe sie, gilt der Pull als
  fehlgeschlagen und der nächste Auslöser startet neu. Eine späte Antwort wird nie angewendet, der
  Cursor rückt nicht vor.
- Server zu langsam: wie eine Zeitüberschreitung (Status „offline“, bis ein Pull gelingt). Nur der
  Gerätespeicher hängt: Der Stand ist im Speicher angewendet. Der nächste Pull schreibt alle
  Haushalte neu, Schreiben bleibt möglich.
- Jeder RPC-Aufruf endet nach 15 s, auch wenn seine Anfrage nie startet (supabase-js wartet vor dem
  `fetch` auf die Sitzung). Sein Signal ist dann abgebrochen, er wird nie später gesendet.

## Nachtrag Spec 0192 — Fenster am letzten Pull, ehrliche Zustände

- Jede Delta-Abfrage überlappt weiter um das Sicherheitsfenster, gemessen aber am späteren von
  Tabellen-Cursor und `serverTime` des letzten Pulls: `since = max(Cursor, pulledAt) − 2 min`.
  Was der letzte Pull nicht sehen konnte, committet nach seinem Snapshot; dessen `updated_at`
  liegt also nach `serverTime − 2 min` (keine Transaktion länger als 2 min, wie bisher). Vorher
  lieferte eine ruhige Tabelle bei jedem Pull ihre letzten zwei Minuten erneut (bei Sammel-Inserts
  wie den Starter-Katalogen: alles). Der Horizont der Grabsteine bleibt am Cursor.
- `lastSyncedAt` steht in `meta` und überlebt den Neustart (keine neue Cache-Version).
- Ein Pull mit Netzfehler bei „online“ gemeldetem Browser wird nach 1, 2, 5, 10, dann alle 30 s
  wiederholt; `syncNow` („Erneut versuchen“, „Jetzt abgleichen“) läuft auch nach so einem Fehler.
- `commitHeld`: ein Fenster wartet auf die Antwort; ein Netzfehler nimmt die Änderung sofort zurück
  (wie eine Ablehnung, ohne Toast). Kam sie doch an, bringt sie der nächste Pull.
- `SyncState.unsent` zählt die wartenden Offline-Änderungen (Zeile unter dem Offline-Banner).
- Die Annahme „keine Transaktion länger als 2 min“ trägt das Fenster jetzt allein. Sie gilt auch
  für Server-Schreiber (Cron, Edge Functions, `service_role`): lange Läufe in kurze Transaktionen
  teilen.

## Nachtrag Spec 0222 — Konto löschen

- Nur online, nie über die Warteschlange. Reihenfolge der App: erst abgleichen, dann die selbst
  begonnenen KI-Chats in Haushalten mit anderen (`ai-agent` `delete`), dann die Haushalte ohne andere
  Mitglieder wie bei „Haushalt löschen“, zuletzt `delete_account` (für `auth.uid()`; die mitgeschickte ID wird nur verglichen).
  Vor jeder Anfrage prüft die App, ob Sitzung und Person noch dieselben sind; sonst hört sie auf.
- `delete_account` lehnt mit `household_remaining` oder `ai_chats_remaining` ab, solange davon etwas
  übrig ist. Sonst löscht es in einer Transaktion Trainings, Körperdaten, eigene Ziele, das eigene
  „Rückgängig“ und Einladungen an die eigene Adresse, beendet die Mitgliedschaften (`remove_member`)
  und löscht `auth.users`; das Profil geht per Kaskade. Andere Geräte des Haushalts erfahren es über
  Löschprotokoll und `updated_at` wie bei einem Austritt.
- Eine neue Tabelle mit Personenbezug gehört in die Tabelle „Daten“ der Spec 0222 und in
  `supabase/tests/delete_account.test.sql`; der Test schlägt sonst fehl.
