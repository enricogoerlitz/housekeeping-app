---
status: umgesetzt
datum: 2026-12-11
---

# 0136 — Sport: Kalender und Aktivitäten

**Quelle:** Sport-Phase 5 „Kalender und Aktivitäten“ (`tmp/sport-plan/PLAN.md`, Abschnitt 3 „Phase
5“, Abschnitt 2 Punkte 7, 8, 21, 27, 28); Konzept `docs/product/sport/README.md`, Abschnitte 8 („Jeder
sein eigenes“), 9, 10 („Navigation“, „Nur ich oder alle – überall“) und 15 („Wird angepasst“ Zeilen 6
und 7, Warnung vor festen Zuhause-Pfaden); Entwürfe `phone-kalender.png`, `verknuepfung.png`. Enrico,
11.12.2026: Phasen 0–8 freigegeben, unklare Punkte entscheidet der Agent mit Empfehlung (unten).
Baut auf 0110, 0111, 0130, 0132 und den Kalender-Specs (0010, 0041, 0122). Gesammelt auf
`feat/sport` (Skill `sammelzweig`). **Kritischer Pfad:** ja: Migration, Sync und
Offline-Warteschlange, Löschen.

## Ziel

Enrico und Nadja gehen dienstags zu McFit; das steht als Serie im Kalender. Am Termin tippt jeder
„Mein Training starten“, und danach hängen beide Trainings am Termin: „Enrico · Oberkörper ·
fertig“, „Nadja · Beine · läuft“. In Sport gibt es denselben Kalender, nur mit den Sport-Terminen,
und überall in Sport kann man auf „Nur ich“ umschalten. Ein Training ohne Termin bietet nach
„Fertig“ an, es in den Kalender einzutragen. Gelöst, wenn Enrico im Keller ohne Netz am McFit-Termin
sein Training startet und abschließt und Nadja danach sein Training an genau diesem Termin sieht.

## Nicht-Ziele

- „Für mich übernehmen“ und „Gemeinsam trainieren“ (Phase 6); das Datenmodell lässt Platz dafür
  (mehrere Trainings je Termin, eigene Kopien), baut aber nichts davon.
- Trainings planen („Training planen“ am Termin, geplante Trainings, Fortschreibung; Phase 6).
- Einträge oder Serien im Sport-Kalender anlegen, verschieben, ändern oder löschen; das bleibt in
  Zuhause („In Zuhause bearbeiten ↗“).
- Duell, Fortschritt, Auswertung (Spec 0137).

## Anforderungen

### Verknüpfung

**REQ-001 — Training am Termin.** Ein Training verweist auf höchstens einen Kalendereintrag: einen
einzelnen Eintrag (`plan_entry_id`) oder einen Termin einer Serie (`series_id` +
`occurrence_date`, der Tag, den die Regel dem Termin gibt). An einem Termin hängen beliebig viele
Trainings, jedes gehört einer Person, auch zwei einer Person. Der Verweis ist Teil des Dokuments und
geht wie jede Änderung durch die Offline-Warteschlange. Offline: offline vollständig.

- AC-001: Angenommen der Serien-Termin „McFit“ am Di 8.12. · Wenn Enrico und Nadja dort je ein
  Training starten · Dann stehen beide Trainings am Termin Und jedes trägt Serie und „2026-12-08“
- AC-002: Angenommen Enrico ist offline · Wenn er am Termin „McFit“ ein Training startet und
  abschließt · Dann steht es sofort am Termin mit „Wird gesendet“ Und nach dem Netz sieht Nadja es am
  selben Termin
- AC-003: Angenommen ein Termin wurde zu einem einzelnen Eintrag (Bewertung „Wie war’s?“ oder
  „Einmalig“) oder die Serie wurde ab heute geändert · Wenn ich den Eintrag desselben Tags derselben
  Aktivität öffne · Dann stehen die Trainings des alten Termins dort (Unit)

**REQ-002 — Löschen lässt das Training stehen.** Wird der Eintrag, die Serie oder die Aktivität
gelöscht, bleibt das Training mit allen Daten; nur der Verweis wird leer. Ein Training, das noch auf
einen gelöschten oder fremden Eintrag zeigt (Warteschlange, alter Stand), wird ohne Verweis
gespeichert, nicht abgelehnt. Offline: offline vollständig.

- AC-004: Angenommen Enricos Training hängt am Eintrag „McFit“ · Wenn der Eintrag gelöscht wird ·
  Dann bleibt das Training mit Dauer und Sätzen Und sein Verweis ist leer Und alle Geräte sehen das
  nach dem Abgleich (pgTAP + Unit)
