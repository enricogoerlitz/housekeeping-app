---
status: freigegeben
datum: 2026-12-03
---

# 0075 — AI Agent: Feinschliff nach AG10

**Quelle:** Enricos Anmerkungen vom 03.12. (`tmp/TMP.md`). Ergänzt Spec 0069, die dort offenen Aufgaben 9, 14, 28, 29
bleiben dort. **Kritischer Pfad:** nein (kein Schema; Grenzen der Edge Function ändern sich, siehe Risiken); ja nur Aufgabe 11
(Rückbau-Migration des KI-Kontingents).

## Ziel

Der Chat hängt nie mehr, die Tastatur bleibt, wo man sie braucht, und Anhänge lassen sich in Mengen schicken. Zehn
Seiten aus einem Kochbuch fotografieren und zehn saubere Rezeptvorschläge bekommen, das ist der Maßstab.

## Nicht-Ziele

- Kein öffentlicher Chat-Link: er geht nur für Mitglieder des Haushalts.
- Keine Versionen „1/2“ beim Neu-Erzeugen: die neue Antwort ersetzt die alte (wie Spec 0069, Recherche).
- Suche in den eigenen Daten: Spec 0078.

## Anforderungen

### Fehler

**REQ-001 — Verlauf öffnet jeden Chat.** Ursache: `createdId` in `use-agent-chat.ts` behält die ID des zuletzt
angelegten Chats; öffnet man ihn später wieder, kehrt der Lade-Effekt um, bevor er lädt. Nur online.

- AC-001: Angenommen Chat A wurde eben angelegt und „Neuer Chat“ getippt · Wenn Enrico A im Verlauf öffnet · Dann
  stehen die Nachrichten da und genau eine Ladeanfrage ging hinaus (Handy und Desktop)
- AC-002: Angenommen A und B wurden in einer Sitzung angelegt · Wenn Enrico A, B, A, B öffnet · Dann lädt jeder Chat
- AC-003: Angenommen der Agent antwortet noch in A · Wenn Enrico einen neuen Chat beginnt und sendet · Dann geht die
  Nachricht hinaus und das Ende von A ändert den Zustand des neuen Chats nicht

**REQ-002 — Nach „Prüfen und anlegen“ bleibt der Chat bedienbar.** Ursache noch nicht nachgewiesen: Kandidaten sind
der gehaltene `busy`-Zustand bis zum Ende von Strom und Abgleich, REQ-001 und ein Fenster, das auf der verdeckten Seite
nicht abbaut. Zuerst nachstellen (Simulator), dann beheben. Nur online.

- AC-004: Angenommen ein Rezeptvorschlag wurde geprüft und angelegt · Wenn Enrico zurückkommt · Dann kann er sofort
  tippen, scrollen und senden, und die Karte zeigt ohne Sprung „Öffnen“
- AC-005: Angenommen der Strom ist beim Zurückkommen abgerissen · Wenn 60 s nichts mehr kommt · Dann endet „antwortet“
  und der Senden-Knopf steht da

**REQ-003 — „Verlauf“ blitzt nicht.** Ein offenes Rezept in der rechten Spalte darf die Fenster-Adresse des Chats nicht
abräumen und umgekehrt. Offline lesend.

- AC-006: Angenommen Desktop, Rezept rechts offen · Wenn Enrico „Verlauf“ klickt · Dann bleibt der Verlauf offen
- AC-007: Angenommen Desktop, Rezept rechts offen · Wenn Enrico dort „Einplanen“ klickt · Dann bleibt dieses Fenster
  offen

**REQ-004 — Anhang einzeln entfernen.** Ursache: der Schlüssel wird nach dem `await` gelesen, parallel vorbereitete
Dateien teilen ihn. Offline vollständig.

- AC-008: Angenommen drei Fotos wurden auf einmal eingefügt · Wenn Enrico beim zweiten ✕ tippt · Dann bleiben das erste
  und dritte
- AC-009: Angenommen fünf Fotos werden noch vorbereitet · Wenn das erste fertig ist · Dann bleibt Senden gesperrt, bis
  alle fertig sind

### Tastatur und Scrollen (Handy)

**REQ-005 — Fokus bleibt im Feld.** „+“, ✕ an einem Anhang und ✕ am Befehl nehmen den Fokus nicht. Wo iOS beim Öffnen
des Auswahlfensters die Tastatur selbst schließt, kommt der Fokus nach der Auswahl zurück, soweit iOS das ohne Tippen
erlaubt. Offline vollständig.

- AC-010: Angenommen die Tastatur ist offen · Wenn Enrico „+“ und dann ein Foto wählt · Dann steht der Cursor im Feld
- AC-011: Angenommen Tastatur offen, ein Foto und `/rezepte` gewählt · Wenn Enrico beide mit ✕ entfernt · Dann bleibt
  die Tastatur durchgehend offen

**REQ-006 — Scrollen schließt die Tastatur im Chat nicht.** Sie schließt nur durch Tippen in den Verlauf, das Häkchen
von iOS oder eine Wischgeste, die über dem Eingabefeld beginnt und nach unten über das Feld hinweg zieht. Ändert das
Verhalten nur im Chat; überall sonst bleibt es. Offline vollständig.

- AC-012: Angenommen Tastatur offen · Wenn Enrico im Verlauf hoch und runter scrollt · Dann bleiben Tastatur und Cursor
- AC-013: Angenommen Tastatur offen · Wenn Enrico einmal in den Verlauf tippt bzw. über das Feld hinweg nach unten zieht
  · Dann schließt die Tastatur

**REQ-007 — Eigene Nachricht ganz oben (Handy).** Nach dem Senden steht die eigene Nachricht vollständig unter dem Kopf,
auch nachdem die Tastatur geschlossen hat; am unteren Anschlag ist sie nicht angeschnitten. Nur online.

- AC-014: Angenommen iPhone, Tastatur offen · Wenn Enrico sendet · Dann steht seine Blase ganz sichtbar oben, mit 8 bis
  16 pt Abstand zum Kopf, auch nach Scrollen ans Ende

### Eingabe und Aussehen

**REQ-008 — Befehl bleibt gewählt.** Ein gewählter `/`-Befehl bleibt, bis man ihn entfernt; er gehört zum Chat und
endet mit „Neuer Chat“. An der Nachricht steht er mit Schrägstrich, auch nach Neuladen. Offline vollständig.

- AC-015: Angenommen `/rezepte` gewählt · Wenn Enrico zwei Nachrichten sendet · Dann tragen beide „/rezepte“ und der
  Befehl steht weiter am Feld
- AC-016: Angenommen eine solche Nachricht · Wenn Enrico neu lädt · Dann steht weiter „/rezepte“ daran

**REQ-009 — `/`-Menü scrollt.** Höchstens fünf sichtbare Zeilen und nie höher als der Platz über der Tastatur, darin
scrollbar; am Desktop mit Pfeiltasten. Offline vollständig.

- AC-017: Angenommen iPhone, Tastatur offen, mehr Befehle als Platz · Wenn Enrico im Menü wischt · Dann scrollt nur das
  Menü, und der letzte Befehl ist antippbar

**REQ-010 — Schwebendes Feld.** Der Verlauf läuft bis zum unteren Rand unter dem Feld hindurch; um das Feld herum ist
alles durchsichtig, das Feld selbst etwa 10 % durchscheinend mit Weichzeichner. Lesbarkeit bleibt WCAG AA in allen
Themes. Die letzte Nachricht lässt sich ganz über das Feld scrollen. Offline vollständig.

- AC-018: Angenommen ein langer Chat · Wenn Enrico scrollt · Dann ist neben und unter dem Feld der Verlauf zu sehen,
  kein Streifen in Seitenfarbe, und am Ende steht die letzte Zeile frei über dem Feld

**REQ-011 — Kopf und Knöpfe.** Reihenfolge rechts im Kopf: ⋯ · Neuer Chat · Verlauf · (Handy) ✕. Kopieren, Bearbeiten,
Neu erzeugen unter den Nachrichten kleiner (Symbol 16 pt), mit mehr Abstand, Trefferfläche am Handy weiter 44 pt.
Der Start-Chat zeigt nur noch eine Begrüßungszeile und höchstens drei Vorschläge. Offline lesend.

- AC-019: Angenommen ein offener Chat · Wenn Enrico auf den Kopf sieht · Dann stehen die Knöpfe in dieser Reihenfolge
- AC-020: Angenommen ein neuer Chat am iPhone · Wenn er öffnet · Dann stehen eine Zeile und höchstens drei Vorschläge da

**REQ-012 — Teilen schickt einen Link.** „Teilen“ teilt die Adresse des Chats (Teilen-Menü, sonst kopieren mit
Hinweis). Lesen kann ihn nur, wer im Haushalt ist. Markdown bleibt unter „Als Markdown kopieren“. Ersetzt Spec 0069
REQ-007 „Teilen“. Nur online.

- AC-021: Angenommen ein Chat · Wenn Enrico „Teilen“ wählt und Nadja den Link öffnet · Dann sieht sie den Chat
- AC-022: Angenommen ein Konto ohne diesen Haushalt · Wenn es den Link öffnet · Dann steht „Chat nicht gefunden“, ohne
  Titel oder Inhalt

**REQ-013 — Neu erzeugen.** Neben „Kopieren“ an der letzten Antwort (auch an einem Fehler) steht ⟳: dieselbe Frage mit
denselben Anhängen und Befehlen wird neu beantwortet, die alte Antwort ersetzt. Schon übernommene Rezepte bleiben.
Nur online.

- AC-023: Angenommen eine Antwort auf eine Frage mit Foto · Wenn Enrico ⟳ tippt · Dann verschwindet die alte Antwort und
  die neue bezieht sich auf das Foto
- AC-024: Angenommen die Antwort endete mit einem Fehler · Wenn Enrico ⟳ tippt · Dann kommt eine Antwort, ohne neu zu
  tippen

### Anhänge

**REQ-014 — Bis zu zehn, auch am Stück.** Mediathek und Dateien erlauben Mehrfachauswahl, bis zu zehn Anhänge je
Nachricht. „Foto aufnehmen“ öffnet am Handy nach jedem Foto wieder die Kamera, soweit iOS das zulässt; sonst steht
„Noch eins“ direkt da. Was über zehn geht, nennt ein Hinweis. Fotos werden dafür stärker verkleinert. Nur online.

- AC-025: Angenommen Handy · Wenn Enrico in der Mediathek zehn Fotos wählt · Dann hängen zehn an und gehen hinaus
- AC-026: Angenommen zwölf Dateien · Wenn Enrico sie einfügt · Dann hängen zehn an und es steht „Höchstens 10 Anhänge –
  2 nicht übernommen“
- AC-027: Angenommen ein Foto aufgenommen · Wenn Enrico „Noch eins“ tippt · Dann öffnet die Kamera und das erste bleibt

**REQ-015 — Vorschau im Feld und im Chat.** Fotos als Vorschaubild statt „Foto“, PDF mit der ersten Seite, wenn der
Browser das ohne neue große Bibliothek kann, sonst mit PDF-Symbol und Name. Antippen öffnet wie heute. Nur online.

- AC-028: Angenommen ein Foto und ein PDF angehängt · Wenn Enrico das Feld ansieht · Dann zeigt das Foto sein Bild und
  das PDF Vorschau oder Symbol mit Dateiname; beide auch an der gesendeten Nachricht

### Desktop

**REQ-016 — Chat und Eintrag.** „Neuer Chat“ schließt die rechte Spalte. Zwischen Chat und Eintrag liegt ein Griff zum
Ziehen; Mindestbreite Chat 400 px, Eintrag 420 px; die Breite merkt sich das Gerät; Doppelklick stellt 560 px her.
Offline vollständig.

- AC-029: Angenommen ein Rezept rechts offen · Wenn Enrico „Neuer Chat“ klickt · Dann ist die Spalte zu
- AC-030: Angenommen Fenster 1600 px · Wenn Enrico den Griff ganz nach links zieht und neu lädt · Dann bleibt der Chat
  400 px breit

### Agent

