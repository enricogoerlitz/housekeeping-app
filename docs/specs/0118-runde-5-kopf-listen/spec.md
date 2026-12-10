---
status: umgesetzt
datum: 2026-12-10
---

# 0118 — Runde 5: Kopf, Leisten, Listen, Start

**Quelle:** UX-Review Runde 4 vom 10.12.2026 (`tmp/ux-review-4/REVIEW.md`), Bereich „Kopf,
Leisten, Listen und Start“: offene Punkte R-11, R-13, R-16, R-26 aus Runde 3 und die neuen Befunde
V-11, V-12, V-13, V-14, V-38, V-39, V-40, unsicher V-41. Enrico hat alle „sollte“- und „Nice to
have“-Befunde freigegeben. **Kritischer Pfad:** nein (Darstellung und Bewegung; geschrieben wird
nur, was „Ein andermal“ schon schreibt).

## Ziel

Auf dem Handy steht nach dem Scrollen nichts mehr halb unter dem Kopf: Der große Titel und die
Werkzeugleiste sind ganz da oder ganz weg, kurze Listen federn an ihren Anfang zurück, das
Zurückfedern am Ende holt keine Leiste heraus, und solange ein Finger liegt, rastet nichts ein.
„Einkaufen“ gleitet in einem Schritt herein, „Ein andermal“ klappt die Zeile an ihrer Stelle zu.
Der Start zeigt ein einziges ruhiges Bild – Name und Balken – das über der Übersicht ausblendet.

## Nicht-Ziele

- Die Knopfzeile „Einkaufen / + Aus Kalender“ der Einkaufsliste, der Kopf der Einkaufsliste und
  „Fertig“ in „Einkaufen“ ändern sich nicht; das baut Spec 0119 um (V-13 dorthin verschoben).
- Kein neues Verhalten auf Tablet und Desktop; der Kopf dort bleibt, wie er ist.
- Das iOS-Startbild selbst (die PNGs aus Spec 0044) und seine Auswahl durch iOS bleiben, wie sie
  sind (V-41, Entscheidung 5).

## Schon erledigt

- V-38, Aufklappen: Die Jahre des Zeitraum-Filters klappen schon mit `Unfold` (Spec 0090) auf und
  zu; im Video wächst das Blatt nach ~0,1 s Zeichenzeit in zwei, drei Bildern. Nicht geändert.

## Anforderungen

### Kopf und Werkzeugleiste (Handy)

**REQ-001 — Kein großer Titel bleibt halb unter der Leiste (R-26).** Hört das Scrollen auf, während
der große Titel teils unter der Leiste steht, rastet die Seite: zuletzt nach unten gescrollt geht
er ganz darunter (der kleine Titel erscheint), zuletzt nach oben kommt er ganz heraus. Offline:
offline vollständig.

- AC-001: Angenommen Handy, Übersicht oben · Wenn ich 20 pt nach unten scrolle und loslasse · Dann
  steht die Seite nach 1 s tiefer als 30 pt Und der kleine Titel im Kopf ist ganz zu sehen
- AC-003: Angenommen ein großer Titel von 60 pt, 20 pt unter der Leiste · Wenn das Scrollen
  zuletzt nach oben ging · Dann rastet die Seite auf 0 Und zuletzt nach unten auf 60

**REQ-002 — Das Zurückfedern am Ende holt die Werkzeugleiste nicht (V-11).** Federt die Seite
unter ihr Ende hinaus und zurück, zählt das nicht als Hochscrollen: Die Werkzeugleiste bleibt weg.
Offline: offline vollständig.

- AC-004: Angenommen Handy, Seite am Ende, Werkzeugleiste weg · Wenn sie über das Ende hinaus
  federt (scrollTop größer als das Ende) und zurückkommt · Dann bleibt die Werkzeugleiste ganz
  unter dem Kopf

**REQ-003 — Kurze Listen federn an den Anfang zurück (V-12).** Reicht eine Seite nicht, um die
Werkzeugleiste ganz zu verstecken, federt sie aus der ersten Hälfte ihres Wegs an den Anfang
zurück; weiter unten kommt die Leiste ganz heraus, das Ende bleibt erreichbar. Offline: offline
vollständig.