- AC-005: Angenommen ein Training hängt an einem Termin der Serie · Wenn die Serie oder ihre Aktivität
  gelöscht wird · Dann bleibt das Training Und Serie und Tag sind leer (pgTAP)
- AC-006: Angenommen Enricos Gerät sendet offline später ein Training mit dem Verweis auf einen
  inzwischen gelöschten Eintrag · Wenn es ankommt · Dann ist es „gespeichert“ ohne Verweis (pgTAP)
- AC-007: Angenommen ein Training mit dem Verweis auf einen Eintrag oder eine Serie eines anderen
  Haushalts · Wenn es gespeichert wird · Dann ist es ohne Verweis gespeichert Und der fremde Eintrag
  bleibt unberührt und unsichtbar (pgTAP)

**REQ-003 — Regeln des Servers.** Entweder Eintrag oder Serie, nie beides; Serie nur mit Tag, Tag nur
mit Serie. Fehlt ein Verweis-Feld im gesendeten Dokument (ältere App-Version), bleibt der
gespeicherte Verweis. Neue Verknüpfungen setzen „zuletzt geändert von“; das Leeren durch Löschen
nicht. Mandant und Abmeldung wie Spec 0111. Offline: entfällt (Regel des Servers).

- AC-008: Angenommen ein Dokument mit Eintrag und Serie zugleich, mit Serie ohne Tag oder mit
  ungültigem Tag · Wenn es gespeichert wird · Dann lehnt der Server ab (pgTAP) Und das Schema in
  `packages/core` ebenso (Unit)
- AC-009: Angenommen ein Training mit Verweis · Wenn ein Dokument ohne die Verweis-Felder kommt ·
  Dann bleibt der Verweis (pgTAP)
- AC-010: Angenommen ein Mitglied eines anderen Haushalts oder abgemeldet · Wenn es einen Verweis
  setzt oder liest · Dann sieht es nichts Und nichts ändert sich (pgTAP)

### Kalender

**REQ-004 — Kalender in Sport.** _Ersetzt durch Spec 0150, REQ-006: eigene Kalenderseite in Sport, keine Ansicht „Nur Sport“ mehr in Zuhause._ Sport bekommt den Tab „Kalender“ (`/sport/kalender`, Handy: „Heute ·
Trainings · ⊕ · Kalender“, Desktop in der Seitenleiste) mit derselben Kalender-Seite wie Zuhause
(Woche, Monat, Jahr, Wischen, Tages-Fenster). Oben der Schalter „Nur Sport“ (an): nur Einträge und
Termine von Aktivitäten mit Sportart; aus: alle Einträge. Einträge mit Training tragen eine Hantel.
Es gibt kein Hinzufügen, kein Verschieben, keine Haushaltszeile, keine Reisen, keine Einkaufsliste,
keine Wochenkarte und keine Auswahl; oben rechts „In Zuhause öffnen ↗“ mit derselben Ansicht. Kein
Sprung führt in eine Zuhause-Adresse innerhalb von Sport. Offline: offline lesend (Einträge aus dem
lokalen Speicher; Zuhause öffnen braucht Netz nicht, ist aber ein Wechsel der App).

- AC-011: Angenommen „McFit“ (Krafttraining) am Di und „Lasagne“ am Di · Wenn ich in Sport „Kalender“
  öffne · Dann steht am Di „McFit“ Und „Lasagne“ nicht
- AC-012: Angenommen der Sport-Kalender · Wenn ich „Nur Sport“ ausschalte · Dann steht auch „Lasagne“
  da Und ein Tipp darauf öffnet das Blatt ohne Training-Abschnitt mit „In Zuhause bearbeiten ↗“
- AC-013: Angenommen der Sport-Kalender · Wenn ich ihn ansehe · Dann gibt es kein „+“ an Tagen, kein
  „Vorgemerkt“, keine Haushaltszeile und kein „Auf die Einkaufsliste“
- AC-014: Angenommen „McFit“ mit Enricos Training · Wenn ich den Sport-Kalender ansehe · Dann trägt
  „McFit“ die Hantel
- AC-015: Angenommen der Zuhause-Kalender · Wenn ich ihn wie bisher bediene · Dann verhält er sich wie
  vor dieser Spec (kein Schalter, keine Hantel; bestehende e2e und Unit-Tests grün)

