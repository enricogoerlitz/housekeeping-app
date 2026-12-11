---
status: umgesetzt
datum: 2026-12-11
---

# 0145 — Sport: Geräte als Kacheln oder Liste, Kopf eines laufenden Trainings

> **Teilweise ersetzt durch Spec 0148** (Trainingsbuch, 11.12.2026): Der Kopf eines laufenden
> Trainings (REQ-002) gilt nicht mehr: es gibt kein laufendes Training. REQ-001 („Kacheln“ oder
> „Liste“) bleibt.

**Quelle:** Enrico, 11.12.2026, zur Geräte-Galerie (Spec 0134): Geräte ohne Bild nicht als kompakte
Zeilen zwischen Kacheln, sondern wie in Zuhause die Wahl „Kacheln“ oder „Liste“, die Liste mit
kleinerem Bild – dieselben Bausteine wie in Zuhause („die haben wir schon ordentlich ausgearbeitet –
einfach wiederverwenden“); irgendwann haben alle Geräte ein Bild. Dazu ein Fund im Selbsttest: auf dem
Telefon schneidet der Kopf eines laufenden Trainings (Spec 0132) „Weiter trainieren“ rechts ab.
Gesammelt auf `feat/sport` (Skill `sammelzweig`), geht mit den anderen Sport-Specs nach `develop`.
**Kritischer Pfad:** nein.

## Ziel

Auf „Geräte“ wählt man wie bei Rezepten, Restaurants und Aktivitäten zwischen großen Kacheln und
einer ruhigen Liste mit kleinem Bild; das Gerät merkt sich die Wahl. Auf dem Telefon sind im Kopf
eines laufenden Trainings beide Aktionen ganz zu sehen. Gelöst, wenn Enrico auf dem iPhone „Liste“
wählt, „Beinpresse 45°“ als Zeile mit kleinem Bild oder Symbol unter „Maschine Beine“ findet, die
Seite nach einem Neustart wieder als Liste aufgeht, und auf dem Telefon „Weiter trainieren“ ganz
lesbar neben dem Stift steht.

## Nicht-Ziele

- Die Wahl „Kacheln / Liste“ für „Übungen“ (Entscheidung 4) oder andere Sport-Seiten.
- Die Wahl zwischen Geräten (Telefon, Rechner) oder Mitgliedern abgleichen – sie gilt wie in Zuhause
  nur auf diesem Gerät.
- Neue Bausteine für Ansichtswahl oder Listenzeile; die von Zuhause werden genutzt.
- Ein Gerät neben der Liste öffnen (Schnellansicht): ein Gerät öffnet weiter „Gerät bearbeiten“.
- Andere Kopfzeilen in Sport ändern.

## Anforderungen

### Geräte-Galerie

> Teilweise ersetzt durch 0152 (REQ-008): Standard ist die Liste; Umschalter und Kacheln gibt es erst, sobald ein Gerät ein Foto hat (AC-001 entfällt).
> Ersetzt durch 0156 (REQ-002): Die „Liste“ der Geräte ist eine Liste wie „Übungen“, keine Karten in Spalten.

**REQ-001 — „Kacheln“ oder „Liste“ auf „Geräte“.** Am Ende der Körperteil-Filterzeile steht der
Ansichtsschalter von Zuhause (Symbole „Kacheln“ und „Liste“). „Kacheln“ zeigt die Geräte wie bisher
(Spec 0134, REQ-004); „Liste“ zeigt sie als Zeilen wie die Listen in Zuhause: Vorschaubild klein links,
sonst das Symbol, daneben Name und „Körperteile · n Übungen“ (oder „Bild entsteht …“). Gruppen nach
Art, Körperteil-Filter, Anzahl und Suche wirken in beiden Ansichten gleich. Die Wahl gilt auf diesem
Gerät und bleibt nach einem Neustart; ohne Wahl „Kacheln“. Offline: offline vollständig (die Wahl ist
eine Einstellung des Geräts, die Zeilen lesen aus dem Cache).

- AC-001: Angenommen keine Wahl auf diesem Gerät · Wenn ich „Geräte“ öffne · Dann ist „Kacheln“
  gewählt Und „Beinpresse 45°“ steht als Kachel unter „Maschine Beine“
- AC-002: Angenommen „Geräte“ · Wenn ich „Liste“ wähle · Dann steht „Beinpresse 45°“ als Zeile mit
  kleinem Bild oder Symbol unter „Maschine Beine“ Und ein Tipp auf die Zeile öffnet „Gerät bearbeiten“
- AC-003: Angenommen „Liste“ gewählt · Wenn ich „Beine“ wähle · Dann zeigt die Liste „Beinpresse 45°“
  und nicht „Latzug“ Und die Anzahl zählt nur die Beingeräte
- AC-004: Angenommen „Liste“ gewählt · Wenn ich die App neu lade · Dann geht „Geräte“ als Liste auf
  Und Rezepte, Restaurants und Aktivitäten behalten ihre eigene Wahl (Unit)
- AC-005: Angenommen eine gespeicherte Wahl „tabelle“ für Geräte · Wenn die App die Einstellungen
  liest · Dann gilt „Kacheln“ (Unit)
- AC-006: Angenommen „Liste“ gewählt, offline · Wenn ich „Geräte“ öffne und „Beine“ wähle · Dann
  stehen die Beingeräte als Zeilen da Und der Schalter wechselt zu „Kacheln“

### Training

**REQ-002 — Kopf eines laufenden Trainings auf dem Telefon.** Auf dem Telefon steht im Kopf der Seite
eines laufenden Trainings „Weiter trainieren“ als beschrifteter Hauptknopf ganz sichtbar, „Bearbeiten“
als Stift-Symbol daneben (wie der Stift oben rechts auf Restaurant- und Aktivitätsseiten); ab Tablet
bleiben beide beschriftet. Ein beendetes Training zeigt auf dem Telefon ebenfalls den Stift. Offline:
wie bisher (Spec 0132, REQ-012).

