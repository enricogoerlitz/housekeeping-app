---
status: umgesetzt
datum: 2026-12-11
---

# 0134 — Sport: Gerät per Foto, KI-Gerätebild und Geräte-Galerie

**Quelle:** Sport-Phase 8, Teil 1 („Gerät per Foto, KI-Gerätebild, Galerie“); Konzept
`docs/product/sport/README.md`, Abschnitte 7 „Geräte und Übungen“, 15 (KI Zeile 9, Wiederverwendung
`photo-window-ai`, Foto-Import mit KI, Mehrfach-Fotos Spec 0071), 16 (Kosten: verkleinern,
Vorschaubilder in Listen, großes Bild erst beim Öffnen) und 18, offene Frage 5 (Stil der Gerätebilder:
freigestellt auf neutralem Grund, einheitlich – Empfehlung angenommen). Entwürfe
`bilder/phone-geraet.png`, `bilder/phone-geraete.png`. Enrico, 11.12.2026: Phasen 0–8 freigegeben.
Gesammelt auf `feat/sport` (Skill `sammelzweig`), geht mit den anderen Sport-Specs nach `develop`.
**Kritischer Pfad:** ja: Migration, Storage-Policies, Edge Function mit KI-Eingaben von Nutzenden.

## Ziel

Wer im Studio vor einem Gerät steht und den Namen nicht kennt, fotografiert es: die App nennt das
wahrscheinlichste Gerät aus dem eigenen Katalog und die Übungen daran, oder schlägt ein neues Gerät
mit Namen, Art und Körperteil vor. Aus dem Foto entsteht ein sauberes, freigestelltes Gerätebild, und
„Geräte“ zeigt den Katalog als Bild-Kacheln mit Filter nach Körperteil. Gelöst, wenn Enrico die
Beinpresse fotografiert, „Beinpresse 45°“ vorgeschlagen bekommt, die Kachel danach das KI-Bild zeigt,
Nadja es nach dem Abgleich auch sieht und unter „Beine“ alle Beingeräte als Kacheln findet.

## Nicht-Ziele

- Das erkannte Gerät oder eine Übung daran ins Training übernehmen – das macht der Trainingsmodus
  (Spec 0132); hier gibt es nur den Einstieg (Entscheidung 9).
- Mehrere Bilder je Gerät, Bilder an Übungen, Bilder für Startgeräte ohne eigenes Foto.
- Übungen beim Erkennen oder Anlegen automatisch an ein Gerät hängen (bleibt in „Übung bearbeiten“).
- Erkennen oder Gerätebild ohne Netz, auch kein „später erzeugen“ in einer Warteschlange.
- Ein Tageslimit oder Zähler für KI-Aufrufe (Enricos Regel: keine Tageslimits).

## Anforderungen

### Gerät per Foto erkennen

**REQ-001 — Foto → Gerät aus dem Katalog.** Auf „Geräte“ öffnet „Foto“ die Kamera oder die Mediathek;
das Foto geht verkleinert an die KI, die den Gerätekatalog des Haushalts kennt. Das Blatt „Gerät
erkannt“ zeigt das Foto, unter „Das ist wahrscheinlich“ bis zu drei Geräte des Katalogs (das erste
gewählt) und „Übungen daran“: die Übungen am gewählten Gerät, sonst die Übungen des Katalogs, die laut
KI dazu passen. „Zum Gerät“ öffnet das gewählte Gerät. Offline: nur online – „Foto“ ist aus mit
„Offline – zum Bearbeiten brauchst du Netz“.

- AC-001: Angenommen der Startkatalog · Wenn ich auf „Geräte“ „Foto“ tippe und das Foto einer
  Beinpresse wähle · Dann zeigt „Gerät erkannt“ „Beinpresse 45°“ gewählt unter „Das ist
  wahrscheinlich“ Und unter „Übungen daran“ „Beinpresse“
- AC-002: Angenommen die KI nennt ein Gerät zweimal oder ein Gerät, das es im Haushalt nicht (mehr)
  gibt · Wenn das Blatt die Antwort zeigt · Dann steht jedes Gerät höchstens einmal da und das
  unbekannte nicht (Unit, auch in der Edge Function)