**REQ-005 — Eintrag in Sport.** _Ersetzt durch 0158 (REQ-001, REQ-004): Sport öffnet das Fenster von Zuhause._ _Teilweise ersetzt durch Spec 0150, REQ-007: „Aktivität“ nur mit Trainings dort, Starten über das Start-Blatt._ Ein Tipp auf einen Eintrag oder Termin öffnet in Sport ein eigenes
Blatt: Name, Tag, Uhrzeit und wer dabei ist; „Mein Training starten“, „Mein Training öffnen“ oder
„Training eintragen“ (REQ-007); darunter **alle** Trainings an diesem Termin, jedes mit Farbe der
Person, „Nadja · Beine · läuft“, ein Tipp öffnet es; dann „Aktivität“ (Sport-Seite der Aktivität,
REQ-009) und „In Zuhause bearbeiten ↗“. Adresse `/sport/kalender?eintrag=…` bzw. `?serie=…&termin=…`.
Offline: offline vollständig (Training-Aktionen), Zuhause bearbeiten nur online sinnvoll.

- AC-016: Angenommen am Termin „McFit“ hängen „Oberkörper“ (Enrico, fertig) und „Beine“ (Nadja,
  läuft) · Wenn Enrico den Termin öffnet · Dann steht „Mein Training öffnen“ Und darunter „Enrico ·
  Oberkörper · fertig“ und „Nadja · Beine · läuft“
- AC-017: Angenommen ein unbekannter Eintrag in der Adresse · Wenn ich sie öffne · Dann schließt das
  Blatt mit „Diesen Eintrag gibt es nicht mehr“
- AC-018: Angenommen ein Termin ohne Training · Wenn ich das Blatt ansehe · Dann steht „Noch kein
  Training an diesem Termin“

**REQ-006 — Eintrag in Zuhause.** Im Blatt eines Eintrags und eines Termins einer Aktivität mit
Sportart steht in Zuhause der Abschnitt „Training“ mit „Mein Training starten / öffnen“ bzw.
„Training eintragen“ und allen Trainings daran; jeder Tipp springt nach Sport (andere Adresse, neues
Fenster bzw. die installierte Sport-App). Ohne Sportart an der Aktivität bleibt das Blatt wie bisher.
Offline: offline lesend (der Sprung lädt Sport, das aus seinem Speicher startet).

- AC-019: Angenommen „McFit“ mit Sportart „Krafttraining“ in Zuhause · Wenn ich den Termin öffne ·
  Dann steht „Training“ mit „Mein Training starten“ Und ein Tipp öffnet Sport mit dem Blatt „Training
  starten“ für diesen Termin
- AC-020: Angenommen „Kino“ ohne Sportart · Wenn ich den Eintrag öffne · Dann gibt es keinen
  Abschnitt „Training“

**REQ-007 — Mein Training am Termin.** Am Termin von heute: „Mein Training starten“ öffnet „Training
starten“ mit der ersten Sportart der Aktivität vorgewählt (die Sportarten der Aktivität zuerst) und
„Für „McFit · 18:00““; „Starten“ legt mein Training mit Verweis an. Hängt schon ein Training von mir
dort: „Mein Training öffnen“ (laufend: Trainingsmodus, sonst seine Seite); ein weiteres eigenes
startet „Noch ein Training“. Am Termin eines vergangenen Tags: „Training eintragen“ öffnet das Blatt
aus Spec 0111 mit Tag, Sportart und Verweis. Künftige Termine haben keinen Knopf. Läuft schon ein
Training von mir, führt „Starten“ wie bisher hinein (Spec 0132, Entscheidung 2). Offline: offline
vollständig.

- AC-021: Angenommen heute ist Di 8.12. und der Termin „McFit · 18:00“ · Wenn Enrico „Mein Training
  starten“ und „Starten“ tippt · Dann öffnet der Trainingsmodus Und das Training hängt am Termin
- AC-022: Angenommen Enricos fertiges Training hängt am Termin · Wenn er den Termin öffnet · Dann
  steht „Mein Training öffnen“ Und „Noch ein Training“
- AC-023: Angenommen der Termin „McFit“ am Mo 07.12. (gestern) · Wenn ich „Training eintragen“ tippe
  · Dann öffnet „Training eintragen“ mit „Mo 07.12.“ und „Krafttraining“ Und gespeichert hängt das
  Training am Termin
- AC-024: Angenommen der Termin „McFit“ am Do 10.12. (übermorgen) · Wenn ich ihn öffne · Dann gibt
  es weder „starten“ noch „eintragen“
- AC-025: Angenommen „John Reed“ mit „Krafttraining“ und „Kardio“ · Wenn ich dort starte · Dann sind
  beide zuerst angeboten Und „Krafttraining“ ist gewählt

