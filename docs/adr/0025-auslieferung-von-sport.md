---
status: vorgeschlagen
datum: 2026-12-10
autor: agent
betrifft:
  [
    0015,
    0023,
    0110,
    apps/app/scripts/finish-web-export.mjs,
    apps/app/scripts/sw-template.js,
    .github/workflows,
    supabase/config.toml,
  ]
---

# ADR-0025 — Auslieferung von Sport

## Status

`vorgeschlagen` · ergänzt [ADR-0015](0015-auslieferung-und-betrieb.md). Enrico hat die Richtung am
10.12.2026 entschieden; wird mit der Freigabe von Spec 0110 angenommen.

## Kontext

Sport ist ein eigener Teil der App unter `/sport/**` (Konzept `docs/product/sport/README.md`). Enrico
will ihn auf den Home-Bildschirm legen können, sodass „Sport“ mit eigenem Symbol direkt in Sport
startet, während Housekeeping bleibt, wie es ist.

Gegeben und nicht zur Debatte: **eine Expo-App, ein Code, eine Datenbank** (ein Supabase-Projekt je
Umgebung, ein Datenmodell). Kein eigenes Expo-Projekt für Sport.

Was Browser beim „Zum Home-Bildschirm“ tun (Recherche 10.12.2026, Quellen in Spec 0110,
Entscheidung 3):

- iOS nimmt die `start_url` des Manifests, das beim Laden des Dokuments galt; ein per Skript
  getauschter Manifest-Link zählt nicht. `apple-touch-icon` geht den Manifest-Symbolen vor.
- iOS gibt **jedem** Home-Bildschirm-Eintrag einen eigenen Speicher, auch zwei Einträgen derselben
  Adresse: eigene Sitzung, eigener Cache.
- Chrome auf Android teilt den Speicher je Adresse, bietet aber eine zweite Web-App mit
  überlappendem `scope` nicht von selbst zur Installation an und überlässt Links der äußeren.
- Der Service Worker liefert heute für jede Navigation `/index.html` (ADR-0023).

Hosting heute: zwei Azure Static Web Apps im Tarif Free (Produktion, Vorschau), 10 Free-SWAs je
Abonnement möglich; Pipeline nach ADR-0015.

## Entscheidung

Wir bauen aus derselben App zwei Web-Builds – Housekeeping und Sport, gewählt beim Bauen über
`EXPO_PUBLIC_APP_VARIANT` – und liefern Sport an eigene Static Web Apps unter
`sport.kuschel-nest.de` und `test.sport.kuschel-nest.de` aus.

## Betrachtete Optionen

### Option A — Ein Build, Pfad `/sport` mit eigenem Kopf

`house.kuschel-nest.de/sport` bekommt ein eigenes `sport/index.html` mit eigenem Manifest und
Symbol; der Service Worker bildet Navigationen unter `/sport` darauf ab; „Zu Sport“ lädt die Seite
neu.

- **Pro:** Keine neue Infrastruktur, eine Auslieferung. Android und Desktop teilen Sitzung und
  Speicher mit Housekeeping (keine zweite Anmeldung dort). Sprünge zwischen Sport und Zuhause bleiben
  im selben Fenster.
- **Contra:** Eingriff in den Startweg aller Nutzer (Service Worker, ADR-0023). Zwei Manifeste mit
  `scope` `/` unter einer Adresse: Chrome bietet Sport nur über das Menü an, wenn Housekeeping
  installiert ist, Link-Zuordnung unklar. Auf dem iPhone trotzdem eigener Speicher je Eintrag. Ob
  Safari das Sport-Symbol zuverlässig nimmt, hängt am vollen Neuladen vor „Zum Home-Bildschirm“.

### Option B — Zwei Web-Builds, eigene Adresse (gewählt)

- **Pro:** Jede Adresse hat ihr eigenes Manifest, ihren Service Worker und ihr normales
  Installationsangebot auf allen Plattformen; kein Sonderfall im Service Worker von Housekeeping.
  Name, Symbol und Start sind ohne Trick richtig. Housekeeping-Build bleibt unverändert.
- **Contra:** Andere Herkunft: eigene Anmeldung, eigener Speicher und eigenes volles Laden auf
  **jedem** Gerät, auch Android und Desktop. Sprünge zwischen Sport und Zuhause verlassen die
  installierte Web-App. Zwei weitere SWAs, doppelte Build- und Deploy-Schritte in drei Workflows,
  weitere Variablen, Rücksprung-Adressen und CORS-Herkünfte. Beide Builds enthalten den ganzen Code
  (ein Bundle), ein Gerät mit beiden lädt ihn zweimal.

### Option C — Nur `/sport` in derselben App, ohne eigenen Home-Bildschirm-Eintrag

- **Pro:** Kleinste Änderung, keine Infrastruktur, kein Startweg berührt.
- **Contra:** Das Ziel – „Sport“ startet vom Home-Bildschirm direkt in Sport – wird nicht erreicht.

## Begründung

Den Ausschlag gibt, dass Enrico einen verlässlichen eigenen Eintrag „Sport“ will, auf iPhone und
Android gleich. Mit eigener Adresse ist das Standardverhalten der Browser; mit einem Pfad hängt es an
Eigenheiten von Safari und Chrome und an einem Eingriff in den Startweg. Die zweite Anmeldung kostet
auf dem iPhone ohnehin bei beiden Optionen; auf Android und Desktop nimmt Enrico sie in Kauf.

## Konsequenzen

**Positiv:**

- „Sport“ ist auf jedem Gerät normal installierbar, mit eigenem Namen, Symbol und Startbild.
- Der Housekeeping-Build und sein Service Worker bleiben unverändert.
- Weiterhin ein Code und eine Datenbank; Daten sind sofort in beiden sichtbar (nach dem Abgleich).

**Negativ:**

- Einmal extra anmelden je Gerät; eigener Cache, eigene Einstellungen, eigene Offline-Warteschlange
  (ADR-0024); Abmelden wirkt nur auf die eine Adresse.
- Wechsel zwischen Sport und Zuhause ist ein Sprung zu einer anderen Adresse.
- Mehr Betrieb: zwei SWAs, Domains, Variablen, doppelte Builds (längere Läufe), `verify.mjs` je
  Adresse.
- Gleiches Bundle in beiden Builds; eine Aufteilung nach Variante bleibt Folgearbeit, falls nötig.

**Folgearbeiten:** Spec 0110 (REQ-007 bis REQ-012, Tasks 3, 4, 7–10); `docs/architecture/betrieb.md`
um Einrichtung und Variablen von Sport ergänzen.

## Wann diese Entscheidung neu bewertet wird

- Die zweite Anmeldung oder die Sprünge zwischen den Adressen stören im Alltag spürbar.
- Native Apps kommen (ADR-0001): Dann ist Sport eine Build-Variante der nativen App, und die Frage der
  Web-Adresse stellt sich neu.
- Der Sport-Build startet wegen der Bundle-Größe spürbar langsamer als nötig.