- AC-005: Angenommen Handy, Erleben › Restaurants, die Liste nur 60 pt länger als das Fenster ·
  Wenn ich 20 pt scrolle und loslasse · Dann steht die Seite nach 1 s wieder bei 0 Und weiter
  unten (ab der Hälfte) bleibt sie stehen und die Leiste kommt ganz heraus

**REQ-004 — Nie unter dem liegenden Finger (R-11).** Solange ein Finger auf der Seite liegt,
rastet nichts ein; erst sein Abheben lässt die Seite einrasten. Das Einrasten gleitet in ~0,3 s,
mit „Bewegung reduzieren“ sofort, und ein neuer Finger hält es an. Offline: offline vollständig.

- AC-006: Angenommen Handy, Übersicht · Wenn ich auf der Tagesleiste 30 pt hochziehe und 0,8 s
  liegen bleibe · Dann steht die Seite still Und nach dem Abheben rastet sie ein

**REQ-005 — Wieder geöffnete Liste zeigt den kleinen Titel (R-13).** Öffnet eine Liste an ihrer
gemerkten Stelle, liegt der große Titel unter der Leiste und der kleine Titel steht im Kopf.
Offline: offline vollständig.

- AC-007: Angenommen Handy, „Artikel“ war 600 pt gescrollt · Wenn ich „Artikel“ verlasse und
  wieder öffne · Dann ist der kleine Titel ganz zu sehen Und der große endet nicht unter der Leiste

### Listen

**REQ-006 — „Einkaufen“: die Tab-Leiste geht mit der Liste (V-14).** Öffnet sich „Einkaufen“ (und
jede Seite, die die Tab-Leiste verdeckt), bleibt die Tab-Leiste an der alten Seite und gleitet mit
ihr hinaus; die Liste darunter springt nicht. Offline: offline vollständig (das Öffnen von
„Einkaufen“ geht offline, Spec 0108).

- AC-008: Angenommen Handy, Liste › Einkaufsliste · Wenn ich „Einkaufen“ antippe · Dann steht das
  Feld „Was fehlt?“ der Liste in den ersten Bildern an derselben Stelle wie vorher

**REQ-007 — Knopfzeile der Einkaufsliste (V-13).** Verschoben nach 0119: Die Knopfzeile wird dort
zum schwebenden Knopf; diese Spec fasst sie nicht an. AC-002 entfällt.

**REQ-008 — „Ein andermal“ klappt zu, „Rückgängig“ klappt auf (V-39).** In „Einkaufen“ klappt die
Zeile, die ich „ein andermal“ einkaufe, an ihrer Stelle in ~200 ms zu, bei der letzten mit ihrem
Bereichskopf; „Rückgängig“ und „Heute doch“ klappen sie an ihrer Stelle wieder auf. Offline:
offline vollständig (Spec 0108).

- AC-022: Angenommen eine offene Zeile · Wenn sie „ein andermal“ geht · Dann wird ihre Höhe in
  200 ms zu 0 Und die Zeilen darunter rücken mit
- AC-023: Angenommen dieselbe Zeile kommt mit „Rückgängig“ zurück · Wenn sie erscheint · Dann
  beginnt sie zugeklappt und gleitet auf

**REQ-012 — Zeitraum-Filter: lesbare Zusammenfassung (V-38).** Gemischte Auswahl aus Monaten und
ganzen Jahren heißt z. B. „Dez 2026 · ganz 2027“, in zeitlicher Folge. Offline: offline
vollständig.

- AC-020: Angenommen „Dezember 2026“ und „2027“ gewählt · Wenn der Filterknopf beschriftet wird ·
  Dann steht „Dez 2026 · ganz 2027“
- AC-021: Angenommen ein Jahr im Zeitraum-Filter · Wenn ich es aufklappe · Dann gleiten die Monate
  auf (schon so, siehe „Schon erledigt“)

### Start

**REQ-009 — Ein Bild vom Start bis zur Übersicht (R-16).** Das statische Startbild (Name und
Balken) bleibt durch den ganzen Start der App – Schriften, Sitzung, Cache – bis Anmeldung,
Übersicht oder „Kein Haushalt“ zeigen können, und blendet dann in 0,2 s über ihnen aus. Das eigene
„Wird geladen“ der App zeigt darunter nur die Hintergrundfarbe, nie einen zweiten Namen.
Offline: offline vollständig.

- AC-009: Angenommen angemeldet, Neuladen · Wenn die App startet · Dann steht in jedem Bild das
  Startbild oder die Übersicht Und das eigene „Wird geladen“ zeigt nie „Housekeeping“