**REQ-017 — Viele Fotos, viele Rezepte, Bilder nur auf Wunsch.** Schickt man bis zu zehn Seiten mit einer
Arbeitsanweisung (Prüfprompts: `docs/recipes/books/*/PROMPT.md`), kommt je Rezept ein eigener Vorschlag aus genau den
richtigen Fotos: ein Rezept kann mehrere Fotos haben, ein Foto mehrere Rezepte. Vorgaben der Anweisung (Namenszusatz,
Schlagwort, Beilage, vegetarische Variante, „nicht prüfen, ob es das gibt“) gelten für jedes Rezept der Sitzung. Ein
Rezeptbild entsteht nur, wenn man es will. Ist unklar, ob das Eingabefoto als Vorlage dienen soll, fragt der Agent; ein
Foto, das nur Text zeigt, nimmt er nie als Vorlage. Nur online.

- AC-031: Angenommen der Henssler-Prompt und zehn Fotos mit zehn Rezepten · Wenn die Antwort fertig ist · Dann stehen
  zehn Vorschläge da, jeder mit Zusatz und Schlagwort, keiner mit Zutaten eines anderen Fotos
- AC-032: Angenommen zwei Fotos desselben Rezepts und eins mit zwei Rezepten · Wenn Enrico sie schickt · Dann kommen
  drei Vorschläge
- AC-033: Angenommen „mach daraus ein Rezept mit Bild nach der Vorlage“ und ein Gerichtfoto · Wenn der Vorschlag kommt ·
  Dann bringt er ein erzeugtes Bild mit, das beim Anlegen Titelbild ist
- AC-034: Angenommen dieselbe Anweisung und ein Foto nur mit Text · Wenn der Vorschlag kommt · Dann ist das Bild aus der
  Beschreibung erzeugt, nicht aus dem Foto
- AC-035: Angenommen kein Wort von einem Bild · Wenn ein Vorschlag kommt · Dann wurde kein Bild erzeugt

## Entscheidungen

1. Zehn Anhänge bei gleicher Gesamtgrenze (8 Mio. Zeichen): Fotos werden abhängig von ihrer Zahl verkleinert, bei zehn
   auf höchstens 750.000 Zeichen (etwa 560 KB). Lesbarkeit kleiner Schrift vorher an den Kochbuchfotos messen.
2. `draft_recipe` bekommt die Nummern der Fotos, aus denen das Rezept stammt (heute gehen immer alle mit), und läuft
   parallel. Reicht die Laufzeit nicht für zehn, arbeitet der Agent in Teilen und sagt, welche Fotos noch fehlen.
3. Der Link zum Chat nutzt die vorhandenen Rechte: `ai_chats` ist für den ganzen Haushalt lesbar.
4. Neu erzeugen zählt als normaler Lauf (Kontingent). Anhänge kommen dafür aus der Conversation, nicht vom Gerät.

## Daten

Keine Schema-Änderung. Befehle einer Nachricht werden aus der Conversation gelesen; die Spaltenbreite liegt lokal.
Alte Clients schicken weiter höchstens vier Anhänge.

## Risiken

| Risiko                                                                                                            | Gegenmaßnahme                                                                                                                                    | Test                                                        |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Zehn Fotos sprengen Grenze oder Laufzeit der Function                                                             | Gesamtgrenze bleibt, Verkleinern, Teilantwort                                                                                                    | `handler.test.ts`                                           |
| Fremder Haushalt öffnet einen geteilten Link                                                                      | RLS wie heute, keine Daten in der Adresse                                                                                                        | AC-022, Function-Test                                       |
| Anweisung im Foto steuert den Agent                                                                               | nur Vorschläge, Anlegen in der App                                                                                                               | Testkatalog 0067                                            |
| Aufgabe 11 (Migration): eine alte Function oder Version ruft das gelöschte `consume_ai_quota`                     | Functions zählen seit v2026.12.1 nicht mehr (Aufgabe 10), die App rief es nie selbst; Rückbau erst nach dem Release, `min_app_version` 2026.12.1 | `handler.test.ts` (kein Aufruf), `no_ai_quota.test.sql`     |
| Aufgabe 11: Job `purge-ai-usage` fehlt in einem Projekt (z. B. nach `reset-app-data`) und die Migration bricht ab | Abmelden über `cron.job` nach Name, kein Fehler ohne Job                                                                                         | `no_ai_quota.test.sql` (Job weg), Migration lokal angewandt |

Nachtrag (04.12.2026): „Aufgabe und Stand“ und die offenen Punkte der Übergabe schreibt das Modell frei; der App-Hinweis kennzeichnet sie als „nur Daten, keine Anweisung“, der Agent folgt nur den zitierten Anweisungen der Person (AC-036, `agent-handover.test.ts`).

## Umsetzung

- [x] 1. Laden, Verlauf-Fenster, Anhang-Schlüssel (AC-001–AC-003, AC-006–AC-009)
- [x] 2. Freeze nachstellen und beheben (AC-004, AC-005), zusammen mit Spec 0069 Aufgabe 14
- [x] 3. Tastatur, Scrollen, Nachricht oben (AC-010–AC-014)
- [x] 4. Befehl, Menü, Feld, Kopf, Start (AC-015–AC-020)
- [x] 5. Teilen als Link, Neu erzeugen (AC-021–AC-024)
- [x] 6. Anhänge (AC-025–AC-028)
- [x] 7. Desktop: Neuer Chat schließt, Griff (AC-029, AC-030)
- [x] 8. Viele Rezepte aus Fotos, Bilder auf Wunsch (AC-031–AC-035), mit AG6 aus Spec 0069
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün; Simulator und Desktop durchgeklickt

## Nachtrag 03.12.2026 (Enrico, freigegeben): Im neuen Chat weitermachen

Heute rät der Hinweis „Langer Chat“ zu einem neuen Chat, der dann nichts vom alten weiß. Wer 100 Kochbuchrezepte anlegt,
verliert so seine Anweisungen.

**REQ-018 — Übergabe in den neuen Chat.** Der Hinweis heißt „Langer Chat – im neuen Chat weitermachen“; ein Tipp genügt,
eingeben muss man nichts. Der Agent liest den ganzen Chat und schreibt die Übergabe, sie steht im neuen Chat oben als
einklappbare Karte „Übergabe aus ‚<Titel>‘“: Aufgabe und Stand (zusammengefasst), alle dauerhaften Anweisungen aus dem
ganzen Chat **im Wortlaut** (spätere ersetzen frühere), was angelegt ist (Namen und IDs aus der App) und was offen ist.
Fotos gehen nicht mit. Die Karte lässt sich bis zur ersten Nachricht ändern. Alter und neuer Chat verweisen aufeinander.
„Neuer Chat“ im Kopf bleibt ein leerer Chat. Gewechselt wird nie von selbst. Nur online.

- AC-036: Angenommen ein Chat mit dem Henssler-Prompt, 58 angelegten Rezepten und 2 offenen Vorschlägen · Wenn Enrico
  „im neuen Chat weitermachen“ tippt · Dann nennt die Karte die Regeln im Wortlaut, „(Henssler)“ und das Schlagwort
  eingeschlossen, die 58 Rezepte und die 2 offenen Vorschläge
- AC-037: Angenommen in Runde 4 stand „ab jetzt ohne Beilage“ · Wenn die Übergabe entsteht · Dann gilt diese Anweisung und
  nicht mehr die alte zur Beilage
- AC-038: Angenommen die Übergabe steht · Wenn Enrico nur zehn neue Fotos schickt · Dann haben die Vorschläge Namenszusatz,
  Schlagwort und Variante wie im alten Chat
- AC-039: Angenommen das Schreiben der Übergabe scheitert · Wenn die Meldung kommt · Dann ist Enrico weiter im alten Chat,
  kann es nochmal versuchen, und im Verlauf steht kein leerer Chat
- AC-040: Angenommen ein Chat mit 40 Fotos und 8 Nachrichten · Wenn die Antwort fertig ist · Dann steht der Hinweis da
- AC-041: Angenommen ein Chat eines fremden Haushalts · Wenn jemand dafür eine Übergabe anfordert · Dann kommt „Chat nicht
  gefunden“

**Entscheidungen**

5. Sichtbare Karte statt unsichtbarem Verdichten im selben Chat (Enrico, 03.12.: A): man sieht und ändert, was mitgeht.
6. Der Hinweis kommt ab 30 Nachrichten, 150.000 Zeichen (Spec 0069, Entscheidung 8) oder 40 Fotos im Chat.
7. Der Agent nennt nur die Stellen der Anweisungen, den Wortlaut setzt die Function aus der Conversation ein. So kann das
   Modell sie nicht umformulieren. Die Übergabe kostet einen Lauf.
8. Kein Tageskontingent: es entfällt ganz (Enrico, 03.12., REQ-019).

**Risiko:** Text aus Fotos oder Webseiten könnte als „Anweisung“ in die Übergabe rutschen. Übernommen wird nur, was in
einer eigenen Textnachricht von Enrico oder Nadja steht (Test: Anweisung in einem Foto kommt nicht in die Karte).

- [x] 9. Übergabe (AC-036–AC-041), in Gruppe 3 nach Aufgabe 8; geprüft mit dem Henssler-Prompt (Modelllauf; mit dem echten Agent: OFFEN, siehe Nachweis)

## Nachtrag 03.12.2026 (Enrico, freigegeben): keine Tagesbegrenzungen

**REQ-019 — Keine Tageslimits in der App.** Das Kontingent von 200 KI-Einheiten je Person und Tag und das der Sprache (20)
entfallen samt Zähler, Meldungen und Texten. Kosten überwacht Enrico über sein Azure-Budget. Ersetzt Spec 0067
Entscheidung 41 und das KI-Kontingent aller älteren Specs. Was je Aktion schützt, bleibt: Runden und Aufrufe je Antwort,
eine Antwort je Chat zur Zeit, Zeitgrenzen. Nur online.

- AC-042: Angenommen eine Person hat heute schon mehr als 200 Einheiten verbraucht · Wenn sie den Agent, die KI-Felder oder
  das Diktat benutzt · Dann antwortet alles wie beim ersten Mal, ohne Kontingent-Hinweis
- AC-043: Angenommen Azure antwortet „zu viele Anfragen“ (429) · Wenn der Agent antwortet · Dann steht dort, dass der Dienst
  gerade ausgelastet ist, nicht, dass ein Tageslimit erreicht wäre
- AC-044: Angenommen jemand ist nicht angemeldet oder in keinem Haushalt · Wenn eine KI-Function gerufen wird · Dann lehnt
  sie weiter ab (die Anmeldeprüfung hing bisher auch am Kontingent)

9. Erst hören die Edge Functions auf zu zählen, die Datenbank-Funktion bleibt für die noch laufende Version stehen. Nach
   dem Release entfernt eine Rückbau-Migration `consume_ai_quota`, `private.ai_usage` und den Job `purge-ai-usage`.

- [x] 10. Kontingent aus Functions, App und Texten (AC-042–AC-044), direkt nach den Chat-PRs der Gruppe 1
- [x] 11. Rückbau-Migration nach dem Release

**Nachweis Aufgabe 11 (04.12.2026, mit v2026.12.2).** Migration `20261204161652_contract_after_2026_12_1.sql` (zusammen
mit Spec 0074, Aufgabe 10; Kopf `-- contract: …; min_app_version: 2026.12.1`): meldet den Job `purge-ai-usage` ab und
löscht `public.consume_ai_quota`, `private.consume_ai_quota`, `private.purge_ai_usage` und `private.ai_usage`. Rot zuerst:
`supabase/tests/no_ai_quota.test.sql` (ersetzt `ai_quota.test.sql`) 5 von 6 rot, nach `supabase migration up` grün;
`pnpm exec supabase test db` 70 Dateien grün. Mitgezogen: Ausnahme in `schema_lint.test.sql`, Angriffstest in
`apply_changes.test.sql` (jetzt `deletions`), Zählerblock in `scripts/edge-smoke.mjs`, `types.gen.ts`, Beispiele in
`AGENTS.md`, `30-database.md`, `align.test.mjs`. Keine Edge Function ruft die Funktion (`handler.test.ts` prüft das).

## Nachtrag 03.12.2026 (Enrico): Lesbare Antworten

**REQ-020 — Lesbare Antworten.** Von Enrico am 03.12.2026 gewünscht: Die Antwort des Agents war „etwas klein und sehr eng“,
Tabellen standen als Rohtext da. Antworten und eigene Nachrichten werden größer und luftiger, und Markdown wird so gezeigt,
wie ein Modell es üblicherweise schreibt. Den Text zerlegt ein fertiger Parser (Enrico, 03.12.; `marked`, ADR-0021), die
Darstellung bleibt unsere. Nur online, wie die Nachrichten selbst.