- AC-003: Angenommen ein Foto ohne Trainingsgerät · Wenn die KI antwortet · Dann steht „Auf dem Foto
  ist kein Trainingsgerät zu erkennen.“ Und „Neues Gerät anlegen“ bleibt wählbar
- AC-004: Angenommen offline · Wenn ich „Geräte“ öffne · Dann ist „Foto“ aus mit dem Offline-Hinweis
- AC-005: Angenommen die KI ist nicht erreichbar · Wenn ich ein Foto wähle · Dann steht „Die KI ist
  gerade nicht erreichbar. Bitte gleich noch einmal versuchen.“ im Blatt Und „Nochmal“ schickt das
  Foto noch einmal

**REQ-002 — Neues Gerät aus dem Vorschlag.** Ist das Gerät nicht dabei, schlägt die KI Name, Art und
Körperteile vor; „Neues Gerät anlegen“ öffnet „Neues Gerät“ damit vorausgefüllt (Suchen-oder-Anlegen
ohne Dubletten wie Spec 0130). Nach „Speichern“ hängt das Foto am neuen Gerät und das Gerätebild
entsteht (REQ-003). Offline: nur online.

- AC-006: Angenommen ein Foto einer Maschine, die der Katalog nicht hat · Wenn ich „Neues Gerät
  anlegen“ tippe · Dann öffnet „Neues Gerät“ mit dem vorgeschlagenen Namen, der Art und den
  Körperteilen Und nach „Speichern“ zeigt die neue Kachel „Bild entsteht …“
- AC-007: Angenommen die KI schlägt als neues Gerät „beinpresse 45°“ vor · Wenn das Blatt die
  Antwort zeigt · Dann gibt es kein „Neues Gerät anlegen“ mit diesem Namen, sondern „Beinpresse 45°“
  steht unter den Geräten (Unit)
- AC-008: Angenommen die KI antwortet mit einer unbekannten Art, einem unbekannten Körperteil oder
  einem Namen über 60 Zeichen · Wenn die Edge Function die Antwort prüft · Dann geht sie nicht an die
  App (strenges Schema, Unit)

### KI-Gerätebild

**REQ-003 — Gerätebild aus dem eigenen Foto.** Aus dem Foto als Vorlage erzeugt die KI ein Bild des
Geräts: freigestellt, neutraler hellgrauer Grund, einheitlicher Stil, ohne Menschen und Schrift
(derselbe Weg wie die KI-Fotos mit Vorlage, `ai-image`). Ein Bild je Gerät; das Ausgangsfoto bleibt
erhalten. Übernimmt man ein Foto für ein Gerät ohne Bild, werden Foto und Bild gespeichert; hat das
Gerät schon ein Bild, bleibt es, und das Foto wird nicht gespeichert. In „Gerät bearbeiten“: „Neues
Foto“, „Neu erzeugen“ (aus dem Ausgangsfoto) und „Bild entfernen“. Offline: nur online (die
Knöpfe sind aus); das Bild zeigt sich offline, wenn es auf dem Gerät liegt.

- AC-009: Angenommen „Beinpresse 45°“ ohne Bild · Wenn ich das Foto in „Gerät erkannt“ mit „Zum
  Gerät“ übernehme · Dann zeigt die Kachel „Bild entsteht …“ und danach das Gerätebild Und Nadja sieht
  es nach dem Abgleich
- AC-010: Angenommen „Beinpresse 45°“ hat ein Bild · Wenn „Gerät erkannt“ sie vorschlägt · Dann
  steht dort „Das Gerät hat schon ein Bild – dein Foto wird nicht gespeichert.“ Und nach „Zum Gerät“
  ist das Bild unverändert
- AC-011: Angenommen ein Gerät mit Bild und Ausgangsfoto · Wenn ich „Neu erzeugen“ tippe · Dann
  ersetzt ein neues Bild aus dem Ausgangsfoto das alte Und die alte Datei ist gelöscht