**REQ-008 — „Im Kalender eintragen?“** _Ersetzt durch 0158, REQ-009 („Termin ändern“, „Termin wählen“)._ _Ersetzt durch 0158, REQ-009 („Termin ändern“/„Termin wählen“)._ Nach „Fertig“ eines Trainings ohne Verweis fragt die Seite
des Trainings „Im Kalender eintragen?“: zuerst die Sport-Termine desselben Tags („An „McFit · 18:00“
hängen“, offline möglich), dann „Neu eintragen“ mit den Aktivitäten mit dieser Sportart zuerst
(legt einen Eintrag am Tag des Trainings mit Uhrzeit des Starts und mir als „dabei“ an und hängt das
Training daran; nur online), und „Nein danke“. Ohne Sport-Aktivität und ohne Termin an dem Tag fragt
sie nicht. Dieselbe Wahl gibt es auf der Seite jedes Trainings ohne Verweis als „Im Kalender
eintragen“; mit Verweis steht dort „Kalender: McFit · Di 8.12. · 18:00 ›“. Offline: offline
vollständig fürs Anhängen, nur online fürs neue Eintragen („Offline – zum Eintragen brauchst du
Netz“).

- AC-026: Angenommen Enrico schließt „Oberkörper“ ohne Termin ab und am Tag steht „McFit · 18:00“ ·
  Wenn er „An „McFit · 18:00“ hängen“ tippt · Dann steht auf der Seite „Kalender: McFit · Di 8.12. ·
  18:00“
- AC-027: Angenommen kein Termin an dem Tag, die Aktivität „McFit“ mit „Krafttraining“ · Wenn Enrico
  online „Neu eintragen“ und „McFit“ wählt · Dann steht „McFit“ am Tag des Trainings im Kalender Und
  das Training hängt daran
- AC-028: Angenommen offline · Wenn die Frage erscheint · Dann ist „Neu eintragen“ aus mit „Offline –
  zum Eintragen brauchst du Netz“
- AC-029: Angenommen ein Haushalt ohne Aktivität mit Sportart und ohne Termin am Tag · Wenn ein
  Training fertig wird · Dann erscheint keine Frage

**REQ-009 — „Trainings hier“ an der Aktivität.** Die Seite einer Aktivität mit Sportart zeigt in
Zuhause den Abschnitt „Trainings hier“ (alle Trainings an Einträgen und Terminen dieser Aktivität,
neueste zuerst, höchstens 10 mit „Alle n“); ein Tipp springt nach Sport. Sport hat eine eigene
kleine Seite der Aktivität (`/sport/kalender/aktivitaet/<id>`, aus dem Eintrag-Blatt) mit Name,
Sportarten, „Trainings hier“ (mit Personen-Filter) und „In Zuhause öffnen ↗“. Offline: offline
lesend.

- AC-030: Angenommen „McFit“ mit Trainings an zwei Terminen · Wenn ich die Aktivität in Zuhause öffne
  · Dann steht „Trainings hier“ mit beiden, neueste zuerst
- AC-031: Angenommen eine Aktivität mit Sportart ohne Training · Wenn ich sie öffne · Dann steht
  „Noch keine Trainings hier“; ohne Sportart gibt es den Abschnitt nicht

### Personen und Zeit

**REQ-010 — „Alle · Nur ich“ überall in Sport.** Auf „Heute“, „Trainings“, im Kalender und auf der
Aktivität-Seite steht oben der Personen-Filter von Spec 0137 („Alle · Nur ich · Nadja“); er startet
auf „Alle“ und wird auf dem Gerät gemerkt, für alle Sport-Seiten gemeinsam (Entscheidung 29). „Nur ich“ zeigt nur meine Trainings; im Kalender Einträge,
bei denen ich dabei bin (leer = alle) oder an denen ein Training von mir hängt. Jede Trainings-Zeile
trägt die Farbe der Person (Spec 0130). In einem Haushalt mit einer Person gibt es keinen Filter.
Offline: offline vollständig (nur Anzeige).

- AC-032: Angenommen Trainings von Enrico und Nadja · Wenn Enrico „Nur ich“ wählt · Dann stehen auf
  „Heute“ und „Trainings“ nur seine Und nach dem Neuladen ist „Nur ich“ noch gewählt
- AC-033: Angenommen „Nur ich“ und nur Nadja hat Trainings · Wenn Enrico „Trainings“ öffnet · Dann
  steht „Du hast noch keine Trainings“ mit „Alle zeigen“
- AC-034: Angenommen ein Termin nur mit Nadja als „dabei“ und ohne Training von Enrico · Wenn Enrico
  im Kalender „Nur ich“ wählt · Dann ist der Termin weg (Unit)
