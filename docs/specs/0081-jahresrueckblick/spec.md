---
status: entwurf
datum: 2026-12-03
---

# 0081 — Jahresrückblick

**Quelle:** Enricos Anmerkung vom 03.12. (`tmp/TMP.md`), Konzept wartet auf Freigabe. **Kritischer Pfad:** ja:
Migration, Fotos (Aufräumjob), RLS.

## Ziel

Anfang Januar erzählt die App das gemeinsame Jahr als Diaschau wie bei Spotify Wrapped: Lieblingsrestaurants, das
Gericht des Jahres, der vollste Monat, schöne Fotos. Jeder Rückblick bleibt so, wie er war, auch wenn die App oder das
Konzept sich ändert, und kein Jahr gleicht dem anderen.

## Nicht-Ziele

- Kein Video und kein Export als Datei in der ersten Fassung.
- Keine Rangliste zwischen Personen, vor allem nicht bei Hausarbeit (DESIGN.md, Grundsatz 3): „zusammen 214 Aufgaben“.
- Keine KI-Texte in der ersten Fassung.

## Anforderungen

**REQ-001 — Erstellen und ansehen.** Ab 1. Januar zeigt die Übersicht „Euer 2027“; Antippen erstellt den Rückblick
einmal für den Haushalt und spielt ihn ab. Danach liegt er unter Verwalten → „Rückblicke“. Erstellen nur online,
Ansehen offline lesend (Fotos, soweit geladen).

- AC-001: Angenommen 2.1.2028, kein Rückblick 2027 · Wenn Enrico die Karte antippt · Dann entsteht er, spielt ab, und
  Nadja sieht auf ihrem Gerät denselben
- AC-002: Angenommen beide tippen gleichzeitig · Wenn beide erstellen · Dann gibt es genau einen
- AC-003: Angenommen weniger als 20 Kalendereinträge im Jahr · Wenn der Januar beginnt · Dann erscheint keine Karte;
  unter „Rückblicke“ lässt er sich trotzdem erstellen

**REQ-002 — Diaschau.** Vollbild mit Fortschrittsstrichen; Tippen rechts/links blättert, Halten pausiert, ✕ schließt,
am Desktop auch Pfeiltasten. Zahlen zählen hoch, Fotos bewegen sich langsam; bei „Bewegung reduzieren“ steht alles
still. Farben kommen aus dem Theme. Offline lesend.

- AC-004: Angenommen ein Rückblick mit 12 Seiten · Wenn Enrico rechts tippt, hält und loslässt · Dann blättert er,
  pausiert und läuft weiter
- AC-005: Angenommen „Bewegung reduzieren“ · Wenn er abspielt · Dann wechselt nur das Bild, ohne Bewegung und ohne
  automatisches Weiterblättern

**REQ-003 — Feste Themen und Abwechslung.** Immer dabei, sofern es Daten gibt: Auftakt mit drei Zahlen, Top-Restaurants,
Top-Rezepte, Top-Aktivitäten, Fotos des Jahres, Schluss. Dazu vier bis sechs Seiten aus einem Vorrat (siehe Konzept),
gewählt nach „wie ungewöhnlich ist das?“ und „gab es das letztes Jahr?“. Offline vollständig (gerechnet auf dem Gerät).

- AC-006: Angenommen Daten für alle Themen in zwei Jahren · Wenn beide Rückblicke entstehen · Dann sind die festen Seiten
  in beiden, und höchstens zwei der wechselnden kommen in beiden vor
- AC-007: Angenommen keine Restaurants im Jahr · Wenn der Rückblick entsteht · Dann fehlt diese Seite, statt „0“ zu zeigen

**REQ-004 — Bleibt für immer gleich.** Gespeichert wird das Ergebnis (Texte, Zahlen, Namen, Fotos), nicht der Rechenweg.
Spätere Änderungen oder Löschungen von Rezepten, Restaurants, Bewertungen und Mitgliedern ändern ihn nicht. Offline
lesend.

- AC-008: Angenommen das Top-Restaurant 2027 wird gelöscht und sein Foto auch · Wenn der nächtliche Aufräumjob gelaufen
  ist und Enrico den Rückblick öffnet · Dann stehen Name und Foto weiter da
- AC-009: Angenommen ein gespeicherter Rückblick der Version 1 · Wenn die App schon Version 3 kennt · Dann sieht er aus wie
  damals (Test mit abgelegten Beispiel-JSON je Version)
- AC-010: Angenommen eine ältere App und eine Seitenart, die sie nicht kennt · Wenn sie abspielt · Dann zeigt sie Titel,
  Text und Foto der Seite

## Konzept

**Speichern.** `year_reviews`: ein Eintrag je Haushalt und Jahr mit `schema_version` und `content` (JSON):