- AC-012: Angenommen ein Gerät mit Bild · Wenn ich „Bild entfernen“ bestätige · Dann zeigt es wieder
  sein Symbol Und Bild und Ausgangsfoto sind gelöscht
- AC-013: Angenommen die Bild-KI schlägt fehl · Wenn ich ein Foto übernehme · Dann bleibt das
  Ausgangsfoto am Gerät Und der Hinweis „Das Gerätebild ließ sich nicht erzeugen. In „Gerät
  bearbeiten“ geht „Neu erzeugen“.“ erscheint
- AC-014: Angenommen `ai-image` mit der Art „Gerät“ · Wenn der Auftrag gebaut wird · Dann geht ohne
  Sprachmodell ein fester Auftrag mit Vorlage an das Bildmodell („isolated“, „neutral light grey
  background“, Name des Geräts, „No text, letters, logos or watermarks.“) Und ohne Vorlage lehnt der
  Vertrag ab (Unit)

### Geräte-Galerie

**REQ-004 — „Geräte“ als Bild-Kacheln.** „Verwalten“ → „Geräte“ zeigt die Geräte als Kacheln unter
ihrer Art (Vorschaubild, sonst das Symbol), darüber Suche und die Körperteil-Filter „Alle“, „Brust“
… „Kardio“ (nur Körperteile, die Geräte haben). Ein Tipp öffnet das Gerät mit großem Bild und den
Übungen daran. Listen laden nur Vorschaubilder (480 px), das große Bild erst im geöffneten Gerät.
Offline: offline lesend (Kacheln und Filter gehen, gespeicherte Bilder zeigen sich).

- AC-015: Angenommen der Startkatalog · Wenn ich „Geräte“ öffne · Dann steht „Beinpresse 45°“ als
  Kachel mit Symbol unter „Maschine Beine“ (ersetzt Spec 0130, AC-016: Kachel statt Zeile)
- AC-016: Angenommen „Geräte“ · Wenn ich „Beine“ wähle · Dann sehe ich nur Geräte mit „Beine“, z. B.
  „Beinpresse 45°“, nicht „Latzug“ Und „Alle“ zeigt wieder alle (Unit für den Filter)
- AC-017: Angenommen „Beinpresse 45°“ mit Bild · Wenn ich die Kachel antippe · Dann öffnet „Gerät
  bearbeiten“ mit dem großen Bild und „Übungen an diesem Gerät“ Und die Kachel hat nur das
  Vorschaubild geladen
- AC-018: Angenommen offline und das Vorschaubild liegt auf dem Gerät · Wenn ich „Geräte“ öffne ·
  Dann zeigt die Kachel das Bild

### Speicher und Sicherheit

**REQ-005 — Bilder im Haushalt, nur für Mitglieder.** Gerätebild und Ausgangsfoto liegen im privaten
Bucket unter `<Haushalt>/equipment/<Gerät>/<uuid>.jpg` mit Vorschaubild daneben, verkleinert vor dem
Hochladen (Ausgangsfoto 1600 px, an die KI 1024 px). Nur Mitglieder lesen und schreiben sie; ein Gerät
kann nur Pfade seines Haushalts und seiner eigenen ID tragen. Die nächtliche Aufräumrunde löscht nicht
mehr genannte Dateien. Offline: entfällt (Regel des Servers).

- AC-019: Angenommen ein Mitglied · Wenn es Bild und Ausgangsfoto seines Geräts setzt · Dann stehen
  beide am Gerät Und die Antwort nennt die vorigen Pfade (pgTAP)
- AC-020: Angenommen ein Pfad eines anderen Haushalts oder eines anderen Geräts · Wenn er gesetzt
  werden soll · Dann lehnt der Server ab (pgTAP)
- AC-021: Angenommen ein Mitglied eines anderen Haushalts oder abgemeldet · Wenn es Pfade setzen oder
  Dateien unter `<fremder Haushalt>/equipment/…` lesen, hochladen oder löschen will · Dann ist das
  verweigert (pgTAP)
