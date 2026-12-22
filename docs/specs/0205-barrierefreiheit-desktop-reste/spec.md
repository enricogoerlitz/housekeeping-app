---
status: umgesetzt
datum: 2026-12-22
---

# 0205 — Barrierefreiheit, Desktop, Layout-Reste (Review 12)

**Quelle:** Review 12, Befunde Y12-01 bis Y12-06, Y12-08, Y12-10
(`tmp/ux-review-12/barrierefreiheit.md`), D12-03, D12-04, D12-05, D12-07 (`desktop.md`), A12-04,
A12-06 (`android-chrome.md`), L12-10, L12-11a, L12-11b (`alltag.md`). Enrico hat alle
„nice-to-have“ freigegeben; Fragen ohne kritischen Pfad entscheide ich selbst. **Kritischer Pfad:**
nein (nur Oberfläche: Rollen, Namen, Fokus, Farben, Anordnung, Hinweistexte; nichts wird anders
gelesen, geschrieben oder gelöscht).

## Ziel

Was Spec 0194 für Tastatur und Screenreader begonnen hat, stimmt jetzt überall: keine Karte ist
ein Tab-Stopp ohne Rolle, der gewählte Tag im Jahr wird angesagt, Überschriften haben die richtige
Ebene, „Rückgängig“ gibt den Fokus an die zurückgeholte Zeile, Fenster und Menüs haben Namen, und
der Abgleich sagt, dass er fertig ist. Am Desktop nutzen Restaurant und Aktivität die Breite,
Symbolknöpfe erklären sich mit der Maus, verdeckte Chips sind mit der Maus erreichbar, und jeder
Browser-Tab trägt den Namen dessen, was er zeigt. Dazu kleine Lücken im Alltag: der Titel „Erleben“
bei großer Schrift, gleich hohe Titel auf der Übersicht, was eine Reise im Plan berührt, wann eine
Aufgabe diese Woche dran ist, und die Gerichte der Liste lassen sich öffnen.

## Nicht-Ziele

- Y12-07 (Startfokus der Rückfragen) und die Fokus-Logik der Rückfragen in `overlay.tsx`: Spec 0203.
- Y12-09 (vier Tab-Stopps je Zeile im Einkaufsmodus) und alles in `list-screen.tsx`: Spec 0202.
  Der kürzere Weg zu „Rückgängig“ (Teil von Y12-04) hängt an Y12-09.
- Y12-11, Y12-12, Y12-13, D12-06, D12-08, D12-09: im Review „irrelevant“.
- „Einplanen“ steht beim Restaurant weiter im Inhalt, nicht im Kopf (D12-03, Nebenbemerkung):
  der Kopf hat dort schon Herz, Stift und „⋯“.
- Keine e2e-Tests (Auftrag bis zum Release). Kein Simulator in diesem Paket.

## Anforderungen

### Tastatur und Screenreader

**REQ-001 — Die Karte „Wie war's?“ ist kein Tab-Stopp.** Die ganze Karte bleibt mit Finger und
Maus antippbar, für die Tastatur aber nicht fokussierbar (`tabindex=-1`); ihr Knopf „… : Sterne
und Kommentar“ bleibt erreichbar. Quelle: Y12-01 (Spec 0194, AC-021 wirkte im Build nicht).
Offline: offline lesend.

- AC-001: Angenommen Übersicht mit einer Karte „Wie war's?“ · Dann hat `recap-…-card`
  `tabindex="-1"` Und der Knopf „Mango-Curry: Sterne und Kommentar“ ist ein Tab-Stopp

**REQ-002 — Der gewählte Tag im Jahr ist `aria-pressed`.** Die Tage der Jahresansicht tragen wie
Monat, Woche und Übersicht `aria-pressed` statt `aria-selected`. Quelle: Y12-02. Offline: offline
vollständig.

- AC-002: Angenommen `/kalender?ansicht=jahr` · Dann hat kein Knopf `aria-selected` Und genau der
  gewählte Tag hat `aria-pressed="true"` Und axe meldet kein `aria-allowed-attr`

**REQ-003 — Überschriften-Ebenen.** Je Seite genau eine Ebene 1. Der kleine Titel in der Kopfzeile
einer Detailseite ist keine Überschrift, wenn die Seite ihren Titel groß im Inhalt zeigt. Der
Detail-Titel neben einer Liste (Märkte, Reisetaschen am Desktop) ist Ebene 2. Gruppen
(Zutatengruppen, Packgruppen) sind Ebene 3, ihre Untergruppen Ebene 4. Quelle: Y12-03. Offline:
offline vollständig.