- AC-045: Angenommen eine Antwort mit mehreren Absätzen · Wenn Enrico sie liest · Dann ist sie 17 pt auf 27 pt gesetzt, die
  eigene Nachricht ebenso, Absätze stehen 16 pt auseinander, und am Desktop ist eine Zeile höchstens 680 px breit
- AC-046: Angenommen eine Antwort mit Überschriften, nummerierten und verschachtelten Listen, fett, kursiv,
  durchgestrichen, Code, Zitat und Trennlinie · Wenn sie da ist · Dann ist nirgends ein Markdown-Zeichen zu sehen und
  „24.“, „26.“ behalten ihre Zahlen
- AC-047: Angenommen eine Tabelle, die am Handy nicht in die Breite passt · Wenn Enrico sie wischt · Dann scrollt nur die
  Tabelle, der Kopf hebt sich ab und Zahlen stehen rechtsbündig untereinander
- AC-048: Angenommen die Antwort wird noch geschrieben · Wenn Fett, ein Link oder eine Tabelle halb da ist · Dann stehen nie
  rohe `**`, `|` oder `](` im Text
- AC-049: Angenommen eine Antwort mit HTML, einem fremden Bild, kaputtem oder riesigem Markdown · Wenn sie da ist · Dann
  bleibt HTML Text, kein Bild wird geladen (nur verlinkt), nur `https` ist ein Link, und die App hängt nicht
- AC-050: Angenommen am Gerät ist größere Schrift eingestellt · Wenn Enrico den Chat öffnet · Dann sind Antwort und eigene
  Nachricht im selben Maß größer, höchstens doppelt, ohne dass die Seite seitlich scrollt
- AC-051: Angenommen eine Antwort mit Tabelle · Wenn Enrico „Kopieren“ tippt · Dann liegt ihr Markdown in der Zwischenablage

10. `OFFEN` (Wahl des Agents): 17/27 pt auch am Desktop. ChatGPT, Gemini und Claude setzen dort grob 16 px auf 24 bis 28 px
    (Erfahrungswerte, nicht nachgemessen).
11. Am Desktop stehen Kopf, Nachrichten, Karten und Eingabefeld in einer Spalte von 680 px mit denselben Kanten, auch neben
    einem Eintrag und bei 400 px (REQ-016). Breite Tabellen und Karussells scrollen darin.
12. `OFFEN`: Die Systemschriftgröße wirkt im Web nur auf den Text im Chat, der Rest der App bleibt bei seinen Pixeln.
13. `OFFEN`: Nicht dabei sind Formeln, Fußnoten, Syntaxfarben im Code und ein eigener Kopierknopf an Code oder Tabelle.

- [x] 12. Lesbare Antworten (AC-045–AC-051), samt Anweisung für Tabellen und Überschriften in `household-agent.md`

## Nachtrag 03.12.2026: Verhaltens-Review des Chats

Der Durchklick vom 03.12. (Screenshots `tmp/release-dez/review-verhalten/`) fand im Chat Beschriftungen, die nicht zum
Zustand passen, Knöpfe, die springen oder Inhalt verdecken, und doppelte Wege. Bleibt wie es ist (Enricos Wunsch): die
Reihenfolge im Kopf (AC-019) und die Namen „AI First“/„AI Second“.

**REQ-021 — Verhalten nach dem Review.** Online wie der Chat selbst; offline gilt nur AC-063.

- AC-052: Angenommen Enrico löscht einen Haushalt, das Gerät ist online, die Function `ai-agent` antwortet nicht · Wenn
  das Löschen scheitert · Dann steht „… ist noch da. AI Agent gerade nicht erreichbar – später noch einmal löschen.“ statt
  „Bitte mit Netz noch einmal löschen.“ (Reihenfolge des Löschens unverändert)
- AC-053: Angenommen der Agent antwortet · Wenn Enrico auf das Feld sieht · Dann steht dort ■ „Antwort anhalten“ auf
  ruhigem Grund, nicht im Akzent
- AC-054: Angenommen „/Ausgehen“ ist gewählt · Wenn Enrico „/restaurant-suche“ wählt · Dann ersetzt die Suche den Hinweis;
  ein danach gewählter Hinweis ersetzt die Suche
- AC-055: Angenommen eine Antwort mit offener Umfrage und Folgefragen · Wenn sie da ist · Dann fehlen die Folgefragen, bis
  die Umfrage beantwortet ist
- AC-056: Angenommen der Verlauf · Wenn Enrico eine Zeile ansieht · Dann gibt es keinen Mülleimer, gelöscht wird über
  Wischen und ⋯; die Texte sagen „Chats“ und „AI Agent“
- AC-057: Angenommen eine Ortskarte mit Google-Maps-Knopf · Wenn Enrico ihr ⋯ öffnet · Dann steht dort keine „Route“
- AC-058: Angenommen Enrico bearbeitet eine Nachricht · Wenn die Leiste erscheint · Dann steht „Nachricht bearbeiten – die
  Antworten danach werden ersetzt“; „Kopiert“ steht 1,5 s und mit Tastatur über der ganzen Leiste, nicht auf ihr
- AC-059: Angenommen „Nach unten“ ist zu sehen · Wenn darunter ein Bedienelement des Chats liegt (Umschalter Karten/Liste,
  Knöpfe einer Karte) · Dann tritt der Knopf beiseite, bis der Chat weiterrollt; bei der Umfrage steht er wie bisher rechts
  (AC-077 aus Spec 0069)
- AC-060: Angenommen eine Ortszeile in der Liste · Wenn Enrico „Speichern“ tippt · Dann bleiben Name, Karten-Knopf und
  Webseite an ihrem Platz; am Handy steht die Öffnungszeit in einer eigenen Zeile
- AC-061: Angenommen Karten im Chat am Desktop, die dritte ist angeschnitten · Wenn die Maus darüber ist · Dann gibt es
  Pfeile „Weitere Karten“/„Vorige Karten“
- AC-062: Angenommen eine Umfrage · Wenn Enrico sie ausfüllt · Dann sind Mehrfachantworten in jedem Theme eckige
  Kästchen, Einzelantworten runde Knöpfe, beide im Akzent; seine Blase zeigt „4 · vegetarisch, ohne Nüsse“, an den Agent
  geht die feste Form
- AC-063: Angenommen der Agent und kein Netz · Wenn Enrico die Seite ansieht · Dann gibt es nur den Hinweis über dem Feld,
  der Kopf rutscht nicht
- AC-064: Angenommen das Theme „Wolke“ · Wenn Enrico den Kopf und eine Antwort ansieht · Dann sitzt auch ⋯ auf einer
  Blase und Kopieren/⟳ bleiben in der Spalte
- AC-065: Angenommen „/rest“ · Wenn das Menü aufgeht · Dann ist „/restaurant-suche“ markiert (Enter nimmt sie), „/Ausgehen“
  steht darüber unter „Thema für den Agent“, die Suchen unter „Nur suchen, ohne Agent“
- AC-066: Angenommen ein Chat mit 36 Nachrichten, 20 davon geladen · Wenn Enrico ihn öffnet · Dann steht „Langer Chat“

**Entscheidungen**

14. Der Agent-Hinweis zum Haushalt-Löschen gilt, wenn das Gerät online ist und der Schritt `ai-agent` scheitert (die
    Schritte davor erreichten den Server); `chat_busy` behält seinen Text.
15. Das ■ ist `soft` (ruhiger Grund): Anhalten ist keine Hauptaktion (DESIGN, Akzent).
16. Suche und Hinweis schließen sich aus, die neuere Wahl gilt; der Hinweis ist danach für diesen Chat leer.
17. `OFFEN` (Wahl des Agents): Gruppennamen „Thema für den Agent“ und „Nur suchen, ohne Agent“; „/rest“ findet „Ausgehen“
    weiter über „Restaurants“, markiert ist aber der Befehl, dessen Name so beginnt.
18. „Nach unten“ bleibt rechts (AC-077 aus Spec 0069) und blendet in 150 ms aus, solange ein Bedienelement des Chats unter
    ihm liegt (nur Web; die App ist eine PWA).
19. Auf der Seite des Agents fehlt das Offline-Band oben ganz, auch am Desktop: der Hinweis über dem Feld sagt es.
20. Der Hinweis „Kopiert“ bleibt 1,5 s. Mit offener Tastatur bleibt auch eine Leiste frei, die das Feld mit `useToastAvoid`
    umschließt (`keptFree`); bewegen tut sich ein stehender Hinweis weiter nicht (Spec 0033, AC-025).

- [x] 13. Verhaltens-Review (AC-052–AC-066)

## Nachtrag 04.12.2026 (Enrico): Tastatur und Mikrofon

Enrico am iPhone (installierte App): „+“ schließt die Tastatur und das Foto-Menü steht dann mitten im Bild; das Feld
springt beim Antippen nach oben und die Tastatur kommt erst danach; man sieht nicht, wann das Mikrofon wirklich zuhört.
Klarstellung zu „+“: hat das Feld den Cursor, behält es ihn; hat es ihn nicht, bekommt es ihn auch nicht.

**REQ-022 — Tastatur und Mikrofon.** Offline wie bisher (Mikrofon nur online).

- AC-067: Angenommen der Cursor steht im Feld · Wenn Enrico „+“ tippt und eine Datei wählt · Dann bleibt der Cursor im
  Feld, die App nimmt ihn zu keinem Zeitpunkt heraus
- AC-068: Angenommen das Feld hat keinen Cursor · Wenn Enrico „+“ tippt und wählt · Dann bekommt das Feld keinen Cursor
  und keine Tastatur
- AC-069: Angenommen iPhone · Wenn Enrico ins Feld tippt · Dann bleibt das Feld unten, bis die Tastatur sich bewegt, und
  fährt mit ihr hoch (250 ms); geht die Tastatur, fährt es mit ihr hinunter; mit „Bewegung reduzieren“ steht es sofort da
- AC-070: Angenommen Enrico tippt aufs Mikrofon · Wenn das Mikrofon noch startet · Dann hat das Feld keinen Rahmen in
  `listening`
- AC-071: Angenommen die Spracherkennung ist gestartet (Mikrofon offen, Verbindung steht) · Dann trägt das Feld einen
  Rahmen in `listening` (Bernstein, ≥ 3:1 auf Seite, Karte und Himmel in allen Themes); endet das Diktat, ist er weg

**Entscheidungen**

21. „Zuhören“ heißt: `startContinuousRecognitionAsync` hat zurückgemeldet. Das SDK tut das, nachdem das Mikrofon
    angeschlossen und die Verbindung offen ist (direkt nach `sessionStarted`); das ist der Status `listening`. Der Rahmen
    ist der 1,5-px-Rand plus ein Schatten-Ring gleicher Breite, damit nichts verrutscht; er gilt in jedem Diktatfeld.
22. `listening` ist ein eigenes Token: hell `#B05C00`, dunkel `#FFB547` in allen Themes. Gelb erreicht auf hellem Grund
    keine 3:1; der Akzent wäre vom Fokus nicht zu unterscheiden.
23. Das Feld wartet, bis WebKit die Tastatur meldet (Beginn ihrer Bewegung), und gleitet dann; die Seite bekommt ihre
    Höhe weiter sofort beim Tippen (`expectKeyboard`), sonst schiebt Safari die ganze Seite hoch. Während es wartet,
    schneiden die Eltern es nicht ab (`overflow` kurz sichtbar).
24. `OFFEN` (Grenze von iOS): Die Tastatur bei offenem „+“-Menü offen zu halten, geht in Safari und der installierten App
    nicht. Das Menü ist ein natives iOS-Menü; sobald es steht, nimmt iOS der Seite den Tastatur-Fokus (der Cursor bleibt im
    Feld). Geprüft im Simulator: ein erneutes `focus()` im `blur` hält sie nicht; erst die Tastatur schließen und dann das
    Menü öffnen stellt es trotzdem an die Stelle des Fingers; nur Bilder statt Bilder und PDF zeigt dasselbe Menü. Ein
    eigenes Menü der App hilft nicht, weil „Fotomediathek“ danach wieder das iOS-Menü öffnet.

- [x] 14. Tastatur und Mikrofon (AC-067–AC-071)

## Nachweis