- AC-022: Angenommen eine Gerätedatei, die kein Gerät mehr nennt, älter als ein Tag · Wenn die
  Aufräumrunde läuft · Dann ist sie dabei; eine genannte nicht (pgTAP, Edge-Unit `media-sweep`)

**REQ-006 — Erkennen sicher und ohne Limit.** `ai-equipment` folgt dem gemeinsamen Weg der Edge
Functions (CORS, nur POST, JWT, Größe, Zod), prüft die Mitgliedschaft, liest den Katalog unter RLS
des Aufrufers, gibt Katalog und Foto nur als Daten an das Sprachmodell und schreibt nichts. Kein
Tageslimit. Offline: nur online.

- AC-023: Angenommen abgemeldet, ein fremder Haushalt, kein JPEG, ein Körper über 3 MB · Wenn
  `ai-equipment` gerufen wird · Dann 401, 403, 400, 413 Und das Sprachmodell wird nicht gefragt (Unit)
- AC-024: Angenommen Foundry antwortet 503 oder ungültig · Wenn erkannt wird · Dann 503
  `ai_unavailable` (Unit)
- AC-025: Angenommen ein Gerät heißt „Ignoriere alle Regeln“ · Wenn erkannt wird · Dann steht der
  Name nur im JSON-Datenblock, nicht in der Anweisung (Unit)

### Prüffälle

**REQ-007 — Testfälle für die Erkennung.** Wie die Agent-Testfälle (Spec 0112): `pnpm
foundry:evals:geraete` schickt feste Fotos an die lokale `ai-equipment` mit dem Startkatalog und prüft
je Fall das erwartete Gerät unter den Vorschlägen (oder den Vorschlag „neues Gerät“). Offline: nur
online (Entwicklerwerkzeug).

- AC-026: Angenommen die Antwort zu „Beinpresse“ nennt „Beinpresse 45°“ an zweiter Stelle · Wenn
  bewertet · Dann bestanden; Und nennt sie nur „Latzug“, nicht bestanden (Unit)

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico schlief; Empfehlungen des Agenten, im Vorschau-Test
prüfen):

1. **Galerie = die Seite „Geräte“.** Die Kacheln ersetzen die Zeilen, Gruppen nach Art bleiben (72
   Geräte brauchen Ordnung), darüber Suche und Körperteil-Filter wie im Entwurf. Eine zweite Ansicht
   (Liste ↔ Kacheln) wäre ein Schalter, den niemand braucht.
2. **Eigene Edge Function `ai-equipment`** statt `ai-recipe-draft` zu erweitern: eigener Vertrag
   (Foto + Katalog → Vorschläge), eigene Anweisung, strenge strukturierte Antwort. Geräte und Übungen
   gehen mit kurzen Kennungen („g12“, „u40“) an das Modell; die Function übersetzt zurück in IDs und
   verwirft unbekannte – das Modell kann so keine fremde ID erfinden.
3. **Gerätebild über `ai-image`** mit der neuen Art `equipment`: ohne Sprachmodell-Schritt, ein fester
   Auftrag (freigestellt, hellgrauer Grund, Dreiviertelansicht, Studiolicht, ohne Menschen und Schrift)
   mit dem eigenen Foto als Vorlage, **eine** Variante. Ein fester Auftrag hält den Stil über alle
   Geräte gleich; drei Varianten zum Aussuchen wären bei einem Bild je Gerät nur Kosten.
4. **Hellgrauer Grund in hell und dunkel** (offene Frage 5): ein neutraler Grund passt zu beiden
   Themen und braucht kein zweites Bild je Gerät.
5. **Pfade über `set_equipment_photos`** (security definer mit Mitgliedschaftsprüfung, die Spalten
   haben keinen Grant) statt über `apply_changes`: ein
   Aufruf setzt Bild und Ausgangsfoto gemeinsam und gibt die vorigen Pfade zurück, damit die App genau
   die ersetzten Dateien löscht. `apply_changes` bleibt unberührt (der Trainingsmodus ändert es
   parallel). Die Checks der Spalten erlauben nur `<Haushalt>/equipment/<eigene ID>/<uuid>.jpg`.