- AC-003: Angenommen Rezeptseite „Lasagne“ am Desktop · Dann ist die erste Überschrift „Lasagne“
  Ebene 1 Und es gibt keine Überschrift „Lasagne“ Ebene 2 Und „Ragù“ ist Ebene 3
- AC-004: Angenommen `/maerkte` bzw. `/reisetaschen` am Desktop mit Detail rechts · Dann ist der
  Seitentitel Ebene 1 Und „Rewe Südstadt“ bzw. „Strand“ Ebene 2 Und „Kleidung“ Ebene 3
- AC-005 (Rand): Angenommen eine Seite mit `titleOnScroll` ohne großen Titel im Inhalt · Dann
  bleibt der Titel der Kopfzeile eine Überschrift

**REQ-004 — Nach „Rückgängig“ steht der Fokus auf der zurückgeholten Zeile.** Der Toast merkt sich
den Fokus beim Erscheinen. Löst seine Aktion oder sein Ablauf den Fokus aus dem Toast, geht er
dorthin zurück; gibt es dieses Element nicht mehr, auf ein neu gezeichnetes mit derselben
`testID`, sonst auf das erste noch vorhandene Ziel, das der Fokus danach hatte, sonst auf `main`.
Quelle: Y12-04 (erweitert Spec 0194, AC-003). Offline: offline vollständig.

- AC-006: Angenommen Fokus auf „Senf nicht da“, Enter, Fokus geht auf die nächste Zeile, dann
  per Tab weiter bis „Rückgängig“ · Wenn ich Enter drücke · Dann steht der Fokus auf „Senf nicht da“
  der zurückgeholten Zeile, nicht im Feld „Posten hinzufügen“
- AC-007 (Rand): Angenommen das Element vom Anfang ist weg und kommt nicht wieder · Dann steht der
  Fokus auf dem ersten noch vorhandenen späteren Ziel, nie auf `<body>`

**REQ-005 — Die Übersicht sagt Reisen an, Tagesnamen ohne Doppelung.** Der Name eines Tages im
Wochenstreifen beginnt mit dem sichtbaren Text, nennt das Datum einmal („Mo 21. Dezember“), die
weiteren Einträge als Wort („1 weiterer“ statt „+1“), die Arten und die Reisen, die den Tag
berühren („Ganzer Haushalt unterwegs“). Der Reise-Streifen ist ein Bild mit Namen (`role="img"`).
Quelle: Y12-05 (ersetzt die Form aus Spec 0194, AC-019; „Mo 21“ bleibt am Anfang). Offline:
offline vollständig.

- AC-008: Angenommen Fr 25 mit „Bouldern“ und einer Reise des ganzen Haushalts · Dann heißt der
  Tag „Fr 25. Dezember, Bouldern: Aktivität; Ganzer Haushalt unterwegs“
- AC-009: Angenommen Do 24 mit „Mango-Curry“ und einem weiteren Eintrag · Dann heißt er
  „Do 24. Dezember, Mango-Curry, 1 weiterer: Rezept, Restaurant“ Und ein freier Tag „So 27.
  Dezember, frei: nichts geplant“
- AC-010: Angenommen ein Reise-Streifen · Dann hat er `role="img"` und seinen Namen Und axe meldet
  kein `aria-prohibited-attr`

**REQ-006 — Menüs und gestapelte Fenster haben die richtigen Rollen.** Die Hülle eines Menüs und
eines Panels am Desktop trägt den Namen des Menüs. Ein Fenster unter einer Rückfrage oder einem
weiteren Fenster ist für den Screenreader ausgeblendet (`aria-hidden`), solange es verdeckt ist.
Quelle: Y12-06. Offline: offline vollständig.

- AC-011: Angenommen `/liste` am Desktop · Wenn ich „⋯“ öffne · Dann hat der Dialog um das Menü
  den Namen „Mehr zur Einkaufsliste“
- AC-012: Angenommen „Aufgabe anlegen“ mit getipptem Titel · Wenn „Änderungen verwerfen?“
  darüber steht · Dann ist das untere Fenster `aria-hidden` Und nach „Weiter bearbeiten“ nicht mehr

**REQ-007 — Text-Links behalten ihren Kontrast unter der Maus.** Ein Text-Knopf (`variant="link"`)
wird beim Überfahren unterstrichen statt blasser. Quelle: Y12-08. Offline: offline vollständig.

- AC-013: Angenommen Rezeptseite hell · Wenn die Maus auf „Foto ändern“ ruht · Dann bleibt die
  Deckkraft 1 Und der Text ist unterstrichen Und der Kontrast ≥ 4,5:1

