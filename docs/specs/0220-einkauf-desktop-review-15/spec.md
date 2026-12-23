---
status: umgesetzt
datum: 2026-12-23
---

# 0220 — Einkauf und Desktop (Review 15)

**Quelle:** Review 15, Befunde L15-10 (`tmp/ux-review-15/alltag.md`), D15-02, D15-03
(`desktop.md`), C15-05, C15-06 (`code.md`), Y15-01, Y15-02 (`barrierefreiheit.md`), Z15-01,
Z15-02 (`zwei-personen.md`), A15-02, A15-04 (`android-chrome.md`). Enrico hat alle „sollte“ und
„nice-to-have“ freigegeben; Fragen ohne kritischen Pfad entscheide ich selbst. **Kritischer
Pfad:** nein. Kein Schema, keine Sync-Regel, keine Offline-Warteschlange und kein Löschweg ändern
sich; neu sind nur Hinweise, Fokus und Rückfragen auf dem Gerät.

## Ziel

Wer nur einen Markt hat, kauft gleich in dessen Laufweg ein. Im Laden sagen Hinweise die Wahrheit,
auch wenn die Partnerin gleichzeitig tippt, und mit der Tastatur bleibt der Fokus sichtbar an der
Stelle, an der man arbeitet. Am Desktop springt „Artikel bearbeiten“ nicht mehr, und was man rechts
neben einer Liste tippt, geht nicht still verloren. Am Telefon hält eine Karte „Kichererbsen-“ ganz,
und die Zurück-Taste geht in einem Fenster einen Schritt zurück.

## Nicht-Ziele

- Die Einkaufsliste bekommt keine Laufreihenfolge: Die Bereiche stehen dort in ihrer eigenen
  Reihenfolge, der Markt zählt nur in „Einkaufen“ (Spec 0006, AC-009). Siehe Entscheidung 1.
- Keine e2e-Tests (Auftrag bis zum Release). Kein Simulator in diesem Paket.
- Wer am anderen Gerät „doch da“ getippt hat, steht nicht im Hinweis: Ein Posten merkt sich nicht,
  wer „nicht da“ zurückgenommen hat (Entscheidung 3).

## Anforderungen

### Einkaufen

**REQ-001 — Der einzige Markt ist vorausgewählt.** Hat der Haushalt genau einen Markt und wurde auf
dem Gerät keiner gewählt (oder der gewählte bzw. der Standardmarkt ist gelöscht), beginnt
„Einkaufen“ mit ihm. „Ohne Markt – nach Bereichen“, auf dem Gerät gewählt, bleibt. Quelle: L15-10.
Offline: aus dem Cache.

- AC-001: Angenommen „F0220 Haushalt“ hat nur „F0220 Markt“ mit dem Laufweg Brot, Obst · Wenn ich
  „Einkaufen“ öffne · Dann steht „F0220 Markt ▾“ oben Und „Brot“ vor „Obst“

**REQ-002 — Der ⊘-Hinweis bleibt ehrlich.** Holt jemand anderes den Posten mit „doch da“ zurück,
solange mein Hinweis „„X“ unter „Woanders kaufen“ · Rückgängig“ steht, ersetzt die App ihn durch
„„X“ wurde zurückgeholt – wieder offen“, ohne „Rückgängig“. Hakt jemand ihn ab, gilt weiter Spec
0215, REQ-021. Mein eigenes „doch da“ an diesem Posten nimmt den Hinweis weg. Quelle: Z15-01.
Offline: kommt mit dem nächsten Abgleich.

- AC-002: Angenommen ich habe bei „F0220 Birne“ ⊘ getippt · Wenn ein anderes Gerät „doch da“ tippt,
  solange mein Hinweis steht · Dann sagt er „„F0220 Birne“ wurde zurückgeholt – wieder offen“