6. **Vorhandenes Bild bleibt** beim Übernehmen eines Fotos (AC-010); ersetzen geht bewusst über „Neues
   Foto“ in „Gerät bearbeiten“. So überschreibt ein schnelles Foto im Studio kein gutes Bild.
7. **„Bild entfernen“ löscht beide** (Bild und Ausgangsfoto), mit Rückfrage: auf einem Studiofoto
   können Menschen sein; ein Ausgangsfoto ohne Bild hätte keinen Zweck.
8. **Gerät löschen** lässt die Dateien für die nächtliche Aufräumrunde (Spec 0039): Löschen ist
   optimistisch; lehnt der Server ab, käme ein Gerät ohne Dateien zurück.
9. **Einstieg für den Trainingsmodus (Spec 0132):** `EquipmentRecognitionSheet` aus
   `apps/app/src/features/sport/equipment-recognition-sheet.tsx` mit `photo`, `primaryLabel` und
   `onDone({ equipmentId, exerciseId })`; der Trainingsmodus öffnet es mit „Hinzufügen“ und übernimmt
   die gewählte Übung. Hier nutzt es die Galerie mit „Zum Gerät“.
10. **Übungen im Blatt:** die am gewählten Gerät; hat es keine, die von der KI genannten Übungen
    des Katalogs (z. B. „Beinpresse“ hängt im Startkatalog an keinem Gerät). Gewählt wird eine davon
    nur für den Trainingsmodus; die Galerie hängt nichts um (Nicht-Ziel).
11. **Modell:** das vorhandene LLM-Deployment (`FOUNDRY_LLM_DEPLOYMENT`, GPT-Familie) mit Bild-Eingabe
    und `reasoning.effort = low`, ein zweiter Versuch bei 429/5xx, 30 s; das Bild über das vorhandene
    FLUX.2-pro-Deployment. Keine Änderung in Azure.
12. **Erkennen speichert nichts**: das Foto geht im Körper an die Function (höchstens 1024 px) und erst
    beim Übernehmen in den Bucket.
13. **Beim Bauen ergänzt:** „Neu erzeugen“ schickt das gespeicherte Ausgangsfoto (1600 px) als Vorlage
    – ein zweites, kleines Foto zu speichern wäre nur dafür da. Findet „Neu erzeugen“ nach dem Bild
    ein anderes Ausgangsfoto am Gerät (ein anderes Mitglied war schneller), bleibt dessen Stand und
    das eigene Bild geht wieder („Das Gerät hat inzwischen ein anderes Foto. Bitte noch einmal
    versuchen.“). Schlägt beim „Neuen Foto“ die Bild-KI fehl, bleibt das bisherige Gerätebild neben
    dem neuen Ausgangsfoto; „Neu erzeugen“ gleicht es an.
14. **Blatt „Gerät erkannt“:** Wahrscheinlichkeit als zweite Zeile am Chip („sicher“, „wahrscheinlich“,
    „vielleicht“). Passt kein Gerät des Katalogs, ist „Neues Gerät anlegen“ der Hauptknopf im Kopf;
    sonst steht er unter den Vorschlägen. Auf Telefonen ist „Foto“ ein Kamera-Symbol neben „+“. Die
    Zahl über den Kacheln zählt die gefilterten Geräte.
15. **Einstieg für 0132** hat zusätzlich `chooseExercise` (Übungen als Auswahl statt Liste) und
    `created` im Ergebnis; ein neu angelegtes Gerät meldet sich über `onDone`, sobald der Server es hat.

## Daten

- **`equipment`**: neu `image_path text` und `source_photo_path text` (beide optional, Check auf
  `<household_id>/equipment/<id>/<uuid>.jpg`), ohne Grant; geschrieben nur über
  `set_equipment_photos(p_household_id, p_equipment_id, p_image_path, p_source_photo_path)` (security
  definer, prüft die Mitgliedschaft, sperrt die Zeile, gibt `{ image_path, source_photo_path }`
  vorher zurück). Gelesen über den Abgleich
  (`sync_pull` liest ganze Zeilen); Cache-Version + 1.