- AC-035: Angenommen ein Haushalt nur mit Enrico · Wenn er Sport öffnet · Dann gibt es nirgends
  „Alle · Nur ich“

**REQ-011 — Tag und Woche.** Ein Training gehört zu seinem Tag `date` (der Kalendertag des Geräts
beim Start bzw. beim Eintragen), auch wenn es über Mitternacht läuft oder die Zeitzone wechselt.
Die Woche läuft Mo–So nach diesem Tag. Die Woche auf „Heute“ zeigt das Duell der Woche von Spec 0137
(je Person, nach dem Filter; Entscheidung 31). Offline: offline vollständig.

- AC-036: Angenommen ein Training startet So 06.12. 23:30 und ist Mo 00:40 fertig · Wenn ich das
  Duell am Mo 07.12. ansehe · Dann zählt es nicht (Unit in Spec 0137, AC-002)
- AC-037, AC-038: entfallen (Entscheidung 31).

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico nicht erreichbar; Empfehlungen des Agenten, im
Vorschau-Test prüfen):

1. **Sport-Kalender ist dieselbe Seite** (`CalendarScreen` unter dem Kontext `SportCalendarProvider`), nicht kopiert:
   Ansichten, Wischen und Adressen bleiben eine Stelle. Alles, was in Zuhause führt oder Zuhause
   ändert (Hinzufügen, Ziehen, Haushaltszeile, Reisen, Einkaufsliste, Wochenkarte, Auswahl, Blätter
   von Eintrag, Aufgabe und Reise), ist in Sport aus.
2. **Bearbeiten bleibt in Zuhause.** _(Ersetzt durch 0158, Entscheidung 1: Einträge werden in Sport wie in Zuhause bearbeitet.)_ Sport zeigt ein eigenes, schlankes Eintrag-Blatt; Zeit, Leute,
   Löschen, Bewerten macht „In Zuhause bearbeiten ↗“ (Adresse von Zuhause mit `eintrag` bzw.
   `serie`/`termin`). So gibt es in Sport keinen festen Zuhause-Pfad, der im Sport-Build auf `/sport`
   umgeleitet würde (PLAN Punkt 8).
3. **Sprünge zwischen den Builds** gehen über die Adresse des anderen Builds (`openLink`, wie „Zu
   Sport“ in den Einstellungen, Spec 0110). Innerhalb von Sport bleibt alles im Router.
4. **„Nur Sport“ = Aktivität mit mindestens einer Sportart** (`activities.sport_keys`, Spec 0130);
   Rezepte, Restaurants und Freitext sind nie Sport. Der Schalter steht in der Adresse (`alle=1` aus),
   damit Zurück und Neuladen ihn halten; Standard an.
5. **Mehrere Trainings je Termin ohne Grenze**, auch zwei einer Person (Kraft, dann Kardio): „Noch ein
   Training“. Übernehmen und Gemeinsam (Phase 6) setzen darauf auf.
6. **Verweis im Dokument**, drei Spalten an `workouts` statt einer eigenen Tabelle: das Training bleibt
   ein Dokument (ADR-0024), der Verweis reist mit der Warteschlange, offline wie online.
7. **Löschen leert den Verweis in der Datenbank** (Fremdschlüssel `on delete set null` auf die
   Verweis-Spalten; der Tag einer Serie wird im Trigger mit geleert). Ein Gerät, das noch einen alten
   Verweis sendet, bekommt „gespeichert“ ohne Verweis, keine Ablehnung (sonst „Nicht gespeichert“ für
   ein gutes Training). „Rückgängig“ eines gelöschten Eintrags bringt den Verweis nicht zurück.
8. **Fehlendes Verweis-Feld = unverändert**, `null` = leeren: eine ältere App-Version löscht keinen
   Verweis, den sie nicht kennt (wie Entscheidung 12 von 0132).
9. **Zu einem Eintrag gewordener Termin** (Bewertung, „Einmalig“, „Serie bearbeiten“ ab heute): der
   alte Verweis zeigt auf einen Termin, den es nicht mehr gibt. Die App ordnet solche Trainings dem
   Eintrag oder Termin derselben Aktivität am selben Tag zu (`workoutsAtEntry`), ohne zu schreiben.
   Ein verschobener und dann bewerteter Termin findet sie nicht mehr (selten; Training bleibt).
10. **Starten nur am Termin von heute**, eintragen an vergangenen, nichts an künftigen (Planen ist
    Phase 6). „Heute“ ist der Kalendertag des Geräts wie beim Start (0132, Entscheidung 22).