- AC-003: Angenommen der Hinweis ist abgelaufen, „Rückgängig“ wurde getippt oder ein neuer ⊘ hat ihn
  ersetzt · Wenn der alte Posten sich danach ändert · Dann ersetzt die App nichts

**REQ-003 — Der Fokus bleibt an der Stelle.** Nach „doch da“, „Ein andermal einkaufen“, „doch heute
einkaufen“ und „wieder offen“ (Tipp unter „Erledigt“) geht der Fokus der Tastatur auf die Zeile, die
an den Platz rückt, sonst die davor. War es die letzte Zeile ihres Platzes, folgt der Fokus dem
Posten an seinen neuen Platz („Ein andermal“: auf „1 ein andermal · Zeigen“). Das gilt jetzt auch
für „nicht da“. „doch da“ und „doch heute“ sagen, wohin der Posten ging. Quelle: Y15-01. Offline:
wie die Handlungen.

- AC-004: Angenommen unter „Woanders kaufen“ stehen „F0220 Brot“ und „F0220 Birne“ · Wenn ich mit
  der Tastatur „F0220 Brot doch da“ wähle · Dann liegt der Fokus auf „F0220 Birne“ Und bei der
  letzten Zeile auf dem zurückgekehrten Posten in seinem Bereich
- AC-005: Angenommen ich wähle „F0220 Brot doch heute einkaufen“ · Dann sagt der Screenreader
  „F0220 Brot wieder unter „Brot““ Und der Hinweis „„F0220 Brot“ ein andermal“ verschwindet

**REQ-004 — Fokus nie verdeckt.** In Liste und Einkaufen scrollt eine mit Tab erreichte Zeile über
die schwebende Leiste („Was fehlt?“, „+ Posten hinzufügen“). In „Erleben“ am Telefon kommen Suche,
„Kacheln“, „Filter“, „Sortierung“ und die Filter-Chips in der Tab-Folge vor den Karten. Quelle:
Y15-02 (WCAG 2.4.11). Offline: unverändert.

- AC-006: Angenommen ich gehe in „/liste“ oder „/einkaufen“ mit Tab durch alle Zeilen · Dann steht
  keine fokussierte Zeile unter der unteren Leiste
- AC-007: Angenommen ich öffne „Erleben“ am Telefon · Wenn ich mit Tab durch die Seite gehe · Dann
  kommen Suche und Filter vor der ersten Rezeptkarte Und beim Scrollen liegt die Leiste über den
  Karten und unter dem Kopf

### Desktop

**REQ-005 — „Artikel bearbeiten“ bleibt stehen.** Ende (bzw. Pos1) in einem einzeiligen Feld, dessen
Cursor schon am Ende (am Anfang) steht, tut nichts; Chromium scrollte damit das Fenster bis ans
Ende. Quelle: D15-02 (0215, REQ-006). Offline: unverändert.

- AC-008: Angenommen in „Artikel bearbeiten“ steht der Cursor am Ende von „F0220 Pfeffer“ · Wenn
  ich Ende drücke, „X“ tippe und mit Tab weitergehe · Dann bleibt das Fenster stehen Und scheitert
  das Speichern, steht „Nicht gespeichert – keine Verbindung.“ im Bild

**REQ-006 — Enter im Artikelnamen behält den Fokus.** Enter speichert den Namen, der Cursor bleibt
im Feld (Maus und Tastatur). Am Telefon geht die Tastatur weiter weg. Quelle: D15-03. Offline:
unverändert.

- AC-009: Angenommen ich habe den Namen geändert · Wenn ich Enter drücke · Dann ist er gespeichert
  Und der Fokus liegt weiter auf „Name“

**REQ-007 — Rechts Getipptes fragt vor dem Verlassen.** Neben einer Liste (Aufgaben unter „Haushalt
› Alle“, Artikel) fragen ✕, Escape, Zurück und ein Klick auf eine andere Zeile „Änderungen
verwerfen?“, solange etwas Getipptes nicht gespeichert ist. Das regelt `ListDetail` für jede
Ansicht (`useListDetailGuard`, `useListDetailClose(…, leave)`). Quelle: C15-05 (Y14-02,
Spec 0215, REQ-005). Offline: unverändert.