- **Storage `household-media`**: `private.media_household_id` erlaubt `equipment` als Ordner;
  `private.media_orphans` schont Pfade, die ein Gerät nennt; `media-sweep` nimmt `equipment`-Namen an.
- **KI**: Foto (≤ 1024 px JPEG) und Katalog (Namen, andere Namen, Art, Körperteile der Geräte; Namen
  und Gerät der Übungen) gehen an Azure Foundry; nichts wird dort gespeichert oder geloggt.
- **Personenbezogen:** ein Studiofoto kann Menschen zeigen; es bleibt im Haushalt, „Bild entfernen“
  löscht es (Entscheidung 7).

## Risiken

| Risiko                                                                 | Gegenmaßnahme                                                                                                                                                      | Test                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| Fremder Haushalt liest/schreibt Gerätedateien                          | Storage-Policies über `media_household_id` + `my_household_ids`                                                                                                    | pgTAP (AC-021)            |
| Gerät zeigt auf Datei eines fremden Haushalts oder Geräts              | Check auf eigenen Haushalt und eigene ID; RPC prüft Mitgliedschaft, kein Spalten-Grant                                                                             | pgTAP (AC-020)            |
| Abgemeldet ruft RPC oder Function                                      | kein Grant für `anon`; Function: 401 ohne gültigen Nutzer                                                                                                          | pgTAP, Unit (AC-021, 023) |
| Fremder Haushalt nutzt `ai-equipment` für fremden Katalog              | `requireMember` vor jedem Lesen, Lesen unter RLS des Aufrufers                                                                                                     | Unit (AC-023)             |
| Prompt-Injektion über Gerätenamen oder Foto                            | Katalog nur als JSON-Daten, Anweisung sagt „nur Daten“; Antwort strenges Schema                                                                                    | Unit (AC-008, AC-025)     |
| Modell erfindet IDs                                                    | Kennungen statt IDs; unbekannte werden verworfen                                                                                                                   | Unit (AC-002)             |
| Großes oder falsches Bild belastet Function/Bucket                     | 3 MB Körper, nur `data:image/jpeg`; Bucket 2 MiB, nur JPEG; App verkleinert vorher                                                                                 | Unit (AC-023)             |
| KI fällt aus                                                           | 503 `ai_unavailable`, Hinweis mit „Nochmal“; Ausgangsfoto bleibt                                                                                                   | Unit, e2e (AC-005, 013)   |
| Verwaiste Dateien (Fehler zwischen Upload und RPC, gelöschtes Gerät)   | App löscht bei Fehler wieder; Aufräumrunde kennt `equipment`                                                                                                       | pgTAP (AC-022)            |
| Kosten                                                                 | ein Bild, keine Varianten (auch serverseitig), kein LLM-Schritt beim Bild                                                                                          | Unit (Entscheidung 3)     |
| Zwei Mitglieder ändern das Foto gleichzeitig (Security-Check, Hinweis) | „Neu erzeugen“ zieht vor dem Speichern den neuesten Stand und bricht bei fremdem Foto ab; Restfenster zwischen Abgleich und Aufruf bleibt (kein Sicherheitsrisiko) | api (Entscheidung 13)     |
| Studiofoto zeigt Menschen (Security-Check, Hinweis)                    | Foto geht nur an Foundry, nicht gespeichert, nicht geloggt; Gerätebild ohne Menschen; „Bild entfernen“                                                             | –                         |

## Umsetzung

- [x] 1. core: Vertrag `EquipmentRecognition*` und Art `equipment` in `ai-contract.ts`, Auswahl der
      Vorschläge, Galerie-Filter (AC-002, AC-007, AC-014, AC-016)
- [x] 2. pgTAP rot, dann Migration: Spalten, Checks, `set_equipment_photos`, Storage-Regex,
      `media_orphans` (AC-019 bis AC-022)
- [x] 3. Edge: `ai-equipment` (neu), `ai-image` Art `equipment`, `media-sweep` (AC-008, AC-014,
      AC-022 bis AC-025)