**REQ-008 — „Jetzt abgleichen“ meldet das Ende.** Nach einem erfolgreichen Abgleich kommt eine
höfliche Ansage „Abgeglichen, 18:43“ (Live-Region), sonst nichts. Quelle: Y12-10. Offline: nur
online (der Knopf ist offline aus).

- AC-014: Angenommen Einstellungen, online · Wenn ich „Jetzt abgleichen“ drücke und er fertig ist ·
  Dann steht „Abgeglichen, HH:MM“ in der Live-Region
- AC-015 (Fehler): Angenommen der Abgleich schlägt fehl · Dann kommt nur der Fehler-Toast, keine
  Ansage „Abgeglichen“

### Desktop

**REQ-009 — Restaurant und Aktivität in zwei Spalten.** Als eigene Seite ab Desktop-Breite stehen
links Foto, Titel, Angaben, Bewertung und Knöpfe, rechts Notiz, Besuche und Kommentare, wie beim
Rezept. Darunter (Tablet, Telefon, Ansicht neben der Liste) bleibt es eine Spalte. Quelle: D12-03.
Offline: offline lesend.

- AC-016: Angenommen `/restaurant/<id>` bei 1440 px · Dann steht „Notiz“ rechts neben dem Foto
  (gleiche Höhe oben) Und nichts ragt über die Seite hinaus
- AC-017 (Rand): Angenommen dieselbe Seite bei 900 px · Dann steht „Notiz“ unter den Knöpfen

**REQ-010 — Tooltips für die restlichen Symbolknöpfe.** Herz und Lesezeichen auf Karten und
Zeilen, „Route“ auf der Übersicht und „Gemerkt“/„Merken“ im Kopf der Aktivität zeigen mit der Maus
ihren Namen wie jeder `IconButton`. Quelle: D12-04. Offline: offline vollständig.

- AC-018: Angenommen Erleben am Desktop · Wenn die Maus 1 s auf dem Herz einer Karte ruht · Dann
  erscheint ein Tooltip mit dessen Namen

**REQ-011 — Verdeckte Chips sind mit der Maus erreichbar.** Läuft eine Chip-Zeile (Filter in
Erleben und den anderen Listen mit Filterleiste, Artikel) rechts oder links aus dem Bild, zeigt
sie mit Maus Pfeil-Knöpfe am Rand, die eine Seite weiterblättern. Quelle: D12-05. Offline: offline
vollständig.

- AC-019: Angenommen Artikel bei 1024 px · Wenn ich den Pfeil „Weitere Filter“ klicke · Dann
  rückt die Zeile weiter Und „Unbenutzt“ ist ganz zu sehen Und ein Pfeil „Vorige Filter“ erscheint

**REQ-012 — Browser-Tabs tragen den Namen.** Auf Seiten eines Rezepts, Restaurants, einer
Aktivität, eines Markts und einer Reisetasche heißt der Tab nach ihrem Namen, z. B. „Lasagne –
Housekeeping“, beim Kochen „Lasagne kochen – Housekeeping“. Ohne bekannten Namen bleibt der
Seitentitel. Quelle: D12-07 (erweitert Spec 0194, AC-023). Offline: offline vollständig.

- AC-020: Angenommen `/rezept/<Lasagne>` · Dann heißt der Tab „Lasagne – Housekeeping“
- AC-021 (Rand): Angenommen `/rezept/<unbekannt>` · Dann heißt er „Rezept – Housekeeping“

### Layout und Alltag

**REQ-013 — „Erleben“ bricht nicht im Wort.** Der Titel „Erleben“ bleibt wie die anderen
Tab-Titel einzeilig und wird bei großer Schrift kleiner bzw. mit „…“ gekürzt. Quelle: A12-04.
Offline: offline vollständig.

- AC-022: Angenommen Telefon 277 px breit · Dann ist „Erleben“ eine Zeile hoch