- AC-010: Angenommen in „Aufgabe bearbeiten“ rechts steht „Bad putzen F0220“ ungespeichert · Wenn
  ich links „Balkon gießen“ anklicke · Dann fragt die App „Änderungen verwerfen?“ Und erst
  „Verwerfen“ öffnet „Balkon gießen“
- AC-011: Angenommen dasselbe · Wenn ich ✕ klicke oder Escape drücke · Dann fragt die App
  „Änderungen verwerfen?“

### Rezepte, Übersicht, Fenster

**REQ-008 — Ein Kommentar-Entwurf geht nicht still.** Löscht jemand anderes ein Rezept, ein
Restaurant oder eine Aktivität, während ich darunter einen Kommentar tippe, sagt ein Hinweis
„„X“ wurde gelöscht. Nicht gespeichert: „…““. Lösche ich selbst, kommt nur mein Lösch-Hinweis.
Quelle: Z15-02. Offline: kommt mit dem nächsten Abgleich.

- AC-012: Angenommen ich tippe unter „F0220 Torte“ „F0220 Entwurf Kommentar“, ohne zu senden · Wenn
  Nadja das Rezept löscht · Dann steht „Dieses Rezept gibt es nicht mehr“ Und ein Hinweis sagt
  „„F0220 Torte“ wurde gelöscht. Nicht gespeichert: „F0220 Entwurf Kommentar““ Und ohne Getipptes
  kommt kein Hinweis

**REQ-009 — Kartentitel brechen wirklich am Bindestrich.** Unter „Heute geplant“ steht
„Kichererbsen-“ / „Eintopf“ auch bei drei Karten ohne „…“. Nur ein Stück, das auf „-“ endet, darf
über die Zeile ragen; ein anderes Wort, das nicht passt, wird mit „…“ gekürzt. Quelle: A15-02
(Spec 0215, AC-011). Offline: unverändert.

- AC-013: Angenommen drei Karten stehen unter „Heute geplant“ (317, 360, 412 px) · Dann steht
  „Kichererbsen-“ / „Eintopf“ ohne „…“ Und ein Wort ohne Bindestrich, das nicht passt, endet auf
  „…“ statt abgeschnitten

**REQ-010 — Zurück in einem Schritt geht einen Schritt zurück.** Hat ein Fenster einen Schritt mit
„‹ Zurück“ offen (Kalender › Hinzufügen › „als Rezept anlegen“ / „als Freitext eintragen“, Posten ›
Bereich, Vorratscheck, Artikel, „Serie bearbeiten“), tut die Zurück-Taste (Android, Browser)
dasselbe. Erst auf der ersten Stufe fragt oder schließt sie. Escape und ✕ schließen weiter.
Quelle: A15-04. Offline: unverändert.

- AC-014: Angenommen in Kalender › Hinzufügen ist „als Rezept anlegen“ für „F0220 Probe“ offen ·
  Wenn ich die Zurück-Taste drücke · Dann steht wieder die Suche mit „F0220 Probe“ da, ohne
  Rückfrage Und erst die nächste Zurück-Taste fragt „Änderungen verwerfen?“

### Tests

**REQ-011 — Abläufe statt Quelltext prüfen.** Der Ablauf des ⊘-Hinweises (REQ-002) und „Rückgängig“
nach „Liste leeren“ (Spec 0215, REQ-022) sind reine Funktionen in core und dort getestet; die
Prüfungen, die nur Aufrufe im Quelltext suchten, entfallen. Quelle: C15-06. Offline: –.

- AC-015: Angenommen ich leere die Liste und „Gurke“ kommt neu dazu · Wenn ich „Rückgängig“ tippe ·
  Dann nennt der Hinweis „Gurke“ nur, wenn das Zurückholen nicht abgelehnt wurde