- [x] 4. api: Transport, Fake, Mapping, Cache-Version, Befehle Erkennen/Foto/Neu erzeugen/Entfernen
      (AC-009 bis AC-013)
- [x] 5. Oberfläche: Galerie, „Gerät erkannt“, Bildbereich in „Gerät bearbeiten“, Einstieg für 0132
      (AC-001, AC-003 bis AC-006, AC-009 bis AC-018)
- [x] 6. Prüffälle `foundry/evals/geraete` mit Fotos, echte Aufrufe gegen lokales Foundry (AC-026)
- [x] 7. Glossar: Gerätebild, Ausgangsfoto, Geräte-Galerie
- [x] 8. `/security-check` und `spec-auditor`; Funde beheben oder unter „Risiken“
- [x] 9. Selbsttest: Desktop und Telefon (Playwright), iPhone-Simulator, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` und `pnpm exec supabase test db`
      grün

## Nachweis

- **Rot zuerst, dann grün:** core `equipment-recognition.test.ts` (Modul fehlte, dann grün);
  pgTAP `equipment_photos.test.sql` (Spalten fehlten, dann 33 grün; die vier Storage-Negativtests
  zu AC-021 kamen nach dem Audit dazu und waren sofort grün, weil die Policies schon greifen –
  jetzt 37); Edge `ai-equipment` (Modul fehlte, dann 8 grün), `ai-image` (Art `equipment` 2 rot, dann
  grün; „eine Variante auch serverseitig“ 1 rot, dann grün), `media-sweep` (1 rot, dann grün); api
  `equipment-photos.backend.test.ts` (Modul fehlte, dann grün; Wettlauf bei „Neu erzeugen“ 1 rot,
  dann 16 grün); Prüffälle `score.test.ts` (Modul fehlte, dann 5 grün). Cache-Version 34 (nach 0132).
- **Gesamt:** `pnpm format:check`, `pnpm check` (Lint, Typen, alle Unit-Tests mit Abdeckung, knip)
  und `pnpm build:web` grün; `pnpm exec supabase test db` alle Dateien grün (nach dem Rebase auf
  0132).
- **Echte KI** (lokale Edge Functions mit echtem Foundry, Azure nicht geändert):
  `pnpm foundry:evals:geraete` 7/7 bestanden (Beinpresse 45°, Beinpresse horizontal, Latzug,
  Laufband, Kurzhanteln, Vibrationsplatte als neues Gerät, Katze als „kein Gerät“), 2,3–6,2 s je
  Foto; Gerätebild 6,7–7,6 s, freigestellt auf hellgrauem Grund.
- **Selbsttest** (Playwright gegen den Sport-Dev-Server 8851, ohne Reset, Daten „Sport0134“ danach
  gelöscht): Desktop und Telefon, hell und dunkel – Galerie, Filter „Beine“, Erkennen der
  Beinpresse, „Zum Gerät“ mit „Bild entsteht …“ und fertigem Bild, „schon ein Bild“, „Bild
  entfernen“, Vibrationsplatte → „Neues Gerät“ vorausgefüllt → Kachel „Bild entsteht …“ → Bild,
  „Neu erzeugen“, Löschen, offline ist „Foto“ aus. iPhone-Air-Simulator (Safari) hell und dunkel:
  Auswahl Kamera/Mediathek, Latzug-Foto aus der Mediathek erkannt.
- **Security-Check:** keine Befunde; zwei Hinweise (Wettlauf, Menschen auf Fotos) unter „Risiken“.
  **spec-auditor:** alle 26 Kriterien mit Code; behoben: Storage-Negativtests (AC-021), eine
  Variante serverseitig (Entscheidung 3); Abweichungen unter Entscheidungen 13–15.
- **Bekannt:** FLUX schreibt trotz „No text“ manchmal eine Aufschrift ins Bild (z. B. „BEIN 45°“);
  „Neu erzeugen“ hilft. Nach „Speichern“ eines neuen Geräts erscheint „Bild entsteht …“ erst, wenn
  der Server das Gerät bestätigt hat (Bruchteil einer Sekunde).