11. **„Mein Training starten“ startet nicht ohne Blatt**: das Blatt „Training starten“ mit vorgewählter
    Sportart braucht einen Tipp mehr, zeigt aber die Wahl bei mehreren Sportarten und den Namen.
12. **Name des Trainings bleibt leer** beim Start am Termin; der Termin steht auf der Seite als
    „Kalender: McFit · …“. Sonst hießen alle McFit-Trainings gleich und die Sportart verschwände.
13. **„Im Kalender eintragen?“ auf der Seite des Trainings**, nicht im Trainingsmodus: „Fertig“ öffnet
    die Seite mit `?eintragen=1`; dort steht die Frage als Blatt. Neu eintragen ist ein normaler
    Kalender-Schreibweg (online), danach hängt die Warteschlange das Training daran – erst wenn der
    Server den Eintrag hat (`commitWatched`), sonst fände `save_workout` ihn nicht.
14. **Neuer Eintrag:** Tageszeit aus der Startzeit über die Tageszeiten des Haushalts (sonst die
    letzte), Uhrzeit = Start, „dabei“ = Person des Trainings.
15. **Sport-Seite der Aktivität** unter `/sport/kalender/aktivitaet/<id>` im Stapel des Kalenders, weil
    man sie vom Termin aus öffnet; nur lesen, ändern in Zuhause.
16. **Filter auf dem Gerät gemerkt** (`sportPersonFilters` in den lokalen Einstellungen, je
    angemeldeter Person eine Wahl für alle Sport-Seiten), nicht in der Adresse: Konzept „wird je Person gemerkt“; ein geteilter Link
    zeigt so immer, was der Empfänger gewählt hat. Ohne zweites Mitglied kein Filter.
17. **Eine Person im Kalender** _(Ersetzt durch 0158, Entscheidung 4.)_ („Nur ich“ oder „Nadja“): sie ist dabei (leere Liste = alle) oder ein
    Training von ihr hängt dort.
18. **Woche Mo–So nach `date`**, nicht nach `started_at`: der Tag ist der, an dem man trainiert hat
    (Start vor Mitternacht), und er ändert sich nicht mit der Zeitzone (PLAN Punkt 28).
19. **Tab-Leiste „Heute · Trainings · ⊕ · Fortschritt · Kalender“** (Handy, fünf Tabs, ⊕ in der Mitte,
    Konzept 10; „Fortschritt“ kam mit Spec 0137). Seitenleiste: „Heute“, „Trainings“, „Kalender“;
    „Fortschritt“ steht dort unter „Auswertung“ (Spec 0137, Entscheidung 13).
20. **Hantel nur im Sport-Kalender** _(Ersetzt durch 0158: ein Kalender.)_; der Zuhause-Kalender bleibt unverändert (AC-015).
21. **Cache-Version 36** (0134 nahm 34, 0135 nahm 35).
22. **Datum wie in der App** („Di 8.12.“ über `choreDayLabel`), nicht „Di 08.12.“; AC-026 so
    angepasst.
23. **Neuer Eintrag ohne Startzeit** (nachträglich ohne Uhrzeit): Tageszeit wie für 18:00, der Eintrag
    bekommt keine Uhrzeit.
24. **„Noch ein Training“ ist aus, solange ein Training von mir läuft**: erst beenden, dann das nächste
    (der Trainingsmodus kennt nur ein laufendes Training).
25. **Datum im Blatt geändert = kein Verweis**: wer „Nachträglich eintragen“ am Termin auf einen anderen
    Tag stellt, hängt das Training nicht an den Termin.
26. **Termin gibt es nicht mehr** (Eintrag oder Serien-Termin gelöscht, Link veraltet): Hinweis „Diesen
    Eintrag gibt es nicht mehr“, Blatt zu (AC-017).
27. **Leere Zustände in Sport**: „Nur ich“ ohne eigene Trainings zeigt „Du hast noch keine Trainings“
    mit „Alle zeigen“ (Heute, Trainings, Aktivität); unbekannte Aktivität zeigt „Aktivität nicht
    gefunden“.
28. **Tipp auf den aktiven Tab „Kalender“** springt auf heute, wie in Zuhause (`tabPressAction`).
29. **Ein Personen-Filter für ganz Sport:** der von Spec 0137 (`useSportPeople`,
    `SportPersonFilterControl`, Handy Menü „Alle ▾“ über dem Titel, sonst Chips; gemerkt je
    angemeldeter Person in `sportPersonFilters`). Der eigene Filter „Alle · Nur ich“ (Einstellung
    `sportPersonFilter`) ist darin aufgegangen; dadurch gibt es auch „Nadja“ als Wahl. Leerer Zustand
    bei einer gewählten Person: „Du hast noch keine Trainings“ bzw. „Nadja hat noch keine Trainings“
    mit „Alle zeigen“.