## Entscheidungen

1. L15-10: „Auch die Liste zeigt die Laufreihenfolge nicht“ ist gewollt: Die Liste ordnet nach
   den Bereichen des Haushalts (Spec 0006, AC-009). Nur „Einkaufen“ wählt den einzigen Markt vor.
   Mit zwei und mehr Märkten bleibt Spec 0006, AC-043 (ohne Markt, wenn der gewählte fehlt); die
   Tests dazu stehen jetzt mit zwei Märkten.
2. Z15-01 und C15-06 zusammen: Der ⊘-Hinweis ist jetzt ein Zustand mit Ereignissen
   (`notHereToastStep` in core: ⊘, beendet, eigenes „doch da“, Liste geändert). „Zurückgeholt“
   sagt er erst, nachdem die Liste den Posten unter „Woanders kaufen“ gezeigt hat; vorher ist ein
   offener Posten nur der eigene Schreibvorgang, der noch nicht angekommen ist.
3. Z15-01: Der Hinweis nennt keinen Namen („wurde zurückgeholt“). `shopping_items` merkt sich nur,
   wer abgehakt hat, nicht wer „nicht da“ zurücknahm; eine Spalte dafür wäre eine Migration für
   einen seltenen Wettlauf.
4. Y15-01: Der Fokus bleibt an der Stelle, an der man arbeitet (nächste Zeile), wie bei „nicht da“
   (Spec 0194, REQ-001). Ersetzt dort „sonst die Überschrift der Seite“: Die letzte Zeile nimmt den
   Fokus mit an ihren neuen Platz; die Überschrift war in Chrome nicht fokussierbar, der Fokus fiel
   auf die Seite. „Ein andermal“ wartet, bis das Menü ⋯ den Fokus seinem Knopf zurückgegeben hat
   (400 ms), sonst nimmt es ihn wieder weg.
5. Y15-02: `Screen` mit schwebender Leiste setzt im Web `scroll-padding-bottom` in Höhe der Leiste.
   In „Erleben“ am Telefon steht die Werkzeugleiste im DOM vor dem Inhalt; ihre Ebene liegt über
   den Karten und unter dem Kopf.
6. D15-02: Ursache war die Taste Ende im Prüfskript, kein Code der App: Chromium scrollt den
   nächsten Scrollbereich ans Ende, wenn Ende in einem einzeiligen Feld nichts mehr bewegen kann
   (WebKit nicht). Ohne Ende sprang nichts, mit Namensänderung oder ohne (Zeitreihe in
   `tmp/ux-review-15/fix-0220/d02b.cjs`). 0215, REQ-006 (Meldung im Bild) gilt weiter; sie schien
   nur verdeckt, weil das weiche Scrollen nach der Meldung weiterlief.
7. D15-03: Mit Maus oder Tastatur bleibt der Fokus nach Enter im Feld; am Telefon schließt Enter
   („Fertig“ auf der Tastatur) sie weiter (`blurOnSubmit` nur ohne feinen Zeiger).
8. C15-05: Der Schutz sitzt jetzt in `ListDetail`. Die Ansicht registriert mit
   `useListDetailClose(press, leave)`, wie man sie verlässt; die Liste öffnet eine andere Zeile über
   `guard.leave`. Der seitenspezifische `leaveRef` der Artikel aus 0215 entfällt, AC-005 von 0215
   gilt weiter. Ein Klick auf die schon offene Zeile fragt nicht.
9. Z15-02: Ein Hinweis statt die Seite stehen zu lassen, wie bei Posten (0207) und Aufgaben (0213);
   unter einem gelöschten Rezept kann man ohnehin nichts senden.
10. A15-02: react-native-web setzt bei mehrzeiligem Text `text-overflow: ellipsis`; „Kichererbsen-“
    ragte 1 px in den Raum für den Bindestrich, und Chrome setzte „…“ in Zeile 1. Der Stil setzt
    jetzt `clip`; das „…“ der letzten Zeile kommt weiter von der Zeilenbegrenzung. Am Desktop kürzt
    der Wochenkalender lange Titel unverändert mit „…“.