```json
{
  "version": 1,
  "year": 2027,
  "slides": [
    {
      "type": "top_list",
      "title": "Eure Restaurants",
      "text": "Dreimal bei Mario, jedes Mal mit 5 Sternen.",
      "photo": "p1",
      "data": { "items": [{ "name": "Mario", "value": "3 Besuche", "photo": "p1" }] }
    }
  ],
  "photos": { "p1": "<Haushalt>/reviews/<Rückblick>/<uuid>.jpg" }
}
```

- **Jede Seite trägt Titel, Text und Foto selbst.** Damit kann auch eine fremde Version sie zeigen (AC-010).
- **Seitenarten werden nie geändert, nur ergänzt.** Soll `top_list` anders aussehen, entsteht `top_list_2`; die alte
  Darstellung bleibt im Code und wird mit einem abgelegten JSON je Version getestet.
- **Fotos werden kopiert** in einen eigenen Ordner, höchstens 25 je Rückblick (rund 6 MB; Speicher heute 362 MB von
  1 GB). Die Speicherregeln und der Aufräumjob `media_orphans` lernen den Ordner, bevor die erste Kopie entsteht, sonst
  löscht der Job sie in der nächsten Nacht.
- **Neu erstellen** geht bis 31. Januar (etwa nach Nachtragen im Kalender); danach ist der Rückblick fest.

**Rechnen.** Eine reine Funktion in `packages/core` nimmt die Daten aus dem lokalen Speicher, das Jahr und die Seiten des
Vorjahres. Gleiche Eingabe ergibt gleiches Ergebnis (Auswahl über eine feste Zufallsfolge aus Haushalt und Jahr).

**Vorrat wechselnder Seiten** (Beispiele): „Neuentdeckung“ (erster Besuch, beste Bewertung), „Das Comeback“ (längste
Pause), „Euer Dauerbrenner“ (meiste Male), „Da wart ihr euch einig / uneinig“ (Sterne-Abstand je Besuch), „Vollster
Monat“, „Ruhigste Woche“, „Küchen der Welt“, „Vegetarisch-Anteil“, „Weiteste Reise-Pause vom Alltag“ (längste Reise),
„Euer Wochentag“, „Lieblingszutat“, „Längster Abend“, „Zusammen geschafft“ (Aufgaben), „Das gab es Weihnachten“,
„Rezept aus dem Nichts“ (angelegt und sofort geliebt). Der Vorrat wächst jedes Jahr.

**Daten, die es gibt:** Kalender, Besuchsbewertungen (Spec 0079, macht den Rückblick erst gut), Reisen, erledigte
Aufgaben, Rezepte, Fotos. **Nicht vorhanden:** was eingekauft wurde, denn abgehakte Posten werden gelöscht.

## Entscheidungen

1. OFFEN (Freigabe): Diaschau mit gespeichertem JSON und kopierten Fotos wie oben.
2. OFFEN (Freigabe): Zeitpunkt. Die Produktion hat Daten erst seit dem 24.11.2026 (49 Kalendereinträge). Empfehlung:
   bauen im Herbst 2027, weil ein Rückblick 2026 fast leer wäre, und **jetzt nur 0079 bauen**, damit 2027 die Besuche
   bewertet sind. Alternative: jetzt bauen und 2026 als kleine Probe erstellen.
3. OFFEN (Freigabe): Einkäufe bleiben draußen. Wer „meistgekauft“ will, muss ab Januar zählen; das wäre eine eigene
   kleine Tabelle (Artikel, Monat, Anzahl) und sollte dann vor dem 1.1.2027 kommen.

## Daten

Neu: `year_reviews` (`household_id`, `year`, `schema_version`, `content`, `created_by`, eindeutig je Haushalt und Jahr),
Sync, RLS, Löschen nur mit dem Haushalt. Neuer Ordner `reviews` in `household-media`. Personenbezogen: Namen der
Mitglieder bleiben im gespeicherten Rückblick, auch nach einem Austritt.

## Risiken

| Risiko                                      | Gegenmaßnahme                                                | Test              |
| ------------------------------------------- | ------------------------------------------------------------ | ----------------- |
| Aufräumjob löscht Fotos des Rückblicks      | `media_orphans` prüft `year_reviews`, in derselben Migration | pgTAP AC-008      |
| Fremder Haushalt liest Rückblick oder Fotos | RLS, Pfad beginnt mit dem Haushalt                           | pgTAP fremd, anon |
| Riesiges oder kaputtes JSON                 | Größe und Grundform geprüft, zod beim Lesen, Rückfall-Seite  | pgTAP, Core-Test  |
| Ausgetretene Person will nicht genannt sein | Rückblick lässt sich löschen (Eigentümer, mit Rückfrage)     | Integration       |

## Umsetzung

- [ ] 1. Migration mit Ordner und Aufräumjob, pgTAP (`db-change`)
- [ ] 2. Core: Seiten rechnen, Auswahl, Beispiel-JSON (AC-006–AC-010)
- [ ] 3. Diaschau, Karte, „Rückblicke“ (AC-001–AC-005)
- [ ] Nachweis: `pnpm format:check && pnpm check && pnpm build:web`, `pnpm exec supabase test db`, `/security-check`