30. **„Zuletzt“ auf „Heute“ folgt dem Filter** (AC-032); Schnellstart und Timer nicht.
31. **Keine Zeile „Diese Woche“:** das Duell der Woche (Spec 0137) zeigt dieselbe Woche Mo–So nach
    `date` je Person; eine zweite Zahl darüber wäre doppelt. AC-037 und AC-038 entfallen.

## Daten

- **`workouts` neu:** `plan_entry_id uuid` (→ `meal_plan_entries (household_id, id)`, `on delete set
null (plan_entry_id)`), `series_id uuid` (→ `activity_series (household_id, id)`, `on delete set null
(series_id)`), `occurrence_date date`; Prüfung `workouts_link_valid` (nicht Eintrag und Serie
  zugleich; Serie ⇔ Tag; Tag 2020 bis 2100); Indizes je Verweis; Grants insert/update auf die drei
  Spalten. `guard_workout` leert den Tag ohne Serie und setzt `updated_by` bei neuer Verknüpfung.
  `save_workout` liest `plan_entry_id`, `series_id`, `occurrence_date` (fehlend = unverändert bzw. leer
  beim Anlegen), leert Verweise auf Fehlendes oder Fremdes. `sync_pull`, `delete_workout`, RLS
  unverändert.
- **Dokument** (`WorkoutSchema`): `planEntryId`, `seriesId`, `occurrenceDate` (je `null` als Standard).
- **Auf dem Gerät:** der Personen-Filter von Spec 0137 (`sportPersonFilters`). Cache-Version 36.
- **Personenbezogen:** nichts Neues; der Verweis sagt, an welchem Termin jemand trainiert hat (für den
  Haushalt sichtbar wie das Training selbst).

## Risiken

| Risiko                                                                            | Gegenmaßnahme                                                                                                        | Test                   |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Verweis auf Eintrag/Serie eines fremden Haushalts verrät oder verknüpft           | zusammengesetzter Fremdschlüssel mit `household_id`; `save_workout` leert ihn                                        | pgTAP (AC-007)         |
| Fremder Haushalt oder Abgemeldete lesen/setzen Verweise                           | RLS und Grants von 0111 unverändert, neue Spalten in denselben Policies                                              | pgTAP (AC-010)         |
| Gelöschter Eintrag lässt ein wartendes Training scheitern („Nicht gespeichert“)   | `save_workout` leert fehlende Verweise statt abzulehnen                                                              | pgTAP (AC-006)         |
| Löschen von Eintrag/Serie/Aktivität löscht Trainings mit                          | `on delete set null`, nie `cascade`                                                                                  | pgTAP (AC-004, AC-005) |
| Ältere App löscht den Verweis beim Speichern                                      | fehlendes Feld = unverändert                                                                                         | pgTAP (AC-009)         |
| Halber Zustand bei „Neu eintragen“ (Eintrag ohne Verweis)                         | erst Eintrag bestätigt, dann Training; scheitert das zweite, bleibt nur der Eintrag                                  | Unit (Reihenfolge)     |
| Neuer Eintrag kommt nach dem Training an, Verweis geht verloren                   | `commitWatched` wartet auf den Server, erst dann die Warteschlange                                                   | Unit + e2e (AC-027)    |
| Fester Zuhause-Pfad im Sport-Build leitet auf `/sport` um                         | Sport-Variante ohne Zuhause-Blätter; Zuhause nur über `openLink`                                                     | e2e (AC-012, AC-013)   |
| Zuhause-Kalender ändert sich unbemerkt                                            | Sport nur per Kontext; bestehende Tests unverändert grün                                                             | e2e/Unit (AC-015)      |
| Serien-Termin an einem Tag, an dem die Serie nicht stattfindet (Gerät sendet ihn) | nur derselbe Haushalt; die App zeigt ihn nur am echten Termin; bewusst nicht geprüft (Hinweis aus `/security-check`) | –                      |
| Migration bricht bestehende Zeilen oder wartende Einträge alter Form              | neue Spalten nullbar, fehlende Felder erlaubt                                                                        | pgTAP (Dokument 0132)  |

## Umsetzung

- [x] 1. core: Verweis im `WorkoutSchema`, `workoutsAtEntry`, `workoutsAtActivity`, Sport-Einträge,
      Personen-Filter, Woche, Start-Regeln am Termin rot, dann grün (AC-003, AC-008, AC-034, AC-036)