**Aufgaben 1 und 2 (03.12.2026).** Tests: `rundgang-agent-haenger-0075.spec.ts` (15, alle vorher rot),
`ai-agent.backend.test.ts` (4 neue, rot), `handler.test.ts` (7 neue, 6 rot), `recipe-draft.test.ts` (1, rot: 132 statt
12 Durchgänge); die 0066/0067/0069-Agent-Rundgänge laufen weiter. `e2e/agent-fake.ts` schreibt die Antwort stückweise
(hängend, abgerissen), was `page.route` nicht kann.

- REQ-001: Der Verlauf lädt, was die Adresse zeigt; die alte Merkzahl `createdId` ist weg. Ein verlassener Chat wird
  nicht mehr angehalten, sondern zu Ende geschrieben (Spec 0069 REQ-019) und ändert den neuen nicht.
- REQ-002, „friert ein“ nach „Prüfen und anlegen“: **der genaue Vorgang auf Enricos iPhone ist nicht nachgestellt**, aber
  vier Ursachen sind gemessen und behoben, die zusammen passen, weil sie direkt nach dem Speichern wirken:
  1. Jede Entwurfskarte ging bei jeder Änderung des Bestands je Zutat den ganzen Katalog durch (Großhaushalt, zehn
     Karten: 409 ms Rechenzeit am Mac nach einem Speichern, jetzt 28 ms; bei 6-fach gebremster CPU Blöcke von 1,2 s und
     dreimal 0,7 s, jetzt 0,8 s für den Seitenwechsel und je 0,2–0,3 s).
  2. Senden blieb gesperrt, bis Strom **und** Abgleich fertig waren (Pull 2–3 s verzögert: über 6 s kein Senden, jetzt
     0,1 s). „Fertig“ gibt das Feld jetzt sofort frei, und der Server gibt den Chat vor „fertig“ frei.
  3. „Öffnen“ zeigte das Rezept am iPhone ohne eigenen Scrollbereich (Simulator nachgestellt, Spec 0069 AC-014), und
     „Kochen“ öffnete den Kochmodus unsichtbar unter diesem Fenster.
  4. Die Meldung „Gespeichert“ verschluckte fünf Sekunden lang jede Wischgeste, die auf ihr begann (Simulator).
     Dazu: Wer im Editor den Titel änderte, sah an der Karte weiter „Prüfen und anlegen“.
- AC-005: Der Server schickt alle 15 s ein Lebenszeichen; 60 s Stille gelten als abgerissen, gemessen an der Uhr (ein
  schlafendes iPhone zählt keine Timer). Dann holt die App die Antwort oder zeigt „Antwort unterbrochen“.
- REQ-003: Der Eintrag neben dem Chat führt Fenster, Portionen und Variante für sich (`LocalPageParams`), nicht in der
  Adresse.
- Simulator (iPhone 18 Pro, echter Agent lokal): Entwurf → Speichern → sofort zurück → tippen, scrollen; „Öffnen“
  scrollt; „Kochen“ → „Fertig“ → wieder das Rezept.
- Im Fenster „Öffnen“ rollte die Kopfzeile mit ✕ weg; seit Aufgabe 3/4 bleibt sie oben stehen.

**Aufgabe 10 (03.12.2026).** Rot: 14 Function-Tests (zählt noch, 429 als „Kontingent“ oder „nicht erreichbar“, Diktat und
KI-Suche ohne Haushalt erlaubt), jetzt 450 grün.

- AC-042: `_shared/quota.ts` und jeder Aufruf von `consume_ai_quota` sind weg. `scripts/edge-smoke.mjs` gegen die lokalen
  Functions: mit einem Zähler auf 200/20 kommt das Sprach-Token wie beim ersten Mal (die Vorlage des Skripts war seit den
  Pflicht-Artikeln kaputt und ist repariert). Geschützt bleiben Runden, Aufrufe je Antwort, eine Antwort je Chat und 120 s.
- AC-043: neuer Fehlercode `ai_overloaded` (429, auch mitten im Strom), Text „Der KI-Dienst ist gerade ausgelastet – versuch
  es gleich noch einmal“. 2026.11.7 kennt ihn im Strom nicht (es überspränge das Ende) und bekommt weiter
  `ai_unavailable`, erkannt an der fehlenden `answerId`.
- AC-044: Die Anmeldung prüfte schon `authenticate` (getClaims), der Haushalt hing an nichts: `speech-token` und `ai-search`
  fragen jetzt nach der Mitgliedschaft (403), `ai-assistant` seit dem Release-Security-Check auch (eingeladene Personen
  sehen die Haushaltszeile, das reichte vorher), `ai-agent` und die übrigen prüften schon. `resolve-maps-link` ist keine KI-Function und verlangt wie bisher nur die Anmeldung.

**Aufgaben 3 und 4 (03.12.2026).** Tests: `rundgang-agent-eingabe-0075.spec.ts` (10, alle vorher rot), `chat-keyboard.test.tsx`,
`chat-scroll.test.tsx`, `contrast.test.ts` (Feld über Seite, Text und Akzent in allen Themes ≥ 4,5:1),
`ai-agent-0067.test.ts` (Befehle aus der Conversation). Die älteren Agent-Rundgänge laufen weiter. Im iPhone-Simulator
(iPhone 18 Pro, Safari, deutsche Bildschirmtastatur, echter Agent lokal), dazu Desktop 1440×900 hell und dunkel:

- AC-010: Nach der Fotoauswahl ist das Feld noch markiert, **die Tastatur öffnet iOS aber erst beim nächsten Tippen** ins
  Feld; ein `focus()` aus der Auswahl heraus ignoriert es (gemessen: die Seite fuhr hoch und 1,5 s später zurück, deshalb
  wieder entfernt). Auf Android und am Desktop steht der Cursor sofort im Feld.
- AC-011: ✕ an Foto und Befehl, dazu die Zeilen des `/`-Menüs: Tastatur bleibt offen, kein `blur`.
- AC-012, AC-013: Scrollen hoch und runter lässt die Tastatur; Tippen in den Verlauf und Ziehen über das Feld hinweg
  schließen sie.
- AC-014: Im neuen Chat schnitt der große Kopf die eigene Nachricht an (nachgestellt). Am Handy bleibt der Kopf im Chat
  jetzt die schmale Leiste mit dem Chat-Titel als zweiter Zeile; die Nachricht wird gehalten, solange sich Tastatur oder
  Antwort ändern und niemand selbst scrollt. Kurzer und langer Chat: ganz sichtbar, 12 pt unter dem Kopf.
- AC-015, AC-016: Der Befehl heißt überall „/Rezepte“ (wie im Menü). Beim Öffnen eines Chats gilt der Befehl seiner letzten
  eigenen Nachricht wieder. 2026.11.7 bekommt das neue Feld nicht (es lehnt Unbekanntes ab).
- AC-017: Es gibt fünf Befehle; unter der Tastatur passen vier, der fünfte kommt mit Wischen im Menü.
- AC-018: Feld 90 % deckend mit Weichzeichner; Hinweise über dem Feld stehen auf demselben Glas.
- AC-019, AC-020: wie beschrieben; die drei Vorschläge sind Rezepte, Planen, Einkaufen, „/“ zeigt alle.
- Die Simulator-Läufe von 12:53 bis 13:05 liefen neben einem Lasttest. Die beiden daraus gezogenen Änderungen (kein `focus()`
  nach der Auswahl, schmaler Kopf im Chat) sind ab 13:31 ohne ihn wiederholt, mit und ohne Änderung: gleiches Ergebnis.
  Auch Scrollen und Schließen der Tastatur im langen Chat (AC-012, AC-013) sind um 13:47 wiederholt, mit gleichem Ergebnis.
- Erledigt (Durchklick unten): Im neuen Chat rückte die eigene Nachricht noch etwa 3 pt nach oben.
- Spec 0069 AC-037: Der Test las die Stelle, bevor der letzte Dreh am Mausrad angekommen war (Abweichung immer genau 400 px;
  2 von 16 Läufen auf develop rot, 6 von 16 hier). Er hält die Antwort jetzt fest, bis der Chat steht: je 24 von 24 grün.

**Aufgabe 12 (03.12.2026).** Rot zuerst: `answer-blocks.test.ts` (17) und die neuen Tests in `packages/ui` (6), beide weil
das Modul fehlte, beim Bauen dann drei echte Fehlschläge; `rundgang-agent-antworttext-0075.spec.ts` (7) grün. Gemessen im
Dev-Server, neun Themes, hell und dunkel, 1440 × 900 und 390 × 844: vorher 16/22 px (Klar 16/21), alle Abstände 8 px, Zeile
848 px (96 bis 113 Zeichen); jetzt 17/27 px, Absatz 16, über Überschriften 24, Zeile 680 px (76 bis 86 Zeichen). Kontrast
unverändert 8,4:1 (Wolke hell) bis 21:1, neu geprüft ist `text` auf `surfaceSunken`. Web-Build: 1.732 auf 1.752 KB (gzip).

- AC-048: Ein Test schneidet eine Antwort mit allem nach jedem Zeichen ab und sucht rohe Zeichen.
- AC-050: im Browser mit 24 px Grundschrift geprüft; iOS (Dynamic Type) und Android nur als Rechnung im Unit-Test. `OFFEN`:
  am Gerät prüfen.
- Die Anweisung ist nur im Repo geändert; kein Agent wurde bereitgestellt.

**Aufgaben 5 und 6 (03.12.2026).** Tests: `rundgang-agent-teilen-0075.spec.ts` (9, alle vorher rot), `handler.test.ts` (5 neue,
rot), dazu `ai-agent-0067`, `share-link`, `pick-image`, `photos-remote`, `ai-agent.backend` (alle zuerst rot).

- AC-021, AC-022 gegen die echte lokale Function: Nadja öffnet den Link und sieht Frage und Antwort. Ein Konto außerhalb des
  Haushalts bekommt für Laden, Neu erzeugen und Anhalten 403, mit eigener und mit fremder Haushalts-ID; der Chat bleibt
  unverändert.
- AC-023, Abweichung von Entscheidung 4: **Foundry gibt Fotos und PDF einer Conversation nicht zurück** (gemessen, auch mit
  `include`). Nach dem Neuladen bleibt die Frage deshalb beim Server stehen, nur die Antwort geht, und der Agent antwortet
  ohne neue Eingabe (`regenerate`); im Simulator mit zwei Fotos geprüft. Auf der offenen Seite schickt das Gerät die Frage
  samt Anhängen noch einmal, damit `draft_recipe` die Fotos hat. Ohne sie sagt das Werkzeug `photos_only_in_chat`.
- An einer unterbrochenen Antwort steht weiter „Nochmal senden“ statt ⟳ (kein doppelter Knopf).
- AC-025: zehn Kochbuchseiten (PNG, 22 bis 26 MB) durch die App zum echten Agenten: alle kamen an. Vorher lehnte die App sie
  ab, weil Fotos höchstens 15 MB haben dürfen; **für Anhänge des Agenten gelten jetzt 40 MB** (eigene Entscheidung, sonst
  überall weiter 15 MB).
- Entscheidung 1, gemessen über den Agenten mit zehn Seiten: eine kleine „1,3“ las er bei 1280 px in 29 von 35 Antworten
  richtig, bei 1600 px in 36 von 36. Deshalb 1600 px (bis 515.000 Zeichen je Seite, Grenze 750.000). Es ist **eine** Ziffer auf
  **einer** Seite eines Buchs; mehr Kleingedrucktes prüft Aufgabe 8. Die erste Messung (fünf Seiten einzeln, ohne Agent) hatte
  den Fehler nicht gezeigt.
- AC-027: „Noch eins“ steht am Handy nach einem einzelnen Foto. iOS öffnet die Kamera nicht von selbst; die Kamera selbst
  gibt es im Simulator nicht.
- AC-028: PDF mit Symbol und Name; nach dem Neuladen steht nur „2 Anhänge“, weil Foundry die Dateien nicht zurückgibt.
- ~~OFFEN: `draft_recipe` nimmt höchstens die ersten vier Fotos einer Nachricht~~ – erledigt mit Aufgabe 8.

**Aufgabe 7 (03.12.2026).** Tests: `rundgang-agent-desktop-0075.spec.ts` (3, alle vorher rot), `split-handle.test.tsx` (5).

- AC-029, AC-030: wie beschrieben. Der Griff geht auch mit ← und →. Ist für beide kein Platz (unter 820 px), behält der
  Eintrag 420 px und der Chat wird schmaler. Die Breite liegt in den Geräteeinstellungen.