**REQ-014 — Zwei Titelzeilen auch mit einem zu langen Wort.** Ein Kartentitel mit zwei Zeilen und
`wholeWords`, dessen erstes Wort passt, zeigt die passenden ganzen Wörter in Zeile 1 und kürzt
erst Zeile 2 mit „…“ („Eislaufen“ / „(Hohenschönhau…“). Nur wenn schon das erste Wort nicht passt,
bleibt es bei einer Zeile mit „…“ (Spec 0057, REQ-004). Quelle: A12-06. Offline: offline
vollständig.

- AC-023: Angenommen Titel „Eislaufen (Hohenschönhausen)“, Breite für „Eislaufen“ und nicht für
  „(Hohenschönhausen)“ · Dann ist die erste Zeile „Eislaufen“ Und der Rest steht in Zeile 2
- AC-024 (Rand): Angenommen schon das erste Wort ist zu breit · Dann gibt es keine erste Zeile
  (eine Zeile mit „…“ wie bisher)

**REQ-015 — Reise anlegen nennt, was sie berührt.** Nach dem Speichern einer Reise (kein Entwurf)
nennt der Hinweis die Aufgaben, die sich verschieben, mit ihrem Namen, und — reist der ganze
Haushalt — die an den Reisetagen geplanten Einträge („An den Reisetagen geplant: Bouldern, Pizza
Margherita, Grillabend“), höchstens drei Namen und „+n“. Quelle: L12-10. Offline: nur online (wie
das Speichern).

- AC-025: Angenommen zwei Aufgaben verschieben sich und drei Einträge liegen an den Tagen einer
  Reise des ganzen Haushalts · Dann lautet der Hinweis „2 Aufgaben verschieben sich: Staubsaugen,
  Bad putzen · An den Reisetagen geplant: Bouldern, Pizza Margherita, Grillabend“
- AC-026: Angenommen nichts verschiebt sich und nichts ist geplant · Dann kommt kein Hinweis
- AC-027 (Rand): Angenommen die Reise betrifft nur eine Person, ist ein Entwurf oder ein „Urlaub“
  (zu Hause, macht niemanden abwesend) · Dann werden geplante Einträge nicht genannt

**REQ-016 — „Diese Woche“ sagt den Tag.** Eine Aufgabe unter „Diese Woche“ zeigt, wann sie dran
ist („nächstes Mal Freitag“). Quelle: L12-11a. Offline: offline lesend.

- AC-028: Angenommen „Staubsaugen · wöchentlich Di, Fr“ unter „Diese Woche“ · Dann steht in der
  Zeile der nächste Tag

**REQ-017 — „Aus diesen Gerichten“ öffnet das Rezept.** Ein Gericht im Fenster „Aus diesen
Gerichten“ öffnet beim Antippen das Rezept. Quelle: L12-11b. Offline: offline lesend.

- AC-029: Angenommen Liste mit Posten aus „Lasagne“ · Wenn ich in „Aus diesen Gerichten“ „Lasagne“
  antippe · Dann schließt das Fenster Und die Rezeptseite „Lasagne“ ist offen

## Entscheidungen

1. Y12-01: `tabIndex={-1}` am Pressable; react-native-web setzt bei einem Pressable ohne
   `tabIndex` immer 0, `focusable={false}` wirkt dort nicht.
2. Y12-02: `aria-pressed` wie die übrigen Tag-Knöpfe nach 0194, kein `grid`-Umbau.
3. Y12-03: Der Kopfzeilen-Titel ist keine Überschrift, sobald die Seite einen großen Titel
   anmeldet (`useLargeTitle`); `FoldGroup` setzt `aria-level` = Stufe + 2.
4. Y12-04: Ziel ist das Element vom Erscheinen des Toasts (bzw. sein neu gezeichneter Zwilling
   mit gleicher `testID`), nicht mehr das letzte vor dem Toast. Der kürzere Weg zum Toast hängt an
   Y12-09 (Spec 0202) und wird hier nicht gebaut.
5. Y12-05: Reise-Streifen `role="img"` statt `aria-hidden`: so steht die Reise mit ihren Daten
   auch beim Lesen der Seite einmal da; die Tage nennen nur „unterwegs“. Ersetzt die Namensform
   aus Spec 0194, AC-019 (der sichtbare Text bleibt am Anfang).
6. Y12-06: Menü und Panel geben ihren Namen an die Modal-Hülle (`aria-label`); das verdeckte
   Fenster bekommt `aria-hidden` (react-native-web reicht kein `inert` durch).
7. Y12-08: Hover bei Text-Links unterstreicht statt aufzuhellen; gilt für alle Text-Knöpfe.
8. D12-04: `useTooltip` wird aus `packages/ui` exportiert, statt die drei Knöpfe auf `IconButton`
   umzubauen (deren Form und Fläche bleiben).
9. D12-05: Pfeile wie in den Karten des KI-Agents (`ScrollRow arrows`), kein Umbruch: die
   Filterleiste bleibt eine Zeile (Spec 0005, REQ-007), und Mausrad-Umlenkung würde das Scrollen
   der Seite stören.
10. D12-07: Der Name kommt aus dem lokalen Cache; „kochen“ hängt am Namen.
11. A12-06: Regel in `Text wholeWords` (alle Karten), Zeile 1 per Canvas gemessen; ohne Canvas
    (Tests, nativ) bleibt das bisherige Verhalten. Ersetzt für Titel mit passendem ersten Wort
    Spec 0057, REQ-004 („eine Zeile mit …“).
12. L12-10: Kein „Ansehen“-Knopf: die Namen stehen im Hinweis selbst; der Kalender zeigt Reise und
    Einträge schon nebeneinander.
13. L12-11a: Die Zeilen unter „Diese Woche“ nutzen die Angabe „nächstes Mal …“ der Ansicht „Alle“.
14. Y12-03 ändert, wie Tests den Kopfzeilen-Titel finden: Die Tests zu Spec 0056, AC-036, und
    „release December“ in `shell.test.tsx` suchen ihn per `testID` statt als Überschrift; ihr
    Verhalten (Ein- und Ausblenden) bleibt geprüft. Der Test zu Spec 0194, AC-019, prüft die neue
    Namensform (Entscheidung 5).
15. Y12-04: Der Toast merkt sich den Fokus schon beim Aufruf von `toast.show` (die Zeile mit
    „⊘ nicht da“ ist dann noch da) und wartet bis zu 20 Bilder auf die zurückgeholte Zeile.

## Daten

Entfällt: nur Darstellung, keine neuen Lese- oder Schreibwege; der Hinweis nach dem Speichern einer
Reise liest Aufgaben und Plan aus dem lokalen Cache.

## Umsetzung

- [x] 1. Tests rot: `apps/app/scripts/a11y-0205.test.mjs`, `packages/ui` (Toast, FoldGroup,
      Button, Titel), `packages/core` (Hinweistexte, Abgleich-Ansage)
- [x] 2. REQ-001, REQ-002, REQ-005 (AC-001, AC-002, AC-008 bis AC-010)
- [x] 3. REQ-003 (AC-003 bis AC-005)
- [x] 4. REQ-004, REQ-006, REQ-007 (AC-006, AC-007, AC-011 bis AC-013)
- [x] 5. REQ-008, REQ-012 (AC-014, AC-015, AC-020, AC-021)
- [x] 6. REQ-009, REQ-010, REQ-011 (AC-016 bis AC-019)
- [x] 7. REQ-013, REQ-014 (AC-022 bis AC-024)
- [x] 8. REQ-015, REQ-016, REQ-017 (AC-025 bis AC-029)
- [x] Nachweis: `pnpm format:check && pnpm check` grün; Playwright hell/dunkel, Telefon/Desktop

## Nachweis

- Rot zuerst (22.12.): `packages/ui` 10 von 12 rot, `packages/core` 4 rot, `apps/app`
  `a11y-0205.test.mjs` 11 rot; Logs und Vorher-Messung in `tmp/ux-review-12/fix-0205/red/`.
- Grün: `pnpm format:check && pnpm check` (20/20 Tasks; Log `tmp/ux-review-12/fix-0205/check.log`).
- Playwright gegen eigenen Dev-Server (Port 8108), Desktop 1280 Chromium hell, Telefon (Pixel)
  Chromium dunkel, Desktop WebKit dunkel, jeweils mit axe-core: Rückblick-Karte `tabindex=-1`,
  Tagesnamen in neuer Form, Streifen `role="img"`, Jahrestage `aria-pressed` (axe „Jahr“ nur noch
  `region`), Rezept-Überschriften eine Ebene 1 und Gruppen Ebene 3, Detail-Titel in Märkte und
  Reisetaschen Ebene 2, Tab-Titel „Lasagne – Housekeeping“, Pfeile „Weitere Filter“ in Erleben und
  Artikel auf Desktop, Tooltips „Favorit“/„Gemerkt“, Link-Knopf „Foto ändern“ ohne
  Kontrastverstoß, Restaurant und Aktivität zweispaltig ab 1280, „Erleben“ einzeilig bis 277 px,
  „Eislaufen / (Hohenschönhausen)“ zweizeilig, Menü „Mehr zur Einkaufsliste“ benannt.
- Abläufe (Desktop hell, Telefon dunkel): nach ⊘ Fokus auf nächster Zeile, nach „Rückgängig“ auf
  der zurückgekehrten Zeile; gestapeltes „Änderungen verwerfen?“ blendet das untere Fenster für
  Screenreader aus; Gericht in „Gerichte“ öffnet das Rezept; Abgleich sagt „Abgeglichen, 20:42“.
- L12-10 (Hinweis nach dem Speichern einer Reise) nur als Unit-Test geprüft, nicht im Browser.