- [x] 2. Migration und pgTAP rot, dann grün (AC-004 bis AC-010)
- [x] 3. api: Mapping, Dokument, Fake-Server, Befehle (Start mit Verweis, anhängen, neu eintragen),
      Hooks, Cache-Version, Typen
- [x] 4. Oberfläche: Sport-Kalender, Eintrag-Blatt Sport, Abschnitt in Zuhause, Start und Eintragen
      mit Verweis, „Im Kalender eintragen?“, Aktivität (Zuhause und Sport), Filter
- [x] 5. Glossar (Sport-Kalender, Training am Termin, Personen-Filter)
- [x] 6. e2e `rundgang-sport-0136.spec.ts` mit eigener Konfiguration ohne Reset
- [x] 7. `/security-check` und `spec-auditor`; Funde beheben oder unter „Risiken“
- [x] 8. Selbsttest: Desktop und Handy (Playwright), iPhone-Simulator, hell und dunkel; Zuhause-Kalender
      unverändert
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` und `pnpm exec supabase test db`
      grün

## Nachweis

Stand 11.12.2026, Zweig `feat/0136-sport-kalender` auf `feat/sport` (nach 0134, 0135 und 0137).

- **Rot, dann grün** (Läufe in `tmp/0136/`): core `calendar-link` (Suite fehlte, dann 22 Tests),
  `linkedEntry`/Beschriftung, Adress-Parameter (2 rot), Tab-Tipp auf heute (`place`), Filter nach
  Zusammenführung mit 0137 (2 rot, dann 19/19); Cache-Version 36 nach 0135 (rot „expected 35 to be 36“); api `commands-sport-calendar.backend.test.ts` (5 rot);
  pgTAP `workouts_calendar_link.test.sql` (39 rot, ohne Migration), dann 39/39; e2e AC-017 rot
  (Serien-Termin ohne Hinweis), dann grün.
- **`pnpm format:check && pnpm check`** grün: core 3241, api 1371 (22 übersprungen), ui 2352, edge
  583, foundry 44 Tests; Lint und Typen ohne Fehler. **`pnpm build:web`** grün (mit
  `EXPO_PUBLIC_*_WEB_ORIGIN`).
- **`pnpm exec supabase test db`** (geteilte lokale DB, ohne Reset): 82 von 84 Dateien grün, darunter
  `workouts_calendar_link` 39/39. Rot nur durch Migrationen anderer Agenten in der geteilten DB, die
  nicht auf diesem Zweig liegt (`sport_goals`): `manage_household` 55, `sync_pull` T6. CI prüft auf frischer DB.
- **e2e** `rundgang-sport-0136.spec.ts` (eigene Konfiguration `tmp/0136/pw.config.ts`, kein Reset):
  6/6 Handy und 6/6 Desktop; `rundgang-sport-fortschritt-0137.spec.ts` mit diesem Stand 3/3 Handy und
  3/3 Desktop; Zuhause `kalender-serie-monat-0084` und `kalender-wischen-0034` 8 grün, 1 übersprungen
  (AC-015). Testdaten „Sport0136“ danach gelöscht.
- **Sicherheit:** `/security-check` (security-auditor) 0 kritisch/hoch/mittel/niedrig, 2 Hinweise:
  Serien-Tag ungeprüft (unter „Risiken“), Löschen im pgTAP ohne Rolle (behoben: als Mitglied).
- **spec-auditor:** Lücken AC-017 (Serie), AC-019, AC-028, AC-031 mit e2e geschlossen; Abweichungen
  als Entscheidungen 1, 22–28 festgehalten. Ohne eigenen Test, im Selbsttest geprüft: AC-002
  (Start offline am Termin), AC-025 (Vorwahl der Sportart), AC-033 (leerer Zustand „Nur ich“),
  AC-035 (ein Haushalt mit einer Person; auf der geteilten DB nicht nachstellbar, Unit in 0137 AC-004).
- **Selbsttest** (Playwright, Bilder in `tmp/0136/shots/`): Desktop hell Woche, „Nur Sport“ aus,
  Termin-Blatt, Start am Termin, Fertig mit Frage, Anhängen, Monat, Jahr, Aktivität in Sport; Handy
  hell und dunkel Kalender, Blatt, Monat, Filter-Menü, fünf Tabs; Zuhause Kalender, Termin mit
  „Training“, Kino ohne, Aktivität mit „Trainings hier“. iPhone-Simulator (iPhone 18 Pro) hell und
  dunkel: Kalender, Termin-Blatt, Start-Blatt (Blatt öffnet leicht gescrollt, „Für …“ erst nach oben
  wischen sichtbar – bestehendes Blatt-Verhalten).