- AC-010: Angenommen derselbe Start · Wenn die Übersicht gezeichnet ist · Dann steht sie unter dem
  Startbild, das danach in 0,2 s ausblendet (kein harter Schnitt)

**REQ-010 — Startbild ohne Sprung (V-40).** Name und Balken blenden erst nach dem ersten Layout
ein (0,16 s Verzug, 0,2 s Einblenden), so steht der Name nie an einer vorläufigen Stelle. Offline:
offline vollständig.

- AC-011: Angenommen das App-Bündel lädt noch · Wenn die Seite ihr erstes Bild zeigt · Dann ist der
  Name unsichtbar Und danach ganz zu sehen

**REQ-011 — Dunkler Kaltstart (V-41).** Bewusst nicht gebaut (Entscheidung 5). Nachgestellt: iOS
wählt das Startbild beim Hinzufügen zum Home-Bildschirm und behält es.

## Entscheidungen

1. „Kurz“ heißt: Die Seite reicht nicht, um die Werkzeugleiste (bzw. den großen Titel) ganz zu
   verstecken. Aus der ersten Hälfte ihres Wegs federt sie an den Anfang, danach kommt die Leiste
   ganz heraus. Ersetzt Spec 0092, AC-018 („bleibt so stehen“). `headerSnap` löst `toolbarSnap`
   ab und rastet großen Titel und Werkzeugleiste mit einer Regel.
2. Das Einrasten scrollt selbst (rAF, 0,3 s, ausklingend) statt `scroll({ behavior: 'smooth' })`:
   WebKit führt das glatte Scrollen unter einem neuen Finger weiter.
3. Der Scrollwert über dem Ende (iOS-Gummiband) wird für den Kopf auf das Ende begrenzt.
4. V-14: Jede Karte des Stapels unter einer Seite, die die Tab-Leiste verdeckt (`einkaufen`,
   `kochen`, `ki-agent`), trägt eine Kopie der Tab-Leiste und ihren Platz; die echte Leiste geht
   sofort, die Kopie gleitet mit. Das Hereingleiten bleibt so lang wie das Zeichnen von
   „Einkaufen“ es zulässt (im Simulator ~0,15 s sichtbar).
5. V-41 nicht gebaut: Im Simulator nachgestellt, Ursache ist iOS. Eine hell hinzugefügte Web-App
   zeigt im Dunkelmodus ~4,8 s (Dev-Server) das helle Startbild, eine dunkel hinzugefügte im
   Hellmodus das dunkle. Die `prefers-color-scheme`-Varianten zählen nur beim Hinzufügen. Eine
   Mittelfarbe für beide sähe in beiden Modi falsch aus. Abhilfe: Web-App im meist genutzten Modus
   neu hinzufügen. In der Produktion steht das Startbild nur bis zum ersten Bild der Seite (aus dem
   Service-Worker-Cache), also deutlich kürzer.
6. V-40, Weißblitz: Bleibt. Zwischen iOS-Startbild und erstem Bild der Seite blendet iOS über eine
   noch leere, weiße Web-Ansicht (~0,1 s). Die Seite kann davor nichts zeichnen. Der Sprung ist
   behoben (REQ-010).
7. Das Startbild steht jetzt auf der Hintergrundfarbe des gespeicherten Themes (`--boot-bg` aus
   `theme-boot.js`), damit das Ausblenden die Übersicht freigibt statt über ihr zu schweben.

## Daten

Nichts Neues. „Ein andermal“ und „Rückgängig“ schreiben wie bisher (Spec 0102, 0108).
Entfällt: nichts.

## Umsetzung

- [x] 1. `headerSnap` mit großem Titel und kurzer Seite, `pageEnd` (AC-001, AC-003, AC-004, AC-005)
- [x] 2. Finger zählen, Einrasten erst nach dem Abheben, eigenes Einrast-Scrollen (AC-006)
- [x] 3. Wiederhergestellte Liste setzt ihre Stelle nach dem Messen des großen Titels neu (AC-007)
- [x] 4. Tab-Leisten-Kopie an der Karte unter „Einkaufen“, „Kochen“, KI-Agent (AC-008)
- [x] 5. „Ein andermal“: Zeile klappt an ihrer Stelle zu und wieder auf, `Unfold arrive` (AC-022, AC-023)
- [x] 6. Zeitraum-Beschriftung „Dez 2026 · ganz 2027“ (AC-020)
- [x] 7. Startbild bleibt bis zum Ende des Starts, blendet aus und ein; `lib/boot-splash.ts`
      (AC-009, AC-010, AC-011)