11. A15-04: `Sheet` bekommt `stepBack`; ein „‹ Zurück“ im Kopf wird ohne Weiteres genutzt. Escape und
    ✕ schließen weiter ganz (Gewohnheit am Desktop); Regel 9 in
    `.claude/skills/mobile-sheets-keyboard/SKILL.md` sagt es.
12. C15-06: Die übrigen Quelltext-Prüfungen aus 0212 und 0215 bleiben als Wächter, bis die e2e vor
    dem Release laufen; sie stehen in `tmp/ux-review-11/E2E-VOR-RELEASE.md`.

## Daten

Kein neues Feld, keine Migration. Nur Anzeige, Fokus und Rückfragen auf dem Gerät. Gelesen werden
Märkte, Posten und Kommentare aus dem Cache.

## Umsetzung

- [x] 1. REQ-001, REQ-002, REQ-011 in core (AC-001 bis AC-003, AC-015)
- [x] 2. REQ-003, REQ-004 (AC-004 bis AC-007)
- [x] 3. REQ-005 bis REQ-007 in `packages/ui` und den Ansichten (AC-008 bis AC-011)
- [x] 4. REQ-008 bis REQ-010 (AC-012 bis AC-014)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; Playwright Chromium und WebKit, hell und
      dunkel, Telefon (Pixel 7) und Desktop

## Nachweis

Rot vorher, Logs in `tmp/ux-review-15/fix-0220/red/`: `l15-10-z15-01-c15-06-core.log`,
`y15-01-app.log`, `y15-02-ui.log`, `y15-02-browser.log` (9 bzw. 8 verdeckte Tab-Stopps),
`y15-02-erleben.log`, `c15-05-ui.log`, `d15-02-ui.log`, `d15-02-browser.log`,
`d15-03-browser.log` (Fokus `BODY`), `z15-02.log`, `a15-02.log`, `a15-02-word-clip.log`,
`a15-04.log`.

Grün danach, Playwright gegen den eigenen Dev-Server (Port 8123), Skripte in
`tmp/ux-review-15/fix-0220/`:

| Befund                                   | Prüfung                                                                                        | Läufe              |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------ |
| L15-10                                   | „F0220 Haushalt“ mit einem Markt: „F0220 Markt ▾“, Brot vor Obst; Desktop hell, Pixel dunkel   | 2/2                |
| Z15-01                                   | ⊘, dann „doch da“ am anderen Gerät: „wurde zurückgeholt“ nach 0,5 s; Abhaken: „im Wagen“       | 4/4, 2/2           |
| Y15-01                                   | Einkaufen: „nicht da“, „doch da“ (2 und 1), „Ein andermal“, „doch heute“; Liste „wieder offen“ | 2/2 je             |
| Y15-02                                   | Tab durch `/liste` und `/einkaufen`, Desktop hell/dunkel, Pixel: 0 verdeckte Zeilen            | 6/6                |
| D15-02                                   | Ende, Tippen, Tab/Klick; Abbruch und offline: Fenster bei 0, Meldung im Bild; WebKit, Pixel    | 7/7                |
| D15-03                                   | Enter im Namen: Fokus auf „Name“, Chromium hell, WebKit dunkel                                 | 2/2                |
| C15-05                                   | ✕, Escape, andere Zeile fragen; „Verwerfen“ öffnet „Balkon gießen“; Artikel weiter (0215)      | 6/6                |
| Z15-02, A15-02, A15-04, Y15-02 (Erleben) | siehe `tmp/ux-review-15/fix-0220/fork/`                                                        | 2/2, 5/5, 4/4, 3/3 |

Testdaten mit Präfix F0220 danach gelöscht. Wegen der geteilten Maschine keine Zeitmessung.