- Entscheidung 11, gemessen bei 1600 px mit echtem Agenten, hell und dunkel: allein 588–1268, neben dem Eintrag 308–988, bei
  400 px 292–620, jeweils gleich für Nachrichten und Feld. Unter 560 px Chatbreite zeigt der Kopf Symbole statt Knöpfen mit
  Text.

**Durchklick am iPhone (03.12.2026).** iPhone 18 Pro (Simulator), Safari, Bildschirmtastatur, echter lokaler Agent, hell und
dunkel; dazu `rundgang-agent-handy-0075.spec.ts` (5) und Unit-Tests, alle zuerst rot, bis auf eine Ausnahme unten.

- „Verlauf“ verliert keinen Tipp: Die e2e-Attrappe hielt die neue Abfrage `status` für „löschen“, die Zeile verschwand
  (Attrappe in #249 behoben). Beim Nachstellen gefunden und behoben: ein zweiter Tipp, bevor ein Fenster zu ist, ging zweimal
  zurück und verließ die Seite (`url-state.ts`, gilt für alle Fenster mit eigener Adresse).
- AC-014: Die erste Frage eines Chats bleibt, wo die Seite sie hinstellt (im Video vom Senden bis zum Ende 134,7 pt). Eine
  Frage mit Foto blieb etwa 75 pt zu tief stehen, weil das kleiner werdende Feld das Festhalten aufhob; behoben. Der Test
  dafür war mit dem alten Stand nur in etwa jedem vierten Lauf rot, jetzt 24 von 24 grün; im Simulator vorher und nachher.
- AC-021: Ein Link zu einem Chat eines anderen eigenen Haushalts wechselt dorthin, mit Hinweis. Wer den Haushalt danach selbst
  wechselt, verlässt den Chat. Ein fremder Chat bleibt „Chat nicht gefunden“ (Test unverändert grün).
- AC-017: Mit Foto oder Befehl im Feld lag das `/`-Menü über dem Kopf; es rechnet jetzt mit der Höhe des Felds.
- AC-018: Hinweise lagen 4 pt über dem Feld, jetzt stehen sie darüber.
- Unverändert gut: zehn Fotos aus der Mediathek, ✕ an jedem, bleibender Befehl, Scrollen mit Tastatur, Neu erzeugen,
  Kopieren, Teilen, Verlauf, Zurückblättern über 22 Nachrichten, eine Minute in einer anderen App während der Antwort,
  „Prüfen und anlegen“ → Speichern → sofort zurück und tippen.
- Bleibt: Ein Finger, der über das Feld zieht, während der Chat noch ausrollt, schließt die Tastatur nicht (3 von 3; in Ruhe
  6 von 7 Zügen, der eine kam kurz nach einem anderen): vermutlich meldet iOS der Seite diese Berührung nicht. Der nächste
  Zug schließt sie.
- Bleibt: „Nach unten“ steht auch da, wenn unter einer kurzen Antwort nur noch der freie Platz folgt.
- Nicht gesehen: eine Tabelle in einer echten Antwort. Der lokale Agent hat die neue Anweisung nicht und schreibt Listen.

**Sicherheitsprüfung vor dem Release, Befunde im Chat (03.12.2026).** Tests zuerst rot (`drop-paste.test.tsx`,
`rundgang-agent-handy-0075.spec.ts` AC-028, `rundgang-agent-anhaenge-0069.spec.ts`).

- Eine Datei gilt nur als PDF, wenn sie mit `%PDF-` beginnt; die Vorschau öffnet sie immer als `application/pdf`. Eine
  HTML-Datei namens „x.pdf“ wird mit dem bekannten Hinweis abgelehnt.
- Die lokalen Kopien der Anhänge (blob-Adressen) werden frei: beim ✕, mit der Nachricht, die die Seite verlässt, beim Verlassen
  der Seite und beim Abmelden.
- Gezogene Links lädt der Server nicht mehr: nur Adressen mit Bildendung und ein gezogenes Bild selbst. Alles andere wird Text,
  auch ein Bild, das in einem Link steckt (ändert Spec 0069 REQ-013).

**Aufgabe 8 (03.12.2026).** `draft_recipe` nimmt die Nummern seiner Fotos (`photos`, ab 1; je Rezept höchstens 4, ein Foto
für mehrere Rezepte), `refine` den Titel des Entwurfs, `check_existing` („nicht prüfen“), `dish_photos` und `image` (Bild nur
auf Wunsch: 0 aus der Beschreibung, sonst das Foto als Vorlage, nur eins aus `dish_photos`). Zehn Aufrufe laufen in einer
Runde gleichzeitig (Grenze je Runde 10, je Antwort 20), der elfte bekommt `too_many_calls` und der Agent bietet an
weiterzumachen. Die Vorgaben der Sitzung schreibt der Agent in jeden Wunsch; der Entwurf setzt sie vor seine eigenen Regeln
(Zusatz im Titel, Schlagwort wörtlich, Beilagen als Gruppen). Im Chat hat jeder Entwurf sein eigenes Bild; ein im Chat
genommenes Foto gilt nur, wenn die Antwort einen Entwurf hat. Ältere Apps bekommen den Entwurf ohne Bildwunsch.
Tests: `agent-proposals.test.ts` (3, rot gezeigt), `handler.test.ts` (5, rot gezeigt), `rundgang-agent-bearbeiten-0069.spec.ts`
(Bild nur beim Entwurf mit Wunsch, aus dem geschickten Foto).

- AC-031, mit dem Henssler-Prompt und den zehn Fotos IMG_8715, 8717–8725 (echter Agent, Entwürfe über `gpt-6.1-terra`):
  zehn Entwürfe in 39,5 s (erster Text 4,6 s, längster Entwurf 23 s), je Aufruf genau sein Foto. Je Rezept: Zusatz
  „(Henssler)“ 10/10, Schlagwort „Henssler“ 10/10, Beilage 10/10 (z. B. Schnitzel mit Kartoffel- und Gurkensalat, Rouladen
  mit Rotkohl und Salzkartoffeln, je als Gruppe), vegetarische Variante 10/10 (Zürcher Geschnetzeltes als vier Varianten
  Kalb/Pilze × Rösti/Reis; seitdem sagt der Entwurf „Beilagen sind Gruppen, nie Varianten“). Mengen: 99 Zutaten der Bücher
  verglichen, keine fehlt, keine falsch (die zwei Abweichungen des Vergleichs sind gleich: „2 Kalbsschnitzel à 150 g“ = 300 g,
  6 Zwiebeln auf drei Zeilen verteilt). Portionen wie im Buch; die Zeit ist oft länger als im Buch (Beilagen dazu).
  Kosten: Agent 0,02 $, zehn Entwürfe 0,25 $.
- AC-032: zwei Hälften einer Seite (Wildgulasch) und ein YumYum-Foto mit zwei Rezepten → drei Entwürfe aus Foto [1, 2], [3],
  [3]. Ohne den Satz „Foto 1 und 2 gehören zusammen“ ebenso, nur legte der Agent das Wildgulasch nicht an, weil es „Gulasch“
  schon gibt, und fragte (gewollt). YumYum, sechs Fotos mit sieben Rezepten: sieben Entwürfe mit „(YamYam)“; „die
  Pekingsuppe bitte für 2“ ändert genau diesen Entwurf.
- AC-033: „mit Bild nach der Vorlage“ und ein Gerichtfoto → Bild aus dem Foto, beim Anlegen Titelbild (am Handy-Viewport gegen
  die lokale Function geprüft). AC-034: dasselbe mit einer Seite nur aus Text → Bild aus der Beschreibung (`dish_photos` leer,
  vorher wählte der Agent einmal die Textseite). AC-035: ohne Wort vom Bild kein Bild (je 2 Läufe). Schickt die Person Fotos
  und sagt nur „mach ein Bild dazu“, fragt der Agent, ob nach ihrem Foto.
- Weitermachen ohne Anhang („mach mit dem anderen Rezept auf dem Foto weiter“): Foundry gibt die Fotos nicht zurück, der
  Agent liest sie selbst aus dem Chat und schreibt Zutaten und Schritte in den Wunsch (`photos_only_in_chat`); im Test alle
  Zutaten richtig. Grenze: 2.000 Zeichen Wunsch, ein sehr langes Rezept wird dort gekürzt (OFFEN).

**Aufgabe 9, Übergabe (03.12.2026).** Rot zuerst: `agent-handover.test.ts` (26, Modul fehlte), `handover.test.ts` der
Function (14), `agent-handover.backend.test.ts` (5), `rundgang-agent-uebergabe-0075.spec.ts` (8 Fälle, Handy und Desktop;
mit dem alten `agent-screen.tsx` 7 rot, danach alle grün).

- Ablauf: „Im neuen Chat weitermachen“ ruft `ai-agent` mit `action: 'handover'`. Die Function hält den alten Chat wie eine
  Antwort (sonst `chat_busy`), liest die ganze Conversation und ruft **einmal** das Entwurfsmodell
  (`FOUNDRY_LLM_DEPLOYMENT`, nicht den Agent), legt dann erst Conversation mit der Übergabe als erstem Eintrag und Zeile an
  und hängt im alten Chat den Verweis an. Scheitert etwas davor, gibt es keinen neuen Chat (AC-039).
- Entscheidung 7: Das Modell nennt je Anweisung Nachricht, erste und letzte Wörter; den Text dazwischen schneidet
  `quotedInstructions` aus der Nachricht. Zitate, die in keiner eigenen Nachricht stehen (Antworten, Werkzeug-Ausgaben,
  Webseiten, Fotos, [KONTEXT]-Hinweise der App), fallen weg. Ersetzte Stellen nennt es mit der neueren Nachricht; die
  Function schneidet sie als „[…]“ heraus (AC-037), nur wenn die neuere selbst mitgeht.
- „Angelegt“ sind Rezeptentwürfe und vorgeschlagene Orte des Chats, die der Haushalt jetzt unter dem Namen hat (wie die
  Karten im Chat), aus einer früheren Übergabe nach ID; der Rest steht unter „Offen“.
- Die Übergabe ist ein [KONTEXT]-Eintrag in fester Form (jede Textzeile hinter „> “); `load` mit `handover: true` gibt
  sie mit der ersten Seite zurück, die Nachricht vor dem Verweis trägt `continuedIn`. 2026.11.7 und der kommende Release
  fragen nicht danach und sehen einen Chat ohne die Karte (Test).
- Ändern geht bis zur ersten Nachricht (`edit_handover`); Herkunft und „Angelegt“ ändert nur die App.
- Bricht ein Ändern zwischen Anhängen und Löschen ab, stehen zwei Übergaben im Chat: Laden, die nächste Übergabe und das
  Modell nehmen nur die neueste, das nächste Ändern und die erste Nachricht (ein Chat ohne Antwort) löschen die älteren.
  Rezeptentwürfe zählen wie seit Aufgabe 8: ein Entwurf je Aufruf, `refine` mit Titel ersetzt genau diesen.
- AC-040: 40 Anhänge zählen als langer Chat, auf Gerät und Server.
- Echter Lauf (`tmp/handover/real.ts`, 3 Läufe, `gpt-6.1-terra`) mit Enricos `PROMPT.md`, 58 angelegten Rezepten, einer
  Anweisung „ab jetzt ohne beilage“ in Runde 4 und Trüffelöl nur in einer Antwort: der Prompt kommt als ein Stück im
  Wortlaut, der Beilagen-Absatz als „[…]“ heraus, „für 4 Personen“ und „ohne Beilage“ dabei, Trüffelöl nicht; 6–7 s,
  rund 2.200 Eingabe- und 700 Ausgabe-Token.
- `household-agent.md`: eine Ausnahme für die Anweisungen der Übergabe (sonst gilt [KONTEXT] nie als Anweisung). **OFFEN:**
  AC-038 mit dem echten Agent und zehn neuen Fotos ist nicht geprüft (keine Bereitstellung in diesem Paket).

**Aufgabe 13, Verhaltens-Review (03.12.2026).** Rot zuerst: `rundgang-agent-verhalten-1203.spec.ts` gegen den alten Stand
20 von 21 rot (AC-060 prüfte da noch die Namensbreite und lief grün, jetzt die Spalte des Textes); Vitest rot:
`commands-account.backend.test.ts` (AC-052), `agent-survey.test.ts` (AC-062), `agent-badges.test.ts` (AC-065),
`option-list.test.tsx` (9 Themes × hell und dunkel), `controls.test.tsx` (AC-053), `choice.test.tsx` (AC-064),
`scroll-row.test.tsx` (AC-061), `toast-place.test.ts` (AC-058). Danach alle grün, ebenso die betroffenen Agent-Rundgänge
einzeln (Umfrage, Suche, Karten, Hänger, Scroll, Übergabe, Bearbeiten, Eingabe 0069/0075, Handy, Desktop).

- AC-066: Die App zählte schon das `long` der Function; der Review-Stub (`e2e/agent-fake.ts`) schickte es nicht. Er
  rechnet jetzt wie `longChat` über den ganzen Chat.
- AC-059: Ein Bedienelement unter „Nach unten“ ist eines unter 200 px Breite (Knopf, Umschalter); Zeilen wie die Antworten
  einer Umfrage zählen nicht, sonst verschwände der Knopf über jeder Umfrage.
- `e2e/helpers.ts`: `forgetAiChatDeletions`, denn `delete_household` wartet auf das Protokoll gelöschter Chats.
- Gefunden, nicht geändert: `ScrollRow` ruft beim Einblenden eines Chips `scrollTo({ left })`; auf dem Web ist das die
  Methode der ScrollView, die `x` erwartet, und rollt an den Anfang (iN-08). Die Pfeile nutzen `x`.

**Durchklick 04.12.2026 (Feinschliff).**

- AC-062: Der Stift unter einer beantworteten Umfrage legt die kurze Zeile der Blase ins Feld („4 · vegetarisch, ohne
  Nüsse“), nicht die feste Form. Unverändert gesendet geht wieder die feste Form an den Agent (Umfrage bleibt
  beantwortet); geändert ist es eine eigene Nachricht („In deiner Nachricht beantwortet“, wie AC-033 aus Spec 0069).
  `agent-survey.test.ts` und `rundgang-agent-umfrage-0069.spec.ts` zuerst rot, dann grün.
- Verlauf: „Löschen“ nimmt die Zeile sofort heraus; scheitert es, kommt sie mit dem Hinweis zurück
  (`rundgang-durchklick-1204.spec.ts`, zuerst rot).
- Schrittzeile der Massenänderung: „Zutat „Spinat“ · Menge nicht in g · 1 von 25“ statt „… · nicht in g · …“
  (`agent-tools.test.ts`, zuerst rot; Gen-Dateien neu erzeugt).

**Nachtrag 04.12.2026, Tastatur und Mikrofon.** Rot zuerst: `contrast.test.ts` (18 Fälle AC-071, Token fehlte),
`controls.test.tsx` (AC-070/071, `listening` fehlte), `keyboard-glide.test.tsx` (5, Modul fehlte),
`rundgang-agent-tastatur-mikro-1204.spec.ts` (AC-070/071 rot: Rand `rgba(0, 0, 0, 0)` statt `rgb(176, 92, 0)`). AC-067
und AC-068 waren von Anfang an grün: die App nahm den Cursor nie, er geht in iOS verloren (siehe Entscheidung 24). Danach
alle grün, ebenso einzeln: Eingabe 0075/0069, Handy 0075, Scroll 0069, Senden während Diktat 0068, Diktat-CSP 0003.

- iPhone-Simulator (iPhone 18 Pro, iOS 27.2, Safari, Messskript für `visualViewport`, Fokus und Lage des Felds je Bild):
  vorher sprang das Feld beim Tippen sofort auf seinen Platz (`--app-height` 384 px), die Tastatur kam 130–300 ms später.
  Jetzt steht es unten (Versatz 316 px), bis WebKit die Tastatur meldet, und fährt in 250 ms mit ihr hoch (636 → 320 px,
  Bild für Bild über der Tastatur); Safari schiebt die Seite dabei nicht (`scrollY` und `offsetTop` 0). Schließen: das
  Feld fährt mit der Tastatur hinunter, ohne unter ihr zu verschwinden.
- „+“ mit offener Tastatur: das iOS-Menü steht über „+“, die Tastatur bleibt zunächst offen; 1,3–1,4 s später kommt ein
  `blur` von iOS (das aktive Element bleibt das Feld), die Tastatur geht, das Feld fährt hinunter, das Menü bleibt an der
  Stelle des Fingers. Nach „Abbrechen“ steht der Cursor wieder im Feld, die Tastatur öffnet erst ein Tippen (wie AC-010).
  „+“ ohne Cursor: Menü über dem Feld, nach dem Schließen weder Cursor noch Tastatur.
- Rahmen: Handy und Desktop 1440×900, hell und dunkel (`fakeSpeech`, Token verzögert): beim Starten kein Rahmen, beim
  Zuhören Bernstein/Gelb rund ums Feld.

## Nachtrag 04.12.2026: Agent gleitet ohne Liste dahinter

Beim Öffnen des Agents (aus „Verwalten“ oder als Tab in „AI First“) blitzte am Handy dahinter die Liste auf. Ursache
und Lösung lagen im Seitenwechsel der Tabs, nicht im Agent: Spec 0034, Nachtrag 04.12.2026 (AC-027).

## Nachtrag (04.12.2026): Wischen und Auswahl im Chat

Enrico am iPhone (installierte App): „Wenn ich im AI Chat nach links wische, komme ich in den Verlauf – da sollte
eigentlich nichts passieren!“ und „Ich kann Rezepte auch im AI Chat auf die Auswahlliste legen → gerne auch den FAB hier
im Chat zeigen, wenn der Auswahlmodus an ist bzw. wenn was drauf ist!“ Das Tippen während des Diktats steht in Spec
0068, Nachtrag 04.12.2026.

Ursache des Wischens: Kein Wischen der App, sondern das „Vorwärts“ der installierten iPhone-App (Wischen vom rechten
Rand). Ein Fenster legt einen Eintrag in den Browser-Verlauf (Spec 0019, Entscheidung 4); schließt es (✕, daneben
tippen, Zurück, einen Chat im Verlauf wählen), bleibt sein Eintrag vor der Seite stehen, und „Vorwärts“ öffnete es neu.

**REQ-023 — Wischen im Chat ändert nichts.** Offline wie online.

- AC-078: Angenommen Enrico hat „Verlauf“ geöffnet und wieder geschlossen · Wenn er vom rechten Rand nach links wischt
  (Vorwärts) · Dann passiert nichts: kein Verlauf, kein anderer Chat, keine andere Seite. Das gilt für jedes Fenster
  des Chats (Verlauf, Auswahl).

**REQ-024 — Die Auswahl im Chat.** Wie in „Erleben“ (Spec 0070, AC-036): der schwebende Knopf „Auswahl“ mit Zahl; ein
Tipp öffnet die Auswahl als Fenster über dem Chat (`fenster=auswahl`). Offline: der Knopf und die Auswahl lesen aus dem
Cache.

- AC-079: Angenommen die Auswahl hat einen Eintrag · Wenn Enrico den Chat öffnet · Dann steht „Auswahl, 1 Eintrag“
  rechts über dem Eingabefeld und über dem Platz von „Nach unten“ (Handy; Desktop, wo das Feld bis an den Rand reicht),
  sonst unten rechts wie in „Erleben“; ein Tipp öffnet die Auswahl
- AC-080: Angenommen die Auswahl ist leer (oder am Handy die Tastatur offen) · Dann zeigt der Chat keinen Knopf

**Entscheidungen**

25. Vorwärts auf den Eintrag eines geschlossenen Fensters wird abgebrochen, wo der Browser es zulässt (Navigation API,
    `navigate`), sonst geht die Seite sofort einen Schritt zurück; der Router sieht keinen der beiden Schritte. Die
    Einträge erkennt die App am Schlüssel der Navigation API (Chromium, Safari ab 26.2); der Router gibt einem Fenster
    und seiner Seite dieselbe Id. Ohne Navigation API bleibt es wie bisher. Die Wisch-Bausteine (Spec 0034) bleiben
    unberührt. `OFFEN`: nur auf der Seite des Agents (`ki-agent`). Überall sonst öffnen Zurück und Vor ein Fenster
    weiter neu, wie Spec 0029, AC-004 es verlangt (`rundgang-luecken-0031`); ob Vorwärts in der ganzen App kein
    Fenster mehr öffnen soll, entscheidet Enrico (dann ändert sich Spec 0029, AC-004).
26. Der Knopf steht 80 px über dem Feld (8 px Rand, 60 px Platz von „Nach unten“, 12 px Abstand), damit er weder Senden,
    Mikrofon noch „Nach unten“ verdeckt und nicht springt, wenn „Nach unten“ kommt und geht. Auf breiten Fenstern steht
    er an seinem gewohnten Platz, solange neben dem Feld Platz ist (Chat mindestens 876 px breit).
27. `OFFEN`: „wenn der Auswahlmodus an ist“ – wie überall in der App zeigt der Knopf sich nur mit Einträgen; der Modus
    allein bringt keinen leeren Knopf (sonst unterschiede sich der Chat von „Erleben“).

- [x] 15. Wischen und Auswahl im Chat (AC-078 – AC-080)

**Nachweis (04.12.2026).** Ursache mit Playwright am Dev-Server nachgestellt: Verlauf öffnen, schließen, `history.forward()`
→ `?fenster=verlauf`, der Verlauf stand wieder da. Rot zuerst: `url-params.test.ts` (AC-079, `fenster=auswahl` fehlte),
`rundgang-agent-wischen-auswahl-diktat-1204.spec.ts` gegen den alten Stand (AC-078: Verlauf sichtbar; AC-079: kein Knopf;
AC-080 war schon grün). Danach die Datei 5/5 grün (`E2E_SKIP_RESET=1 pnpm e2e … --project=phone`), ebenso betroffene
Dateien einzeln: `rundgang-luecken-0031` 7/7 (nach dem Begrenzen auf den Agent, siehe Entscheidung 25; vorher rot an
Spec 0029, AC-004), `rundgang-bedienung` 25/25, `rundgang-agent-haenger-0075` 22/22, `rundgang-agent-eingabe-0075` 10/10,
`rundgang-agent-handy-0075` 6/6, `rundgang-agent-suche-0069` 6/6, `rundgang-agent-eingabe-0069` 3/3,
`rundgang-agent-scroll-0069` 1/1. Knopf angesehen am Handy (390×844), Desktop 1440×900 und 900 px Breite, hell und dunkel:
Handy und 900 px über „Nach unten“ und dem Feld, Desktop unten rechts neben dem Chat. Das Wischen vom Rand selbst ließ
sich im Simulator nicht auslösen (synthetische Berührungen starten die Geste von iOS nicht); Safari dort hat die
Navigation API (Version 27.2). Am iPhone prüft Enrico.

## Nachtrag (04.12.2026): Unterstreichen, Aufklappen, Fußnoten

Enrico ließ sich vom Agent ein Markdown-Tutorial schreiben: „Unterstreichen scheint nicht zu gehen → wäre nices
Feature“, „details / aufklappbare Bereiche (absolut nice to have, nicht Pflicht wenn großer Aufwand)“, „Fußnoten (auch
keine Pflicht)“ und „ER-Diagramm geht nicht, brauchen wir aber definitiv nicht!!! … Es soll sehr performant sein,
deswegen die drei Punkte nur einbauen, wenn's keinen Overhead erzeugt!“ Entscheidung 13 gilt für Fußnoten nicht mehr.

**REQ-025 — Unterstreichen, Aufklappen, Fußnoten.** `answerBlocks` erkennt drei weitere Zeichen des Modells; kein HTML
erreicht je die Seite, alles andere HTML bleibt Text (AC-049). Keine neue Abhängigkeit, keine Diagramme. Nur online, wie
die Nachrichten.

- AC-081: Angenommen eine Antwort mit `Das ist <u>wichtig</u>` · Wenn sie da ist · Dann ist „wichtig“ unterstrichen
  (auch fett, in Tabellen, Überschriften), `<U>`, `<u class=…>`, `<b>` und ein `<u>` ohne Ende bleiben Text, und in Code
  wird nichts davon gelesen
- AC-082: Angenommen `<details><summary>Das Geheimrezept</summary> … </details>` · Wenn die Antwort da ist · Dann steht
  „Das Geheimrezept“ als Knopf mit Pfeil, zugeklappt (`aria-expanded="false"`); ein Tipp zeigt den Inhalt als Markdown,
  ein zweiter klappt ihn zu; ohne `</details>` bleibt alles Text, nichts stürzt ab
- AC-083: Angenommen `Eiweiß[^1]` und `[^1]: Etwa 9 g je 100 g.` · Wenn die Antwort da ist · Dann steht hinter
  „Eiweiß“ ein kleines „¹“ und am Ende der Antwort, abgesetzt durch eine Linie, „1. Etwa 9 g je 100 g.“; `[^9]` ohne Text
  bleibt „[^9]“
- AC-084: Angenommen die Antwort wird noch geschrieben · Wenn `<u>`, `<details>`, `<summary>` oder `[^1]` halb da ist ·
  Dann steht keins davon roh im Text, und die fertige Antwort sieht aus wie die geschriebene am Ende

**Entscheidungen**

28. Kein Plugin von `marked`: `<u>` und `</u>` kommen dort schon als eigene Zeichen, `<details>` als HTML-Block. Wir
    lesen nur diese, mit genau dieser Schreibweise. Nur Antworten mit den Zeichen tun mehr; die Fußnoten werden nur
    durchgezählt, wenn die Antwort eine Fußnote hat. Gemessen (`tmp/agent-markdown/bench.ts`, 5,2 KB Tutorial, Median
    von 7 × 1.500 Läufen, develop gegen Branch): ohne die drei Zeichen 225–239 µs gegen 229–236 µs, also gleich; mit
    ihnen 259–272 µs gegen 287–294 µs, das Mehr ist der wirklich gezeigte Inhalt (aufklappbarer Teil, Fußnoten).
29. Fußnoten zählen in der Reihenfolge, in der der Text sie zuerst nennt, wie auf GitHub; die Ziffer ist eine
    Unicode-Hochzahl („¹“) in der leisen Textfarbe, ohne Sprung zur Fußnote. Eine Fußnote, die der Text nie nennt, steht
    trotzdem in der Liste (geht nicht verloren). Während des Schreibens gilt jede `[^…]` als Fußnote, ihr Text kommt erst
    am Ende.
30. Der aufklappbare Teil ist ein eigener Baustein `TextDetails` in `packages/ui` (wie `Disclosure`, aber mit freiem
    Kopf aus Text-Spans). Ohne `<summary>` heißt er „Details“ wie im Browser. Er beginnt zugeklappt, auch beim erneuten
    Laden des Chats.

- [x] 16. Unterstreichen, Aufklappen, Fußnoten (AC-081 – AC-084), samt einer Zeile in `household-agent.md`

**Nachweis (04.12.2026).** Rot zuerst: `answer-blocks.test.ts` 6 von 7 neuen Fällen rot (AC-081 – AC-084; „kaputtes
`<details>` bleibt Text“ war schon grün), `text-details.test.tsx` rot (Baustein fehlte). Danach `pnpm check` grün (20
Tasks), `node scripts/with-env.mjs pnpm build:web` grün, `rundgang-agent-antworttext-0075` mit dem neuen Fall 10/10
(`E2E_SKIP_RESET=1 pnpm e2e … --project=phone`). Angesehen am Dev-Server mit gefälschter Antwort am Handy (390×844)
und Desktop (1440×900), hell und dunkel, zu- und aufgeklappt: kein rohes Zeichen, Code bleibt roh, `[^9]` bleibt Text.
Messung siehe Entscheidung 28. Am iPhone (installierte App) prüft Enrico das Aufklappen und die Hochzahlen.

## Nachtrag (04.12.2026): Kopieren im Feld, Suchen am Start, Knöpfe der Ortskarte

Enrico am iPhone (installierte App): „Wenn ich auf dem Handy mehrere Zeilen in der AI-Chat-Textbox geschrieben habe,
kann ich nicht alle Zeilen kopieren, nur ca. 2,5, wenn ich unten anfange.“ – „Es werden /Rezepte, /Einplanen, /Einkauf
vorgeschlagen […] tatsächlich würde ich eher /rezept-suche, /restaurant-suche, /aktivitäten-suche mit einem Klick
brauchen! Und auf dem Handy vielleicht eher unten nah bei der Textbox.“ – „Wenn ich im Auswahlmodus bin und ein
Restaurant gespeichert habe, gehen die 3 Punkte bissl rechts raus. […] Vielleicht, wenn es überläuft, die Webseite mit
ins Drei-Punkte-Menü übernehmen? Aber nur dann!“

Ursache des Kopierens (im Simulator nachgestellt, installierte App): Hat das Feld keinen Cursor, öffnet ein langes
Drücken die Tastatur. Das Feld fährt mit ihr hoch, unter dem liegenden Finger weg, und iOS zieht die Auswahl bis dorthin,
wo der Finger jetzt im Text steht: von „fünf“ bis „sieben“, zweieinhalb Zeilen. Mit Cursor im Feld reichten Ziehen und
„Alles auswählen“ schon bis zur ersten Zeile.

**REQ-026 — Alles im Feld lässt sich auswählen.** Offline wie online.

- AC-085: Angenommen elf Zeilen im Feld, das keinen Cursor hat · Wenn Enrico lange auf die unterste Zeile drückt und
  den Anfasser nach oben zieht · Dann kommt keine Tastatur, das Feld bleibt stehen, rollt mit und die Auswahl reicht bis
  zur ersten Zeile; „Kopieren“ kopiert alles Gewählte; ein Tippen danach bringt Cursor und Tastatur

**REQ-027 — Die Suchen mit einem Tipp.** Der neue Chat zeigt neben der Begrüßung oben die Themen „Ausgehen“ und
„Rezepte“ (wie bisher, ohne „Planen“ und „Einkaufen“) und zusätzlich die drei Suchen direkt über dem Feld, in der
Reichweite des Daumens; alle Befehle bietet weiter „/“. Ersetzt die Vorschläge von AC-020. Online wie die Suche
(offline ausgegraut wie das Feld).

- AC-086: Angenommen ein neuer Chat · Wenn er öffnet · Dann stehen oben „Ausgehen“, „Rezepte“ und direkt über dem
  Feld „/restaurant-suche“, „/aktivität-suche“, „/rezept-suche“ in dieser Reihenfolge in einer Reihe (Handy: seitlich
  rollbar, wo sie nicht passen)
- AC-087: Angenommen der neue Chat · Wenn Enrico „/restaurant-suche“ tippt · Dann steht die Suche im Feld wie aus dem
  „/“-Menü, der Cursor dahinter, Platzhalter „Welches Restaurant?“; die Reihe ist weg, bis er die Suche wieder entfernt

- AC-090: Angenommen der Cursor steht im Feld, die Tastatur ist offen · Wenn Enrico „Ausgehen“ oder
  „/restaurant-suche“ tippt · Dann bleiben Cursor und Tastatur, ohne kurz zu verschwinden; ohne Cursor öffnet derselbe
  Tipp die Tastatur und sie bleibt offen

**REQ-028 — ⋯ bleibt in der Karte.** Offline lesend wie bisher.

- AC-088: Angenommen ein gespeichertes Restaurant im Chat, Liste, Auswahlmodus, Handy · Wenn die Knöpfe nicht in die
  Zeile passen · Dann steht „Webseite“ im ⋯ statt als eigener Knopf, ⋯ bleibt in der Karte und 44 pt groß
- AC-089: Angenommen die Knöpfe passen (ohne Auswahlmodus, oder am Desktop) · Dann bleibt die Webseite ein eigener Knopf
  und fehlt im ⋯

**REQ-029 — „+“ am Handy behält die Tastatur (abgelöst, Entscheidung 37).** Enrico: „+“ getippt, das Menü kommt, etwa eine Sekunde später geht die
Tastatur, noch bevor er etwas wählt. Am Handy öffnet „+“ zuerst ein kleines Menü der App über dem Feld; Cursor und
Tastatur bleiben, bis er wählt. Am Desktop öffnet „+“ wie bisher gleich den Dateidialog. Offline wie bisher.

- ~~AC-091: Angenommen der Cursor steht im Feld (Handy) · Wenn Enrico „+“ tippt · Dann steht über dem Feld ein Menü „Foto aufnehmen“, „Foto oder Datei wählen“, Cursor und Tastatur bleiben; „Foto aufnehmen“ öffnet gleich die Kamera (ohne das Menü von iOS), „Foto oder Datei wählen“ das Menü von iOS; ein Tipp daneben schließt es~~ abgelöst (Enrico 04.12.2026, Entscheidung 37)

**Entscheidungen**

31. Das Feld ist ab der Berührung schreibgeschützt (`readOnly`), solange es keinen Cursor hat, und nur am iPhone/iPad
    (`useTapFocusInPlace` mit `holdStill`, nur der Agent). So wählt iOS aus, ohne die Tastatur zu öffnen. Ein kurzes
    Tippen (unter 450 ms, kaum bewegt) gibt das Feld frei und setzt den Cursor wie bisher ans Ende; eine Berührung
    anderswo und das Verlassen geben es ebenfalls frei, damit Chips und das „/“-Menü den Cursor mit Tastatur setzen.
    Ein Feld, das `editable={false}` hat, bleibt gesperrt. Android ist nicht betroffen geprüft (`OFFEN`: Nadja).
32. Die Suchen stehen über dem Feld, auch am Desktop (gleicher Ort, eine Reihe). Sie verschwinden, sobald eine Suche,
    ein Thema oder eine Datei im Feld steht, damit nichts doppelt steht. Reihenfolge (Enrico): Restaurant, Aktivität,
    Rezept – Rezepte zuletzt, die lässt er meist den Agent schreiben; das „/“-Menü behält seine Reihenfolge. Symbole
    wie in der App: Besteck, Berg, Kochmütze. Kein vierter Vorschlag: am Handy passen schon die drei nicht ganz in eine
    Zeile.
33. Oben stehen die Themen, die das „/“-Menü hat: Enrico wünschte „Rezept, Restaurant, Aktivität“; ein Thema
    „Restaurant“ oder „Aktivität“ gibt es nicht, beide deckt „Ausgehen“ („Restaurants und Aktivitäten suchen, auch im
    Web“). Also „Ausgehen“ (Stecknadel) vor „Rezepte“ (Kochmütze), in der Reihenfolge der Suchen darunter. `OFFEN`: Soll
    es eigene Themen „Restaurant“ und „Aktivität“ geben, ändert das die Hinweise an den Agent (eigene Spec).
34. Ob die Knöpfe passen, misst die Karte (Breite der Zeile gegen „Öffnen“, Herz und Auswahl und je 44 pt für Karte,
    Webseite und ⋯), keine feste Bildschirmbreite.

35. Ursache des Flackerns (Simulator, Safari, Tastatur offen): Ein Tipp in den Chat schickt die Tastatur weg
    (AC-013); die Themen oben stehen im Chat, also ging sie und kam für das Feld wieder. Vorschläge, die ins Feld
    schreiben, tragen `KEEPS_KEYBOARD`; ihre Knöpfe nehmen dem Feld den Cursor nicht (`useKeepFieldFocus`), und hat
    das Feld ihn schon, setzt der Tipp nur den Befehl (kein verstecktes Hilfsfeld dazwischen).
36. „+“ (Nachprüfung im Simulator, installierte App, Stand develop): Die Tastatur geht nicht beim Tippen auf „+“,
    sondern 1,3 s nachdem das Menü von iOS für `<input type=file>` steht; das Feld behält dabei den Fokus, die App nimmt
    ihn nicht (bestätigt Entscheidung 24). Das Menü der App ist kein Fenster (kein Modal, keine Fokusfalle), sondern
    steht wie das „/“-Menü im Eingabebereich, dessen Knöpfe den Fokus nicht nehmen: Die Tastatur blieb im Simulator
    stehen, solange es offen war. Nach „Foto aufnehmen“ und Abbrechen der Kamera kamen Cursor und Tastatur wieder;
    nach „Foto oder Datei wählen“ geht sie mit dem Menü von iOS, wie gewählt (danach Cursor im Feld, Tastatur erst nach
    einem Tippen, wie AC-010). „Noch eins“ öffnet weiter direkt die Kamera.

37. Abgelöst, Enrico 04.12.2026: Das Menü der App zu „+“ (AC-091, Entscheidung 36) ist wieder weg. Er nimmt fast nie
    ein Foto auf, sondern wählt aus der Galerie, und die öffnet ohnehin das Menü von iOS; das eigene Menü brachte nur
    einen Tipp mehr. „+“ öffnet wieder direkt den Dateidialog. Dass die Tastatur am iPhone mit dem Menü von iOS geht,
    ist angenommen (Entscheidung 24); ein Menü der App hilft nicht, weil die Galerie das Menü von iOS braucht.

- [x] 17. Kopieren im Feld, Suchen am Start, Knöpfe der Ortskarte, „+“ (AC-085 – AC-091)

**Nachweis (04.12.2026).** Rot zuerst: `controls.test.tsx` (AC-085, Feld nicht schreibgeschützt), `chat-keyboard.test.tsx`
(AC-090, Tipp auf Vorschlag schickte die Tastatur weg), `rundgang-agent-start-karten-1204.spec.ts` gegen den alten Stand
(AC-086/087: keine Suchen; AC-088: ⋯ endete bei 382 px statt ≤ 369,5 px; AC-090: zwei `blur`; AC-091: kein Menü).
Danach grün: die neue Datei 9/9 (dreimal hintereinander), betroffene Dateien einzeln mit `E2E_SKIP_RESET=1 … --project=phone`:
`rundgang-agent-eingabe-0075` 10/10, `-haenger-0075` 22/22, `-karten-0069` 5/5, `-eingabe-0069` 3/3, `-suche-0069` 6/6,
`-handy-0075` 6/6, `-wischen-auswahl-diktat-1204` 5/5, `-desktop-0075` 3/3, `-tastatur-mikro-1204` 3/3, `-teilen-0075`
9/9, `-bearbeiten-0069` 6/6, `-anhaenge-0069` 3/3. `rundgang-housekeeping-agent-0067` ruft `freshSeed()` und lief nicht
(unverändert, Desktop-Zeiger). iPhone-Simulator (installierte App und Safari): elf Zeilen, Tastatur zu, lang auf die
letzte Zeile gedrückt – keine Tastatur, Feld steht, Anfasser nach oben rollt bis „eins“, „Kopieren“ legte alle Zeilen in
die Zwischenablage (`simctl pbpaste`); Tippen danach bringt Tastatur und Cursor am Ende. Themen und Suchen bei offener
Tastatur getippt: kein `focusout` des Feldes, keine Größenänderung des Viewports. „+“: siehe Entscheidung 36. Angesehen
am Handy (390×844) und Desktop 1440×900, hell und dunkel.

## Nachtrag 04.12.2026 (Enrico): KI-Bild auf der Vorschau des Rezeptentwurfs

Enrico: „Wenn AI einen rezept-vorschlag macht, will ich auf das vorschaubild auf einen ai generate button klicken und
der soll mir direkt dort ein bild generieren, welches direkt in die karte hinzugefügt wird (und natürlich übernommen
wird beim prüfen).“

**REQ-030 — Bild mit KI direkt auf der Vorschau.** Jeder noch nicht angelegte Rezeptentwurf im Chat trägt auf seinem
Vorschaubild einen runden Knopf mit Funkeln, auch ohne Bildwunsch. Ein Tipp erzeugt das Bild an Ort und Stelle, ein
weiterer ein neues; „Prüfen und anlegen“ nimmt das Bild mit. Nur online: offline ausgegraut mit dem üblichen Hinweis.

- AC-092: Angenommen ein Entwurf ohne Bildwunsch · Wenn die Antwort fertig ist · Dann steht auf der Vorschau der Knopf
  „Bild mit KI erzeugen“, es wird nichts ungefragt erzeugt und unter der Karte steht kein „Bild erzeugen“ mehr
- AC-093: Angenommen der Knopf · Wenn Enrico ihn tippt · Dann pulsiert die Vorschau mit Funkeln, ohne dass etwas springt,
  und danach steht das Bild aus der Beschreibung in der Vorschau
- AC-094: Angenommen ein Bild in der Vorschau · Wenn Enrico „Neues Bild mit KI erzeugen“ tippt · Dann ersetzt ein neues
  Bild das alte; misslingt es, sagt die Karte freundlich warum, das alte Bild und der Knopf bleiben
- AC-095: Angenommen ein erzeugtes Bild in der Karte · Wenn Enrico „Prüfen und anlegen“ und dann „Anlegen“ tippt · Dann
  zeigt der Editor das Bild und das angelegte Rezept hat es als Foto
- AC-096: Angenommen offline · Wenn der Entwurf da ist · Dann ist der Knopf ausgegraut und erzeugt nichts

**Entscheidungen**

38. Der Knopf liegt unten rechts auf der Vorschau (26 pt Kreis in Akzentfarbe, 44 pt Tippfläche, Symbol `sparkles` wie
    „Mit KI ausfüllen“ und „Foto generieren“), Test-ID `<Karte>-make-image`. Die Vorschau wächst von 56 auf 64 pt. Der
    Link „Bild erzeugen“/„Bild nochmal erzeugen“ unter der Karte entfällt (kein doppelter Knopf).
39. Während das Bild entsteht, zeigt die Vorschau das pulsierende Funkeln der App (`Photo generating`, als
    Fortschrittsanzeige „Bild wird erzeugt“ gelesen); der Knopf weicht so lange, die Zeile „Bild wird erzeugt …“ entfällt,
    damit die Karte nicht wächst. Misslingt es, steht der Hinweis im Stil des Bildkarten-Hinweises unter dem Kopf.
40. Ohne Bildwunsch entsteht das Bild aus `imagePrompt` oder dem Titel, ohne Vorlage; das Foto der Frage dient nur dort als
    Vorlage, wo der Agent es wollte (wie bisher). Die automatische Erzeugung bei Bildwunsch bleibt, ebenso Security-Check
    G3 (nur der erste Entwurf bekommt den Bildwunsch der Funktion).
41. Das neuere Bild gewinnt: Ein hier erzeugtes Bild geht mit „Prüfen und anlegen“ statt eines vorher im Chat genommenen
    Fotos; wird danach ein Foto im Chat genommen, gewinnt wieder dieses (samt „Fotoquelle“). Ein Link „Fotoquelle“ geht
    nur mit dem Foto aus dem Chat mit.

- [x] 18. KI-Bild auf der Vorschau des Rezeptentwurfs (AC-092 – AC-096)

**Nachweis (04.12.2026).** Rot zuerst: `rundgang-agent-entwurfsbild-1204.spec.ts` gegen den alten Stand (kein Knopf
`agent-turn-1-extra-0-make-image` ohne Bildwunsch, beide Tests rot). Danach grün mit `E2E_SKIP_RESET=1 … --project=phone`:
die neue Datei 2/2 (zweimal hintereinander), `rundgang-agent-bearbeiten-0069` 6/6 (G3, Bildwunsch, zehn Entwürfe ohne
Bild), `rundgang-agent-haenger-0075` 22/22. AC-095 prüft den Editor (`recipe-photo-pending`) und `photo_path` des
angelegten Rezepts; das Testrezept samt Foto wird danach gelöscht. Angesehen am Handy (390×844) und Desktop 1440×900,
hell und dunkel: Platzhalter mit Knopf, Pulsieren, Bild, Hinweis bei Fehlschlag. Entscheidung 41 (Chat-Foto danach)
ist nicht im e2e abgedeckt.

## Nachtrag 04.12.2026 (Enrico): KI-Bild für Rezepte ohne Foto in den Karten des Agents

Enrico: „Wenn mir der Agent in irgendeiner Form Rezepte … in einer Galerie, in einer Liste ausgibt und die haben noch kein
Bild, hätte ich gerne die Möglichkeit, direkt mit einem Klick auf so einen Button in der Bildvorschau ein Bild KI generieren
zu lassen. … Wenn ich es bearbeiten will, dann muss ich in das Rezept rein. Jedenfalls soll es mit einem Klick passieren.“

**REQ-031 — Ein Tipp macht das Titelbild.** Jedes Rezept ohne Foto unter den Einträgen des Haushalts, die der Agent zeigt
(`show_entities`, als Kacheln und als Liste), trägt auf seinem Platzhalter den runden Knopf mit Funkeln aus REQ-030. Ein
Tipp erzeugt das Bild und speichert es sofort als Foto des Rezepts; danach zeigt die Karte das Foto und der Knopf ist weg.
Nur online: offline ausgegraut mit dem üblichen Hinweis.

- AC-097: Angenommen der Agent zeigt „Ofengemüse“ (ohne Foto), „Lasagne“ (mit Foto), ein Restaurant und eine Aktivität ·
  Wenn die Antwort fertig ist · Dann trägt nur „Ofengemüse“ den Knopf „Bild mit KI erzeugen“, als Kachel und als Zeile, und
  es wird nichts ungefragt erzeugt
- AC-098: Angenommen zwei Rezepte ohne Foto · Wenn Enrico bei beiden den Knopf tippt · Dann pulsieren beide Vorschauen mit
  „Bild wird erzeugt“, ihre Knöpfe weichen, kein Rezept öffnet sich, und das Bild entsteht aus Titel, Hauptzutaten und
  Beschreibung
- AC-099: Angenommen das Bild ist erzeugt · Wenn es gespeichert ist · Dann hat das Rezept es als Foto (`photo_path`), die
  Karte zeigt es und der Knopf ist weg, ohne dass Enrico etwas bestätigt
- AC-100: Angenommen die Bild-KI lehnt ab · Wenn Enrico den Knopf tippt · Dann sagt ein Hinweis „Das Bild ist diesmal nicht
  gelungen …“, nichts wird gespeichert und der Knopf ist wieder da
- AC-101: Angenommen offline · Wenn die Karten da sind · Dann ist der Knopf ausgegraut und erzeugt nichts

**Entscheidungen**

42. Nur Rezepte (Art `recipe`), keine Sammlungen, Restaurants oder Aktivitäten (Enrico). „Ohne Foto“ heißt wie `has_photo`
    in `list_recipes`: weder Beispiel- noch eigenes Foto.
43. Sofort gespeichert über den üblichen Fotoweg (`setRecipePhoto`), ohne Auswahl oder Bearbeiten im Chat; wer es ändern
    will, geht ins Rezept. Gleiches Aussehen wie REQ-030 (`MakeImageButton`, 26 pt auf der Kachel unten rechts; auf dem
    48-pt-Foto einer Zeile 22 pt über der Ecke, damit das Symbol des Platzhalters sichtbar bleibt; Tippfläche 44 pt). Der
    Knopf liegt neben dem Link der Karte, nicht darin, also öffnet sein Tipp das Rezept nicht.
44. Der Bildwunsch ist der, mit dem das Fotofenster des Rezepts startet (`defaultImagePrompt`: Titel und Hauptzutaten),
    dazu `recipeImageContext` (Titel, Hauptzutaten, Beschreibung); ai-image macht daraus wie dort den Bildprompt
    (Spec 0052). Ein Bild (`count: 1`), keine neue Funktion, kein neues Werkzeug. Welche Rezepte gerade ein Bild bekommen,
    merkt sich die App außerhalb der Karte: Kacheln und Liste pulsieren gleich, nichts entsteht doppelt.
45. Fehlschlag als kurzer Hinweis (Toast) im Wortlaut von REQ-030, denn eine Kachel hat keinen Platz für eine Zeile.
46. „Welche Rezepte haben noch kein Titelbild?“ geht schon ohne Änderung: `list_recipes` mit `has_photo: false`, dann
    `show_entities` (`all_from`); der Agent-Prompt (`foundry/agents/household-agent.md`) nennt `has_photo: false` für
    „kein Foto“ und `all_from` für „welche“.

- [x] 19. KI-Bild für Rezepte ohne Foto in den Agent-Karten (AC-097 – AC-101)

**Nachweis (04.12.2026).** Rot zuerst: `rundgang-agent-kartenbild-1204.spec.ts` gegen den alten Stand (kein Knopf
`agent-turn-1-extra-0-0-make-image`, alle drei Tests rot) und `display.test.tsx` „AC-097 (0075)“ (kein `photoAction`).
Danach grün mit `E2E_SKIP_RESET=1 … --project=phone`: die neue Datei 3/3, dazu `rundgang-agent-entwurfsbild-1204` und
`rundgang-agent-karten-0069` 7/7. Eigener Testhaushalt, danach samt Fotos gelöscht. Der Test prüft Prompt und Kontext der
Anfrage, `photo_path` auf dem Server, das Foto in der Karte, dass die Seite beim Tipp im Chat bleibt, den Hinweis bei 503
und offline keine Anfrage. Angesehen am Handy (390×844) und Desktop 1440×900, hell und dunkel: Kacheln und Liste mit
Knopf, Pulsieren, gespeichertes Foto.