- AC-007: Angenommen ein laufendes Training „Sport0145 Kopf“ auf einem Telefon 390 px breit · Wenn ich
  seine Seite öffne · Dann liegt „Weiter trainieren“ ganz im Bild Und der Stift „Bearbeiten“ öffnet
  das Blatt des Trainings
- AC-008: Angenommen dasselbe Training auf dem Rechner · Wenn ich seine Seite öffne · Dann stehen
  „Bearbeiten“ und „Weiter trainieren“ beschriftet im Kopf

## Entscheidungen

Beim Bauen entschieden (11.12.2026, Enrico nicht erreichbar; Empfehlungen des Agenten, im
Vorschau-Test prüfen):

1. **Ersetzt Spec 0134, Entscheidung 1** („eine zweite Ansicht wäre ein Schalter, den niemand
   braucht“): Enrico will die Wahl. Ohne Wahl bleibt es bei „Kacheln“, also wie bisher.
2. **Dieselben Bausteine wie Zuhause:** `ListViewSwitch` und `useListView` aus
   `features/shell/list-view.tsx`, gespeichert in `listViews` der Geräte-Einstellungen
   (`housekeeping.settings.v1`) mit dem neuen Bereich `equipment`; die Zeile ist `ListEntry` mit
   `OwnPhoto` (Vorschaubild, 56 px, auf dem Rechner 80 px über `useRowPhoto`) wie bei Aktivitäten.
   Spalten wie die Listen in Zuhause: Telefon eine, Tablet zwei, Rechner so viele, wie bei 320 px je
   Zeile passen.
3. **`ListEntry` bekommt ein optionales Ziel:** ein Gerät hat keine eigene Seite, die Zeile öffnet
   das Blatt „Gerät bearbeiten“ und ist darum ein Knopf statt eines Links („in neuem Tab öffnen“ hätte
   kein Ziel).
4. **„Übungen“ bekommt keinen Schalter:** Übungen haben keine Bilder (Spec 0134, Nicht-Ziel), eine
   Kachel zeigte nur ein Symbol. Zuhause bietet die Wahl nur auf Listen mit Fotos (Rezepte,
   Restaurants, Aktivitäten), nicht etwa bei Artikeln.
5. **Kopf: Stift statt Überlaufmenü.** Zuhause hat „Bearbeiten“ als Stift oben rechts (Restaurant,
   Aktivität) und legt nur Seltenes (Löschen, Auswahl) hinter „⋯“. Bei zwei Aktionen wäre „⋯“ ein
   Umweg-Klick; der Stift macht Platz für den Hauptknopf. „Training löschen“ bleibt am Seitenende.
   Ab Tablet ist Platz, dort bleibt es beschriftet (weniger Änderung neben Spec 0140).

## Daten

Neu in den Geräte-Einstellungen (nur auf dem Gerät, nie abgeglichen): `listViews.equipment`
(`'tiles' | 'list'`). Keine Schema-Änderung, keine personenbezogenen Daten.

## Umsetzung

- [x] 1. core: Bereich `equipment` in `list-views.ts`, Standard „Kacheln“ (AC-004, AC-005)
- [x] 2. App: Schalter und Zeilen auf „Geräte“, `ListEntry` mit optionalem Ziel (AC-001 bis AC-003,
      AC-006)
- [x] 3. App: Kopf des Trainings auf dem Telefon (AC-007, AC-008)
- [x] 4. e2e `rundgang-sport-ansicht-0145.spec.ts` (Telefon und Rechner, ohne Reset)
- [x] 5. Glossar: Geräte-Galerie mit „Kacheln“ oder „Liste“
- [x] 6. Selbsttest: Desktop und Telefon (Playwright), iPhone-Simulator, hell und dunkel
- [x] Nachweis: `pnpm format:check && pnpm check && pnpm build:web` grün

## Nachweis

- **Rot zuerst, dann grün:** core `list-views.test.ts` – die drei neuen Fälle (AC-001, AC-004,
  AC-005) rot (`expected undefined to be 'tiles'`), nach dem Bereich `equipment` 11/11 grün. e2e
  `rundgang-sport-ansicht-0145.spec.ts` (eigene Konfiguration `tmp/0145/pw.config.ts` gegen den
  Sport-Dev-Server 8931, ohne Reset): vorher rot – Telefon und Rechner fanden den Schalter nicht
  (AC-001), auf dem Telefon endete „Weiter trainieren“ bei 416 px in einem 390 px breiten Fenster
  (AC-007); danach 4/4 grün (Telefon und Rechner).
- **Gesamt:** `pnpm format:check`, `pnpm check` (Lint, Typen, alle Unit-Tests mit Abdeckung, knip)
  und `pnpm build:web` (mit lokaler Umgebung) grün.
- **Selbsttest:** Playwright Telefon (390 px) und Rechner (1440 px), hell und dunkel: Kacheln,
  Liste, Liste mit „Beine“, Kopf des laufenden Trainings. iPhone-17-Simulator (Safari) hell und
  dunkel: Liste gewählt, Kopf mit Stift und ganzem „Weiter trainieren“, der Stift öffnet „Training
  bearbeiten“. Testdaten („Sport0145 Kopf“, im Simulator ein unbenanntes „Krafttraining“) danach
  gelöscht.
- **Nicht gelaufen:** die volle e2e-Suite (läuft vor dem Merge von `feat/sport` nach `develop`);
  `/security-check` und `spec-auditor` entfallen (kein kritischer Pfad).