- [x] Nachweis: `pnpm format && pnpm check` grün, e2e `rundgang-kopf-listen-0118` gegen den
      eigenen Server, Simulator vorher/nachher

## Nachweis

Gebaut am 10.12.2026 auf `feat/0118-runde-5-kopf-listen`, geprüft gegen den eigenen Dev-Server
(Port 8125, gemeinsame lokale Datenbank) und im iPhone-Simulator (iPhone 17e, Safari und als
Web-App vom Home-Bildschirm). Belege unter `tmp/0118/` (nicht eingecheckt).

- Unit rot zuerst: `header-motion.test.ts` 11 von 26 rot (AC-003, AC-005 und die an `headerSnap`
  angepassten Fälle aus 0092/0104); `shell.test.tsx` AC-001, AC-006 und 0092 AC-017 rot, AC-004
  ohne Begrenzung rot (`translateY(-60px)` statt `-110px`); `header-scroll.test.tsx` „Touch ohne
  Fingerliste“ rot (TypeError); `trip-list.test.ts` AC-020 rot; `unfold.test.tsx` AC-022/AC-023
  rot. Danach alle grün.
- e2e rot zuerst (`rundgang-kopf-listen-0118`, Handy 390 × 844): AC-001, AC-005, AC-006, AC-007,
  AC-008 (Feld springt 62 px) und AC-009, AC-010, AC-011 rot; danach 8/8 grün, AC-005 und
  REQ-009 je viermal hintereinander grün.
- Verwandte e2e einzeln grün, auch nach dem Rebase auf 0115: `rundgang-uebergaenge-kopf-0092`,
  `rundgang-uebersicht-kopf-0086` und `rundgang-wischen-runde5-0115` (27; zwei Läufe unter
  Volllast des Rechners zeitbedingt rot, einzeln wiederholt 4/4 grün),
  `rundgang-schneller-start-0093` REQ-004 (2). Rot nur wegen der Seed-Daten von heute
  („Lasagne“ fehlt, die Datenbank wurde nicht zurückgesetzt): 0093 AC-001, AC-013, AC-005. Nicht
  gelaufen: `rundgang-ein-andermal-0102`, `rundgang-einkaufsgang-0108` (beenden den Einkaufsgang des
  Demo-Haushalts, den andere Agents gerade nutzen), `rundgang-runde-0812-0104` (legt einen Haushalt
  an).
- Simulator vorher/nachher: R-26 großer Datum-Titel rastet unter die Leiste; V-11 Leiste bleibt
  nach dem Gummiband weg; V-12 Restaurants federn auf 0; R-13 „Artikel“ zeigt den kleinen Titel;
  V-14 Tab-Leiste gleitet mit der Liste, „Was fehlt?“ springt nicht mehr (vorher ~50 pt); V-39
  Zeile klappt an ihrer Stelle zu und mit „Rückgängig“ wieder auf (am Seitenende rückt der Inhalt,
  weil der Browser die Scrollhöhe begrenzt); R-16 vorher Systemschrift → Serifenschrift tiefer →
  harter Schnitt, nachher ein Bild, das einblendet und über der Übersicht ausblendet; V-40 Name
  steht ab dem ersten sichtbaren Bild an seiner Stelle, der Weißblitz davor bleibt
  (Entscheidung 6); V-41 nachgestellt (Entscheidung 5). Hell und dunkel geprüft, Erscheinungsbild
  danach wieder hell.
- Geschrieben wurde nur im eigenen Test: „Einkaufen“ geöffnet (Einkaufsgang des Demo-Haushalts),
  „Knoblauch“ und „Geschenkpapier“ ein andermal und zurück; „Fertig“ nie gedrückt.
- Nach dem Rebase auf 0115 und 0119 (Einkaufen als runder Knopf): `rundgang-kopf-listen-0118` 8/8
  grün, V-14 im Simulator mit dem neuen Knopf erneut geprüft (Liste und Tab-Leiste gleiten
  zusammen hinaus, „Was fehlt?“ springt nicht).
- `pnpm format:check && pnpm check` grün (20/20).
